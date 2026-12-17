/* Gera os workflows n8n em ./n8n a partir do prompt em ./prompts.
   Uso: npm run n8n   (rode de novo sempre que mudar o prompt)
   Nenhuma credencial vai no JSON: preencha o nó "Config" e as credenciais
   OpenAI/Postgres no n8n depois de importar. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const prompt = fs.readFileSync(path.join(raiz, 'prompts', 'agente-bh-piscinas.md'), 'utf8');
const uid = () => crypto.randomUUID();

/* ---------- helpers de nós ---------- */
let x = 0;
const pos = (dy = 0) => [(x += 240), 300 + dy];
const node = (name, type, typeVersion, parameters, extra = {}) => ({ parameters, type, typeVersion, position: extra.position || pos(extra.dy), id: uid(), name, ...extra.more });
const cfg = k => `$('Config').first().json.${k}`;
const config = () => node('Config', 'n8n-nodes-base.set', 3.4, {
  assignments: { assignments: [
    ['api_url', 'http://localhost:3010', 'URL do serviço de orçamento (server.js)'],
    ['api_key', 'TROCAR_API_KEY', 'mesmo valor de API_KEY no .env'],
    ['zapi_url', 'https://api.z-api.io/instances/SUA_INSTANCIA/token/SEU_TOKEN', 'base da Z-API, sem barra no fim'],
    ['zapi_client_token', 'SEU_CLIENT_TOKEN', 'Client-Token da Z-API'],
    ['grupo_vendedores', '1203630000000000-group', 'grupo do WhatsApp que recebe avisos'],
  ].map(([name, value]) => ({ id: uid(), name, value, type: 'string' })) },
  includeOtherFields: true, options: {},
});
const zapi = (name, rota, jsonBody, extra) => node(name, 'n8n-nodes-base.httpRequest', 4.2, {
  method: 'POST', url: `={{ ${cfg('zapi_url')} }}/${rota}`,
  sendHeaders: true, headerParameters: { parameters: [{ name: 'Client-Token', value: `={{ ${cfg('zapi_client_token')} }}` }] },
  sendBody: true, specifyBody: 'json', jsonBody, options: {},
}, { ...extra, more: { retryOnFail: true, waitBetweenTries: 2000 } });
const cond = (left, op, right, type = 'string') => ({ id: uid(), leftValue: left, rightValue: right, operator: { type, operation: op, ...(right === undefined ? { singleValue: true } : {}) } });
const iff = (name, conditions, extra) => node(name, 'n8n-nodes-base.if', 2.2, {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions, combinator: 'and' }, options: {},
}, extra);
const pg = (name, query, extra) => node(name, 'n8n-nodes-base.postgres', 2.5, { operation: 'executeQuery', query, options: {} },
  { ...extra, more: { alwaysOutputData: true, credentials: { postgres: { id: '', name: 'BH Piscinas Postgres' } } } });
function ligar(conns, de, para, saida = 0, tipo = 'main') {
  conns[de] = conns[de] || {};
  conns[de][tipo] = conns[de][tipo] || [];
  while (conns[de][tipo].length <= saida) conns[de][tipo].push([]);
  conns[de][tipo][saida].push({ node: para, type: tipo, index: 0 });
}

