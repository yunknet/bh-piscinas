/* =====================================================================
   CONTEÚDO DO SITE: fotos e explicações de cada produto.
   Preços, medidas e composição dos kits vêm do catálogo (data/catalogo.json).
   Aqui fica só "o que é" e "para que serve", em linguagem de cliente.
   Item sem explicação própria usa a do grupo.
   ===================================================================== */
window.Conteudo = (function () {

  /* As 12 entradas da tela inicial.
     tipo: modelo (medidas do fabricante) · area (medidas da piscina do cliente) · lista */
  const SECOES = [
    { slug: 'piscinas', nome: 'Piscina de fibra', foto: 'piscina-retangular', resumo: 'Pronta de fábrica, 9 tamanhos', tipo: 'modelo', grupos: ['piscinas-fibra'],
      texto: 'Vem inteira de fábrica, em uma peça única de fibra, e é instalada no terreno. Escolha pelo tamanho que cabe no seu espaço.' },
    { slug: 'spas', nome: 'Spa e banheira', foto: 'spa', resumo: 'De 2 a 8 lugares', tipo: 'modelo', grupos: ['spas-fibra'],
      texto: 'Peças de fibra com assentos moldados. O kit de hidromassagem, com jatos, bomba e aquecedor, é opcional e você escolhe na próxima tela.' },
    { slug: 'vinil', nome: 'Vinil para piscina', foto: 'vinil', resumo: 'Revestimento na sua medida', tipo: 'area', grupos: ['vinil'],
      texto: 'É o revestimento que cobre o fundo e as paredes da piscina de alvenaria. Serve para piscina nova ou para trocar um vinil antigo. Informe as medidas e o valor sai na hora.' },
    { slug: 'capas', nome: 'Capa para piscina', foto: 'capa-termica', resumo: 'Térmica ou de proteção', tipo: 'area', grupos: ['capas'],
      texto: 'A capa térmica ajuda a manter a água quente. A de proteção cobre a piscina quando ela não está em uso. As duas são feitas na medida da sua piscina.' },
    { slug: 'filtragem', nome: 'Filtragem e bombas', foto: 'filtragem', resumo: 'Filtros, conjuntos e motobombas', tipo: 'lista', grupos: ['conjuntos-filtrantes', 'motobombas', 'motobombas-hidro', 'filtros'] },
    { slug: 'aquecimento', nome: 'Aquecimento', foto: 'aquecimento', resumo: 'Solar, elétrico e bomba de calor', tipo: 'lista', grupos: ['aquecimento'] },
    { slug: 'iluminacao', nome: 'Iluminação LED', foto: 'led', resumo: 'LEDs, fontes e controles', tipo: 'lista', grupos: ['led'] },
    { slug: 'cascatas', nome: 'Cascatas', foto: 'cascata', resumo: 'De embutir e de sobrepor', tipo: 'lista', grupos: ['cascatas'] },
    { slug: 'tratamento', nome: 'Tratamento da água', foto: 'tratamento', resumo: 'Ozônio, cloro e produtos', tipo: 'lista', grupos: ['geradores', 'tratamento', 'quimicos'] },
    { slug: 'sauna', nome: 'Sauna', foto: 'sauna', resumo: 'A gás e elétrica', tipo: 'lista', grupos: ['sauna'] },
    { slug: 'acessorios', nome: 'Acessórios', foto: 'acessorios', resumo: 'Escadas, limpeza e instalação', tipo: 'lista', grupos: ['escadas', 'limpeza', 'instalacao', 'casa-maquinas'] },
    { slug: 'pecas', nome: 'Peças e dispositivos', foto: 'pecas', resumo: 'Reposição para piscina e spa', tipo: 'lista', grupos: ['dispositivos', 'pecas-spa', 'kits-hidro'] },
  ];

  const GRUPOS = {
    'piscinas-fibra': { curto: 'Piscinas', foto: 'piscina-retangular', texto: 'Piscina pronta, em peça única de fibra. O frete é cobrado por quilômetro e entra no resumo do orçamento.' },
    'spas-fibra': { curto: 'Spas', foto: 'spa', texto: 'Peça de fibra com assentos moldados. O kit de hidromassagem é vendido à parte.' },
    'kits-hidro': { curto: 'Kits de hidromassagem', foto: 'hidro', texto: 'O conjunto que transforma a banheira ou o spa em hidromassagem: jatos, bomba, aquecedor, LED e a parte hidráulica.' },
    'vinil': { curto: 'Vinil', foto: 'vinil', texto: 'Revestimento flexível que cobre o fundo e as paredes da piscina.' },
    'capas': { curto: 'Capas', foto: 'capa-termica', texto: 'Cobertura feita na medida da piscina.' },
    'conjuntos-filtrantes': { curto: 'Conjunto completo', foto: 'filtragem', texto: 'Filtro e motobomba juntos. A bomba puxa a água da piscina, o filtro segura a sujeira e a água volta limpa. A areia do filtro é vendida à parte.' },
    'motobombas': { curto: 'Bomba para piscina', foto: 'motobomba', texto: 'A bomba faz a água circular entre a piscina e o filtro. A potência (cv) precisa combinar com o tamanho da piscina e com o filtro.' },
    'motobombas-hidro': { curto: 'Bomba para hidro', foto: 'motobomba', texto: 'Bomba sem filtro, para empurrar a água nos jatos de hidromassagem, em spa ou no aquecimento solar.' },
    'filtros': { curto: 'Filtros e válvulas', foto: 'filtragem', texto: 'O filtro retém a sujeira da água que a bomba faz circular. Aqui você encontra só o filtro, a válvula ou o refil.' },
    'aquecimento': { curto: 'Aquecimento', foto: 'aquecimento', texto: 'Três formas de aquecer a água: placa solar, aquecedor elétrico ou bomba de calor. Cada item abaixo explica a sua.' },
    'led': { curto: 'Iluminação', foto: 'led', texto: 'Para iluminar a água à noite você precisa do LED, de uma fonte 12 V e, se quiser trocar as cores, de um controle.' },
    'cascatas': { curto: 'Cascatas', foto: 'cascata', texto: 'Lâmina de água que cai na piscina. O tamanho indica a largura da cascata.' },
    'geradores': { curto: 'Ozônio e gerador de cloro', foto: 'tratamento', texto: 'Equipamentos que tratam a água de forma automática. O número em m³ é o volume de água indicado no modelo: 1 m³ são 1.000 litros.' },
    'tratamento': { curto: 'Testes e cloradores', foto: 'tratamento', texto: 'Para medir e dosar o cloro e o pH da água.' },
    'quimicos': { curto: 'Produtos químicos', foto: 'quimicos', texto: 'Produtos para manter a água limpa e transparente. Os preços são confirmados pela equipe.' },
    'sauna': { curto: 'Sauna', foto: 'sauna', texto: 'Equipamento que gera o calor da sauna, a gás ou elétrico. Nos modelos a gás, o número em m³ é o volume do ambiente.' },
    'escadas': { curto: 'Escadas, bancos e mesas', foto: 'acessorios', texto: 'Escadas para entrar e sair da piscina, bancos, mesas e as peças de fixação.' },
    'limpeza': { curto: 'Limpeza', foto: 'limpeza', texto: 'Tudo para a limpeza do dia a dia: peneira, escova, rodo de aspirar e cabo.' },
    'instalacao': { curto: 'Instalação', foto: 'limpeza', texto: 'Material usado na instalação e no acabamento, principalmente em piscina de vinil.' },
    'casa-maquinas': { curto: 'Tampa da casa de máquinas', foto: 'filtragem', texto: 'Tampa que fecha a casa de máquinas, onde ficam a bomba e o filtro, no nível do piso.' },
    'dispositivos': { curto: 'Dispositivos de piscina', foto: 'pecas', texto: 'Peças por onde a água entra e sai da piscina, com seus anéis, juntas e acabamentos. Confira se a sua piscina é de vinil, fibra ou azulejo.' },
    'pecas-spa': { curto: 'Peças de spa', foto: 'pecas', texto: 'Peças de reposição para spa e banheira de hidromassagem.' },
  };

  /* Explicação por item: [grupo, regra no nome, texto]. Vale a primeira que casar. */
  const ITENS = [
    ['kits-hidro', /./, 'Transforma a peça de fibra em hidromassagem.'],
    ['vinil', /tramado/i, 'Vinil de 0,8 mm com trama interna de reforço. É o mais grosso da nossa tabela.'],
    ['vinil', /0\.73/, 'Vinil com 0,73 mm de espessura.'],
    ['vinil', /0\.6/, 'Vinil com 0,6 mm de espessura. É a opção mais leve da nossa tabela.'],
    ['capas', /300/, 'Plástico com bolhas que fica sobre a água. Conserva o calor e reduz a evaporação. Com 300 micras, é mais leve para colocar e tirar.'],
    ['capas', /500/, 'Plástico com bolhas que fica sobre a água. Conserva o calor e reduz a evaporação. Com 500 micras, é mais grossa e resistente que a de 300.'],
    ['capas', /prote/i, 'Cobre a piscina inteira e evita que folhas e sujeira caiam na água quando ela não está em uso.'],
    ['capas', /enrolador/i, 'Suporte para enrolar a capa térmica na hora de tirar e colocar.'],
    ['conjuntos-filtrantes', /./, 'Filtro e motobomba juntos, para limpar a água da piscina. A areia é vendida à parte.'],
    ['motobombas', /cartucho/i, 'Bomba que já vem com filtro de cartucho.'],
    ['motobombas', /pr[eé]-filtro/i, 'Bomba para circular a água da piscina. O pré-filtro segura folhas e fios antes de chegarem ao motor.'],
    ['motobombas', /./, 'Bomba para circular a água entre a piscina e o filtro.'],
    ['motobombas-hidro', /./, 'Bomba para jatos de hidromassagem, spa ou aquecimento solar. Não tem filtro.'],
    ['filtros', /v[aá]lvula/i, 'Fica no filtro e escolhe a função: filtrar, lavar o filtro, enxaguar, recircular, esvaziar ou fechar.'],
    ['filtros', /refil/i, 'Peça de troca do filtro de cartucho.'],
    ['filtros', /cartucho/i, 'Filtro que segura a sujeira em um cartucho removível, no lugar da areia.'],
    ['filtros', /./, 'Tanque que segura a sujeira da água. Trabalha junto com a motobomba.'],
    ['aquecimento', /placa solar/i, 'Fica no telhado: a água passa pela placa, esquenta com o sol e volta para a piscina.'],
    ['aquecimento', /interliga/i, 'Peças que ligam as placas solares umas às outras e à tubulação.'],
    ['aquecimento', /quadro solar/i, 'Liga e desliga a bomba do aquecimento solar conforme a temperatura.'],
    ['aquecimento', /luva/i, 'Encaixe do sensor de temperatura na tubulação.'],
    ['aquecimento', /quebra/i, 'Deixa entrar ar na tubulação do aquecimento solar para a água descer das placas com segurança.'],
    ['aquecimento', /bomba de calor/i, 'Aproveita o calor do ar para aquecer a água, por isso funciona mesmo sem sol direto.'],
    ['aquecimento', /aquecedor el/i, 'Aquece a água com resistência elétrica. A litragem do nome é o tamanho de piscina indicado.'],
    ['aquecimento', /quadro controle/i, 'Painel para ajustar e controlar a temperatura da água.'],
    ['led', /fonte/i, 'Converte a energia da casa para os 12 V que os LEDs usam.'],
    ['led', /controle/i, 'Liga, desliga e troca as cores dos LEDs. A fonte é vendida à parte.'],
    ['led', /RGB/, 'Luz que muda de cor, instalada dentro da água.'],
    ['led', /mono/i, 'Luz de uma cor só, instalada dentro da água.'],
    ['led', /caixa/i, 'Protege a emenda dos fios do LED.'],
    ['led', /nicho/i, 'Suporte embutido na parede da piscina onde o LED é encaixado.'],
    ['led', /adaptador/i, 'Peça para encaixar o LED em um nicho de outro diâmetro.'],
    ['cascatas', /embutir/i, 'Fica embutida na parede ou na borda. Só a saída da água aparece.'],
    ['cascatas', /./, 'Peça de inox que fica aparente na borda da piscina.'],
    ['geradores', /oz/i, 'Transforma o oxigênio do ar em ozônio, que ajuda a desinfetar a água e reduz a quantidade de cloro usada. Não substitui o cloro por completo.'],
    ['geradores', /cloro/i, 'Produz o cloro na própria piscina, a partir de sal dissolvido na água.'],
    ['tratamento', /kit ph/i, 'Teste para medir o pH e o cloro da água.'],
    ['tratamento', /reagente/i, 'Líquido de reposição para o teste da água.'],
    ['tratamento', /dosador/i, 'Libera o cloro aos poucos na água que passa pela tubulação.'],
    ['tratamento', /flutuante/i, 'Boia onde vai a pastilha de cloro, que se dissolve aos poucos na piscina.'],
    ['quimicos', /cloro.*3 em 1/i, 'Cloro granulado para desinfetar a água.'],
    ['quimicos', /pastilha/i, 'Cloro em pastilha, para usar no clorador flutuante ou no dosador.'],
    ['quimicos', /bordas/i, 'Remove a gordura e a sujeira que marcam a borda da piscina.'],
    ['quimicos', /clarificante/i, 'Junta as partículas finas para o filtro conseguir segurar e deixar a água transparente.'],
    ['quimicos', /algicida choque/i, 'Para quando a água já ficou verde.'],
    ['quimicos', /algicida/i, 'Uso regular, para evitar que a água fique verde.'],
    ['quimicos', /sulfato/i, 'Faz a sujeira descer para o fundo, para depois ser aspirada.'],
    ['quimicos', /bicarbonato/i, 'Aumenta a alcalinidade, que ajuda a manter o pH estável.'],
    ['quimicos', /carbonato/i, 'Aumenta o pH da água.'],
    ['sauna', /porta/i, 'Porta de alumínio para o ambiente da sauna. Confira o lado em que ela abre.'],
    ['sauna', /g[aá]s/i, 'Aquece com gás. Já vem com acendimento e termostato.'],
    ['sauna', /trif/i, 'Aquece com energia elétrica. Para instalação trifásica.'],
    ['sauna', /el[eé]trica/i, 'Aquece com energia elétrica. Para instalação bifásica.'],
    ['escadas', /^escada/i, 'Escada de inox para entrar e sair da piscina.'],
    ['escadas', /chumbador/i, 'Peça fixada no piso onde o tubo se encaixa.'],
    ['escadas', /borracha/i, 'Ponta de borracha da escada, que apoia na parede da piscina.'],
    ['escadas', /degrau/i, 'Degrau avulso para reposição.'],
    ['escadas', /mesa/i, 'Mesa de inox. O chumbador é vendido à parte.'],
    ['escadas', /banco/i, 'Banco de inox para usar com chumbador.'],
    ['escadas', /ombrelone/i, 'Guarda-sol grande para a área da piscina.'],
    ['limpeza', /peneira/i, 'Para tirar folhas e insetos da água.'],
    ['limpeza', /escova/i, 'Para esfregar as paredes e o fundo da piscina.'],
    ['limpeza', /rodo/i, 'Desliza no fundo para aspirar a sujeira. Usa cabo e mangueira.'],
    ['limpeza', /aspirador/i, 'Aspira a sujeira do fundo usando a pressão da água.'],
    ['limpeza', /^cabo/i, 'Cabo para encaixar peneira, escova ou rodo.'],
    ['limpeza', /rob[oô]/i, 'Robô que limpa a piscina sozinho.'],
    ['limpeza', /trava|ponteira|adaptador/i, 'Peça de reposição ou encaixe para o cabo e a mangueira.'],
    ['instalacao', /areia/i, 'Vai dentro do filtro e é ela que segura a sujeira.'],
    ['instalacao', /perfil/i, 'Fica no contorno da piscina e prende o vinil na borda.'],
    ['instalacao', /baguete/i, 'Tira que trava o vinil dentro do perfil.'],
    ['instalacao', /espuma/i, 'Tira autocolante usada para vedar.'],
    ['instalacao', /manta/i, 'Vai entre a alvenaria e o vinil, para proteger o revestimento.'],
    ['instalacao', /cola/i, 'Para colar e remendar vinil.'],
    ['instalacao', /emenda/i, 'Une dois pedaços de mangueira.'],
    ['instalacao', /mangueira/i, 'Mangueira flutuante usada para aspirar a piscina.'],
    ['dispositivos', /^kit dreno/i, 'Conjunto com as peças principais de água da piscina: dreno, retorno, aspiração e nível.'],
    ['dispositivos', /anti hair/i, 'Dreno de fundo com tampa que evita prender cabelo.'],
    ['dispositivos', /anti-turbilh/i, 'Tampa que evita o redemoinho na saída da água.'],
    ['dispositivos', /^anel|^junta|^acab|^tampa|^parafuso|^kit flange/i, 'Peça de reposição. Confira a marca do dispositivo que você já tem.'],
    ['dispositivos', /retorno/i, 'Por onde a água filtrada volta para a piscina.'],
    ['dispositivos', /aspira/i, 'Onde se liga a mangueira para aspirar o fundo.'],
    ['dispositivos', /n[ií]vel/i, 'Mantém a água na altura certa.'],
    ['dispositivos', /canh|hidro/i, 'Por onde sai o jato de hidromassagem.'],
    ['dispositivos', /dreno/i, 'Fica no fundo e puxa a água para o filtro ou para esvaziar.'],
    ['dispositivos', /skimmer/i, 'Fica na borda e puxa a sujeira que está boiando.'],
    ['pecas-spa', /mangueira/i, 'Leva água ou ar até os jatos.'],
    ['pecas-spa', /dreno/i, 'Saída de água no fundo do spa, usada para esvaziar.'],
    ['pecas-spa', /arejador/i, 'Regula a entrada de ar nos jatos: mais ar, mais bolhas.'],
    ['pecas-spa', /ladr/i, 'Saída que evita que a água transborde.'],
    ['pecas-spa', /suc/i, 'Por onde a bomba puxa a água do spa.'],
    ['pecas-spa', /jato/i, 'Saída de água da hidromassagem.'],
    ['pecas-spa', /borbulhador/i, 'Solta bolhas de ar na água.'],
    ['pecas-spa', /air blower/i, 'Soprador que manda ar para a água e forma as bolhas.'],
    ['pecas-spa', /aquecedor/i, 'Aquece a água do spa. Potência de 8000 W, em 220 V.'],
    ['pecas-spa', /painel/i, 'Painel para ligar a hidromassagem, com sensor de nível de água.'],
    ['pecas-spa', /bot[aã]o/i, 'Botão que liga a hidromassagem por ar, sem fio elétrico perto da água.'],
    ['pecas-spa', /manifold/i, 'Divide a água ou o ar entre vários jatos.'],
  ];

  /* O que é cada parte do kit: [regra no texto do kit, nome, explicação] */
  const PARTES_KIT = [
    [/(\d+) jatos? turbo/i, 'jatos turbo', 'Saídas de água com pressão. São eles que fazem a massagem.'],
    [/(\d+) mini jatos?/i, 'mini jatos', 'Jatos menores, para pontos específicos do corpo.'],
    [/(\d+) arejador(?:es)?/i, 'arejador', 'Controla o ar misturado na água: mais ar, mais bolhas.'],
    [/(aquecedor[^,]*)/i, 'aquecedor com painel', 'Esquenta a água. Tem 8000 W e funciona em 220 V, então a instalação elétrica precisa ser preparada para isso.'],
    [/(1 cv)/i, 'bomba de 1 cv', 'O motor que empurra a água pelos jatos.'],
    [/(\d+) LEDs?/i, 'LED', 'Ilumina a água por dentro.'],
    [/(\d+) suc/i, 'sucção', 'Por onde a bomba puxa a água para mandar de volta aos jatos.'],
    [/(\d+) ralo/i, 'ralo', 'Saída para esvaziar.'],
    [/(\d+) entrada/i, 'entrada de água com nível', 'Por onde o spa enche, com controle da altura da água.'],
    [/(hidr[aá]ulico)/i, 'parte hidráulica', 'Tubos e conexões que ligam tudo.'],
  ];
  function partesKit(info) {
    return PARTES_KIT.map(([re, nome, txt]) => {
      const m = String(info).match(re); if (!m) return null;
      const n = /^\d+$/.test(m[1]) ? +m[1] : 0;
      const plural = n > 1 ? nome.replace(/^arejador$/, 'arejadores').replace(/^LED$/, 'LEDs') : nome;
      return { nome: (n ? n + ' ' : '') + plural, txt };
    }).filter(Boolean);
  }

  const FOTO_MODELO = [
    [/3,10/, 'piscina-pequena'], [/feij/i, 'piscina-feijao'], [/4,20/, 'piscina-420'], [/5,00 x 2,26/, 'piscina-500'],
    [/6,00/, 'piscina-600'], [/praia/i, 'piscina-praia'], [/7,30/, 'piscina-730'], [/7,20/, 'piscina-retangular'], [/8,40/, 'piscina-840'],
    [/banheira/i, 'banheira'], [/spa 4/i, 'spa-4'], [/spa 5/i, 'spa'], [/spa 7/i, 'spa-grande'], [/spa 8/i, 'spa-8'],
  ];
  function foto(p) {
    if (/^(piscinas|spas)-fibra$/.test(p.categoria)) { const f = FOTO_MODELO.find(x => x[0].test(p.nome)); if (f) return f[1]; }
    if (p.categoria === 'capas' && /prote/i.test(p.nome)) return 'capa-protecao';
    if (p.categoria === 'aquecimento' && /solar|sensor|quebra/i.test(p.nome)) return 'solar';
    if (p.categoria === 'limpeza' || p.categoria === 'instalacao') return 'limpeza';
    return (GRUPOS[p.categoria] || {}).foto || 'pecas';
  }
  function explica(p) {
    const r = ITENS.find(x => x[0] === p.categoria && x[1].test(p.nome));
    return r ? r[2] : ((GRUPOS[p.categoria] || {}).texto || '');
  }
  return { SECOES, GRUPOS, foto, explica, partesKit };
})();
