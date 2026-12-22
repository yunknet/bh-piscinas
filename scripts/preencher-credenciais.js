/* Gera n8n-local/ (FORA do git) com a Z-API e a credencial OpenAI do fluxo de origem.
   Telefones e grupos da origem NÃO são copiados: são pessoas de outra empresa.
   Uso: node scripts/preencher-credenciais.js "<fluxo principal de origem>.json" [idPostgres nomePostgres] */
const fs = require('fs'), path = require('path');
const src = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), txt = JSON.stringify(src);
const inst = txt.match(/instances\/([A-Z0-9]+)\/token\/([A-Z0-9]+)/);
const client = txt.match(/"name":"client-token","value":"([^"]+)"/i);
const openai = src.nodes.map(n => n.credentials && n.credentials.openAiApi).find(Boolean);
const eleven = txt.match(/text-to-speech\/(\w+)\?/), xi = txt.match(/"name":"xi-api-key","value":"([^"]+)"/);
if (!inst || !client || !openai || !eleven || !xi) throw new Error('credenciais não encontradas na origem');
const raiz = path.join(__dirname, '..'), saida = path.join(raiz, 'n8n-local');
fs.mkdirSync(saida, { recursive: true });
for (const nome of ['01-atendimento-ia.json', '02-receber-orcamento.json']) {
  const f = JSON.parse(fs.readFileSync(path.join(raiz, 'n8n', nome), 'utf8')
    .replaceAll('SEU_ZAPI_INSTANCE_ID', inst[1]).replaceAll('SEU_ZAPI_TOKEN', inst[2]).replaceAll('SEU_ZAPI_CLIENT_TOKEN', client[1]).replaceAll('SUA_ELEVENLABS_API_KEY', xi[1]).replaceAll('SEU_VOICE_ID', eleven[1]));
  for (const n of f.nodes) {
    if (n.credentials && n.credentials.openAiApi) n.credentials.openAiApi = openai;
    if (process.argv[4] && n.credentials && n.credentials.postgres) n.credentials.postgres = { id: process.argv[3], name: process.argv[4] };
    // aviso com destino ainda não preenchido não pode derrubar o atendimento
    if (n.type === 'n8n-nodes-base.httpRequest' && /send-(text|document)/.test(n.parameters.url || '') && /55DDD|SEU_GRUPO|Config (Grupo|Vendedores)/.test(JSON.stringify(n.parameters))) n.onError = 'continueRegularOutput';
    if (n.name === 'Webhook Orçamento') n.parameters.options.allowedOrigins = '*'; // teste: site ainda sem domínio
  }
  fs.writeFileSync(path.join(saida, nome), JSON.stringify(f, null, 2));
}
console.log('ok: n8n-local/');
