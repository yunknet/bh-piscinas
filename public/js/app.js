/* Telas do orçamento. O cálculo fica em motor.js (o mesmo do servidor); fotos e textos em conteudo.js. */
(function () {
  const CFG = window.BH_CONFIG || {};
  const TOKEN = new URLSearchParams(location.search).get('t') || '';
  const { SECOES, GRUPOS, foto, explica, partesKit } = window.Conteudo;
  const $ = id => document.getElementById(id);
  const brl = Motor.brl;
  const f2 = n => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lerNum = s => { const n = parseFloat(String(s).replace(',', '.')); return isFinite(n) ? n : 0; };
  const NOMES_COND = { pix: 'À vista no Pix', debito: 'Débito', '3x': '3x', '6x': '6x', '9x': '9x', '12x': '12x' };
  const img = (n, alt = '', p = true) => `<img src="img/${n}${p ? '-p' : ''}.webp" alt="${esc(alt)}" ${p ? 'loading="lazy"' : ''} width="${p ? 560 : 1280}" height="${p ? 373 : 853}">`;

  let CAT = null, orc = [], cond = 'pix', km = '', enviando = false;
  let tela = null;                       // { tipo, sec, p, grupo }
  let conf = { kit: false, op: null, med: { c: '', l: '', p: '' }, feito: false };

  /* o orçamento em andamento sobrevive a um recarregar da página */
  const CHAVE = 'bhp-orc-' + TOKEN;
  const guardar = () => { try { sessionStorage.setItem(CHAVE, JSON.stringify({ orc, cond, km })); } catch (e) {} };
  function recuperar() {
    try { const s = JSON.parse(sessionStorage.getItem(CHAVE) || 'null'); if (s) { orc = s.orc.filter(i => CAT.porId[i.id]); cond = s.cond; km = s.km; } } catch (e) {}
  }

  const doGrupo = g => CAT.produtos.filter(p => p.categoria === g);
  const pix = p => (p.precos && p.precos.pix != null ? p.precos.pix : null);
  const secaoDe = p => SECOES.find(s => s.grupos.includes(p.categoria));
  const calc = itens => Motor.calcular(CAT, itens, { frete_km: lerNum(km) });
  const nomeModelo = p => p.nome.replace(/\s*\d+,\d+ x .*$/, '');
  const medTxt = p => { const d = Motor.dimensoes(p.nome); return d ? `${f2(d.c)} × ${f2(d.l)} m` : ''; };
  const precoHTML = (p, sufixo) => pix(p) != null
    ? `<b class="num">${brl(pix(p))}</b>${sufixo ? `<small>${sufixo}</small>` : ''}` : '<b>Sob consulta</b><small>a equipe confirma o preço</small>';

  /* ================= desenho simples com as medidas ================= */
  function planta(d, formato) {
    const e = Math.min(250 / d.c, 150 / d.l), w = d.c * e, h = d.l * e, x = 180 - w / 2, y = 112 - h / 2;
    const at = 'fill="#a9dbe3" stroke="#fff" stroke-width="5"';
    let s;
    if (formato === 'feijao') s = `<path transform="translate(${x} ${y}) scale(${w / 100} ${h / 100})" vector-effect="non-scaling-stroke" d="M24 4C42 0 48 16 64 14C86 10 100 26 100 52C100 82 84 100 58 97C28 100 0 84 0 50C0 24 8 8 24 4Z" ${at}/>`;
    else {
      const r = formato === 'spa' ? Math.min(w, h) * .16 : 12;
      s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${at}/>`;
      if (formato === 'praia') s += `<rect x="${x + 3}" y="${y + 3}" width="${w * .22}" height="${h - 6}" rx="9" fill="#d8f0f2"/>`;
      if (formato === 'spa') s += `<rect x="${x + w * .2}" y="${y + h * .2}" width="${w * .6}" height="${h * .6}" rx="${r * .8}" fill="#8accd8"/>`;
    }
    const t = 'font-family="Figtree,sans-serif" font-size="15" font-weight="700" fill="#0d2b4e" text-anchor="middle"', ln = 'stroke="#7d94a3" stroke-width="1.5"';
    return `<svg viewBox="0 0 360 212" role="img" aria-label="Vista de cima: ${f2(d.c)} por ${f2(d.l)} metros">
      <rect x="${x - 9}" y="${y - 9}" width="${w + 18}" height="${h + 18}" rx="16" fill="#eee7db"/>${s}
      <path d="M${x} ${y - 16}H${x + w}M${x} ${y - 20}v8M${x + w} ${y - 20}v8M${x + w + 16} ${y}V${y + h}M${x + w + 12} ${y}h8M${x + w + 12} ${y + h}h8" ${ln}/>
      <text x="180" y="${y - 23}" ${t}>${f2(d.c)} m</text><text transform="translate(${x + w + 34} 112) rotate(90)" ${t}>${f2(d.l)} m</text></svg>`;
  }

  /* ================= telas ================= */
  function telaInicio() {
    return `<div class="cab"><h1>Monte seu orçamento</h1><p>Escolha o que você procura. Você vê o preço na hora e pode juntar vários produtos no mesmo orçamento.</p></div>
      <div class="grade inicio">${SECOES.map(s => `<a class="cartao" href="#/${s.slug}"><div class="ft">${img(s.foto)}</div><div class="tx"><h2>${s.nome}</h2><span class="fraco pq">${s.resumo}</span></div></a>`).join('')}</div>`;
  }
  const volta = (href, txt) => `<a class="volta" href="${href}"><span aria-hidden="true">←</span> ${esc(txt)}</a>`;

  function telaModelos(s) {
    return volta('#/', 'Todos os produtos') + `<div class="cab"><h1>${s.nome}</h1><p>${s.texto}</p></div>
      <div class="grade">${doGrupo(s.grupos[0]).map(p => `<a class="cartao" href="#/${s.slug}/${p.id}"><div class="ft">${img(foto(p))}</div>
        <div class="tx"><h2>${esc(nomeModelo(p))}</h2><span class="fraco pq">${medTxt(p)} · ${esc(p.info.split('·')[0].trim())}</span><div class="preco">${precoHTML(p, 'à vista, sem o frete')}</div></div></a>`).join('')}</div>
      <p class="leg">Imagens ilustrativas.</p>`;
  }

  function telaModelo(s, p) {
    const d = Motor.dimensoes(p.nome), [litros, peso] = p.info.split('·').map(x => x.trim());
    const kit = p.sugere_id && CAT.porId[p.sugere_id], lug = (p.nome.match(/(\d+) Lugares/i) || [])[1];
    const oque = p.categoria === 'piscinas-fibra'
      ? (/praia/i.test(p.nome) ? 'Tem uma "prainha": uma parte bem rasa, boa para crianças ou para deitar e tomar sol com os pés na água.' : `Piscina pronta, em peça única de fibra. Com ${f2(d.p)} m de profundidade, recebe ${litros} de água.`)
      : (lug ? `Spa de fibra com ${lug} lugares. Recebe ${litros} de água.` : `Banheira de fibra para duas pessoas. Recebe ${litros} de água.`);
    return volta('#/' + s.slug, s.nome) + `<div class="prod"><div>
        <div class="fotao">${img(foto(p), nomeModelo(p), false)}</div><p class="leg">Imagem ilustrativa.</p>
        <details class="planta"><summary>Ver desenho com as medidas</summary>${planta(d, Motor.formato(p.nome))}</details></div>
      <div><h1>${esc(nomeModelo(p))}</h1><p class="fraco" style="margin-top:6px">${oque}</p>
        <div class="bloco"><div class="meds"><div><span>Comprimento</span><b>${f2(d.c)} m</b></div><div><span>Largura</span><b>${f2(d.l)} m</b></div><div><span>Profundidade</span><b>${f2(d.p)} m</b></div>
          <div><span>Água</span><b>${esc(litros)}</b></div>${peso ? `<div><span>Peso vazia</span><b>${esc(peso)}</b></div>` : ''}</div></div>
        ${kit ? `<div class="bloco"><h2>Quer com hidromassagem?</h2><div class="kit" id="kitBox"><label><span class="ft">${img('hidro')}</span>
            <span><b>Kit de hidromassagem</b><br><span class="fraco pq">Jatos, bomba, aquecedor e LED</span><br><span class="num">+ ${brl(pix(kit))}</span></span>
            <input type="checkbox" id="kit" aria-label="Incluir kit de hidromassagem"></label>
            <div class="pe"><button class="lk pq" data-info="${kit.id}">O que vem no kit?</button></div></div></div>` : ''}
        <div class="bloco" id="fecha"></div></div></div>`;
  }

  function telaArea(s) {
    const vinil = s.grupos[0] === 'vinil', ops = doGrupo(s.grupos[0]).filter(p => p.unidade === 'm²'), extra = doGrupo(s.grupos[0]).filter(p => p.unidade !== 'm²');
    const campo = (k, rot, ex) => `<div class="campo"><label for="m-${k}">${rot}</label><div class="cx"><input id="m-${k}" data-med="${k}" inputmode="decimal" autocomplete="off" placeholder="${ex}" value="${esc(conf.med[k])}"><span class="fraco">m</span></div></div>`;
    return volta('#/', 'Todos os produtos') + `<div class="cab"><h1>${s.nome}</h1><p>${s.texto}</p></div>
      <div class="prod"><div><div class="fotao" id="fotoArea"></div><p class="leg">Imagem ilustrativa.</p><div id="desenho"></div></div>
      <div><h2>Medidas da sua piscina</h2><p class="fraco pq" style="margin:4px 0 12px">Pode ser aproximado. A equipe confere antes de fechar.</p>
        <div class="campos">${campo('c', 'Comprimento', 'ex.: 8')}${campo('l', 'Largura', 'ex.: 4')}${vinil ? campo('p', 'Profundidade', 'ex.: 1,40') : ''}</div><p class="aviso" id="avisoMed" role="alert" hidden></p>
        <div class="bloco"><h2>${vinil ? 'Qual vinil?' : 'Qual capa?'}</h2>${vinil ? '<p class="fraco pq" style="margin:-4px 0 12px">O número no nome é a espessura, em milímetros. As marcas e espessuras mudam o preço por metro.</p>' : ''}
          <div class="ops" role="radiogroup">${ops.map(p => `<label class="op" data-op="${p.id}"><input type="radio" name="op" value="${p.id}"><b>${esc(p.nome)}</b><span class="num">${brl(pix(p))}/m²</span><p>${esc(explica(p))}</p></label>`).join('')}</div></div>
        <div class="bloco" id="fecha"></div></div></div>
      ${extra.length ? `<h2 style="margin:36px 0 12px">Também para a sua capa</h2><div class="lista" id="lista">${extra.map(linha).join('')}</div>` : ''}`;
  }

  function linha(p) {
    const n = (orc.find(i => i.id === p.id && !i.medidas) || {}).qtd || 0;
    const ac = n ? `<div class="qtd" data-de="${p.id}"><button data-menos="${p.id}" aria-label="Menos um">−</button><span class="num">${n}</span><button data-mais="${p.id}" aria-label="Mais um">+</button></div>`
      : `<button class="bt claro" data-mais="${p.id}" aria-label="Adicionar ${esc(p.nome)}">Adicionar</button>`;
    return `<div class="lin" id="lin-${p.id}"><div><h3>${esc(p.nome)}</h3><p>${esc(explica(p))}</p>${p.categoria === 'kits-hidro' ? `<button class="lk pq" data-info="${p.id}">O que vem no kit?</button>` : ''}</div>
      <div class="ac"><div class="preco">${precoHTML(p, p.unidade === 'm' ? 'por metro, à vista' : 'à vista')}</div>${ac}</div></div>`;
  }
  function telaLista(s, g) {
    const G = GRUPOS[g], prods = doGrupo(g);
    return volta('#/', 'Todos os produtos') + `<div class="cab"><h1>${s.nome}</h1></div>
      ${s.grupos.length > 1 ? `<nav class="abas" aria-label="Tipos">${s.grupos.map(x => `<a href="#/${s.slug}/${x}" ${x === g ? 'aria-current="page"' : ''}>${GRUPOS[x].curto}</a>`).join('')}</nav>` : ''}
      <div class="faixa"><div class="ft">${img(G.foto)}</div><div>${s.grupos.length > 1 ? `<h2>${G.curto}</h2>` : '<h2>Para que serve</h2>'}<p class="fraco" style="margin-top:4px;max-width:60ch">${G.texto}</p><p class="leg">Imagem ilustrativa.</p></div></div>
      ${prods.length > 14 ? `<input class="busca" id="busca" type="search" placeholder="Procurar em ${G.curto.toLowerCase()}" aria-label="Procurar">` : ''}
      <div class="lista" id="lista">${prods.map(linha).join('')}</div>`;
  }

  function telaEnviado() {
    return `<div class="enviado"><div class="fotao">${img('piscina-600', '', false)}</div><h1>Orçamento enviado</h1><p class="fraco" style="margin:8px 0 20px">Ele já está no seu WhatsApp. Volte para a conversa com a BH Piscinas e Spa: a equipe confirma medidas, estoque e prazo com você.</p><a class="bt claro" href="#/">Voltar aos produtos</a></div>`;
  }

  /* ================= partes que mudam sem redesenhar a tela ================= */
  function itensDaTela() {
    if (!tela) return [];
    if (tela.tipo === 'modelo') { const l = [{ id: tela.p.id, qtd: 1 }]; if (conf.kit && tela.p.sugere_id) l.push({ id: tela.p.sugere_id, qtd: 1 }); return l; }
    if (tela.tipo === 'area' && conf.op) { const m = { c: lerNum(conf.med.c), l: lerNum(conf.med.l) }; if (tela.sec.grupos[0] === 'vinil') m.p = lerNum(conf.med.p); return [{ id: conf.op, qtd: 1, medidas: m }]; }
    return [];
  }
  function resumoTela() {
    const its = itensDaTela(), r = Motor.calcular(CAT, its, {});
    const ok = r.linhas.length > 0, tot = ok ? r.linhas.reduce((s, l) => s + (l.subtotais.pix || 0), 0) : 0;
    let sub = '';
    if (ok && tela.tipo === 'modelo') { const t = r.totais['12x']; sub = t ? `à vista, ou 12x de ${brl(t.produtos / 12)}` : 'à vista, peça e kit'; }
    if (ok && tela.tipo === 'area') { const a = r.linhas[0].area; sub = `à vista · ${f2(a.total)} m²`; }
    return { ok, tot, sub, area: ok && r.linhas[0].area };
  }
  function pintarFecha() {
    const el = $('fecha'); if (!el) return pintarBarra();
    const r = resumoTela();
    const bt = conf.feito ? '<a class="bt" href="#/orcamento">Adicionado. Ver orçamento</a>' : `<button class="bt" data-add ${r.ok ? '' : 'disabled'}>Adicionar ao orçamento</button>`;
    el.innerHTML = `<div class="fecha"><div class="preco">${r.ok ? `<b class="num">${brl(r.tot)}</b><small>${r.sub}</small>` : '<small>Preencha as medidas para ver o valor.</small>'}</div>${bt}</div>
      ${r.area ? `<p class="fraco pq" style="margin-top:10px">${r.area.fundo != null ? `São ${f2(r.area.fundo)} m² no fundo e ${f2(r.area.paredes)} m² nas paredes.` : 'Área da água, de borda a borda.'}</p>` : ''}
      ${tela.tipo === 'modelo' ? '<p class="fraco pq" style="margin-top:10px">O frete é calculado no orçamento, pela distância até você.</p>' : ''}`;
    if ($('kitBox')) { $('kitBox').classList.toggle('on', conf.kit); $('kit').checked = conf.kit; }
    pintarBarra();
  }
  function pintarArea() {
    const p = CAT.porId[conf.op], m = itensDaTela()[0].medidas, vinil = 'p' in m, f = foto(p);
    document.querySelectorAll('.op').forEach(o => { const on = o.dataset.op === conf.op; o.classList.toggle('on', on); o.querySelector('input').checked = on; });
    if ($('fotoArea').dataset.f !== f) { $('fotoArea').dataset.f = f; $('fotoArea').innerHTML = img(f, p.nome, false); }
    const cheio = m.c > 0 && m.l > 0 && (!vinil || m.p > 0), r = resumoTela();
    $('avisoMed').hidden = !(cheio && !r.ok);
    $('avisoMed').textContent = 'Confira as medidas: até 30 m de comprimento e largura' + (vinil ? ' e até 4 m de profundidade.' : '.');
    $('desenho').innerHTML = m.c > 0 && m.l > 0 && m.c <= 30 && m.l <= 30 ? `<div class="planta" style="padding-top:14px">${planta(m, 'retangular')}</div>` : '';
    pintarFecha();
  }
  function pintarBarra() {
    const b = $('barra'), n = orc.length;
    if (tela && (tela.tipo === 'modelo' || tela.tipo === 'area') && !conf.feito) {
      const r = resumoTela();
      if (r.ok) { b.hidden = false; b.innerHTML = `<div class="preco"><b class="num">${brl(r.tot)}</b><small>${tela.tipo === 'modelo' && conf.kit ? 'à vista, com hidro' : 'à vista'}</small></div><button class="bt" data-add>Adicionar</button>`; return; }
    }
    if (!n || (tela && (tela.tipo === 'orcamento' || tela.tipo === 'enviado'))) { b.hidden = true; return; }
    const t = calc(orc).totais.pix;
    b.hidden = false;
    b.innerHTML = `<div class="preco"><b class="num">${t ? brl(t.total) : 'Sob consulta'}</b><small>${n} ${n > 1 ? 'itens' : 'item'}${t ? ', à vista' : ''}</small></div><a class="bt" href="#/orcamento">Ver orçamento</a>`;
  }

  /* ================= orçamento ================= */
  const linhaDe = (r, it) => r.linhas.find(x => x.id === it.id && JSON.stringify(x.medidas) === JSON.stringify(it.medidas || null));
  function pintarOrc() {
    $('conta').textContent = orc.length;
    const alvo = tela && tela.tipo === 'orcamento' ? $('main') : $('lado');
    if (alvo === $('main')) $('lado').innerHTML = '';
    const H = alvo === $('main') ? 'h1' : 'h2', cab = alvo === $('main') ? volta('#/', 'Adicionar mais produtos') : '';
    if (!orc.length) { alvo.innerHTML = `${cab}<${H}>Seu orçamento</${H}><p class="vazio">Nenhum produto ainda. O que você adicionar aparece aqui, com o total.</p>`; return pintarBarra(); }
    const r = calc(orc), disp = Motor.ORDEM_CONDICOES.filter(k => k in r.totais);
    if (disp.length && !r.totais[cond]) cond = disp.find(k => r.totais[k]) || disp[0];
    const t = r.totais[cond];
    const itens = orc.map((it, i) => {
      const p = CAT.porId[it.id], l = linhaDe(r, it), m = it.medidas;
      const det = m && l ? `${f2(m.c)} × ${f2(m.l)}${m.p ? ' × ' + f2(m.p) : ''} m, ${f2(l.area.total)} m²` : p.frete ? medTxt(p) : '';
      const v = l && l.subtotais[cond] != null ? brl(l.subtotais[cond]) : 'Sob consulta';
      return `<div class="it"><div class="ft">${img(foto(p))}</div><div><b>${esc(p.frete ? nomeModelo(p) : p.nome)}</b>${det ? `<span class="fraco pq">${det}</span>` : ''}</div>
        <div class="l2">${m ? '' : `<div class="qtd"><button data-imenos="${i}" aria-label="${it.qtd > 1 ? 'Menos um' : 'Remover'}">−</button><span class="num">${it.qtd}</span><button data-imais="${i}" aria-label="Mais um">+</button></div>`}<span class="num">${v}</span>${m ? `<button class="tirar" data-tirar="${i}" aria-label="Remover ${esc(p.nome)}">Remover</button>` : ''}</div></div>`;
    }).join('');
    const pag = disp.filter(k => r.totais[k]).map(k => {
      const x = r.totais[k], n = parseInt(k) || 1;
      return `<label ><input type="radio" name="cond" value="${k}" ${k === cond ? 'checked' : ''} ><span>${NOMES_COND[k]}</span><span class="num">${n > 1 ? `de ${brl(x.total / n)}` : brl(x.total)}</span></label>`;
    }).join('');
    const foco = document.activeElement && document.activeElement.id === 'km' ? document.activeElement.selectionStart : null;
    alvo.innerHTML = `<div class="orc">${cab}<${H}>Seu orçamento</${H}>${itens}
      ${r.frete ? `<div class="sec"><h3>Frete da piscina ou spa</h3><p class="fraco pq">R$ 4,50 por km rodado, mínimo de R$ 500,00.</p>
        <div class="campo"><label for="km">Distância até você</label><div class="cx"><input id="km" inputmode="numeric" autocomplete="off" value="${esc(km)}" placeholder="não sei"><span class="fraco">km</span></div></div>
        <p class="pq"><b class="num">${brl(r.frete.valor)}</b>${r.frete.estimado ? '<span class="fraco"> (valor mínimo; a equipe confirma pelo endereço)</span>' : ''}</p></div>` : ''}
      ${disp.length ? `<div class="sec"><h3>Forma de pagamento</h3><div class="pag">${pag}</div>${disp.filter(k => r.totais[k]).length === 1 ? '<p class="fraco pq" style="margin-top:6px">Algum item só tem preço à vista na tabela. Para parcelar tudo, a equipe consulta para você.</p>' : ''}</div>` : ''}
      ${r.sobConsulta.length ? `<div class="sec"><p class="pq">A equipe confirma o preço de: ${r.sobConsulta.map(s => esc(s.nome)).join(', ')}.</p></div>` : ''}
      <div class="tot"><span class="fraco">Total estimado${t && cond !== 'pix' ? ` · ${NOMES_COND[cond].toLowerCase()}` : t ? ' à vista' : ''}</span><b class="num">${t ? brl(t.total) : 'Sob consulta'}</b></div>
      <button class="bt cheio" id="enviar" ${enviando ? 'disabled' : ''}>${enviando ? 'Enviando...' : 'Enviar pelo WhatsApp'}</button>
      <p class="fraco pq" style="margin-top:10px">Valor estimado. A equipe confirma medidas, estoque, condições e prazo.</p></div>`;
    if (foco != null && $('km')) { $('km').focus(); $('km').setSelectionRange(foco, foco); }
    pintarBarra();
  }
  function mudou() { guardar(); pintarOrc(); }
  function somar(id, n) {
    const i = orc.findIndex(x => x.id === id && !x.medidas);
    if (i < 0) { if (n > 0) orc.push({ id, qtd: n }); } else { orc[i].qtd = Math.min(500, orc[i].qtd + n); if (orc[i].qtd <= 0) orc.splice(i, 1); }
  }
  function atualizarLinha(id, foco) {
    const el = $('lin-' + id); if (!el) return;
    el.outerHTML = linha(CAT.porId[id]);
    const b = $('lin-' + id).querySelector(`[data-${foco}]`) || $('lin-' + id).querySelector('[data-mais]'); if (b) b.focus();
  }
  let tmr;
  function recado(txt) { const r = $('recado'); r.textContent = txt; r.hidden = false; clearTimeout(tmr); tmr = setTimeout(() => { r.hidden = true; }, 3500); }

  /* ================= explicação ================= */
  function abrirInfo(id) {
    const p = CAT.porId[id];
    $('info').innerHTML = `<div class="ft">${img('hidro', '', false)}</div><div class="cp"><h2>${esc(p.nome)}</h2><p class="fraco" style="margin-top:6px">É o que transforma a peça de fibra em hidromassagem. Sem o kit, você leva só a peça. Vem com:</p>
      <dl>${partesKit(p.info).map(x => `<dt>${esc(x.nome)}</dt><dd>${esc(x.txt)}</dd>`).join('')}</dl><p style="margin-bottom:16px"><b class="num">${brl(pix(p))}</b> <span class="fraco">à vista. Para parcelar, consulte a equipe.</span></p><button class="bt cheio" data-fechar autofocus>Entendi</button></div>`;
    $('info').showModal(); $('info').scrollTop = 0;
  }

  /* ================= envio (mesmo formato que o n8n já recebe) ================= */
  async function enviar() {
    if (!orc.length || enviando) return;
    const r = calc(orc), kmN = lerNum(km);
    const itens = orc.map(it => { const l = linhaDe(r, it); return { id: it.id, qtd: it.qtd, medidas: it.medidas || null, produto: CAT.porId[it.id].nome, valor: l ? l.subtotais.pix : null }; });
    const total = r.total_a_vista || 0;
    if (!TOKEN) {
      const ls = itens.map((i, n) => { const l = linhaDe(r, orc[n]); return `• ${i.produto} (${l && l.area ? f2(l.area.total) + ' m²' : i.qtd + ' ' + CAT.porId[i.id].unidade}) = ${i.valor != null ? brl(i.valor) : 'consultar'}`; });
      if (r.frete) ls.push(`• Frete${kmN ? ` (${kmN} km)` : ' (mínimo)'} = ${brl(r.frete.valor)}`);
      const tc = r.totais[cond];
      const txt = `Olá! Fiz um orçamento no site:\n${ls.join('\n')}\n\nTotal estimado à vista: ${brl(total)}${cond !== 'pix' && tc ? `\n${NOMES_COND[cond]}: ${brl(tc.total)}` : ''}`;
      window.open(`https://wa.me/${CFG.WHATSAPP_FALLBACK}?text=${encodeURIComponent(txt)}`, '_blank'); return;
    }
    enviando = true; pintarOrc();
    try {
      const res = await fetch(CFG.WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: TOKEN, itens, frete_km: kmN, condicao: cond, valor_total: total, origem: 'formulario_web', criado_em: new Date().toISOString() }) });
      if (!res.ok) throw 0;
      enviando = false; orc = []; km = ''; cond = 'pix'; guardar(); location.hash = '#/enviado';
    } catch (e) { enviando = false; pintarOrc(); recado('Não foi possível enviar. Tente de novo ou chame a gente no WhatsApp.'); }
  }

  /* ================= navegação ================= */
  function rota() {
    const [a, b] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    const s = SECOES.find(x => x.slug === a), m = $('main');
    const antes = tela;
    conf = { ...conf, kit: false, feito: false };
    if (a === 'orcamento') tela = { tipo: 'orcamento' };
    else if (a === 'enviado') { tela = { tipo: 'enviado' }; m.innerHTML = telaEnviado(); }
    else if (!s) { tela = { tipo: 'inicio' }; m.innerHTML = telaInicio(); }
    else if (s.tipo === 'modelo') {
      const p = b && CAT.porId[b];
      if (p && s.grupos.includes(p.categoria)) { tela = { tipo: 'modelo', sec: s, p }; m.innerHTML = telaModelo(s, p); } else { tela = { tipo: 'modelos', sec: s }; m.innerHTML = telaModelos(s); }
    } else if (s.tipo === 'area') {
      tela = { tipo: 'area', sec: s };
      const ops = doGrupo(s.grupos[0]).filter(p => p.unidade === 'm²');
      conf.op = ops[0].id; m.innerHTML = telaArea(s);
    } else { const g = s.grupos.includes(b) ? b : s.grupos[0]; tela = { tipo: 'lista', sec: s, grupo: g }; m.innerHTML = telaLista(s, g); }
    document.querySelector('.app').classList.toggle('so-orc', tela.tipo === 'orcamento');
    $('menu').innerHTML = SECOES.map(x => `<a href="#/${x.slug}" ${x === s ? 'aria-current="page"' : ''}>${x.nome}</a>`).join('');
    pintarOrc();
    if (tela.tipo === 'area') pintarArea(); else pintarFecha();
    const h = m.querySelector('h1'); document.title = (h && tela.tipo !== 'inicio' ? h.textContent + ' · ' : 'Orçamento · ') + 'BH Piscinas e Spa';
    if (antes) { const mesma = antes.tipo === 'lista' && tela.tipo === 'lista' && antes.sec === tela.sec; if (!mesma) window.scrollTo(0, 0); m.focus({ preventScroll: true }); }
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('add' in d) {
      const its = itensDaTela(); its.forEach(i => (i.medidas ? orc.push(i) : somar(i.id, i.qtd)));
      conf.feito = true; mudou(); pintarFecha(); recado('Adicionado ao orçamento');
    } else if (d.mais) { somar(d.mais, 1); mudou(); atualizarLinha(d.mais, 'mais'); }
    else if (d.menos) { somar(d.menos, -1); mudou(); atualizarLinha(d.menos, 'menos'); }
    else if (d.imais || d.imenos || d.tirar) {
      const i = +(d.imais ?? d.imenos ?? d.tirar), id = orc[i].id, attr = d.imais ? 'imais' : 'imenos';
      if (d.tirar) orc.splice(i, 1); else { orc[i].qtd = Math.min(500, orc[i].qtd + (d.imais ? 1 : -1)); if (orc[i].qtd <= 0) orc.splice(i, 1); }
      mudou(); if ($('lin-' + id)) $('lin-' + id).outerHTML = linha(CAT.porId[id]);
      const f = document.querySelector(`[data-${attr}="${i}"]`); if (f && !d.tirar) f.focus();
    } else if (d.info) abrirInfo(d.info);
    else if ('fechar' in d) $('info').close();
    else if (b.id === 'enviar') enviar();
  });
  $('info').addEventListener('click', e => { if (e.target === $('info')) $('info').close(); });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'kit') { conf.kit = t.checked; conf.feito = false; pintarFecha(); }
    else if (t.name === 'op') { conf.op = t.value; conf.feito = false; pintarArea(); }
    else if (t.name === 'cond') { cond = t.value; mudou(); const f = document.querySelector(`[name=cond][value="${cond}"]`); if (f) f.focus(); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.med) { conf.med[t.dataset.med] = t.value; conf.feito = false; pintarArea(); }
    else if (t.id === 'km') { km = t.value.replace(/[^\d.,]/g, ''); mudou(); }
    else if (t.id === 'busca') {
      const q = Motor.slug(t.value), ps = doGrupo(tela.grupo).filter(p => Motor.slug(p.nome + ' ' + explica(p)).includes(q));
      $('lista').innerHTML = ps.map(linha).join('') || '<p class="fraco" style="padding:18px 0">Nada encontrado com esse nome.</p>';
    }
  });
  window.addEventListener('hashchange', rota);

  fetch('data/catalogo.json').then(r => r.json()).then(raw => { CAT = Motor.montarCatalogo(raw); recuperar(); rota(); })
    .catch(() => { $('main').innerHTML = '<h1>Não foi possível carregar os produtos</h1><p class="vazio">Recarregue a página para tentar de novo.</p>'; });
})();
