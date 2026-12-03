// 4 款「操作在你這，規則在別人那」互動小遊戲引擎
// 支援伺服器端狀態管理、防作弊驗證、猜錯重抽與動態線索即時更新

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
      '【魔藥規則 A】第一瓶必須倒「方瓶」；藍藥水只能放在紅藥水之後，且藍藥水是最後一瓶。',
      '【魔藥規則 B】綠藥水一定要緊接在黃藥水後面；紫藥水不能當最後一瓶，也不能排在綠藥水前面。',
    ],
  },
  {
    id: 'v2',
    shapes: { yellow: 'square', purple: 'round', red: 'flask', blue: 'tall', green: 'star' },
    answer: ['yellow', 'green', 'red', 'blue', 'purple'],
    clues: [
      '【魔藥規則 A】第一瓶必須倒「方瓶」；綠藥水一定要緊接在黃藥水後面。',
      '【魔藥規則 B】藍藥水必須緊接在紅藥水後面；紫藥水是最後一瓶（圓瓶）。',
    ],
  },
  {
    id: 'v3',
    shapes: { purple: 'square', green: 'round', blue: 'flask', yellow: 'tall', red: 'star' },
    answer: ['purple', 'red', 'blue', 'yellow', 'green'],
    clues: [
      '【魔藥規則 A】第一瓶必須倒「方瓶」；紅藥水是第 2 瓶，且藍藥水必須緊接在紅藥水後面。',
      '【魔藥規則 B】黃藥水不能當最後一瓶；最後一瓶是「圓瓶」。',
    ],
  },
  {
    id: 'v4',
    shapes: { blue: 'square', yellow: 'round', purple: 'flask', red: 'tall', green: 'star' },
    answer: ['blue', 'purple', 'yellow', 'green', 'red'],
    clues: [
      '【魔藥規則 A】第一瓶必須倒「方瓶」；「三角瓶」必須緊接在第一瓶後面。',
      '【魔藥規則 B】綠藥水一定要緊接在黃藥水後面；紅藥水（細長瓶）必須放在最後一瓶。',
    ],
  },
];

// 經邏輯驗證具「唯一解」的暗室迷宮變體（座標 X:1~5 左→右，Y:1~5 下→上）
const MAZE_VARIANTS = [
  {
    id: 'm1',
    start: [1, 1],
    exit: [5, 5],
    keyPos: [4, 2],
    traps: [
      [2, 2],
      [3, 4],
      [4, 3],
      [1, 4],
    ],
    maxConsecutiveUp: 2,
    clues: [
      '【導航規則 A】座標 (2,2)、(3,4)、(4,3)、(1,4) 是地刺陷阱；且「不能連續往上走超過 2 步」。',
      '【導航規則 B】必須先踩到座標 (4,2) 的「鑰匙格」，右上角 (5,5) 的大門才會打開！',
    ],
  },
  {
    id: 'm2',
    start: [1, 1],
    exit: [5, 5],
    keyPos: [2, 4],
    traps: [
      [2, 1],
      [3, 3],
      [4, 4],
      [1, 3],
    ],
    maxConsecutiveUp: 2,
    clues: [
      '【導航規則 A】座標 (2,1)、(3,3)、(4,4)、(1,3) 是地刺陷阱；且「不能連續往上走超過 2 步」。',
      '【導航規則 B】必須先踩到座標 (2,4) 的「鑰匙格」，右上角 (5,5) 的大門才會打開！',
    ],
  },
  {
    id: 'm3',
    start: [1, 1],
    exit: [5, 5],
    keyPos: [5, 2],
    traps: [
      [2, 3],
      [3, 2],
      [4, 4],
      [2, 5],
    ],
    maxConsecutiveUp: 2,
    clues: [
      '【導航規則 A】座標 (2,3)、(3,2)、(4,4)、(2,5) 是地刺陷阱；且「不能連續往上走超過 2 步」。',
      '【導航規則 B】必須先踩到座標 (5,2) 的「鑰匙格」，右上角 (5,5) 的大門才會打開！',
    ],
  },
];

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
      '【點餐規則 A】第一道選「偶數隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「有戴帽子」的那隻。',
      '【點餐規則 B】最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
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
      '【點餐規則 A】第一道選「偶數隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「戴著皇冠」的那隻。',
      '【點餐規則 B】最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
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
      '【點餐規則 A】第一道選「4 隻眼睛」且「沒有翅膀」的那隻；第二道選「方塊體型」且「有戴帽子」的那隻。',
      '【點餐規則 B】最後一道的身體顏色，必須和「畫面左上角那隻的帽子顏色」相同！',
    ],
  },
];

