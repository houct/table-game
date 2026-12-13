const mosaic = require('./parallel-mosaic');
const timeEcho = require('./time-echo');
// 4 款「操作在你這，規則在別人那」互動小遊戲引擎
// 支援伺服器端狀態管理、防作弊驗證、猜錯重抽與動態線索即時更新

const { randomUUID } = require('node:crypto');
const sealBoundary = require('./seal-boundary');
const starChart = require('./star-chart');
const corridor = require('./time-corridor');
const foldedRealm = require('./folded-realm');
const moonCircus = require('./moon-circus');
const floorGames = new Map([
  sealBoundary, starChart, mosaic, timeEcho, corridor, foldedRealm, moonCircus,
  require('./twin-cube'),
  require('./deep-dive'),
  require('./twin-water'),
  require('./forbidden-alchemy'),
  require('./energy-cores'),
  require('./silent-symphony'),
  require('./clockwork'),
  require('./crystal-mine'),
  require('./lost-gallery'),
].map(g => [g.TYPE,g]));

const POTION_COLORS = {
  red: { label: '紅藥水', hex: '#ef4444' },
  blue: { label: '藍藥水', hex: '#3b82f6' },
  yellow: { label: '黃藥水', hex: '#eab308' },
  green: { label: '綠藥水', hex: '#22c55e' },
  purple: { label: '紫藥水', hex: '#a855f7' },
};

const POTION_SHAPES = {
  square: '方瓶',
  round: '圓瓶',
  flask: '三角瓶',
  tall: '細長瓶',
  star: '星形瓶',
};

// 經邏輯驗證具「唯一解」的魔藥配方變體
const POTION_VARIANTS = [
  {
    id: 'v1',
    shapes: { red: 'square', blue: 'round', yellow: 'flask', green: 'tall', purple: 'star' },
    answer: ['red', 'yellow', 'green', 'purple', 'blue'],
    clues: [
      '第一瓶必須倒「方瓶」；藍藥水只能放在紅藥水之後，且藍藥水是最後一瓶。',
      '綠藥水一定要緊接在黃藥水後面；紫藥水不能當最後一瓶，也不能排在綠藥水前面。',
    ],
  },
  {
    id: 'v2',
    shapes: { yellow: 'square', purple: 'round', red: 'flask', blue: 'tall', green: 'star' },
    answer: ['yellow', 'green', 'red', 'blue', 'purple'],
    clues: [
      '第一瓶必須倒「方瓶」；綠藥水一定要緊接在黃藥水後面。',
      '藍藥水必須緊接在紅藥水後面；紫藥水是最後一瓶（圓瓶）。',
    ],
  },
  {
    id: 'v3',
    shapes: { purple: 'square', green: 'round', blue: 'flask', yellow: 'tall', red: 'star' },
    answer: ['purple', 'red', 'blue', 'yellow', 'green'],
    clues: [
      '第一瓶必須倒「方瓶」；紅藥水是第 2 瓶，且藍藥水必須緊接在紅藥水後面。',
      '黃藥水不能當最後一瓶；最後一瓶是「圓瓶」。',
    ],
  },
  {
    id: 'v4',
    shapes: { blue: 'square', yellow: 'round', purple: 'flask', red: 'tall', green: 'star' },
    answer: ['blue', 'purple', 'yellow', 'green', 'red'],
    clues: [
      '第一瓶必須倒「方瓶」；「三角瓶」必須緊接在第一瓶後面。',
      '綠藥水一定要緊接在黃藥水後面；紅藥水（細長瓶）必須放在最後一瓶。',
    ],
  },
];

// 經程式驗證可解之 6 張暗室迷宮變體（座標 X:1~5 左→右，Y:1~5 下→上，支援禁連上 / 禁連右）
const MAZE_VARIANTS = [
  [[5,2],[[1,5],[2,2],[2,6],[6,1],[6,4],[6,5]],"up"],
  [[2,5],[[1,2],[1,3],[1,6],[2,6],[5,3],[6,3],[6,4]],"up"],
  [[4,4],[[2,3],[3,5],[4,2],[4,5],[5,2],[5,3],[6,4],[6,5]],"up"],
  [[1,5],[[1,3],[1,4],[4,6],[5,6],[6,2],[6,4]],"right"],
  [[5,3],[[1,2],[2,5],[3,2],[4,2],[4,3],[5,4],[6,1]],"right"],
  [[3,6],[[1,2],[1,5],[1,6],[3,4],[3,5],[4,4],[6,2],[6,3]],"right"],
].map(([keyPos, traps, forbiddenDir], i) => ({
  id: 'm' + (i + 1), start: [1, 1], exit: [6, 6], keyPos, traps, forbiddenDir,
  maxConsecutiveDir: 1,
  clues: [
    '地刺：' + traps.map(p => '(' + p + ')').join('、') + '；禁連' + (forbiddenDir === 'up' ? '上' : '右') + ' 2 步。',
    '須先踩 (' + keyPos + ') 取鑰匙，(6,6) 大門才會開！',
  ],
}));

// 經程式驗證 000~999 唯一解之 6 組三元聯立密碼鎖變體（每位數皆為 0~9 整數）
const LOCK_VARIANTS = [
  {
    id: 'l1',
    equation: '▲ × ● + ■ = 29',
    answer: '378',
    clues: [
      '▲ + ■ = 11',
      '● 為奇數，且 ▲ < ■',
    ],
  },
  {
    id: 'l2',
    equation: '▲ × ■ + ● = 31',
    answer: '734',
    clues: [
      '▲ + ● = 10',
      '■ 為偶數，且 ▲ > ●',
    ],
  },
  {
    id: 'l3',
    equation: '● × ■ + ▲ = 13',
    answer: '143',
    clues: [
      '▲ + ● = 5',
      '■ 為奇數，且 ▲ < ●',
    ],
  },
  {
    id: 'l4',
    equation: '▲ × ● - ■ = 16',
    answer: '375',
    clues: [
      '▲ + ■ = 8',
      '● 為質數，且 ▲ < ■',
    ],
  },
  {
    id: 'l5',
    equation: '● × ■ - ▲ = 13',
    answer: '382',
    clues: [
      '▲ + ■ = 5',
      '● 為偶數，且 ▲ > ■',
    ],
  },
  {
    id: 'l6',
    equation: '▲ × ■ - ● = 13',
    answer: '325',
    clues: [
      '▲ + ● = 5',
      '■ 為奇數，且 ▲ > ●',
    ],
  },
];

// 經程式窮舉驗證之 6 張關卡三機制「盲眼雷射光學陣」（分光稜鏡一分二＋雙寶石單/混色，座標 A-F / 1-6）
const OPTICAL_COLS = ['A', 'B', 'C', 'D', 'E', 'F'];
const OPTICAL_DIRS = {
  UP: { dr: -1, dc: 0 },
  DOWN: { dr: 1, dc: 0 },
  LEFT: { dr: 0, dc: -1 },
  RIGHT: { dr: 0, dc: 1 },
};
function opticalReflect(dirName, mirrorState) {
  if (mirrorState === 1) {
    if (dirName === 'RIGHT') return 'DOWN';
    if (dirName === 'DOWN') return 'RIGHT';
    if (dirName === 'LEFT') return 'UP';
    if (dirName === 'UP') return 'LEFT';
  } else if (mirrorState === 2) {
    if (dirName === 'RIGHT') return 'UP';
    if (dirName === 'UP') return 'RIGHT';
    if (dirName === 'LEFT') return 'DOWN';
    if (dirName === 'DOWN') return 'LEFT';
  }
  return dirName;
}
function opticalColorMix(colorSet) {
  if (!colorSet || colorSet.size === 0) return null;
  const r = colorSet.has('RED');
  const g = colorSet.has('GREEN');
  const b = colorSet.has('BLUE');
  if (r && g && b) return 'WHITE';
  if (r && b) return 'MAGENTA';
  if (r && g) return 'YELLOW';
  if (g && b) return 'CYAN';
  if (r) return 'RED';
  if (g) return 'GREEN';
  if (b) return 'BLUE';
  return null;
}

const OPTICAL_VARIANTS = [
  // 1-2：黑牆 ＋ 分光稜鏡
  {
    id: 'opt1',
    maxRef: 4,
    emitters: [
      { r: 0, c: 1, dir: 'DOWN', color: 'RED' },
      { r: 0, c: 2, dir: 'DOWN', color: 'GREEN' },
    ],
    mirrors: [
      { r: 1, c: 1 }, { r: 4, c: 2 }, { r: 4, c: 4 }, { r: 3, c: 3 }, { r: 1, c: 4 },
    ],
    gems: [
      { r: 5, c: 1, required: 'RED' },
      { r: 3, c: 4, required: 'YELLOW' },
    ],
    walls: [{ r: 4, c: 5 }, { r: 2, c: 3 }],
    filters: [],
    splitters: [{ r: 3, c: 1, type: 1 }],
    clues: [
      'F5 與 D3 為吸光黑牆；B6 寶石需純紅光。',
      'B4 為 ╲ 分光稜鏡（半透半折）；E4 寶石需黃光（紅＋綠）。',
    ],
  },
  {
    id: 'opt2',
    maxRef: 4,
    emitters: [
      { r: 1, c: 0, dir: 'RIGHT', color: 'RED' },
      { r: 5, c: 5, dir: 'LEFT', color: 'BLUE' },
    ],
    mirrors: [
      { r: 1, c: 1 }, { r: 1, c: 4 }, { r: 4, c: 2 }, { r: 5, c: 4 }, { r: 3, c: 2 },
    ],
    gems: [
      { r: 1, c: 5, required: 'RED' },
      { r: 4, c: 4, required: 'MAGENTA' },
    ],
    walls: [{ r: 2, c: 4 }, { r: 4, c: 0 }],
    filters: [],
    splitters: [{ r: 1, c: 2, type: 1 }],
    clues: [
      'E3 與 A5 為吸光黑牆；F2 寶石需純紅光。',
      'C2 為 ╲ 分光稜鏡（半透半折）；E5 寶石需洋紅（紅＋藍）。',
    ],
  },
  // 3-4：黑牆 ＋ 單色濾光片
  {
    id: 'opt3',
    maxRef: 4,
    emitters: [
      { r: 1, c: 0, dir: 'RIGHT', color: 'RED' },
      { r: 5, c: 2, dir: 'UP', color: 'BLUE' },
    ],
    mirrors: [
      { r: 1, c: 1 }, { r: 1, c: 3 }, { r: 2, c: 2 }, { r: 2, c: 4 }, { r: 3, c: 1 }, { r: 4, c: 1 },
    ],
    gems: [
      { r: 3, c: 4, required: 'MAGENTA' },
    ],
    walls: [{ r: 1, c: 2 }, { r: 1, c: 4 }, { r: 3, c: 0 }, { r: 4, c: 3 }],
    filters: [{ r: 3, c: 3, allowColor: 'RED' }],
    splitters: [],
    clues: [
      'C2、E2、A4、D5 為吸光黑牆；E4 寶石需洋紅（紅＋藍）。',
      'D4 為紅光濾光片（僅過紅光）。',
    ],
  },
  {
    id: 'opt4',
    maxRef: 4,
    emitters: [
      { r: 0, c: 0, dir: 'RIGHT', color: 'GREEN' },
      { r: 5, c: 5, dir: 'LEFT', color: 'RED' },
    ],
    mirrors: [
      { r: 0, c: 1 }, { r: 3, c: 1 }, { r: 5, c: 4 }, { r: 0, c: 4 }, { r: 5, c: 1 },
    ],
    gems: [
      { r: 3, c: 4, required: 'YELLOW' },
    ],
    walls: [{ r: 0, c: 2 }, { r: 2, c: 4 }, { r: 4, c: 1 }],
    filters: [{ r: 3, c: 3, allowColor: 'GREEN' }],
    splitters: [],
    clues: [
      'C1、E3、B5 為吸光黑牆；E4 寶石需黃光（紅＋綠）。',
      'D4 為綠光濾光片（僅過綠光）。',
    ],
  },
  // 5-6：黑牆 ＋ 濾光片 ＋ 分光稜鏡（三者共存）
  {
    id: 'opt5',
    maxRef: 4,
    emitters: [
      { r: 0, c: 1, dir: 'DOWN', color: 'RED' },
      { r: 0, c: 2, dir: 'DOWN', color: 'GREEN' },
    ],
    mirrors: [
      { r: 1, c: 1 }, { r: 4, c: 2 }, { r: 4, c: 4 }, { r: 1, c: 4 }, { r: 4, c: 1 },
    ],
    gems: [
      { r: 5, c: 1, required: 'RED' },
      { r: 3, c: 4, required: 'YELLOW' },
    ],
    walls: [{ r: 4, c: 5 }, { r: 2, c: 3 }],
    filters: [{ r: 3, c: 3, allowColor: 'RED' }],
    splitters: [{ r: 3, c: 1, type: 1 }],
    clues: [
      'F5 與 D3 為吸光黑牆；B6 寶石需純紅光；D4 為紅光濾光片（僅過紅光）。',
      'B4 為 ╲ 分光稜鏡（半透半折）；E4 寶石需黃光（紅＋綠）。',
    ],
  },
  {
    id: 'opt6',
    maxRef: 4,
    emitters: [
      { r: 0, c: 4, dir: 'DOWN', color: 'BLUE' },
      { r: 5, c: 0, dir: 'RIGHT', color: 'RED' },
    ],
    mirrors: [
      { r: 1, c: 4 }, { r: 5, c: 3 }, { r: 1, c: 3 }, { r: 1, c: 1 }, { r: 2, c: 2 },
    ],
    gems: [
      { r: 5, c: 4, required: 'BLUE' },
      { r: 3, c: 1, required: 'MAGENTA' },
    ],
    walls: [{ r: 4, c: 1 }, { r: 0, c: 3 }],
    filters: [{ r: 3, c: 2, allowColor: 'BLUE' }],
    splitters: [{ r: 3, c: 4, type: 2 }],
    clues: [
      'B5 與 D1 為吸光黑牆；E6 寶石需純藍光；C4 為藍光濾光片（僅過藍光）。',
      'E4 為 ╱ 分光稜鏡（半透半折）；B4 寶石需洋紅（紅＋藍）。',
    ],
  },
];

// 盲測溶液調配室變體（5 瓶無色試劑含 1 瓶干擾劑 ＋ 雙預混燒杯 ＋ 免費 pH 試紙 ＋ 安全禁忌）
const CHEMISTRY_VARIANTS = [
  {
    id: 'chem1',
    targetStyle: 'EMERALD',
    targetName: '澄清翠綠色',
    targetReqDesc: '需「亮黃＋深藍」合流，安全順序匯入',
    reagents: [
      { id: 'A', label: '甲', code: 'CH-04', trait: '微冒氣泡', icon: '🫧' },
      { id: 'B', label: '乙', code: 'CH-07', trait: '靜止無異狀', icon: '💧' },
      { id: 'C', label: '丙', code: 'CH-02', trait: '高黏稠度', icon: '🍯' },
      { id: 'D', label: '丁', code: 'CH-09', trait: '瓶身微溫', icon: '🌡️' },
      { id: 'E', label: '戊', code: 'CH-05', trait: '帶淡甜味', icon: '🧪' },
    ],
    noFirst: 'D',
    noFirstMsg: '【安全違規】「瓶身微溫」試劑（CH-09）具高揮發性，不可第一個倒入空容器！',
    noPair: ['A', 'C'],
    noPairMsg: '【隔離違規】偶數編號 CH-04 與 CH-02 純液不可直接同杯，會產生劇毒沉澱！',
    pair1: { ids: ['A', 'B'], state: 'YELLOW', label: '亮黃色溶液', ph: 'ACID' },
    pair2: { ids: ['C', 'D'], state: 'BLUE', label: '深藍色溶液', ph: 'BASE' },
    finalOrder: 'ACID_FIRST',
    clues: [
      '「澄清翠綠色」需 亮黃＋深藍 合流；微溫液不可先倒空杯。',
      '偶數編號純液禁同杯；最終合流須先酸後鹼（測 pH）。',
    ],
  },
  {
    id: 'chem2',
    targetStyle: 'AMBER',
    targetName: '琥珀金黃液',
    targetReqDesc: '需「猩紅＋青藍」合流，安全順序匯入',
    reagents: [
      { id: 'A', label: '甲', code: 'CH-06', trait: '高黏稠度', icon: '🍯' },
      { id: 'B', label: '乙', code: 'CH-01', trait: '微冒氣泡', icon: '🫧' },
      { id: 'C', label: '丙', code: 'CH-05', trait: '瓶身微溫', icon: '🌡️' },
      { id: 'D', label: '丁', code: 'CH-08', trait: '靜止無異狀', icon: '💧' },
      { id: 'E', label: '戊', code: 'CH-04', trait: '帶淡甜味', icon: '🧪' },
    ],
    noFirst: 'B',
    noFirstMsg: '【強酸濺射】編號最小試劑（CH-01）為濃縮酸，不可第一個倒入空容器！',
    noPair: ['B', 'C'],
    noPairMsg: '【隔離違規】奇數編號 CH-01 與 CH-05 純液不可直接同杯，會瞬間劇烈氣化！',
    pair1: { ids: ['A', 'B'], state: 'RED', label: '猩紅酸性液', ph: 'ACID' },
    pair2: { ids: ['C', 'D'], state: 'CYAN', label: '緩衝青藍液', ph: 'BASE' },
    finalOrder: 'ACID_FIRST',
    clues: [
      '目標「琥珀金黃液」需「猩紅＋青藍」兩杯合流；其中編號最小的試劑不可先倒空杯。',
      '奇數編號純液禁同杯；最終合流須先酸後鹼（測 pH）。',
    ],
  },
  {
    id: 'chem3',
    targetStyle: 'VIOLET',
    targetName: '澄澈紫羅蘭',
    targetReqDesc: '需「緋紅＋靛藍」合流，注意酸鹼順序',
    reagents: [
      { id: 'A', label: '甲', code: 'CH-03', trait: '瓶身微溫', icon: '🌡️' },
      { id: 'B', label: '乙', code: 'CH-06', trait: '靜止無異狀', icon: '💧' },
      { id: 'C', label: '丙', code: 'CH-08', trait: '微冒氣泡', icon: '🫧' },
      { id: 'D', label: '丁', code: 'CH-05', trait: '高黏稠度', icon: '🍯' },
      { id: 'E', label: '戊', code: 'CH-09', trait: '帶淡甜味', icon: '🧪' },
    ],
    noFirst: 'A',
    noFirstMsg: '【安全違規】「瓶身微溫」試劑（CH-03）不可第一個倒入空容器！',
    noPair: ['B', 'C'],
    noPairMsg: '【隔離違規】偶數編號 CH-06 與 CH-08 純液不可直接同杯，會產生沉澱！',
    pair1: { ids: ['A', 'B'], state: 'RED', label: '緋紅催化液', ph: 'BASE' },
    pair2: { ids: ['C', 'D'], state: 'BLUE', label: '靛藍穩定液', ph: 'ACID' },
    finalOrder: 'BASE_FIRST',
    clues: [
      '「澄澈紫羅蘭」需 緋紅＋靛藍 合流；微溫液不可先倒空杯。',
      '偶數編號純液禁同杯；最終合流須先鹼後酸（測 pH）。',
    ],
  },
  {
    id: 'chem4',
    targetStyle: 'TEAL',
    targetName: '霓虹青碧液',
    targetReqDesc: '需「檸檬黃＋冰藍」合流，注意酸鹼順序',
    reagents: [
      { id: 'A', label: '甲', code: 'CH-02', trait: '靜止無異狀', icon: '💧' },
      { id: 'B', label: '乙', code: 'CH-07', trait: '微冒氣泡', icon: '🫧' },
      { id: 'C', label: '丙', code: 'CH-04', trait: '瓶身微溫', icon: '🌡️' },
      { id: 'D', label: '丁', code: 'CH-09', trait: '高黏稠度', icon: '🍯' },
      { id: 'E', label: '戊', code: 'CH-06', trait: '帶淡甜味', icon: '🧪' },
    ],
    noFirst: 'C',
    noFirstMsg: '【安全違規】「瓶身微溫」試劑（CH-04）不可第一個倒入空容器！',
    noPair: ['B', 'D'],
    noPairMsg: '【隔離違規】奇數編號 CH-07 與 CH-09 純液不可直接同杯，會產生白色沉澱！',
    pair1: { ids: ['A', 'B'], state: 'YELLOW', label: '檸檬黃液', ph: 'BASE' },
    pair2: { ids: ['C', 'D'], state: 'CYAN', label: '冰藍穩定液', ph: 'ACID' },
    finalOrder: 'BASE_FIRST',
    clues: [
      '「霓虹青碧液」需 檸檬黃＋冰藍 合流；微溫液不可先倒空杯。',
      '奇數編號純液禁同杯；最終合流須先鹼後酸（測 pH）。',
    ],
  },
];

const BRIDGE_RIDDLES = {
  EW: '不往南北，只迎著日出與日落橫貫東西。',
  NS: '從極北直抵正南，不偏不倚貫穿子午。',
  EN: '自極北而來，轉往太陽升起的東方。',
  NW: '自極北而下，折向太陽西落之處。',
  ES: '連結太陽升起之東，與溫暖的正南。',
  SW: '連接正南與日落西方之間的彎道。',
};

const BRIDGE_VARIANTS = [
  {
    id: 'br1',
    start: [5, 0],
    end: [0, 5],
    obs: [[5, 1], [4, 1], [3, 5], [2, 0], [4, 3]],
    b1: { pos: [2, 1], type: 'NS' },
    b2: { pos: [2, 4], type: 'EN' },
    clues: [
      `① 號神祕橋墩：${BRIDGE_RIDDLES.NS}`,
      `② 號神祕橋墩：${BRIDGE_RIDDLES.EN}`,
    ],
  },
  {
    id: 'br2',
    start: [0, 0],
    end: [5, 4],
    obs: [[5, 5], [4, 4], [4, 5], [4, 1], [1, 0], [1, 1]],
    b1: { pos: [2, 3], type: 'NW' },
    b2: { pos: [3, 3], type: 'ES' },
    clues: [
      `① 號神祕橋墩：${BRIDGE_RIDDLES.NW}`,
      `② 號神祕橋墩：${BRIDGE_RIDDLES.ES}`,
    ],
  },
  {
    id: 'br3',
    start: [5, 5],
    end: [0, 0],
    obs: [[3, 3], [2, 5], [5, 3], [5, 0], [4, 3]],
    b1: { pos: [2, 4], type: 'NS' },
    b2: { pos: [2, 2], type: 'EN' },
    clues: [
      `① 號神祕橋墩：${BRIDGE_RIDDLES.NS}`,
      `② 號神祕橋墩：${BRIDGE_RIDDLES.EN}`,
    ],
  },
  {
    id: 'br4',
    start: [0, 5],
    end: [5, 0],
    obs: [[5, 5], [0, 3], [3, 4], [1, 1], [2, 4]],
    b1: { pos: [1, 5], type: 'SW' },
    b2: { pos: [4, 1], type: 'NW' },
    clues: [
      `① 號神祕橋墩：${BRIDGE_RIDDLES.SW}`,
      `② 號神祕橋墩：${BRIDGE_RIDDLES.NW}`,
    ],
  },
];

const RIVER_SPIRITS = {
  E: { id: 'E', name: '皮卡丘', elem: '電系' },
  F: { id: 'F', name: '小火龍', elem: '火系' },
  W: { id: 'W', name: '傑尼龜', elem: '水系' },
  G: { id: 'G', name: '妙蛙種子', elem: '草系' },
};

const RIVER_VARIANTS = [
  {
    id: 'rc1',
    nav: ['W'],
    bank: ['EF', 'FG'],
    boat: [],
    clues: [
      '僅「水系」可開拉普拉斯渡輪，最多 7 趟。',
      '無人看管時，電系與火系、火系與草系不可同岸。',
    ],
  },
  {
    id: 'rc2',
    nav: ['E'],
    bank: ['FG', 'GW'],
    boat: [],
    clues: [
      '僅「電系」可開拉普拉斯渡輪，最多 7 趟。',
      '無人看管時，火系與草系、草系與水系不可同岸。',
    ],
  },
  {
    id: 'rc3',
    nav: ['F'],
    bank: ['EW', 'WG'],
    boat: [],
    clues: [
      '僅「火系」可開拉普拉斯渡輪，最多 7 趟。',
      '無人看管時，電系與水系、水系與草系不可同岸。',
    ],
  },
  {
    id: 'rc4',
    nav: ['G'],
    bank: ['EF', 'EW'],
    boat: [],
    clues: [
      '僅「草系」可開拉普拉斯渡輪，最多 7 趟。',
      '無人看管時，電系與火系、電系與水系不可同岸。',
    ],
  },
];

const WATER_JUG_LABELS = ['大壺', '中壺', '小壺'];

