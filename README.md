# BH Piscinas e Spa: orçamento online + agente de IA no WhatsApp

MVP de vendas para a **BH Piscinas e Spa** (piscinas de fibra, spas, banheiras, kits de hidromassagem, vinil, filtragem, aquecimento, sauna, iluminação e acessórios).
A arquitetura é a mesma do sistema da Pontual Temper, mas com catálogo, regras e marca próprios. Nenhum dado da Pontual foi reaproveitado.

```
Cliente no WhatsApp
      │  (Z-API)
      ▼
n8n · 01-atendimento-ia ──► Agente IA (gpt-4.1-mini + memória Postgres + Whisper p/ áudio)
      │                       ├─ consultar_produtos  → GET  /api/produtos?q=…   (preço oficial da tabela)
      │                       └─ gerar_link_orcamento → POST /api/token          (link pessoal, 24h, uso único)
      │                       └─ [[ESCALAR:motivo]]   → aviso no grupo de vendedores + pausa a IA
      ▼
Site de orçamento (/?t=TOKEN): cliente escolhe os produtos e vê o preço em todas as condições
      │  POST /api/orcamento
      ▼
server.js: valida o token, RECALCULA o preço (o servidor é a autoridade), salva e gera o documento/PDF
      │  POST N8N_ORCAMENTO_WEBHOOK
      ▼
n8n · 02-orcamento-pronto: manda o resumo + PDF ao cliente e avisa o grupo de vendedores
      ▼
Painel do vendedor (/admin): lista os orçamentos, abre o documento e muda o status (pendente → vendido/perdido)
```

## O que tem no MVP

| Parte | Arquivo |
|---|---|
| Tabela de preços (Fibrapool + Revenda, 274 itens) | `data/catalogo.json` |
| Motor de cálculo, usado no site e no servidor | `src/motor.js` |
| API, site, documento e painel | `server.js` |
| Documento A4 / PDF | `src/documento.js` |
| Banco (Postgres, ou arquivo JSON sem banco) | `src/store.js`, `db/schema.sql` |
| Site do cliente | `public/index.html`, `public/assets/` |
| Painel do vendedor | `public/admin.html` |
| Prompt do agente | `prompts/agente-bh-piscinas.md` |
| Fluxos n8n (importar no n8n) | `n8n/01-atendimento-ia.json`, `n8n/02-orcamento-pronto.json` |
| Testes do motor | `test/motor.test.js` |

### Regras de preço implementadas
- **Condições de pagamento:** à vista (PIX/dinheiro/transferência), débito, 3x, 6x, 9x e 12x. Cada produto usa a coluna da tabela de origem: a Fibrapool não tem débito e a Revenda não tem 9x.
- Uma condição só tem total quando **todos** os itens do orçamento têm preço nela. Se faltar em algum item, aparece "consultar".
- **Frete Fibrapool** (piscinas, banheira e spas): R$ 4,50 por km informado, mínimo de R$ 500,00. Sem distância informada, entra o mínimo e o vendedor confirma.
- **Spa/banheira → kit:** o site sugere o kit de hidromassagem correspondente.
- Itens zerados na tabela ficam como **sob consulta**: não entram no total e o vendedor é avisado.

## Rodar localmente

```bash
npm install
npm test          # 9 testes do motor de preços
npm start         # http://localhost:3010   ·   painel: /admin
```
Sem `DATABASE_URL`, os dados ficam em `data/db.json`. Para gerar um link como a IA faz:
```bash
curl -X POST localhost:3010/api/token -H "Content-Type: application/json" -d '{"telefone":"31999990000","nome":"Maria"}'
```

## Colocar em produção
1. `cp .env.example .env` e preencha `SITE_URL`, `API_KEY`, `ADMIN_KEY`, `WHATSAPP_NUMERO` e `N8N_ORCAMENTO_WEBHOOK`.
2. `docker compose up -d` (sobe o Postgres com o `db/schema.sql` e o app na porta 3010). Ou use Node + nginx, como na Pontual.
3. No n8n, importe os dois JSONs da pasta `n8n/`, preencha o nó **Config** (URL da API, `API_KEY`, Z-API e grupo de vendedores) e selecione as credenciais OpenAI e Postgres.
4. Na Z-API, aponte o webhook "ao receber mensagem" para `…/webhook/bh-piscinas-whatsapp`.
5. Para PDF anexado no WhatsApp: `npm install puppeteer` no servidor. Sem ele, o cliente recebe o link do documento, que pode ser impresso ou salvo como PDF.

Mudou o prompt? Rode `npm run n8n` para gerar os fluxos de novo e reimporte.
Mudou a tabela? Edite `data/catalogo.json` (formato `[nome, [preços na ordem de "colunas"], {opções}]`) e rode `npm test`.

## Pendências para confirmar com a BH Piscinas
- **Químicos:** a tabela traz R$ 0,37 a R$ 0,67 (cloro, algicida etc.), o que parece um erro. Ficaram como *sob consulta*.
- **Kits de hidromassagem:** só têm um valor, tratado como à vista. Falta o preço parcelado.
- **Unidades assumidas:** vinil e capas por m²; mangueira avulsa por metro. Os demais itens por unidade.
- **Frete:** "por km rodado" foi interpretado como km informado pelo cliente (só ida?). Falta confirmar se conta ida e volta.
- Itens sem preço na tabela: placas solares, kit interligação, ombrelone, robô MX6, escova reta e cloro 10 kg.
- Dados da empresa: WhatsApp oficial, endereço, logo e cores (hoje a marca é provisória).
