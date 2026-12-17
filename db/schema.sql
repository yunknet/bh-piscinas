-- BH Piscinas e Spa — esquema PostgreSQL
-- Rodar uma vez:  psql "$DATABASE_URL" -f db/schema.sql

-- Links personalizados que a IA envia no WhatsApp (válidos por 24h, uso único)
CREATE TABLE IF NOT EXISTS link_tokens (
  token       TEXT PRIMARY KEY,
  telefone    TEXT NOT NULL,
  nome_lead   TEXT DEFAULT '',
  expira_em   TIMESTAMPTZ NOT NULL,
  usado       BOOLEAN NOT NULL DEFAULT false,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Orçamentos recebidos pelo site (preço recalculado no servidor)
CREATE TABLE IF NOT EXISTS orcamentos (
  protocolo      TEXT PRIMARY KEY,
  token          TEXT,
  telefone       TEXT,
  nome_cliente   TEXT,
  cliente_json   JSONB,
  itens_json     JSONB NOT NULL,
  resultado_json JSONB NOT NULL,
  total_a_vista  NUMERIC(12,2),
  status         TEXT NOT NULL DEFAULT 'pendente', -- pendente | em_atendimento | vendido | perdido
  origem         TEXT DEFAULT 'formulario_web',
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS orcamentos_telefone_idx ON orcamentos (telefone);

-- Controle do agente no WhatsApp (usado pelos fluxos n8n)
CREATE TABLE IF NOT EXISTS atendimento_status (
  telefone        TEXT PRIMARY KEY,
  humano_assumiu  BOOLEAN NOT NULL DEFAULT false,
  travado_ate     TIMESTAMPTZ,
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
