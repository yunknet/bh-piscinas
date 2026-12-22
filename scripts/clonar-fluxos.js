/* =====================================================================
   Clona os fluxos n8n do projeto base (Pontual Temper) para a BH Piscinas.
   Regra do projeto: clonar o fluxo que já roda e trocar SÓ identidade,
   prompt, catálogo e credenciais. Debounce, idempotência, trava humana,
   follow-up, escalamento e picotador continuam iguais.

   Uso (os JSON de origem têm credenciais reais: NÃO vão para o repositório):
     node scripts/clonar-fluxos.js "<Pontual Temper (5).json>" "<Pontual Temper - Receber Orçamento.json>"
   Saída: n8n/01-atendimento-ia.json e n8n/02-receber-orcamento.json, com
   placeholders (SEU_...) no lugar de todo token, telefone e grupo.
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [, , ORIG_MAIN, ORIG_ORC] = process.argv;
if (!ORIG_MAIN || !ORIG_ORC) { console.error('uso: node scripts/clonar-fluxos.js <fluxo-principal.json> <fluxo-receber-orcamento.json>'); process.exit(1); }
const ROOT = path.join(__dirname, '..');
const prompt = f => fs.readFileSync(path.join(ROOT, 'prompts', f), 'utf8');

/* ---------- placeholders (preencher no n8n depois de importar) ---------- */
const P = {
  instancia: 'SEU_ZAPI_INSTANCE_ID', token: 'SEU_ZAPI_TOKEN', clientToken: 'SEU_ZAPI_CLIENT_TOKEN',
  grupoAlerta: 'SEU_GRUPO_ALERTA_ATENDIMENTO-group',      // orçamentos do site + escalações gerais + "assumi"/"vendido"
  grupoEsfriando: 'SEU_GRUPO_LEAD_ESFRIANDO-group',       // alerta de lead esfriando
  grupoAcomp: 'SEU_GRUPO_ACOMPANHAMENTO-group',           // dono recebe cópia de tudo
  suporte: '55DDD_NUMERO_SUPORTE', tecnico: '55DDD_NUMERO_TECNICO',
  vendedor1: '55DDD_NUMERO_VENDEDOR1', vendedor2: '',
  alerta: ['55DDD_NUMERO_ALERTA1', '55DDD_NUMERO_ALERTA2', '55DDD_NUMERO_ALERTA3'],
  elevenKey: 'SUA_ELEVENLABS_API_KEY', elevenVoz: 'SEU_VOICE_ID',
  site: 'https://SEU-SITE-DE-ORCAMENTO', n8nSite: 'https://SEU-SITE-DE-ORCAMENTO',
  endereco: 'ENDERECO_DA_LOJA_PREENCHER',
};

const uuid = () => crypto.randomUUID();
function renomear(fluxo, mapa) {
  // troca o nome do nó em nodes, connections e em toda referência $('Nome') / $node["Nome"]
  let s = JSON.stringify(fluxo);
  for (const [de, para] of Object.entries(mapa)) {
    const e = JSON.stringify(de).slice(1, -1), p = JSON.stringify(para).slice(1, -1);
    s = s.split(`"${e}"`).join(`"${p}"`).split(`'${e}'`).join(`'${p}'`).split(`\\"${e}\\"`).join(`\\"${p}\\"`);
  }
  return JSON.parse(s);
}
function remover(fluxo, nome, religarPara) {
  // remove o nó; quem apontava para ele passa a apontar para religarPara (se dado)
  fluxo.nodes = fluxo.nodes.filter(n => n.name !== nome);
  delete fluxo.connections[nome];
  for (const saidas of Object.values(fluxo.connections)) for (const tipo of Object.values(saidas))
    for (const lista of tipo) if (lista) for (let i = lista.length - 1; i >= 0; i--)
      if (lista[i].node === nome) { if (religarPara) lista[i].node = religarPara; else lista.splice(i, 1); }
}
const no = (f, nome) => { const n = f.nodes.find(x => x.name === nome); if (!n) throw new Error('nó não encontrado: ' + nome); return n; };

