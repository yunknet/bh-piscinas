/* =====================================================================
   MOTOR DE ORÇAMENTO — BH Piscinas e Spa
   Mesmo arquivo roda no navegador (prévia) e no servidor (autoridade).
   O servidor SEMPRE recalcula: o preço enviado pelo site é ignorado.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Motor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ORDEM_CONDICOES = ['pix', 'debito', '3x', '6x', '9x', '12x'];

  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const r2 = n => Math.round(n * 100) / 100;
  const brl = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  /* Expande o catálogo compacto (data/catalogo.json) em produtos com id estável. */
  function montarCatalogo(raw) {
    const produtos = [];
    const porId = {};
    const porNome = {};
    for (const cat of raw.categorias) {
      for (const linha of cat.itens) {
        const [nome, valores, extra = {}] = linha;
        const id = slug(cat.id + '-' + nome);
        let precos = null;
        if (Array.isArray(valores)) {
          precos = {};
          cat.colunas.forEach((c, i) => { if (valores[i] != null && valores[i] > 0) precos[c] = valores[i]; });
          if (!Object.keys(precos).length) precos = null;
        }
        const p = {
          id, nome, categoria: cat.id, categoria_nome: cat.nome, grupo: cat.grupo,
          unidade: extra.un || cat.unidade || 'un',
          info: extra.info || '',
          frete: !!cat.frete,
          precos,                       // null = sob consulta
          sugere: extra.sugere || null, // nome do item sugerido (ex.: kit do spa)
        };
        produtos.push(p); porId[id] = p; porNome[nome] = p;
      }
    }
    for (const p of produtos) if (p.sugere && porNome[p.sugere]) p.sugere_id = porNome[p.sugere].id;
    return { produtos, porId, condicoes: raw.condicoes, frete: raw.frete, categorias: raw.categorias };
  }

  /* Frete Fibrapool: R$ 4,50 por km rodado, mínimo R$ 500,00. */
  function calcularFrete(cat, km) {
    const k = Number(km);
    if (!k || k <= 0) return { valor: cat.frete.minimo, estimado: true, km: null };
    return { valor: r2(Math.max(cat.frete.minimo, k * cat.frete.por_km)), estimado: false, km: k };
  }

  /**
   * itens: [{ id, qtd }]
   * opts:  { frete_km }
   * Retorna linhas, totais por condição de pagamento e itens sob consulta.
   * Uma condição só tem total se TODOS os itens com preço a aceitam.
   */
  function calcular(cat, itens, opts = {}) {
    const linhas = [];
    const sobConsulta = [];
    const invalidos = [];
    for (const it of normalizarItens(cat, itens)) {
      const p = cat.porId[it.id];
      const qtd = Number(it.qtd);
      if (!p || !(qtd > 0) || qtd > 10000) { invalidos.push(it.id); continue; }
      const q = p.unidade === 'un' ? Math.round(qtd) : Math.round(qtd * 100) / 100;
      if (!p.precos) { sobConsulta.push({ id: p.id, nome: p.nome, qtd: q, unidade: p.unidade }); continue; }
      const subtotais = {};
      for (const c of Object.keys(p.precos)) subtotais[c] = r2(p.precos[c] * q);
      linhas.push({ id: p.id, nome: p.nome, categoria: p.categoria_nome, categoria_id: p.categoria, unidade: p.unidade, info: p.info,
        qtd: q, precos: p.precos, subtotais, frete: p.frete, medidas: it.medidas || null, area: it.area || null });
    }

    const precisaFrete = linhas.some(l => l.frete) || sobConsulta.some(s => cat.porId[s.id].frete);
    const frete = precisaFrete ? calcularFrete(cat, opts.frete_km) : null;

    const totais = {};
    for (const c of ORDEM_CONDICOES) {
      if (!linhas.length) break;
      if (!linhas.every(l => l.precos[c] != null)) { totais[c] = null; continue; }
      const prod = r2(linhas.reduce((s, l) => s + l.subtotais[c], 0));
      totais[c] = { produtos: prod, frete: frete ? frete.valor : 0, total: r2(prod + (frete ? frete.valor : 0)) };
    }
    // remove condições que nenhum item oferece (ex.: 9x quando só há itens da revenda)
    for (const c of Object.keys(totais)) if (totais[c] === null && !linhas.some(l => l.precos[c] != null)) delete totais[c];

    const melhor = totais.pix ? totais.pix.total : null;
    return { linhas, sobConsulta, invalidos, frete, totais, total_a_vista: melhor };
  }

  /* Busca: texto casa pelo início da palavra; número só com número igual ("5" acha "Spa 5", não "1,55"). */
  function buscar(cat, texto, limite = 50) {
    const norm = s => slug(s).split('-').filter(Boolean);
    const termos = norm(texto);
    if (!termos.length) return [];
    return cat.produtos.filter(p => {
      const palavras = norm(p.nome + ' ' + p.categoria_nome + ' ' + p.info);
      return termos.every(t => palavras.some(w => (/^\d+$/.test(t) ? w === t : w.startsWith(t))));
    }).slice(0, limite);
  }

  /* =================== MEDIDAS (tudo em metros) =================== */
  const num = s => Number(String(s).replace(',', '.'));
  // "Piscina Retangular 3,10 x 1,80 x 0,60 m" -> {c:3.1, l:1.8, p:0.6}
  function dimensoes(nome) {
    const m = String(nome).match(/(\d+[.,]?\d*)\s*x\s*(\d+[.,]?\d*)\s*x\s*(\d+[.,]?\d*)\s*m\b/i);
    return m ? { c: num(m[1]), l: num(m[2]), p: num(m[3]) } : null;
  }
  // formato do desenho a partir do nome do modelo
  function formato(nome) {
    const n = slug(nome);
    if (/feijao/.test(n)) return 'feijao';
    if (/spa|banheira/.test(n)) return 'spa';
    if (/praia/.test(n)) return 'praia';
    return 'retangular';
  }

  /* Vinil: fundo + 4 paredes. Capa: espelho d'água (comprimento x largura).
     Arredonda pra cima de 0,1 m². A equipe confere a medição antes de fechar. */
  const ceil1 = x => Math.ceil(r2(x) * 10) / 10;
  function areaVinil(m) {
    const c = num(m.c), l = num(m.l), p = num(m.p);
    if (!(c > 0 && l > 0 && p > 0) || c > 30 || l > 30 || p > 4) return null;
    const fundo = ceil1(c * l), paredes = ceil1(2 * (c + l) * p);
    return { fundo, paredes, total: r2(fundo + paredes) };
  }
  function areaCapa(m) {
    const c = num(m.c), l = num(m.l);
    if (!(c > 0 && l > 0) || c > 30 || l > 30) return null;
    return { total: ceil1(c * l) };
  }
  // categorias cujo preço é por m² calculado pelas medidas da piscina
  const MODO_AREA = { vinil: areaVinil, capas: areaCapa };

  /* O servidor é a autoridade: para item por área, a quantidade vem das MEDIDAS, não do site. */
  function normalizarItens(cat, itens) {
    return (itens || []).map(it => {
      const p = cat.porId[it.id];
      if (p && it.medidas && MODO_AREA[p.categoria] && p.unidade === 'm²') {
        const a = MODO_AREA[p.categoria](it.medidas);
        return { ...it, qtd: a ? a.total : 0, area: a };
      }
      return it;
    });
  }

  /* =================== DESENHO TÉCNICO (SVG) ===================
     Mesmo desenho no site (cores do tema) e no PDF (cores de impressão).
     Vermelho = medida informada / do modelo. Azul = o que o sistema calcula.
     tipo: 'modelo' (piscina/spa) | 'vinil' | 'capa'                       */
  const CORES_IMPRESSAO = { fundo: '#ffffff', agua: '#dcecf8', agua2: '#a9d3ee', borda: '#6f9fbf',
    texto: '#516870', cota: '#cc3b30', calc: '#0f7fa5', fraco: '#8aa0a8', solo: '#efe6d8' };

  function desenho(tipo, med, opts = {}) {
    const K = Object.assign({}, CORES_IMPRESSAO, opts.cores || {});
    const c = num(med.c), l = num(med.l), p = num(med.p || 0);
    if (!(c > 0 && l > 0)) return '';
    const fmt = opts.formato || 'retangular';
    const VW = 560, VH = 330;
    const f2 = x => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="100%" preserveAspectRatio="xMidYMid meet">`;
    s += `<rect width="${VW}" height="${VH}" fill="${K.fundo}"/>`;
    const temCorte = tipo !== 'capa' && p > 0;

    // ---- PLANTA (vista de cima) ----
    const area = temCorte ? { x: 20, y: 44, w: 300, h: 230 } : { x: 60, y: 44, w: 440, h: 230 };
    let dw = area.w - 60, dh = dw * (l / c);
    if (dh > area.h - 40) { dh = area.h - 40; dw = dh * (c / l); }
    const x0 = area.x + 30 + (area.w - 60 - dw) / 2, y0 = area.y + 20 + (area.h - 40 - dh) / 2;
    const rx = fmt === 'spa' ? Math.min(dw, dh) * 0.18 : fmt === 'feijao' ? Math.min(dw, dh) * 0.45 : 4;
    s += `<text x="${area.x + area.w / 2}" y="${area.y - 18}" text-anchor="middle" font-size="11" fill="${K.fraco}" font-family="monospace" letter-spacing="1">PLANTA · VISTA DE CIMA</text>`;
    s += `<rect x="${x0}" y="${y0}" width="${dw}" height="${dh}" rx="${rx}" fill="${K.agua}" stroke="${K.borda}" stroke-width="2"/>`;
    s += `<rect x="${x0 + 6}" y="${y0 + 6}" width="${dw - 12}" height="${dh - 12}" rx="${Math.max(0, rx - 6)}" fill="none" stroke="${K.agua2}" stroke-width="1" stroke-dasharray="4 4"/>`;
    if (fmt === 'praia') s += `<rect x="${x0 + 2}" y="${y0 + 2}" width="${dw * 0.22}" height="${dh - 4}" fill="${K.agua2}" opacity=".55"/><text x="${x0 + dw * 0.11}" y="${y0 + dh / 2 + 4}" text-anchor="middle" font-size="9" fill="${K.texto}" font-family="sans-serif">praia</text>`;
    if (fmt === 'spa') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; s += `<circle cx="${x0 + dw / 2 + Math.cos(a) * dw * 0.32}" cy="${y0 + dh / 2 + Math.sin(a) * dh * 0.32}" r="4" fill="${K.agua2}" stroke="${K.borda}"/>`; }
    // texto central (azul = calculado)
    let centro = '';
    if (tipo === 'vinil') { const a = areaVinil(med); if (a) centro = `fundo ${f2(a.fundo)} m²`; }
    else if (tipo === 'capa') { const a = areaCapa(med); if (a) centro = `capa ${f2(a.total)} m²`; }
    else if (opts.volume) centro = opts.volume;
    if (centro) s += `<text x="${x0 + dw / 2}" y="${y0 + dh / 2 + 4}" text-anchor="middle" font-size="12" font-weight="bold" fill="${K.calc}" font-family="monospace">${centro}</text>`;
    // cotas (vermelho)
    const cy = y0 - 14;
    s += `<line x1="${x0}" y1="${cy}" x2="${x0 + dw}" y2="${cy}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${x0}" y1="${cy - 5}" x2="${x0}" y2="${cy + 5}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${x0 + dw}" y1="${cy - 5}" x2="${x0 + dw}" y2="${cy + 5}" stroke="${K.cota}" stroke-width="1.3"/>`;
    s += `<rect x="${x0 + dw / 2 - 34}" y="${cy - 9}" width="68" height="15" fill="${K.fundo}"/><text x="${x0 + dw / 2}" y="${cy + 3}" text-anchor="middle" font-size="12" font-weight="bold" fill="${K.cota}" font-family="monospace">${f2(c)} m</text>`;
    const cx = x0 + dw + 16;
    s += `<line x1="${cx}" y1="${y0}" x2="${cx}" y2="${y0 + dh}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${cx - 5}" y1="${y0}" x2="${cx + 5}" y2="${y0}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${cx - 5}" y1="${y0 + dh}" x2="${cx + 5}" y2="${y0 + dh}" stroke="${K.cota}" stroke-width="1.3"/>`;
    s += `<text x="${cx + 12}" y="${y0 + dh / 2}" text-anchor="middle" font-size="12" font-weight="bold" fill="${K.cota}" font-family="monospace" transform="rotate(90,${cx + 12},${y0 + dh / 2})">${f2(l)} m</text>`;

    // ---- CORTE (vista lateral) ----
    if (temCorte) {
      const B = { x: 350, y: 44, w: 190, h: 230 };
      s += `<text x="${B.x + B.w / 2}" y="${B.y - 18}" text-anchor="middle" font-size="11" fill="${K.fraco}" font-family="monospace" letter-spacing="1">CORTE · PROFUNDIDADE</text>`;
      const cw = B.w - 50, ch = Math.min(B.h - 70, Math.max(40, cw * (p / c) * 2.2));
      const bx = B.x + 10, by = B.y + 30;
      s += `<rect x="${bx - 8}" y="${by}" width="${cw + 16}" height="${ch + 14}" fill="${K.solo}"/>`;
      if (fmt === 'praia') {
        const pw = cw * 0.22, ph = ch * 0.35;
        s += `<path d="M${bx},${by} L${bx},${by + ph} L${bx + pw},${by + ph} L${bx + pw},${by + ch} L${bx + cw},${by + ch} L${bx + cw},${by} Z" fill="${K.agua}" stroke="${K.borda}" stroke-width="2"/>`;
      } else {
        s += `<rect x="${bx}" y="${by}" width="${cw}" height="${ch}" rx="${fmt === 'retangular' ? 2 : 10}" fill="${K.agua}" stroke="${K.borda}" stroke-width="2"/>`;
      }
      s += `<line x1="${bx + 3}" y1="${by + 8}" x2="${bx + cw - 3}" y2="${by + 8}" stroke="${K.agua2}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
      s += `<text x="${bx + cw / 2}" y="${by - 6}" text-anchor="middle" font-size="9" fill="${K.texto}" font-family="sans-serif">borda / nível do piso</text>`;
      if (tipo === 'vinil') { const a = areaVinil(med); if (a) s += `<text x="${bx + cw / 2}" y="${by + ch / 2 + 6}" text-anchor="middle" font-size="11" font-weight="bold" fill="${K.calc}" font-family="monospace">paredes ${f2(a.paredes)} m²</text>`; }
      const px = bx + cw + 18;
      s += `<line x1="${px}" y1="${by}" x2="${px}" y2="${by + ch}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${px - 5}" y1="${by}" x2="${px + 5}" y2="${by}" stroke="${K.cota}" stroke-width="1.3"/><line x1="${px - 5}" y1="${by + ch}" x2="${px + 5}" y2="${by + ch}" stroke="${K.cota}" stroke-width="1.3"/>`;
      s += `<text x="${px + 12}" y="${by + ch / 2}" text-anchor="middle" font-size="12" font-weight="bold" fill="${K.cota}" font-family="monospace" transform="rotate(90,${px + 12},${by + ch / 2})">${f2(p)} m</text>`;
    }
    const leg = tipo === 'modelo' ? 'MEDIDAS DO MODELO EM VERMELHO (m)' : 'SUAS MEDIDAS EM VERMELHO · ÁREA CALCULADA EM AZUL';
    s += `<text x="${VW / 2}" y="${VH - 10}" text-anchor="middle" font-size="11" fill="${K.fraco}" font-family="monospace">${leg}</text></svg>`;
    return s;
  }

  return { montarCatalogo, calcular, buscar, calcularFrete, normalizarItens, dimensoes, formato,
    areaVinil, areaCapa, MODO_AREA, desenho, CORES_IMPRESSAO, ORDEM_CONDICOES, slug, brl, r2 };
});
