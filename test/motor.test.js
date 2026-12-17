const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Motor = require('../public/js/motor');

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'data', 'catalogo.json'), 'utf8'));
const CAT = Motor.montarCatalogo(RAW);
const id = nome => { const p = CAT.produtos.find(x => x.nome === nome); assert.ok(p, 'produto não encontrado: ' + nome); return p.id; };

test('catálogo: ids únicos e colunas batem com os preços', () => {
  const ids = new Set(CAT.produtos.map(p => p.id));
  assert.strictEqual(ids.size, CAT.produtos.length);
  for (const c of RAW.categorias) for (const [nome, v] of c.itens)
    if (v) assert.strictEqual(v.length, c.colunas.length, `${nome}: ${v.length} preços para ${c.colunas.length} colunas`);
});

test('preços em ordem crescente (à vista ≤ parcelado) em toda a tabela', () => {
  for (const p of CAT.produtos) if (p.precos) {
    const vals = Motor.ORDEM_CONDICOES.filter(c => p.precos[c] != null).map(c => p.precos[c]);
    for (let i = 1; i < vals.length; i++) assert.ok(vals[i] >= vals[i - 1], `${p.nome}: ${vals.join(' / ')}`);
  }
});

test('spa 5 lugares + kit: total à vista e 12x', () => {
  const r = Motor.calcular(CAT, [{ id: id('Spa 5 Lugares 2,00 x 2,00 x 0,82 m'), qtd: 1 }], { frete_km: 0 });
  assert.strictEqual(r.totais.pix.produtos, 2642.00);
  assert.strictEqual(r.totais.pix.frete, 500);         // frete mínimo
  assert.strictEqual(r.totais['12x'].total, 3011.88 + 500);
  assert.strictEqual(r.totais['9x'].produtos, 2959.04);
  assert.ok(!('debito' in r.totais));                    // Fibrapool não tem débito
});

test('frete Fibrapool: 4,50/km com mínimo de 500', () => {
  assert.strictEqual(Motor.calcularFrete(CAT, 50).valor, 500);
  assert.strictEqual(Motor.calcularFrete(CAT, 200).valor, 900);
  assert.strictEqual(Motor.calcularFrete(CAT, '').estimado, true);
});

test('itens da revenda não cobram frete e somam por condição', () => {
  const r = Motor.calcular(CAT, [
    { id: id('Motobomba 1/2 cv WEG'), qtd: 2 },
    { id: id('Vinil Acqualinear 0.6'), qtd: 35.5 },
  ]);
  assert.strictEqual(r.frete, null);
  assert.strictEqual(r.totais.pix.total, Motor.r2(Motor.r2(983.64 * 2) + Motor.r2(71.19 * 35.5)));
  assert.strictEqual(r.totais.debito.total, Motor.r2(Motor.r2(1003.31 * 2) + Motor.r2(72.61 * 35.5)));
  assert.ok(!('9x' in r.totais));
});

test('misturar kit (só à vista) com spa: parcelado vira "consultar"', () => {
  const r = Motor.calcular(CAT, [{ id: id('Spa 4 Lugares 1,65 x 1,55 x 0,86 m'), qtd: 1 }, { id: id('Kit Spa 4'), qtd: 1 }], { frete_km: 120 });
  assert.strictEqual(r.totais.pix.total, Motor.r2(2366 + 3143.12 + 540));
  assert.strictEqual(r.totais['12x'], null);
});

test('sob consulta e ids inválidos não entram no total', () => {
  const r = Motor.calcular(CAT, [{ id: id('Cloro 1 kg 3 em 1'), qtd: 3 }, { id: 'nao-existe', qtd: 1 }, { id: id('Ponteira'), qtd: -1 }]);
  assert.strictEqual(r.linhas.length, 0);
  assert.strictEqual(r.sobConsulta.length, 1);
  assert.strictEqual(r.invalidos.length, 2);
});

test('sugestão de kit para spa', () => {
  const spa = CAT.porId[id('Spa 7 Lugares 2,20 x 2,40 x 0,83 m')];
  assert.strictEqual(CAT.porId[spa.sugere_id].nome, 'Kit Spa 7');
});

test('busca por início de palavra', () => {
  const nomes = Motor.buscar(CAT, 'spa 5 lugares').map(p => p.nome);
  assert.deepStrictEqual(nomes, ['Spa 5 Lugares 2,00 x 2,00 x 0,82 m']);
  assert.ok(Motor.buscar(CAT, 'motobomba 1/2').some(p => p.nome === 'Motobomba 1/2 cv WEG'));
  assert.ok(Motor.buscar(CAT, 'aquecedor eletrico').length >= 6);
});

test('vinil: área = fundo + paredes, calculada pelas medidas (servidor ignora qtd do site)', () => {
  const v = id('Vinil Acqualinear 0.6');
  const r = Motor.calcular(CAT, [{ id: v, qtd: 1, medidas: { c: 8, l: 4, p: 1.4 } }], {});
  assert.deepStrictEqual(Motor.areaVinil({ c: 8, l: 4, p: 1.4 }), { fundo: 32, paredes: 33.6, total: 65.6 });
  assert.strictEqual(r.linhas[0].qtd, 65.6);
  assert.strictEqual(r.totais.pix.produtos, Motor.r2(65.6 * 71.19));
  assert.strictEqual(r.frete, null);
});

test('capa: área = comprimento × largura; medidas absurdas são rejeitadas', () => {
  const c = id('Capa Térmica 300');
  assert.strictEqual(Motor.calcular(CAT, [{ id: c, qtd: 999, medidas: { c: 6, l: 3 } }], {}).linhas[0].qtd, 18);
  assert.deepStrictEqual(Motor.calcular(CAT, [{ id: c, qtd: 1, medidas: { c: 500, l: 3 } }], {}).invalidos, [c]);
});

test('desenho técnico: medidas do modelo e cotas no SVG', () => {
  const d = Motor.dimensoes('Piscina Niterói / Maceió 6,00 x 3,00 x 1,30 m');
  assert.deepStrictEqual(d, { c: 6, l: 3, p: 1.3 });
  const svg = Motor.desenho('modelo', d, { formato: 'retangular' });
  assert.ok(svg.startsWith('<svg') && svg.includes('6,00 m') && svg.includes('1,30 m'));
  assert.ok(Motor.desenho('vinil', { c: 8, l: 4, p: 1.4 }).includes('paredes 33,60 m²'));
});