/* ---------- sanitização comum: credenciais, ids, números ---------- */
function sanitizar(f, extra = []) {
  let s = JSON.stringify(f);
  s = s.replace(/instances\/[A-Z0-9]{20,}\/token\/[A-Z0-9]{16,}/g, `instances/${P.instancia}/token/${P.token}`);
  s = s.replace(/("name":"[Cc]lient-[Tt]oken","value":")[^"]+"/g, `$1${P.clientToken}"`);
  s = s.replace(/("name":"xi-api-key","value":")[^"]+"/g, `$1${P.elevenKey}"`);
  s = s.replace(/text-to-speech\/[A-Za-z0-9]+/g, `text-to-speech/${P.elevenVoz}`);
  for (const [de, para] of extra) s = s.split(de).join(para);
  const out = JSON.parse(s);
  for (const n of out.nodes) {
    n.id = uuid();
    if (n.credentials) for (const k of Object.keys(n.credentials))
      n.credentials[k] = { id: 'TROCAR', name: k.includes('postgres') ? 'BH Piscinas Postgres' : k.includes('openAi') ? 'BH Piscinas OpenAI' : 'BH Piscinas ' + k };
    if (n.webhookId) n.webhookId = uuid();
  }
  delete out.id; delete out.versionId; delete out.meta; delete out.pinData; out.active = false; out.tags = [];
  return out;
}

/* ======================= FLUXO 1: ATENDIMENTO IA ======================= */
let A = JSON.parse(fs.readFileSync(ORIG_MAIN, 'utf8'));

// nós que só existiam por causa do negócio do fluxo base (motores / vidraçaria)
remover(A, 'especificacao_tecnica'); remover(A, 'localizar_cep');
// "Tem Imagem Motor?" (IF de imagem de motor) vira um nó de passagem "Saída do Agente"
const tim = no(A, 'Tem Imagem Motor?');
Object.assign(tim, { type: 'n8n-nodes-base.noOp', typeVersion: 1, parameters: {} });
A.connections['Tem Imagem Motor?'] = { main: [A.connections['Tem Imagem Motor?'].main[1]] };
remover(A, 'HTTP Request3');

A = renomear(A, {
  'Tem Imagem Motor?': 'Saída do Agente',
  'Lista Veículos Fora-Linha': 'Preparar Guarda',
  'Prepara Voz Motores': 'Prepara Voz', 'OpenAI Prepara Voz Motores': 'OpenAI Prepara Voz',
  'ElevenLabs TTS Motores': 'ElevenLabs TTS', 'Audio Base64 Motores': 'Audio Base64',
  'Enviar Áudio WhatsApp Motores': 'Enviar Áudio WhatsApp', 'Deletar Debounce (Áudio Motores)': 'Deletar Debounce (Áudio)',
  'Alerta Camila (Suporte)': 'Alerta Suporte (Privado)', 'É Ferragem?': 'É Técnico?', 'Alerta Daniela (Ferragem)': 'Alerta Técnico (Privado)',
  'Enviar Grupo Vendedores1': 'Enviar Grupo Acompanhamento', 'Enviar Aviso Áudio Guilherme': 'Enviar Aviso Áudio (Acompanhamento)',
});

no(A, 'gerar_link_orcamento').parameters.url = 'http://localhost:3006/token'; // 3005 é do projeto base

// tipo explícito do parâmetro (Postgres não infere dentro de jsonb_build_object)
for (const n of A.nodes) if (n.parameters.query) n.parameters.query = n.parameters.query.replace("'content', $1,", "'content', $1::text,");

// áudio com link: manda o link separado + o áudio; sem repetir a resposta em texto (evita link duplicado)
A.connections['Resposta tem link?'].main[0] = A.connections['Resposta tem link?'].main[0].filter(c => c.node !== 'Deletar Debounce Processing');

// --- prompts ---
no(A, 'AI Agent').parameters.options.systemMessage = '=' + prompt('agente-bh-piscinas.md');
no(A, 'AI Agent1').parameters.options.systemMessage = '=' + prompt('formatador.md');
no(A, 'Prepara Voz').parameters.options.systemMessage = '=' + prompt('voz.md');
no(A, 'Prepara Voz').parameters.text = "={{ $('Saída do Agente').first().json.output.replace(/https?:\\/\\/\\S+/gi, '').replace(/\\b\\d{10,13}\\b/g, ' ').replace(/\\s+/g, ' ').trim() }}";

// --- código: guarda de saída, aviso ao vendedor, áudio ---
no(A, 'Preparar Guarda').parameters.jsCode =
`// junta a resposta final do formatador com a mensagem do cliente para a Guarda de Saída
const textoIA = $('AI Agent1').first().json.output || '';
let msgCliente = '';
try { msgCliente = $('Code').first().json.conteudo || ''; } catch(e) {}
return [{ json: { textoIA, msgCliente } }];`;

const guarda = no(A, 'Guarda de Saída');
guarda.parameters.jsCode = guarda.parameters.jsCode
  .replace("$('Lista Veículos Fora-Linha')", "$('Preparar Guarda')")
  .replace(/^.*\/\/ 2\) fallback: citou a colega.*$\n?/m, '').replace(/^.*(camila|daniela).*$\n?/gim, '');
