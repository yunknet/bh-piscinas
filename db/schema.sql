-- =====================================================================
--  BH Piscinas e Spa — banco do atendimento (n8n + serviço de orçamento)
--  Mesmo padrão do fluxo base (Pontual Temper / n8n_motores): só o schema,
--  nenhum dado. Reconstruído a partir do SQL usado nos nós do fluxo.
--
--  Criar na VPS:
--    sudo -u postgres psql
--    CREATE USER bhpiscinas WITH PASSWORD '<senha>';
--    CREATE DATABASE n8n_bh_piscinas OWNER bhpiscinas;
--    GRANT ALL PRIVILEGES ON DATABASE n8n_bh_piscinas TO bhpiscinas;
--    \q
--    psql -h localhost -U bhpiscinas -d n8n_bh_piscinas -f db/schema.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Trava da IA (humano assumiu / alerta enviado). Chave = chatLid ou phone.
--    Nós: Verificar Status Agente, Travar Bot - Intervenção Humana,
--         Assumir Lead (Travar IA), Gravar Alerta + Trava 20min (2), Último Guarda
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_status_debounce (
  telefone     text PRIMARY KEY,
  status       text        NOT NULL DEFAULT 'Ativo',   -- 'Desativado' = IA travada
  updated_at   timestamptz NOT NULL DEFAULT now(),
  ttl_seconds  integer     NOT NULL DEFAULT 3600
);

-- ---------------------------------------------------------------------
-- 2. Janela de agrupamento (debounce): junta a rajada de mensagens do cliente.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS debounce_messages (
  id          bigserial PRIMARY KEY,
  key         text        NOT NULL,            -- 'debounce:<telefone>'
  payload     jsonb       NOT NULL,            -- {"texto": "..."}
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_debounce_messages_key ON debounce_messages (key, created_at);

-- slot de processamento: só a 1ª execução da janela segue para a IA
CREATE TABLE IF NOT EXISTS debounce_processing (
  key         text PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now()
);

-- chaves ativas (o nó "Liberar Debounce" limpa esta tabela também)
CREATE TABLE IF NOT EXISTS debounce_keys (
  key         text PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- acquire_debounce_slot(key) -> (acquired, is_new)
--   is_new = true  -> esta execução é a dona da janela (espera e chama a IA)
--   is_new = false -> já existe uma execução esperando; esta só empilha a mensagem
--   Um slot com mais de 2 minutos é considerado travado (execução que caiu) e é retomado.
CREATE OR REPLACE FUNCTION acquire_debounce_slot(p_key text)
RETURNS TABLE (acquired boolean, is_new boolean)
LANGUAGE plpgsql AS $$
DECLARE
  v_rows integer;
BEGIN
  DELETE FROM debounce_processing
   WHERE key = p_key AND started_at < now() - interval '2 minutes';

  INSERT INTO debounce_processing (key, started_at)
  VALUES (p_key, now())
  ON CONFLICT (key) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  INSERT INTO debounce_keys (key) VALUES (p_key) ON CONFLICT (key) DO NOTHING;

  RETURN QUERY SELECT true, (v_rows = 1);
END;
$$;

-- add_debounce_message(key, payload, ttl) -> id da mensagem empilhada
CREATE OR REPLACE FUNCTION add_debounce_message(p_key text, p_payload jsonb, p_ttl interval)
RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
  v_id bigint;
BEGIN
  -- descarta sobras velhas da mesma chave (execução anterior que falhou antes da limpeza)
  DELETE FROM debounce_messages
   WHERE key = p_key AND expires_at IS NOT NULL AND expires_at < now() - interval '5 minutes';

  INSERT INTO debounce_messages (key, payload, created_at, expires_at)
  VALUES (p_key, p_payload, now(), now() + p_ttl)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. Idempotência: o Z-API pode reenviar o mesmo webhook.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS processed_messages (
  message_id    text PRIMARY KEY,
  processed_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 4. Follow-up / escalação (lead esfriando, "assumi", "vendido", avisos escalonados)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lead_followup_state (
  telefone                   text PRIMARY KEY,      -- chatLid ou phone (mesma chave da trava)
  telefone_real              text,                  -- número real do cliente (quando conhecido)
  nome_lead                  text,
  estado                     text NOT NULL DEFAULT 'monitorando',
                             -- monitorando | alertado | assumido_humano | vendido
  msg_orfa                   boolean NOT NULL DEFAULT false, -- cliente falou e a IA estava travada
  ultima_msg_lead            text,
  ultima_msg_at              timestamptz,
  ultima_msg_cliente_at      timestamptz,
  ultima_resposta_humana_at  timestamptz,
  alerta_message_id          text,                  -- id da msg no grupo (para "assumi"/"vendido")
  ultimo_alerta_at           timestamptz,
  acompanhamento_ativo       boolean NOT NULL DEFAULT false,
  assumiu_at                 timestamptz,
  aviso_5min_at              timestamptz,
  aviso_4h_at                timestamptz,
  aviso_24h_at               timestamptz,
  aviso_48h_at               timestamptz,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_followup_alerta ON lead_followup_state (alerta_message_id);

-- ---------------------------------------------------------------------
-- 5. Memória da conversa (o n8n cria sozinho; fica aqui para o banco nascer completo)
--    session_id = 'bhps' + (chatLid ou phone)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS n8n_chat_histories (
  id          serial PRIMARY KEY,
  session_id  varchar(255) NOT NULL,
  message     jsonb        NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_histories_session ON n8n_chat_histories (session_id, id);

-- ---------------------------------------------------------------------
-- 6. Link do orçamento online: token -> telefone (gerado pela ferramenta da IA)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS link_tokens (
  token       text PRIMARY KEY,
  telefone    text        NOT NULL,
  nome_lead   text        DEFAULT '',
  criado_em   timestamptz NOT NULL DEFAULT now(),
  expira_em   timestamptz NOT NULL,
  usado       boolean     NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_link_tokens_telefone ON link_tokens (telefone);

-- ---------------------------------------------------------------------
-- 7. Orçamentos recebidos pelo site (protocolo ORC-AAAA-NNNN)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orcamentos (
  id           serial PRIMARY KEY,
  protocolo    text UNIQUE NOT NULL,
  token        text,
  telefone     text,
  itens_json   jsonb         NOT NULL,
  valor_total  numeric(12,2) NOT NULL DEFAULT 0,   -- à vista (Pix), frete incluso
  status       text          NOT NULL DEFAULT 'pendente',
  criado_em    timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orcamentos_telefone ON orcamentos (telefone);

-- ---------------------------------------------------------------------
-- 8. Fuso do banco em UTC: o nó "Vendedora Já Respondeu?" compara horários em UTC.
--    Vale para as próximas conexões.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC');
END $$;