/* =================== 1. ATENDIMENTO IA (WhatsApp) =================== */
function fluxoAtendimento() {
  x = 0;
  const n = {};
  n.webhook = node('WhatsApp (Z-API)', 'n8n-nodes-base.webhook', 2, { httpMethod: 'POST', path: 'bh-piscinas-whatsapp', options: {} }, { more: { webhookId: uid() } });
  n.config = config();
  n.norm = node('Normalizar', 'n8n-nodes-base.code', 2, { jsCode: `const b = $('WhatsApp (Z-API)').first().json.body || {};
let tipo = 'desconhecido', conteudo = null;
if (b.text?.message) { tipo = 'texto'; conteudo = b.text.message; }
else if (b.audio?.audioUrl) { tipo = 'audio'; conteudo = b.audio.audioUrl; }
else if (b.image?.imageUrl) { tipo = 'imagem'; conteudo = (b.image.caption || '') + ' [cliente enviou uma imagem]'; }
else if (b.document?.documentUrl) { tipo = 'documento'; conteudo = '[cliente enviou um documento]'; }
return [{ json: { tipo, conteudo, telefone: String(b.phone || '').replace(/\\D/g, ''), nome: b.senderName || b.chatName || '',
  fromMe: !!b.fromMe, fromApi: !!b.fromApi, isGroup: !!b.isGroup, messageId: b.messageId || null } }];` });
  n.vendedor = iff('Vendedor digitou?', [cond('={{ $json.fromMe && !$json.fromApi && !$json.isGroup }}', 'true', undefined, 'boolean')]);
  n.travar = pg('Pausar IA (humano assumiu)', `INSERT INTO atendimento_status (telefone, humano_assumiu, travado_ate, atualizado_em)
VALUES ('{{ $('Normalizar').first().json.telefone }}', true, NOW() + INTERVAL '2 hours', NOW())
ON CONFLICT (telefone) DO UPDATE SET humano_assumiu = true, travado_ate = NOW() + INTERVAL '2 hours', atualizado_em = NOW();`, { dy: -200 });
  n.cliente = iff('É mensagem de cliente?', [
    cond('={{ $json.fromMe || $json.isGroup }}', 'false', undefined, 'boolean'),
    cond('={{ $json.tipo }}', 'notEquals', 'desconhecido'),
  ]);
  n.status = pg('Status do atendimento', `SELECT COALESCE((SELECT humano_assumiu AND travado_ate > NOW() FROM atendimento_status WHERE telefone = '{{ $('Normalizar').first().json.telefone }}'), false) AS pausado;`);
  n.pausado = iff('IA pausada?', [cond('={{ $json.pausado }}', 'false', undefined, 'boolean')]);
  n.tipo = iff('É áudio?', [cond(`={{ $('Normalizar').first().json.tipo }}`, 'equals', 'audio')]);
  n.baixar = node('Baixar áudio', 'n8n-nodes-base.httpRequest', 4.2, { url: `={{ $('Normalizar').first().json.conteudo }}`, options: { response: { response: { responseFormat: 'file' } } } }, { dy: -150 });
  n.transcrever = node('Transcrever (Whisper)', '@n8n/n8n-nodes-langchain.openAi', 1.8, { resource: 'audio', operation: 'transcribe', options: { language: 'pt' } },
    { dy: -150, more: { credentials: { openAiApi: { id: '', name: 'BH Piscinas OpenAI' } } } });
  n.msg = node('Mensagem', 'n8n-nodes-base.set', 3.4, { assignments: { assignments: [
    { id: uid(), name: 'texto', value: `={{ $json.text || $('Normalizar').first().json.conteudo }}`, type: 'string' }] }, options: {} });
  n.agent = node('Agente BH Piscinas', '@n8n/n8n-nodes-langchain.agent', 1.8, {
    promptType: 'define',
    text: `={{ 'Cliente: ' + ($('Normalizar').first().json.nome || 'sem nome') + '\\nMensagem: ' + $json.texto }}`,
    options: { systemMessage: '=' + prompt },
  }, { more: { onError: 'continueErrorOutput' } });
  const xa = n.agent.position[0];
  n.modelo = node('OpenAI gpt-4.1-mini', '@n8n/n8n-nodes-langchain.lmChatOpenAi', 1.2,
    { model: { __rl: true, value: 'gpt-4.1-mini', mode: 'list', cachedResultName: 'gpt-4.1-mini' }, options: { temperature: 0.3 } },
    { position: [xa - 160, 560], more: { credentials: { openAiApi: { id: '', name: 'BH Piscinas OpenAI' } } } });
  n.memoria = node('Memória (Postgres)', '@n8n/n8n-nodes-langchain.memoryPostgresChat', 1.3,
    { sessionIdType: 'customKey', sessionKey: `=bhp-{{ $('Normalizar').first().json.telefone }}`, contextWindowLength: 20 },
    { position: [xa, 560], more: { credentials: { postgres: { id: '', name: 'BH Piscinas Postgres' } } } });
  n.link = node('gerar_link_orcamento', 'n8n-nodes-base.httpRequestTool', 4.2, {
    toolDescription: 'Gera o link personalizado de orçamento online para este cliente (vale 24h, uso único). Chame ANTES de enviar o link e envie exatamente a URL retornada no campo "url".',
    method: 'POST', url: `={{ ${cfg('api_url')} }}/api/token`,
    sendHeaders: true, headerParameters: { parameters: [{ name: 'x-api-key', value: `={{ ${cfg('api_key')} }}` }] },
    sendBody: true, specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({ telefone: $('Normalizar').first().json.telefone, nome: $fromAI('nome_cliente', 'Nome do cliente se souber, senão vazio', 'string') || $('Normalizar').first().json.nome }) }}`,
    options: {},
  }, { position: [xa + 160, 560] });
  n.busca = node('consultar_produtos', 'n8n-nodes-base.httpRequestTool', 4.2, {
    toolDescription: 'Consulta produtos e preços oficiais da tabela da BH Piscinas. Passe palavras-chave curtas (ex.: "spa 5", "motobomba 1/2", "vinil 0.6", "kit spa"). Use SEMPRE antes de falar qualquer preço ou característica de produto.',
    url: `={{ ${cfg('api_url')} }}/api/produtos`,
    sendQuery: true, queryParameters: { parameters: [{ name: 'q', value: `={{ $fromAI('busca', 'palavras-chave do produto', 'string') }}` }] },
    options: {},
  }, { position: [xa + 320, 560] });
  n.guarda = node('Guarda de saída', 'n8n-nodes-base.code', 2, { jsCode: `const bruto = String($json.output || '');
const m = bruto.match(/\\[\\[ESCALAR:([a-z_]+)\\]\\]/i);
const texto = bruto.replace(/\\[\\[ESCALAR:[^\\]]*\\]\\]/gi, '').trim();
return [{ json: { texto: texto || 'Vou chamar um vendedor para te ajudar.', escalar: !!m, motivo: m ? m[1].toLowerCase() : null } }];` });
  n.enviar = zapi('Responder cliente', 'send-text', `={{ JSON.stringify({ phone: $('Normalizar').first().json.telefone, message: $json.texto, delayTyping: 2 }) }}`);
  n.escalar = iff('Precisa escalar?', [cond(`={{ $('Guarda de saída').first().json.escalar }}`, 'true', undefined, 'boolean')]);
  n.aviso = zapi('Avisar vendedores', 'send-text', `={{ JSON.stringify({ phone: ${cfg('grupo_vendedores')}, message: '🔔 *Atendimento precisa de vendedor* (' + $('Guarda de saída').first().json.motivo + ')\\nCliente: ' + ($('Normalizar').first().json.nome || '-') + '\\nWhatsApp: https://wa.me/' + $('Normalizar').first().json.telefone + '\\nÚltima mensagem: ' + $('Mensagem').first().json.texto }) }}`);
  n.pausarEsc = pg('Pausar IA (escalado)', `INSERT INTO atendimento_status (telefone, humano_assumiu, travado_ate, atualizado_em)