const MOTIVOS = `const motivos = {
  produto: 'Produto que não fecha pelo orçamento online (químicos, item fora da lista)',
  tecnico: 'Instalação / obra / manutenção / assistência técnica',
  suporte: 'Suporte: pagamento, andamento de pedido ou entrega',
  humano: 'Cliente pediu para falar com um vendedor',
  desconto: 'Cliente pediu desconto / negociação',
  garantia: 'Dúvida sobre garantia',
  fechar: 'Cliente quer fechar, pagar ou agendar',
  reclamacao: 'Reclamação',
  outro: 'Precisa de atendimento humano'
};`;
for (const nome of ['Montar Aviso Vendedor', 'Escala Áudio (Code)']) {
  const n = no(A, nome);
  n.parameters.jsCode = n.parameters.jsCode
    .replace(/const motivos = \{[\s\S]*?\};/, MOTIVOS)
    .replace(/PONTUAL TEMPER/g, 'BH PISCINAS E SPA')
    .replace(/^.*(camila|daniela).*$\n?/gim, '')
    .replace("'ferragem'", "'tecnico'");
}
// roteamento por motivo: suporte -> privado suporte; tecnico -> privado técnico
no(A, 'É Técnico?').parameters.conditions.conditions[0].rightValue = 'tecnico';
no(A, 'Enviar Link (Áudio)').parameters.bodyParameters.parameters[1].value =
  "={{ (function(){ var out = $('Saída do Agente').first().json.output || ''; var links = out.match(/https?:\\/\\/\\S+/gi) || []; return links.length ? 'Segue o link pra você fazer seu orçamento:\\n' + links[0] : ''; })() }}";
no(A, 'Resposta tem link?').parameters.conditions.conditions = no(A, 'Resposta tem link?').parameters.conditions.conditions.filter(c => c.id !== 'hasaddr');

// textos fixos
no(A, 'HTTP Request1').parameters.bodyParameters.parameters[1].value = 'Não consegui entender essa mensagem. Me manda um texto ou áudio que eu te respondo!';
no(A, 'Enviar Abertura Panfleto').parameters.bodyParameters.parameters[1].value = 'Olha só alguns modelos que eu tenho 👇';
no(A, 'Enviar Panfleto (Imagem)').parameters.bodyParameters.parameters[1].value = P.site + '/panfleto.jpg';
no(A, 'Webhook2').parameters.path = 'bh-piscinas-whatsapp';
no(A, 'gerar_link_orcamento').parameters.toolDescription = 'Use esta ferramenta quando for enviar o link do orçamento online da BH Piscinas para o cliente. Chame ANTES de enviar o link. Ela devolve o campo url, personalizado para este cliente. Envie exatamente esse url.';
no(A, 'Config Vendedores Esc').parameters.assignments.assignments[0].value = P.vendedor1;
no(A, 'Config Vendedores Esc').parameters.assignments.assignments[1].value = P.vendedor2;
no(A, 'É do Grupo de Alerta?').parameters.conditions.conditions[1].rightValue = P.grupoAlerta;

