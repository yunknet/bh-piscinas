# BH Piscinas e Spa — Orçamento online + IA no WhatsApp

MVP montado **na mesma arquitetura do projeto Pontual Temper**: o fluxo do n8n que já roda foi
**clonado** e só foram trocados identidade, prompt, catálogo e credenciais. Nenhum dado,
contato ou preço da Pontual está aqui.

## Como funciona (4 peças, igual à Pontual)

```
Cliente no WhatsApp ──Z-API──► n8n "BH Piscinas - Atendimento IA" (139 nós)
   filtro · idempotência · trava humana · debounce · áudio/imagem/PDF
   └► AI Agent (prompt BH) ──tool gerar_link_orcamento──► pdf-service POST /token
        └► link  https://SEU-SITE/?t=TOKEN  vai pro cliente
   └► formatador → Guarda de Saída ([[ESCALAR:motivo]]) → picotador → balões
   └► escalamento: grupo de alerta / suporte / técnico + cópia no grupo do dono

Cliente abre o site (public/) ──3 passos──► POST webhook n8n "BH Piscinas - Receber Orçamento"
   token válido? → protocolo ORC-AAAA-NNNN → pdf-service POST /pdf (RECALCULA o preço)
   → marca token usado → salva em orcamentos → Z-API manda texto + PDF ao cliente
   → avisa vendedores, grupo de orçamentos e grupo de acompanhamento (texto + PDF)

PostgreSQL: memória, debounce, idempotência, follow-up, tokens e orçamentos (db/schema.sql)
```

| Peça | Arquivo |
|---|---|
| Fluxo principal do WhatsApp | `n8n/01-atendimento-ia.json` |
| Fluxo que recebe o orçamento do site | `n8n/02-receber-orcamento.json` |
| Gerador dos dois fluxos a partir do fluxo base | `scripts/clonar-fluxos.js` |
| Prompts (agente, formatador, voz) | `prompts/` |
| Serviço de PDF (`/token`, `/pdf`) | `pdf-service.js` + `src/documento.js` |
| Site do orçamento (estático) | `public/index.html` + `public/config.js` |
| Motor de cálculo + desenho técnico (um arquivo só, site e servidor) | `public/js/motor.js` |
| Catálogo (274 itens, 24 categorias, tabelas Fibrapool + revenda) | `public/data/catalogo.json` |
| Banco | `db/schema.sql` |

## O site (mesmo roteiro da Pontual)

1. **Passo 1: clique no produto.** 12 cards ilustrados (piscina de fibra, spa e banheira, vinil,
   capa, filtragem, aquecimento, LED, cascatas, tratamento, sauna, acessórios, peças). O modal
   "Escolha o tipo" mostra os modelos com o preço à vista.
2. **Passo 2: medidas e desenho.** Banner de PRÉ-ORÇAMENTO.
   - Piscina e spa: desenho técnico com **planta + corte** e as medidas do modelo (cotas em vermelho).
     O spa tem a opção de incluir o kit de hidromassagem.
   - Vinil e capa: o cliente digita as medidas da piscina e o desenho mostra a **área calculada em azul**
     (vinil = fundo + paredes; capa = comprimento × largura).
   - Demais itens: ficha do produto com o preço em cada condição.
3. **Passo 3: seu orçamento.** Itens, frete Fibrapool por km (mínimo R$ 500), botões de condição
   (à vista, débito, 3x, 6x, 9x, 12x) e o total. "Enviar meu orçamento pelo WhatsApp":
   com token vai para o webhook do n8n; sem token abre o wa.me com o resumo.

O preço que o site mostra é só prévia: o `/pdf` recalcula tudo pelo catálogo e pelas medidas.

## Rodar local (sem n8n)

```bash
npm install
npm test                      # 12 testes do motor
DEV_WEBHOOK=1 npm start       # http://localhost:3006
curl -X POST localhost:3006/token -H "Content-Type: application/json" -d '{"telefone":"5531999990000","nome":"Maria"}'
```
Abra a `url` devolvida. Com `DEV_WEBHOOK=1` o serviço imita o fluxo "Receber Orçamento"
e grava o PDF em `data/pdfs/PROTOCOLO.pdf` (abre em `/dev/pdf/PROTOCOLO.pdf`).
O PDF usa o Chrome/Edge da máquina (ou `CHROME_PATH`).

## Colocar no ar (receita da Pontual)