VALUES ('{{ $('Normalizar').first().json.telefone }}', true, NOW() + INTERVAL '30 minutes', NOW())
ON CONFLICT (telefone) DO UPDATE SET humano_assumiu = true, travado_ate = NOW() + INTERVAL '30 minutes', atualizado_em = NOW();`);
  n.erro = zapi('Falha da IA → vendedores', 'send-text', `={{ JSON.stringify({ phone: ${cfg('grupo_vendedores')}, message: '⚠️ A IA falhou ao responder https://wa.me/' + $('Normalizar').first().json.telefone + '. Assuma o atendimento.' }) }}`, { dy: 200 });

  const c = {};
  ligar(c, n.webhook.name, 'Config'); ligar(c, 'Config', 'Normalizar'); ligar(c, 'Normalizar', n.vendedor.name);
  ligar(c, n.vendedor.name, n.travar.name, 0); ligar(c, n.vendedor.name, n.cliente.name, 1);
  ligar(c, n.cliente.name, n.status.name, 0); ligar(c, n.status.name, n.pausado.name);
  ligar(c, n.pausado.name, n.tipo.name, 0);
  ligar(c, n.tipo.name, n.baixar.name, 0); ligar(c, n.tipo.name, 'Mensagem', 1);
  ligar(c, n.baixar.name, n.transcrever.name); ligar(c, n.transcrever.name, 'Mensagem');
  ligar(c, 'Mensagem', n.agent.name);
  ligar(c, n.modelo.name, n.agent.name, 0, 'ai_languageModel');
  ligar(c, n.memoria.name, n.agent.name, 0, 'ai_memory');
  ligar(c, n.link.name, n.agent.name, 0, 'ai_tool'); ligar(c, n.busca.name, n.agent.name, 0, 'ai_tool');
  ligar(c, n.agent.name, n.guarda.name, 0); ligar(c, n.agent.name, n.erro.name, 1);
  ligar(c, n.guarda.name, n.enviar.name); ligar(c, n.enviar.name, n.escalar.name);
  ligar(c, n.escalar.name, n.aviso.name, 0); ligar(c, n.aviso.name, n.pausarEsc.name);
  return { name: 'BH Piscinas — Atendimento IA (WhatsApp)', nodes: Object.values(n), connections: c, active: false, settings: { executionOrder: 'v1' } };
}

/* =================== 2. ORÇAMENTO PRONTO → WhatsApp =================== */
function fluxoOrcamento() {
  x = 0;
  const n = {};
  n.webhook = node('Orçamento recebido', 'n8n-nodes-base.webhook', 2, { httpMethod: 'POST', path: 'bh-piscinas-orcamento', options: {} }, { more: { webhookId: uid() } });
  n.config = config();
  const b = k => `$('Orçamento recebido').first().json.body.${k}`;
  n.texto = zapi('Enviar resumo ao cliente', 'send-text',
    `={{ JSON.stringify({ phone: ${b('telefone')}, message: 'Prontinho' + (${b('nome')} ? ', ' + ${b('nome')}.split(' ')[0] : '') + '! Segue seu orçamento 👇\\n\\n' + ${b('resumo')} + '\\n\\nVer/baixar: ' + ${b('link')} + '\\n\\nUm vendedor vai confirmar estoque, frete e condições com você.' }) }}`);
  n.temPdf = iff('Tem PDF?', [cond(`={{ !!${b('pdf_base64')} }}`, 'true', undefined, 'boolean')]);
  n.pdf = zapi('Enviar PDF ao cliente', 'send-document/pdf',
    `={{ JSON.stringify({ phone: ${b('telefone')}, document: 'data:application/pdf;base64,' + ${b('pdf_base64')}, fileName: ${b('protocolo')} }) }}`, { dy: -150 });
  n.grupo = zapi('Avisar grupo de vendedores', 'send-text',
    `={{ JSON.stringify({ phone: ${cfg('grupo_vendedores')}, message: '🆕 *Novo orçamento ' + ${b('protocolo')} + '*\\nCliente: ' + (${b('nome')} || '-') + (${b('cidade')} ? ' · ' + ${b('cidade')} : '') + '\\nWhatsApp: https://wa.me/' + ${b('telefone')} + '\\n' + (${b('tem_sob_consulta')} ? '⚠️ Tem item sob consulta\\n' : '') + '\\n' + ${b('resumo')} + '\\n\\n' + ${b('link')} }) }}`);
  const c = {};
  ligar(c, n.webhook.name, 'Config'); ligar(c, 'Config', n.texto.name); ligar(c, n.texto.name, n.temPdf.name);
  ligar(c, n.temPdf.name, n.pdf.name, 0); ligar(c, n.temPdf.name, n.grupo.name, 1); ligar(c, n.pdf.name, n.grupo.name);
  return { name: 'BH Piscinas — Orçamento pronto (WhatsApp)', nodes: Object.values(n), connections: c, active: false, settings: { executionOrder: 'v1' } };
}

const dir = path.join(raiz, 'n8n');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, '01-atendimento-ia.json'), JSON.stringify(fluxoAtendimento(), null, 2));
fs.writeFileSync(path.join(dir, '02-orcamento-pronto.json'), JSON.stringify(fluxoOrcamento(), null, 2));
console.log('Workflows gerados em n8n/');