A.name = 'BH Piscinas - Atendimento IA';
// destinos reais da origem descobertos pelo PAPEL do nó (nenhum número fica no script)
const destinoDe = (f, nome) => { const n = f.nodes.find(x => x.name === nome); const b = n && JSON.stringify(n.parameters); const m = b && b.match(/"name":"phone","value":"=?(\d{10,13}|\d{15,20}-group)"/); return m ? m[1] : null; };
A = sanitizar(A, [
  ...[['Alerta vendedora', P.alerta[0]], ['Alerta vendedora1', P.alerta[1]], ['Alerta vendedora2', P.alerta[2]], ['Alerta vendedora3', P.alerta[1]],
      ['Enviar Grupo Vendedores', P.grupoAlerta], ['Enviar Alerta Grupo', P.grupoEsfriando], ['Enviar Grupo Acompanhamento', P.grupoAcomp],
      ['Alerta Suporte (Privado)', P.suporte], ['Alerta Técnico (Privado)', P.tecnico]]
    .map(([nome, ph]) => [destinoDe(A, nome), ph]).filter(([d]) => d),
  ["'dstw", "'bhps"], ['=dstw', '=bhps'],
]);
// qualquer telefone/grupo que ainda sobrar vira placeholder genérico
A = JSON.parse(JSON.stringify(A).replace(/\b55\d{10,11}\b/g, '55DDD_NUMERO_PREENCHER').replace(/\b\d{15,20}-group\b/g, 'SEU_GRUPO_PREENCHER-group').replace(/https:\/\/[a-z0-9.-]*mivaia\.com/gi, P.site));

/* ======================= FLUXO 2: RECEBER ORÇAMENTO ======================= */
let B = JSON.parse(fs.readFileSync(ORIG_ORC, 'utf8'));
B = renomear(B, { 'Guilherme Orçamento Texto': 'Acompanhamento Orçamento Texto', 'Guilherme Orçamento PDF': 'Acompanhamento Orçamento PDF' });
const wb = no(B, 'Webhook Orçamento');
wb.parameters.path = 'orcamento-bh-piscinas'; wb.parameters.options.allowedOrigins = P.site;
// o site manda frete_km; vai junto para o /pdf (o serviço recalcula tudo)
no(B, 'Montar Dados').parameters.assignments.assignments.push({ id: 'a7', name: 'frete_km', value: "={{ Number($('Webhook Orçamento').first().json.body.frete_km) || 0 }}", type: 'number' });
no(B, 'Gerar PDF').parameters.url = 'http://localhost:3006/pdf';
no(B, 'Gerar PDF').parameters.jsonBody = '={{ JSON.stringify({ itens: $json.itens, protocolo: $json.protocolo, frete_km: $json.frete_km }) }}';
// Salvar: 1 SQL por nó (lição do projeto) -> separa UPDATE do token e INSERT do orçamento; itens = recalculados pelo servidor
const salvar = no(B, 'Salvar Orçamento');
salvar.parameters.query = "INSERT INTO orcamentos (protocolo, token, telefone, itens_json, valor_total, status) VALUES ('{{ $('Montar Dados').first().json.protocolo }}', '{{ $('Montar Dados').first().json.token }}', '{{ $('Montar Dados').first().json.telefone }}', $1::jsonb, {{ $('Gerar PDF').first().json.valor_total }}, 'pendente');";
salvar.parameters.options = { queryReplacement: "={{ JSON.stringify($('Gerar PDF').first().json.itens) }}" };
B.nodes.push({ id: uuid(), name: 'Marcar Token Usado', type: 'n8n-nodes-base.postgres', typeVersion: salvar.typeVersion,
  position: [salvar.position[0], salvar.position[1] + 180], credentials: salvar.credentials,
  parameters: { operation: 'executeQuery', query: "UPDATE link_tokens SET usado = true WHERE token = '{{ $('Montar Dados').first().json.token }}';", options: {} } });