1. **Banco:** crie o banco e o usuário e rode `db/schema.sql` (os comandos estão no topo do arquivo).
2. **Serviço:** `cp .env.example .env`, preencha e rode `node pdf-service.js` (porta 3006; a 3005 é a da Pontual, para rodarem na mesma VPS).
   Ou `docker compose up -d`.
3. **Site:** sirva a pasta `public/` no nginx (ou deixe o serviço servir, `SERVIR_SITE=true`).
   Em `public/config.js` coloque o webhook do n8n e o WhatsApp da loja.
4. **n8n:** importe os dois JSON de `n8n/`. Depois de importar:
   - selecione as credenciais **Postgres** e **OpenAI** nos nós marcados;
   - troque `SEU_ZAPI_INSTANCE_ID`, `SEU_ZAPI_TOKEN` e `SEU_ZAPI_CLIENT_TOKEN`;
   - troque os grupos `SEU_GRUPO_ALERTA_ATENDIMENTO-group`, `SEU_GRUPO_LEAD_ESFRIANDO-group`,
     `SEU_GRUPO_ACOMPANHAMENTO-group` e os números `55DDD_NUMERO_*` (vendedores, suporte, técnico, alertas);
   - troque `https://SEU-SITE-DE-ORCAMENTO` pela URL do site;
   - o nó `gerar_link_orcamento` chama `http://localhost:3006/token` (n8n e serviço na mesma VPS);
   - aponte o webhook do Z-API para o caminho `bh-piscinas-whatsapp`;
   - ElevenLabs (resposta em áudio) está com placeholder: sem chave, o fluxo cai para texto sozinho.

### Regenerar os fluxos

Os JSON de `n8n/` saem do script, que lê o fluxo base (com credenciais reais, que **não** entram no repositório):

```bash
node scripts/clonar-fluxos.js "<fluxo principal base>.json" "<fluxo receber orçamento base>.json"
```

O que o script faz:
- remove só o que era do negócio do fluxo base: ferramentas de motor e de CEP, envio de imagem de motor;
- troca os nós de pessoas (Camila, Daniela, Guilherme) por papéis: suporte, técnico, acompanhamento;
- troca os prompts e o prefixo da memória (`bhps` + telefone);
- separa o `UPDATE` do token e o `INSERT` do orçamento em dois nós (um SQL por nó);
- manda `frete_km` ao `/pdf` e usa os itens recalculados na mensagem dos vendedores;
- troca toda credencial, telefone e grupo por placeholder e confere que nada da origem sobrou.

## Escalamento (motivos da IA)

| Motivo | Destino |
|---|---|
| `suporte` (pagamento, pedido, entrega) | número do suporte (privado) |
| `tecnico` (instalação, obra, manutenção) | número do técnico (privado) |
| demais (`produto`, `fechar`, `desconto`, `garantia`, `reclamacao`, `humano`, `outro`) | grupo de alerta + vendedores |
| tudo, inclusive orçamentos do site | grupo de acompanhamento do dono |

No grupo de alerta, responder a mensagem com **assumi** trava a IA para aquele cliente; **vendido** encerra o acompanhamento.

## Pendências (precisam da empresa)

1. **Químicos:** a tabela trouxe R$ 0,37 a R$ 0,67, o que parece errado. Ficaram "sob consulta".
2. **Itens sem preço** (placas solares, kit interligação, ombrelone, robô MX6, escova reta, cloro 10 kg): sob consulta.
3. **Kits de hidromassagem:** a tabela só tem o valor à vista. Parcelado fica com o vendedor.
4. **Frete:** confirmar se os R$ 4,50/km são só ida ou ida e volta, e de onde conta a distância.
5. **Vinil e capa:** confirmar as fórmulas de área (sobra de solda, borda da capa, degraus e prainhas).
6. **Pix, endereço, horário e garantia:** não foram enviados. A IA escala em vez de inventar.
7. **Números e grupos** de WhatsApp de vendedores, suporte, técnico e dono.
8. **Panfleto (opcional):** o fluxo aceita `[[PANFLETO]]` com `public/panfleto.jpg`; o prompt atual não usa.
9. **Follow-up escalonado** (avisos de 5 min, 4 h, 24 h e 48 h): as colunas existem no banco, mas o fluxo
   agendado que envia esses avisos não veio no material da base e precisa ser clonado à parte.
10. `db/schema.sql` foi testado num Postgres embutido (PGlite) com todas as consultas dos dois fluxos. Falta rodar no banco da VPS.
