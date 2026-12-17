/* =====================================================================
   Documento do orçamento (HTML A4 para o PDF) — BH Piscinas e Spa
   Mesmo padrão do PDF da Pontual: cabeçalho, um bloco por item com o
   desenho técnico (planta + corte), tabela, total e observações.
   ===================================================================== */
const Motor = require('../public/js/motor');
const empresa = require('./empresa');
const { brl, ORDEM_CONDICOES } = Motor;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = n => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQtd = (q, un) => (un === 'un' ? q : f2(q)) + ' ' + un;

const LOGO = `<svg width="42" height="42" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#0a5f8a"/><path d="M8 36c6-5 10-5 16 0s10 5 16 0 10-5 16 0v12a24 24 0 0 1-48 0z" fill="#29c4e8"/><path d="M8 44c6-5 10-5 16 0s10 5 16 0 10-5 16 0" stroke="#fff" stroke-width="2.5" fill="none" opacity=".8"/><circle cx="44" cy="20" r="6" fill="#ffd166"/></svg>`;

/* desenho de um item: modelo Fibrapool (medidas do nome) ou item por área (medidas do cliente) */
function desenhoItem(l) {
  if (l.medidas && Motor.MODO_AREA[catDe(l)]) return Motor.desenho(catDe(l) === 'vinil' ? 'vinil' : 'capa', l.medidas);
  const d = Motor.dimensoes(l.nome);
  if (d && l.frete) return Motor.desenho('modelo', d, { formato: Motor.formato(l.nome), volume: (l.info || '').split('·')[0].trim() });
  return '';
}
const catDe = l => l.categoria_id || '';

function detalheItem(l) {
  if (l.area && l.medidas) {
    const m = l.medidas;
    const base = `piscina ${f2(m.c)} × ${f2(m.l)}${m.p ? ' × ' + f2(m.p) : ''} m`;
    return l.area.fundo != null ? `${base} · fundo ${f2(l.area.fundo)} m² + paredes ${f2(l.area.paredes)} m²` : `${base} · área ${f2(l.area.total)} m²`;
  }
  return l.info || '';
}