B.connections['Gerar PDF'] = { main: [[{ node: 'Marcar Token Usado', type: 'main', index: 0 }]] };
B.connections['Marcar Token Usado'] = { main: [[{ node: 'Salvar Orçamento', type: 'main', index: 0 }]] };

// mensagens: itens vêm do /pdf (recalculados), formato BH
const LINHA_ITENS = "($('Gerar PDF').first().json.itens||[]).map(function(i){return '\\u2022 ' + i.produto + (i.detalhe ? ' (' + i.detalhe + ')' : '') + ' · ' + i.qtd + ' ' + i.un + ' = ' + (i.valor != null ? 'R$ ' + Number(i.valor).toLocaleString('pt-BR',{minimumFractionDigits:2}) : 'consultar');}).join('\\n') + (($('Gerar PDF').first().json.frete) ? '\\n\\u2022 Frete Fibrapool = R$ ' + Number($('Gerar PDF').first().json.frete.valor).toLocaleString('pt-BR',{minimumFractionDigits:2}) : '')";
for (const n of B.nodes) {
  if (n.parameters && typeof n.parameters.jsonBody === 'string' && n.parameters.jsonBody.includes('i.largura')) {
    n.parameters.jsonBody = n.parameters.jsonBody.replace(/\(\$\('Montar Dados'\)\.first\(\)\.json\.itens\|\|\[\]\)\.map\(function\(i\)\{[\s\S]*?\}\)\.join\('\\n'\)/, LINHA_ITENS)
      .replace('Total estimado: R$', 'Total estimado à vista: R$');
  }
}
no(B, 'Enviar Texto Z-API').parameters.jsonBody = no(B, 'Enviar Texto Z-API').parameters.jsonBody
  .replace('Total estimado: R$', 'Total estimado à vista: R$').replace('com o desenho técnico', 'com o desenho e as condições de pagamento');
no(B, 'Config Vendedores').parameters.assignments.assignments[0].value = P.vendedor1;
no(B, 'Config Vendedores').parameters.assignments.assignments[1].value = P.vendedor2;
B.name = 'BH Piscinas - Receber Orçamento';
const cfgG = no(B, 'Config Grupo').parameters.assignments.assignments;
cfgG[0].value = P.grupoAlerta; cfgG[1].value = P.grupoAcomp;
B = sanitizar(B, []);
B = JSON.parse(JSON.stringify(B).replace(/\b55\d{10,11}\b/g, '55DDD_NUMERO_PREENCHER').replace(/\b\d{15,20}-group\b/g, 'SEU_GRUPO_PREENCHER-group'));

/* ---------- conferência: nada do projeto base pode sobrar ---------- */
const PROIBIDO = /pontual|temper|camila|daniela|guilherme|motor(?!a)|vidro|dstw|mivaia|\b55\d{10,11}\b|\d{15,20}-group|sk_[a-z0-9]{20}|instances\/(?!SEU_)/i;
for (const [nome, f] of [['01-atendimento-ia.json', A], ['02-receber-orcamento.json', B]]) {
  const s = JSON.stringify(f);
  const m = s.match(PROIBIDO);
  if (m) { const i = s.indexOf(m[0]); console.error(`SOBROU "${m[0]}" em ${nome}: ...${s.slice(Math.max(0, i - 120), i + 80)}...`); process.exitCode = 1; }
  fs.writeFileSync(path.join(ROOT, 'n8n', nome), JSON.stringify(f, null, 2));
  console.log(`${nome}: ${f.nodes.length} nós`);
}
