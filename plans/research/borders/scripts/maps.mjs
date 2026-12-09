// Per-map settings: which image, the anchors used to georeference it, and how regions are read off it.
// Anchor pixels are approximate; on TNM maps they snap to the exact town marker in the SVG.
const P = (pts) => pts; // readability

const B7_ANCHORS = [['Hamat', [967, 406]], ['Tadmor', [1400, 618]], ['Guebal', [638, 775]], ['Sidón', [555, 968]], ['Tiro', [495, 1079]],
      ['Damasco', [830, 987]], ['Dan', [635, 1081]], ['Hazor', [611, 1160]], ['Dor', [419, 1300]], ['Meguidó', [495, 1313]], ['Bet-Seán', [590, 1343]],
      ['Jope', [369, 1500]], ['Gaza', [280, 1693]], ['Jerusalén', [514, 1592]], ['Belén', [499, 1622]], ['Hebrón', [472, 1683]], ['En-Guedí', [556, 1703]],
      ['Beer-Seba', [393, 1782]], ['Rabá', [718, 1537]], ['Hesbón', [681, 1590]], ['Medebá', [678, 1618]], ['Aroer', [686, 1703]]];
// the outline fades under the map's white haze east of the Dead Sea; its course read off the image
const B7_EAST = [[985, 1400], [930, 1510], [890, 1590], [840, 1680], [800, 1750], [775, 1830], [755, 1900], [720, 2000]];
const ORANGE7 = (H, S, V) => H > 25 && H < 50 && S > 0.2 && V > 190;
const PURPLE7 = (H, S) => (H > 255 || H < 12) && S > 0.07 && S < 0.6;

const B9_TOP = [['Sardis', [1057, 259]], ['Jerusalén', [1152, 366]], ['Babilonia', [1273, 356]], ['Ecbátana', [1326, 319]], ['Susa', [1323, 360]],
  ['Persépolis', [1382, 395]], ['Temá', [1195, 429]]];
const B9_BOT = [['Roma', [853, 948]], ['Pela de Macedonia', [984, 968]], ['Bizancio', [1069, 964]], ['Antioquía', [1165, 1043]], ['Seleucia', [1272, 1094]],
  ['Alejandría', [1081, 1123]], ['Jerusalén', [1151, 1114]],
  // coast points read off the map, to hold the west of the fit
  ['Gibraltar', [615, 1047]], ['Cabo Bon', [828, 1032]], ['Sicilia oeste', [855, 1015]], ['Cerdeña sur', [807, 997]], ['Talón de Italia', [927, 982]], ['Estrecho de Mesina', [894, 1012]]];
const B9_SEA = [[900, 330], [700, 300], [1380, 440], [1500, 520]];
const B9_LAND = [[700, 500], [800, 150], [1650, 450], [1700, 100], [600, 450]];

const B9_SEA2 = [[900, 1060], [1000, 1100], [650, 850], [1600, 1250], [1150, 950]];
const B9_LAND2 = [[1300, 800], [700, 1250], [1700, 900], [800, 700], [1300, 1250]];

