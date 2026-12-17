/* =====================================================================
   BH Piscinas e Spa — serviço de orçamento
   Mesma arquitetura do sistema da Pontual Temper:
     IA no WhatsApp (n8n) → POST /api/token → link personalizado
     cliente monta o orçamento no site → POST /api/orcamento
     servidor RECALCULA o preço, salva, gera documento/PDF
     e avisa o n8n, que envia ao cliente e aos vendedores no WhatsApp.
   Rodar:  node server.js   (porta 3010)
   ===================================================================== */
try { require('dotenv').config(); } catch { /* dotenv é opcional */ }
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Motor = require('./src/motor');
const criarStore = require('./src/store');
const empresa = require('./src/empresa');
const { htmlOrcamento, gerarPDF } = require('./src/documento');

const PORT = Number(process.env.PORT || 3010);
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const API_KEY = process.env.API_KEY || '';           // protege /api/token (chamado pelo n8n)
const ADMIN_KEY = process.env.ADMIN_KEY || '';       // protege o painel /admin
const N8N_WEBHOOK = process.env.N8N_ORCAMENTO_WEBHOOK || ''; // n8n recebe o orçamento pronto
const EXIGIR_TOKEN = process.env.EXIGIR_TOKEN === 'true'; // true = só aceita orçamento vindo do link da IA
const TOKEN_HORAS = Number(process.env.TOKEN_HORAS || 24);

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'catalogo.json'), 'utf8'));
const CAT = Motor.montarCatalogo(RAW);
const store = criarStore();

/* ---------------- utilidades ---------------- */
const soDigitos = s => String(s || '').replace(/\D/g, '');
const normTel = s => { let d = soDigitos(s); if (d.length === 10 || d.length === 11) d = '55' + d; return d; };
const novoProtocolo = () => 'BHP-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function lerBody(req, limite = 200_000) {
  return new Promise((ok, no) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > limite) { no(new Error('corpo muito grande')); req.destroy(); } });
    req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { no(new Error('JSON inválido')); } });
  });
}
const autorizado = (req, chave, header) => !chave || req.headers[header] === chave
  || new URL(req.url, 'http://x').searchParams.get('key') === chave;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
function estatico(res, arquivo) {
  fs.readFile(arquivo, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('não encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(arquivo)] || 'application/octet-stream' });
    res.end(buf);
  });
}

/* Resumo em texto (vai no WhatsApp do cliente e dos vendedores) */
function resumoTexto(o) {
  const r = o.resultado;
  const l = [`*Orçamento ${o.protocolo}* — ${empresa.nome}`, ''];
  r.linhas.forEach(x => l.push(`• ${x.qtd} ${x.unidade} — ${x.nome}: ${x.subtotais.pix != null ? Motor.brl(x.subtotais.pix) : 'consultar'}`));
  r.sobConsulta.forEach(x => l.push(`• ${x.qtd} ${x.unidade} — ${x.nome}: sob consulta`));
  if (r.frete) l.push(`• Frete: ${Motor.brl(r.frete.valor)}${r.frete.estimado ? ' (mínimo, a confirmar)' : ''}`);
  l.push('');
  for (const c of Motor.ORDEM_CONDICOES) if (c in r.totais) l.push(`${RAW.condicoes[c]}: ${r.totais[c] ? '*' + Motor.brl(r.totais[c].total) + '*' : 'consultar'}`);
  return l.join('\n');
}

async function avisarN8n(o, pdf) {
  if (!N8N_WEBHOOK) return { enviado: false };
  try {
    const r = await fetch(N8N_WEBHOOK, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        protocolo: o.protocolo, telefone: o.cliente.telefone, nome: o.cliente.nome, cidade: o.cliente.cidade,
        total_a_vista: o.resultado.total_a_vista, tem_sob_consulta: o.resultado.sobConsulta.length > 0,
        resumo: resumoTexto(o), link: `${SITE_URL}/o/${o.protocolo}`,
        pdf_url: `${SITE_URL}/o/${o.protocolo}.pdf`, pdf_base64: pdf ? pdf.toString('base64') : null,
      }),
    });
    return { enviado: r.ok };
  } catch (e) { console.error('[n8n] falha ao avisar:', e.message); return { enviado: false }; }
}

