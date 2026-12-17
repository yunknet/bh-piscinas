/* Site de orçamento — BH Piscinas e Spa
   Prévia de preço no navegador (mesmo motor do servidor); o servidor recalcula ao enviar. */
(async function () {
  const $ = id => document.getElementById(id);
  const brl = Motor.brl;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TOKEN = new URLSearchParams(location.search).get('t') || '';
  const CART_KEY = 'bhp-cart';

  const api = await fetch('/api/catalogo').then(r => r.json());
  const raw = { categorias: api.categorias, condicoes: api.condicoes, frete: api.frete };
  const CAT = { produtos: api.produtos, porId: Object.fromEntries(api.produtos.map(p => [p.id, p])), condicoes: api.condicoes, frete: api.frete };
  $('empresaNome').textContent = api.empresa.nome;
  $('slogan').textContent = api.empresa.slogan;

  /* token do link enviado pela IA no WhatsApp */
  let tokenOk = false;
  if (TOKEN) {
    const t = await fetch('/api/token/' + encodeURIComponent(TOKEN)).then(r => r.json()).catch(() => ({}));
    if (t.valido) {
      tokenOk = true;
      $('dadosCliente').hidden = true;
      if (t.nome) $('saudacao').textContent = `Olá, ${t.nome.split(' ')[0]}! Escolha os produtos e o orçamento chega direto no seu WhatsApp.`;
    } else {
      $('saudacao').textContent = 'Este link expirou ou já foi usado. Você ainda pode montar o orçamento abaixo informando seu WhatsApp, ou pedir um novo link no atendimento.';
    }
  } else if (api.exigir_token) {
    $('saudacao').textContent = 'Para montar seu orçamento, peça o link no nosso WhatsApp.';
  }

  /* carrinho: { id: qtd } */
  let cart = {};
  try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '{}'); } catch { cart = {}; }
  for (const id of Object.keys(cart)) if (!CAT.porId[id]) delete cart[id];
  const salvar = () => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {} };

  /* ---------- catálogo ---------- */
  const grupos = [...new Set(api.categorias.map(c => c.grupo))];
  let grupoSel = grupos[0];
  let busca = '';
  $('grupos').innerHTML = grupos.map(g => `<button class="chip" data-g="${esc(g)}">${esc(g)}</button>`).join('');
  $('grupos').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; grupoSel = b.dataset.g; busca = ''; $('busca').value = ''; renderLista(); };
  $('busca').oninput = e => { busca = e.target.value.trim(); renderLista(); };
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function cardProduto(p) {
    const pr = p.precos;
    const parcelas = pr ? ['12x', '9x', '6x', '3x'].find(c => pr[c]) : null;
    const preco = pr
      ? `<div class="preco"><b>${brl(pr.pix)}</b><small>à vista${p.unidade !== 'un' ? ' / ' + p.unidade : ''}</small></div>
         ${parcelas ? `<div class="parc">ou ${parcelas} de ${brl(pr[parcelas] / parseInt(parcelas))} (${brl(pr[parcelas])})</div>` : '<div class="parc">parcelado: consultar</div>'}`
      : '<div class="consulta">Preço sob consulta</div>';
    const step = p.unidade === 'un' ? 1 : 0.5;
    return `<article class="prod ${cart[p.id] ? 'no' : ''}" data-id="${p.id}">
      <h3>${esc(p.nome)}</h3>${p.info ? `<div class="info">${esc(p.info)}</div>` : ''}
      ${preco}
      <div class="add"><input type="number" min="${step}" step="${step}" value="${cart[p.id] || 1}" aria-label="Quantidade${p.unidade !== 'un' ? ' em ' + p.unidade : ''}">
      <button class="btn add-b">${cart[p.id] ? 'Atualizar' : 'Adicionar'}${p.unidade !== 'un' ? ' (' + p.unidade + ')' : ''}</button></div>
    </article>`;
  }

  function renderLista() {
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', !busca && c.dataset.g === grupoSel));
    let html = '';
    if (busca) {
      const achados = Motor.buscar(CAT, busca, 60);
      html = `<div class="cat-h"><h2>Resultados para “${esc(busca)}”</h2><span>${achados.length} produto(s)</span></div>`
        + (achados.length ? `<div class="grid">${achados.map(cardProduto).join('')}</div>` : '<p class="vazio">Nada encontrado. Fale com a gente no WhatsApp que verificamos.</p>');
    } else {
      for (const c of api.categorias.filter(c => c.grupo === grupoSel)) {
        const ps = CAT.produtos.filter(p => p.categoria === c.id);
        html += `<div class="cat-h"><h2>${esc(c.nome)}</h2><span>${ps.length} itens</span></div>`
          + (c.nota ? `<div class="nota">${esc(c.nota)}</div>` : '')
          + `<div class="grid">${ps.map(cardProduto).join('')}</div>`;
      }
    }
    $('lista').innerHTML = html;
  }
  $('lista').onclick = e => {
    const b = e.target.closest('.add-b'); if (!b) return;
    const card = b.closest('.prod'); const q = Number(card.querySelector('input').value);
    if (!(q > 0)) return;
    cart[card.dataset.id] = q; salvar(); renderLista(); renderCart();
  };

  /* ---------- carrinho e totais ---------- */
  function calcular() {
    return Motor.calcular(CAT, Object.entries(cart).map(([id, qtd]) => ({ id, qtd })), { frete_km: $('freteKm').value });
  }
  function renderCart() {
    const ids = Object.keys(cart);
    $('cartCount').textContent = ids.length;
    if (!ids.length) {
      $('cartItens').innerHTML = '<p class="vazio">Nenhum item ainda. Toque em <b>Adicionar</b> nos produtos.</p>';
      $('totais').innerHTML = ''; $('form').hidden = true; $('freteBox').hidden = true; $('fabTotal').textContent = brl(0); return;
    }
    const r = calcular();
    $('cartItens').innerHTML = ids.map(id => {
      const p = CAT.porId[id]; const l = r.linhas.find(x => x.id === id);
      const sug = p.sugere_id && !cart[p.sugere_id] ? CAT.porId[p.sugere_id] : null;
      return `<div class="ci" data-id="${id}"><span class="nm">${esc(p.nome)}</span>
        <span class="vl">${l ? brl(l.subtotais.pix) : 'consultar'}</span>
        <span class="ctl"><input type="number" min="0" step="${p.unidade === 'un' ? 1 : 0.5}" value="${cart[id]}"> ${esc(p.unidade)}
        <button class="x" type="button">remover</button></span>
        ${sug ? `<div class="sug"><span>Combina com <b>${esc(sug.nome)}</b> (${brl(sug.precos.pix)})</span><button type="button" data-add="${sug.id}">Adicionar</button></div>` : ''}
      </div>`;
    }).join('');
    $('freteBox').hidden = !r.frete;
    const linhasTot = Motor.ORDEM_CONDICOES.filter(c => c in r.totais).map(c => {
      const t = r.totais[c];
      return `<tr class="${c === 'pix' ? 'best' : ''}"><td>${esc(api.condicoes[c])}</td><td>${t ? brl(t.total) : 'consultar'}</td></tr>`;
    }).join('');
    $('totais').innerHTML = (linhasTot ? `<table>${linhasTot}</table>` : '')
      + (r.frete ? `<div class="aviso">Inclui frete de ${brl(r.frete.valor)}${r.frete.estimado ? ' (mínimo; o vendedor confirma pela distância)' : ''}.</div>` : '')
      + (r.sobConsulta.length ? `<div class="aviso">${r.sobConsulta.length} item(ns) sob consulta: o vendedor informa o preço.</div>` : '')
      + (Object.values(r.totais).some(t => t === null) ? '<div class="aviso">Algumas condições não valem para todos os itens: o vendedor confirma.</div>' : '');
    $('fabTotal').textContent = r.total_a_vista != null ? brl(r.total_a_vista) + ' à vista' : 'ver orçamento';
    $('form').hidden = false;
  }
  $('cartItens').addEventListener('change', e => {
    const row = e.target.closest('.ci'); if (!row || e.target.tagName !== 'INPUT') return;
    const q = Number(e.target.value); if (q > 0) cart[row.dataset.id] = q; else delete cart[row.dataset.id];
    salvar(); renderCart(); renderLista();
  });
  $('cartItens').addEventListener('click', e => {
    const row = e.target.closest('.ci'); if (!row) return;
    if (e.target.classList.contains('x')) { delete cart[row.dataset.id]; }
    else if (e.target.dataset.add) { cart[e.target.dataset.add] = 1; }
    else return;
    salvar(); renderCart(); renderLista();
  });
  $('freteKm').oninput = renderCart;
  $('cartFab').onclick = () => $('cart').scrollIntoView({ behavior: 'smooth' });

  /* ---------- envio ---------- */
  $('form').onsubmit = async e => {
    e.preventDefault();
    const btn = $('enviar'); const antigo = btn.textContent;
    document.querySelectorAll('.erro').forEach(x => x.remove());
    btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const body = { token: tokenOk ? TOKEN : '', itens: Object.entries(cart).map(([id, qtd]) => ({ id, qtd })),
        frete_km: $('freteKm').value || null, nome: $('nome').value, telefone: $('telefone').value,
        cidade: $('cidade').value, observacao: $('obs').value, origem: 'formulario_web' };
      const r = await fetch('/api/orcamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Não foi possível enviar.');
      cart = {}; salvar();
      $('okMsg').textContent = (d.whatsapp_enviado ? 'Enviamos o orçamento no seu WhatsApp. ' : '')
        + `Protocolo ${d.protocolo}` + (d.total_a_vista != null ? ` · ${brl(d.total_a_vista)} à vista.` : '.') + ' Um vendedor vai confirmar com você.';
      $('okLink').href = d.link;
      if (api.empresa.whatsapp) {
        $('okWa').hidden = false;
        $('okWa').href = `https://wa.me/${api.empresa.whatsapp}?text=${encodeURIComponent('Olá! Fiz o orçamento ' + d.protocolo + ' no site.')}`;
      }
      $('ok').hidden = false;
    } catch (err) {
      btn.insertAdjacentHTML('afterend', `<div class="erro">${esc(err.message)}</div>`);
    } finally { btn.disabled = false; btn.textContent = antigo; }
  };

  renderLista(); renderCart();
})();