// 經 BFS 驗證最短解之 6 組三壺調水變體（一致偏難 8～10 步，無方向禁忌）
const WATER_JUG_VARIANTS = [
  {
    id: 'wj1',
    caps: [10, 7, 3],
    targetJug: 1,
    targetAmt: 5,
    maxPours: 8,
    solution: '大→中、中→小、小→大、中→小、小→大、中→小、大→中、中→小',
    clues: [
      '必須精準量出「5 公升」純水！',
      '目標水量須裝在「7L 中壺」，且最多倒 8 次！',
    ],
  },
  {
    id: 'wj2',
    caps: [12, 7, 5],
    targetJug: 1,
    targetAmt: 6,
    maxPours: 10,
    solution: '大→中、中→小、小→大、中→小、大→中、中→小、小→大、中→小、大→中、中→小',
    clues: [
      '必須精準量出「6 公升」純水！',
      '目標水量須裝在「7L 中壺」，且最多倒 10 次！',
    ],
  },
  {
    id: 'wj3',
    caps: [10, 7, 4],
    targetJug: 1,
    targetAmt: 5,
    maxPours: 8,
    solution: '大→小、大→中、小→大、中→小、小→大、中→小、大→中、中→小',
    clues: [
      '必須精準量出「5 公升」純水！',
      '目標水量須裝在「7L 中壺」，且最多倒 8 次！',
    ],
  },
  {
    id: 'wj4',
    caps: [11, 7, 4],
    targetJug: 1,
    targetAmt: 5,
    maxPours: 8,
    solution: '大→小、小→中、大→小、小→中、中→大、小→中、大→小、小→中',
    clues: [
      '必須精準量出「5 公升」純水！',
      '目標水量須裝在「7L 中壺」，且最多倒 8 次！',
    ],
  },
  {
    id: 'wj5',
    caps: [12, 9, 5],
    targetJug: 1,
    targetAmt: 6,
    maxPours: 8,
    solution: '大→小、大→中、小→大、中→小、小→大、中→小、大→中、中→小',
    clues: [
      '必須精準量出「6 公升」純水！',
      '目標水量須裝在「9L 中壺」，且最多倒 8 次！',
    ],
  },
  {
    id: 'wj6',
    caps: [10, 7, 3],
    targetJug: 0,
    targetAmt: 5,
    maxPours: 9,
    solution: '大→中、中→小、小→大、中→小、小→大、中→小、大→中、中→小、小→大',
    clues: [
      '必須精準量出「5 公升」純水！',
      '目標水量須裝在「10L 大壺」，且最多倒 9 次！',
    ],
  },
];

const RUNE_COLOR_LABELS = { R: '紅', B: '藍', G: '綠', Y: '黃' };
const RUNE_SYMBOL_LABELS = { bolt: '⚡電', flame: '🔥火', drop: '🌊水', leaf: '🍀草' };

// 6 組一致偏難之雙屬性 15-puzzle（4 色 × 4 圖案，四角落隨機缺第 16 片，反向合法打亂保證 100% 可解）
const RUNE_FIFTEEN_VARIANTS = [
  {
    id: 'rf1',
    rowColors: ['R', 'B', 'G', 'Y'],
    colSymbols: ['bolt', 'flame', 'drop', 'leaf'],
    missingCorner: [0, 3], // 右上：紅🍀
    clues: [
      '四橫列由上到下須為「紅、藍、綠、黃」同色列！',
      '四直行左至右須為「⚡電、🔥火、🌊水、🍀草」同圖案。',
    ],
  },
  {
    id: 'rf2',
    rowColors: ['B', 'Y', 'R', 'G'],
    colSymbols: ['drop', 'bolt', 'leaf', 'flame'],
    missingCorner: [3, 0], // 左下：綠🌊
    clues: [
      '四橫列由上到下須為「藍、黃、紅、綠」同色列！',
      '四直行左至右須為「🌊水、⚡電、🍀草、🔥火」同圖案。',
    ],
  },
  {
    id: 'rf3',
    rowColors: ['G', 'R', 'Y', 'B'],
    colSymbols: ['flame', 'leaf', 'bolt', 'drop'],
    missingCorner: [0, 0], // 左上：綠🔥
    clues: [
      '四橫列由上到下須為「綠、紅、黃、藍」同色列！',
      '四直行左至右須為「🔥火、🍀草、⚡電、🌊水」同圖案。',
    ],
  },
  {
    id: 'rf4',
    rowColors: ['Y', 'G', 'B', 'R'],
    colSymbols: ['leaf', 'drop', 'flame', 'bolt'],
    missingCorner: [3, 3], // 右下：紅⚡
    clues: [
      '四橫列由上到下須為「黃、綠、藍、紅」同色列！',
      '四直行左至右須為「🍀草、🌊水、🔥火、⚡電」同圖案。',
    ],
  },
  {
    id: 'rf5',
    rowColors: ['R', 'G', 'Y', 'B'],
    colSymbols: ['bolt', 'drop', 'leaf', 'flame'],
    missingCorner: [3, 0], // 左下：藍⚡
    clues: [
      '四橫列由上到下須為「紅、綠、黃、藍」同色列！',
      '四直行左至右須為「⚡電、🌊水、🍀草、🔥火」同圖案。',
    ],
  },
  {
    id: 'rf6',
    rowColors: ['B', 'R', 'G', 'Y'],
    colSymbols: ['flame', 'bolt', 'drop', 'leaf'],
    missingCorner: [0, 3], // 右上：藍🍀
    clues: [
      '四橫列由上到下須為「藍、紅、綠、黃」同色列！',
      '四直行左至右須為「🔥火、⚡電、🌊水、🍀草」同圖案。',
    ],
  },
];

const BACKPACK_SIZE = 5;
const curtainCall = require('./curtain-call');
const BACKPACK_ITEMS = [
  ['bottle', '水壺', '💧', [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]]],
  ['stove', '營火爐', '🔥', [[0, 0], [1, 0], [2, 0], [2, 1]]],
  ['tent', '帳篷', '⛺', [[0, 0], [0, 1], [0, 2], [1, 1]]],
  ['mat', '睡墊', '🛏️', [[0, 0], [0, 1], [1, 0], [1, 1]]],
  ['rope', '繩索', '🪢', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 2]]],
  ['compass', '指南針', '🧭', [[0, 0], [0, 1], [1, 0]]],
].map(([id, label, icon, cells]) => {
  const turns = Array.from({ length: 4 }, () => {
    const current = cells;
    const height = Math.max(...cells.map(([r]) => r)) + 1;
    cells = cells.map(([r, c]) => [c, height - 1 - r]);
    return current;
  });
  return { id, label, icon, turns };
});

const BACKPACK_VARIANTS = [
  ['左', true, [[1, 0, 2], [3, 0, 3], [0, 3, 1], [3, 3, 0], [0, 2, 3], [0, 0, 0]]],
  ['上', false, [[0, 1, 3], [0, 0, 0], [2, 3, 1], [3, 0, 0], [2, 2, 3], [0, 3, 1]]],
  ['右', true, [[1, 3, 0], [0, 2, 1], [2, 0, 3], [0, 0, 0], [2, 1, 1], [3, 3, 2]]],
  ['下', false, [[3, 1, 1], [2, 3, 2], [0, 0, 3], [0, 3, 0], [0, 1, 1], [3, 0, 3]]],
].map(([edge, matAdjacent, solution], index) => ({
  id: `pack${index + 1}`,
  solution,
  clues: [
    `水壺貼著背包的${edge}邊，睡墊貼著對面的那條邊。`,
    '營火爐要和水壺共邊，且不能和帳篷共邊。',
    matAdjacent ? '帳篷要和睡墊共邊。' : '帳篷不能和睡墊共邊。',
  ],
}));

function backpackCells(item, { r, c, turn }) {
  return item.turns[turn].map(([y, x]) => [r + y, c + x]);
}

function backpackFits(items, placements, id, placement) {
  const cells = backpackCells(items.find((item) => item.id === id), placement);
  if (cells.some(([r, c]) => r < 0 || r >= BACKPACK_SIZE || c < 0 || c >= BACKPACK_SIZE)) return false;
  const occupied = new Set(items.flatMap((item) => item.id !== id && placements[item.id]
    ? backpackCells(item, placements[item.id]).map(([r, c]) => r * BACKPACK_SIZE + c)
    : []));
  return cells.every(([r, c]) => !occupied.has(r * BACKPACK_SIZE + c));
}

// ===== 寶可夢宿舍分配表（dorm-assign）：6 組 8 房 (2×4) 嚴格唯一解且 4 線索全必備之燒腦邏輯謎題 =====
// 房間索引：0:201陽台 1:202書房 2:203畫室 3:204觀星 | 4:101暖爐 5:102廚房 6:103大廳 7:104魚缸
const DORM_POKE_LABELS = {
  pika: '皮卡丘',
  char: '小火龍',
  squi: '傑尼龜',
  bulb: '妙蛙種子',
  eeve: '伊布',
  jigg: '胖丁',
  psyd: '可達鴨',
  snor: '卡比獸',
};

const DORM_ASSIGN_VARIANTS = [
  {
    id: 'dm1',
    solution: ['pika', 'eeve', 'jigg', 'char', 'bulb', 'snor', 'psyd', 'squi'],
    clues: [
      '卡比獸嘴饞住廚房或大廳，且好朋友伊布住在牠正上方。',
      '水火冤家小火龍與傑尼龜是上下樓鄰居，傑尼龜住暖爐或魚缸。',
      '皮卡丘住陽台或觀星，與妙蛙種子是上下樓鄰居，且與伊布是左右好朋友。',
      '胖丁怕吵與皮卡丘同層但不相鄰，可達鴨緊鄰卡比獸右側。',
    ],
  },
  {
    id: 'dm2',
    solution: ['jigg', 'bulb', 'pika', 'eeve', 'char', 'squi', 'snor', 'psyd'],
    clues: [
      '小火龍怕冷住 1F 靠邊間，正上方住著愛唱歌的胖丁。',
      '卡比獸懶得爬樓梯住廚房或大廳，皮卡丘是牠上下樓鄰居且不與胖丁相鄰。',
      '妙蛙種子與傑尼龜是上下樓鄰居，且妙蛙種子緊鄰胖丁右側。',
      '伊布與可達鴨住不同樓層，伊布住陽台或觀星，可達鴨與小火龍同層。',
    ],
  },
  {
    id: 'dm3',
    solution: ['eeve', 'pika', 'char', 'bulb', 'snor', 'psyd', 'jigg', 'squi'],
    clues: [
      '卡比獸不想爬樓梯住暖爐或魚缸，且好朋友伊布住在牠正上方。',
      '傑尼龜與妙蛙種子是上下樓鄰居，且妙蛙種子住陽台或觀星。',
      '可達鴨住廚房或大廳，正上方住著皮卡丘，且皮卡丘緊鄰伊布右側。',
      '小火龍與胖丁是上下樓鄰居，小火龍與伊布同層但不相鄰。',
    ],
  },
  {
    id: 'dm4',
    solution: ['squi', 'jigg', 'eeve', 'pika', 'psyd', 'char', 'bulb', 'snor'],
    clues: [
      '小火龍住廚房或大廳，正上方住著愛唱歌的胖丁。',
      '傑尼龜與可達鴨是上下樓鄰居，且傑尼龜緊鄰胖丁左側。',
      '皮卡丘住陽台或觀星，卡比獸住 1F 且與小火龍同層但不相鄰。',
      '伊布與妙蛙種子是上下樓鄰居，伊布住書房或畫室，且與卡比獸不同直行。',
    ],
  },
  {
    id: 'dm5',
    solution: ['bulb', 'char', 'psyd', 'jigg', 'eeve', 'snor', 'squi', 'pika'],
    clues: [
      '妙蛙種子愛曬太陽住陽台或觀星，伊布是牠的上下樓鄰居。',
      '小火龍與卡比獸是上下樓鄰居，卡比獸住廚房或大廳且緊鄰伊布右側。',
      '水火冤家小火龍與傑尼龜住不同樓層，傑尼龜與伊布同層但不相鄰。',
      '胖丁住陽台或觀星，皮卡丘是牠上下樓鄰居，可達鴨怕潮濕不住魚缸。',
    ],
  },
  {
    id: 'dm6',
    solution: ['char', 'eeve', 'squi', 'psyd', 'pika', 'jigg', 'snor', 'bulb'],
    clues: [
      '皮卡丘與小火龍是上下樓鄰居，且小火龍住陽台或觀星。',
      '伊布與胖丁是上下樓鄰居，且胖丁緊鄰皮卡丘右側。',
      '卡比獸懶得爬樓梯住廚房或大廳，傑尼龜住牠正上方且不與小火龍相鄰。',
      '妙蛙種子與可達鴨住不同樓層，妙蛙種子住暖爐或魚缸且與卡比獸同層相鄰。',
    ],
  },
];

function buildRuneGoalBoard(v) {
  const board = [];
  for (let r = 0; r < 4; r++) {
    const row = [];
    for (let c = 0; c < 4; c++) {
      if (r === v.missingCorner[0] && c === v.missingCorner[1]) row.push(null);
      else row.push(`${v.rowColors[r]}_${v.colSymbols[c]}`);
    }
    board.push(row);
  }
  return board;
}

function runeBoardManhattan(board, v) {
  let dist = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const id = board[r][c];
      if (!id) continue;
      const [col, sym] = id.split('_');
      const tr = v.rowColors.indexOf(col);
      const tc = v.colSymbols.indexOf(sym);
      if (tr >= 0 && tc >= 0) dist += Math.abs(r - tr) + Math.abs(c - tc);
    }
  }
  return dist;
}

function scrambleRuneBoard(v) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  let bestBoard = null;
  let bestDist = -1;
  // 反向合法滑動確保 100% 可解，並挑選曼哈頓距離達標的一致偏難盤面
  for (let trial = 0; trial < 12; trial++) {
    const b = buildRuneGoalBoard(v);
    let er = v.missingCorner[0];
    let ec = v.missingCorner[1];
    let prevR = -1;
    let prevC = -1;
    const walkSteps = 58 + Math.floor(Math.random() * 14);
    for (let s = 0; s < walkSteps; s++) {
      const opts = [];
      for (const [dr, dc] of dirs) {
        const nr = er + dr;
        const nc = ec + dc;
        if (nr < 0 || nr >= 4 || nc < 0 || nc >= 4) continue;
        if (nr === prevR && nc === prevC) continue;
        opts.push([nr, nc]);
      }
      const [nr, nc] = opts[Math.floor(Math.random() * opts.length)];
      b[er][ec] = b[nr][nc];
      b[nr][nc] = null;
      prevR = er;
      prevC = ec;
      er = nr;
      ec = nc;
    }
    const d = runeBoardManhattan(b, v);
    if (d > bestDist) {
      bestDist = d;
      bestBoard = b;
    }
    if (d >= 26 && d <= 36) return b;
  }
  return bestBoard;
}

const CHEM_DECOY_COLORS = [
  { state: 'DECOY_AMBER', label: '淡琥珀液', ph: 'NEUTRAL' },
  { state: 'DECOY_VIOLET', label: '淺紫混合液', ph: 'NEUTRAL' },
  { state: 'DECOY_TEAL', label: '暗青溶液', ph: 'NEUTRAL' },
  { state: 'DECOY_ROSE', label: '淡粉混合液', ph: 'NEUTRAL' },
  { state: 'DECOY_ORANGE', label: '淡橘溶液', ph: 'NEUTRAL' },
  { state: 'DECOY_MINT', label: '薄荷綠液', ph: 'NEUTRAL' },
  { state: 'DECOY_INDIGO', label: '霧靛溶液', ph: 'NEUTRAL' },
];

const CHEM_PAIR_ORDER = ['AB', 'AC', 'AD', 'AE', 'BC', 'BD', 'BE', 'CD', 'CE', 'DE'];

function evaluateChemMix(v, items) {
  if (!items || items.length === 0) return { state: 'EMPTY', label: '空容器', ph: null };
  const matchSet = (arr, ids) => arr.length === 2 && ids.every((id) => arr.includes(id));

  if (items.length === 1) {
    if (items[0] === v.noFirst) return { state: 'ERROR', reason: v.noFirstMsg };
    const reg = v.reagents.find((r) => r.id === items[0]);
    return { state: 'CLEAR', label: `單液 (${reg ? reg.label : items[0]})`, ph: null };
  }

  if (items.length === 2) {
    if (matchSet(items, v.noPair)) return { state: 'ERROR', reason: v.noPairMsg };
    if (matchSet(items, v.pair1.ids)) return { state: v.pair1.state, label: v.pair1.label, ph: v.pair1.ph };
    if (matchSet(items, v.pair2.ids)) return { state: v.pair2.state, label: v.pair2.label, ph: v.pair2.ph };
    const sortedKey = [...items].sort().join('');
    const pIdx = CHEM_PAIR_ORDER.indexOf(sortedKey);
    return CHEM_DECOY_COLORS[(pIdx >= 0 ? pIdx : 0) % CHEM_DECOY_COLORS.length];
  }

  if (items.length === 3) {
    return { state: 'DULL', label: '比例失衡灰液', ph: 'NEUTRAL' };
  }

  if (items.length === 4) {
    const firstTwo = items.slice(0, 2);
    const lastTwo = items.slice(2, 4);
    const p1First = matchSet(firstTwo, v.pair1.ids) && matchSet(lastTwo, v.pair2.ids);
    const p2First = matchSet(firstTwo, v.pair2.ids) && matchSet(lastTwo, v.pair1.ids);
    if (!p1First && !p2First) {
      return { state: 'ERROR', reason: '【合流失敗】未先在預混燒杯調出兩種正確中間色，直接混合產生混濁沉澱！' };
    }
    const firstPh = p1First ? v.pair1.ph : v.pair2.ph;
    const secondPh = p1First ? v.pair2.ph : v.pair1.ph;
    if (v.finalOrder === 'ACID_FIRST' && !(firstPh === 'ACID' && secondPh === 'BASE')) {
      return { state: 'ERROR', reason: '【暴沸違規】合流順序顛倒！必須先倒入酸性液，再倒入鹼性液！' };
    }
    if (v.finalOrder === 'BASE_FIRST' && !(firstPh === 'BASE' && secondPh === 'ACID')) {
      return { state: 'ERROR', reason: '【暴沸違規】合流順序顛倒！必須先倒入鹼性液，再倒入酸性液！' };
    }
    return { state: v.targetStyle, label: v.targetName, ph: 'NEUTRAL' };
  }

  return { state: 'ERROR', reason: '【容器溢滿】超過單一容器最大容量（4 份）！' };
}

// 經邏輯驗證具「唯一解」的怪獸點餐機變體（6隻怪獸依序排在 2x3 格子，index 0 為左上角）
const MONSTER_VARIANTS = [
  {
    id: 'd1',
    monsters: [
      { id: 'm0', color: 'purple', shape: 'round', eyes: 3, wings: true, hat: 'yellow' },
      { id: 'm1', color: 'blue', shape: 'square', eyes: 2, wings: false, hat: 'none' },
      { id: 'm2', color: 'green', shape: 'triangle', eyes: 4, wings: true, hat: 'red' },
      { id: 'm3', color: 'orange', shape: 'square', eyes: 1, wings: false, hat: 'blue' },
      { id: 'm4', color: 'yellow', shape: 'round', eyes: 2, wings: true, hat: 'none' },
      { id: 'm5', color: 'pink', shape: 'triangle', eyes: 3, wings: false, hat: 'crown' },
    ],
    answer: ['m1', 'm3', 'm4'],
    clues: [
      '第一道選「偶數隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「有戴帽子」的那隻。',
      '最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
    ],
  },
  {
    id: 'd2',
    monsters: [
      { id: 'm0', color: 'orange', shape: 'square', eyes: 1, wings: false, hat: 'blue' },
      { id: 'm1', color: 'green', shape: 'round', eyes: 4, wings: true, hat: 'none' },
      { id: 'm2', color: 'pink', shape: 'triangle', eyes: 2, wings: false, hat: 'red' },
      { id: 'm3', color: 'blue', shape: 'round', eyes: 3, wings: true, hat: 'yellow' },
      { id: 'm4', color: 'purple', shape: 'square', eyes: 2, wings: true, hat: 'crown' },
      { id: 'm5', color: 'yellow', shape: 'triangle', eyes: 1, wings: false, hat: 'none' },
    ],
    answer: ['m2', 'm4', 'm3'],
    clues: [
      '第一道選「偶數隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「戴著皇冠」的那隻。',
      '最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
    ],
  },
  {
    id: 'd3',
    monsters: [
      { id: 'm0', color: 'yellow', shape: 'triangle', eyes: 2, wings: true, hat: 'green' },
      { id: 'm1', color: 'purple', shape: 'round', eyes: 4, wings: false, hat: 'red' },
      { id: 'm2', color: 'blue', shape: 'square', eyes: 3, wings: true, hat: 'none' },
      { id: 'm3', color: 'pink', shape: 'square', eyes: 1, wings: false, hat: 'blue' },
      { id: 'm4', color: 'green', shape: 'round', eyes: 3, wings: true, hat: 'none' },
      { id: 'm5', color: 'orange', shape: 'triangle', eyes: 2, wings: true, hat: 'crown' },
    ],
    answer: ['m1', 'm3', 'm4'],
    clues: [
      '第一道選「4 隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「有戴帽子」的那隻。',
      '最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
    ],
  },
];

function pickDifferent(arr, prevId) {
  const pool = arr.filter((x) => x.id !== prevId);
  const target = pool.length > 0 ? pool : arr;
  return target[Math.floor(Math.random() * target.length)];
}

const SEISMIC_VARIANTS = [
  {
    id: 'eq1',
    depth: 18,
    epicenter: 'D5',
    magnitude: '3.2',
    stations: [
      { id: '甲', r: 1, c: 3, geo: 'GEO-S', color: '#38bdf8', tp: 8.0, ts: 13.0, dt: 5.0, amp: 20 },
      { id: '乙', r: 4, c: 0, geo: 'GEO-A', color: '#a855f7', tp: 10.0, ts: 16.0, dt: 6.0, amp: 100 },
      { id: '丙', r: 4, c: 6, geo: 'GEO-R', color: '#f43f5e', tp: 12.0, ts: 15.75, dt: 3.75, amp: 10 },
    ],
  },
  {
    id: 'eq2',
    depth: 18,
    epicenter: 'F4',
    magnitude: '4.2',
    stations: [
      { id: '甲', r: 3, c: 2, geo: 'GEO-S', color: '#38bdf8', tp: 9.0, ts: 14.0, dt: 5.0, amp: 200 },
      { id: '乙', r: 0, c: 5, geo: 'GEO-A', color: '#a855f7', tp: 11.0, ts: 17.0, dt: 6.0, amp: 1000 },
      { id: '丙', r: 6, c: 5, geo: 'GEO-R', color: '#f43f5e', tp: 10.5, ts: 14.25, dt: 3.75, amp: 100 },
    ],
  },
  {
    id: 'eq3',
    depth: 12,
    epicenter: 'E5',
    magnitude: '2.9',
    stations: [
      { id: '甲', r: 2, c: 4, geo: 'GEO-A', color: '#38bdf8', tp: 8.0, ts: 12.0, dt: 4.0, amp: 100 },
      { id: '乙', r: 4, c: 2, geo: 'GEO-R', color: '#a855f7', tp: 10.0, ts: 12.5, dt: 2.5, amp: 10 },
      { id: '丙', r: 6, c: 4, geo: 'GEO-A', color: '#f43f5e', tp: 11.0, ts: 15.0, dt: 4.0, amp: 100 },
    ],
  },
  {
    id: 'eq4',
    depth: 32,
    epicenter: 'C4',
    magnitude: '3.2',
    stations: [
      { id: '甲', r: 0, c: 2, geo: 'GEO-R', color: '#38bdf8', tp: 9.0, ts: 14.0, dt: 5.0, amp: 10 },
      { id: '乙', r: 3, c: 5, geo: 'GEO-A', color: '#a855f7', tp: 10.0, ts: 18.0, dt: 8.0, amp: 100 },
      { id: '丙', r: 6, c: 2, geo: 'GEO-R', color: '#f43f5e', tp: 11.5, ts: 16.5, dt: 5.0, amp: 10 },
    ],
  },
  {
    id: 'eq5',
    depth: 30,
    epicenter: 'D5',
    magnitude: '2.9',
    stations: [
      { id: '甲', r: 2, c: 3, geo: 'GEO-A', color: '#38bdf8', tp: 9.0, ts: 15.8, dt: 6.8, amp: 100 },
      { id: '乙', r: 0, c: 6, geo: 'GEO-A', color: '#a855f7', tp: 11.0, ts: 21.0, dt: 10.0, amp: 13 },
      { id: '丙', r: 0, c: 0, geo: 'GEO-R', color: '#f43f5e', tp: 10.0, ts: 16.25, dt: 6.25, amp: 1.3 },
    ],
  },
  {
    id: 'eq6',
    depth: 30,
    epicenter: 'F5',
    magnitude: '3.8',
    stations: [
      { id: '甲', r: 2, c: 5, geo: 'GEO-A', color: '#38bdf8', tp: 8.5, ts: 15.3, dt: 6.8, amp: 800 },
      { id: '乙', r: 4, c: 7, geo: 'GEO-R', color: '#a855f7', tp: 10.0, ts: 14.25, dt: 4.25, amp: 80 },
      { id: '丙', r: 1, c: 1, geo: 'GEO-R', color: '#f43f5e', tp: 12.0, ts: 18.25, dt: 6.25, amp: 10 },
    ],
  },
];