/* ---------------- rotas ---------------- */
async function rotear(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, x-admin-key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  /* ---- público: site ---- */
  if (req.method === 'GET' && (p === '/' || p === '/index.html')) return estatico(res, path.join(__dirname, 'public', 'index.html'));
  if (req.method === 'GET' && p === '/admin') return estatico(res, path.join(__dirname, 'public', 'admin.html'));
  if (req.method === 'GET' && p === '/js/motor.js') return estatico(res, path.join(__dirname, 'src', 'motor.js'));
  if (req.method === 'GET' && p.startsWith('/assets/')) {
    const f = path.normalize(path.join(__dirname, 'public', p));
    if (!f.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
    return estatico(res, f);
  }
  if (req.method === 'GET' && p === '/health') return json(res, 200, { ok: true, store: store.tipo, produtos: CAT.produtos.length });

  /* ---- catálogo (site e IA) ---- */
  if (req.method === 'GET' && p === '/api/catalogo') {
    return json(res, 200, { empresa: { nome: empresa.nome, slogan: empresa.slogan, cidade: empresa.cidade, whatsapp: empresa.whatsapp, instagram: empresa.instagram },
      condicoes: RAW.condicoes, frete: RAW.frete, exigir_token: EXIGIR_TOKEN,
      categorias: RAW.categorias.map(c => ({ id: c.id, nome: c.nome, grupo: c.grupo, icone: c.icone, nota: c.nota || null })),
      produtos: CAT.produtos });
  }
  /* Busca para a ferramenta da IA: GET /api/produtos?q=spa 5 lugares */
  if (req.method === 'GET' && p === '/api/produtos') {
    const termos = url.searchParams.get('q') || '';
    const achados = Motor.buscar(CAT, termos, 15).map(x => ({ nome: x.nome, categoria: x.categoria_nome, unidade: x.unidade, info: x.info,
      precos: x.precos || 'sob consulta (escalar para vendedor)', frete: x.frete ? 'frete Fibrapool R$4,50/km, mínimo R$500' : null }));
    return json(res, 200, { termos, total: achados.length, produtos: achados });
  }
  /* Prévia de cálculo (sem salvar) */
  if (req.method === 'POST' && p === '/api/calcular') {
    const b = await lerBody(req);
    return json(res, 200, Motor.calcular(CAT, b.itens, { frete_km: b.frete_km }));
  }

  /* ---- token: chamado pela IA (n8n) ---- */
  if (req.method === 'POST' && p === '/api/token') {
    if (!autorizado(req, API_KEY, 'x-api-key')) return json(res, 401, { error: 'não autorizado' });
    const b = await lerBody(req);
    const telefone = normTel(b.telefone);
    if (telefone.length < 12) return json(res, 400, { error: 'telefone obrigatório' });
    const token = crypto.randomBytes(16).toString('hex');
    const expira_em = new Date(Date.now() + TOKEN_HORAS * 3600e3).toISOString();
    await store.criarToken({ token, telefone, nome_lead: String(b.nome || '').slice(0, 80), expira_em });
    return json(res, 200, { token, url: `${SITE_URL}/?t=${token}`, expira_em });
  }
  if (req.method === 'GET' && p.startsWith('/api/token/')) {
    const t = await store.buscarToken(p.split('/').pop());
    return json(res, 200, t ? { valido: true, nome: t.nome_lead } : { valido: false });
  }

  /* ---- orçamento enviado pelo site ---- */
  if (req.method === 'POST' && p === '/api/orcamento') {
    const b = await lerBody(req);
    let tok = null;
    if (b.token) {
      tok = await store.buscarToken(String(b.token));
      if (!tok) return json(res, 410, { error: 'link expirado ou já utilizado. Peça um novo link no WhatsApp.' });
    } else if (EXIGIR_TOKEN) {
      return json(res, 401, { error: 'abra o link enviado no WhatsApp para fazer o orçamento.' });
    }
    const cliente = {
      nome: String((tok && tok.nome_lead) || b.nome || '').slice(0, 80).trim(),
      telefone: tok ? tok.telefone : normTel(b.telefone),
      cidade: String(b.cidade || '').slice(0, 80).trim(),
      observacao: String(b.observacao || '').slice(0, 500).trim(),
    };
    if (!tok && (!cliente.nome || cliente.telefone.length < 12)) return json(res, 400, { error: 'informe nome e WhatsApp com DDD.' });
    const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 80).map(i => ({ id: String(i.id), qtd: Number(i.qtd) }));
    const resultado = Motor.calcular(CAT, itens, { frete_km: b.frete_km }); // autoridade do servidor
    if (!resultado.linhas.length && !resultado.sobConsulta.length) return json(res, 400, { error: 'nenhum item válido no orçamento.' });

    const o = { protocolo: novoProtocolo(), token: tok ? tok.token : null, cliente, itens, resultado,
      status: 'pendente', origem: tok ? 'link_whatsapp' : 'site', criado_em: new Date().toISOString() };
    await store.salvarOrcamento(o);
    if (tok) await store.usarToken(tok.token);

    let pdf = null;
    try { pdf = await gerarPDF(htmlOrcamento(o, RAW.condicoes)); } catch (e) { console.error('[pdf]', e.message); }
    const aviso = await avisarN8n(o, pdf);
    return json(res, 200, { ok: true, protocolo: o.protocolo, link: `${SITE_URL}/o/${o.protocolo}`,
      total_a_vista: resultado.total_a_vista, whatsapp_enviado: aviso.enviado, resultado });
  }

  /* ---- documento do orçamento ---- */
  if (req.method === 'GET' && p.startsWith('/o/')) {
    const pdfPedido = p.endsWith('.pdf');
    const protocolo = decodeURIComponent(p.slice(3).replace(/\.pdf$/, ''));
    const o = await store.buscarOrcamento(protocolo);
    if (!o) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Orçamento não encontrado'); }
    const html = htmlOrcamento(o, RAW.condicoes);
    if (pdfPedido) {
      const pdf = await gerarPDF(html);
      if (pdf) { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${protocolo}.pdf"` }); return res.end(pdf); }
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  /* ---- painel do vendedor ---- */
  if (p.startsWith('/api/admin/')) {
    if (!autorizado(req, ADMIN_KEY, 'x-admin-key')) return json(res, 401, { error: 'não autorizado' });
    if (req.method === 'GET' && p === '/api/admin/orcamentos') return json(res, 200, await store.listarOrcamentos());
    if (req.method === 'PATCH' && p.startsWith('/api/admin/orcamentos/')) {
      const b = await lerBody(req);
      const ok = ['pendente', 'em_atendimento', 'vendido', 'perdido'].includes(b.status)
        && await store.atualizarStatus(decodeURIComponent(p.split('/').pop()), b.status);
      return json(res, ok ? 200 : 400, { ok });
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('não encontrado');
}

const server = http.createServer((req, res) => rotear(req, res).catch(e => {
  console.error(e);
  if (!res.headersSent) json(res, 500, { error: e.message });
}));

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`BH Piscinas · orçamento na porta ${PORT} · ${CAT.produtos.length} produtos · banco: ${store.tipo}`);
    if (!API_KEY) console.warn('AVISO: API_KEY vazio — /api/token está aberto (ok só para teste local).');
    if (!ADMIN_KEY) console.warn('AVISO: ADMIN_KEY vazio — painel /admin está aberto (ok só para teste local).');
  });
}
module.exports = { server, CAT, RAW };