export const MAPS = [
  {
    id: 'it17', source: 'Perspicacia, «Acaya», mapa «Acaya» con Macedonia (it-1 p. 40; wol it-1/2020/17)',
    image: 'img/it/it-1_17.jpg', fit: 'affine', method: 'partition', tol: 2,
    anchors: [['Corinto', [758, 1055]], ['Atenas', [925, 1040]], ['Cabo Matapán', [658, 1417]], ['Cabo Malea', [812, 1417]], ['Golfo Termaico (cabeza)', [777, 362]]],
    partition: { wL: 0.5, maxDist: 20, mode: [4, 2], gap: 6, minHole: 20000,
      classes: [
        { id: 'light', seeds: { macedonia: [[400, 300], [600, 550]] } },
        { id: 'tan', seeds: { acaya: [[600, 800], [650, 1250], [950, 950]] } },
        { id: 'dark', samples: [[300, 30], [1000, 100]] },
        { id: 'sea', samples: [[100, 1000], [1000, 1300], [1100, 600]] },
      ] },
  },
  {
    id: 'it53', source: 'Perspicacia, «Asia», mapa «Asia Menor. Nombres de las provincias romanas» (it-1 p. 233; wol it-1/2020/53)',
    image: 'img/it/it-1_53.jpg', fit: 'affine', method: 'barriers', tol: 2,
    anchors: [['Troas', [67, 392]], ['Asón', [84, 421]], ['Adramitio', [139, 410]], ['Pérgamo', [160, 461]], ['Tiatira', [219, 484]], ['Sardis', [238, 533]],
      ['Filadelfia de Asia', [283, 545]], ['Esmirna', [158, 543]], ['Éfeso', [178, 598]], ['Mileto', [172, 645]], ['Hierápolis', [340, 592]], ['Colosas', [354, 608]],
      ['Antioquía de Pisidia', [524, 541]], ['Mira', [430, 782]], ['Antioquía', [1010, 733]]],
    barriers: {
      dark: (H, S, V) => V < 90, join: 6, gap: 20,
      land: (H, S, V) => H > 20 && H < 45 && S > 0.1 && S < 0.3 && V > 220,
      sea: (r, g, b) => b > r + 10,
      // dotted lines that stop short of the coast or run under a label, continued by hand
      // the word CILICIA lies across the strip that joins Cilicia to Syria and hides the line under it
      erase: [[[930, 605], [990, 612], [1060, 645], [1110, 660], [1120, 720], [1060, 720], [930, 650]]],
      lines: [[[818, 700], [821, 720]], [[975, 598], [1000, 610], [1050, 640], [1100, 645], [1150, 640], [1200, 598]], [[1005, 175], [1005, 140]], [[528, 405], [532, 362], [560, 330]]],
      seeds: { asia: [[300, 450], [250, 650]], bitinia_ponto: [[450, 250], [870, 170]], galacia: [[680, 480], [780, 330]], polemon: [[1100, 350]],
        capadocia: [[900, 480]], antioco: [[700, 660], [1100, 570]], cilicia_siria: [[880, 720], [1080, 690]], licia: [[360, 760]], panfilia: [[560, 665]] },
    },
  },
  {
    id: 'it146', source: 'Perspicacia, «El Imperio griego», mapa de la división del imperio (it-2 p. 334; wol it-2/2020/146)',
    image: 'img/it/it-2_146.jpg', fits: ['affine', 'merc'], method: 'partition', tol: 1.5,
    anchors: [['Pela de Macedonia', [108, 161]], ['Lisimaquia', [218, 175]], ['Antioquía', [462, 354]], ['Alejandría', [280, 517]], ['Seleucia', [710, 477]],
      ['Golfo de Suez (cabeza)', [346, 573]], ['Shatt al-Arab', [831, 596]]],
    partition: { wL: 0.3, maxDist: 20, mode: [4, 2], gap: 6, minHole: 20000,
      classes: [
        { id: 'pink', seeds: { casandro: [[60, 200]] } },
        { id: 'khaki', seeds: { lisimaco: [[400, 220]] } },
        { id: 'brown', seeds: { tolomeo: [[150, 600], [250, 300]] } },
        { id: 'green', seeds: { seleuco: [[900, 500], [550, 300]] } },
        { id: 'sea', samples: [[200, 400], [420, 345]] },
        { id: 'land', samples: [[600, 600], [1000, 850], [200, 50], [1100, 100]] },
      ],
      // the leopard picture hides the northern edge of Seleucus' kingdom: it is closed on a line joining the visible ends
      force: [{ id: 'green', over: [null, 'pink', 'khaki', 'brown'], poly: [[700, 275], [800, 250], [950, 215], [1080, 190], [1140, 178], [1140, 380], [700, 380]] }] },
  },
  {
    id: 'b9gre', source: 'TNM (2019) apéndice B9, mapa inferior, «Imperio griego» (wol nwt/2019, imagen 125)',
    image: 'img/nwt2019_125.jpg', svg: 'img/nwt2019_124.svg', snap: 10, fits: ['affine', 'merc'], fitPick: 'merc', method: 'partition', tol: 1.5, anchors: B9_BOT,
    partition: { crop: [530, 650, 1270, 650], wL: 0.8, maxDist: 14, mode: [6, 2], gap: 4, minHole: 3000,
      classes: [
        { id: 'gre', seeds: { grecia: [[1500, 1080], [1052, 1000], [1100, 1180]] }, samples: [[1400, 1150], [1150, 1000]] },
        { id: 'rom', samples: [[750, 900], [700, 1080]] },
        { id: 'sea', samples: B9_SEA2 }, { id: 'land', samples: B9_LAND2 },
      ] },
  },
  {
    id: 'b9rom', source: 'TNM (2019) apéndice B9, mapa inferior, «Imperio romano» (wol nwt/2019, imagen 125)',
    image: 'img/nwt2019_125.jpg', svg: 'img/nwt2019_124.svg', snap: 10, fits: ['affine', 'merc'], fitPick: 'merc', method: 'partition', tol: 1.5, anchors: B9_BOT,
    partition: { crop: [530, 650, 1270, 650], wL: 0.8, maxDist: 14, mode: [6, 2], gap: 4, minHole: 3000,
      classes: [
        { id: 'rom', seeds: { roma: [[750, 900], [700, 1080], [1052, 1000], [1100, 1180], [655, 690]] }, samples: [[1150, 1000]] },
        { id: 'gre', samples: [[1500, 1080], [1400, 1150]] },
        { id: 'sea', samples: B9_SEA2 }, { id: 'land', samples: B9_LAND2 },
      ] },
  },
  {
    id: 'b9bab', source: 'TNM (2019) apéndice B9 «Las potencias mundiales predichas por Daniel», mapa superior, «Imperio babilónico» (wol nwt/2019, imagen 125)',
    image: 'img/nwt2019_125.jpg', svg: 'img/nwt2019_124.svg', snap: 10, fits: ['affine', 'merc'], fitPick: 'merc', method: 'partition', tol: 1.5, anchors: B9_TOP,
    partition: { crop: [530, 0, 1270, 650], wL: 0.2, maxDist: 12, mode: [3, 2], gap: 4, minHole: 3000,
      classes: [
        { id: 'bab', seeds: { babilonia: [[1200, 400], [1220, 300]] }, samples: [[1180, 430], [1200, 330], [1240, 330]] },
        { id: 'per', samples: [[1600, 300], [1050, 230], [1100, 480]] },
        { id: 'sea', samples: B9_SEA }, { id: 'land', samples: B9_LAND },
      ] },
  },
  {
    id: 'b9per', source: 'TNM (2019) apéndice B9, mapa superior, «Imperio medopersa» (wol nwt/2019, imagen 125)',
    image: 'img/nwt2019_125.jpg', svg: 'img/nwt2019_124.svg', snap: 10, fits: ['affine', 'merc'], fitPick: 'merc', method: 'partition', tol: 1.5, anchors: B9_TOP,
    partition: { crop: [530, 0, 1270, 650], wL: 0.2, maxDist: 12, mode: [7, 2], gap: 4, minHole: 3000,
      classes: [
        { id: 'per', seeds: { medopersia: [[1600, 300], [1220, 300]] }, samples: [[1050, 230], [1100, 480], [1200, 330], [1240, 330], [1047, 147], [1260, 196], [1300, 230]] },
        { id: 'bab', samples: [[1200, 400], [1180, 430]] },
        { id: 'sea', samples: B9_SEA }, { id: 'land', samples: B9_LAND },
      ] },
  },
  {
    id: 'it458', source: 'Perspicacia, «La división del reino», mapa it-1 p. 947 (wol it-1/2020/458)',
    image: 'img/it/it-1_458.jpg', fit: 'affine', method: 'partition', tol: 2,
    anchors: [['Jerusalén', [658, 1028]], ['Sidón', [734, 120]], ['Damasco', [1116, 144]], ['Quir-Haréset', [856, 1332]], ['Meguidó', [634, 614]],
      ['Jezreel', [704, 632]], ['Samaria', [641, 771]], ['Siquem', [679, 806]], ['Betel', [655, 952]], ['Jericó', [755, 979]], ['Penuel', [855, 827]],
      ['Beer-Seba', [485, 1300]], ['Dan', [814, 277]], ['Tirzá', [706, 768]], ['Siló', [680, 885]]],
    partition: { wL: 0.3, maxDist: 20, mode: [4, 2], gap: 8, minHole: 30000,
      classes: [
        { id: 'blue', seeds: { israel: [[700, 700], [1000, 600], [900, 1100]] } },
        { id: 'orange', seeds: { juda: [[550, 1200], [350, 1500]] } },
        { id: 'cream', seeds: { filistea: [[300, 1250]] } },
        { id: 'sea', samples: [[200, 500], [780, 1200], [300, 900]] },
      ] },
  },
  {
    id: 'it449', source: 'Perspicacia, «Reinos fronterizos de Israel», mapa it-1 p. 945 (wol it-1/2020/449)',
    image: 'img/it/it-1_449.jpg', fit: 'affine', method: 'partition', tol: 2,
    // only Jerusalén is marked: the rest of the fit uses the lakes, river mouths and Mount Carmel as this map draws them
    anchors: [['Jerusalén', [487, 1244]], ['Mar de Galilea norte', [612, 790]], ['Mar de Galilea sur', [610, 862]], ['Mar Muerto norte', [600, 1250]],
      ['Mar Muerto sur', [552, 1516]], ['Cabo Carmelo', [398, 822]], ['Desembocadura del Yarmuk', [606, 878]], ['Desembocadura del Jaboc', [598, 1100]],
      ['Desembocadura del Arnón', [613, 1376]]],
    partition: { wL: 0.3, maxDist: 20, mode: [4, 2], gap: 8, minHole: 30000,
      classes: [
        { id: 'fenicia', seeds: { fenicia: [[650, 300], [480, 650]] } },
        { id: 'siria', seeds: { siria: [[950, 400]] } },
        { id: 'filistea', seeds: { filistea: [[280, 1300]] } },
        { id: 'ammon', seeds: { ammon: [[950, 1200]] } },
        { id: 'moab', seeds: { moab: [[650, 1450]] } },
        { id: 'edom', seeds: { edom: [[800, 1700]] } },
        { id: 'sea', samples: [[200, 400], [580, 1350]] },
        { id: 'land', samples: [[450, 1000], [800, 900], [300, 1600]] },
        { id: 'desert', samples: [[1150, 900], [1100, 1550], [1000, 1450]] },
      ] },
  },
  {
    id: 'it516', source: 'Perspicacia, «El Imperio asirio», mapa it-1 p. 954 (wol it-1/2020/516)',
    image: 'img/it/it-1_516.jpg', method: 'partition', tol: 2,
    anchors: [['Carquemis', [598, 302]], ['Jorsabad', [785, 322]], ['Nínive', [786, 333]], ['Cálah', [791, 345]], ['Asur', [781, 370]], ['Damasco', [547, 452]],
      ['Samaria', [485, 502]], ['Jerusalén', [484, 523]], ['Babilonia', [834, 500]], ['Susa', [967, 518]]],
    partition: { wL: 0.15, maxDist: 25, mode: [4, 2], gap: 8, minHole: 30000,
      classes: [
        { id: 'tint', seeds: { asiria: [[700, 420], [900, 300], [300, 640]] }, samples: [[600, 430], [900, 450], [520, 330], [480, 600]] },
        { id: 'sea', samples: [[200, 400], [400, 80], [1050, 200], [1000, 640]] },
        { id: 'land', samples: [[300, 200], [700, 650], [1100, 450], [150, 600], [700, 600], [800, 640], [600, 660], [650, 540]] },
      ] },
  },
  {
    id: 'b4', source: 'TNM (2019) apéndice B4 «La conquista de la Tierra Prometida» (wol nwt/2019, imagen 105)',
    image: 'img/nwt2019_105.jpg', svg: 'img/nwt2019_104.svg', fit: 'affine', method: 'partition', tol: 2.5,
    anchors: [['Guebal', [877, 96]], ['Sidón', [787, 344]], ['Damasco', [1126, 368]], ['Tiro', [712, 471]], ['Dan', [883, 483]], ['Hazor', [851, 583]],
      ['Akkó', [670, 625]], ['Dor', [610, 760]], ['Astarot', [1007, 685]], ['Edréi', [1047, 765]], ['Siquem', [745, 938]], ['Tirzá', [767, 906]],
      ['Afec', [616, 984]], ['Betel', [730, 1062]], ['Jericó', [805, 1087]], ['Jerusalén', [728, 1128]], ['Rabá', [986, 1053]], ['Hesbón', [940, 1118]],
      ['Medebá', [935, 1152]], ['Aroer', [946, 1259]], ['Gaza', [442, 1247]], ['Hebrón', [680, 1235]], ['Beer-Seba', [581, 1357]], ['Laquis', [584, 1218]]],
    partition: { crop: [0, 0, 1200, 1733], wL: 0.3, maxDist: 14, mode: [4, 2], gap: 8, minHole: 15000,
      classes: [
        { id: 'green', seeds: { canaan: [[700, 800], [600, 1450], [750, 300]] } },
        { id: 'yellow', seeds: { filistea: [[480, 1290], [570, 1040]] } },
        { id: 'lilac', seeds: { og: [[1120, 730], [1080, 530]] } },
        { id: 'orange', seeds: { sehon: [[910, 1180], [870, 930], [865, 830]] } },
        { id: 'ammon', seeds: { ammon: [[1090, 1040]] } },
        { id: 'blue', seeds: { moab: [[860, 1300], [880, 1380], [950, 1330], [960, 1420]] } },
        { id: 'pink', seeds: { edom: [[750, 1550], [650, 1700]] } },
        { id: 'sea', samples: [[200, 800], [300, 1200], [800, 1200], [540, 640], [470, 1100], [300, 1350], [560, 400], [380, 1300], [830, 1380]] },
        { id: 'desert', samples: [[1150, 1350], [1100, 1600], [1150, 1150], [1000, 1450]] },
      ],
      // B4 tints Canaan the same green as the natural colour of the hills north-east of Basán, so the edge there is not visible:
      // Canaan is stopped on an approximate line from Basán's north-west corner along the Antilebanon to Lebo-Hamat.
      // In the south-west the green fades; Canaan's border there is the Torrente de Egipto (Nm 34:5), which B4 draws.
      force: [{ id: 'desert', poly: [[975, 455], [1030, 380], [1140, 250], [1200, 170], [1200, 455]] },
        { id: 'green', poly: [[202, 1402], [415, 1282], [491, 1320], [567, 1342], [578, 1353], [524, 1418], [436, 1560], [442, 1631], [425, 1631], [338, 1560], [316, 1516], [262, 1451]] }] },
  },
  {
    id: 'b7david', source: 'TNM (2019) apéndice B7 «El reino de David y el de Salomón», línea «Reino de David» (wol nwt/2019, imagen 111)',
    image: 'img/nwt2019_111.jpg', svg: 'img/nwt2019_110.svg', fit: 'affine', method: 'rings', tol: 3, anchors: B7_ANCHORS,
    rings: [{ id: 'david', test: (H, S, V) => ORANGE7(H, S, V) || PURPLE7(H, S, V), open: 0, seed: [514, 1640], lines: [B7_EAST] }],
  },
  {
    id: 'b7salomon', source: 'TNM (2019) apéndice B7 «El reino de David y el de Salomón», línea «Reino de Salomón» (wol nwt/2019, imagen 111)',
    image: 'img/nwt2019_111.jpg', svg: 'img/nwt2019_110.svg', fit: 'affine', method: 'rings', tol: 3, anchors: B7_ANCHORS,
    rings: [{ id: 'salomon', test: PURPLE7, open: 0, seed: [514, 1640], lines: [B7_EAST, [[826, 175], [830, 155], [842, 144], [860, 140]]],
      // where the two outlines run together only the orange one may show; David's own northern line (Lebo-Hamat to Tifsá) is left out
      extra: [{ test: ORANGE7, notIn: [[700, 760], [760, 640], [1480, 100], [1560, 140], [1560, 260], [820, 760]] }] }],
  },
  {
    id: 'b10', source: 'TNM (2019) apéndice B10 «Israel en tiempos de Jesús» (wol nwt/2019, imagen 127)',
    image: 'img/nwt2019_127.jpg', svg: 'img/nwt2019_126.svg', fit: 'affine', method: 'rings', tol: 2.5,
    anchors: [['Sidón', [973, 195]], ['Tiro', [843, 450]], ['Damasco', [1660, 244]], ['Cesarea de Filipo', [1207, 473]], ['Akkó', [751, 757]],
      ['Dor', [643, 1026]], ['Cesarea', [621, 1124]], ['Tiberíades', [1095, 875]], ['Capernaúm', [1120, 794]], ['Bet-Seán', [1069, 1125]],
      ['Pela', [1149, 1171]], ['Gadara', [1196, 991]], ['Hipos', [1176, 893]], ['Samaria', [839, 1317]], ['Jope', [511, 1512]], ['Afec', [646, 1468]],
      ['Lida', [616, 1601]], ['Jamnia', [508, 1678]], ['Asdod', [446, 1770]], ['Asquelón', [359, 1856]], ['Gaza', [299, 1992]], ['Jerusalén', [869, 1751]],
      ['Belén', [842, 1815]], ['Herodión', [868, 1865]], ['Hebrón', [771, 1972]], ['Masada', [957, 2150]], ['Beer-Seba', [578, 2215]],
      ['Jericó NT', [1023, 1671]], ['Qumrán', [1035, 1783]], ['Maqueronte', [1157, 1933]], ['Gerasa', [1352, 1321]], ['Rabá', [1381, 1603]]],
    rings: [
      { id: 'arquelao', test: (H, S) => H > 160 && H < 205 && S > 0.22, seed: [869, 1751] },
      { id: 'galilea', test: (H, S) => H > 255 && H < 345 && S > 0.045, seed: [950, 820] },
      { id: 'perea', test: (H, S) => H > 255 && H < 345 && S > 0.045, seed: [1200, 1600] },
      { id: 'filipo', test: (H, S, V) => H > 28 && H < 50 && S > 0.24 && V > 185, open: 3, seed: [1400, 700],
        wall: [[1792, 380], [1800, 380], [1800, 1100], [1792, 1100]],
        // the band fades over the green Hermon slopes: its outer edge, read off the image
        lines: [[[1135, 640], [1115, 560], [1115, 450], [1128, 400], [1160, 330], [1200, 282], [1260, 256], [1340, 250], [1420, 256]]] },
    ],
  },
  {
    id: 'b6', source: 'TNM (2019) apéndice B6 «La ocupación de la Tierra Prometida» (wol nwt/2019, imagen 109)',
    image: 'img/nwt2019_109.jpg', svg: 'img/nwt2019_108.svg', fit: 'affine', method: 'partition', tol: 3,
    anchors: [['Sidón', [1093, 121]], ['Tiro', [976, 343]], ['Damasco', [1691, 163]], ['Akkó', [908, 609]], ['Hazor', [1216, 538]], ['Dan', [1270, 362]],
      ['Astarot', [1486, 714]], ['Edréi', [1553, 852]], ['Dor', [804, 842]], ['Meguidó', [969, 868]], ['Bet-Seán', [1174, 929]], ['Kinéret', [1197, 650]],
      ['Jope', [690, 1273]], ['Afec', [807, 1231]], ['Betel', [1005, 1365]], ['Jerusalén', [1002, 1478]], ['Asquelón', [558, 1565]], ['Gaza', [506, 1687]],
      ['Asdod', [634, 1494]], ['Hebrón', [918, 1665]], ['En-Guedí', [1099, 1707]], ['Beer-Seba', [748, 1876]], ['Rabá', [1448, 1347]], ['Hesbón', [1368, 1462]],
      ['Dibón', [1349, 1686]], ['Aroer', [1380, 1706]]],
    partition: { crop: [0, 0, 1800, 2492], wL: 0.3, maxDist: 14, mode: [5, 2], gap: 8, minHole: 20000,
      classes: [
        { id: 'teal', seeds: { aser: [[850, 810]], gad: [[1300, 1240]] } },
        { id: 'yellow', seeds: { neftali: [[1112, 435]], efrain: [[1080, 1240]] } },
        { id: 'grey', seeds: { dan_n: [[1287, 310]], dan_s: [[720, 1320]] } },
        { id: 'salmon', seeds: { manases_e: [[1362, 685], [1550, 560]], manases_w: [[840, 1040], [1120, 1120]], ruben: [[1320, 1520]], juda: [[860, 1900], [700, 2100]] } },
        { id: 'olive', seeds: { zabulon: [[1050, 710]] } },
        { id: 'blue', seeds: { isacar: [[1112, 922]] } },
        { id: 'green', seeds: { benjamin: [[960, 1400]] } },
        { id: 'sea', samples: [[600, 1000], [1140, 1600], [300, 1400], [400, 1700]] },
        { id: 'cream', samples: [[1600, 1800], [1400, 2200], [1700, 1300]] },
        { id: 'north', samples: [[1425, 110], [1700, 200]] },
      ],
      // Judah's tint is almost the colour of the untinted land; its outline (Dead Sea, Acrabim, Cadés, Torrente de Egipto, coast)
      // was read off the image and only fills pixels that are not another tribe's colour.
      force: [{ id: 'salmon', over: ['cream', 'north', 'olive', 'teal', 'blue', 'yellow', null], poly: [[622, 1407], [1145, 1407], [1129, 1636], [1096, 1882], [1129, 2029], [1047, 2127], [916, 2176], [769, 2258], [622, 2356], [491, 2373], [409, 2324], [245, 2176], [164, 2078], [90, 1939], [245, 1833], [409, 1685], [540, 1571]] }] },
  },
];