const SEISMIC_CLUES = [
  {
    text: '🪨【地質波速手冊】提供各測站波速係數 k 與震源深度投影公式，請點下方開啟圖卡協助換算！',
    imageUrl: '/images/quake-manual-a.svg',
  },
  {
    text: '📊【場址與規模手冊】提供場址振幅還原倍率與芮氏規模對照表，請點下方開啟圖卡協助查表！',
    imageUrl: '/images/quake-manual-b.svg',
  },
];

const MAGNET_FLOORS = [
  {
    id: '1F',
    title: '1F・錨點二段跳',
    maxPulses: 5,
    startA: [0, 5],
    startB: [1, 5],
    goalA: [5, 0],
    goalB: [3, 1],
    chasms: [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [3, 2]],
    walls: [[5, 2], [4, 0]],
    redPlate: [3, 3],
    redGate: [4, 2],
    bluePlate: [3, 0],
    blueGate: [5, 1],
  },
  {
    id: '2F',
    title: '2F・氣閘室',
    maxPulses: 4,
    startA: [5, 0],
    startB: [3, 1],
    goalA: [0, 5],
    goalB: [0, 3],
    chasms: [[1, 3], [3, 3]],
    walls: [[2, 0], [2, 1], [2, 2], [2, 3], [0, 4], [4, 1], [4, 2]],
    redPlate: [5, 2],
    redGate: [2, 4],
    bluePlate: [1, 4],
    blueGate: [2, 5],
  },
  {
    id: '3F',
    title: '3F・終極核心',
    maxPulses: 5,
    startA: [0, 5],
    startB: [0, 3],
    goalA: [5, 0],
    goalB: [5, 1],
    chasms: [[3, 1], [3, 2], [3, 3], [3, 5], [4, 2], [2, 2], [5, 3], [5, 2], [1, 5]],
    walls: [[5, 5], [1, 4], [2, 1]],
    redPlate: [4, 0],
    redGate: [3, 4],
    bluePlate: [1, 3],
    blueGate: [3, 0],
  },
];

const BALANCE_ANSWER_DELAY_MS = 30_000;

function createCoinRound(prevFake) {
  const coins = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const fakeCandidates = coins.filter((c) => c !== prevFake);
  const fakeCoin = fakeCandidates[Math.floor(Math.random() * fakeCandidates.length)];
  const fakeDir = Math.random() < 0.5 ? 'lighter' : 'heavier';
  return {
    fakeCoin,
    fakeDir,
    weighsUsed: 0,
    maxWeighs: 2,
    history: [],
    clues: [
      '9 枚金幣僅 1 枚假幣，其餘等重，限秤 2 次。',
      `本局的假幣重量「${fakeDir === 'lighter' ? '比真幣輕' : '比真幣重'}」！`,
    ],
  };
}

function getDefaultWrongConfig(type) {
  if (type === 'potion-bench' || type === 'monster-diner' || type === 'symbol-lock' || type === 'seismic-locator') {
    return { wrongPolicy: 'retry-then-reroll', maxRetries: 1 };
  }
  if (type === 'blind-maze') {
    return { wrongPolicy: 'retry-then-reroll', maxRetries: 2 };
  }
  return { wrongPolicy: 'immediate-reroll', maxRetries: 0 };
}

function pickVariant(list, prevId, variantIndex) {
  if (typeof variantIndex === 'number' && list.length > 0) {
    return list[((variantIndex % list.length) + list.length) % list.length];
  }
  return pickDifferent(list, prevId);
}

function getMinigameVariantCount(type) {
  const game = floorGames.get(type);
  if (game) return game.FLOORS.length;
  if (type === 'curtain-call') return curtainCall.cases.length;
  if (type === 'potion-bench') return POTION_VARIANTS.length;
  if (type === 'blind-maze') return MAZE_VARIANTS.length;
  if (type === 'monster-diner') return MONSTER_VARIANTS.length;
  if (type === 'symbol-lock') return LOCK_VARIANTS.length;
  if (type === 'laser-array') return OPTICAL_VARIANTS.length;
  if (type === 'chemistry-lab') return CHEMISTRY_VARIANTS.length;
  if (type === 'bridge-path') return BRIDGE_VARIANTS.length;
  if (type === 'river-crossing') return RIVER_VARIANTS.length;
  if (type === 'water-jugs') return WATER_JUG_VARIANTS.length;
  if (type === 'rune-fifteen') return RUNE_FIFTEEN_VARIANTS.length;
  if (type === 'dorm-assign') return DORM_ASSIGN_VARIANTS.length;
  if (type === 'backpack-pack') return BACKPACK_VARIANTS.length;
  if (type === 'seismic-locator') return SEISMIC_VARIANTS.length;
  if (type === 'magnet-twins') return MAGNET_FLOORS.length;
  if (type === 'shadow-maze') return SHADOW_MAZE_FLOORS.length;
  if (type === 'gravity-astrolabe') return ASTROLABE_FLOORS.length;
  if (type === 'portal-box') return PORTAL_BOX_FLOORS.length;
  if (type === 'phase-bridge') return PHASE_BRIDGE_FLOORS.length;
  if (type === 'gear-vault') return GEAR_VAULT_FLOORS.length;
  if (type === 'prism-relay') return PRISM_RELAY_FLOORS.length;
  if (type === 'hanoi-tower') return 2;
  return 1;
}

function getMinigameAnswerSummary(st) {
  if (!st) return '';
  const game = floorGames.get(st.type);
  if (game) return game.answerSummary(st);
  if (st.type === 'curtain-call') return st.answer.map((actor) => curtainCall.cast[actor]).join(' → ');
  if (st.type === 'backpack-pack') {
    const variant = BACKPACK_VARIANTS.find(({ id }) => id === st.variantId);
    return variant.solution.map(([r, c, turn], index) =>
      `${BACKPACK_ITEMS[index].label} ${'ABCDE'[c]}${r + 1}↻${turn * 90}°`).join('｜');
  }
  if (st.type === 'potion-bench') return `魔藥順序：${(st.answerOrder || []).map((c) => POTION_COLORS[c]?.label || c).join(' → ')}`;
  if (st.type === 'balance-scale') return `假幣為「${st.fakeCoin} 號」（${st.fakeType === 'heavy' ? '較重' : '較輕'}）`;
  if (st.type === 'blind-maze') return `鑰匙 (${st.keyPos}) → 出口 (${st.exit})`;
  if (st.type === 'monster-diner') return `出餐順序：${(st.answerIds || []).join(' → ')}`;
  if (st.type === 'hanoi-tower') return `目標柱：${st.targetPeg === 1 ? '中柱' : '右柱'}`;
  if (st.type === 'symbol-lock') return `密碼：${st.answer || ''}`;
  if (st.type === 'laser-array') {
    const walls = (st.walls || []).map((w) => `${OPTICAL_COLS[w.c]}${w.r + 1}`).join('、') || '無';
    const split = (st.splitters || []).map((s) => `${OPTICAL_COLS[s.c]}${s.r + 1}(${s.type === 1 ? '╲' : '╱'})`).join('、') || '無';
    const filt = (st.filters || []).map((f) => `${OPTICAL_COLS[f.c]}${f.r + 1}(${f.allowColor})`).join('、') || '無';
    return `變體 ${st.variantId}｜黑牆：${walls}｜濾光：${filt}｜分光：${split}`;
  }
  if (st.type === 'chemistry-lab') {
    const v = CHEMISTRY_VARIANTS.find((x) => x.id === st.variantId);
    if (!v) return '';
    return `變體 ${v.id}｜${v.pair1.label}(${v.pair1.ids.join('+')}, ${v.pair1.ph}) ＋ ${v.pair2.label}(${v.pair2.ids.join('+')}, ${v.pair2.ph})｜順序：${v.finalOrder === 'ACID_FIRST' ? '先酸後鹼' : '先鹼後酸'}`;
  }
  if (st.type === 'dial-lock') {
    return `密碼：${(st.answers || []).join(' / ')}`;
  }
  if (st.type === 'bridge-path') {
    const v = BRIDGE_VARIANTS.find((x) => x.id === st.variantId);
    return v ? `變體 ${v.id}｜橋① ${v.b1.type}、橋② ${v.b2.type}` : '';
  }
  if (st.type === 'river-crossing') {
    const v = RIVER_VARIANTS.find((x) => x.id === st.variantId);
    return v ? `變體 ${v.id}｜領航：${v.nav.join('/')}｜同船禁：${v.boat.join('/')}` : '';
  }
  if (st.type === 'water-jugs') {
    const v = WATER_JUG_VARIANTS.find((x) => x.id === st.variantId);
    return v
      ? `變體 ${v.id}｜目標：${v.caps[v.targetJug]}L ${WATER_JUG_LABELS[v.targetJug]} ${v.targetAmt}L（限 ${v.maxPours} 步）｜解：${v.solution}`
      : '';
  }
  if (st.type === 'rune-fifteen') {
    const v = RUNE_FIFTEEN_VARIANTS.find((x) => x.id === st.variantId);
    if (!v) return '';
    const cornerMap = { '0,0': '左上', '0,3': '右上', '3,0': '左下', '3,3': '右下' };
    const rowsTxt = v.rowColors.map((c) => RUNE_COLOR_LABELS[c]).join('');
    const colsTxt = v.colSymbols.map((s) => RUNE_SYMBOL_LABELS[s]).join('、');
    const cName = cornerMap[v.missingCorner.join(',')] || '';
    return `變體 ${v.id}｜橫列：${rowsTxt}｜直行：${colsTxt}｜第16片：${cName}角`;
  }
  if (st.type === 'dorm-assign') {
    const v = DORM_ASSIGN_VARIANTS.find((x) => x.id === st.variantId);
    if (!v) return '';
    const f2 = v.solution.slice(0, 4).map((id) => DORM_POKE_LABELS[id]).join(' / ');
    const f1 = v.solution.slice(4, 8).map((id) => DORM_POKE_LABELS[id]).join(' / ');
    return `變體 ${v.id}｜2F：${f2}｜1F：${f1}`;
  }
  if (st.type === 'seismic-locator') {
    return `變體 ${st.variantId}（h=${st.depth}km）｜震央：${st.epicenter}｜規模：ML ${st.magnitude}`;
  }
  if (st.type === 'magnet-twins') {
    return `雙人磁極（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 樓）｜A(${st.posA.join(',')})・B(${st.posB.join(',')})`;
  }
  if (st.type === 'shadow-maze') {
    return `光影迷宮（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 樓）｜太陽(${st.posA.join(',')})・月亮(${st.posB.join(',')})`;
  }
  if (st.type === 'gravity-astrolabe') {
    const f = ASTROLABE_FLOORS[st.floorIdx || 0];
    const dirMap = { up: '↑', down: '↓', left: '←', right: '→' };
    const seq = f?.solution ? f.solution.map((d) => dirMap[d] || d).join(' ') : '';
    return `重力星盤（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 層）｜最短解序：${seq}`;
  }
  if (st.type === 'portal-box') {
    const f = PORTAL_BOX_FLOORS[st.floorIdx || 0];
    return `雙向傳送箱庭（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 層）｜${f?.answerTip || ''}`;
  }
  if (st.type === 'phase-bridge') {
    const f = PHASE_BRIDGE_FLOORS[st.floorIdx || 0];
    return `相位神殿（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 層）｜${f?.answerTip || ''}`;
  }
  if (st.type === 'gear-vault') {
    const f = GEAR_VAULT_FLOORS[st.floorIdx || 0];
    return `齒輪密室（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 層）｜${f?.answerTip || ''}`;
  }
  if (st.type === 'prism-relay') {
    const f = PRISM_RELAY_FLOORS[st.floorIdx || 0];
    return `雙室光纖陣（${(st.floorIdx || 0) + 1}/${st.totalFloors || 3} 層）｜${f?.answerTip || ''}`;
  }
  return '';
}

const PHASE_BRIDGE_FLOORS = [
  {
    id: 'pb1',
    title: '1F 雙橋初試',
    grid: [
      '##....',
      '#.....',
      '##BR##',
      '.....#',
      '..#...',
      '......',
    ],
    startA: [0, 5],
    startB: [1, 5],
    goal: [5, 0],
    keyPos: null,
    maxDist: 3,
    initRed: false,
    initBlue: false,
    optimalSteps: 19,
    answerTip: '第 3 列由 C3 藍橋與 D3 紅橋完全隔斷！兩人無法繞路，須互開相位橋並肩跨越後共登 F1 樓梯（19 步）',
  },
  {
    id: 'pb2',
    title: '2F 聖火鑰匙',
    grid: [
      '..B...',
      '..R...',
      '..#..#',
      '###BR#',
      '..#...',
      '..#...',
    ],
    startA: [5, 0],
    startB: [4, 0],
    goal: [0, 0],
    keyPos: [5, 5],
    maxDist: 3,
    initRed: false,
    initBlue: false,
    optimalSteps: 29,
    answerTip: '雙重封鎖帶！兩人先互開 D4/E4 橋南下取 F6 鑰匙，再原路北返並穿越 C1/C2 橋共登 A1 樓梯（各踩橋 3 次，29 步）',
  },
  {
    id: 'pb3',
    title: '3F 雙相終局',
    grid: [
      '.....R',
      '.RR..R',
      '.#R.RR',
      '.BR.R#',
      '#..B..',
      '.RBR..',
    ],
    startA: [0, 0],
    startB: [1, 0],
    goal: [5, 5],
    keyPos: [1, 3],
    maxDist: 3,
    initRed: false,
    initBlue: false,
    optimalSteps: 35,
    answerTip: '從左上 A1 樓梯口出發，水箭龜取 B4 藍橋鑰匙後，兩人精算奇偶步數共抵 F6 終點旗幟',
  },
];

function buildPhaseBridgeFloorState(fIdx, prev) {
  const f = PHASE_BRIDGE_FLOORS[fIdx];
  return {
    type: 'phase-bridge',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: PHASE_BRIDGE_FLOORS.length,
    floorTitle: f.title,
    grid: f.grid.slice(),
    posA: [...f.startA],
    posB: [...f.startB],
    goal: [...f.goal],
    goalA: [...f.goal],
    goalB: [...f.goal],
    keyPos: f.keyPos ? [...f.keyPos] : null,
    hasKey: !f.keyPos,
    maxDist: f.maxDist || 3,
    redOn: !!f.initRed,
    blueOn: !!f.initBlue,
    steps: 0,
    lastFx: null,
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}

// A linked pair shares one control. The follower turns one position ahead.
const PRISM_RELAY_FLOORS = [
  {
    id: 'pr1',
    title: '1F 雙光初接',
    gridSize: 5,
    ports: [1, 3],
    emitters: [{ room: 'A', x: 0, y: 1, dir: 1, color: 'R' }, { room: 'B', x: 2, y: 4, dir: 0, color: 'B' }],
    mirrorsA: [{ x: 2, y: 1 }, { x: 2, y: 3 }],
    mirrorsB: [{ x: 2, y: 3 }, { x: 2, y: 1 }],
    gemsA: [{ x: 2, y: 2, color: 'R' }],
    gemsB: [{ x: 4, y: 3, color: 'R' }, { x: 4, y: 1, color: 'B' }],
    answerTip: '雷丘 C2(╲)、C4(╲)，紅光走②；電龍 C4(直通) 讓紅藍交錯，C2(╱) 把藍光折往 E2。',
  },
  {
    id: 'pr2',
    title: '2F 雙向換光',
    gridSize: 5,
    ports: [3, 4],
    emitters: [{ room: 'A', x: 0, y: 1, dir: 1, color: 'R' }, { room: 'B', x: 4, y: 4, dir: 3, color: 'B' }],
    mirrorsA: [{ x: 2, y: 1 }, { x: 2, y: 3 }, { x: 2, y: 4 }],
    mirrorsB: [{ x: 2, y: 4, init: 1 }, { x: 2, y: 1 }],
    linksB: [{ driver: 0, x: 2, y: 3, offset: 1 }],
    gemsA: [{ x: 0, y: 3, color: 'B' }],
    gemsB: [{ x: 2, y: 2, color: 'R' }, { x: 0, y: 1, color: 'R' }, { x: 3, y: 4, color: 'B' }],
    answerTip: '雷丘 C2、C4、C5 全用╲。電龍 C5 直通（帶動 C4 為╱）、C2 用╲。紅光走①，藍光走②，雷丘 C4 同時轉送兩色。',
  },
  {
    id: 'pr3',
    title: '3F 折返合光',
    gridSize: 6,
    ports: [1, 2, 3, 5],
    emitters: [{ room: 'A', x: 0, y: 1, dir: 1, color: 'R' }, { room: 'B', x: 5, y: 5, dir: 3, color: 'B' }],
    mirrorsA: [{ x: 2, y: 1 }, { x: 2, y: 3 }, { x: 2, y: 5 }, { x: 2, y: 2, init: 2 }],
    linksA: [{ driver: 0, x: 4, y: 3, offset: 1 }],
    mirrorsB: [{ x: 4, y: 5, init: 1 }, { x: 2, y: 2, init: 1 }, { x: 2, y: 1, init: 2 }],
    linksB: [{ driver: 0, x: 2, y: 3, offset: 1 }],
    splittersB: [{ x: 1, y: 3, kind: 2 }],
    gemsA: [{ x: 2, y: 0, color: 'R' }, { x: 0, y: 3, color: 'B' }],
    gemsB: [{ x: 1, y: 1, color: 'R' }, { x: 3, y: 5, color: 'B' }, { x: 1, y: 5, color: 'P' }],
    answerTip: '雷丘 C2(╲)、C4(╲)、C6(╲)、C3(直通)，連動 E4 直通。電龍 E6(直通)、C3(直通)、C2(╲)，連動 C4 為╱。紅光經③去、①回；藍光走④，電龍 B6 合紫光。',
  },
];

function prismLinkedMirrorState(link, mirrors) {
  return (mirrors[link.driver] + link.offset) % 3;
}

function tracePrismRelayBeams(floor, mirrorsA, mirrorsB) {
  const N = floor.gridSize;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const REFL_SLASH = [1, 0, 3, 2];
  const REFL_BACK = [3, 2, 1, 0];
  const ports = new Set(floor.ports || []);
  const splitA = new Map((floor.splittersA || []).map((s) => [`${s.x},${s.y}`, s.kind]));
  const splitB = new Map((floor.splittersB || []).map((s) => [`${s.x},${s.y}`, s.kind]));
  const makeMirrors = (positions, links, states) => new Map([
    ...positions.map((m, i) => [`${m.x},${m.y}`, states[i]]),
    ...(links || []).map((m) => [`${m.x},${m.y}`, prismLinkedMirrorState(m, states)]),
  ]);
  const mirA = makeMirrors(floor.mirrorsA, floor.linksA, mirrorsA);
  const mirB = makeMirrors(floor.mirrorsB, floor.linksB, mirrorsB);

  const segsA = [];
  const segsB = [];
  const portFlows = {};
  const hitsA = new Map();
  const hitsB = new Map();
  const visited = new Set();

  const addHit = (map, x, y, c) => {
    const k = `${x},${y}`;
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(c);
  };

  const addPortFlow = (row, direction, color) => {
    const flow = portFlows[row] ||= { outAB: [], outBA: [] };
    if (!flow[direction].includes(color)) flow[direction].push(color);
  };

  const q = floor.emitters.slice();
  for (let i = 0; i < q.length; i++) {
    const { room, x, y, dir, color } = q[i];
    const vKey = `${room}:${x},${y}:${dir}:${color}`;
    if (visited.has(vKey)) continue;
    visited.add(vKey);

    const split = room === 'A' ? splitA : splitB;
    const mir = room === 'A' ? mirA : mirB;
    const segs = room === 'A' ? segsA : segsB;
    const hits = room === 'A' ? hitsA : hitsB;
    const k = `${x},${y}`;
    addHit(hits, x, y, color);

    const outDirs = [];
    if (split.has(k)) {
      const sk = split.get(k);
      outDirs.push(dir);
      outDirs.push(sk === 1 ? REFL_SLASH[dir] : REFL_BACK[dir]);
    } else if (mir.has(k) && mir.get(k) > 0) {
      const mk = mir.get(k);
      outDirs.push(mk === 1 ? REFL_SLASH[dir] : REFL_BACK[dir]);
    } else {
      outDirs.push(dir);
    }

    for (const nd of outDirs) {
      const [dx, dy] = DIRS[nd];
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= N || ny < 0 || ny >= N) {
        if (room === 'A' && nd === 1 && nx === N && ports.has(y)) {
          segs.push({ x1: x, y1: y, x2: x + 0.5, y2: y, color });
          segsB.push({ x1: -0.5, y1: y, x2: 0, y2: y, color });
          addPortFlow(y, 'outAB', color);
          q.push({ room: 'B', x: 0, y, dir: 1, color });
        } else if (room === 'B' && nd === 3 && nx === -1 && ports.has(y)) {
          segs.push({ x1: x, y1: y, x2: x - 0.5, y2: y, color });
          segsA.push({ x1: N - 0.5, y1: y, x2: N - 1, y2: y, color });
          addPortFlow(y, 'outBA', color);
          q.push({ room: 'A', x: N - 1, y, dir: 3, color });
        } else {
          segs.push({ x1: x, y1: y, x2: x + dx * 0.45, y2: y + dy * 0.45, color });
        }
        continue;
      }
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, color });
      q.push({ room, x: nx, y: ny, dir: nd, color });
    }
  }

  const evalGems = (gems, hits) =>
    (gems || []).map((g) => {
      const set = hits.get(`${g.x},${g.y}`) || new Set();
      const lit = g.color === 'P' ? set.has('R') && set.has('B') : set.has(g.color) && set.size === 1;
      return { x: g.x, y: g.y, color: g.color, lit, colors: [...set] };
    });

  const gemsA = evalGems(floor.gemsA, hitsA);
  const gemsB = evalGems(floor.gemsB, hitsB);
  const allLit = [...gemsA, ...gemsB].every((g) => g.lit);
  return { segsA, segsB, portFlows, gemsA, gemsB, allLit };
}

function buildPrismRelayFloorState(fIdx, prev) {
  const f = PRISM_RELAY_FLOORS[fIdx];
  const mirrorsA = f.mirrorsA.map((m) => m.init || 0);
  const mirrorsB = f.mirrorsB.map((m) => m.init || 0);
  const trace = tracePrismRelayBeams(f, mirrorsA, mirrorsB);
  return {
    type: 'prism-relay',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: PRISM_RELAY_FLOORS.length,
    floorTitle: f.title,
    gridSize: f.gridSize,
    ports: f.ports.slice(),
    emitters: f.emitters.map((e) => ({ ...e })),
    mirrorCoordsA: f.mirrorsA.map((m) => [m.x, m.y]),
    mirrorCoordsB: f.mirrorsB.map((m) => [m.x, m.y]),
    mirrorsA,
    mirrorsB,
    linksA: f.linksA || [],
    linksB: f.linksB || [],
    splittersA: f.splittersA || [],
    splittersB: f.splittersB || [],
    segsA: trace.segsA,
    segsB: trace.segsB,
    portFlows: trace.portFlows,
    gemsA: trace.gemsA,
    gemsB: trace.gemsB,
    steps: 0,
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}

const GEAR_VAULT_FLOORS = [
  {
    id: 'gv1',
    title: '1F 旋轉電梯',
    gridSize: 5,
    grid: [
      '..#~.',
      '~#.~.',
      '~~.~.',
      '~.#..',
      '..##~',
    ],
    gears: [
      { id: 'A', label: '金齒輪', color: 'gold', x: 1, y: 0 },
      { id: 'B', label: '藍齒輪', color: 'blue', x: 2, y: 3 },
    ],
    meshes: [],
    clutchPos: null,
    start: [0, 0],
    keyPos: [4, 0],
    corePos: null,
    socketPos: null,
    goal: [0, 4],
    optimalSteps: 19,
    answerTip: '先乘金齒輪順轉 2 次到 C2 下樓，藍齒輪逆轉接耿鬼上車再順轉至右方取鑰匙，最後回藍齒輪轉 180° 抵達終點（19 步）',
  },
  {
    id: 'gv2',
    title: '2F 咬合脫鉤',
    gridSize: 5,
    grid: [
      '.~~~.',
      '.#.#.',
      '####~',
      '.~.~.',
      '~~.~~',
    ],
    gears: [
      { id: 'A', label: '金齒輪', color: 'gold', x: 0, y: 1 },
      { id: 'B', label: '藍齒輪', color: 'blue', x: 2, y: 1 },
    ],
    meshes: [[0, 1]],
    clutchPos: [0, 3],
    start: [0, 0],
    keyPos: [4, 0],
    corePos: null,
    socketPos: null,
    goal: [2, 4],
    optimalSteps: 17,
    answerTip: '金藍齒輪咬合連動！先乘金輪逆轉下到 A4 踩離合器，脫鉤單獨順轉藍輪一次，再回金輪乘車跨過藍輪取鑰匙並轉向終點（17 步）',
  },
  {
    id: 'gv3',
    title: '3F 三輪鐘錶中樞',
    gridSize: 6,
    grid: [
      '######',
      '#..##.',
      '###..#',
      '..~##~',
      '..~...',
      '######',
    ],
    gears: [
      { id: 'A', label: '金齒輪', color: 'gold', x: 1, y: 1 },
      { id: 'B', label: '藍齒輪', color: 'blue', x: 3, y: 1 },
      { id: 'C', label: '翡翠輪', color: 'emerald', x: 3, y: 3 },
    ],
    meshes: [[0, 1], [1, 2]],
    clutchPos: [1, 4],
    start: [0, 3],
    keyPos: null,
    corePos: [1, 3],
    socketPos: [5, 4],
    goal: [5, 1],
    optimalSteps: 19,
    answerTip: '先踩 B5 離合器將三輪各逆轉 1 次解除相位鎖，再把能量核推上金輪，靠三輪連鎖傳動依序送往藍輪、翡翠輪入槽，最後轉開通道直達終點（19 步）',
  },
];

function rotateCoordInGear(x, y, g, dir) {
  if (x < g.x || x > g.x + 1 || y < g.y || y > g.y + 1) return [x, y];
  const lx = x - g.x;
  const ly = y - g.y;
  if (dir === 1) return [g.x + (1 - ly), g.y + lx];
  return [g.x + ly, g.y + (1 - lx)];
}

function computeGearVaultLiveGrid(baseGrid, gears, gearAngles) {
  const H = baseGrid.length;
  const W = baseGrid[0]?.length || H;
  const out = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      let ch = baseGrid[y][x];
      for (let i = 0; i < gears.length; i++) {
        const g = gears[i];
        if (x >= g.x && x <= g.x + 1 && y >= g.y && y <= g.y + 1) {
          let rx = x;
          let ry = y;
          const norm = (((gearAngles[i] || 0) % 4) + 4) % 4;
          const inv = (4 - norm) % 4;
          for (let k = 0; k < inv; k++) {
            [rx, ry] = rotateCoordInGear(rx, ry, g, 1);
          }
          ch = baseGrid[ry][rx];
          break;
        }
      }
      row += ch;
    }
    out.push(row);
  }
  return out;
}

