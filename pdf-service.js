/* =====================================================================
   Serviço de PDF de Orçamento — BH Piscinas e Spa
   Mesmo papel do pdf-service da Pontual (lá porta 3005, aqui 3006), chamado pelo n8n:
     POST /token  {telefone, nome}            -> {token, url}
         (ferramenta gerar_link_orcamento do agente de IA)
     POST /pdf    {itens, protocolo, frete_km} -> {valor_total, itens, totais, frete, sob_consulta, pdf_base64}
         (fluxo "Receber Orçamento": RECALCULA o preço — o servidor é a autoridade)
   Extra para rodar local sem n8n/nginx:
     GET  /               serve o site (public/)
     POST /dev/webhook-orcamento  imita o fluxo "Receber Orçamento" (DEV_WEBHOOK=1)
   Rodar:  node pdf-service.js
   ===================================================================== */
require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Motor = require('./public/js/motor');
const { buildHTML, gerarPDF } = require('./src/documento');

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'data', 'catalogo.json'), 'utf8'));
const CAT = Motor.montarCatalogo(RAW);
const PORT = Number(process.env.PORT || 3006);
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const TOKEN_HORAS = Number(process.env.TOKEN_HORAS || 24);
const SERVIR_SITE = process.env.SERVIR_SITE !== 'false';
const DEV_WEBHOOK = process.env.DEV_WEBHOOK === '1';

/* ================= banco (pg) — sem DATABASE_URL usa arquivo local (só para teste) ================= */
let pool = null;
if (process.env.DATABASE_URL) { const { Pool } = require('pg'); pool = new Pool({ connectionString: process.env.DATABASE_URL }); }
const DEV_DB = path.join(__dirname, 'data', 'dev-db.json');
const lerDev = () => { try { return JSON.parse(fs.readFileSync(DEV_DB, 'utf8')); } catch { return { link_tokens: {}, orcamentos: {} }; } };
const gravarDev = db => { fs.mkdirSync(path.dirname(DEV_DB), { recursive: true }); fs.writeFileSync(DEV_DB, JSON.stringify(db, null, 1)); };

/* ================= geração de token ================= */
async function gerarToken(telefone, nome) {
  const token = crypto.randomBytes(16).toString('hex');
  const expira = new Date(Date.now() + TOKEN_HORAS * 3600 * 1000).toISOString();
  if (pool) await pool.query('INSERT INTO link_tokens (token,telefone,nome_lead,expira_em) VALUES ($1,$2,$3,$4)', [token, String(telefone), nome || '', expira]);
  else { const db = lerDev(); db.link_tokens[token] = { telefone: String(telefone), nome_lead: nome || '', expira_em: expira, usado: false }; gravarDev(db); }
  return { token, url: SITE_URL + '/?t=' + token };
}

/* ================= cálculo + PDF ================= */
function itensDoSite(itens) {
  // aceita o carrinho do site: [{id, qtd, medidas?}] — preço enviado é ignorado
  return (Array.isArray(itens) ? itens : []).slice(0, 60).map(it => ({
    id: String(it.id || ''), qtd: Number(it.qtd),
    medidas: it.medidas && typeof it.medidas === 'object' ? { c: it.medidas.c, l: it.medidas.l, p: it.medidas.p } : undefined,
  }));
}
async function makePDF(orc) {
  const r = Motor.calcular(CAT, itensDoSite(orc.itens), { frete_km: orc.frete_km });
  if (!r.linhas.length && !r.sobConsulta.length) { const e = new Error('nenhum item válido'); e.status = 400; throw e; }
  const html = buildHTML(orc, r, RAW.condicoes);
  let pdf_base64 = null, pdf_erro = null;
  try { pdf_base64 = (await gerarPDF(html)).toString('base64'); } catch (e) { pdf_erro = String(e.message || e); }
  // itens já prontos para a mensagem do vendedor no n8n (valor = à vista)
  const itens = r.linhas.map(l => ({
    id: l.id, produto: l.nome, categoria: l.categoria, qtd: l.qtd, un: l.unidade,
    detalhe: l.area ? (l.area.fundo != null ? `fundo ${l.area.fundo} + paredes ${l.area.paredes} m²` : `${l.area.total} m²`) : (l.info || ''),
    medidas: l.medidas, valor: l.subtotais.pix ?? null,
  }));
  return {
    valor_total: r.total_a_vista ?? 0, itens, totais: r.totais, frete: r.frete,
    sob_consulta: r.sobConsulta, invalidos: r.invalidos, pdf_base64, pdf_erro, html,
  };
}

