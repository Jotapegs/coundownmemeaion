// Estrutura da DG Arkanis, em coordenadas da imagem assets/arkanis.webp (1200 x 1196).
// nodes: pontos de navegação. walk: corredores (ida e volta). streams: windstreams (só ida).
// pois: o que aparece no mapa e pode virar passo de rota.
window.ARKANIS = {
  width: 1200,
  height: 1196,

  nodes: {
    start: [588, 1118],
    red_s: [588, 990],
    red_c: [588, 905],
    red_nw: [548, 874],
    corr_rg: [492, 876],
    green_c: [420, 915],
    green_nw: [368, 872],
    pink_c: [320, 832],
    k1: [282, 868],
    b1corr: [232, 917],
    b1: [158, 976],
    white_corr: [262, 776],
    white_c: [220, 728],
    ws1_in: [150, 662],

    k2_circ: [864, 397],
    k2: [820, 366],
    k2_j: [822, 400],
    k2_hall: [788, 393],
    or_e: [735, 398],
    or_c: [676, 442],
    big_se: [624, 412],
    big_c: [586, 380],
    big_n: [586, 302],
    k3hall: [628, 302],
    k3: [668, 302],
    yel_s: [586, 238],
    yel_c: [586, 163],
    b2hall: [705, 166],
    b2: [820, 163],
    top: [585, 82],

    lr_top: [368, 105],
    lr_c: [365, 150],
    lr_stem: [352, 262],
    lr_circ: [350, 343],

    k4: [744, 965],
    b3hall: [884, 965],
    b3: [1042, 960]
  },

  walk: [
    ['start', 'red_s'], ['red_s', 'red_c'], ['red_c', 'red_nw'], ['red_nw', 'corr_rg'],
    ['corr_rg', 'green_c'], ['green_c', 'green_nw'], ['green_nw', 'pink_c'],
    ['pink_c', 'k1'], ['k1', 'b1corr'], ['b1corr', 'b1'],
    ['pink_c', 'white_corr'], ['white_corr', 'white_c'], ['white_c', 'ws1_in'],

    // Kisk 2 fica num desvio curto: quem só passa pelo corredor não encosta nele.
    ['k2_circ', 'k2_j'], ['k2_j', 'k2_hall'], ['k2_j', 'k2'], ['k2_hall', 'or_e'], ['or_e', 'or_c'],
    ['or_c', 'big_se'], ['big_se', 'big_c'], ['big_c', 'big_n'],
    ['big_n', 'k3hall'], ['k3hall', 'k3'], ['big_n', 'yel_s'], ['yel_s', 'yel_c'],
    ['yel_c', 'b2hall'], ['b2hall', 'b2'], ['yel_c', 'top'],

    ['lr_top', 'lr_c'], ['lr_c', 'lr_stem'], ['lr_stem', 'lr_circ'],

    ['k4', 'b3hall'], ['b3hall', 'b3']
  ],

  streams: [
    {
      id: 'ws1', name: 'Windstream 1', from: 'ws1_in', to: 'k2_circ',
      points: [[118, 635], [114, 585], [138, 543], [200, 527], [243, 553], [262, 612], [318, 664],
        [418, 710], [500, 716], [585, 696], [655, 652], [722, 601], [800, 586], [856, 585],
        [925, 541], [950, 482], [946, 420], [905, 404]]
    },
    {
      id: 'ws2', name: 'Windstream 2', from: 'top', to: 'lr_top',
      points: [[592, 52], [575, 22], [540, 10], [450, 8], [392, 18], [372, 45], [370, 72]]
    },
    {
      id: 'ws3', name: 'Windstream 3', from: 'lr_circ', to: 'k4',
      points: [[362, 392], [400, 444], [470, 512], [560, 566], [625, 620], [668, 656], [697, 700],
        [706, 790], [712, 880], [733, 918]]
    }
  ],

  pois: [
    { id: 'start', type: 'start', name: 'Entrada', node: 'start', label: [0, 34] },

    { id: 'p1', type: 'pack', n: 1, hint: 'vermelho', name: 'Pack 1', node: 'red_c', label: [0, -50],
      mobs: [[556, 880], [572, 872], [589, 883], [605, 872], [622, 880], [578, 897], [605, 895],
        [555, 930], [572, 938], [590, 925], [610, 928], [624, 934], [593, 944]] },
    { id: 'p2', type: 'pack', n: 2, hint: 'verde', name: 'Pack 2', node: 'green_c', label: [0, 46],
      mobs: [[405, 920], [430, 918], [445, 913], [390, 932], [415, 936], [437, 935], [398, 946], [413, 948]] },
    { id: 'p3', type: 'pack', n: 3, hint: 'rosa', name: 'Pack 3', node: 'pink_c', label: [12, -40],
      mobs: [[305, 820], [322, 814], [340, 826], [318, 830], [302, 838], [334, 842], [312, 852], [327, 853]] },
    { id: 'p4', type: 'pack', n: 4, hint: 'branco', name: 'Pack 4', node: 'white_c', label: [44, -36],
      mobs: [[187, 722], [200, 700], [213, 710], [226, 712], [245, 705], [233, 724], [196, 736], [215, 732], [193, 748]] },
    { id: 'p5', type: 'pack', n: 5, hint: 'laranja', name: 'Pack 5', node: 'or_c', label: [-4, 74],
      mobs: [[665, 420], [679, 415], [698, 422], [660, 433], [683, 438], [670, 452], [689, 449],
        [678, 464], [672, 486], [665, 498], [686, 497], [775, 396], [789, 391], [782, 383]] },
    { id: 'p6', type: 'pack', n: 6, hint: 'amarelo', name: 'Pack 6', node: 'yel_c', label: [-62, 0],
      mobs: [[570, 143], [588, 138], [605, 141], [561, 156], [585, 160], [611, 160], [566, 172],
        [588, 178], [606, 178], [578, 186]] },

    { id: 'k1', type: 'kisk', n: 1, name: 'Kisk 1', node: 'k1', label: [-36, 4] },
    { id: 'k2', type: 'kisk', n: 2, name: 'Kisk 2', node: 'k2', label: [0, -32] },
    { id: 'k3', type: 'kisk', n: 3, name: 'Kisk 3', node: 'k3', label: [40, 4] },
    { id: 'k4', type: 'kisk', n: 4, name: 'Kisk 4', node: 'k4', label: [0, 40] },

    { id: 'b1', type: 'boss', n: 1, name: 'Boss 1', node: 'b1', label: [0, 42] },
    { id: 'b2', type: 'boss', n: 2, name: 'Boss 2', node: 'b2', label: [0, 42] },
    { id: 'b3', type: 'boss', n: 3, name: 'Boss 3', node: 'b3', label: [0, 42] }
  ]
};