function buildGearVaultFloorState(fIdx, prev) {
  const f = GEAR_VAULT_FLOORS[fIdx];
  const gearAngles = f.gears.map(() => 0);
  const samePos = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const clutchActive = !!(f.clutchPos && (samePos(f.start, f.clutchPos) || samePos(f.corePos, f.clutchPos)));
  return {
    type: 'gear-vault',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: GEAR_VAULT_FLOORS.length,
    floorTitle: f.title,
    gridSize: f.gridSize || f.grid.length,
    baseGrid: f.grid.slice(),
    grid: computeGearVaultLiveGrid(f.grid, f.gears, gearAngles),
    gears: f.gears.map((g) => ({ ...g })),
    meshes: (f.meshes || []).map((m) => [...m]),
    gearAngles,
    clutchPos: f.clutchPos ? [...f.clutchPos] : null,
    clutchActive,
    pos: [...f.start],
    keyPos: f.keyPos ? [...f.keyPos] : null,
    hasKey: !f.keyPos,
    corePos: f.corePos ? [...f.corePos] : null,
    socketPos: f.socketPos ? [...f.socketPos] : null,
    goal: [...f.goal],
    steps: 0,
    rotations: 0,
    lastRotated: [],
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}


const ASTROLABE_FLOORS = [
  {
    id: 'ga1',
    title: '1F 初試引力',
    startA: [2, 3],
    startB: [3, 2],
    goalA: [3, 1],
    goalB: [0, 4],
    rocks: [[0, 3], [4, 2], [2, 1]],
    solution: ['left', 'up', 'right', 'down', 'left'],
  },
  {
    id: 'ga2',
    title: '2F 互借星軌',
    startA: [1, 4],
    startB: [4, 3],
    goalA: [1, 0],
    goalB: [0, 1],
    rocks: [[3, 2], [0, 2], [0, 0], [2, 2]],
    solution: ['up', 'right', 'down', 'right', 'up', 'left'],
  },
  {
    id: 'ga3',
    title: '3F 無垠天秤',
    startA: [4, 1],
    startB: [1, 0],
    goalA: [1, 4],
    goalB: [4, 2],
    rocks: [[4, 3], [1, 1], [2, 4], [2, 2], [1, 3]],
    solution: ['up', 'right', 'down', 'left', 'up', 'left', 'down', 'right', 'down'],
  },
];

function buildAstrolabeFloorState(fIdx, prev) {
  const f = ASTROLABE_FLOORS[fIdx];
  return {
    type: 'gravity-astrolabe',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: ASTROLABE_FLOORS.length,
    floorTitle: f.title,
    posA: [...f.startA],
    posB: [...f.startB],
    startA: [...f.startA],
    startB: [...f.startB],
    goalA: [...f.goalA],
    goalB: [...f.goalB],
    rocks: f.rocks.map((p) => [...p]),
    steps: 0,
    lastDir: '',
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}


const PORTAL_BOX_DIRS = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
const PORTAL_BOX_DIR_LIST = ['up', 'right', 'down', 'left'];
const PORTAL_BOX_FLOORS = [
  {
    id: 'pb1',
    title: '1F 初試傳送',
    startA: [1, 0], portalA: [4, 2], initDirA: 'left',
    wallsA: [[2, 0], [2, 1], [0, 3], [1, 3], [3, 3]],
    gatesA: [], switchesA: [], chargersA: [], goalsA: [],
    startB: [4, 4], portalB: [1, 2], initDirB: 'left',
    wallsB: [[0, 2], [1, 1], [3, 0], [3, 1], [3, 3]],
    gatesB: [], switchesB: [], chargersB: [], goalsB: [[4, 1]],
    boxes: [{ id: 1, room: 'A', x: 1, y: 1, charged: false }],
    needCharge: false,
    answerTip: '超夢將橘門轉向右 → 凱西把方塊往下推一格再繞左側推進藍門 → 超夢接住推到 E3 後繞下方推入 E2 核心槽！',
  },
  {
    id: 'pb2',
    title: '2F 雙閘互鎖陣',
    startA: [0, 3], portalA: [0, 1], initDirA: 'down',
    wallsA: [[2, 0], [2, 1], [2, 3], [2, 4]],
    gatesA: [[2, 2]], switchesA: [[3, 2]], chargersA: [], goalsA: [[4, 2]],
    startB: [2, 4], portalB: [1, 2], initDirB: 'left',
    wallsB: [[0, 0], [3, 0], [3, 1], [3, 3], [3, 4]],
    gatesB: [[3, 2]], switchesB: [[2, 1]], chargersB: [], goalsB: [[4, 2]],
    boxes: [
      { id: 1, room: 'A', x: 0, y: 2, charged: false },
      { id: 2, room: 'B', x: 1, y: 3, charged: false },
    ],
    needCharge: false,
    answerTip: '雙重互鎖！① 凱西藍門朝右、超夢橘門朝上 ② 凱西寄 1 號讓超夢壓住 C2 開凱西 C3 門 ③ 超夢寄 2 號給凱西，凱西先停在 D3 藍壓板開超夢 D3 門（別急著推進 E3！）④ 超夢把 1 號推進 E3 後，凱西再推進 E3！',
  },
  {
    id: 'pb3',
    title: '3F 雙域對等迴圈',
    gridSize: 6,
    startA: [0, 2], portalA: [3, 2], initDirA: 'left',
    wallsA: [[3, 0], [3, 1], [3, 3], [3, 4], [3, 5], [5, 3], [1, 0]],
    gatesA: [[4, 3]], switchesA: [[4, 4]], chargersA: [[4, 2]], goalsA: [[4, 5]],
    startB: [0, 2], portalB: [2, 3], initDirB: 'up',
    wallsB: [[3, 0], [3, 1], [3, 3], [3, 4], [3, 5], [0, 4]],
    gatesB: [[3, 2]], switchesB: [[1, 1]], chargersB: [], goalsB: [[5, 4]],
    boxes: [
      { id: 1, room: 'A', x: 2, y: 2, charged: false },
      { id: 2, room: 'B', x: 1, y: 2, charged: false },
    ],
    needCharge: true,
    answerTip: '50/50 雙邊互鎖！① 超夢轉橘門朝左、凱西寄 1 號給超夢，凱西轉藍門朝右並站到 F3 ② 超夢先把 2 號推開到 C3 騰位，再把 1 號寄去凱西 E3 ⚡充能並接回壓住 B2 橘壓板開凱西 E4 門 ③ 超夢再把 2 號繞道寄去凱西 E3 充能，凱西推過 E4 門壓 E5 藍壓板開超夢 D3 藍門 ④ 超夢把已充能的 1 號推離 B2 進 F5，凱西再把 2 號推下 E6！',
  },
];

function buildPortalBoxFloorState(fIdx, prev) {
  const f = PORTAL_BOX_FLOORS[fIdx];
  return {
    type: 'portal-box',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: PORTAL_BOX_FLOORS.length,
    floorTitle: f.title,
    gridSize: f.gridSize || 5,
    posA: [...f.startA],
    posB: [...f.startB],
    portalA: [...f.portalA],
    portalB: [...f.portalB],
    dirA: f.initDirA,
    dirB: f.initDirB,
    wallsA: f.wallsA.map((p) => [...p]),
    wallsB: f.wallsB.map((p) => [...p]),
    gatesA: f.gatesA.map((p) => [...p]),
    gatesB: f.gatesB.map((p) => [...p]),
    switchesA: f.switchesA.map((p) => [...p]),
    switchesB: f.switchesB.map((p) => [...p]),
    chargersA: f.chargersA.map((p) => [...p]),
    chargersB: f.chargersB.map((p) => [...p]),
    goalsA: f.goalsA.map((p) => [...p]),
    goalsB: f.goalsB.map((p) => [...p]),
    boxes: f.boxes.map((b) => ({ ...b })),
    needCharge: !!f.needCharge,
    steps: 0,
    lastTeleport: null,
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}


function isPortalBoxGateOpen(st, room) {
  const swList = room === 'A' ? (st.switchesB || []) : (st.switchesA || []);
  if (!swList.length) return true;
  const swRoom = room === 'A' ? 'B' : 'A';
  return swList.every(([sx, sy]) => (st.boxes || []).some((b) => b.room === swRoom && b.x === sx && b.y === sy));
}

const SHADOW_MAZE_FLOORS = [
  {
    id: 'sm1',
    title: '1F 晨昏初遇',
    startA: [0, 5], startB: [0, 0],
    goalA: [5, 5], goalB: [5, 0],
    walls: [[1, 5], [1, 4], [3, 5]],
    abyss: [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [1, 0], [3, 0]],
    bridges: [[2, 1], [4, 2], [2, 3], [4, 4]],
    ghosts: [[0, 2], [1, 2], [5, 3]],
    sunPlates: [], moonPlates: [], sunGates: [], ghostGates: [], eclipsePlates: [],
  },
  {
    id: 'sm2',
    title: '2F 光影交錯門',
    startA: [5, 5], startB: [5, 0],
    goalA: [0, 5], goalB: [0, 0],
    walls: [[4, 5], [4, 4], [2, 5], [2, 3], [0, 2]],
    abyss: [[3, 0], [3, 4], [3, 5], [1, 0], [1, 1], [1, 2], [1, 4], [1, 5], [0, 1], [2, 1]],
    bridges: [[3, 0], [1, 0], [3, 4], [1, 4]],
    ghosts: [[4, 2], [1, 3], [3, 2], [2, 2]],
    sunPlates: [[0, 4]], ghostGates: [[2, 0]],
    moonPlates: [[4, 1]], sunGates: [[2, 4]],
    eclipsePlates: [],
  },
  {
    id: 'sm3',
    title: '3F 極晝與永夜',
    startA: [0, 5], startB: [0, 0],
    goalA: [5, 5], goalB: [5, 0],
    walls: [[1, 5], [2, 4], [3, 5], [4, 4], [5, 4]],
    wallsAlt: [[1, 4], [2, 5], [3, 2], [4, 3]],
    abyss: [[2, 0], [2, 3], [4, 0], [4, 1], [4, 2], [4, 5], [1, 0], [3, 0], [1, 4]],
    bridges: [[2, 0], [2, 3], [4, 1]],
    ghosts: [[1, 2], [3, 2], [4, 3], [0, 2], [5, 3]],
    ghostsAlt: [[1, 1], [5, 2], [0, 1], [4, 3], [1, 3]],
    sunPlates: [[5, 4]], ghostGates: [[5, 1]],
    moonPlates: [[3, 1]], sunGates: [[3, 4]],
    eclipsePlates: [[2, 2]],
  },
];

function buildShadowFloorState(fIdx, prev) {
  const f = SHADOW_MAZE_FLOORS[fIdx];
  return {
    type: 'shadow-maze',
    variantId: f.id,
    floorIdx: fIdx,
    totalFloors: SHADOW_MAZE_FLOORS.length,
    floorTitle: f.title,
    posA: [...f.startA],
    posB: [...f.startB],
    prevA: [...f.startA],
    prevB: [...f.startB],
    startA: [...f.startA],
    startB: [...f.startB],
    goalA: [...f.goalA],
    goalB: [...f.goalB],
    walls: f.walls.map((p) => [...p]),
    wallsAlt: f.wallsAlt ? f.wallsAlt.map((p) => [...p]) : null,
    abyss: f.abyss.map((p) => [...p]),
    bridges: f.bridges.map((p) => [...p]),
    ghosts: f.ghosts.map((p) => [...p]),
    ghostsAlt: f.ghostsAlt ? f.ghostsAlt.map((p) => [...p]) : null,
    sunPlates: f.sunPlates.map((p) => [...p]),
    moonPlates: f.moonPlates.map((p) => [...p]),
    sunGates: f.sunGates.map((p) => [...p]),
    ghostGates: f.ghostGates.map((p) => [...p]),
    eclipsePlates: f.eclipsePlates.map((p) => [...p]),
    eclipseFlipped: false,
    eclipseAt: 0,
    lastHazard: null,
    safetyLeft: 3,
    maxSafety: 3,
    stageClear: null,
    clues: [],
    wrongPolicy: 'reset-position',
    maxRetries: 0,
    retriesUsed: 0,
    attempts: (prev?.attempts || 0) + (prev ? 1 : 0),
  };
}


function createMinigameState(type, prevState = null, options = {}) {
  const game = floorGames.get(type);
  if (game) {
    const index = Number.isInteger(options.variantIndex) ? options.variantIndex : 0;
    const count = game.FLOORS.length;
    return game.createState((index % count + count) % count, (prevState?.revision ?? -1) + 1);
  }
  const defaults = getDefaultWrongConfig(type);
  const wrongPolicy = options.wrongPolicy || prevState?.wrongPolicy || defaults.wrongPolicy;
  const maxRetries =
    typeof options.maxRetries === 'number'
      ? options.maxRetries
      : typeof prevState?.maxRetries === 'number'
        ? prevState.maxRetries
        : defaults.maxRetries;

  if (type === 'potion-bench') {
    const v = pickVariant(POTION_VARIANTS, prevState?.variantId, options.variantIndex);
    // 固定顯示順序或隨機打亂瓶子擺放順序
    const bottleIds = Object.keys(POTION_COLORS);
    for (let i = bottleIds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bottleIds[i], bottleIds[j]] = [bottleIds[j], bottleIds[i]];
    }
    return {
      type,
      variantId: v.id,
      bottles: bottleIds.map((color) => ({
        color,
        label: POTION_COLORS[color].label,
        hex: POTION_COLORS[color].hex,
        shape: v.shapes[color],
        shapeLabel: POTION_SHAPES[v.shapes[color]],
      })),
      answer: v.answer,
      clues: v.clues,
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'balance-scale') {
    const round = createCoinRound(prevState?.fakeCoin || null);
    return {
      type,
      ...round,
      roundId: randomUUID(),
      answerAvailableAt: prevState ? Date.now() + BALANCE_ANSWER_DELAY_MS : null,
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'blind-maze') {
    const v = pickVariant(MAZE_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      start: [...v.start],
      exit: [...v.exit],
      pos: [...v.start],
      keyPos: [...v.keyPos],
      traps: v.traps.map((t) => [...t]),
      forbiddenDir: v.forbiddenDir || 'up',
      maxConsecutiveDir: v.maxConsecutiveDir || 1,
      consecutiveDir: 0,
      hasKey: false,
      visited: [`${v.start[0]},${v.start[1]}`],
      clues: v.clues,
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'monster-diner') {
    const v = pickVariant(MONSTER_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      monsters: v.monsters.map((m) => ({ ...m })),
      answer: [...v.answer],
      clues: v.clues,
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'hanoi-tower') {
    const pegNames = ['左柱', '中柱', '右柱'];
    const startChoices = [0, 1, 2].filter((i) => i !== prevState?.startIdx);
    const startIdx = startChoices[Math.floor(Math.random() * startChoices.length)];
    const targetChoices = [0, 1, 2].filter((i) => i !== startIdx);
    const targetIdx = targetChoices[Math.floor(Math.random() * targetChoices.length)];
    const pegs = [[], [], []];
    pegs[startIdx] = [5, 4, 3, 2, 1];
    return {
      type,
      startIdx,
      targetIdx,
      pegs,
      moves: 0,
      minMoves: 31,
      clues: [
        `必須將全部 5 個圓環完整移動到「${pegNames[targetIdx]}」！`,
        '最少 31 步！大環不可壓小環，最小環先指目標柱。',
      ],
      wrongPolicy: 'reset-position',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'symbol-lock') {
    const v = pickVariant(LOCK_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      equation: v.equation,
      answer: v.answer,
      clues: v.clues,
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'laser-array') {
    const v = pickVariant(OPTICAL_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      maxRef: v.maxRef,
      emitters: v.emitters.map((e) => ({ ...e })),
      mirrors: v.mirrors.map((m) => ({ r: m.r, c: m.c, state: 0 })),
      gems: v.gems.map((g) => ({ ...g })),
      walls: v.walls.map((w) => ({ ...w })),
      filters: (v.filters || []).map((f) => ({ ...f })),
      splitters: (v.splitters || []).map((s) => ({ ...s })),
      energyLeft: 3,
      maxEnergy: 3,
      lastTrace: null,
      traceStale: false,
      clues: v.clues,
      wrongPolicy: 'immediate-reroll',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'curtain-call') {
    const v = pickVariant(curtainCall.cases, prevState?.variantId, options.variantIndex);
    return { type, variantId: v.id, scenes: v.scenes, clues: v.clues, answer: v.answer };
  }
  if (type === 'backpack-pack') {
    const variant = pickVariant(BACKPACK_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: variant.id,
      placements: {},
      clues: variant.clues,
      wrongPolicy: 'retry-then-reroll',
      maxRetries: 2,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'dorm-assign') {
    const v = pickVariant(DORM_ASSIGN_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      rooms: [null, null, null, null, null, null, null, null],
      clues: v.clues,
      wrongPolicy: 'retry-then-reroll',
      maxRetries: 2,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'chemistry-lab') {
    const v = pickVariant(CHEMISTRY_VARIANTS, prevState?.variantId, options.variantIndex);
    const shuffledReagents = v.reagents.map((r) => ({ ...r }));
    for (let i = shuffledReagents.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledReagents[i], shuffledReagents[j]] = [shuffledReagents[j], shuffledReagents[i]];
    }
    const posLabels = ['甲', '乙', '丙', '丁', '戊'];
    shuffledReagents.forEach((r, idx) => {
      r.label = posLabels[idx] || r.label;
    });
    return {
      type,
      variantId: v.id,
      targetStyle: v.targetStyle,
      targetName: v.targetName,
      targetReqDesc: v.targetReqDesc,
      reagents: shuffledReagents,
      vessels: {
        beakerA: { items: [], state: 'EMPTY', label: '空燒杯', ph: null },
        beakerB: { items: [], state: 'EMPTY', label: '空燒杯', ph: null },
        finalFlask: { items: [], state: 'EMPTY', label: '待合成', ph: null },
      },
      lastPhTest: null,
      safetyLeft: 3,
      maxSafety: 3,
      clues: v.clues,
      wrongPolicy: 'immediate-reroll',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'dial-lock') {
    const digits = Math.max(2, Math.min(8, Number(options.digits) || 4));
    const answers = Array.isArray(options.answers) && options.answers.length
      ? options.answers.map((a) => String(a).trim())
      : ['3625'];
    return {
      type,
      digits,
      answers,
      wrongPolicy: 'fixed-retry',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: 0,
    };
  }

  if (type === 'bridge-path') {
    const v = pickVariant(BRIDGE_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      start: [...v.start],
      end: [...v.end],
      obs: v.obs.map((o) => [...o]),
      b1Pos: [...v.b1.pos],
      b2Pos: [...v.b2.pos],
      clues: v.clues,
      wrongPolicy: options.wrongPolicy || 'retry-then-reroll',
      maxRetries: typeof options.maxRetries === 'number' ? options.maxRetries : 1,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'river-crossing') {
    const v = pickVariant(RIVER_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      left: ['E', 'F', 'W', 'G'],
      right: [],
      boat: [],
      boatSide: 'L',
      tripsLeft: 7,
      maxTrips: 7,
      safetyLeft: 2,
      maxSafety: 2,
      clues: v.clues,
      wrongPolicy: 'immediate-reroll',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'water-jugs') {
    const v = pickVariant(WATER_JUG_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      caps: [...v.caps],
      amounts: [v.caps[0], 0, 0],
      poursUsed: 0,
      maxPours: v.maxPours,
      lastPour: null,
      clues: v.clues,
      wrongPolicy: 'immediate-reroll',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'rune-fifteen') {
    const v = pickVariant(RUNE_FIFTEEN_VARIANTS, prevState?.variantId, options.variantIndex);
    const board = scrambleRuneBoard(v);
    const missingTile = `${v.rowColors[v.missingCorner[0]]}_${v.colSymbols[v.missingCorner[1]]}`;
    return {
      type,
      variantId: v.id,
      board,
      initialBoard: board.map((row) => [...row]),
      missingTile,
      inserted: false,
      moves: 0,
      clues: v.clues,
      wrongPolicy: 'immediate-reroll',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'seismic-locator') {
    const v = pickVariant(SEISMIC_VARIANTS, prevState?.variantId, options.variantIndex);
    return {
      type,
      variantId: v.id,
      depth: v.depth,
      stations: v.stations.map((s) => ({ ...s })),
      epicenter: v.epicenter,
      magnitude: v.magnitude,
      clues: SEISMIC_CLUES.map((c) => ({ ...c })),
      wrongPolicy,
      maxRetries,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'magnet-twins') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % MAGNET_FLOORS.length : 0;
    const f = MAGNET_FLOORS[fIdx];
    return {
      type,
      variantId: f.id,
      floorIdx: fIdx,
      totalFloors: MAGNET_FLOORS.length,
      floorTitle: f.title,
      posA: [...f.startA],
      posB: [...f.startB],
      startA: [...f.startA],
      startB: [...f.startB],
      goalA: [...f.goalA],
      goalB: [...f.goalB],
      chasms: f.chasms.map((p) => [...p]),
      walls: f.walls.map((p) => [...p]),
      redPlate: [...f.redPlate],
      redGate: [...f.redGate],
      bluePlate: [...f.bluePlate],
      blueGate: [...f.blueGate],
      polarityB: 'S',
      pulsesLeft: f.maxPulses,
      maxPulses: f.maxPulses,
      clues: [],
      wrongPolicy: 'reset-position',
      maxRetries: 0,
      retriesUsed: 0,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'shadow-maze') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % SHADOW_MAZE_FLOORS.length : 0;
    return buildShadowFloorState(fIdx, prevState);
  }

  if (type === 'gravity-astrolabe') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % ASTROLABE_FLOORS.length : 0;
    return buildAstrolabeFloorState(fIdx, prevState);
  }

  if (type === 'portal-box') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % PORTAL_BOX_FLOORS.length : 0;
    return buildPortalBoxFloorState(fIdx, prevState);
  }

  if (type === 'phase-bridge') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % PHASE_BRIDGE_FLOORS.length : 0;
    return buildPhaseBridgeFloorState(fIdx, prevState);
  }

  if (type === 'gear-vault') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % GEAR_VAULT_FLOORS.length : 0;
    return buildGearVaultFloorState(fIdx, prevState);
  }

  if (type === 'prism-relay') {
    const fIdx = typeof options.variantIndex === 'number' ? options.variantIndex % PRISM_RELAY_FLOORS.length : 0;
    return buildPrismRelayFloorState(fIdx, prevState);
  }

  return null;
}

// 只回傳給前端的安全狀態（絕不洩漏答案、陷阱或假幣編號）
function getClientMinigameState(st,viewer) {
  const game = floorGames.get(st?.type);
  if (game) return game.clientState ? game.clientState(st,viewer) : structuredClone(st);
  if (!st) return null;
  if (st.type === 'curtain-call') {
    return { type: st.type, variantId: st.variantId, scenes: st.scenes, cast: curtainCall.cast, verifiedRoute: st.verifiedRoute };
  }
  const common = {
    wrongPolicy: st.wrongPolicy || 'immediate-reroll',
    maxRetries: st.maxRetries || 0,
    retriesUsed: st.retriesUsed || 0,
    attempts: st.attempts || 0,
  };
  if (st.type === 'potion-bench') {
    return {
      type: st.type,
      variantId: st.variantId,
      bottles: st.bottles,
      ...common,
    };
  }
  if (st.type === 'balance-scale') {
    return {
      type: st.type,
      weighsUsed: st.weighsUsed,
      maxWeighs: st.maxWeighs,
      history: st.history,
      roundId: st.roundId,
      answerAvailableAt: st.answerAvailableAt ?? null,
      answerWaitMs: st.answerAvailableAt == null ? null : Math.max(0, st.answerAvailableAt - Date.now()),
      ...common,
    };
  }
  if (st.type === 'blind-maze') {
    return {
      type: st.type,
      variantId: st.variantId,
      start: st.start,
      exit: st.exit,
      pos: st.pos,
      hasKey: st.hasKey,
      consecutiveUp: st.consecutiveUp,
      maxConsecutiveUp: st.maxConsecutiveUp,
      visited: st.visited,
      lastTrapEvent: st.lastTrapEvent || null,
      lastKeyAt: st.lastKeyAt || 0,
      ...common,
    };
  }
  if (st.type === 'monster-diner') {
    return {
      type: st.type,
      variantId: st.variantId,
      monsters: st.monsters,
      ...common,
    };
  }
  if (st.type === 'hanoi-tower') {
    return {
      type: st.type,
      startIdx: st.startIdx,
      pegs: st.pegs.map((p) => [...p]),
      moves: st.moves || 0,
      minMoves: st.minMoves || 31,
      ...common,
    };
  }
  if (st.type === 'symbol-lock') {
    return {
      type: st.type,
      variantId: st.variantId,
      equation: st.equation,
      ...common,
    };
  }
  if (st.type === 'laser-array') {
    return {
      type: st.type,
      variantId: st.variantId,
      emitters: st.emitters,
      mirrors: st.mirrors,
      gems: st.gems.map((g) => ({ r: g.r, c: g.c })),
      energyLeft: st.energyLeft,
      maxEnergy: st.maxEnergy,
      lastTrace: st.lastTrace,
      traceStale: !!st.traceStale,
      ...common,
    };
  }
  if (st.type === 'chemistry-lab') {
    return {
      type: st.type,
      variantId: st.variantId,
      targetStyle: st.targetStyle,
      targetName: st.targetName,
      targetReqDesc: st.targetReqDesc,
      reagents: st.reagents,
      vessels: st.vessels,
      lastPhTest: st.lastPhTest,
      safetyLeft: st.safetyLeft,
      maxSafety: st.maxSafety,
      ...common,
    };
  }
  if (st.type === 'dial-lock') {
    return {
      type: st.type,
      digits: st.digits || 4,
      ...common,
    };
  }
  if (st.type === 'bridge-path') {
    return {
      type: st.type,
      variantId: st.variantId,
      start: st.start,
      end: st.end,
      obs: st.obs,
      b1Pos: st.b1Pos,
      b2Pos: st.b2Pos,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'river-crossing') {
    return {
      type: st.type,
      variantId: st.variantId,
      left: st.left,
      right: st.right,
      boat: st.boat,
      boatSide: st.boatSide,
      tripsLeft: st.tripsLeft,
      maxTrips: st.maxTrips,
      safetyLeft: st.safetyLeft,
      maxSafety: st.maxSafety,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'water-jugs') {
    return {
      type: st.type,
      variantId: st.variantId,
      caps: st.caps,
      amounts: st.amounts,
      poursUsed: st.poursUsed || 0,
      lastPour: st.lastPour || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'rune-fifteen') {
    return {
      type: st.type,
      variantId: st.variantId,
      board: st.board,
      missingTile: st.missingTile,
      inserted: !!st.inserted,
      moves: st.moves || 0,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'backpack-pack') {
    return {
      type: st.type,
      variantId: st.variantId,
      items: BACKPACK_ITEMS,
      placements: st.placements,
      attempts: st.attempts,
      ...common,
    };
  }
  if (st.type === 'dorm-assign') {
    return {
      type: st.type,
      variantId: st.variantId,
      rooms: Array.isArray(st.rooms) && st.rooms.length === 8 ? st.rooms : [null, null, null, null, null, null, null, null],
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'seismic-locator') {
    return {
      type: st.type,
      variantId: st.variantId,
      depth: st.depth,
      stations: st.stations,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'magnet-twins') {
    return {
      revision: st.revision || 0,
      completed: !!st.completed,
      resetBy: st.resetBy || null,
      lastEvent: st.lastEvent || null,
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || MAGNET_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      posA: st.posA,
      posB: st.posB,
      goalA: st.goalA,
      goalB: st.goalB,
      chasms: st.chasms,
      walls: st.walls,
      redPlate: st.redPlate,
      redGate: st.redGate,
      bluePlate: st.bluePlate,
      blueGate: st.blueGate,
      polarityB: st.polarityB,
      pulsesLeft: st.pulsesLeft,
      maxPulses: st.maxPulses,
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'shadow-maze') {
    const activeWalls = st.eclipseFlipped && st.wallsAlt ? st.wallsAlt : st.walls;
    const activeGhosts = st.eclipseFlipped && st.ghostsAlt ? st.ghostsAlt : st.ghosts;
    return {
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || SHADOW_MAZE_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      posA: st.posA,
      posB: st.posB,
      goalA: st.goalA,
      goalB: st.goalB,
      walls: activeWalls,
      abyss: st.abyss,
      bridges: st.bridges,
      ghosts: activeGhosts,
      sunPlates: st.sunPlates,
      moonPlates: st.moonPlates,
      sunGates: st.sunGates,
      ghostGates: st.ghostGates,
      eclipsePlates: st.eclipsePlates,
      eclipseFlipped: !!st.eclipseFlipped,
      eclipseAt: st.eclipseAt || 0,
      lastHazard: st.lastHazard || null,
      safetyLeft: st.safetyLeft ?? 3,
      maxSafety: st.maxSafety || 3,
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'gravity-astrolabe') {
    return {
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || ASTROLABE_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      posA: st.posA,
      posB: st.posB,
      goalA: st.goalA,
      goalB: st.goalB,
      rocks: st.rocks,
      steps: st.steps || 0,
      lastDir: st.lastDir || '',
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'portal-box') {
    return {
      revision: st.revision || 0,
      completed: !!st.completed,
      resetBy: st.resetBy || null,
      lastEvent: st.lastEvent || null,
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || PORTAL_BOX_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      gridSize: st.gridSize || 5,
      posA: st.posA,
      posB: st.posB,
      portalA: st.portalA,
      portalB: st.portalB,
      dirA: st.dirA,
      dirB: st.dirB,
      wallsA: st.wallsA || [],
      wallsB: st.wallsB || [],
      gatesA: st.gatesA || [],
      gatesB: st.gatesB || [],
      switchesA: st.switchesA || [],
      switchesB: st.switchesB || [],
      chargersA: st.chargersA || [],
      chargersB: st.chargersB || [],
      goalsA: st.goalsA || [],
      goalsB: st.goalsB || [],
      boxes: st.boxes || [],
      needCharge: !!st.needCharge,
      gateAOpen: isPortalBoxGateOpen(st, 'A'),
      gateBOpen: isPortalBoxGateOpen(st, 'B'),
      steps: st.steps || 0,
      lastTeleport: st.lastTeleport || null,
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'phase-bridge') {
    return {
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || PHASE_BRIDGE_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      grid: st.grid || [],
      posA: st.posA,
      posB: st.posB,
      goal: st.goal || st.goalA,
      goalA: st.goalA,
      goalB: st.goalB,
      keyPos: st.keyPos || null,
      hasKey: !!st.hasKey,
      maxDist: st.maxDist || 3,
      redOn: !!st.redOn,
      blueOn: !!st.blueOn,
      steps: st.steps || 0,
      lastFx: st.lastFx || null,
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'gear-vault') {
    return {
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || GEAR_VAULT_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      gridSize: st.gridSize || (st.grid ? st.grid.length : 5),
      grid: st.grid || [],
      gears: st.gears || [],
      meshes: st.meshes || [],
      gearAngles: st.gearAngles || [],
      clutchPos: st.clutchPos || null,
      clutchActive: !!st.clutchActive,
      pos: st.pos,
      keyPos: st.keyPos || null,
      hasKey: !!st.hasKey,
      corePos: st.corePos || null,
      socketPos: st.socketPos || null,
      goal: st.goal,
      steps: st.steps || 0,
      rotations: st.rotations || 0,
      lastRotated: st.lastRotated || [],
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  if (st.type === 'prism-relay') {
    return {
      type: st.type,
      variantId: st.variantId,
      floorIdx: st.floorIdx || 0,
      totalFloors: st.totalFloors || PRISM_RELAY_FLOORS.length,
      floorTitle: st.floorTitle || '1F',
      gridSize: st.gridSize || 5,
      ports: st.ports || [],
      emitters: st.emitters || [],
      mirrorCoordsA: st.mirrorCoordsA || [],
      mirrorCoordsB: st.mirrorCoordsB || [],
      mirrorsA: st.mirrorsA || [],
      mirrorsB: st.mirrorsB || [],
      linksA: st.linksA.map((link) => ({ ...link, state: prismLinkedMirrorState(link, st.mirrorsA) })),
      linksB: st.linksB.map((link) => ({ ...link, state: prismLinkedMirrorState(link, st.mirrorsB) })),
      splittersA: st.splittersA || [],
      splittersB: st.splittersB || [],
      segsA: st.segsA || [],
      segsB: st.segsB || [],
      portFlows: st.portFlows || {},
      gemsA: st.gemsA || [],
      gemsB: st.gemsB || [],
      steps: st.steps || 0,
      stageClear: st.stageClear || null,
      attempts: st.attempts || 0,
      ...common,
    };
  }
  return null;
}

// 同步更新 room.runtimeClues 中對應 targetCode 的提示文字
function syncRuntimeCluesForCard(room, targetCode, newClues) {
  if (!room.runtimeClues || !Array.isArray(newClues)) return [];
  const updatedCarriers = [];
  let clueIdx = 0;

  // 依序替換現有掛載在各玩家手牌上的該題線索
  for (const [carrierCode, list] of Object.entries(room.runtimeClues)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item.targetCode === targetCode && clueIdx < newClues.length) {
        const cl = newClues[clueIdx];
        if (typeof cl === 'string') {
          item.text = cl;
        } else if (cl && typeof cl === 'object') {
          item.text = cl.text || '';
          if (cl.imageUrl) item.imageUrl = cl.imageUrl;
        }
        clueIdx += 1;
        updatedCarriers.push(carrierCode);
      }
    }
  }

  // 也同步更新已遞送的線索文字（若有使用 deliveredClues）
  if (room.deliveredClues && Array.isArray(room.deliveredClues[targetCode])) {
    room.deliveredClues[targetCode].forEach((d, i) => {
      if (i < newClues.length) d.text = newClues[i];
    });
  }

  return updatedCarriers;
}

// The two live boards retain their movement rules. Only the server may
// accept a reset, and both holders must vote on the same board.
function handleLiveBoard(st, action, payload) {
  const {role, floorIdx, revision} = payload || {};
  if (!['A','B'].includes(role) || st.completed ||
      (floorIdx !== undefined && floorIdx !== st.floorIdx)) return {error:'請確認目前的角色與樓層。'};
  if (st.stageClear && action !== 'readyNext') return {error:'本層已完成，請與隊友擊掌。'};
  if (action === 'pulse' && role !== 'A' || action === 'togglePolarity' && role !== 'B')
    return {error:'只有持有該能力的角色能操作。'};
  const next = (st.revision || 0) + 1;
  const restart = action === 'restart' || action === 'reset';
  if (restart) {
    if (revision !== next - 1) return {error:'盤面已更新，請重新確認重置。'};
    if (!st.resetBy || st.resetBy === role) {
      st.resetBy = st.resetBy ? null : role;
      st.revision = next;
      st.lastEvent = null;
      return {solved:false};
    }
  }
  const op = restart ? 'reset' : action;
  const from = st['pos'+role];
  const pulses = st.pulsesLeft;
  const result = applyMinigameAction(st,op,payload);
  if (result.error) return result;
  const blocked = (op === 'move' && st['pos'+role] === from) ||
    (op === 'pulse' && st.pulsesLeft === pulses);
  st.lastEvent = {role,op,blocked,reason:blocked ? result.message : ''};
  st.resetBy = null;
  st.revision = next;
  st.completed = !!result.solved;
  return result;
}

function handleMinigameAction(st, action, payload = {}) {
  if (st?.type === 'magnet-twins' || st?.type === 'portal-box')
    return handleLiveBoard(st,action,payload);
  return applyMinigameAction(st, action, payload);
}

function applyMinigameAction(st, action, payload = {}) {
  const game = floorGames.get(st?.type);
  if (game) return game.handleAction(st, action, payload);
  if (st?.type === 'curtain-call') {
    const route = payload?.route;
    if (action !== 'submit' || !Array.isArray(route) || route.length !== 3 ||
        !route.every((actor) => Number.isInteger(actor) && actor >= 0 && actor < curtainCall.cast.length)) {
      return { error: '請完成三幕指認。' };
    }
    if (!st.answer.every((actor, act) => actor === route[act])) {
      return { wrongSubmit: true, message: '這條路線與後台紀錄不符。' };
    }
    st.verifiedRoute = [...route];
    return { solved: true, message: '三幕身分全部吻合，謝幕！' };
  }
  if (!st) return { error: '此任務沒有互動小遊戲狀態' };

  if (st.type === 'potion-bench' && action === 'submit') {
    const seq = Array.isArray(payload.sequence) ? payload.sequence : [];
    if (seq.length !== 5) return { error: '請依序倒入全部 5 瓶魔藥！' };
    const isCorrect = st.answer.every((c, idx) => seq[idx] === c);
    if (isCorrect) {
      return { solved: true, message: '✨ 魔藥完美融合，散發出金色光芒！' };
    }
    if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
      st.retriesUsed = (st.retriesUsed || 0) + 1;
      const rem = (st.maxRetries || 0) - st.retriesUsed;
      return {
        solved: false,
        rerolled: false,
        wrongSubmit: true,
        retriesLeft: rem,
        message:
          rem > 0
            ? `💨 魔藥比例不對！尚未洗牌，還有 ${rem} 次修正機會，請再與隊友核對規則！`
            : '💨 魔藥比例不對！這是最後一次修正機會，下次再錯將重新洗牌！',
      };
    }
    const nextState = createMinigameState('potion-bench', st);
    return {
      solved: false,
      rerolled: true,
      wrongSubmit: true,
      nextState,
      message: '💨 大釜冒出濃濃黑煙！配方已重新洗牌，請隊友確認更新後的魔藥規則！',
    };
  }

  if (st.type === 'balance-scale') {
    if (action === 'start') {
      st.answerAvailableAt ??= Date.now() + BALANCE_ANSWER_DELAY_MS;
      return { solved: false };
    }

    if (action === 'weigh') {
      if (st.weighsUsed >= st.maxWeighs) {
        return { error: `最多只能秤 ${st.maxWeighs} 次！請直接指認假幣或按重置。` };
      }
      const left = Array.isArray(payload.left) ? [...new Set(payload.left.map(Number))].filter((n) => n >= 1 && n <= 9) : [];
      const right = Array.isArray(payload.right) ? [...new Set(payload.right.map(Number))].filter((n) => n >= 1 && n <= 9) : [];
      if (left.length === 0 || right.length === 0) {
        return { error: '左右兩盤都至少要放 1 枚金幣！' };
      }
      if (left.some((n) => right.includes(n))) {
        return { error: '同一枚金幣不能同時放在左右兩盤！' };
      }

      const fakeWeight = st.fakeDir === 'heavier' ? 11 : 9;
      const weightOf = (arr) => arr.reduce((sum, c) => sum + (c === st.fakeCoin ? fakeWeight : 10), 0);
      const lw = weightOf(left);
      const rw = weightOf(right);
      const result = lw > rw ? 'left-heavy' : rw > lw ? 'right-heavy' : 'balanced';

      st.weighsUsed += 1;
      st.history.push({ left, right, result });
      return {
        solved: false,
        rerolled: false,
        result,
        message:
          result === 'left-heavy'
            ? '⚖️ 左盤比較重！'
            : result === 'right-heavy'
              ? '⚖️ 右盤比較重！'
              : '⚖️ 兩盤一樣重！',
      };
    }

    if (action === 'reset') {
      const nextState = createMinigameState('balance-scale', st);
      return {
        solved: false,
        rerolled: true,
        nextState,
        message: '🔄 金幣已重新洗牌！請隊友確認更新後的線索。',
      };
    }

    if (action === 'submit') {
      if (st.answerAvailableAt == null) return { error: '請先開啟天平任務開始計時。' };
      const waitMs = st.answerAvailableAt - Date.now();
      if (waitMs > 0) {
        return { error: `請等 ${Math.ceil(waitMs / 1000)} 秒後再指認假幣。` };
      }
      const guess = Number(payload.coin);
      if (!(guess >= 1 && guess <= 9)) return { error: '請先選擇要指認的假幣編號（1～9）！' };
      if (guess === st.fakeCoin) {
        return { solved: true, message: `✨ 賓果！${guess} 號就是較${st.fakeDir === 'heavier' ? '重' : '輕'}的假幣！` };
      }
      if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
        st.retriesUsed = (st.retriesUsed || 0) + 1;
        return {
          solved: false,
          rerolled: false,
          wrongSubmit: true,
          message: `❌ ${guess} 號其實是真幣！還有修正機會，下次再錯將重新洗牌！`,
        };
      }
      const nextState = createMinigameState('balance-scale', st);
      return {
        solved: false,
        rerolled: true,
        wrongSubmit: true,
        nextState,
        message: `❌ ${guess} 號其實是真幣！金幣已重新洗牌，請隊友確認更新後的線索！`,
      };
    }
  }

  if (st.type === 'blind-maze') {
    if (action === 'reset') {
      st.pos = [...st.start];
      st.hasKey = false;
      st.consecutiveDir = 0;
      st.visited = [`${st.start[0]},${st.start[1]}`];
      return { solved: false, message: '🔄 已回到起點 (1,1)' };
    }

    if (action === 'move') {
      const dir = payload.dir;
      let [x, y] = st.pos;
      if (dir === 'up') y += 1;
      else if (dir === 'down') y -= 1;
      else if (dir === 'left') x -= 1;
      else if (dir === 'right') x += 1;
      else return { error: '無效的方向' };

      if (x < 1 || x > st.exit[0] || y < 1 || y > st.exit[1]) {
        return { hitWall: true, message: '🧱 撞到邊界牆壁了，無法再往外走！' };
      }

      const nextConsec = dir === (st.forbiddenDir || 'up') ? (st.consecutiveDir || 0) + 1 : 0;
      const isTrap = st.traps.some(([tx, ty]) => tx === x && ty === y);
      if (nextConsec > (st.maxConsecutiveDir || 1) || isTrap) {
        if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
          st.retriesUsed = (st.retriesUsed || 0) + 1;
          const livesLeft = (st.maxRetries || 0) + 1 - st.retriesUsed;
          st.pos = [...st.start];
          st.hasKey = false;
          st.consecutiveDir = 0;
          st.visited = [`${st.start[0]},${st.start[1]}`];
          st.lastTrapEvent = { pos: [x, y], kind: isTrap ? 'spike' : 'curse', at: Date.now() };
          return {
            hitTrap: true,
            rerolled: false,
            retriesLeft: (st.maxRetries || 0) - st.retriesUsed,
            message:
              livesLeft > 1
                ? `💥 觸發暗室機關傳回起點！燭火剩 ${livesLeft} 盞，請向隊友確認路線。`
                : '🕯️ 觸發暗室機關傳回起點！僅剩最後 1 盞燭火，再錯將換圖重抽！',
          };
        }
        const nextState = createMinigameState('blind-maze', st);
        nextState.lastTrapEvent = { pos: [x, y], kind: isTrap ? 'spike' : 'curse', at: Date.now() };
        return {
          solved: false,
          hitTrap: true,
          rerolled: true,
          nextState,
          message: '🕯️ 燭火全數熄滅，暗室機關重組！地圖已切換，請隊友確認更新後的路線與禁忌！',
        };
      }

      st.pos = [x, y];
      st.consecutiveDir = nextConsec;
      const keyStr = `${x},${y}`;
      if (!st.visited.includes(keyStr)) st.visited.push(keyStr);

      let msg = `移動至 (${x},${y})`;
      if (!st.hasKey && x === st.keyPos[0] && y === st.keyPos[1]) {
        st.hasKey = true;
        st.lastKeyAt = Date.now();
        msg = `🗝️ 太棒了！在 (${x},${y}) 拿到鑰匙，現在可以前往終點 (${st.exit[0]},${st.exit[1]})！`;
      } else if (x === st.exit[0] && y === st.exit[1]) {
        if (st.hasKey) {
          return { solved: true, message: '✨ 順利拿到鑰匙並逃出暗室迷宮！' };
        }
        msg = `🔒 已抵達 (${x},${y})，但大門上鎖中！請先找到鑰匙格！`;
      }

      return { solved: false, message: msg };
    }
  }

  if (st.type === 'monster-diner' && action === 'submit') {
    const seq = Array.isArray(payload.sequence) ? payload.sequence : [];
    if (seq.length !== 3) return { error: '請依序點選 3 隻怪獸上菜！' };
    const isCorrect = st.answer.every((id, idx) => seq[idx] === id);
    if (isCorrect) {
      return { solved: true, message: '🍽️ 完美上菜！怪獸客人超級滿意！' };
    }
    if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
      st.retriesUsed = (st.retriesUsed || 0) + 1;
      const rem = (st.maxRetries || 0) - st.retriesUsed;
      return {
        solved: false,
        rerolled: false,
        wrongSubmit: true,
        retriesLeft: rem,
        message:
          rem > 0
            ? `💢 餐點順序有誤！尚未換菜單，還有 ${rem} 次修正機會！`
            : '💢 餐點順序有誤！這是最後一次修正機會，下次再錯將重抽新菜單！',
      };
    }
    const nextState = createMinigameState('monster-diner', st);
    return {
      solved: false,
      rerolled: true,
      wrongSubmit: true,
      nextState,
      message: '💢 送錯餐點了！怪獸換了一批新菜單，請隊友確認更新後的點餐規則！',
    };
  }

  if (st.type === 'hanoi-tower') {
    if (action === 'reset') {
      st.pegs = [[], [], []];
      st.pegs[st.startIdx] = [5, 4, 3, 2, 1];
      st.moves = 0;
      return { solved: false, message: '🔄 已重置五環回起點！' };
    }
    if (action === 'move') {
      const from = Number(payload.from);
      const to = Number(payload.to);
      if (!(from >= 0 && from <= 2 && to >= 0 && to <= 2)) return { error: '無效的柱子編號' };
      if (from === to) return { solved: false, message: '' };
      if (!st.pegs[from] || st.pegs[from].length === 0) return { error: '來源柱沒有圓環' };

      const ring = st.pegs[from][st.pegs[from].length - 1];
      const topTo = st.pegs[to][st.pegs[to].length - 1];
      if (topTo && ring > topTo) {
        return { hitWall: true, message: '⚠️ 大環不能壓在小環上面！' };
      }

      st.pegs[from].pop();
      st.pegs[to].push(ring);
      st.moves = (st.moves || 0) + 1;

      if (st.pegs[st.targetIdx].length === 5) {
        if (st.moves <= st.minMoves) {
          return { solved: true, message: `🏛️ 完美通關！僅用 ${st.moves} 步將五環移至目標柱！` };
        }
        return {
          hitTrap: true,
          message: `⏳ 已移至目標柱，但用了 ${st.moves} 步（超過最少 ${st.minMoves} 步），請點「↺ 重置」再試！`,
        };
      }

      if (st.moves > st.minMoves) {
        return {
          hitWall: true,
          message: `⚠️ 已達 ${st.moves} 步（超過最少 ${st.minMoves} 步），建議點「↺ 重置」重來！`,
        };
      }
      return { solved: false, message: `已移動第 ${st.moves} / ${st.minMoves} 步` };
    }
  }

  if (st.type === 'symbol-lock' && action === 'submit') {
    const codeStr = String(payload.code || '').trim();
    if (!/^\d{3}$/.test(codeStr)) return { error: '請撥動 ▲●■ 三個轉輪設定三位數密碼！' };
    if (codeStr === st.answer) {
      return { solved: true, message: `🔓 喀嚓！密碼 ${codeStr} 正確，保險箱已開啟！` };
    }
    if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
      st.retriesUsed = (st.retriesUsed || 0) + 1;
      const rem = (st.maxRetries || 0) - st.retriesUsed;
      return {
        solved: false,
        rerolled: false,
        wrongSubmit: true,
        retriesLeft: rem,
        message: '🔒 密碼錯誤！尚未更換題目，還有 1 次修正機會，請再與隊友核對算式！',
      };
    }
    const nextState = createMinigameState('symbol-lock', st);
    return {
      solved: false,
      rerolled: true,
      wrongSubmit: true,
      nextState,
      message: '🔒 密碼鎖已自動重置！算式與隊友提示皆已更新，請重新推理！',
    };
  }

  if (st.type === 'laser-array') {
    if (action === 'toggleMirror') {
      const m = st.mirrors.find((item) => item.r === Number(payload.r) && item.c === Number(payload.c));
      if (!m) return { error: '找不到該鏡座' };
      m.state = (m.state + 1) % 3;
      if (st.lastTrace) st.traceStale = true;
      return { solved: false, message: '' };
    }
    if (action === 'clearMirrors') {
      st.mirrors.forEach((m) => {
        m.state = 0;
      });
      if (st.lastTrace) st.traceStale = true;
      return { solved: false, message: '🧹 已收起全部鏡面' };
    }
    if (action === 'reset') {
      const nextState = createMinigameState('laser-array', st);
      return {
        solved: false,
        rerolled: true,
        nextState,
        message: '🔄 已切換新的光學陣並補滿 3 格能量，請隊友確認更新後的線索！',
      };
    }
    if (action === 'fire') {
      if (st.energyLeft <= 0) {
        return { error: '試射能量已耗盡，請換一張光學陣重抽！' };
      }
      const segments = [];
      const sparks = [];
      const gemHits = {};
      let overload = false;

      const queue = st.emitters.map((e) => ({
        r: e.r,
        c: e.c,
        dir: e.dir,
        color: e.color,
        ref: 0,
        step: 0,
      }));

      while (queue.length > 0) {
        const b = queue.shift();
        if (b.step > 25) continue;
        const d = OPTICAL_DIRS[b.dir];
        const nr = b.r + d.dr;
        const nc = b.c + d.dc;

        if (nr < 0 || nr >= 6 || nc < 0 || nc >= 6) {
          segments.push({ r1: b.r, c1: b.c, r2: b.r + d.dr * 0.45, c2: b.c + d.dc * 0.45, color: b.color, step: b.step });
          continue;
        }
        segments.push({ r1: b.r, c1: b.c, r2: nr, c2: nc, color: b.color, step: b.step });

        if (st.walls.some((w) => w.r === nr && w.c === nc)) {
          sparks.push({ r: nr, c: nc, color: b.color, step: b.step });
          continue;
        }
        const flt = (st.filters || []).find((f) => f.r === nr && f.c === nc);
        if (flt && flt.allowColor !== b.color) {
          sparks.push({ r: nr, c: nc, color: b.color, step: b.step });
          continue;
        }
        const gm = st.gems.find((g) => g.r === nr && g.c === nc);
        if (gm) {
          const gKey = `${nr},${nc}`;
          if (!gemHits[gKey]) gemHits[gKey] = [];
          if (!gemHits[gKey].includes(b.color)) gemHits[gKey].push(b.color);
          continue;
        }
        if (st.emitters.some((e) => e.r === nr && e.c === nc)) {
          sparks.push({ r: nr, c: nc, color: b.color, step: b.step });
          continue;
        }
        const sp = st.splitters.find((s) => s.r === nr && s.c === nc);
        if (sp) {
          queue.push({ r: nr, c: nc, dir: b.dir, color: b.color, ref: b.ref, step: b.step + 1 });
          if (b.ref + 1 > st.maxRef) {
            overload = true;
            sparks.push({ r: nr, c: nc, color: b.color, step: b.step });
          } else {
            queue.push({ r: nr, c: nc, dir: opticalReflect(b.dir, sp.type), color: b.color, ref: b.ref + 1, step: b.step + 1 });
          }
          continue;
        }
        const mir = st.mirrors.find((m) => m.r === nr && m.c === nc);
        if (mir && (mir.state === 1 || mir.state === 2)) {
          if (b.ref + 1 > st.maxRef) {
            overload = true;
            sparks.push({ r: nr, c: nc, color: b.color, step: b.step });
            continue;
          }
          queue.push({ r: nr, c: nc, dir: opticalReflect(b.dir, mir.state), color: b.color, ref: b.ref + 1, step: b.step + 1 });
          continue;
        }
        queue.push({ r: nr, c: nc, dir: b.dir, color: b.color, ref: b.ref, step: b.step + 1 });
      }

      const gemMixed = {};
      for (const [k, arr] of Object.entries(gemHits)) {
        gemMixed[k] = opticalColorMix(new Set(arr));
      }
      const allMatched = !overload && st.gems.every((g) => gemMixed[`${g.r},${g.c}`] === g.required);
      st.lastTrace = { segments, sparks, gemMixed, matched: allMatched };
      st.traceStale = false;

      if (allMatched) {
        return { solved: true, message: '💎 光學陣列充能完成！全部寶石皆以正確光譜點亮！' };
      }

      st.energyLeft = Math.max(0, st.energyLeft - 1);
      const sp0 = sparks[0];
      const posHint = sp0 ? `光束於 ${OPTICAL_COLS[sp0.c]}${sp0.r + 1} 受阻消散` : '寶石尚未接收到正確光譜';
      return {
        solved: false,
        hitTrap: true,
        message:
          st.energyLeft > 0
            ? `⚡ ${posHint}（剩餘 ${st.energyLeft} 次試射），請向隊友核對條件！`
            : `💥 ${posHint}！試射能量已耗盡，請換一張光學陣重抽！`,
      };
    }
  }

  if (st.type === 'chemistry-lab') {
    const v = CHEMISTRY_VARIANTS.find((item) => item.id === st.variantId) || CHEMISTRY_VARIANTS[0];
    const resetVessel = (id) => ({
      items: [],
      state: 'EMPTY',
      label: id === 'finalFlask' ? '待合成' : '空燒杯',
      ph: null,
    });

    if (action === 'reset') {
      if (st.safetyLeft > 0) return { error: '安全額度尚未耗盡，可先清空燒杯重調！' };
      const nextState = createMinigameState('chemistry-lab', st);
      let updatedCarriers = [];
      if (room && cardCode) updatedCarriers = syncRuntimeCluesForCard(room, cardCode, nextState.clues);
      return {
        solved: false,
        replacedState: nextState,
        updatedCarriers,
        message: '🔄 已更換新的盲測配方與實驗題組，請與隊友重新核對情報！',
      };
    }

    if (st.safetyLeft <= 0) {
      return { error: '安全額度已耗盡，請點擊「換題重抽」按鈕！' };
    }

    if (action === 'clearVessel') {
      const vesselId = String(payload?.vesselId || '');
      if (!['beakerA', 'beakerB', 'finalFlask'].includes(vesselId)) return { error: '無效容器' };
      st.vessels[vesselId] = resetVessel(vesselId);
      return { solved: false, message: '🧹 已清空並潤洗該容器（不扣安全額度）。' };
    }

    if (action === 'testPh') {
      const vesselId = String(payload?.vesselId || '');
      if (!['beakerA', 'beakerB', 'finalFlask'].includes(vesselId)) return { error: '無效容器' };
      const vs = st.vessels[vesselId];
      if (!vs || vs.items.length === 0) return { error: '空容器無法沾取試紙' };
      const ph = vs.ph || 'NEUTRAL';
      st.lastPhTest = { vesselId, ph, label: vs.label };
      const phText =
        ph === 'ACID'
          ? '🧪 石蕊試紙變【紅色（酸性）】！'
          : ph === 'BASE'
            ? '🧪 石蕊試紙變【藍色（鹼性）】！'
            : '🧪 石蕊試紙呈【中性／無明顯酸鹼】！';
      return { solved: false, message: `${phText}（免費化驗不扣安全額度）` };
    }

    const applyMix = (vesselId, newItems) => {
      const vs = st.vessels[vesselId];
      const combined = [...vs.items, ...newItems];
      const res = evaluateChemMix(v, combined);
      if (res.state === 'ERROR') {
        st.safetyLeft = Math.max(0, st.safetyLeft - 1);
        st.vessels[vesselId] = resetVessel(vesselId);
        return {
          solved: false,
          hitTrap: true,
          message:
            st.safetyLeft > 0
              ? `${res.reason}（剩餘安全額度 ${st.safetyLeft}/${st.maxSafety}）`
              : `💥 ${res.reason} 安全額度已耗盡，請換題重抽！`,
        };
      }
      st.vessels[vesselId] = { items: combined, state: res.state, label: res.label, ph: res.ph || null };
      if (vesselId === 'finalFlask' && res.state === v.targetStyle) {
        return { solved: true, message: `⚗️ 完美合成！最終反應瓶已穩定呈現「${v.targetName}」！` };
      }
      return { solved: false, message: `🧪 已加入容器，目前呈現「${res.label}」。` };
    };

    if (action === 'pourReagent') {
      const reagentId = String(payload?.reagentId || '');
      const vesselId = String(payload?.vesselId || '');
      if (!v.reagents.some((r) => r.id === reagentId)) return { error: '無效試劑' };
      if (!['beakerA', 'beakerB', 'finalFlask'].includes(vesselId)) return { error: '無效容器' };
      return applyMix(vesselId, [reagentId]);
    }

    if (action === 'pourBeaker') {
      const fromId = String(payload?.fromId || '');
      const toId = String(payload?.toId || '');
      if (!['beakerA', 'beakerB'].includes(fromId) || toId !== 'finalFlask') {
        return { error: '只能將預混燒杯倒入最終反應瓶' };
      }
      const fromVs = st.vessels[fromId];
      if (!fromVs || fromVs.items.length === 0) return { error: '預混燒杯是空的' };
      const itemsToTransfer = [...fromVs.items];
      st.vessels[fromId] = resetVessel(fromId);
      return applyMix('finalFlask', itemsToTransfer);
    }
  }

  if (st.type === 'dial-lock' && action === 'submit') {
    const code = String(payload?.code || '').trim();
    if (code.length !== (st.digits || 4)) {
      return { error: `請撥出完整的 ${st.digits || 4} 位數密碼！` };
    }
    if ((st.answers || []).includes(code)) {
      return { solved: true, message: '✨ 基因共鳴成功！密碼鎖已順利解開！' };
    }
    return {
      solved: false,
      wrongSubmit: true,
      message: '❌ 密碼錯誤，轉輪沒有反應，再仔細核對詩句吧！',
    };
  }

  if (st.type === 'bridge-path' && action === 'submit') {
    const v = BRIDGE_VARIANTS.find((x) => x.id === st.variantId) || BRIDGE_VARIANTS[0];
    const path = Array.isArray(payload?.path) ? payload.path : [];
    const obsSet = new Set(v.obs.map(([r, c]) => `${r},${c}`));
    const totalFree = 36 - obsSet.size;
    if (path.length < 2) return { error: '請先從起點連出一條路線！' };

    const seen = new Set();
    for (let i = 0; i < path.length; i++) {
      const [r, c] = path[i];
      if (r < 0 || r > 5 || c < 0 || c > 5) return { error: '路線超出棋盤範圍' };
      const k = `${r},${c}`;
      if (obsSet.has(k)) return { error: '路線不可穿過障礙物！' };
      if (seen.has(k)) return { error: '不可重複經過同一格！' };
      seen.add(k);
      if (i > 0) {
        const [pr, pc] = path[i - 1];
        if (Math.abs(r - pr) + Math.abs(c - pc) !== 1) return { error: '路線必須相鄰連通！' };
      }
    }

    const [sr, sc] = path[0];
    const [er, ec] = path[path.length - 1];
    if (sr !== v.start[0] || sc !== v.start[1]) return { error: '必須從起點出發！' };
    if (er !== v.end[0] || ec !== v.end[1]) return { error: '路線必須抵達終點！' };
    if (path.length !== totalFree) {
      return { error: `還有 ${totalFree - path.length} 格河道尚未走完喔！` };
    }

    const dirBetween = (from, to) =>
      to[0] < from[0] ? 'N' : to[0] > from[0] ? 'S' : to[1] < from[1] ? 'W' : 'E';
    const checkBridge = (bridge) => {
      const idx = path.findIndex(([r, c]) => r === bridge.pos[0] && c === bridge.pos[1]);
      if (idx <= 0 || idx >= path.length - 1) return false;
      const actual = [dirBetween(path[idx], path[idx - 1]), dirBetween(path[idx], path[idx + 1])].sort().join('');
      return actual === bridge.type;
    };

    if (checkBridge(v.b1) && checkBridge(v.b2)) {
      return { solved: true, message: '✨ 完美渡橋！一筆畫走遍全圖並符合雙橋方向！' };
    }

    if (st.wrongPolicy === 'retry-then-reroll' && st.retriesUsed < st.maxRetries) {
      st.retriesUsed += 1;
      return {
        solved: false,
        wrongSubmit: true,
        retriesLeft: st.maxRetries - st.retriesUsed,
        message: '🌉 雖然走完了，但其中一座橋的方向不對！還有 1 次修正機會！',
      };
    }
    const nextState = createMinigameState('bridge-path', st, {
      wrongPolicy: st.wrongPolicy,
      maxRetries: st.maxRetries,
    });
    return {
      solved: false,
      rerolled: true,
      nextState,
      message: '🌊 橋梁方向不符導致坍塌！河道已重新生成，請隊友確認新的渡橋密語！',
    };
  }

  if (st.type === 'river-crossing') {
    const v = RIVER_VARIANTS.find((x) => x.id === st.variantId) || RIVER_VARIANTS[0];
    if (action === 'reset') {
      if (st.safetyLeft <= 0) {
        const nextState = createMinigameState('river-crossing', st);
        return {
          solved: false,
          rerolled: true,
          nextState,
          message: '🔄 渡河規則已重新洗牌，請與隊友確認新的相剋與領航規則！',
        };
      }
      st.left = ['E', 'F', 'W', 'G'];
      st.right = [];
      st.boat = [];
      st.boatSide = 'L';
      st.tripsLeft = st.maxTrips || 7;
      return { solved: false, message: '🔄 已送回南岸重來（航次已重置為 7/7）' };
    }

    if (st.safetyLeft <= 0) {
      return { error: '安全額度已耗盡，請點擊下方「換題重抽」！' };
    }

    if (action === 'board') {
      const id = String(payload?.spiritId || '');
      if (!RIVER_SPIRITS[id]) return { error: '無效的精靈' };
      const bankArr = st.boatSide === 'L' ? st.left : st.right;
      if (st.boat.includes(id)) {
        st.boat = st.boat.filter((x) => x !== id);
        bankArr.push(id);
        return { solved: false, message: `${RIVER_SPIRITS[id].name} 已下船` };
      }
      if (!bankArr.includes(id)) {
        return { error: `${RIVER_SPIRITS[id].name} 不在渡輪停靠的岸邊！` };
      }
      if (st.boat.length >= 2) {
        return { error: '渡輪最多只能搭乘 2 隻精靈！' };
      }
      if (st.boatSide === 'L') st.left = st.left.filter((x) => x !== id);
      else st.right = st.right.filter((x) => x !== id);
      st.boat.push(id);
      return { solved: false, message: `${RIVER_SPIRITS[id].name} 已登船` };
    }

    if (action === 'sail') {
      if (st.boat.length === 0) return { error: '渡輪上沒有精靈，無法開船！' };

      const failViolation = (reason, conflictIds = [], conflictSide = null) => {
        st.safetyLeft = Math.max(0, st.safetyLeft - 1);
        return {
          solved: false,
          hitTrap: true,
          conflictIds,
          conflictSide,
          message:
            st.safetyLeft > 0
              ? `💥 ${reason}（剩餘安全額度 ${st.safetyLeft}/${st.maxSafety}）`
              : `💥 ${reason} 安全額度已耗盡，請點擊「換題重抽」！`,
        };
      };

      if (!st.boat.some((id) => v.nav.includes(id))) {
        return failViolation('船上沒有具備領航資格的夥伴，拉普拉斯無法啟航！', [], 'boat');
      }

      const depBank = st.boatSide === 'L' ? st.left : st.right;
      if (!depBank.includes(v.nav[0])) {
        for (const p of v.bank) {
          if (depBank.includes(p[0]) && depBank.includes(p[1])) {
            return failViolation(
              `${RIVER_SPIRITS[p[0]].name} 與 ${RIVER_SPIRITS[p[1]].name} 無人看管打起來了！`,
              [p[0], p[1]],
              st.boatSide
            );
          }
        }
      }

      // 移動到對岸並下船
      const nextSide = st.boatSide === 'L' ? 'R' : 'L';
      if (nextSide === 'R') st.right = [...st.right, ...st.boat];
      else st.left = [...st.left, ...st.boat];
      st.boat = [];
      st.boatSide = nextSide;
      st.tripsLeft = Math.max(0, (st.tripsLeft || 7) - 1);

      if (st.right.length === 4) {
        return { solved: true, message: '⛵ 完美渡河！四位夥伴全部平安抵達北岸！' };
      }
      if (st.tripsLeft <= 0) {
        st.left = ['E', 'F', 'W', 'G'];
        st.right = [];
        st.boat = [];
        st.boatSide = 'L';
        st.tripsLeft = st.maxTrips || 7;
        return failViolation('航行次數已達 7 趟上限，拉普拉斯體力耗盡返回南岸！', [], 'boat');
      }
      return {
        solved: false,
        message: nextSide === 'R' ? '⛵ 拉普拉斯已靠泊北岸！' : '⛵ 拉普拉斯已返回南岸！',
      };
    }
  }

  if (st.type === 'water-jugs') {
    const v = WATER_JUG_VARIANTS.find((x) => x.id === st.variantId) || WATER_JUG_VARIANTS[0];

    if (action === 'reset') {
      st.amounts = [v.caps[0], 0, 0];
      st.poursUsed = 0;
      st.lastPour = null;
      return { solved: false, message: '↺ 已倒回大壺、步數歸零，請重新嘗試！' };
    }

    if (action === 'reroll') {
      const nextState = createMinigameState('water-jugs', st);
      return {
        solved: false,
        rerolled: true,
        nextState,
        message: '🔄 已更換一組全新量杯題庫，隊友手上的線索也已即時更新！',
      };
    }

    if (action === 'pour') {
      const from = Number(payload?.from);
      const to = Number(payload?.to);
      if (![0, 1, 2].includes(from) || ![0, 1, 2].includes(to) || from === to) {
        return { error: '請選擇兩個不同的量杯進行傾倒！' };
      }
      if (st.amounts[from] <= 0) {
        return { error: `${WATER_JUG_LABELS[from]}是空的，無法倒水！` };
      }
      if (st.amounts[to] >= st.caps[to]) {
        return { error: `${WATER_JUG_LABELS[to]}已經裝滿了！` };
      }

      const moved = Math.min(st.amounts[from], st.caps[to] - st.amounts[to]);
      st.amounts[from] -= moved;
      st.amounts[to] += moved;
      st.poursUsed = (st.poursUsed || 0) + 1;
      st.lastPour = { from, to, moved };

      return {
        solved: false,
        poured: { from, to, moved },
        message: `💧 ${WATER_JUG_LABELS[from]}倒入${WATER_JUG_LABELS[to]} ${moved}L（已傾倒 ${st.poursUsed} 次）`,
      };
    }

    if (action === 'submit') {
      const okVol = st.amounts[v.targetJug] === v.targetAmt;
      const okSteps = (st.poursUsed || 0) <= v.maxPours;
      if (okVol && okSteps) {
        return {
          solved: true,
          message: `✨ 精準調配完成！共傾倒 ${st.poursUsed} 次，成功在 ${v.caps[v.targetJug]}L ${WATER_JUG_LABELS[v.targetJug]} 量出 ${v.targetAmt}L 純水！`,
        };
      }
      if (okVol && !okSteps) {
        return {
          solved: false,
          wrongSubmit: true,
          message: '❌ 水量正確，但傾倒次數已超過規定上限！請按「↺ 重新嘗試」再挑戰。',
        };
      }
      if (!okVol && !okSteps) {
        return {
          solved: false,
          wrongSubmit: true,
          message: '❌ 尚未在指定量杯量出目標水量，且傾倒次數已超過規定上限！',
        };
      }
      return {
        solved: false,
        wrongSubmit: true,
        message: '❌ 尚未在指定量杯量出目標水量，請再核對隊友線索！',
      };
    }
  }

  if (st.type === 'rune-fifteen') {
    const v = RUNE_FIFTEEN_VARIANTS.find((x) => x.id === st.variantId) || RUNE_FIFTEEN_VARIANTS[0];

    const findEmpty = () => {
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if (st.board[r][c] === null) return [r, c];
        }
      }
      return [-1, -1];
    };

    if (action === 'reset') {
      st.board = (st.initialBoard || scrambleRuneBoard(v)).map((row) => [...row]);
      st.moves = 0;
      st.inserted = false;
      return { solved: false, message: '↺ 已還原至初始彩磚排列、步數歸零！' };
    }

    if (action === 'reroll') {
      const nextState = createMinigameState('rune-fifteen', st);
      return {
        solved: false,
        rerolled: true,
        nextState,
        message: '🔄 已更換一組全新符文彩磚陣，隊友手上的線索也已即時更新！',
      };
    }

    if (action === 'slide') {
      const r = Number(payload?.r);
      const c = Number(payload?.c);
      if (![0, 1, 2, 3].includes(r) || ![0, 1, 2, 3].includes(c)) {
        return { error: '無效的彩磚位置！' };
      }
      const [er, ec] = findEmpty();
      if (er < 0 || (r === er && c === ec)) return { solved: false, blocked: true };
      if (r !== er && c !== ec) return { solved: false, blocked: true };

      // 支援同行／同列一次連推整排
      if (r === er) {
        const step = c > ec ? 1 : -1;
        for (let col = ec; col !== c; col += step) {
          st.board[r][col] = st.board[r][col + step];
        }
        st.board[r][c] = null;
      } else {
        const step = r > er ? 1 : -1;
        for (let row = er; row !== r; row += step) {
          st.board[row][c] = st.board[row + step][c];
        }
        st.board[r][c] = null;
      }
      st.moves = (st.moves || 0) + 1;
      return { solved: false, moved: true };
    }

    if (action === 'swipe') {
      const dir = String(payload?.dir || '');
      const [er, ec] = findEmpty();
      if (er < 0) return { solved: false, blocked: true };
      // 玩家往 dir 滑動 → 空格反方向的鄰磚順著 dir 滑入空格
      let sr = er;
      let sc = ec;
      if (dir === 'left') sc = ec + 1;
      else if (dir === 'right') sc = ec - 1;
      else if (dir === 'up') sr = er + 1;
      else if (dir === 'down') sr = er - 1;
      else return { error: '無效的滑動方向' };

      if (sr < 0 || sr >= 4 || sc < 0 || sc >= 4) {
        return { solved: false, blocked: true };
      }
      st.board[er][ec] = st.board[sr][sc];
      st.board[sr][sc] = null;
      st.moves = (st.moves || 0) + 1;
      return { solved: false, moved: true };
    }

    if (action === 'insert') {
      const goal = buildRuneGoalBoard(v);
      let allMatch = true;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if (st.board[r][c] !== goal[r][c]) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) break;
      }
      if (allMatch) {
        st.board[v.missingCorner[0]][v.missingCorner[1]] = st.missingTile;
        st.inserted = true;
        return {
          solved: true,
          inserted: true,
          message: `✨ 封印契合！共滑動 ${st.moves} 步，成功將第 16 片彩磚嵌入神殿！`,
        };
      }
      const [er, ec] = findEmpty();
      const rightCorner = er === v.missingCorner[0] && ec === v.missingCorner[1];
      return {
        solved: false,
        wrongSubmit: true,
        message: rightCorner
          ? '❌ 彩磚排列尚未完全符合橫列與直行順序，封印磚無法契合！'
          : '❌ 彩磚排列與空位皆尚未對齊，封印磚被彈回了！',
      };
    }
  }

  if (st.type === 'backpack-pack') {
    if (action === 'clear') {
      st.placements = {};
      return { solved: false, message: '裝備已全部取出。' };
    }
    if (action === 'place' || action === 'remove') {
      const { id, r, c, turn } = payload || {};
      if (!BACKPACK_ITEMS.some((item) => item.id === id)) return { error: '找不到這件裝備。' };
      if (action === 'remove') {
        delete st.placements[id];
        return { solved: false };
      }
      if (![r, c, turn].every(Number.isInteger) || turn < 0 || turn > 3) return { error: '無效的裝備位置。' };
      const placement = { r, c, turn };
      if (!backpackFits(BACKPACK_ITEMS, st.placements, id, placement)) {
        return { error: '裝備超出背包或與其他裝備重疊。' };
      }
      st.placements[id] = placement;
      return { solved: false };
    }
    if (action !== 'submit') return { error: '未知的背包操作。' };
    if (BACKPACK_ITEMS.some(({ id }) => !st.placements[id])) return { error: '請先用全部裝備填滿背包。' };

    const variant = BACKPACK_VARIANTS.find(({ id }) => id === st.variantId);
    const matches = BACKPACK_ITEMS.every((item, index) => {
      const [r, c, turn] = variant.solution[index];
      const expected = new Set(backpackCells(item, { r, c, turn }).map((cell) => cell.join(',')));
      return backpackCells(item, st.placements[item.id]).every((cell) => expected.has(cell.join(',')));
    });
    if (matches) return { solved: true, message: '🎒 拉鍊順利拉上，裝備已就緒！' };

    st.retriesUsed += 1;
    if (st.retriesUsed >= st.maxRetries) {
      return {
        solved: false,
        rerolled: true,
        replacedState: createMinigameState(st.type, st, {
          variantIndex: (BACKPACK_VARIANTS.indexOf(variant) + 1) % BACKPACK_VARIANTS.length,
        }),
        message: '驗證次數用盡，收納規則已重抽。請向隊友確認新線索！',
      };
    }
    return {
      solved: false,
      wrongSubmit: true,
      retriesLeft: st.maxRetries - st.retriesUsed,
      message: '拉鍊卡住了，請再核對隊友的收納線索。',
    };
  }

  if (st.type === 'dorm-assign') {
    const v = DORM_ASSIGN_VARIANTS.find((x) => x.id === st.variantId) || DORM_ASSIGN_VARIANTS[0];
    if (!Array.isArray(st.rooms) || st.rooms.length !== 8) {
      st.rooms = [null, null, null, null, null, null, null, null];
    }

    if (action === 'place') {
      const pokeId = String(payload?.pokeId || '');
      const roomIdx = Number(payload?.roomIdx);
      if (!DORM_POKE_LABELS[pokeId]) return { error: '無效的寶可夢' };
      if (!Number.isInteger(roomIdx) || roomIdx < 0 || roomIdx > 7) return { error: '無效的房間編號' };
      const prevIdx = st.rooms.indexOf(pokeId);
      const occupant = st.rooms[roomIdx];
      if (prevIdx === roomIdx) return { solved: false };
      if (prevIdx >= 0) {
        st.rooms[prevIdx] = occupant || null;
      }
      st.rooms[roomIdx] = pokeId;
      return { solved: false };
    }

    if (action === 'remove') {
      const roomIdx = Number(payload?.roomIdx);
      if (!Number.isInteger(roomIdx) || roomIdx < 0 || roomIdx > 7) return { error: '無效的房間編號' };
      st.rooms[roomIdx] = null;
      return { solved: false };
    }

    if (action === 'clear') {
      st.rooms = [null, null, null, null, null, null, null, null];
      return { solved: false, message: '↺ 已清空所有宿舍房間！' };
    }

    if (action === 'submit') {
      if (st.rooms.some((x) => !x)) {
        return { error: '請先讓 8 隻寶可夢全數入住再敲門點名！' };
      }
      let allMatch = true;
      for (let i = 0; i < 8; i++) {
        if (st.rooms[i] !== v.solution[i]) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        return {
          solved: true,
          message: '🏠 點名完成！8 隻寶可夢全部住進最滿意的宿舍房間！',
        };
      }
      st.retriesUsed = (st.retriesUsed || 0) + 1;
      const maxR = typeof st.maxRetries === 'number' ? st.maxRetries : 2;
      if (st.retriesUsed >= maxR) {
        const nextState = createMinigameState('dorm-assign', st);
        return {
          solved: false,
          rerolled: true,
          replacedState: nextState,
          message: '🔄 點名機會用盡！宿舍入住規則已重新洗牌，4 位隊友的線索也已即時更新！',
        };
      }
      const left = maxR - st.retriesUsed;
      return {
        solved: false,
        wrongSubmit: true,
        message: `🚪 敲門後屋內傳來抗議聲，有人住錯房間了！（尚餘 ${left} 次點名機會）`,
      };
    }

    return { error: '未知的宿舍操作' };
  }

  if (st.type === 'seismic-locator' && action === 'submit') {
    const epi = String(payload.epicenter || '').trim().toUpperCase();
    const mag = String(payload.magnitude || '').trim();
    if (!epi || !mag) return { error: '請先在地圖上點選震央位置，並選擇芮氏規模！' };

    const okEpi = epi === st.epicenter;
    const okMag = mag === st.magnitude;
    if (okEpi && okMag) {
      return {
        solved: true,
        message: `📡 速報核對正確！震央鎖定於 ${epi}，修正規模 ML ${mag}！`,
      };
    }

    const issues = [];
    if (!okEpi) issues.push('震央座標定位偏移（請核對地質波速與深度修正）');
    if (!okMag) issues.push('芮氏規模誤差（請確認是否扣除場址放大倍率）');
    const diag = issues.join('；');

    if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
      st.retriesUsed = (st.retriesUsed || 0) + 1;
      return {
        solved: false,
        rerolled: false,
        wrongSubmit: true,
        message: `⚠️ ${diag}！僅剩最後 1 次修正機會！`,
      };
    }

    const nextState = createMinigameState('seismic-locator', st);
    return {
      solved: false,
      rerolled: true,
      wrongSubmit: true,
      nextState,
      message: '📡 警報額度耗盡，已重新測報地震波參數！請重新與隊友核對數據。',
    };
  }

  if (st.type === 'magnet-twins') {
    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const hasPos = (list, p) => (list || []).some((q) => samePos(q, p));
    const isRedOpen = (pA = st.posA) => samePos(pA, st.redPlate);
    const isBlueOpen = (pB = st.posB) => samePos(pB, st.bluePlate);
    const isRayBlocked = (p, pA = st.posA, pB = st.posB) => (
      hasPos(st.walls, p)
      || (samePos(p, st.redGate) && !isRedOpen(pA))
      || (samePos(p, st.blueGate) && !isBlueOpen(pB))
    );
    const pinchLeaveMsg = (role) => {
      if (role === 'A' && samePos(st.posA, st.redPlate) && samePos(st.posB, st.redGate)) {
        return '⚠️ 負電拍拍還在紅門下，請等他通過再離開紅開關！';
      }
      if (role === 'B' && samePos(st.posB, st.bluePlate) && samePos(st.posA, st.blueGate)) {
        return '⚠️ 正電拍拍還在藍門下，請等他通過再離開藍開關！';
      }
      return '';
    };
    const isSolidWalkable = (p, forRole, pA = st.posA, pB = st.posB) => {
      const [x, y] = p;
      if (x < 0 || x > 5 || y < 0 || y > 5) return false;
      if (hasPos(st.walls, p) || hasPos(st.chasms, p)) return false;
      if (samePos(p, st.redGate) && !isRedOpen(pA)) return false;
      if (samePos(p, st.blueGate) && !isBlueOpen(pB)) return false;
      if (forRole === 'A' && samePos(p, st.posB)) return false;
      if (forRole === 'B' && samePos(p, st.posA)) return false;
      return true;
    };
    const applyFloor = (fIdx) => {
      const f = MAGNET_FLOORS[fIdx];
      st.variantId = f.id;
      st.floorIdx = fIdx;
      st.floorTitle = f.title;
      st.posA = [...f.startA];
      st.posB = [...f.startB];
      st.startA = [...f.startA];
      st.startB = [...f.startB];
      st.goalA = [...f.goalA];
      st.goalB = [...f.goalB];
      st.chasms = f.chasms.map((p) => [...p]);
      st.walls = f.walls.map((p) => [...p]);
      st.redPlate = [...f.redPlate];
      st.redGate = [...f.redGate];
      st.bluePlate = [...f.bluePlate];
      st.blueGate = [...f.blueGate];
      st.polarityB = 'S';
      st.pulsesLeft = f.maxPulses;
      st.maxPulses = f.maxPulses;
      st.stageClear = null;
    };
    const checkSolved = () => {
      if (samePos(st.posA, st.goalA) && samePos(st.posB, st.goalB)) {
        const curIdx = st.floorIdx || 0;
        if (curIdx + 1 < MAGNET_FLOORS.length) {
          st.stageClear = {
            nextFloorIdx: curIdx + 1,
            nextFloorTitle: MAGNET_FLOORS[curIdx + 1].title,
            readyA: false,
            readyB: false,
            praise: (st.pulsesLeft ?? 0) >= 2 ? '⚡ 磁力神同步！' : '🧲 完美協力登樓！',
            at: Date.now(),
          };
          return {
            solved: false,
            stageCleared: true,
            message: `🎉 突破「${st.floorTitle}」！跟隊友歡呼後點擊「✋ 擊掌準備」一起登樓！`,
          };
        }
        return { solved: true, message: '🧲⚡ 三層磁力塔全數突破！正電拍拍與負電拍拍完美共鳴！' };
      }
      return null;
    };

    if (action === 'reset') {
      applyFloor(st.floorIdx || 0);
      return { solved: false, message: `🔄 已重置 ${st.floorTitle || '本樓'}！` };
    }

    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        applyFloor(st.stageClear.nextFloorIdx);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起登上「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '負電拍拍' : '正電拍拍';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }

    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }

    if (action === 'togglePolarity') {
      st.polarityB = st.polarityB === 'S' ? 'N' : 'S';
      return {
        solved: false,
        message: st.polarityB === 'S' ? '🔵 極性切換：S 極（相吸）' : '🔴 極性切換：N 極（相斥）',
      };
    }

    if (action === 'move') {
      const role = payload.role === 'B' ? 'B' : 'A';
      const cur = role === 'A' ? st.posA : st.posB;
      let [nx, ny] = cur;
      if (payload.dir === 'up') ny -= 1;
      else if (payload.dir === 'down') ny += 1;
      else if (payload.dir === 'left') nx -= 1;
      else if (payload.dir === 'right') nx += 1;
      else return { error: '無效移動方向' };

      const pinchMsg = pinchLeaveMsg(role);
      if (pinchMsg) return { hitTrap: false, message: pinchMsg };
      if (!isSolidWalkable([nx, ny], role)) {
        return { hitTrap: false, message: '🚧 前方為深淵、牆壁或未開啟的電磁門，無法移動！' };
      }
      if (role === 'A') st.posA = [nx, ny];
      else st.posB = [nx, ny];
      const won = checkSolved();
      if (won) return won;
      return { solved: false, message: `${role === 'A' ? '⚡ 正電拍拍' : '🔋 負電拍拍'} 移動至 (${nx + 1},${ny + 1})` };
    }

    if (action === 'pulse') {
      if ((st.pulsesLeft ?? 1) <= 0) {
        return { wrongSubmit: false, message: '⚠️ 本樓磁力脈衝已用盡，請按「↺ 重置」重新規劃路線！' };
      }
      const [ax, ay] = st.posA;
      const [bx, by] = st.posB;
      if (ax !== bx && ay !== by) {
        return { wrongSubmit: false, message: '🧲 必須與隊友站在同一行或同一列才能發射磁力脈衝！' };
      }
      const dx = Math.sign(bx - ax);
      const dy = Math.sign(by - ay);
      const flyer = st.polarityB === 'S' ? 'A' : 'B';
      const pinchMsg = pinchLeaveMsg(flyer);
      if (pinchMsg) return { message: pinchMsg };
      const effA = flyer === 'A' ? [-1, -1] : st.posA;
      const effB = flyer === 'B' ? [-1, -1] : st.posB;

      // 檢查兩人之間是否有實心牆或未開啟的電磁門（離地即斷電）
      let cx = ax + dx;
      let cy = ay + dy;
      while (cx !== bx || cy !== by) {
        if (isRayBlocked([cx, cy], effA, effB)) {
          return { message: '🚧 中間有石牆或關閉的電磁門阻擋磁力線！' };
        }
        cx += dx;
        cy += dy;
      }

      if (st.polarityB === 'S') {
        // 異極相吸：A 飛越深淵吸到 B 身旁前一格
        const land = [bx - dx, by - dy];
        if (samePos(land, st.posA)) return { message: '🧲 已經緊鄰隊友身旁了！' };
        if (!isSolidWalkable(land, 'A', effA, effB)) {
          return { message: '🚧 隊友身旁沒有可降落的實心安全格！' };
        }
        st.posA = land;
        st.pulsesLeft = Math.max(0, (st.pulsesLeft || 1) - 1);
        const won = checkSolved();
        if (won) return won;
        return { solved: false, message: '🧲✨ 異極相吸！正電拍拍飛越深淵吸到隊友身旁！' };
      } else {
        // 同極相斥：將 B 往反方向推過深淵或推 1 格到第一個可站實心格
        let tx = bx + dx;
        let ty = by + dy;
        let landed = null;
        while (tx >= 0 && tx <= 5 && ty >= 0 && ty <= 5) {
          if (isRayBlocked([tx, ty], effA, effB)) {
            break;
          }
          if (!hasPos(st.chasms, [tx, ty])) {
            landed = [tx, ty];
            break;
          }
          tx += dx;
          ty += dy;
        }
        if (!landed) {
          return { message: '🚧 隊友後方沒有安全落點，無法彈射！' };
        }
        st.posB = landed;
        st.pulsesLeft = Math.max(0, (st.pulsesLeft || 1) - 1);
        const won = checkSolved();
        if (won) return won;
        return { solved: false, message: '🧲💥 同極相斥！負電拍拍被磁力推飛到對岸！' };
      }
    }
  }

  if (st.type === 'shadow-maze') {
    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const hasPos = (list, p) => (list || []).some((q) => samePos(q, p));
    const activeWalls = () => (st.eclipseFlipped && st.wallsAlt ? st.wallsAlt : st.walls);
    const activeGhosts = () => (st.eclipseFlipped && st.ghostsAlt ? st.ghostsAlt : st.ghosts);

    const resetCurrentFloor = () => {
      st.posA = [...st.startA];
      st.posB = [...st.startB];
      st.prevA = [...st.startA];
      st.prevB = [...st.startB];
      st.eclipseFlipped = false;
      st.eclipseAt = 0;
      st.lastHazard = null;
      st.safetyLeft = st.maxSafety || 3;
      st.stageClear = null;
      st.attempts = (st.attempts || 0) + 1;
    };

    if (action === 'reset') {
      resetCurrentFloor();
      return { solved: false, message: `↺ 已重置 ${st.floorTitle}！` };
    }

    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildShadowFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起登上「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '月亮伊布' : '太陽伊布';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }

    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }

    if (action === 'move') {
      const role = payload?.role === 'B' ? 'B' : 'A';
      const cur = role === 'A' ? st.posA : st.posB;
      let [nx, ny] = cur;
      if (payload?.dir === 'up') ny -= 1;
      else if (payload?.dir === 'down') ny += 1;
      else if (payload?.dir === 'left') nx -= 1;
      else if (payload?.dir === 'right') nx += 1;
      else return { error: '無效移動方向' };

      if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) {
        return { message: '🚧 已達邊界，無法繼續移動！' };
      }
      const next = [nx, ny];

      // 1. 實體石牆（撞牆不扣血，只擋住）
      if (hasPos(activeWalls(), next)) {
        return {
          message:
            role === 'B'
              ? '🧱 撞到看不見的白晝石牆！請向太陽伊布確認安全通路！'
              : '🧱 前方有白晝石牆阻擋！',
        };
      }

      // 2. 電磁／光影門（未開啟不扣血，只擋住）
      const sunOpen = hasPos(st.sunPlates, st.posA);
      const moonOpen = hasPos(st.moonPlates, st.posB);
      if (!moonOpen && hasPos(st.sunGates, next)) {
        return { message: '🪨 前方石閘門緊閉（需月亮伊布踩住 🌙 月牙板）！' };
      }
      if (!sunOpen && hasPos(st.ghostGates, next)) {
        return { message: '👻 前方幽靈門封鎖（需太陽伊布踩住 ☀️ 日輪板）！' };
      }

      // 3. 幽靈陷阱 或 真深淵（沒有暗影浮橋）→ 扣 1 格元氣並彈回上一格，歸零重置該層
      const hitGhost = hasPos(activeGhosts(), next);
      const hitAbyss = hasPos(st.abyss, next) && !hasPos(st.bridges, next);
      if (hitGhost || hitAbyss) {
        st.safetyLeft = Math.max(0, (st.safetyLeft ?? 3) - 1);
        st.lastHazard = { type: hitGhost ? 'ghost' : 'abyss', role, pos: next, at: Date.now() };
        const actor = role === 'A' ? '太陽伊布' : '月亮伊布';
        const ghostLines = [
          `👻 哇啊！${actor}被幽靈從背後「BOO!」嚇到炸毛彈回！`,
          `👻 幽靈對著${actor}吐舌頭做鬼臉，嚇得倒退一步！`,
          `👻 陰風陣陣！${actor}撞進幽靈懷裡，尖叫著彈回原地！`,
        ];
        const abyssLines = [
          `🕳️ 噗通！${actor}踏空滑進深淵，慘叫著爬回上一格！`,
          `🕳️ 這裡沒有橋啦！${actor}差點掉去地下室，趕緊抓回地面！`,
          `🕳️ 哎呀踩空了！${actor}在空中亂揮一通後摔回上一格！`,
        ];
        const pool = hitGhost ? ghostLines : abyssLines;
        const gag = pool[Math.floor(Math.random() * pool.length)];
        if (st.safetyLeft <= 0) {
          resetCurrentFloor();
          return {
            solved: false,
            hitTrap: true,
            message: `${gag} 💫 元氣歸零，${st.floorTitle} 已送回起點重新出發！`,
          };
        }
        return {
          solved: false,
          hitTrap: true,
          message: `${gag}（💖 元氣 ${st.safetyLeft}/${st.maxSafety || 3}）`,
        };
      }

      // 4. 安全移動
      if (role === 'A') {
        st.prevA = [...st.posA];
        st.posA = next;
      } else {
        st.prevB = [...st.posB];
        st.posB = next;
      }

      let flipNote = '';
      let mateScared = false;
      if (hasPos(st.eclipsePlates, next)) {
        st.eclipseFlipped = !st.eclipseFlipped;
        st.eclipseAt = Date.now();
        flipNote = st.eclipseFlipped ? ' 🌗 日蝕降臨！光影正在重組…' : ' 🌗 日蝕解除！光影恢復原狀…';

        // 若翻轉後新長出的鬼或牆剛好壓在隊友腳下，扣 1 點元氣並將隊友彈回其上一格安全位置 (prev)
        const otherRole = role === 'A' ? 'B' : 'A';
        const otherPos = otherRole === 'A' ? st.posA : st.posB;
        const otherPrev = otherRole === 'A' ? (st.prevA || st.startA) : (st.prevB || st.startB);
        const otherStart = otherRole === 'A' ? st.startA : st.startB;
        const mateHitGhost = hasPos(activeGhosts(), otherPos);
        const mateHitWall = hasPos(activeWalls(), otherPos);
        if (mateHitGhost || mateHitWall) {
          mateScared = true;
          st.safetyLeft = Math.max(0, (st.safetyLeft ?? 3) - 1);
          st.lastHazard = { type: 'ghost', role: otherRole, pos: [...otherPos], at: Date.now(), fromEclipse: true };
          const safeBack = !hasPos(activeGhosts(), otherPrev) && !hasPos(activeWalls(), otherPrev) ? otherPrev : otherStart;
          if (otherRole === 'A') st.posA = [...safeBack];
          else st.posB = [...safeBack];
          const otherName = otherRole === 'A' ? '太陽伊布' : '月亮伊布';
          if (st.safetyLeft <= 0) {
            resetCurrentFloor();
            return {
              solved: false,
              hitTrap: true,
              message: `🌗 翻轉瞬間👻突襲${otherName}！💫 元氣歸零，${st.floorTitle} 已重置！`,
            };
          }
          flipNote = ` 🌗 光影重組時把${otherName}嚇飛退回上一格！（💖 元氣 ${st.safetyLeft}/${st.maxSafety || 3}）`;
        }
      }

      // 5. 檢查是否雙雙抵達終點
      if (samePos(st.posA, st.goalA) && samePos(st.posB, st.goalB)) {
        const curIdx = st.floorIdx || 0;
        if (curIdx + 1 < SHADOW_MAZE_FLOORS.length) {
          st.stageClear = {
            nextFloorIdx: curIdx + 1,
            nextFloorTitle: SHADOW_MAZE_FLOORS[curIdx + 1].title,
            readyA: false,
            readyB: false,
            praise: (st.safetyLeft ?? 3) >= (st.maxSafety || 3) ? '💖 無傷完美突破！' : '🌗 光影神默契！',
            at: Date.now(),
          };
          return {
            solved: false,
            stageCleared: true,
            message: `🎉 雙人匯合突破「${st.floorTitle}」！跟隊友歡呼後點擊「✋ 擊掌準備」一起登樓！`,
          };
        }
        return {
          solved: true,
          message: '🌗 光影匯合！太陽伊布與月亮伊布聯手突破全部 3 層鏡像迷宮！',
        };
      }

      return {
        solved: false,
        hitTrap: mateScared,
        message: `${role === 'A' ? '☀️ 太陽伊布' : '🌙 月亮伊布'} 移動至 ${'ABCDEF'[nx]}${ny + 1}${flipNote}`,
      };
    }
  }

  if (st.type === 'gravity-astrolabe') {
    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    if (action === 'reset') {
      const fIdx = st.floorIdx || 0;
      const fresh = buildAstrolabeFloorState(fIdx, st);
      Object.assign(st, fresh);
      return { solved: false, message: `↺ 已重置 ${st.floorTitle}！` };
    }
    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildAstrolabeFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起開啟「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '巨金怪' : '代歐奇希斯';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }
    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }
    if (action === 'tilt') {
      const role = payload?.role === 'B' ? 'B' : 'A';
      const dir = payload?.dir;
      const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      if (!dirs[dir]) return { error: '無效傾倒方向' };
      if (role === 'A' && dir !== 'up' && dir !== 'down') {
        return { error: '代歐奇希斯只能控制南北（上／下）重力！' };
      }
      if (role === 'B' && dir !== 'left' && dir !== 'right') {
        return { error: '巨金怪只能控制東西（左／右）重力！' };
      }

      const [dx, dy] = dirs[dir];
      const rockSet = new Set((st.rocks || []).map((r) => `${r[0]},${r[1]}`));
      const [ax, ay] = st.posA;
      const [bx, by] = st.posB;
      const aFirst =
        (dx < 0 && ax < bx) ||
        (dx > 0 && ax > bx) ||
        (dy < 0 && ay < by) ||
        (dy > 0 && ay > by);

      const moveOne = (x, y, ox, oy) => {
        let cx = x;
        let cy = y;
        let hitBall = false;
        while (true) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= 5 || ny < 0 || ny >= 5) break;
          if (rockSet.has(`${nx},${ny}`)) break;
          if (nx === ox && ny === oy) {
            hitBall = true;
            break;
          }
          cx = nx;
          cy = ny;
        }
        return [cx, cy, hitBall];
      };

      let nax = ax;
      let nay = ay;
      let nbx = bx;
      let nby = by;
      let blocked = false;
      if (aFirst) {
        let hb;
        [nax, nay, hb] = moveOne(ax, ay, bx, by);
        blocked = blocked || hb;
        [nbx, nby, hb] = moveOne(bx, by, nax, nay);
        blocked = blocked || hb;
      } else {
        let hb;
        [nbx, nby, hb] = moveOne(bx, by, ax, ay);
        blocked = blocked || hb;
        [nax, nay, hb] = moveOne(ax, ay, nbx, nby);
        blocked = blocked || hb;
      }

      const moved = nax !== ax || nay !== ay || nbx !== bx || nby !== by;
      if (!moved) {
        return { solved: false, message: '🧱 兩顆核心球已被石柱或邊界頂住，沒有移動！' };
      }

      st.posA = [nax, nay];
      st.posB = [nbx, nby];
      st.steps = (st.steps || 0) + 1;
      st.lastDir = dir;

      const labelMap = { up: '⬆️ 北傾', down: '⬇️ 南傾', left: '⬅️ 西傾', right: '➡️ 東傾' };
      const cols = 'ABCDEF';
      const posTxt = `紅球 ${cols[nax]}${nay + 1}・藍球 ${cols[nbx]}${nby + 1}`;

      if (samePos(st.posA, st.goalA) && samePos(st.posB, st.goalB)) {
        const curIdx = st.floorIdx || 0;
        if (curIdx + 1 < ASTROLABE_FLOORS.length) {
          const optLen = ASTROLABE_FLOORS[curIdx]?.solution?.length || 99;
          st.stageClear = {
            nextFloorIdx: curIdx + 1,
            nextFloorTitle: ASTROLABE_FLOORS[curIdx + 1].title,
            readyA: false,
            readyB: false,
            praise: (st.steps || 0) <= optLen ? '🌟 最短步數神卡位！' : '🧭 完美重力共振！',
            at: Date.now(),
          };
          return {
            solved: false,
            stageCleared: true,
            message: `🎉 雙核同時歸位！跟隊友歡呼後點擊「✋ 擊掌準備」開啟下一層！`,
          };
        }
        return {
          solved: true,
          message: '🌌 重力共鳴完成！代歐奇希斯與巨金怪聯手破解全部 3 層星盤！',
        };
      }

      return {
        solved: false,
        hitBall: blocked,
        message: `${labelMap[dir]}：${posTxt}${blocked ? '（💥 互相卡位煞車！）' : ''}`,
      };
    }
  }

  if (st.type === 'portal-box') {
    const dirNames = { up: '⬆️ 朝上', right: '➡️ 朝右', down: '⬇️ 朝下', left: '⬅️ 朝左' };
    const cols = 'ABCDEF';
    if (action === 'reset') {
      const fIdx = st.floorIdx || 0;
      const fresh = buildPortalBoxFloorState(fIdx, st);
      Object.assign(st, fresh);
      return { solved: false, message: `↺ 已重置 ${st.floorTitle}！` };
    }
    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildPortalBoxFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起開啟「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '超夢' : '凱西';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }
    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }
    if (action === 'rotate') {
      const role = payload?.role === 'B' ? 'B' : 'A';
      if (role === 'A') {
        st.dirA = PORTAL_BOX_DIR_LIST[(PORTAL_BOX_DIR_LIST.indexOf(st.dirA) + 1) % 4];
        st.steps = (st.steps || 0) + 1;
        return { solved: false, message: `🔵 凱西轉動藍傳送門 → 出口改為 ${dirNames[st.dirA]}` };
      }
      st.dirB = PORTAL_BOX_DIR_LIST[(PORTAL_BOX_DIR_LIST.indexOf(st.dirB) + 1) % 4];
      st.steps = (st.steps || 0) + 1;
      return { solved: false, message: `🟠 超夢轉動橘傳送門 → 出口改為 ${dirNames[st.dirB]}` };
    }
    if (action === 'move') {
      const role = payload?.role === 'B' ? 'B' : 'A';
      const dir = payload?.dir;
      if (!PORTAL_BOX_DIRS[dir]) return { error: '無效移動方向' };
      const gridN = st.gridSize || 5;
      const [dx, dy] = PORTAL_BOX_DIRS[dir];
      const [px, py] = role === 'A' ? st.posA : st.posB;
      const nx = px + dx;
      const ny = py + dy;

      const isBlocked = (room, x, y) => {
        if (x < 0 || x >= gridN || y < 0 || y >= gridN) return true;
        const walls = room === 'A' ? st.wallsA : st.wallsB;
        if ((walls || []).some((p) => p[0] === x && p[1] === y)) return true;
        const gates = room === 'A' ? st.gatesA : st.gatesB;
        if ((gates || []).some((p) => p[0] === x && p[1] === y) && !isPortalBoxGateOpen(st, room)) return true;
        return false;
      };

      if (isBlocked(role, nx, ny)) {
        return { solved: false, message: '🧱 前方被石牆或雷射柵欄擋住了！' };
      }

      const bi = (st.boxes || []).findIndex((b) => b.room === role && b.x === nx && b.y === ny);
      let teleported = false;
      let justCharged = false;
      const prevGateA = isPortalBoxGateOpen(st, 'A');
      const prevGateB = isPortalBoxGateOpen(st, 'B');

      if (bi >= 0) {
        const bx = nx + dx;
        const by = ny + dy;
        const myPortal = role === 'A' ? st.portalA : st.portalB;
        const otherPortal = role === 'A' ? st.portalB : st.portalA;
        const otherDir = role === 'A' ? st.dirB : st.dirA;
        const otherRoom = role === 'A' ? 'B' : 'A';
        const otherPlayer = role === 'A' ? st.posB : st.posA;

        if (bx === myPortal[0] && by === myPortal[1]) {
          const [odx, ody] = PORTAL_BOX_DIRS[otherDir];
          const tx = otherPortal[0] + odx;
          const ty = otherPortal[1] + ody;
          if (isBlocked(otherRoom, tx, ty)) {
            return { solved: false, message: `⚠️ 隊友的${otherRoom === 'B' ? '🟠 橘門' : '🔵 藍門'}出口（${dirNames[otherDir]}）被牆或閘門擋住，請先清出出口！` };
          }
          if (tx === otherPlayer[0] && ty === otherPlayer[1]) {
            return { solved: false, message: `⚠️ ${otherRoom === 'B' ? '超夢' : '凱西'}正站在傳送門出口格，請隊友先讓開一步！` };
          }
          if ((st.boxes || []).some((b) => b.room === otherRoom && b.x === tx && b.y === ty)) {
            return { solved: false, message: '⚠️ 隊友傳送門出口格已有方塊擋住，請先推開！' };
          }
          st.boxes[bi].room = otherRoom;
          st.boxes[bi].x = tx;
          st.boxes[bi].y = ty;
          teleported = true;
          st.lastTeleport = { fromRoom: role, toRoom: otherRoom, boxId: st.boxes[bi].id, tx, ty, at: Date.now() };
          const chList = otherRoom === 'A' ? st.chargersA : st.chargersB;
          if ((chList || []).some((p) => p[0] === tx && p[1] === ty) && !st.boxes[bi].charged) {
            st.boxes[bi].charged = true;
            justCharged = true;
          }
        } else {
          if (isBlocked(role, bx, by)) {
            return { solved: false, message: '🧱 方塊前方已被石牆或柵欄頂住！' };
          }
          if ((st.boxes || []).some((b) => b.room === role && b.x === bx && b.y === by)) {
            return { solved: false, message: '📦 無法一次推動兩個方塊！' };
          }
          st.boxes[bi].x = bx;
          st.boxes[bi].y = by;
          const chList = role === 'A' ? st.chargersA : st.chargersB;
          if ((chList || []).some((p) => p[0] === bx && p[1] === by) && !st.boxes[bi].charged) {
            st.boxes[bi].charged = true;
            justCharged = true;
          }
        }
      }

      if (role === 'A') st.posA = [nx, ny];
      else st.posB = [nx, ny];
      st.steps = (st.steps || 0) + 1;

      const curGateA = isPortalBoxGateOpen(st, 'A');
      const curGateB = isPortalBoxGateOpen(st, 'B');
      const gateMsg =
        (!prevGateA && curGateA) || (!prevGateB && curGateB)
          ? ' 🔓 跨室雷射柵欄已解除！'
          : (prevGateA && !curGateA) || (prevGateB && !curGateB)
            ? ' 🔒 跨室雷射柵欄重新啟動！'
            : '';

      const okA = (st.goalsA || []).every(([gx, gy]) =>
        (st.boxes || []).some((b) => b.room === 'A' && b.x === gx && b.y === gy && (!st.needCharge || b.charged))
      );
      const okB = (st.goalsB || []).every(([gx, gy]) =>
        (st.boxes || []).some((b) => b.room === 'B' && b.x === gx && b.y === gy && (!st.needCharge || b.charged))
      );

      if (okA && okB) {
        const curIdx = st.floorIdx || 0;
        if (curIdx + 1 < PORTAL_BOX_FLOORS.length) {
          st.stageClear = {
            nextFloorIdx: curIdx + 1,
            nextFloorTitle: PORTAL_BOX_FLOORS[curIdx + 1].title,
            readyA: false,
            readyB: false,
            praise: '🌀 跨時空完美投遞！',
            at: Date.now(),
          };
          return {
            solved: false,
            stageCleared: true,
            teleported,
            message: '🎉 全部核心槽同時就位！跟隊友擊掌後點擊「✋ 擊掌準備」開啟下一層！',
          };
        }
        return {
          solved: true,
          teleported,
          message: '🌀 超能傳送共鳴完成！凱西與超夢聯手破解全部 3 層雙向傳送箱庭！',
        };
      }

      if (teleported) {
        const destName = role === 'A' ? '超夢的橘門' : '凱西的藍門';
        const box = st.boxes[bi];
        return {
          solved: false,
          teleported: true,
          message: `🌀 咻！方塊跨室傳送至${destName}出口 ${cols[box.x]}${box.y + 1}！${justCharged ? '⚡ 已超能充能！' : ''}${gateMsg}`,
        };
      }
      return {
        solved: false,
        message: `${role === 'A' ? '🔮 凱西' : '🧬 超夢'} 移動至 ${cols[nx]}${ny + 1}${justCharged ? '（⚡ 方塊完成超能充能！）' : ''}${gateMsg}`,
      };
    }
  }

  if (st.type === 'phase-bridge') {
    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    if (action === 'reset') {
      const fIdx = st.floorIdx || 0;
      const fresh = buildPhaseBridgeFloorState(fIdx, st);
      Object.assign(st, fresh);
      return { solved: false, message: `↺ 已重置 ${st.floorTitle}！` };
    }
    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildPhaseBridgeFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起開啟「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '水箭龜' : '噴火龍';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }
    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }
    if (action === 'move') {
      const role = payload?.role === 'B' ? 'B' : 'A';
      const dir = payload?.dir;
      const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      if (!dirs[dir]) return { error: '無效移動方向' };
      const [dx, dy] = dirs[dir];
      const curPos = role === 'A' ? st.posA : st.posB;
      const matePos = role === 'A' ? st.posB : st.posA;
      const nx = curPos[0] + dx;
      const ny = curPos[1] + dy;
      const grid = st.grid || [];
      const H = grid.length;
      const W = grid[0]?.length || 5;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) {
        return { error: '🧱 已抵達神殿邊界！', fx: { kind: 'bump', role, dir, reason: 'wall' } };
      }
      const ch = grid[ny][nx];
      if (ch === '#') {
        return { error: '🧱 前方是石牆，無法通行！', fx: { kind: 'bump', role, dir, reason: 'wall' } };
      }
      const goalPos = st.goal || st.goalA;
      const isGoalTile = (x, y) => goalPos && x === goalPos[0] && y === goalPos[1];
      if (!isGoalTile(nx, ny) && nx === matePos[0] && ny === matePos[1]) {
        return { error: '🤝 隊友擋在前面（僅終點樓梯可同格站立）！', fx: { kind: 'bump', role, dir, reason: 'mate' } };
      }
      if (role === 'A' && ch === 'B') {
        return { error: '🔥 噴火龍畏懼蒼藍水橋，無法踏上！', fx: { kind: 'bump', role, dir, reason: 'element' } };
      }
      if (role === 'B' && ch === 'R') {
        return { error: '💧 水箭龜畏懼熾紅火橋，無法踏上！', fx: { kind: 'bump', role, dir, reason: 'element' } };
      }

      const maxDist = st.maxDist || 3;
      const nextDist = Math.abs(nx - matePos[0]) + Math.abs(ny - matePos[1]);
      if (nextDist > maxDist) {
        return {
          error: `⛓️ 鎖鏈拉緊了！兩人最多相隔 ${maxDist} 格，請隊友靠過來！`,
          fx: { kind: 'tether', role, dir },
        };
      }

      const prevPosA = [...st.posA];
      const prevPosB = [...st.posB];
      const nextRed = role === 'B' ? !st.redOn : !!st.redOn;
      const nextBlue = role === 'A' ? !st.blueOn : !!st.blueOn;
      const canStandRole = (rName, x, y, rOn, bOn) => {
        const tile = grid[y][x];
        if (tile === '#') return false;
        if (rName === 'A') return tile !== 'B' && (tile !== 'R' || rOn);
        return tile !== 'R' && (tile !== 'B' || bOn);
      };

      const mateRole = role === 'A' ? 'B' : 'A';
      if (!canStandRole(role, nx, ny, nextRed, nextBlue)) {
        const fIdx = st.floorIdx || 0;
        const fresh = buildPhaseBridgeFloorState(fIdx, st);
        fresh.lastFx = {
          id: Date.now(),
          kind: 'fall',
          victimRole: role,
          at: [nx, ny],
          byMate: false,
          prevPosA: role === 'A' ? [nx, ny] : prevPosA,
          prevPosB: role === 'B' ? [nx, ny] : prevPosB,
          prevRedOn: nextRed,
          prevBlueOn: nextBlue,
        };
        Object.assign(st, fresh);
        const who = role === 'A' ? '噴火龍' : '水箭龜';
        return {
          solved: false,
          hitTrap: true,
          message: `💥 ${who} 踏空虛幻橋面墜落！${st.floorTitle} 已重置！`,
        };
      }
      if (!canStandRole(mateRole, matePos[0], matePos[1], nextRed, nextBlue)) {
        const fIdx = st.floorIdx || 0;
        const fresh = buildPhaseBridgeFloorState(fIdx, st);
        fresh.lastFx = {
          id: Date.now(),
          kind: 'fall',
          victimRole: mateRole,
          at: [...matePos],
          byMate: true,
          prevPosA: role === 'A' ? [nx, ny] : prevPosA,
          prevPosB: role === 'B' ? [nx, ny] : prevPosB,
          prevRedOn: nextRed,
          prevBlueOn: nextBlue,
        };
        Object.assign(st, fresh);
        const killer = role === 'A' ? '噴火龍' : '水箭龜';
        const victim = role === 'A' ? '水箭龜' : '噴火龍';
        return {
          solved: false,
          hitTrap: true,
          message: `💥 ${killer} 關掉了隊友腳下的橋，${victim}墜落！${st.floorTitle} 已重置！`,
        };
      }

      if (role === 'A') st.posA = [nx, ny];
      else st.posB = [nx, ny];
      st.redOn = nextRed;
      st.blueOn = nextBlue;
      st.steps = (st.steps || 0) + 1;

      let gotKeyNow = false;
      if (!st.hasKey && st.keyPos && nx === st.keyPos[0] && ny === st.keyPos[1]) {
        st.hasKey = true;
        gotKeyNow = true;
      }
      st.lastFx = gotKeyNow
        ? { id: Date.now(), kind: 'key', role, at: [...st.keyPos] }
        : { id: Date.now(), kind: 'step', role };

      const cols = 'ABCDEF';
      const toggledTxt = role === 'A' ? `🔵藍橋${nextBlue ? '開' : '關'}` : `🔴紅橋${nextRed ? '開' : '關'}`;
      if (samePos(st.posA, goalPos) && samePos(st.posB, goalPos) && st.hasKey) {
        const curIdx = st.floorIdx || 0;
        if (curIdx + 1 < PHASE_BRIDGE_FLOORS.length) {
          const optLen = PHASE_BRIDGE_FLOORS[curIdx]?.optimalSteps || 99;
          st.stageClear = {
            nextFloorIdx: curIdx + 1,
            nextFloorTitle: PHASE_BRIDGE_FLOORS[curIdx + 1].title,
            readyA: false,
            readyB: false,
            praise: (st.steps || 0) <= optLen ? '🌟 最短步數神默契！' : '⛓️ 完美雙相共振！',
            at: Date.now(),
          };
          return {
            solved: false,
            stageCleared: true,
            message: '🎉 雙人同登樓梯！點擊「✋ 擊掌準備」開啟下一層！',
          };
        }
        return {
          solved: true,
          message: '🏆 相位神殿制霸！噴火龍與水箭龜聯手突破全部 3 層！',
        };
      }

      const whoIcon = role === 'A' ? '🔥 噴火龍' : '💧 水箭龜';
      return {
        solved: false,
        fx: gotKeyNow ? { kind: 'key', role, at: [...st.keyPos] } : { kind: 'step', role },
        message: `${whoIcon} 移至 ${cols[nx]}${ny + 1}｜${toggledTxt}${gotKeyNow ? '（🔑 取得聖火鑰匙！）' : ''}`,
      };
    }
  }

  if (st.type === 'gear-vault') {
    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const checkWin = () => {
      if (!samePos(st.pos, st.goal)) return null;
      if (st.keyPos && !st.hasKey) return null;
      if (st.socketPos && !samePos(st.corePos, st.socketPos)) return null;
      const curIdx = st.floorIdx || 0;
      if (curIdx + 1 < GEAR_VAULT_FLOORS.length) {
        const optLen = GEAR_VAULT_FLOORS[curIdx]?.optimalSteps || 99;
        st.stageClear = {
          nextFloorIdx: curIdx + 1,
          nextFloorTitle: GEAR_VAULT_FLOORS[curIdx + 1].title,
          readyA: false,
          readyB: false,
          praise: (st.steps || 0) <= optLen ? '🌟 最短步數鐘錶大師！' : '⚙️ 齒輪完美咬合過關！',
          at: Date.now(),
        };
        return {
          solved: false,
          stageCleared: true,
          message: '🎉 齒輪密室突破！跟隊友擊掌後點擊「✋ 擊掌準備」前往下一層！',
        };
      }
      return {
        solved: true,
        message: '🏆 鐘錶中樞全數貫通！齒輪怪與耿鬼聯手破解全部 3 層齒輪密室！',
      };
    };

    if (action === 'reset') {
      const fIdx = st.floorIdx || 0;
      const fresh = buildGearVaultFloorState(fIdx, st);
      Object.assign(st, fresh);
      return { solved: false, message: `↺ 已重置 ${st.floorTitle}！` };
    }

    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildGearVaultFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！一起開啟「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '耿鬼' : '齒輪怪';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }

    if (st.stageClear) {
      return { solved: false, message: '🎉 本層已突破！請點擊「✋ 擊掌準備」一起前往下一層！' };
    }

    if (action === 'rotate') {
      if (payload?.role && payload.role !== 'A') {
        return { error: '⚙️ 只有齒輪怪能操控齒輪旋轉！' };
      }
      const gi = Number(payload?.gearIdx);
      const dir = payload?.dir === 'ccw' ? -1 : 1;
      if (!Number.isInteger(gi) || gi < 0 || gi >= (st.gears || []).length) {
        return { error: '無效的齒輪編號' };
      }

      const decoupled = !!(st.clutchPos && (samePos(st.pos, st.clutchPos) || samePos(st.corePos, st.clutchPos)));
      const rotList = [];
      if (decoupled || !(st.meshes || []).length) {
        rotList.push({ idx: gi, dir });
      } else {
        const adj = st.gears.map(() => []);
        for (const [a, b] of st.meshes) {
          adj[a].push(b);
          adj[b].push(a);
        }
        const seenG = new Map([[gi, dir]]);
        const gq = [gi];
        while (gq.length) {
          const cur = gq.shift();
          const cdir = seenG.get(cur);
          for (const nb of adj[cur]) {
            if (!seenG.has(nb)) {
              seenG.set(nb, -cdir);
              gq.push(nb);
            }
          }
        }
        for (const [idx, d] of seenG.entries()) rotList.push({ idx, dir: d });
      }

      for (const { idx, dir: d } of rotList) {
        st.gearAngles[idx] = (st.gearAngles[idx] || 0) + d;
        st.pos = rotateCoordInGear(st.pos[0], st.pos[1], st.gears[idx], d);
        if (st.keyPos && !st.hasKey) {
          st.keyPos = rotateCoordInGear(st.keyPos[0], st.keyPos[1], st.gears[idx], d);
        }
        if (st.corePos) {
          st.corePos = rotateCoordInGear(st.corePos[0], st.corePos[1], st.gears[idx], d);
        }
      }

      st.grid = computeGearVaultLiveGrid(st.baseGrid, st.gears, st.gearAngles);
      st.clutchActive = !!(st.clutchPos && (samePos(st.pos, st.clutchPos) || samePos(st.corePos, st.clutchPos)));
      st.steps = (st.steps || 0) + 1;
      st.rotations = (st.rotations || 0) + 1;
      st.lastRotated = rotList.map((r) => ({ idx: r.idx, dir: r.dir }));

      const win = checkWin();
      if (win) return win;

      const gName = st.gears[gi].label;
      const dirTxt = dir === 1 ? '↻ 順時針' : '↺ 逆時針';
      const meshNote =
        rotList.length > 1
          ? `（咬合連動 ${rotList.length} 輪！）`
          : decoupled && (st.meshes || []).length
            ? '（🔩 離合器脫鉤・單獨旋轉！）'
            : '';
      return {
        solved: false,
        rotated: true,
        message: `⚙️ 齒輪怪將「${gName}」${dirTxt}轉 90°${meshNote}`,
      };
    }

    if (action === 'move') {
      if (payload?.role && payload.role !== 'B') {
        return { error: '👻 只有耿鬼能在密室通道中移動！' };
      }
      const dir = payload?.dir;
      const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      if (!dirs[dir]) return { error: '無效移動方向' };
      const [dx, dy] = dirs[dir];
      const N = st.gridSize || st.grid.length || 5;
      const nx = st.pos[0] + dx;
      const ny = st.pos[1] + dy;
      if (nx < 0 || nx >= N || ny < 0 || ny >= N) {
        return { error: '🧱 已抵達密室邊界！' };
      }
      const ch = st.grid[ny][nx];
      if (ch === '#') return { error: '🧱 前方是石牆，請齒輪怪轉動齒輪開路！' };
      if (ch === '~') return { error: '🕳️ 前方是機械深淵，需乘齒輪跨越！' };

      let pushedCore = false;
      let dockedCoreNow = false;
      if (st.corePos && st.corePos[0] === nx && st.corePos[1] === ny) {
        const cx = nx + dx;
        const cy = ny + dy;
        if (cx < 0 || cx >= N || cy < 0 || cy >= N) {
          return { error: '💠 能量核已頂到邊界，推不動！' };
        }
        const cch = st.grid[cy][cx];
        if (cch === '#' || cch === '~') {
          return { error: '💠 能量核後方受阻，請先轉動齒輪對齊通道！' };
        }
        st.corePos = [cx, cy];
        pushedCore = true;
        if (st.socketPos && samePos(st.corePos, st.socketPos)) {
          dockedCoreNow = true;
        }
      }

      st.pos = [nx, ny];
      st.steps = (st.steps || 0) + 1;
      st.lastRotated = [];

      let gotKeyNow = false;
      if (st.keyPos && !st.hasKey && samePos(st.pos, st.keyPos)) {
        st.hasKey = true;
        gotKeyNow = true;
      }

      const prevClutch = !!st.clutchActive;
      st.clutchActive = !!(st.clutchPos && (samePos(st.pos, st.clutchPos) || samePos(st.corePos, st.clutchPos)));
      const clutchMsg = !prevClutch && st.clutchActive
        ? '（🔩 踩下離合器！齒輪已脫鉤可單獨旋轉）'
        : prevClutch && !st.clutchActive
          ? '（⚙️ 離開離合器，齒輪恢復咬合）'
          : '';

      const win = checkWin();
      if (win) return win;

      const cols = 'ABCDEF';
      const extras = [
        gotKeyNow ? '🔑 取得鑰匙！' : '',
        dockedCoreNow ? '💠 能量核成功入槽！終點已解鎖！' : pushedCore ? '💠 推動能量核' : '',
        clutchMsg,
      ].filter(Boolean).join(' ');
      return {
        solved: false,
        message: `👻 耿鬼移至 ${cols[nx]}${ny + 1}${extras ? '｜' + extras : ''}`,
      };
    }
  }

  if (st.type === 'prism-relay') {
    if (action === 'reset') {
      const fIdx = st.floorIdx || 0;
      const fresh = buildPrismRelayFloorState(fIdx, st);
      Object.assign(st, fresh);
      return { solved: false, message: `↺ 已重置 ${st.floorTitle} 鏡面！` };
    }
    if (action === 'readyNext') {
      if (!st.stageClear) return { error: '目前不在過關慶祝階段' };
      if (payload?.previewAll) {
        st.stageClear.readyA = true;
        st.stageClear.readyB = true;
      } else if (payload?.role === 'B') {
        st.stageClear.readyB = true;
      } else {
        st.stageClear.readyA = true;
      }
      if (st.stageClear.readyA && st.stageClear.readyB) {
        const nextState = buildPrismRelayFloorState(st.stageClear.nextFloorIdx, st);
        Object.assign(st, nextState);
        return {
          solved: false,
          floorCleared: true,
          message: `✋✨ 雙人擊掌完成！開啟「${st.floorTitle}」！`,
        };
      }
      const actorName = payload?.role === 'B' ? '電龍' : '雷丘';
      return {
        solved: false,
        stageReady: true,
        message: `✋ ${actorName} 已擊掌就緒 (1/2)，等待隊友擊掌開門！`,
      };
    }
    if (st.stageClear) {
      return { solved: false, message: '🎉 本層光路全亮！請點擊「✋ 擊掌準備」前往下一層！' };
    }
    const role = payload?.role === 'B' ? 'B' : 'A';
    const f = PRISM_RELAY_FLOORS[st.floorIdx || 0];
    if (action !== 'toggleMirror') return { error: '不支援的光纖陣操作' };
    const idx = payload?.mirrorIdx;
    const arr = role === 'A' ? st.mirrorsA : st.mirrorsB;
    const coords = role === 'A' ? st.mirrorCoordsA : st.mirrorCoordsB;
    if (!Number.isInteger(idx) || idx < 0 || idx >= arr.length) {
      return { error: '無效的鏡面編號' };
    }
    arr[idx] = (arr[idx] + 1) % 3;
    st.steps += 1;

    const trace = tracePrismRelayBeams(f, st.mirrorsA, st.mirrorsB);
    st.segsA = trace.segsA;
    st.segsB = trace.segsB;
    st.portFlows = trace.portFlows;
    st.gemsA = trace.gemsA;
    st.gemsB = trace.gemsB;

    if (trace.allLit) {
      const curIdx = st.floorIdx || 0;
      if (curIdx + 1 < PRISM_RELAY_FLOORS.length) {
        st.stageClear = {
          nextFloorIdx: curIdx + 1,
          nextFloorTitle: PRISM_RELAY_FLOORS[curIdx + 1].title,
          readyA: false,
          readyB: false,
          praise: '🔦 跨室光路完美共鳴！',
          at: Date.now(),
        };
        return {
          solved: false,
          stageCleared: true,
          message: '🎉 全部寶石同時點亮！跟隊友擊掌後點擊「✋ 擊掌準備」開啟下一層！',
        };
      }
      return {
        solved: true,
        message: '🏆 雙色合光完成！雷丘與電龍聯手貫通全部 3 層雙室光纖陣！',
      };
    }

    const [mx, my] = coords[idx];
    const symbol = ['直通', '╱', '╲'][arr[idx]];
    return { solved: false, message: `${'ABCDEF'[mx]}${my + 1} 鏡面 →「${symbol}」` };
  }

  return { error: '不支援的小遊戲操作' };
}

module.exports = {
  isFloorGame:type=>floorGames.has(type),
  createMinigameState,
  getClientMinigameState,
  getMinigameVariantCount,
  getMinigameAnswerSummary,
  syncRuntimeCluesForCard,
  handleMinigameAction,
};