/* ================= imitação local do fluxo n8n "Receber Orçamento" ================= */
async function devWebhook(body) {
  const db = lerDev();
  const t = db.link_tokens[body.token];
  if (!t || t.usado || new Date(t.expira_em) < new Date()) return [400, { ok: false, error: 'token inválido ou expirado' }];
  const protocolo = 'ORC-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 9000) + 1000);
  const out = await makePDF({ itens: body.itens, protocolo, frete_km: body.frete_km });
  t.usado = true;
  db.orcamentos[protocolo] = { protocolo, token: body.token, telefone: t.telefone, itens_json: out.itens, valor_total: out.valor_total, status: 'pendente', criado_em: new Date().toISOString() };
  gravarDev(db);
  const dir = path.join(__dirname, 'data', 'pdfs'); fs.mkdirSync(dir, { recursive: true });
  if (out.pdf_base64) fs.writeFileSync(path.join(dir, protocolo + '.pdf'), Buffer.from(out.pdf_base64, 'base64'));
  fs.writeFileSync(path.join(dir, protocolo + '.html'), out.html);
  console.log(`[dev] orçamento ${protocolo} de ${t.telefone}: ${Motor.brl(out.valor_total)} (no n8n real: Z-API manda texto + PDF ao cliente e aos vendedores)`);
  return [200, { ok: true, protocolo, valor_total: out.valor_total }];
}

/* ================= servidor ================= */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
function estatico(req, res) {
  const base = req.url.startsWith('/dev/pdf/') ? path.join(__dirname, 'data', 'pdfs') : path.join(__dirname, 'public');
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/dev\/pdf\//, '/');
  const alvo = path.normalize(path.join(base, rel === '/' ? 'index.html' : rel));
  if (!alvo.startsWith(base) || !fs.existsSync(alvo) || fs.statSync(alvo).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(alvo)] || 'application/octet-stream', 'Cache-Control': alvo.endsWith('.webp') ? 'public, max-age=604800' : 'no-cache' });
  fs.createReadStream(alvo).pipe(res);
}
function parseBody(req) { return new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } }); }); }
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET') {
    if (req.url === '/health') { res.writeHead(200); return res.end('orcamento-pdf ok'); }
    if (SERVIR_SITE || (DEV_WEBHOOK && req.url.startsWith('/dev/pdf/'))) return estatico(req, res);
    res.writeHead(200); return res.end('orcamento-pdf ok');
  }
  try {
    const body = await parseBody(req);
    /* POST /token — gera link com token */
    if (req.url.startsWith('/token')) {
      if (!body.telefone) return json(res, 400, { error: 'telefone obrigatório' });
      return json(res, 200, await gerarToken(body.telefone, body.nome));
    }
    /* POST /pdf — recalcula e gera o PDF */
    if (req.url.startsWith('/pdf')) {
      if (!body.itens || !body.itens.length) return json(res, 400, { error: 'sem itens' });
      const { html, ...out } = await makePDF(body);
      return json(res, 200, out);
    }
    if (DEV_WEBHOOK && req.url.startsWith('/dev/webhook-orcamento')) { const [c, o] = await devWebhook(body); return json(res, c, o); }
    res.writeHead(404); res.end('not found');
  } catch (e) { json(res, e.status || 500, { error: String(e.message || e) }); }
});

if (require.main === module) server.listen(PORT, () => console.log(`orcamento-pdf na porta ${PORT}${SERVIR_SITE ? ' · site em ' + SITE_URL : ''}${DEV_WEBHOOK ? ' · webhook de teste ligado' : ''}`));
module.exports = { makePDF, gerarToken, server, CAT };
