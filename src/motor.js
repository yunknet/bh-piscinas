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
    for (const it of itens || []) {
      const p = cat.porId[it.id];
      const qtd = Number(it.qtd);
      if (!p || !(qtd > 0) || qtd > 10000) { invalidos.push(it.id); continue; }
      const q = p.unidade === 'un' ? Math.round(qtd) : Math.round(qtd * 100) / 100;
      if (!p.precos) { sobConsulta.push({ id: p.id, nome: p.nome, qtd: q, unidade: p.unidade }); continue; }
      const subtotais = {};
      for (const c of Object.keys(p.precos)) subtotais[c] = r2(p.precos[c] * q);
      linhas.push({ id: p.id, nome: p.nome, categoria: p.categoria_nome, unidade: p.unidade, info: p.info,
        qtd: q, precos: p.precos, subtotais, frete: p.frete });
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

  return { montarCatalogo, calcular, buscar, calcularFrete, ORDEM_CONDICOES, slug, brl, r2 };
});