function buildHTML(orc, r, condicoesLabels) {
  const proto = orc.protocolo || ('ORC-' + new Date().getFullYear() + '-' + String(Date.now()).slice(-4));
  const data = new Date().toLocaleDateString('pt-BR');
  const blocks = r.linhas.map((l, i) => {
    const svg = desenhoItem(l);
    const precoUn = l.precos.pix != null ? brl(l.precos.pix) + (l.unidade === 'un' ? '' : '/' + l.unidade) : '—';
    return `<div class="item">
     <div class="ihd"><span class="idx">${i + 1}</span><div><b>${esc(l.nome)}</b><span class="meta">${esc(detalheItem(l))}</span></div><div class="ival">${l.subtotais.pix != null ? brl(l.subtotais.pix) : 'consultar'}</div></div>
     ${svg ? `<div class="draw">${svg}</div>` : ''}
     <table><thead><tr><th>Item</th><th class="n">Qtd</th><th class="n">Unit. à vista</th><th class="n">Subtotal à vista</th></tr></thead>
     <tbody><tr><td>${esc(l.categoria)}</td><td class="n">${esc(fmtQtd(l.qtd, l.unidade))}</td><td class="n">${precoUn}</td><td class="n">${l.subtotais.pix != null ? brl(l.subtotais.pix) : '—'}</td></tr></tbody></table>
   </div>`;
  }).join('');
  const consulta = r.sobConsulta.length ? `<div class="warn"><b>Itens sob consulta</b> (o vendedor confirma preço e disponibilidade):<ul>${r.sobConsulta.map(s => `<li>${esc(s.nome)} · ${esc(fmtQtd(s.qtd, s.unidade))}</li>`).join('')}</ul></div>` : '';
  const condRows = ORDEM_CONDICOES.filter(c => c in r.totais).map(c => {
    const t = r.totais[c];
    return `<tr><td>${esc(condicoesLabels[c] || c)}</td><td class="n">${t ? brl(t.produtos) : 'consultar'}</td><td class="n">${t && t.frete ? brl(t.frete) : '—'}</td><td class="n"><b>${t ? brl(t.total) : 'consultar'}</b></td></tr>`;
  }).join('');
  const frete = r.frete ? `Frete Fibrapool (piscina, spa e banheira): R$ 4,50 por km rodado, mínimo R$ 500,00. ${r.frete.estimado ? 'Distância não informada: entrou o valor mínimo; o vendedor confirma pelo endereço de entrega.' : `Distância informada: ${esc(r.frete.km)} km = ${brl(r.frete.valor)}.`}` : '';

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>
   *{box-sizing:border-box;margin:0}
   @page{size:A4;margin:14mm}
   body{font-family:Arial,Helvetica,sans-serif;color:#182a30;font-size:12px}
   .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0a8fc2;padding-bottom:12px;margin-bottom:16px}
   .brand{display:flex;align-items:center;gap:10px}
   .brand .l1{font-size:9px;letter-spacing:.1em;text-transform:uppercase;color:#0a8fc2}
   .brand .l2{font-size:17px;font-weight:800;letter-spacing:.02em}
   .brand .l2 b{color:#0a8fc2}
   .doc{text-align:right}.doc h1{font-size:16px;color:#0a8fc2}.doc span{font-size:11px;color:#5a6f77;display:block}
   .item{border:1px solid #dbe6ea;border-radius:8px;padding:12px;margin-bottom:14px;page-break-inside:avoid}
   .ihd{display:flex;align-items:center;gap:10px;margin-bottom:8px}
   .ihd .idx{width:22px;height:22px;border-radius:50%;background:#0a8fc2;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex:none}
   .ihd b{font-size:14px}.ihd .meta{display:block;color:#5a6f77;font-size:11px}
   .ihd .ival{margin-left:auto;font-weight:700;color:#0a8fc2;font-size:14px;white-space:nowrap}
   .draw{border:1px solid #eef3f5;border-radius:6px;background:#fff;padding:6px;margin-bottom:8px}
   table{width:100%;border-collapse:collapse;font-size:11.5px}
   th,td{padding:5px 8px;border-bottom:1px solid #eef3f5;text-align:left}
   th{background:#f2f8f9;color:#5a6f77;font-size:10px;text-transform:uppercase;letter-spacing:.04em}
   td.n,th.n{text-align:right;font-family:monospace;white-space:nowrap}
   .warn{background:#fff7e6;border:1px solid #ffd591;border-radius:8px;padding:10px 12px;margin-bottom:14px}.warn ul{margin:6px 0 0 18px}
   .tot{display:flex;justify-content:space-between;align-items:center;background:#0b3a4f;color:#fff;border-radius:10px;padding:14px 18px;margin:6px 0 12px}
   .tot .lbl{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#9fe0f5}
   .tot .val{font-size:24px;font-weight:800}
   .cond{margin-bottom:10px;page-break-inside:avoid}
   .note{margin-top:10px;font-size:10.5px;color:#6b7f86;line-height:1.5}
   .foot{margin-top:16px;border-top:1px solid #dbe6ea;padding-top:10px;font-size:10.5px;color:#8aa0a8;display:flex;justify-content:space-between}
 </style></head><body>
   <div class="top">
     <div class="brand">${LOGO}<div><span class="l1">${esc(empresa.slogan)}</span><div class="l2">BH <b>PISCINAS</b> E SPA</div></div></div>
     <div class="doc"><h1>Orçamento</h1><span>${esc(proto)}</span><span>${data}</span></div>
   </div>
   ${blocks}
   ${consulta}
   ${r.frete ? `<table class="cond"><tbody><tr><td>Frete Fibrapool${r.frete.km ? ' · ' + esc(r.frete.km) + ' km' : ' · mínimo'}</td><td class="n">${brl(r.frete.valor)}</td></tr></tbody></table>` : ''}
   ${r.total_a_vista != null ? `<div class="tot"><span class="lbl">Total estimado à vista (Pix)</span><span class="val">${brl(r.total_a_vista)}</span></div>` : ''}
   ${condRows ? `<table class="cond"><thead><tr><th>Condição de pagamento</th><th class="n">Produtos</th><th class="n">Frete</th><th class="n">Total</th></tr></thead><tbody>${condRows}</tbody></table>` : ''}
   <div class="note">${frete ? esc(frete) + '<br>' : ''}Vinil e capa: área calculada pelas medidas informadas pelo cliente (vinil = fundo + paredes; capa = comprimento × largura), arredondada para cima de 0,1 m². Este orçamento é uma estimativa com base na tabela vigente: a equipe confirma medidas, estoque, condições e prazo no atendimento. Instalação não inclusa, salvo quando informado pelo vendedor. Validade: ${empresa.validade_dias} dias.</div>
   <div class="foot"><span>${esc(empresa.nome)} · ${esc(empresa.cidade)}</span><span>${esc(empresa.contato)}</span></div>
 </body></html>`;
}

/* ===== PDF (Puppeteer). Sem Chromium próprio, usa o Chrome/Edge da máquina (CHROME_PATH). ===== */
let browserP = null;
function lancarNavegador() {
  const args = ['--no-sandbox', '--disable-setuid-sandbox'];
  try { return require('puppeteer').launch({ args }); } catch (e) { /* segue para o core */ }
  const core = require('puppeteer-core');
  const executablePath = process.env.CHROME_PATH || [
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find(p => { try { return require('fs').existsSync(p); } catch { return false; } });
  if (!executablePath) throw new Error('Nenhum Chrome/Chromium encontrado: defina CHROME_PATH');
  return core.launch({ args, executablePath, headless: true });
}
async function gerarPDF(html) {
  if (!browserP) browserP = lancarNavegador();
  const page = await (await browserP).newPage();
  try {
    await page.setContent(html, { waitUntil: 'load' });
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true }));
  } finally { await page.close(); }
}

module.exports = { buildHTML, gerarPDF, esc };