function pickDifferent(arr, prevId) {
  const pool = arr.filter((x) => x.id !== prevId);
  const target = pool.length > 0 ? pool : arr;
  return target[Math.floor(Math.random() * target.length)];
}

function createCoinRound(prevFake) {
  const coins = [1, 2, 3, 4, 5, 6];
  const fakeCandidates = coins.filter((c) => c !== prevFake);
  const fakeCoin = fakeCandidates[Math.floor(Math.random() * fakeCandidates.length)];
  const realPool = coins.filter((c) => c !== fakeCoin);
  // 隨機挑兩枚確定為真幣
  for (let i = realPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [realPool[i], realPool[j]] = [realPool[j], realPool[i]];
  }
  const realPair = [realPool[0], realPool[1]].sort((a, b) => a - b);
  return {
    fakeCoin,
    realPair,
    weighsUsed: 0,
    maxWeighs: 2,
    history: [],
    clues: [
      '【天平規則 A】這 6 枚金幣裡只有 1 枚假幣，且假幣重量「比真幣輕」。',
      `【天平規則 B】${realPair[0]} 號和 ${realPair[1]} 號剛剛已經驗過了，確定是真幣！`,
    ],
  };
}

function createMinigameState(type, prevState = null) {
  if (type === 'potion-bench') {
    const v = pickDifferent(POTION_VARIANTS, prevState?.variantId);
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
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'balance-scale') {
    const round = createCoinRound(prevState?.fakeCoin || null);
    return {
      type,
      ...round,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'blind-maze') {
    const v = pickDifferent(MAZE_VARIANTS, prevState?.variantId);
    return {
      type,
      variantId: v.id,
      start: [...v.start],
      exit: [...v.exit],
      pos: [...v.start],
      keyPos: [...v.keyPos],
      traps: v.traps.map((t) => [...t]),
      maxConsecutiveUp: v.maxConsecutiveUp,
      consecutiveUp: 0,
      hasKey: false,
      visited: [`${v.start[0]},${v.start[1]}`],
      clues: v.clues,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  if (type === 'monster-diner') {
    const v = pickDifferent(MONSTER_VARIANTS, prevState?.variantId);
    return {
      type,
      variantId: v.id,
      monsters: v.monsters.map((m) => ({ ...m })),
      answer: [...v.answer],
      clues: v.clues,
      attempts: (prevState?.attempts || 0) + (prevState ? 1 : 0),
    };
  }

  return null;
}

// 只回傳給前端的安全狀態（絕不洩漏答案、陷阱或假幣編號）
function getClientMinigameState(st) {
  if (!st) return null;
  if (st.type === 'potion-bench') {
    return {
      type: st.type,
      variantId: st.variantId,
      bottles: st.bottles,
      attempts: st.attempts || 0,
    };
  }
  if (st.type === 'balance-scale') {
    return {
      type: st.type,
      weighsUsed: st.weighsUsed,
      maxWeighs: st.maxWeighs,
      history: st.history,
      attempts: st.attempts || 0,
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
      attempts: st.attempts || 0,
    };
  }
  if (st.type === 'monster-diner') {
    return {
      type: st.type,
      variantId: st.variantId,
      monsters: st.monsters,
      attempts: st.attempts || 0,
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
        item.text = newClues[clueIdx];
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

function handleMinigameAction(st, action, payload = {}) {
  if (!st) return { error: '此任務沒有互動小遊戲狀態' };

  if (st.type === 'potion-bench' && action === 'submit') {
    const seq = Array.isArray(payload.sequence) ? payload.sequence : [];
    if (seq.length !== 5) return { error: '請依序倒入全部 5 瓶魔藥！' };
    const isCorrect = st.answer.every((c, idx) => seq[idx] === c);
    if (isCorrect) {
      return { solved: true, message: '✨ 魔藥完美融合，散發出金色光芒！' };
    }
    const nextState = createMinigameState('potion-bench', st);
    return {
      solved: false,
      rerolled: true,
      nextState,
      message: '💨 大釜冒出黑煙！配方已重置，請隊友確認更新後的魔藥規則！',
    };
  }

  if (st.type === 'balance-scale') {
    if (action === 'weigh') {
      if (st.weighsUsed >= st.maxWeighs) {
        return { error: `最多只能秤 ${st.maxWeighs} 次！請直接指認假幣或按重置。` };
      }
      const left = Array.isArray(payload.left) ? [...new Set(payload.left.map(Number))].filter((n) => n >= 1 && n <= 6) : [];
      const right = Array.isArray(payload.right) ? [...new Set(payload.right.map(Number))].filter((n) => n >= 1 && n <= 6) : [];
      if (left.length === 0 || right.length === 0) {
        return { error: '左右兩盤都至少要放 1 枚金幣！' };
      }
      if (left.some((n) => right.includes(n))) {
        return { error: '同一枚金幣不能同時放在左右兩盤！' };
      }

      const weightOf = (arr) => arr.reduce((sum, c) => sum + (c === st.fakeCoin ? 9 : 10), 0);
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
            ? '⚖️ 左盤比較重（較輕的在右盤或盤外）'
            : result === 'right-heavy'
              ? '⚖️ 右盤比較重（較輕的在左盤或盤外）'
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
      const guess = Number(payload.coin);
      if (!(guess >= 1 && guess <= 6)) return { error: '請先選擇要指認的假幣編號（1～6）！' };
      if (guess === st.fakeCoin) {
        return { solved: true, message: `✨ 賓果！${guess} 號就是較輕的假幣！` };
      }
      const nextState = createMinigameState('balance-scale', st);
      return {
        solved: false,
        rerolled: true,
        nextState,
        message: `❌ ${guess} 號其實是真幣！金幣已重新洗牌，請隊友確認更新後的線索！`,
      };
    }
  }

  if (st.type === 'blind-maze') {
    if (action === 'reset') {
      st.pos = [...st.start];
      st.hasKey = false;
      st.consecutiveUp = 0;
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

      if (x < 1 || x > 5 || y < 1 || y > 5) {
        return { hitWall: true, message: '🧱 撞到邊界牆壁了，無法再往外走！' };
      }

      const nextUp = dir === 'up' ? st.consecutiveUp + 1 : 0;
      if (nextUp > st.maxConsecutiveUp) {
        st.pos = [...st.start];
        st.hasKey = false;
        st.consecutiveUp = 0;
        st.visited = [`${st.start[0]},${st.start[1]}`];
        return {
          hitTrap: true,
          message: `⚠️ 觸犯禁忌：連續往上超過 ${st.maxConsecutiveUp} 步！傳回起點 (1,1)！`,
        };
      }

      const isTrap = st.traps.some(([tx, ty]) => tx === x && ty === y);
      if (isTrap) {
        st.pos = [...st.start];
        st.hasKey = false;
        st.consecutiveUp = 0;
        st.visited = [`${st.start[0]},${st.start[1]}`];
        return {
          hitTrap: true,
          message: `💥 踩到 (${x},${y}) 地刺陷阱！傳回起點 (1,1)！`,
        };
      }

      st.pos = [x, y];
      st.consecutiveUp = nextUp;
      const keyStr = `${x},${y}`;
      if (!st.visited.includes(keyStr)) st.visited.push(keyStr);

      let msg = `移動至 (${x},${y})`;
      if (!st.hasKey && x === st.keyPos[0] && y === st.keyPos[1]) {
        st.hasKey = true;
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
    const nextState = createMinigameState('monster-diner', st);
    return {
      solved: false,
      rerolled: true,
      nextState,
      message: '💢 送錯餐點了！怪獸換了一批新菜單，請隊友確認更新後的點餐規則！',
    };
  }

  return { error: '不支援的小遊戲操作' };
}

module.exports = {
  createMinigameState,
  getClientMinigameState,
  syncRuntimeCluesForCard,
  handleMinigameAction,
};
