/* =====================================================================
   Documento do orçamento (HTML A4) + PDF opcional via Puppeteer.
   Sem Puppeteer instalado, o link /o/:protocolo continua funcionando
   (o cliente imprime / salva como PDF pelo navegador).
   ===================================================================== */
const { brl, ORDEM_CONDICOES } = require('./motor');
const empresa = require('./empresa');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtQtd = (q, un) => (un === 'un' ? q : String(q).replace('.', ',')) + ' ' + un;

const LOGO = `<svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="32" cy="32" r="30" fill="#0a5f8a"/>
  <path d="M8 36c6-5 10-5 16 0s10 5 16 0 10-5 16 0v12a24 24 0 0 1-48 0z" fill="#29c4e8"/>
  <path d="M8 44c6-5 10-5 16 0s10 5 16 0 10-5 16 0" stroke="#fff" stroke-width="2.5" fill="none" opacity=".8"/>
  <circle cx="44" cy="20" r="6" fill="#ffd166"/></svg>`;

function htmlOrcamento(o, condicoesLabels) {
  const r = o.resultado;
  const data = new Date(o.criado_em).toLocaleDateString('pt-BR');
  const linhas = r.linhas.map((l, i) => `
    <tr><td class="n">${i + 1}</td>
      <td><b>${esc(l.nome)}</b><span class="sub">${esc(l.categoria)}${l.info ? ' · ' + esc(l.info) : ''}</span></td>
      <td class="n">${esc(fmtQtd(l.qtd, l.unidade))}</td>
      <td class="n">${l.precos.pix != null ? brl(l.precos.pix) : '—'}</td>
      <td class="n">${l.subtotais.pix != null ? brl(l.subtotais.pix) : '—'}</td></tr>`).join('');
  const consulta = r.sobConsulta.length ? `
    <div class="box warn"><b>Itens sob consulta</b> (o vendedor confirma preço e disponibilidade):
      <ul>${r.sobConsulta.map(s => `<li>${esc(s.nome)} — ${esc(fmtQtd(s.qtd, s.unidade))}</li>`).join('')}</ul></div>` : '';
  const condRows = ORDEM_CONDICOES.filter(c => c in r.totais).map(c => {
    const t = r.totais[c];
    return `<tr><td>${esc(condicoesLabels[c] || c)}</td><td class="n">${t ? brl(t.produtos) : 'consultar'}</td>
      <td class="n">${t && t.frete ? brl(t.frete) : '—'}</td><td class="n"><b>${t ? brl(t.total) : 'consultar'}</b></td></tr>`;
  }).join('');
  const frete = r.frete ? `<p class="note">Frete Fibrapool: R$ 4,50 por km rodado, mínimo R$ 500,00.
    ${r.frete.estimado ? 'Distância não informada: considerado o valor mínimo. O vendedor confirma o frete pelo endereço de entrega.' : `Distância informada: ${esc(r.frete.km)} km.`}</p>` : '';
  const cli = o.cliente || {};

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orçamento ${esc(o.protocolo)} · ${esc(empresa.nome)}</title><style>
*{box-sizing:border-box;margin:0}@page{size:A4;margin:14mm}
body{font-family:Arial,Helvetica,sans-serif;color:#13303d;font-size:12px;max-width:820px;margin:0 auto;padding:18px}
.top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0a8fc2;padding-bottom:12px;margin-bottom:14px}
.brand{display:flex;gap:10px;align-items:center}.brand small{display:block;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#0a8fc2}
.brand strong{font-size:18px}.doc{text-align:right}.doc h1{font-size:17px;color:#0a8fc2}.doc span{display:block;color:#5b7480;font-size:11px}
.cli{display:flex;gap:24px;background:#f1f8fb;border-radius:8px;padding:10px 12px;margin-bottom:12px}.cli div span{display:block;font-size:9.5px;text-transform:uppercase;color:#5b7480;letter-spacing:.06em}
table{width:100%;border-collapse:collapse;margin-bottom:12px}th,td{padding:6px 8px;border-bottom:1px solid #e3eef3;text-align:left;vertical-align:top}
th{background:#eaf5fa;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#4b6875}td.n,th.n{text-align:right;white-space:nowrap}
.sub{display:block;color:#6b8592;font-size:10.5px;margin-top:2px}
.box{border-radius:8px;padding:10px 12px;margin-bottom:12px}.warn{background:#fff7e6;border:1px solid #ffd591}.warn ul{margin:6px 0 0 18px}
.tot{background:#0b3a4f;color:#fff;border-radius:10px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.tot span{text-transform:uppercase;letter-spacing:.08em;font-size:11px;color:#9fe0f5}.tot b{font-size:24px}
.note{font-size:10.5px;color:#5b7480;line-height:1.5;margin-bottom:6px}
.foot{border-top:1px solid #dbe8ee;margin-top:14px;padding-top:8px;font-size:10.5px;color:#7d95a0;display:flex;justify-content:space-between}
.print{position:fixed;right:16px;bottom:16px;background:#0a8fc2;color:#fff;border:0;border-radius:24px;padding:12px 18px;font-weight:700;cursor:pointer}
@media print{.print{display:none}body{padding:0}}
</style></head><body>
<div class="top"><div class="brand">${LOGO}<div><small>${esc(empresa.slogan)}</small><strong>${esc(empresa.nome)}</strong></div></div>
<div class="doc"><h1>Orçamento</h1><span>${esc(o.protocolo)}</span><span>${data}</span></div></div>
<div class="cli"><div><span>Cliente</span>${esc(cli.nome || '—')}</div><div><span>WhatsApp</span>${esc(cli.telefone || '—')}</div>${cli.cidade ? `<div><span>Cidade</span>${esc(cli.cidade)}</div>` : ''}</div>
<table><thead><tr><th class="n">#</th><th>Produto</th><th class="n">Qtd</th><th class="n">Unit. à vista</th><th class="n">Subtotal à vista</th></tr></thead><tbody>${linhas}</tbody></table>
${consulta}
${r.total_a_vista != null ? `<div class="tot"><span>Total à vista (PIX / dinheiro)</span><b>${brl(r.total_a_vista)}</b></div>` : ''}
${condRows ? `<table><thead><tr><th>Condição de pagamento</th><th class="n">Produtos</th><th class="n">Frete</th><th class="n">Total</th></tr></thead><tbody>${condRows}</tbody></table>` : ''}
${frete}
${cli.observacao ? `<p class="note"><b>Observação do cliente:</b> ${esc(cli.observacao)}</p>` : ''}
<p class="note">Orçamento estimado com base na tabela vigente. Valores sujeitos a confirmação de estoque, condições e prazo pelo vendedor. Instalação não inclusa, salvo quando informado pelo vendedor. Validade: ${empresa.validade_dias} dias.</p>
<div class="foot"><span>${esc(empresa.nome)} · ${esc(empresa.cidade)}</span><span>${esc(empresa.contato)}</span></div>
<button class="print" onclick="print()">Salvar / imprimir PDF</button>
</body></html>`;
}

let browserP = null;
async function gerarPDF(html) {
  let puppeteer;
  try { puppeteer = require('puppeteer'); } catch { return null; } // opcional
  if (!browserP) browserP = puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await (await browserP).newPage();
  try {
    await page.setContent(html, { waitUntil: 'networkidle0' });
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true }));
  } finally { await page.close(); }
}

module.exports = { htmlOrcamento, gerarPDF, esc };
