const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const planGames = new Set(['moving-day','borrow-floor','sleepy-dog','spray-studio']);
const crypto = require('crypto');
const QRCode = require('qrcode');
const { registerSimulator } = require('./simulator');
const { partyRound } = require('./party-round');
const relay = require('./live-relay');
const stream = require('./room-stream');
const traffic = require('./room-traffic');
const {
  isFloorGame,
  createMinigameState,
  getClientMinigameState,
  getMinigameVariantCount,
  getMinigameAnswerSummary,
  syncRuntimeCluesForCard,
  handleMinigameAction,
} = require('./minigames');

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server);

const {
  POKEMON_DECK_ID, DEVELOPMENT_DECK_ID, preparePokemonCards, getDevelopmentMissions, getDevelopmentSelection,
} = require('./pokemon-deck');
// --dev-cards 只保留本機測試站的預設埠。開發牌組由教師驗證控管。
const PORT = process.env.PORT || (process.argv.includes('--dev-cards') ? 3222 : 3000);
const monthly = require('./monthly-traffic').install(server, io, PORT);
const PUZZLES_DIR = path.join(__dirname, 'puzzles');

// One opaque, signed browser handle per site. The GM token and PIN never go
// into the persistent cookie. Projector and GM grants are stored separately.
const recoveryLifetime = 24 * 60 * 60 * 1000;
const recoverySecret = crypto.randomBytes(32);
const recoveries = new Map();
const deviceCookie = 'gm_device_' + PORT;
function signDevice(id) {
  return crypto.createHmac('sha256', recoverySecret).update(id).digest('hex');
}
function readDevice(headers) {
  const cookie = (headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(deviceCookie + '='));
  const value = cookie?.slice(deviceCookie.length + 1);
  if (!value || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value)) return;
  const [id, signature] = value.split('.');
  if (crypto.timingSafeEqual(Buffer.from(signDevice(id)), Buffer.from(signature))) return id;
}
function rememberHost(socket, room) {
  const id = socket.hostDevice;
  if (!id || !room.gmMode || room.deck.isDevelopmentDeck) return;
  recoveries.set(id, { roomId: room.id, hostId: room.hostId, until: Date.now() + recoveryLifetime });
}
function rememberedRoom(id) {
  const grant = recoveries.get(id);
  if (!grant) return;
  const room = rooms.get(grant.roomId);
  if (grant.until > Date.now() && room?.hostId === grant.hostId && room.gmMode) return room;
  recoveries.delete(id);
}

const assets = require('./public-assets');
app.use(assets.middleware);

// 主持人專屬入口路由（與玩家入口 / 分離）
app.get(['/gm', '/sim/play'], (req, res, next) => {
  if (req.path === '/sim/play') res.set('Content-Security-Policy', "frame-ancestors 'self'");
  else {
    const id = readDevice(req.headers) || crypto.randomBytes(32).toString('hex');
    res.set('Cache-Control','no-store');
    res.cookie(deviceCookie, id + '.' + signDevice(id), {
      httpOnly: true, sameSite: 'lax', maxAge: recoveryLifetime, path: '/',
      secure: req.secure || req.get('x-forwarded-proto') === 'https',
    });
  }
  next();
}, assets.page('index.html'));

// 內建 QR Code SVG 生成端點（免外部 CDN，現場連線與 Render 皆穩定可用）
app.get('/api/qrcode', async (req, res) => {
  const text = String(req.query.text || '').trim();
  if (!text || text.length > 500) {
    return res.status(400).send('Invalid QR text');
  }
  try {
    const svg = await QRCode.toString(text, {
      type: 'svg',
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(svg);
  } catch (err) {
    res.status(500).send('QR generation failed');
  }
});

// 正規化劇本：支援 'puzzle'（傳統一卡一題）與 'badge'（角色識別證多卡對應多任務）
function normalizeDeck(rawDeck) {
  const deckMode = rawDeck.deckMode === 'badge' ? 'badge' : 'puzzle';

  if (deckMode === 'badge') {
    const cards = rawDeck.cards.map((c) => ({
      ...c,
      title: c.character || c.title || c.code,
      character: c.character || c.title || c.code,
      trait: c.trait || '',
      props: Array.isArray(c.props) ? c.props : [],
      propImages: Array.isArray(c.propImages) ? c.propImages : [],
      notes: Array.isArray(c.notes) ? c.notes : [],
      mission: c.mission
        ? {
            ...c.mission,
            verifyType: c.mission.verifyType || 'text',
            minuteStep: c.mission.minuteStep || 1,
            tool: c.mission.tool || null,
            answers: Array.isArray(c.mission.answers) ? c.mission.answers : [],
            hint: c.mission.hint || '',
            onSolveNotice: c.mission.onSolveNotice || '',
          }
        : null,
    }));

    return {
      ...rawDeck,
      deckMode: 'badge',
      maxSharedSlots: rawDeck.maxSharedSlots || 3,
      missionCount: cards.filter((c) => c.mission).length,
      cards,
    };
  }

  const legacyRequiredMap = new Map();
  for (const card of rawDeck.cards) {
    if (Array.isArray(card.clues)) {
      for (const cl of card.clues) {
        if (cl && cl.targetCode && cl.text) {
          if (!legacyRequiredMap.has(cl.targetCode)) {
            legacyRequiredMap.set(cl.targetCode, []);
          }
          legacyRequiredMap.get(cl.targetCode).push(cl.text);
        }
      }
    }
  }

  const cards = rawDeck.cards.map((c) => {
    let requiredClues = [];
    if (Array.isArray(c.requiredClues)) {
      requiredClues = c.requiredClues.filter((t) => typeof t === 'string' && t.trim());
    } else if (typeof c.requiredClues === 'string' && c.requiredClues.trim()) {
      requiredClues = [c.requiredClues.trim()];
    } else if (legacyRequiredMap.has(c.code)) {
      requiredClues = legacyRequiredMap.get(c.code);
    }

    return {
      ...c,
      type: c.type || 'text',
      verifyType: c.verifyType || 'text',
      minuteStep: c.minuteStep || 1,
      tool: c.tool || null,
      minigame: c.minigame || null,
      fixedRole: c.fixedRole || null,
      fixedClues: Array.isArray(c.fixedClues) ? c.fixedClues : null,
      story: c.story || '',
      detailRule: c.detailRule || '',
      wrongPolicy: c.wrongPolicy || null,
      maxRetries: typeof c.maxRetries === 'number' ? c.maxRetries : undefined,
      wrongCooldownMs: typeof c.wrongCooldownMs === 'number' ? c.wrongCooldownMs : 1800,
      requiredClues,
    };
  });

  return {
    ...rawDeck,
    deckMode: 'puzzle',
    candidateRoles: Array.isArray(rawDeck.candidateRoles) ? rawDeck.candidateRoles : [],
    maxSharedSlots: rawDeck.maxSharedSlots || 3,
    missionCount: new Set(cards.filter(c => c.type !== 'clue-only').map(c => c.linkedGroup || c.code)).size,
    cards,
  };
}

// 讀取 puzzles 資料夾內所有 JSON 劇本
function loadDecks({ development = false } = {}) {
  if (!fs.existsSync(PUZZLES_DIR)) return [];
  const files = fs.readdirSync(PUZZLES_DIR).filter((f) => f.endsWith('.json'));
  const decks = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(PUZZLES_DIR, file), 'utf-8');
      const data = JSON.parse(raw);
      if (!data.deckId || !Array.isArray(data.cards) || data.deckId === DEVELOPMENT_DECK_ID) continue;
      if (development && data.deckId !== POKEMON_DECK_ID) continue;
      if (data.deckId === POKEMON_DECK_ID) {
        const prepared = preparePokemonCards(data.cards);
        data.cards = development ? prepared.development : prepared.official;
        if (development) {
          data.deckId = DEVELOPMENT_DECK_ID;
          data.title += '｜開發測試';
          data.isDevelopmentDeck = true;
        }
      }
      decks.push(normalizeDeck(data));
    } catch (err) {
      console.error(`讀取劇本失敗 (${file}):`, err.message);
    }
  }
  return decks;
}

function getDeckSummaries() {
  return loadDecks()
    .filter((d) => !d.hidden)
    .map((d) => ({
      deckId: d.deckId,
      deckMode: d.deckMode || 'puzzle',
      title: d.title,
      description: d.description || '',
      cardCount: d.cards.length,
      missionCount: d.missionCount,
      maxSharedSlots: d.maxSharedSlots || 3,
    }))
    .sort((a, b) => (a.deckId === 'oz-fairytale' ? -1 : b.deckId === 'oz-fairytale' ? 1 : 0));
}

function getDeckById(deckId) {
  return loadDecks({ development: deckId === DEVELOPMENT_DECK_ID }).find((d) => d.deckId === deckId) || null;
}

// 取得劇本清單 API（供大廳下拉選單使用）
app.get('/api/decks', (req, res) => {
  res.json(getDeckSummaries());
});

// 取得程式碼最新更新日期時間（優先取 git 最新 commit 時間與核心檔案最後修改時間之較新者）
app.get('/api/version', (req, res) => {
  const watchFiles = [
    path.join(__dirname, 'server.js'),
    path.join(__dirname, 'public', 'app.js'),
    path.join(__dirname, 'public', 'index.html'),
    path.join(__dirname, 'public', 'style.css'),
    path.join(__dirname, 'puzzles', 'oz-fairytale.json'),
  ];
  let latestMs = 0;
  for (const fp of watchFiles) {
    try {
      const stat = fs.statSync(fp);
      if (stat.mtimeMs > latestMs) latestMs = stat.mtimeMs;
    } catch {}
  }
  const dt = new Date(latestMs || Date.now());
  const formatted = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(dt)
    .replace(/\//g, '-');
  res.json({ updatedAt: dt.toISOString(), displayTime: formatted });
});

// 完整牌庫、開發列表與試玩由教師工作室共用同一套驗證。一般開房只取摘要。
app.use('/api/gm', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  requireSimKey(req, res, next);
});
app.get('/api/gm/deck/:deckId', (req, res) => {
  const deck = getDeckById(req.params.deckId);
  if (!deck) return res.status(404).json({ error: '找不到指定的劇本' });
  if (deck.isDevelopmentDeck) {
    const missions = getDevelopmentMissions(deck.cards);
    if (req.query.all === '1') {
      const byCode = new Map(deck.cards.map(card => [card.code, card]));
      const cards = missions.flatMap(mission => mission.cardCodes.map(code => byCode.get(code)));
      return res.json({ ...deck, cards });
    }
    const mission = missions.find(item => item.code === req.query.cardCode);
    if (!mission) return res.status(404).json({ error: '找不到可預覽的開發任務' });
    return res.json({ ...deck, cards: deck.cards.filter((card) => mission.cardCodes.includes(card.code)) });
  }
  res.json(deck);
});

app.get('/api/gm/development-cards', (req, res) => {
  const deck = getDeckById(DEVELOPMENT_DECK_ID);
  res.json({ enabled: !!deck, deckId: deck?.deckId || null, missions: deck ? getDevelopmentMissions(deck.cards) : [] });
});

// 教師工作室：預覽小遊戲真題庫引擎（支援切換變體、重置與執行真實操作）
const { PreviewStore, sweepEmptyRooms } = require('./runtime-store');
const exchange = require('./clue-exchange');
const gmPreviewStore = new PreviewStore();

function runMissionAction(state, action, payload) {
  if (typeof action !== 'string' || (payload != null && typeof payload !== 'object')) {
    return { error: '操作格式有誤，請重新操作。' };
  }
  try {
    return handleMinigameAction(state, action, payload ?? {});
  } catch (err) {
    // Don't include answers, player input, room identifiers or session keys.
    const operation = /^[a-zA-Z0-9_-]{1,40}$/.test(action) ? action : 'unknown';
    console.error('[mission]', new Date().toISOString(), state.type, state.floorIdx ?? state.variantId,
      operation, err.name, err.stack?.split('\n')[1]?.trim());
    return { error: '這次操作未完成，請重新開啟關卡。' };
  }
}

app.post('/api/gm/preview-minigame', (req, res) => {
  const { sessionKey, type, mode = 'init', variantIndex = 0, action, payload } = req.body || {};
  // Both teacher panes share one board, but each receives its own player's view.
  const views = state => req.body?.paired === true
    ? { sides: { A: getClientMinigameState(state, 'A'), B: getClientMinigameState(state, 'B') } }
    : { clientState: getClientMinigameState(state) };
  if (!sessionKey || typeof sessionKey !== 'string' || sessionKey.length > 160) {
    return res.status(400).json({ error: '預覽代碼有誤' });
  }
  if (mode === 'release' && /^[a-f0-9]{32}$/.test(sessionKey)) {
    gmPreviewStore.release(sessionKey);
    return res.json({ ok: true });
  }
  if (!type || typeof type !== 'string') return res.status(400).json({ error: '缺少關卡類型' });

  const count = getMinigameVariantCount(type);
  if (!count) return res.status(400).json({ error: '不支援的小遊戲類型' });
  const index = Number.isSafeInteger(Number(variantIndex)) ? Number(variantIndex) : 0;
  const normIdx = type === 'water-jugs' && mode === 'init'
    ? Math.floor(Math.random() * count)
    : ((index % count) + count) % count;

  const group = sessionKey.split('_', 1)[0];
  const initializing = ['init', 'reset', 'switch', 'resume'].includes(mode);
  const cards = gmPreviewStore.open(group, initializing);
  let entry = cards?.get(sessionKey);
  if (entry && entry.state.type !== type) entry = null;
  // A lost HTTP response must not cost a second shot. Only the most recent
  // shot on the current board can be recovered, never replay the action.
  if (mode === 'recover-shot' && type === 'laser-array') {
    if (!entry?.lastShot || entry.lastShot.id !== req.body.shotId) {
      return res.json({ ok: false, error: '未找到這次試射結果，請確認連線後再試。' });
    }
    return res.json(entry.lastShot.response);
  }
  if (initializing) {
    const restored = mode === 'resume' && !!entry;
    if (!restored) {
      if (!cards.has(sessionKey) && cards.size >= gmPreviewStore.maxCards) {
        return res.status(409).json({ error: '此預覽已達卡片上限，請重開預覽。' });
      }
      const prior = planGames.has(type) && mode !== 'init' ? entry?.state : null;
      const st = createMinigameState(type, prior, { variantIndex: normIdx });
      if (!st) return res.status(400).json({ error: '不支援的小遊戲類型' });
      entry = { state: st, variantIndex: normIdx, variantCount: count, solved: false };
      cards.set(sessionKey, entry);
    }
    return res.json({
      ok: true, restored, solved: entry.solved,
      ...views(entry.state),
      clues: entry.state.clues || [],
      answerSummary: getMinigameAnswerSummary(entry.state),
      variantIndex: entry.variantIndex,
      variantCount: entry.variantCount,
    });
  }

  if (mode === 'action') {
    if (!entry) return res.json({ ok: false, error: '預覽已過期，請點「重置本卡」重新開始。' });
    if (entry.solved) return res.json({ ok: false, error: '本卡已過關，請先重置本卡。' });
    const result = runMissionAction(entry.state, action, payload);
    if (result.error) return res.json({ ok: false, error: result.error });
    entry.solved = !!result.solved;
    const nextPreviewState = (result.rerolled && result.nextState) ? result.nextState : result.replacedState;
    if (nextPreviewState) {
      entry.state = nextPreviewState;
      entry.variantIndex = result.variantIndex ?? (entry.variantIndex + 1) % count;
    }
    if (Number.isInteger(entry.state.floorIdx)) entry.variantIndex = entry.state.floorIdx;
    const response = {
      ok: true,
      solved: !!result.solved,
      floorCleared: !!result.floorCleared,
      rerolled: !!result.rerolled,
      wrongSubmit: !!result.wrongSubmit,
      hitTrap: !!result.hitTrap,
      hitWall: !!result.hitWall,
      conflictIds: result.conflictIds || [],
      conflictSide: result.conflictSide || null,
      message: result.message || '',
      ...views(entry.state),
      clues: entry.state.clues || [],
      answerSummary: getMinigameAnswerSummary(entry.state),
      variantIndex: entry.variantIndex,
      variantCount: entry.variantCount,
    };
    if (type === 'laser-array') {
      entry.lastShot = action === 'fire' && req.body.shotId ? { id: req.body.shotId, response } : null;
    }
    return res.json(response);
  }

  res.status(400).json({ error: '不支援的預覽模式' });
});

// 房間狀態儲存（記憶體內）
const rooms = new Map();
setInterval(() => {
  gmPreviewStore.sweep();
  sweepEmptyRooms(rooms, io.sockets.adapter.rooms);
  for (const room of rooms.values()) {
    if (relay.sweep(room)) broadcastRoomState(room,true);
  }
  for (const id of recoveries.keys()) rememberedRoom(id);
}, 5 * 60 * 1000).unref();
io.sockets.adapter.on('join-room', id => {
  const room = rooms.get(id);
  if (room) delete room.emptySince;
});

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 4; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(id) ? generateRoomId() : id;
}

function generateToken() {
  return crypto.randomBytes(12).toString('hex');
}

function generateGmPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 寬容答案正規化（全形轉半形、去空白、轉大寫）
function normalizeAnswer(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

function nowTimeStr() {
  return new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' });
}

function addSystemMessage(room, text) {
  room.chat.push({
    id: crypto.randomBytes(6).toString('hex'),
    type: 'system',
    sender: '系統',
    text,
    time: nowTimeStr(),
  });
  if (room.chat.length > 150) {
    room.chat.shift();
  }
}

function getActiveCards(room) {
  if (!room.deck) return [];
  const selectedSet = new Set(room.selectedCardCodes || []);
  return room.deck.cards.filter((c) => selectedSet.has(c.code));
}

// 取得本局所有「任務清單」（puzzle 模式為全部已選卡；badge 模式為有 mission 的識別證，依任務代號排序）
function getActiveMissions(room) {
  const activeCards = getActiveCards(room);
  if (!room.deck || room.deck.deckMode !== 'badge') {
    return activeCards
      .filter((c) => c.type !== 'clue-only')
      .map((c) => ({
      missionCode: c.code,
      cardCode: c.code,
      linkedGroup: c.linkedGroup,
      character: c.title || c.code,
      title: c.title || c.code,
      type: c.type || 'text',
      puzzle: c.puzzle,
      answers: c.answers || (c.answer ? [c.answer] : []),
      verifyType: c.verifyType || 'text',
      tool: c.tool || null,
      hint: c.hint || '',
      onSolveNotice: '',
    }));
  }

  return activeCards
    .filter((c) => c.mission)
    .map((c) => ({
      missionCode: c.mission.code,
      cardCode: c.code,
      character: c.character,
      title: c.mission.title || c.character,
      type: 'text',
      puzzle: c.mission.puzzle,
      answers: c.mission.answers || [],
      verifyType: c.mission.verifyType || 'text',
      tool: c.mission.tool || null,
      hint: c.mission.hint || '',
      onSolveNotice: c.mission.onSolveNotice || '',
    }))
    .sort((a, b) => a.missionCode.localeCompare(b.missionCode));
}

// 雙子／連動卡防同手發牌：確保同一 linkedGroup 的卡牌盡可能分給不同玩家，同時維持手牌數平均
function dealCodesSeparatingLinked(room, codes, players) {
  if (!Array.isArray(players) || players.length === 0) return;
  const linkedByCode = new Map();
  for (const c of room.deck?.cards || []) {
    if (c.linkedGroup) linkedByCode.set(c.code, c.linkedGroup);
  }
  const hasGroupInHand = (player, grp) =>
    grp ? player.hand.some((hc) => linkedByCode.get(hc) === grp) : false;

  // 先發帶有 linkedGroup 的雙子／連動卡（先發成對的卡，避免後面手牌滿了才擠到同一人）
  const linkedCodes = [];
  const otherCodes = [];
  for (const code of shuffle(codes)) {
    if (linkedByCode.has(code)) linkedCodes.push(code);
    else otherCodes.push(code);
  }
  // 依 linkedGroup 分組後隨機順序逐組發放
  const byGroup = new Map();
  for (const code of linkedCodes) {
    const grp = linkedByCode.get(code);
    if (!byGroup.has(grp)) byGroup.set(grp, []);
    byGroup.get(grp).push(code);
  }
  for (const grpCodes of shuffle([...byGroup.values()])) {
    for (const code of grpCodes) {
      const grp = linkedByCode.get(code);
      const sorted = shuffle(players).sort((a, b) => a.hand.length - b.hand.length);
      const diff = sorted.find((p) => !hasGroupInHand(p, grp));
      (diff || sorted[0]).hand.push(code);
    }
  }
  for (const code of otherCodes) {
    const sorted = shuffle(players).sort((a, b) => a.hand.length - b.hand.length);
    sorted[0].hand.push(code);
  }
}

function cluesForCard(card, state) {
  if (!Array.isArray(state?.clues)) return card.requiredClues || [];
  return state.clues.filter(clue => !clue?.forRole || clue.forRole === card.twinRole);
}

// 防斷鏈核心：開局或重發時，將每張已選卡牌的 0~3 條 requiredClues 動態分散掛載到「其他玩家、不同牌卡」上
function mountCluesForActiveCards(room, {redeal=false} = {}) {
  room.clueCalls = new Map();
  const activeCards = getActiveCards(room);
  const runtimeClues = {};
  const previous = redeal ? room.minigameStates : null;
  room.minigameStates = {};
  room.cardRoles = {};
  const allRoles =
    room.deck && Array.isArray(room.deck.candidateRoles) && room.deck.candidateRoles.length > 0
      ? room.deck.candidateRoles
      : [];
  const roleByName = new Map(allRoles.map((r) => [r.name, r]));
  const reservedNames = new Set();

  for (const c of activeCards) {
    runtimeClues[c.code] = [];
    const fixedName = c.fixedRole || c.fixedCharacter;
    if (fixedName) {
      const r = roleByName.get(fixedName) || { name: fixedName, trait: c.trait || '' };
      room.cardRoles[c.code] = { name: r.name, trait: r.trait || '' };
      reservedNames.add(r.name);
    }
    if (Array.isArray(c.fixedClues)) {
      for (const fc of c.fixedClues) {
        if (fc && fc.carrierRole) reservedNames.add(fc.carrierRole);
      }
    }
  }

  // 建立每張牌目前的持有人對照表（提前建立以利分配 fixedClues 角色）
  const ownerByCardPre = new Map();
  for (const p of room.players) {
    if (p.role === 'gm') continue;
    for (const code of p.hand) ownerByCardPre.set(code, p.id);
  }

  // 將 fixedClues 指定的攜帶角色（如伊布家族）優先指派給其他未綁定角色的卡片
  for (const c of activeCards) {
    if (!Array.isArray(c.fixedClues)) continue;
    const missionOwner = ownerByCardPre.get(c.code);
    for (const fc of c.fixedClues) {
      if (!fc || !fc.carrierRole) continue;
      const alreadyHas = Object.values(room.cardRoles).some((r) => r.name === fc.carrierRole);
      if (alreadyHas) continue;
      const unassigned = activeCards.filter((ac) => ac.code !== c.code && !room.cardRoles[ac.code]);
      const clueOnlyUnassigned = unassigned.filter((ac) => ac.type === 'clue-only');
      const basePool = clueOnlyUnassigned.length > 0 ? clueOnlyUnassigned : unassigned;
      const diffOwner = basePool.filter((ac) => ownerByCardPre.get(ac.code) !== missionOwner);
      const targetCard = (diffOwner.length > 0 ? diffOwner : basePool)[0];
      if (targetCard) {
        const roleObj = roleByName.get(fc.carrierRole) || { name: fc.carrierRole, trait: '' };
        room.cardRoles[targetCard.code] = { name: roleObj.name, trait: roleObj.trait || '' };
      }
    }
  }

  const remainingPool = shuffle(allRoles.filter((r) => !reservedNames.has(r.name)));
  let poolIdx = 0;
  const linkedMinigameStates = new Map();

  activeCards.forEach((c) => {
    if (!room.cardRoles[c.code] && remainingPool.length > 0) {
      const picked = remainingPool[poolIdx % remainingPool.length];
      poolIdx += 1;
      if (picked && picked.name) {
        room.cardRoles[c.code] = { name: picked.name, trait: picked.trait || '' };
      }
    }
    if (c.minigame) {
      if (c.linkedGroup && linkedMinigameStates.has(c.linkedGroup)) {
        room.minigameStates[c.code] = linkedMinigameStates.get(c.linkedGroup);
      } else {
        // Re-dealing hands within a game must not invalidate the two paper plans.
        const retained = planGames.has(c.minigame) && previous?.[c.code];
        const mgState = retained || createMinigameState(c.minigame, null, {
          wrongPolicy: c.wrongPolicy,
          maxRetries: c.maxRetries,
          answers: c.answers,
          digits: c.digits,
        });
        if (mgState) {
          room.minigameStates[c.code] = mgState;
          if (c.linkedGroup) linkedMinigameStates.set(c.linkedGroup, mgState);
        }
      }
    }
  });

  // 建立每張牌目前的持有人對照表
  const ownerByCard = new Map();
  for (const p of room.players) {
    if (p.role === 'gm') continue;
    for (const code of p.hand) {
      ownerByCard.set(code, p.id);
    }
  }

  const allCodes = activeCards.map((c) => c.code);
  // 先放固定詩句與雙卡線索，再讓一般線索優先分給負擔較輕的牌。
  const shuffledCards = shuffle(activeCards).sort((a,b) => (b.fixedClues?.length || 0) - (a.fixedClues?.length || 0));

  const cardByCode = new Map(activeCards.map((c) => [c.code, c]));
  const planRecipients = new Map();

  for (const card of shuffledCards) {
    if (Array.isArray(card.fixedClues) && card.fixedClues.length > 0) {
      // 自選小牌組可能缺少某些伊布。保留原詩章圖示，缺席者的詩句盡量拆給其他玩家。
      const carriers = card.fixedClues.map(fc => allCodes.includes(fc.carrierCode) ? fc.carrierCode :
        allCodes.find(code => fc.carrierRole && room.cardRoles[code]?.name === fc.carrierRole));
      const used = new Set([card.code, ...carriers.filter(Boolean)]);
      const owners = new Set([...used].map(code => ownerByCard.get(code)));
      card.fixedClues.forEach((fc, idx) => {
        let chosenCarrier = carriers[idx];
        if (!chosenCarrier) {
          const others = allCodes.filter(code => code !== card.code)
            .sort((a,b) => runtimeClues[a].length - runtimeClues[b].length);
          chosenCarrier = others.find(code => !owners.has(ownerByCard.get(code))) ||
            others.find(code => !used.has(code)) || others[0] || card.code;
          used.add(chosenCarrier);
          owners.add(ownerByCard.get(chosenCarrier));
        }
        runtimeClues[chosenCarrier].push({
          id: `clue_${card.code}_${idx}`,
          targetCode: card.code,
          text: fc.text,
          hideTarget: !!fc.hideTarget,
          ...(card.minigame === 'dial-lock' ? { emblemRole: fc.carrierRole } : {}),
        });
      });
      continue;
    }

    const dynamicMg = room.minigameStates && room.minigameStates[card.code];
    const cluesToMount = cluesForCard(card,dynamicMg);
    const cardOwner = ownerByCard.get(card.code);
    const usedCarriersForCard = new Set();
    const usedOwnersForCard = new Set();

    cluesToMount.forEach((rawClue, idx) => {
      const clueText = typeof rawClue === 'string' ? rawClue : (rawClue && rawClue.text) || '';
      const clueImageUrl = rawClue && typeof rawClue === 'object' ? rawClue.imageUrl || null : null;

      // 優先序 1：不同玩家、且該玩家與該牌尚未承載此題的線索（多條線索盡量分散不同人）
      let candidates = allCodes.filter(
        (code) =>
          code !== card.code &&
          ownerByCard.get(code) !== cardOwner &&
          !usedCarriersForCard.has(code) &&
          !usedOwnersForCard.has(ownerByCard.get(code))
      );
      // 優先序 2：不同玩家、且不同張牌卡
      if (candidates.length === 0) {
        candidates = allCodes.filter(
          (code) =>
            code !== card.code &&
            ownerByCard.get(code) !== cardOwner &&
            !usedCarriersForCard.has(code)
        );
      }
      // 優先序 3：不同玩家
      if (candidates.length === 0) {
        candidates = allCodes.filter((code) => code !== card.code && ownerByCard.get(code) !== cardOwner);
      }
      // 優先序 4：不同張牌（單人測試模式）
      if (candidates.length === 0) {
        candidates = allCodes.filter((code) => code !== card.code && !usedCarriersForCard.has(code));
      }
      if (candidates.length === 0) {
        candidates = allCodes.filter((code) => code !== card.code);
      }
      // 優先序 5：僅 1 人 1 牌時掛在自己身上確保可解
      if (candidates.length === 0) {
        candidates = [card.code];
      }

      // Keep both plans outside each pair, even when players hold
      // several cards. In a two-player rehearsal they show each other the plans.
      if (planGames.has(card.minigame)) {
        if (!planRecipients.has(card.linkedGroup)) planRecipients.set(card.linkedGroup,new Set());
        const crew = activeCards.filter(c => c.linkedGroup === card.linkedGroup);
        const owners = new Set(crew.map(c => ownerByCard.get(c.code)));
        const others = candidates.filter(code => !owners.has(ownerByCard.get(code)));
        const fresh = others.filter(code => !planRecipients.get(card.linkedGroup).has(ownerByCard.get(code)));
        if (others.length) candidates = fresh.length ? fresh : others;
        else {
          const partner = crew.find(c => c.code !== card.code);
          if (partner) candidates = [partner.code];
        }
      }

      // 若場上有尚未拿到線索的純線索支援卡 (clue-only)，優先分配給它們（圖卡線索也優先給 clue-only）
      const clueOnlyCandidates = candidates.filter((code) => cardByCode.get(code)?.type === 'clue-only');
      const emptyClueOnly = clueOnlyCandidates.filter((code) => runtimeClues[code].length === 0);
      if (emptyClueOnly.length > 0) {
        candidates = emptyClueOnly;
      } else if (clueImageUrl && clueOnlyCandidates.length > 0) {
        candidates = clueOnlyCandidates;
      }

      // 挑目前承載線索數最少的牌卡（同數量隨機挑選，讓分配均勻）
      let minCount = Infinity;
      for (const code of candidates) {
        const len = runtimeClues[code].length;
        if (len < minCount) minCount = len;
      }
      const leastLoaded = candidates.filter((code) => runtimeClues[code].length === minCount);
      const chosenCarrier = leastLoaded[Math.floor(Math.random() * leastLoaded.length)];

      usedCarriersForCard.add(chosenCarrier);
      planRecipients.get(card.linkedGroup)?.add(ownerByCard.get(chosenCarrier));
      if (ownerByCard.has(chosenCarrier)) {
        usedOwnersForCard.add(ownerByCard.get(chosenCarrier));
      }

      runtimeClues[chosenCarrier].push({
        id: `clue_${card.code}_${idx}`,
        targetCode: card.code,
        text: clueText,
        ...(clueImageUrl ? { imageUrl: clueImageUrl } : {}),
      });
    });
  }

  room.runtimeClues = runtimeClues;
}

// 碑文解開後，只傳揭字用的標準寫法，供持牌人、共享觀察者和重連者對照拓印。
function solvedSteleText(card, progress) {
  if (progress?.solved && card?.propImages?.some(image => image.code === 'P_STELE')) {
    return card.answers?.[0];
  }
}

// Keep the same photo for reconnects, even if a new spectator joins after the finish.
function getPartyState(room, missions) {
  if (room.status === 'finished') return room.finalParty ??= partyRound(room, missions);
  return partyRound(room, missions);
}

// 組裝玩家專屬狀態，隔離手牌，完整控場資料只傳給 GM。
function floorInfo(stage) {
  if (!Number.isInteger(stage?.floorIdx)) return {mgFloor:null, finalFloor:false};
  const total = stage.totalFloors || (isFloorGame(stage.type) && getMinigameVariantCount(stage.type));
  if (!total) return {mgFloor:null, finalFloor:false};
  const n = stage.floorIdx + 1;
  return {mgFloor:`${stage.floorTitle || n+'F'} (${n}/${total})`, finalFloor:total > 1 && n === total};
}

// One shuffled order per round, independent of deck numbering and ownership.
// Player actions still need their mission codes. Public screens get slot ids.
const usesWallSlots = room => room.deck?.deckId === POKEMON_DECK_ID || room.deck?.isDevelopmentDeck;
const wallSlot = index => 'slot-' + index;
function roleOverview(room, missions, entries, screen = false) {
  if (!usesWallSlots(room)) return entries;
  if (!room.startedAt) return [];
  if (room.wallOrder?.round !== room.startedAt) {
    room.wallOrder = {round:room.startedAt, codes:shuffle(missions.map(m=>m.missionCode))};
  }
  const ids = new Map(room.wallOrder.codes.map((code,i)=>[code,screen ? wallSlot(i) : code]));
  const cards = new Map(entries.map(c=>[c.code,c]));
  const partners = new Map();
  const groups = new Map();
  for (const {linkedGroup,missionCode} of missions) {
    if (!linkedGroup || !cards.get(missionCode).solved) continue;
    const peer = groups.get(linkedGroup);
    if (peer) {
      partners.set(missionCode,ids.get(peer));
      partners.set(peer,ids.get(missionCode));
    }
    groups.set(linkedGroup,missionCode);
  }
  return room.wallOrder.codes.map(code=>{
    const card = cards.get(code);
    const progress = room.cardProgress[code];
    const partner = partners.get(code);
    const ownerName = progress?.completedBy || card.ownerName;
    return {...card, code:ids.get(code), cardCode:ids.get(code), ownerName,
      title:card.solved ? card.title.split('・')[0] : '', partner,
      mgFloor:undefined, finalFloor:undefined, hint:undefined};
  });
}

function roundInfo(room, missions, batch, host = false) {
  const party = batch.party ??= getPartyState(room, missions);
  if (room.exchangeUntil) party.exchange = exchange.stage(room);
  // Only the private GM channel selector needs the remaining mission groups.
  return host || !party.last ? party : {...party,last:party.last.map(()=>({}))};
}

function buildClientState(room, playerToken, batch = {}, watching) {
  const me = room.players.find((p) => p.token === playerToken);
  const isGM = !!(me && me.role === 'gm');
  const deck = room.deck;
  const isBadgeDeck = !!(deck && deck.deckMode === 'badge');
  const activeCards = batch.cards ??= getActiveCards(room);
  const activeMissions = batch.missions ??= getActiveMissions(room);
  const cardMap = batch.byCode ??= new Map((deck?.cards || []).map(c => [c.code, c]));
  // Role-specific lists include private fields for the GM. Never reuse those for players.
  const common = batch[isGM ? 'gm' : 'players'] ??= {};

  const getEffectiveHint = (hintText, progress) => {
    if (progress.customHint) return progress.customHint;
    return hintText || '此題沒有額外提示';
  };

  // 我的完整手牌（不含 answers；GM 手牌為空）
  const myHandCodes = me && !isGM ? me.hand : [];
  const now = Date.now();
  const calls = room.clueCalls;
  const external = new Set();
  if (myHandCodes.length) {
    for (const [carrier, clues] of Object.entries(room.runtimeClues)) {
      if (!myHandCodes.includes(carrier)) for (const cl of clues) external.add(cl.targetCode);
    }
  }
  const myCards = myHandCodes
    .map((code) => {
      const c = cardMap.get(code);
      if (!c) return null;
      if (isBadgeDeck) {
        const m = c.mission;
        const mProgress = m ? room.cardProgress[m.code] || {} : {};
        return {
          code: c.code,
          isBadge: true,
          character: c.character,
          title: c.character,
          trait: c.trait || '',
          props: c.props || [],
          propImages: c.propImages || [],
          notes: c.notes || [],
          isShared: room.sharedSlots.includes(c.code),
          solved: m ? !!mProgress.solved : false,
          clues: [],
          mission: m
            ? {
                code: m.code,
                title: m.title || c.character,
                puzzle: m.puzzle,
                verifyType: m.verifyType || 'text',
                minuteStep: m.minuteStep || 1,
                tool: m.tool || null,
                solved: !!mProgress.solved,
                reviewPending: !!mProgress.reviewAt && !mProgress.solved,
                solvedBy: mProgress.solvedBy || null,
                hintRevealed: !!mProgress.hintRevealed,
                hint: mProgress.hintRevealed ? getEffectiveHint(m.hint, mProgress) : null,
              }
            : null,
        };
      }

      const progress = room.cardProgress[code] || {};
      const carriedClues = (room.runtimeClues[c.code] || []).map((cl) => {
        const deliveredList = (room.deliveredClues && room.deliveredClues[cl.targetCode]) || [];
        return {
          ...cl,
          ...(calls?.get(cl.targetCode) > now && !myHandCodes.includes(cl.targetCode)
            ? {callMs:calls.get(cl.targetCode) - now} : {}),
          delivered: deliveredList.some((d) => d.id === cl.id),
        };
      });
      const assignedRole = room.cardRoles && room.cardRoles[c.code];
      const dynamicMgState = room.minigameStates && room.minigameStates[c.code];
      const reqClueTotal =
        Array.isArray(c.fixedClues) && c.fixedClues.length > 0
          ? c.fixedClues.length
          : cluesForCard(c,dynamicMgState).length;
      return {
        code: c.code,
        isBadge: false,
        cardNumber: c.cardNumber || null,
        clueRevision: progress.clueRevision || 0,
        title: c.title || c.code,
        character: assignedRole ? assignedRole.name : c.character || '',
        trait: assignedRole ? assignedRole.trait : c.trait || '',
        type: c.type || 'text',
        verifyType: c.verifyType || 'text',
        minuteStep: c.minuteStep || 1,
        tool: c.tool || null,
        minigame: c.minigame || null,
        twinRole: c.twinRole || null,
        minigameState: exchange.active(room,now) ? null : getClientMinigameState(dynamicMgState,c.twinRole),
        puzzle: c.puzzle,
        story: c.story || '',
        detailRule: c.detailRule || '',
        wrongPolicy: c.wrongPolicy || null,
        wrongCooldownMs: c.wrongCooldownMs || 1800,
        propImages: c.propImages || [],
        requiredClueCount: reqClueTotal,
        canRequestClue: external.has(code) && !progress.solved,
        callMs: Math.max(0, (calls?.get(code) || 0) - now),
        receivedClues: (room.deliveredClues && room.deliveredClues[c.code]) || [],
        clues: carriedClues,
        steleText: solvedSteleText(c, progress),
        solved: !!progress.solved,
        solvedBy: progress.solvedBy || null,
        hintRevealed: !!progress.hintRevealed,
        hint: progress.hintRevealed ? getEffectiveHint(c.hint, progress) : null,
        isShared: room.sharedSlots.includes(c.code),
      };
    })
    .filter(Boolean);

  // 桌面共享槽卡牌（不含 answers）
  const sharedCards = room.sharedSlots
    .map((code) => {
      const c = cardMap.get(code);
      if (!c) return null;
      const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(code));
      if (isBadgeDeck) {
        const m = c.mission;
        const mProgress = m ? room.cardProgress[m.code] || {} : {};
        return {
          code: c.code,
          isBadge: true,
          character: c.character,
          title: c.character,
          trait: c.trait || '',
          props: c.props || [],
          propImages: c.propImages || [],
          notes: c.notes || [],
          ownerName: owner ? owner.name : '未知',
          ownerId: owner ? owner.id : null,
          solved: m ? !!mProgress.solved : false,
          solvedBy: m ? mProgress.solvedBy || null : null,
          mission: m
            ? {
                code: m.code,
                title: m.title || c.character,
                puzzle: m.puzzle,
                verifyType: m.verifyType || 'text',
                minuteStep: m.minuteStep || 1,
                tool: m.tool || null,
                solved: !!mProgress.solved,
                solvedBy: mProgress.solvedBy || null,
                hintRevealed: !!mProgress.hintRevealed,
                hint: mProgress.hintRevealed ? getEffectiveHint(m.hint, mProgress) : null,
              }
            : null,
        };
      }

      const progress = room.cardProgress[code] || {};
      const assignedRole = room.cardRoles && room.cardRoles[c.code];
      return {
        code: c.code,
        isBadge: false,
        title: c.title || c.code,
        character: assignedRole ? assignedRole.name : c.character || '',
        trait: assignedRole ? assignedRole.trait : c.trait || '',
        type: c.type || 'text',
        verifyType: c.verifyType || 'text',
        minuteStep: c.minuteStep || 1,
        tool: c.tool || null,
        minigame: c.minigame || null,
        twinRole: c.twinRole || null,
        minigameState: exchange.active(room,now) || (watching !== undefined && watching !== code)
          ? null : getClientMinigameState(room.minigameStates?.[code], c.twinRole),
        puzzle: c.puzzle,
        story: c.story || '',
        detailRule: c.detailRule || '',
        wrongPolicy: c.wrongPolicy || null,
        wrongCooldownMs: c.wrongCooldownMs || 1800,
        propImages: c.propImages || [],
        clues: room.runtimeClues[c.code] || [],
        ownerName: owner ? owner.name : '未知',
        ownerId: owner ? owner.id : null,
        steleText: solvedSteleText(c, progress),
        solved: !!progress.solved,
        solvedBy: progress.solvedBy || null,
        hintRevealed: !!progress.hintRevealed,
        hint: progress.hintRevealed ? getEffectiveHint(c.hint, progress) : null,
      };
    })
    .filter(Boolean);

  // 全場進度總覽盤（依本局任務清單：puzzle 為題卡；badge 為 A1~D5 任務）
  const overview = batch.overview ??= activeMissions.map((m) => {
    const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(m.cardCode));
    const progress = room.cardProgress[m.missionCode] || {};
    const assignedRole = room.cardRoles && room.cardRoles[m.cardCode];
    const rawMg = room.minigameStates && room.minigameStates[m.cardCode];
    const {mgFloor} = floorInfo(rawMg);
    return {
      code: m.missionCode,
      cardCode: m.cardCode,
      title: m.title,
      character: assignedRole ? assignedRole.name : m.character || '',
      type: m.type || 'text',
      verifyType: m.verifyType || 'text',
      ownerId: owner ? owner.id : null,
      ownerName: owner ? owner.name : '未分配',
      ownerOnline: owner ? owner.online : false,
      solved: !!progress.solved,
      solvedBy: progress.solvedBy || null,
      forceSolved: !!progress.forceSolved,
      isShared: room.sharedSlots.includes(m.cardCode),
      mgFloor,
      hintRevealed: !!progress.hintRevealed,
      hint: progress.hintRevealed ? getEffectiveHint(m.hint, progress) : null,
    };
  });

  const solvedCount = overview.filter((o) => o.solved).length;
  const totalCount = overview.length;

  // 大廳選牌清單
  const deckCards = me?.id === room.hostId && room.status === 'lobby' && deck
    ? deck.cards.map((c) => ({
        code: c.code,
        cardNumber: c.cardNumber || null,
        releaseStatus: c.releaseStatus || null,
        title: isBadgeDeck ? `${c.character}${c.mission ? ` (${c.mission.code})` : ''}` : c.title || c.code,
        type: c.type || 'text',
        linkedGroup: c.linkedGroup || null,
        clueCount: Array.isArray(c.requiredClues) ? c.requiredClues.length : 0,
        selected: (room.selectedCardCodes || []).includes(c.code),
      }))
    : [];

  // 僅 GM 可收到的完整中控台資料（含全部任務答案、線索所在位置、以及實體道具發放清單）
  let gmCards = null;
  let gmPropChecklist = null;
  if (isGM && room.status !== 'lobby') {
    const clueLocMap = new Map();
    if (!isBadgeDeck) {
      for (const [carrierCode, clueList] of Object.entries(room.runtimeClues || {})) {
        const carrierOwner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(carrierCode));
        for (const cl of clueList) {
          if (!clueLocMap.has(cl.targetCode)) clueLocMap.set(cl.targetCode, []);
          clueLocMap.get(cl.targetCode).push({
            carrierCode,
            carrierOwnerName: carrierOwner ? carrierOwner.name : '未分配',
            text: cl.text,
          });
        }
      }
    }

    gmCards = activeMissions.map((m) => {
      const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(m.cardCode));
      const progress = room.cardProgress[m.missionCode] || {};
      const hostCard = cardMap.get(m.cardCode);
      const stage = room.minigameStates?.[m.cardCode];
      return {
        code: m.missionCode,
        cardCode: m.cardCode,
        cardNumber: hostCard?.cardNumber || null,
        linkedGroup: m.linkedGroup || null,
        finalFloor: floorInfo(stage).finalFloor,
        releaseStatus: hostCard?.releaseStatus || null,
        title: m.title,
        type: m.type || 'text',
        verifyType: m.verifyType || 'text',
        onSolveNotice: m.onSolveNotice || '',
        props: hostCard && Array.isArray(hostCard.props) ? hostCard.props : [],
        propImages: hostCard && Array.isArray(hostCard.propImages) ? hostCard.propImages : [],
        puzzle: m.puzzle,
        answers: m.answers || [],
        hint: m.hint || '',
        customHint: progress.customHint || '',
        hintRevealed: !!progress.hintRevealed,
        solved: !!progress.solved,
        solvedBy: progress.solvedBy || null,
        forceSolved: !!progress.forceSolved,
        isShared: room.sharedSlots.includes(m.cardCode),
        ownerId: owner ? owner.id : null,
        ownerName: owner ? owner.name : '未分配',
        ownerOnline: owner ? owner.online : false,
        reviewAt: progress.solved ? null : progress.reviewAt || null,
        lastActivity: progress.lastActivity || room.startedAt,
        requiredClueLocations: clueLocMap.get(m.missionCode) || [],
      };
    });

    if (isBadgeDeck) {
      gmPropChecklist = activeCards
        .filter((c) => c.props && c.props.length > 0)
        .map((c) => {
          const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(c.code));
          return {
            cardCode: c.code,
            character: c.character,
            ownerName: owner ? owner.name : '未分配',
            props: c.props,
          };
        });
    }
  }

  return {
    roomId: room.id,
    status: room.status,
    gmMode: !!room.gmMode,
    party: roundInfo(room,activeMissions,batch,isGM),
    gmPin: isGM ? room.gmPin : null,
    deckId: room.deckId,
    isDevelopmentDeck: !!deck?.isDevelopmentDeck,
    deckMode: deck ? deck.deckMode || 'puzzle' : 'puzzle',
    deckTitle: deck ? deck.title : '',
    deckDescription: deck ? deck.description : '',
    deckTotalCards: deck ? deck.cards.length : 0,
    selectedCardCount: (room.selectedCardCodes || []).length,
    exchangeSeconds: room.exchangeSeconds ?? 60,
    deckCards,
    dealMode: room.dealMode || 'random',
    manualAssignments: me && me.id === room.hostId ? { ...(room.manualAssignments || {}) } : {},
    maxSharedSlots: deck ? deck.maxSharedSlots || 3 : 3,
    hostId: room.hostId,
    startedAt: room.startedAt,
    dealRevision: room.dealRevision || 0,
    finishedAt: room.finishedAt,
    wrongAttempts: room.wrongAttempts,
    hintsUsed: room.hintsUsed,
    solvedCount,
    totalCount,
    latestBroadcast: room.latestBroadcast || null,
    me: me
      ? {
          id: me.id,
          name: me.name,
          role: me.role,
          isHost: me.id === room.hostId,
          isGM,
        }
      : null,
    players: common.players ??= room.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      online: p.online,
      isHost: p.id === room.hostId,
      isGM: p.role === 'gm',
      cardCount: p.role === 'gm' ? 0 : p.hand.length,
      solvedCount: p.solvedCount || 0,
      ...(isGM && p.role !== 'gm' ? { handCodes: [...p.hand] } : {}),
    })),
    myCards,
    sharedCards,
    overview: isGM ? overview : (batch.playerOverview ??= roleOverview(room,activeMissions,overview)),
    gmCards,
    gmPropChecklist,
    gmPlayerInks: isGM ? Object.values(room.playerInks || {}) : null,
    liveDesk: isGM ? {...relay.desk(room), hostDisplays:countHostDisplays(room)} : null,
    debrief: isGM ? getDebriefState(room) : null,
    sharedNotes: room.sharedNotes,
    chat: room.chat,
  };
}

function getDebriefState(room) {
  if (!room.debrief) {
    room.debrief = { active: false, index: 0, showAnswer: false, showInk: false, propIndex: 0 };
  }
  return room.debrief;
}

// 組裝「大螢幕復盤解說」完整題目資料（僅於 status === 'finished' 且開啟復盤時提供）
function buildDebriefItems(room) {
  const deck = room.deck;
  const activeMissions = getActiveMissions(room);
  const cardMap = new Map((deck?.cards || []).map((c) => [c.code, c]));
  const allInks = Object.values(room.playerInks || {});

  // 已知隊友實體道具關聯（badge 模式）
  const teammatePropMap = {
    A5: ['ID15'],
    B5: ['ID31'],
  };

  return activeMissions.map((m) => {
    const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(m.cardCode));
    const progress = room.cardProgress[m.missionCode] || {};
    const hostCard = cardMap.get(m.cardCode) || {};
    const propImages = Array.isArray(hostCard.propImages) ? hostCard.propImages : [];
    const propUrls = new Set(propImages.filter((p) => p.url).map((p) => p.url));

    // 找出本題所有相關隊友道具與線索卡
    const relatedNotes = [];
    const teammateIds = teammatePropMap[m.missionCode] || [];
    for (const tid of teammateIds) {
      const tc = cardMap.get(tid);
      if (!tc) continue;
      const tOwner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(tid));
      relatedNotes.push({
        label: `${tc.character || tid}（${tOwner ? tOwner.name : '未分配'}）`,
        text: [...(tc.props || []), ...(tc.notes || [])].join('；'),
      });
    }

    // 收集此題相關道具圖的玩家畫筆筆跡
    const inkEntries = allInks.filter((ink) => ink && propUrls.has(ink.url) && Array.isArray(ink.strokes) && ink.strokes.length > 0);

    return {
      code: m.missionCode,
      cardCode: m.cardCode,
      character: hostCard.character || m.title || m.missionCode,
      title: m.title,
      puzzle: m.puzzle,
      verifyType: m.verifyType || 'text',
      props: Array.isArray(hostCard.props) ? hostCard.props : [],
      notes: Array.isArray(hostCard.notes) ? hostCard.notes : [],
      propImages,
      answers: m.answers || [],
      hint: m.hint || '',
      ownerName: owner ? owner.name : '未分配',
      solved: !!progress.solved,
      solvedBy: progress.solvedBy || null,
      forceSolved: !!progress.forceSolved,
      relatedNotes,
      inkEntries,
      studentShadowBlocks: m.missionCode === 'B5' ? room.shadowBlocksSolution || null : null,
    };
  });
}

// 組裝「大螢幕記分板」專用唯讀狀態（未復盤前絕對不含答案與手牌內容）
function buildBoardState(room, batch = {}) {
  const deck = room.deck;
  const activeMissions = batch.missions ??= getActiveMissions(room);
  const overview = activeMissions.map((m) => {
    const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(m.cardCode));
    const progress = room.cardProgress[m.missionCode] || {};
    const assignedRole = room.cardRoles && room.cardRoles[m.cardCode];
    const rawMg = room.minigameStates && room.minigameStates[m.cardCode];
    return {
      code: m.missionCode,
      cardCode: m.cardCode,
      title: m.title,
      character: assignedRole ? assignedRole.name : m.character || '',
      type: m.type || 'text',
      ...floorInfo(rawMg),
      ownerName: owner ? owner.name : '未分配',
      solved: !!progress.solved,
      solvedBy: progress.solvedBy || null,
      forceSolved: !!progress.forceSolved,
      isShared: room.sharedSlots.includes(m.cardCode),
    };
  });

  const solvedCount = overview.filter((o) => o.solved).length;
  const totalCount = overview.length;

  // With one card per person the entire room can finish on one point.
  // Order equal totals by when they were reached. A pair shares a place.
  const reached = new Map();
  for (const p of Object.values(room.cardProgress)) {
    if (p.solved && p.creditedId) reached.set(p.creditedId,Math.max(reached.get(p.creditedId)||0,p.solvedAt));
  }
  const finishTime = p=>reached.get(p.id) || Infinity;
  const leaderboard = room.players
    .filter((p) => p.role !== 'gm')
    .map((p) => ({
      id: p.id,
      name: p.name,
      online: p.online,
      cardCount: p.hand.length,
      solvedCount: p.solvedCount || 0,
    }))
    .sort((a, b) => b.solvedCount - a.solvedCount || finishTime(a)-finishTime(b) ||
      a.name.localeCompare(b.name,'zh-Hant',{numeric:true}));
  leaderboard.forEach((p,i)=>{
    const prev = leaderboard[i-1];
    if (p.solvedCount) p.place = prev?.solvedCount === p.solvedCount && finishTime(prev)===finishTime(p) ? prev.place : i+1;
  });

  const recentEvents = room.chat
    .filter((m) => m.type === 'system' || m.type === 'gm')
    .slice(-12)
    .reverse();

  const debrief = getDebriefState(room);
  const debriefItems = room.status === 'finished' && debrief.active ? buildDebriefItems(room) : null;
  batch.cameras = overview;
  batch.directorWall = roleOverview(room,activeMissions,overview);

  return {
    roomId: room.id,
    status: room.status,
    party: roundInfo(room,activeMissions,batch),
    deckTitle: deck ? deck.title : '',
    selectedCardCount: (room.selectedCardCodes || []).length,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
    wrongAttempts: room.wrongAttempts,
    hintsUsed: room.hintsUsed,
    solvedCount,
    totalCount,
    latestBroadcast: room.latestBroadcast || null,
    overview: roleOverview(room,activeMissions,overview,true),
    leaderboard,
    recentEvents,
    debrief: { ...debrief },
    debriefItems,
  };
}

// 針對房間內每位在線玩家（支援 GM 多裝置）與大螢幕記分板個別推播狀態
function broadcastRoomState(room, broadcastOnly = false, { moved, chatOnly } = {}) {
  relay.settle(room);
  const batch = {};
  for (const player of room.players) {
    if (!player.online) continue;
    const targets = player.socketIds && player.socketIds.size > 0
      ? [...player.socketIds]
      : player.socketId
      ? [player.socketId]
      : [];
    if (targets.length === 0) continue;
    for (const sid of targets) {
      const sock = io.sockets.sockets.get(sid);
      if (sock && sock.data.roomId === room.id && sock.data.playerToken === player.token) {
        if (chatOnly && stream.roomField(sock, room, 'chat', room.chat)) continue;
        if (!broadcastOnly || player.role === 'gm') {
          // Most moves only touch the two hands, shared copies and GM activity.
          // Keep the original full-state contract for older tabs.
          if (!moved || !stream.move(sock, moved, room, getClientMinigameState)) {
            const state = buildClientState(room, player.token, batch, stream.watched(sock, room));
            stream.publish(sock, 'room', state);
          }
        }
        relay.notify(room, player, sock);
      }
    }
  }

  if (room.boardSockets && room.boardSockets.size > 0) {
    let boardState;
    for (const sid of room.boardSockets) {
      const sock = io.sockets.sockets.get(sid);
      if (sock?.data.boardRoomId === room.id) {
        // A full chat log may evict an old event from the scoreboard.
        if (chatOnly && room.chat.length < 150 && stream.modern(sock)) continue;
        if (moved && stream.modern(sock) && !room.onAir?.some(code => moved.has(code))) continue;
        boardState ??= buildBoardState(room, batch);
        stream.publish(sock, 'board', relay.forScreen(room,sock,isDirector(room,sock),boardState,batch));
      } else {
        room.boardSockets.delete(sid);
      }
    }
  }
}

function isDirector(room,socket) {
  const identity = getRoomAndPlayer(socket);
  return identity.room === room && identity.player?.role === 'gm';
}

// A laptop showing the GM's own scoreboard can also be the display for a
// second host device. Keep the remote on that device when changing channels.
function countHostDisplays(room) {
  let count = 0;
  for (const sid of room.boardSockets || []) {
    const screen = io.sockets.sockets.get(sid);
    if (screen?.data.boardRoomId === room.id && isDirector(room,screen)) count++;
  }
  return count;
}

function getRoomAndPlayer(socket) {
  const { roomId, playerToken } = socket.data || {};
  if (!roomId || !playerToken) return { room: null, player: null };
  const room = rooms.get(roomId);
  if (!room) return { room: null, player: null };
  const player = room.players.find((p) => p.token === playerToken);
  if (player?.socketIds && !player.socketIds.has(socket.id)) return { room: null, player: null };
  return { room, player };
}

io.on('connection', (socket) => {
  stream.open(socket);
  traffic.observe(socket, rooms);
  const headers = socket.handshake.headers;
  const { hostPortal, boardPortal } = socket.handshake.auth || {};
  if ((hostPortal || boardPortal) && (!headers.origin ||
      headers.origin === 'https://' + headers.host || headers.origin === 'http://' + headers.host)) {
    socket.boardDevice = readDevice(headers);
    if (hostPortal) socket.hostDevice = socket.boardDevice;
  }
  // Keep a single failed room command from taking down every other room.
  function onRequest(event, handler) {
    socket.on(event, (...args) => {
      const reply = typeof args.at(-1) === 'function' ? args.pop() : null;
      let sent = false;
      const respond = data => {
        if (sent || !reply) return;
        sent = true;
        reply(data);
      };
      const data = args.length ? args[0] : {};
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return respond({ error: '指令格式有誤，請重新操作。' });
      }
      try {
        if ((event.startsWith('game:') && event !== 'game:returnLobby') ||
            ['gm:pushHint', 'gm:forceSolve', 'gm:finishGame'].includes(event)) {
          const { room } = getRoomAndPlayer(socket);
          if (room?.startedAt > Date.now()) return respond({ error: '發牌中，請稍候。' });
          if (exchange.active(room) && !['game:requestClue', 'game:deliverClue', 'gm:finishGame'].includes(event)) {
            return respond({error:'情報交換中，請先找隊友交換情報。'});
          }
        }
        handler(data, respond);
      } catch (err) {
        console.error('[room]', new Date().toISOString(), event, err.name, err.stack?.split('\n')[1]?.trim());
        respond({ error: '暫時無法完成這項操作，請重新確認房間狀態。' });
      } finally {
        if (event === 'game:minigameAction') traffic.endAction(rooms.get(socket.data.roomId));
      }
    });
  }

  onRequest('sync:watchShared', ({ cardCode, startedAt }, reply) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!player || stream.watched(socket, room) === undefined || startedAt !== room.startedAt) {
      return reply({ error: '場次已變更，請重新開啟共享卡。' });
    }
    if (cardCode !== null && (!room.sharedSlots.includes(cardCode) || exchange.active(room) ||
        !room.minigameStates?.[cardCode] || player.hand.includes(cardCode))) {
      return reply({ error: '這張牌目前無法旁觀。' });
    }
    stream.watch(socket, room, cardCode);
    stream.publish(socket, 'room', buildClientState(room, player.token, {}, cardCode));
    reply({ ok: true });
  });

  onRequest('sync:resync', ({ channel }, reply) => {
    if (!stream.modern(socket)) return reply({ error: '請重新整理頁面' });
    if (channel === 'room') {
      const { room, player } = getRoomAndPlayer(socket);
      if (!player) return reply({ error: '未加入房間' });
      stream.publish(socket, channel, buildClientState(room, player.token, {}, stream.watched(socket, room)), true);
      traffic.stats(room).repairs++;
    } else if (channel === 'board') {
      const room = rooms.get(socket.data.boardRoomId);
      if (!room?.boardSockets?.has(socket.id)) return reply({ error: '未加入記分板' });
      const batch = {};
      const view = relay.forScreen(room, socket, isDirector(room, socket), buildBoardState(room, batch), batch);
      stream.publish(socket, channel, view, true);
      traffic.stats(room).repairs++;
    } else return reply({ error: '未知畫面' });
    reply({ ok: true });
  });

  // 建立房間（預設為 GM 主持人模式，不拿手牌）
  onRequest('room:create', ({ playerName, deckId, gmMode = true, developmentCardCode, studioKey }, callback) => {
    const name = (playerName || '').trim().slice(0, 16);
    if (!name) return callback?.({ error: '請輸入暱稱' });

    if (deckId === DEVELOPMENT_DECK_ID && (!studioKey || studioKey !== SIM_KEY)) {
      return callback?.({ error: '請先登入教師工作室。' });
    }
    const deck = deckId === DEVELOPMENT_DECK_ID ? getDeckById(deckId) :
      getDeckById(deckId) || loadDecks()[0];
    if (!deck) return callback?.({ error: '找不到可用的謎題劇本' });
    let selectedCardCodes = deck.cards.map((c) => c.code);
    if (deck.isDevelopmentDeck) {
      const mission = getDevelopmentMissions(deck.cards).find((item) => item.cardCodes.includes(developmentCardCode));
      if (!mission) return callback?.({ error: '請選擇可測試的開發任務' });
      if (!gmMode) return callback?.({ error: '請由主持人建立開發測試房' });
      selectedCardCodes = getDevelopmentSelection(deck.cards, mission);
    }

    const roomId = generateRoomId();
    const playerToken = generateToken();
    const playerId = crypto.randomBytes(6).toString('hex');
    const isGMMode = gmMode !== false;

    const hostPlayer = {
      id: playerId,
      token: playerToken,
      name,
      role: isGMMode ? 'gm' : 'player',
      socketId: socket.id,
      socketIds: new Set([socket.id]),
      online: true,
      hand: [],
      solvedCount: 0,
      lastWrongAt: 0,
    };

    const room = {
      id: roomId,
      status: 'lobby',
      gmMode: isGMMode,
      gmPin: generateGmPin(),
      deckId: deck.deckId,
      deck,
      selectedCardCodes,
      dealMode: 'random',
      manualAssignments: {},
      runtimeClues: {},
      deliveredClues: {},
      playerInks: {},
      debrief: { active: false, index: 0, showAnswer: false, showInk: false, propIndex: 0 },
      boardSockets: new Set(),
      hostId: playerId,
      players: [hostPlayer],
      cardProgress: {},
      sharedSlots: [],
      sharedNotes: '',
      chat: [],
      latestBroadcast: null,
      startedAt: null,
      finishedAt: null,
      wrongAttempts: 0,
      hintsUsed: 0,
    };

    rooms.set(roomId, room);
    rememberHost(socket, room);
    socket.join(roomId);
    socket.data = { roomId, playerToken };

    addSystemMessage(
      room,
      `${name} 建立了房間（房號 ${roomId}，${isGMMode ? '主持人控場模式' : '全員協作模式'}）。`
    );
    callback?.({ ok: true, roomId, playerToken });
    broadcastRoomState(room);
  });

  // 加入房間（支援一般加入與斷線重連）
  onRequest('room:join', ({ roomId, playerName, playerToken, resumeOnly }, callback) => {
    const normalizedRoomId = (roomId || '').trim().toUpperCase();
    const room = rooms.get(normalizedRoomId);
    if (!room) return callback?.({ error: '找不到此房間代碼，請確認房號是否正確', expired: !!resumeOnly });

    // 1. 檢查是否為原本玩家（或主持人）斷線重連
    if (playerToken) {
      const existing = room.players.find((p) => p.token === playerToken);
      if (existing) {
        stream.reset(socket, 'room');
        traffic.stats(room).resumes++;
        existing.online = true;
        existing.socketId = socket.id;
        if (!existing.socketIds) existing.socketIds = new Set();
        if (existing.role === 'gm') {
          existing.socketIds.add(socket.id);
        } else {
          existing.socketIds = new Set([socket.id]);
        }
        socket.join(room.id);
        socket.data = { roomId: room.id, playerToken: existing.token };
        addSystemMessage(room, `${existing.name}（${existing.role === 'gm' ? '主持人' : '玩家'}）重新連線回到房間！`);
        callback?.({ ok: true, roomId: room.id, playerToken: existing.token, reconnected: true });
        broadcastRoomState(room);
        return;
      }
    }

    if (resumeOnly) return callback?.({ error: '找不到原本的玩家資料，請重新加入房間。', expired: true });

    // 2. 新玩家加入（一般玩家身分）
    const name = (playerName || '').trim().slice(0, 16);
    if (!name) return callback?.({ error: '請輸入玩家暱稱' });

    if (room.players.some((p) => p.name === name && p.online)) {
      return callback?.({ error: '房間內已經有相同暱稱的成員，請換一個名字' });
    }

    const newToken = generateToken();
    const playerId = crypto.randomBytes(6).toString('hex');
    const newPlayer = {
      id: playerId,
      token: newToken,
      name,
      role: 'player',
      socketId: socket.id,
      socketIds: new Set([socket.id]),
      online: true,
      hand: [],
      solvedCount: 0,
      lastWrongAt: 0,
    };

    room.players.push(newPlayer);
    socket.join(room.id);
    socket.data = { roomId: room.id, playerToken: newToken };

    if (room.status === 'playing') {
      addSystemMessage(room, `${name} 中途加入房間（目前尚未分牌，主持人／房主可點擊「重新平均發牌」分牌給他）。`);
    } else {
      addSystemMessage(room, `${name} 加入了房間。`);
    }

    callback?.({ ok: true, roomId: room.id, playerToken: newToken });
    broadcastRoomState(room);
  });

  // 唯讀大螢幕記分板連線（免密碼、不佔玩家名額、絕對不外洩答案）
  // 場地共用一個音源。記分板先到先播，主持人可主動接手。
  function releaseMusic(room) {
    if (!room?.musicSeats?.delete(socket.id)) return;
    socket.emit('music:source', false);
    const first = room.musicSeats.values().next().value;
    if (first) io.sockets.sockets.get(first)?.emit('music:source', true);
  }
  onRequest('music:source', ({ mode }, callback) => {
    const { room: hosted, player } = getRoomAndPlayer(socket);
    const screen = rooms.get(socket.data?.boardRoomId);
    const room = screen || (player?.role === 'gm' ? hosted : null);
    if (!room) return callback({ error: '限主持人或記分板使用' });
    if (mode === 'leave') {
      releaseMusic(room);
      return callback({ ok: true, active: false });
    }
    const seats = room.musicSeats ??= new Set();
    const first = seats.values().next().value;
    if (mode === 'take' && first !== socket.id) {
      if (first) io.sockets.sockets.get(first)?.emit('music:source', false);
      room.musicSeats = new Set([socket.id, ...seats]);
    } else seats.add(socket.id);
    const active = room.musicSeats.values().next().value === socket.id;
    socket.emit('music:source', active);
    callback({ ok: true, active });
  });

  onRequest('live:motion', payload => {
    const {room, player} = getRoomAndPlayer(socket);
    if (!room || !player) return;
    const frame = relay.motion(room,player,payload);
    if (!frame) return;
    for (const sid of room.boardSockets) {
      const target = io.sockets.sockets.get(sid);
      if (target?.data.boardRoomId === room.id &&
          (isDirector(room,target) || relay.projector(room,target)?.authorized)) {
        target.emit('live:motion',frame);
      }
    }
  });

  function applyLiveControl(room, payload, callback) {
    if (payload.action === 'show' && exchange.active(room)) return callback({error:'交換結束後即可轉播任務。'});
    const error = relay.control(room, getActiveMissions(room), payload);
    if (error) return callback({error});
    callback({ok:true});
    broadcastRoomState(room,true);
  }

  onRequest('gm:live', (payload, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || player?.role !== 'gm') return callback({error:'限本房主持人操作轉播'});
    if (payload.action === 'project') {
      return callback({ok:true, roomId:room.id, ...relay.reserve(room,socket.id)});
    }
    applyLiveControl(room, payload, callback);
  });

  // A display can change the shared program only while its own socket is
  // granted. It never gets a GM login, the private wall or device management.
  onRequest('board:live', ({roomId, startedAt, action, code: publicCode}, callback) => {
    const room = rooms.get(socket.data.boardRoomId);
    if (!room || room.id !== roomId || !room.boardSockets.has(socket.id) ||
        !relay.projector(room,socket)?.authorized) {
      return callback({error:'這台記分板尚未取得轉播授權。'});
    }
    if (action !== 'show' && action !== 'stop') return callback({error:'記分板僅能選台或停止轉播。'});
    if (room.status !== 'playing' || startedAt !== room.startedAt) {
      return callback({error:'遊戲場次已變更，請重新選擇角色。'});
    }
    let code = publicCode;
    if (action === 'show' && usesWallSlots(room)) {
      const order = room.wallOrder;
      code = order?.round === startedAt && order.codes.find((_,i) => wallSlot(i) === publicCode);
      if (!code) return callback({error:'找不到這張角色卡，請重新選擇。'});
    }
    applyLiveControl(room, {action,code}, callback);
  });

  onRequest('board:join', ({ roomId, screenKey }, callback) => {
    const normalizedRoomId = (roomId || '').trim().toUpperCase();
    const room = rooms.get(normalizedRoomId);
    if (!room) return callback?.({ error: '找不到此房間代碼，請確認房號是否正確' });

    if (socket.data.boardRoomId && socket.data.boardRoomId !== room.id) leaveBoard();
    if (!room.boardSockets) room.boardSockets = new Set();
    stream.reset(socket, 'board');
    room.boardSockets.add(socket.id);
    socket.join(room.id);
    socket.data = { ...(socket.data || {}), boardRoomId: room.id };

    const display = relay.attach(room,socket,isDirector(room,socket),screenKey);
    if (display.restored || (screenKey && display.screenKey === screenKey)) traffic.stats(room).resumes++;
    callback({ok:true,roomId:room.id,...display});
    broadcastRoomState(room,true);
  });

  function leaveBoard() {
    const id = socket.data.boardRoomId;
    if (!id) return;
    const room = rooms.get(id);
    releaseMusic(room);
    room?.boardSockets.delete(socket.id);
    relay.detach(room,socket,false);
    if (id !== socket.data.roomId) socket.leave(id);
    stream.reset(socket, 'board');
    delete socket.data.boardRoomId;
    if (room) broadcastRoomState(room,true);
  }
  onRequest('board:leave', leaveBoard);

  // 主持人雙裝置同步登入（用房號 + 4 碼 GM 同步碼讓手機與電腦同時控場）
  onRequest('gm:syncJoin', ({ roomId, gmPin }, callback) => {
    const normalizedRoomId = (roomId || '').trim().toUpperCase();
    const room = rooms.get(normalizedRoomId);
    if (!room) return callback?.({ error: '找不到此房間代碼' });
    if (!room.gmMode) return callback?.({ error: '此房間不是主持人模式' });
    if (String(gmPin || '').trim() !== String(room.gmPin)) {
      return callback?.({ error: '主持人同步碼錯誤，請向原主持人裝置確認 4 碼同步碼' });
    }
    joinHost(room, callback, true);
  });

  onRequest('gm:recovery', ({ action, roomId }, callback) => {
    const id = socket.hostDevice;
    const room = id && rememberedRoom(id);
    if (socket.data.boardRoomId) return callback({ error: '請先返回主持人入口。' });
    if (action === 'clear') {
      if (room && room.id === roomId) recoveries.delete(id);
      return callback({ ok: true });
    }
    if (socket.data.roomId) return callback({ error: '已在房間內。' });
    if (action === 'info') return callback({ ok: true, roomId: room?.id, status: room?.status });
    if (action !== 'resume' || !room || room.id !== roomId) {
      return callback({ expired: true, error: '主持紀錄已失效，若房間仍在，請用同步控場。' });
    }
    traffic.stats(room).resumes++;
    joinHost(room, callback, false);
  });

  function joinHost(room, callback, remember) {
    const gm = room.players.find((p) => p.role === 'gm');
    if (!gm) return callback?.({ error: '找不到此房間的主持人帳號' });

    stream.reset(socket, 'room');
    gm.online = true;
    gm.socketId = socket.id;
    if (!gm.socketIds) gm.socketIds = new Set();
    gm.socketIds.add(socket.id);

    socket.join(room.id);
    socket.data = { ...(socket.data || {}), roomId: room.id, playerToken: gm.token };
    if (remember) rememberHost(socket, room);

    callback?.({ ok: true, roomId: room.id, playerToken: gm.token, playerName: gm.name });
    broadcastRoomState(room);
  }

  onRequest('game:requestClue', ({cardCode}, callback) => {
    const {room, player} = getRoomAndPlayer(socket);
    callback(exchange.request(room, player, cardCode, (holder, message) => {
      for (const id of holder.socketIds || [holder.socketId]) {
        const receiver = io.sockets.sockets.get(id);
        if (receiver?.data.roomId === room.id && receiver.data.playerToken === holder.token) {
          receiver.emit('room:clueCall', message);
        }
      }
    }));
  });

  onRequest('room:exchange', ({action, startedAt}, callback) => {
    const {room, player} = getRoomAndPlayer(socket);
    if (!room || !player || player.id !== room.hostId) return callback({error:'限主持人調整時間。'});
    if (room.startedAt !== startedAt || Date.now() < startedAt || !exchange.active(room)) {
      return callback({error:'目前不在情報交換階段。'});
    }
    if (action !== 'end' && action !== 'extend') return callback({error:'無效的交換操作。'});
    exchange.schedule(room, action === 'end' ? 0 : room.exchangeUntil + 30000, broadcastRoomState);
    callback({ok:true});
    broadcastRoomState(room);
  });

  // 現場一鍵交出線索：將我手牌上的「給他人線索」自動抄錄到目標卡牌的「我的謎題提示」槽位
  onRequest('game:deliverClue', ({ fromCardCode, clueId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });
    if (player.role === 'gm') return callback?.({ error: '主持人無需交付手牌線索' });
    if (!player.hand.includes(fromCardCode)) {
      return callback?.({ error: '你並未持有該張卡牌' });
    }

    const clueList = room.runtimeClues[fromCardCode] || [];
    const clue = clueList.find((cl) => cl.id === clueId);
    if (!clue) return callback?.({ error: '找不到該條線索' });

    if (!room.deliveredClues) room.deliveredClues = {};
    if (!room.deliveredClues[clue.targetCode]) room.deliveredClues[clue.targetCode] = [];

    const already = room.deliveredClues[clue.targetCode].some((d) => d.id === clue.id);
    if (!already) {
      room.deliveredClues[clue.targetCode].push({
        id: clue.id,
        text: clue.text,
        fromPlayerName: player.name,
        fromCardCode,
        deliveredAt: Date.now(),
      });

      // 即時通知目標卡牌的持牌人
      const targetOwner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(clue.targetCode));
      if (targetOwner && targetOwner.online) {
        const targets = targetOwner.socketIds ? [...targetOwner.socketIds] : [targetOwner.socketId];
        for (const sid of targets) {
          const sock = io.sockets.sockets.get(sid);
          if (sock) {
            sock.emit('room:clueReceived', {
              targetCode: clue.targetCode,
              fromPlayerName: player.name,
              text: clue.text,
            });
          }
        }
      }

      addSystemMessage(room, `📨 ${player.name} 將一條給 ${clue.targetCode} 的線索抄錄交付給隊友！`);
      broadcastRoomState(room);
    }

    callback?.({ ok: true, already });
  });

  // 切換劇本（限大廳 & 房主）
  onRequest('room:selectDeck', ({ deckId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以切換劇本' });
    if (room.status !== 'lobby') return callback?.({ error: '遊戲進行中無法切換劇本' });
    if (room.deck.isDevelopmentDeck || deckId === DEVELOPMENT_DECK_ID) {
      return callback?.({ error: '請從「開發測試」入口另開測試房' });
    }

    const deck = getDeckById(deckId);
    if (!deck) return callback?.({ error: '找不到指定的劇本' });

    room.deckId = deck.deckId;
    room.deck = deck;
    room.selectedCardCodes = deck.cards.map((c) => c.code);
    room.manualAssignments = {};
    addSystemMessage(room, `劇本已切換為「${deck.title}」（預設全選 ${deck.cards.length} 張牌卡）。`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 大廳踢除玩家（限大廳 & 房主／主持人，防鬧場暱稱）
  onRequest('room:kickPlayer', ({ targetPlayerId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以移除玩家' });
    if (room.status !== 'lobby') return callback?.({ error: '遊戲進行中無法移除玩家' });
    if (!targetPlayerId || targetPlayerId === room.hostId) return callback?.({ error: '無法移除房主自己' });

    const idx = room.players.findIndex((p) => p.id === targetPlayerId);
    if (idx === -1) return callback?.({ error: '找不到該玩家' });

    const [removed] = room.players.splice(idx, 1);
    for (const [code, pid] of Object.entries(room.manualAssignments || {})) {
      if (pid === targetPlayerId) delete room.manualAssignments[code];
    }

    if (removed.socketId) {
      io.to(removed.socketId).emit('room:kicked', { reason: '主持人已將你移出等待室，請重新掃碼並以正式名稱加入。' });
    }
    addSystemMessage(room, `主持人已將「${removed.name}」移出等待室。`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 開場挑選牌卡（限大廳 & 房主／主持人）
  onRequest('room:selectCards', ({ cardCodes }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以挑選牌卡' });
    if (room.status !== 'lobby') return callback?.({ error: '遊戲進行中無法變更牌卡' });
    if (!Array.isArray(cardCodes)) return callback?.({ error: '牌卡清單格式錯誤' });

    const validSet = new Set(room.deck.cards.map((c) => c.code));
    const cleaned = [...new Set(cardCodes.filter((code) => validSet.has(code)))];
    room.selectedCardCodes = cleaned;

    // 清除已取消勾選牌卡的手動指派
    const cleanedSet = new Set(cleaned);
    for (const code of Object.keys(room.manualAssignments || {})) {
      if (!cleanedSet.has(code)) {
        delete room.manualAssignments[code];
      }
    }

    callback?.({ ok: true, count: cleaned.length });
    broadcastRoomState(room);
  });

  // 設定發牌模式與手動指派（限大廳 & 房主／主持人）
  onRequest('room:setDealConfig', ({ dealMode, manualAssignments, exchangeSeconds }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以設定發牌方式' });
    if (room.status !== 'lobby') return callback?.({ error: '遊戲進行中無法變更發牌設定' });

    if (exchangeSeconds !== undefined) {
      if (!exchange.durations.includes(exchangeSeconds)) return callback({error:'請選擇有效的交換時間。'});
      room.exchangeSeconds = exchangeSeconds;
    }
    if (dealMode === 'random' || dealMode === 'manual') {
      room.dealMode = dealMode;
    }

    if (manualAssignments && typeof manualAssignments === 'object') {
      const validCardSet = new Set(room.deck.cards.map((c) => c.code));
      const validPlayerSet = new Set(room.players.filter((p) => p.role !== 'gm').map((p) => p.id));
      const next = {};
      for (const [code, pid] of Object.entries(manualAssignments)) {
        if (validCardSet.has(code) && pid && validPlayerSet.has(pid)) {
          next[code] = pid;
        }
      }
      room.manualAssignments = next;
    }

    callback?.({ ok: true, dealMode: room.dealMode });
    broadcastRoomState(room);
  });

  // 開始遊戲：支援隨機平均發牌／手動指定發牌 + 動態防斷鏈掛載線索
  onRequest('game:start', (payload, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以開始遊戲' });
    if (room.status !== 'lobby') return callback({error:'這一局已經開始。'});

    // 重新從硬碟載入最新劇本
    const latestDeck = getDeckById(room.deckId);
    if (latestDeck) room.deck = latestDeck;

    // 過濾出仍存在於最新劇本中的已選牌卡
    const validCodeSet = new Set(room.deck.cards.map((c) => c.code));
    const selectedCodes = (room.selectedCardCodes || []).filter((code) => validCodeSet.has(code));
    if (selectedCodes.length === 0) {
      return callback?.({ error: '請至少挑選 1 張牌卡再開始遊戲！' });
    }
    room.selectedCardCodes = selectedCodes;

    // 保留所有在線成員（含 GM），並檢查是否有一般玩家
    const onlineMembers = room.players.filter((p) => p.online);
    const activePlayers = onlineMembers.filter((p) => p.role !== 'gm');
    if (activePlayers.length === 0) {
      return callback?.({ error: '目前尚無一般玩家加入（主持人不拿手牌），請至少邀請 1 位玩家進入房間！' });
    }
    if (room.deck.isDevelopmentDeck) {
      const groups = new Set(room.deck.cards.filter((c) => c.linkedGroup && selectedCodes.includes(c.code)).map((c) => c.linkedGroup));
      for (const group of groups) {
        const cards = room.deck.cards.filter((c) => c.linkedGroup === group);
        if (cards.length !== 2 || !cards.every((c) => selectedCodes.includes(c.code))) {
          return callback?.({ error: '請一併選入雙卡任務的兩張牌' });
        }
      }
      if (groups.size && activePlayers.length < 2) {
        return callback?.({ error: '雙卡測試需要兩位玩家加入' });
      }
    }

    // 允許在 start 時附帶最新 dealMode / manualAssignments
    const effectiveDealMode =
      payload && (payload.dealMode === 'random' || payload.dealMode === 'manual')
        ? payload.dealMode
        : room.dealMode || 'random';
    room.dealMode = effectiveDealMode;

    const effectiveAssignments =
      payload && payload.manualAssignments && typeof payload.manualAssignments === 'object'
        ? payload.manualAssignments
        : room.manualAssignments || {};

    if (room.deck.isDevelopmentDeck && effectiveDealMode === 'manual') {
      const assignedGroups = new Map();
      const activeIds = new Set(activePlayers.map((p) => p.id));
      for (const card of room.deck.cards) {
        const assigned = effectiveAssignments[card.code];
        if (!card.linkedGroup || !selectedCodes.includes(card.code) || !activeIds.has(assigned)) continue;
        if (assignedGroups.get(card.linkedGroup) === assigned) {
          return callback?.({ error: '雙卡測試請將搭檔牌分給不同玩家' });
        }
        assignedGroups.set(card.linkedGroup, assigned);
      }
    }

    // 移除大廳中離線的幽靈成員
    room.players = onlineMembers;
    room.debrief = { active: false, index: 0, showAnswer: false, showInk: false, propIndex: 0 };
    room.shadowBlocksSolution = null;
    for (const p of room.players) {
      p.hand = [];
      p.solvedCount = 0;
    }

    if (effectiveDealMode === 'manual') {
      const playerMap = new Map(activePlayers.map((p) => [p.id, p]));
      const unassigned = [];
      for (const code of selectedCodes) {
        const assignedPid = effectiveAssignments[code];
        const target = assignedPid ? playerMap.get(assignedPid) : null;
        if (target) {
          target.hand.push(code);
        } else {
          unassigned.push(code);
        }
      }
      // 未手動指定的牌卡，隨機平均補發給目前手牌較少的玩家（雙子卡避開同一人）
      dealCodesSeparatingLinked(room, unassigned, activePlayers);
    } else {
      // 隨機洗牌並平均發給每位在線一般玩家（GM 不拿牌，雙子卡分給不同人）
      dealCodesSeparatingLinked(room, selectedCodes, activePlayers);
    }

    for (const p of activePlayers) {
      p.hand.sort();
    }

    // 防斷鏈動態掛載線索（僅 puzzle 模式需要；badge 模式線索已印在識別證上）
    if (room.deck.deckMode !== 'badge') {
      mountCluesForActiveCards(room);
    } else {
      room.runtimeClues = {};
    }

    room.status = 'playing';
    room.cardProgress = {};
    room.deliveredClues = {};
    room.playerInks = {};
    room.sharedSlots = [];
    room.latestBroadcast = null;
    room.finalParty = null;
    // The live UI requests an opening. Simulations can still deal immediately.
    room.startedAt = Date.now() + (payload.countdown === true ? 3700 : 0);
    const seconds = room.deck.deckMode === 'badge' ? 0 : room.exchangeSeconds ?? (payload.countdown === true ? 60 : 0);
    exchange.schedule(room, seconds ? room.startedAt + seconds * 1000 : 0, broadcastRoomState);
    room.finishedAt = null;
    room.wrongAttempts = 0;
    room.hintsUsed = 0;

    const modeLabel = effectiveDealMode === 'manual' ? '依主持人指定配置' : '隨機平均分配';
    const missionTotal = getActiveMissions(room).length;
    addSystemMessage(
      room,
      room.deck.deckMode === 'badge'
        ? `🚀 遊戲開始！共 ${selectedCodes.length} 張角色識別證已${modeLabel}給 ${activePlayers.length} 位玩家，共有 ${missionTotal} 道任務等待聯手破解！`
        : `🚀 遊戲開始！本次挑選 ${selectedCodes.length} 張牌卡已${modeLabel}給 ${activePlayers.length} 位玩家，所需線索已自動掛載防斷鏈，請聯手解開所有謎題！`
    );
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 實體任務只允許持牌人送出驗收。
  onRequest('game:review', ({cardCode}, reply) => {
    const {room,player}=getRoomAndPlayer(socket);
    if (!player || room?.status!=='playing' || player.role==='gm') return reply({error:'目前不能送出驗收'});
    const item=getActiveMissions(room).find(m=>m.missionCode===cardCode);
    if (item?.verifyType!=='gm-approve' || !player.hand.includes(item.cardCode)) return reply({error:'請由實體任務持牌人送出'});
    const progress=room.cardProgress[item.missionCode] ??= {};
    if (progress.solved) return reply({error:'任務已完成'});
    if (!progress.reviewAt) {
      progress.reviewAt=progress.lastActivity=Date.now();
      broadcastRoomState(room);
    }
    reply({ok:true});
  });

  onRequest('game:submitAnswer', ({ cardCode, answer }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });
    if (player.role === 'gm') {
      return callback?.({ error: '主持人無法直接作答，如需幫玩家過關請使用中控台的「審核／強制過關」。' });
    }

    const activeMissions = getActiveMissions(room);
    const mission = activeMissions.find((m) => m.missionCode === cardCode || m.cardCode === cardCode);
    if (!mission) {
      return callback?.({ error: '該任務不在本局範圍內' });
    }

    // 只有擁有該張任務卡牌的玩家本人才能回答
    if (!player.hand.includes(mission.cardCode)) {
      return callback?.({ error: '只有持有該張任務卡牌的玩家本人才能作答！' });
    }

    if (mission.verifyType === 'gm-approve') {
      return callback?.({ error: '此任務為實體成品驗收題，請完成後直接交給主持人（GM）審核過關！' });
    }

    const mCode = mission.missionCode;
    if (room.cardProgress[mCode]?.solved) {
      return callback?.({ error: `${mCode} 已經解開過了！` });
    }

    // 簡易防連點冷卻（2 秒）
    const now = Date.now();
    if (now - player.lastWrongAt < 2000) {
      return callback?.({ error: '請稍等 2 秒再重新嘗試作答。' });
    }

    const userAns = normalizeAnswer(answer);
    if (!userAns) return callback?.({ error: '請輸入答案' });

    const validAnswers = (mission.answers || []).map(normalizeAnswer);
    const isCorrect = validAnswers.includes(userAns);

    if (isCorrect) {
      room.cardProgress[mCode] = {
        ...(room.cardProgress[mCode] || {}),
        solved: true,
        solvedBy: player.name,
        creditedId: player.id,
        solvedAt: now,
      };
      player.solvedCount = (player.solvedCount || 0) + 1;

      const {total:totalActive, solved:totalSolved} = partyRound(room, activeMissions);
      addSystemMessage(
        room,
        `🎉 ${player.name} 解開了 ${mCode}（${mission.title || ''}）！目前進度 ${totalSolved} / ${totalActive}`
      );

      if (mission.onSolveNotice) {
        addSystemMessage(room, mission.onSolveNotice);
        io.to(room.id).emit('room:gmAlert', {
          kind: 'broadcast',
          title: '📦 任務連動道具通知',
          text: mission.onSolveNotice,
        });
      }

      if (totalSolved >= totalActive) {
        room.status = 'finished';
        room.finishedAt = now;
        addSystemMessage(room, `🏆 恭喜全隊！本局全部 ${totalActive} 道任務已全數解開，挑戰成功！`);
      }

      io.to(room.id).emit('board:celebrate', {
        cardCode: mCode,
        cardCodes: [mCode],
        solverId: player.id,
        title: mission.title || mCode,
        solverName: player.name,
        solvedCount: totalSolved,
        totalCount: totalActive,
        isVictory: totalSolved >= totalActive,
      });

      const steleText = solvedSteleText(room.deck.cards.find(c => c.code === mission.cardCode), room.cardProgress[mCode]);
      callback?.({ ok: true, correct: true, cardCode: mCode, steleText });
      broadcastRoomState(room);
    } else {
      room.wrongAttempts += 1;
      player.lastWrongAt = now;
      io.to(room.id).emit('board:wrong', {
        cardCode: mCode,
        playerName: player.name,
        wrongAttempts: room.wrongAttempts,
      });
      callback?.({ ok: true, correct: false, message: `「${answer}」不是 ${mCode} 的正確答案，請再核對線索！` });
      broadcastRoomState(room);
    }
  });

  // B5 阿拉丁 3D 積木模擬器規則驗證（不限定單一擺法，驗證 6 塊合法旋轉、零重疊、落地相連、且前／上／左三視圖 100% 吻合）
  const SB_TARGETS = {
    front: [
      [1, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 0, 0, 1],
      [1, 1, 1, 1],
    ],
    top: [
      [1, 1, 1, 1],
      [1, 1, 0, 1],
      [1, 0, 0, 1],
      [1, 1, 1, 1],
    ],
    left: [
      [1, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 0, 0, 1],
      [1, 1, 1, 1],
    ],
  };
  const SB_BASE_PIECES = {
    black:  [[0,0,0],[0,1,0],[0,2,0],[0,3,0],[1,3,0],[2,3,0]],
    yellow: [[0,0,0],[1,0,0],[2,0,0],[3,0,0],[0,1,0]],
    brown:  [[0,0,0],[1,0,0],[2,0,0],[3,0,0],[1,1,0]],
    white:  [[0,0,0],[1,0,0],[1,1,0],[2,1,0],[2,2,0]],
    green:  [[0,0,0],[1,0,0],[2,0,0],[0,1,0]],
    blue:   [[0,0,0],[1,0,0]],
  };
  const sbNormalize = (cells) => {
    let mx = Infinity, my = Infinity, mz = Infinity;
    for (const [x, y, z] of cells) {
      if (x < mx) mx = x;
      if (y < my) my = y;
      if (z < mz) mz = z;
    }
    return cells
      .map(([x, y, z]) => [x - mx, y - my, z - mz])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  };
  const sbOrientSets = {};
  for (const [pid, base] of Object.entries(SB_BASE_PIECES)) {
    const rX = ([x, y, z]) => [x, -z, y];
    const rY = ([x, y, z]) => [z, y, -x];
    const rZ = ([x, y, z]) => [-y, x, z];
    const ap = (arr, fn) => arr.map(fn);
    const faces = [
      (a) => a,
      (a) => ap(a, rX),
      (a) => ap(ap(a, rX), rX),
      (a) => ap(ap(ap(a, rX), rX), rX),
      (a) => ap(a, rY),
      (a) => ap(ap(ap(a, rY), rY), rY),
    ];
    const set = new Set();
    for (const f of faces) {
      let c = f(base);
      for (let i = 0; i < 4; i++) {
        set.add(JSON.stringify(sbNormalize(c)));
        c = ap(c, rZ);
      }
    }
    sbOrientSets[pid] = set;
  }

  function validateShadowBlocksSubmission(placements) {
    if (!Array.isArray(placements) || placements.length !== 6) {
      return { ok: false, message: '請先將全部 6 塊積木都放入 4×4×4 底座中！' };
    }
    const seenIds = new Set();
    const cellSet = new Set();
    const allCells = [];
    const F = Array.from({ length: 4 }, () => Array(4).fill(0));
    const T = Array.from({ length: 4 }, () => Array(4).fill(0));
    const L = Array.from({ length: 4 }, () => Array(4).fill(0));

    for (const item of placements) {
      const pid = item && item.id;
      const cells = item && item.cells;
      if (!SB_BASE_PIECES[pid] || seenIds.has(pid) || !Array.isArray(cells)) {
        return { ok: false, message: '積木資料格式不正確，請重新確認 6 塊積木！' };
      }
      seenIds.add(pid);
      for (const pt of cells) {
        if (!Array.isArray(pt) || pt.length !== 3) {
          return { ok: false, message: '積木座標格式錯誤！' };
        }
        const [x, y, z] = pt;
        if (![x, y, z].every((n) => Number.isInteger(n) && n >= 0 && n <= 3)) {
          return { ok: false, message: '有積木超出 4×4×4 底座範圍，請調整位置！' };
        }
        const key = `${x},${y},${z}`;
        if (cellSet.has(key)) {
          return { ok: false, message: '有積木互相重疊（穿模），請分開後再提交！' };
        }
        cellSet.add(key);
        allCells.push([x, y, z]);
        F[3 - y][x] = 1;
        T[z][x] = 1;
        L[3 - y][z] = 1;
      }
      if (!sbOrientSets[pid].has(JSON.stringify(sbNormalize(cells)))) {
        return { ok: false, message: `積木 ${pid} 形狀不合法！` };
      }
    }

    // 嚴格物理重力支撐檢查：每塊積木必須至少有一格踩在地面 (y=0) 或正下方 (y-1) 踩在已穩固的積木上
    const cellToId = new Map();
    for (const item of placements) {
      for (const [x, y, z] of item.cells) {
        cellToId.set(`${x},${y},${z}`, item.id);
      }
    }
    const groundedPieces = new Set();
    for (const item of placements) {
      if (item.cells.some(([, y]) => y === 0)) {
        groundedPieces.add(item.id);
      }
    }
    let supportChanged = true;
    while (supportChanged) {
      supportChanged = false;
      for (const item of placements) {
        if (groundedPieces.has(item.id)) continue;
        for (const [x, y, z] of item.cells) {
          if (y > 0) {
            const belowId = cellToId.get(`${x},${y - 1},${z}`);
            if (belowId && groundedPieces.has(belowId)) {
              groundedPieces.add(item.id);
              supportChanged = true;
              break;
            }
          }
        }
      }
    }
    if (groundedPieces.size !== placements.length) {
      return { ok: false, message: '有積木騰空未著地！請確保每塊積木都踩在底座或其他積木上方。' };
    }

    // 含上層壓重傳遞之完整剛體靜力學檢查（由上而下分配負重至下方支撐面凸包）
    const cross2d = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const inSupportHull = (cx, cz, supportCells) => {
      if (supportCells.length === 0) return false;
      const pts = [];
      for (const s of supportCells) {
        pts.push([s.x, s.z], [s.x + 1, s.z], [s.x + 1, s.z + 1], [s.x, s.z + 1]);
      }
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const lower = [];
      for (const p of pts) {
        while (lower.length >= 2 && cross2d(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
      }
      const upper = [];
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross2d(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
      }
      const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
      for (let i = 0; i < hull.length; i++) {
        if (cross2d(hull[i], hull[(i + 1) % hull.length], [cx, cz]) < -1e-6) return false;
      }
      return true;
    };

    const pieceMap = new Map();
    const deps = new Map();
    const loads = new Map();
    for (const item of placements) {
      pieceMap.set(item.id, item);
      deps.set(item.id, new Set());
      loads.set(item.id, item.cells.map(([x, y, z]) => ({ x: x + 0.5, z: z + 0.5, w: 1 })));
    }
    for (const item of placements) {
      for (const [x, y, z] of item.cells) {
        if (y > 0) {
          const belowId = cellToId.get(`${x},${y - 1},${z}`);
          if (belowId && belowId !== item.id) deps.get(belowId).add(item.id);
        }
      }
    }

    const remaining = new Set(placements.map((p) => p.id));
    const nameMap = { black: '黑', yellow: '黃', white: '白', brown: '棕', green: '綠', blue: '藍' };
    const unbalancedNames = [];
    while (remaining.size > 0) {
      let pick = null;
      for (const id of remaining) {
        let hasAbove = false;
        for (const a of deps.get(id)) {
          if (remaining.has(a)) { hasAbove = true; break; }
        }
        if (!hasAbove) { pick = id; break; }
      }
      if (!pick) pick = [...remaining][0];
      remaining.delete(pick);

      const item = pieceMap.get(pick);
      const sup = [];
      for (const [x, y, z] of item.cells) {
        if (y === 0) sup.push({ x, z, belowId: null });
        else {
          const belowId = cellToId.get(`${x},${y - 1},${z}`);
          if (belowId && belowId !== pick) sup.push({ x, z, belowId });
        }
      }
      const ld = loads.get(pick);
      const totalW = ld.reduce((s, t) => s + t.w, 0);
      const cx = ld.reduce((s, t) => s + t.x * t.w, 0) / totalW;
      const cz = ld.reduce((s, t) => s + t.z * t.w, 0) / totalW;

      if (!inSupportHull(cx, cz, sup)) {
        unbalancedNames.push(nameMap[pick] || pick);
        continue;
      }

      const supCenters = sup.map((s) => ({ ...s, sx: s.x + 0.5, sz: s.z + 0.5 }));
      const invDists = supCenters.map((s) => 1 / (Math.hypot(cx - s.sx, cz - s.sz) + 0.15));
      const sumInv = invDists.reduce((a, b) => a + b, 0);
      supCenters.forEach((s, idx) => {
        if (s.belowId && loads.has(s.belowId)) {
          loads.get(s.belowId).push({ x: s.sx, z: s.sz, w: totalW * (invDists[idx] / sumInv) });
        }
      });
    }
    if (unbalancedNames.length > 0) {
      return {
        ok: false,
        message: `${unbalancedNames.join('、')}積木（含承重）重心不穩會傾倒！請調整支撐位置。`,
      };
    }

    // 比對前／上／左三視圖
    const mismatch = [];
    const sameGrid = (a, b) => a.every((row, r) => row.every((v, c) => v === b[r][c]));
    if (!sameGrid(F, SB_TARGETS.front)) mismatch.push('前視圖');
    if (!sameGrid(T, SB_TARGETS.top)) mismatch.push('上視圖');
    if (!sameGrid(L, SB_TARGETS.left)) mismatch.push('左視圖');
    if (mismatch.length > 0) {
      return {
        ok: false,
        message: `${mismatch.join('、')}尚未吻合！請與神仙教母核對目標三視圖。`,
      };
    }
    return { ok: true };
  }

  onRequest('game:submitShadowBlocks', ({ cardCode = 'B5', placements }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });
    if (player.role === 'gm') return callback?.({ error: '主持人請使用中控台審核過關' });

    const activeMissions = getActiveMissions(room);
    const mission = activeMissions.find((m) => m.missionCode === cardCode || m.cardCode === cardCode);
    if (room.deck.deckMode !== 'badge' || mission?.missionCode !== 'B5') return callback?.({ error: '找不到任務 B5' });
    if (!player.hand.includes(mission.cardCode)) {
      return callback?.({ error: '只有持有阿拉丁（B5）卡片的玩家才能提交立體作品！' });
    }
    const mCode = mission.missionCode;
    if (room.cardProgress[mCode]?.solved) {
      return callback?.({ ok: true, correct: true, alreadySolved: true });
    }

    const now = Date.now();
    if (player.lastWrongAt && now - player.lastWrongAt < 2500) {
      const waitSec = Math.ceil((2500 - (now - player.lastWrongAt)) / 1000);
      return callback?.({ error: `驗證冷卻中，請等待 ${waitSec} 秒後再試` });
    }

    const check = validateShadowBlocksSubmission(placements);
    if (check.ok) {
      room.cardProgress[mCode] = {
        ...(room.cardProgress[mCode] || {}),
        solved: true,
        solvedBy: player.name,
        creditedId: player.id,
        solvedAt: now,
      };
      room.shadowBlocksSolution = {
        playerName: player.name,
        solvedAt: now,
        placements,
      };
      player.solvedCount = (player.solvedCount || 0) + 1;
      addSystemMessage(room, `🧊 ${player.name} 以 3D 積木模擬器成功拼出 ${mCode}（${mission.title}）！`);

      const {total:totalActive, solved:totalSolved} = partyRound(room, activeMissions);
      if (totalSolved >= totalActive) {
        room.status = 'finished';
        room.finishedAt = now;
        addSystemMessage(room, `🏆 恭喜全隊！在 ${player.name} 破解最後一題後，全部 ${totalActive} 道任務已完成！`);
      }

      io.to(room.id).emit('board:celebrate', {
        cardCode: mCode,
        cardCodes: [mCode],
        solverId: player.id,
        title: mission.title || mCode,
        solverName: player.name,
        solvedCount: totalSolved,
        totalCount: totalActive,
        isVictory: totalSolved >= totalActive,
      });

      callback?.({ ok: true, correct: true, cardCode: mCode });
      broadcastRoomState(room);
    } else {
      room.wrongAttempts += 1;
      player.lastWrongAt = now;
      io.to(room.id).emit('board:wrong', {
        cardCode: mCode,
        playerName: player.name,
        wrongAttempts: room.wrongAttempts,
      });
      callback?.({ ok: true, correct: false, message: check.message });
      broadcastRoomState(room);
    }
  });

  // 互動小遊戲操作與驗證（支援魔藥調配台、天平秤重、暗室迷宮、怪獸點餐機）
  // A pointer belongs only to the current pair. Never store it or broadcast a
  // room snapshot, which could interrupt a teammate's gesture on the board.
  let lastShadowPing = 0;
  onRequest('game:shadowPing', ({ cardCode, floor, attempts, x, y }) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (room?.status !== 'playing' || !player || player.role === 'gm' ||
        typeof cardCode !== 'string' || !player.hand.includes(cardCode)) return;
    const state = room.minigameStates?.[cardCode];
    if (state?.type !== 'shadow-maze' || state.stageClear || room.cardProgress[cardCode]?.solved ||
        floor !== state.floorIdx || attempts !== (state.attempts || 0) ||
        ![x, y].every(n => Number.isInteger(n) && n >= 0 && n < 6)) return;
    const now = Date.now();
    if (now - lastShadowPing < 250) return;
    lastShadowPing = now;
    for (const peer of room.players) {
      if (!peer.online || peer.role === 'gm') continue;
      const code = peer.hand.find(c => c !== cardCode && room.minigameStates[c] === state);
      if (!code) continue;
      for (const sid of peer.socketIds?.size ? peer.socketIds : [peer.socketId]) {
        io.sockets.sockets.get(sid)?.emit('game:shadowPing', { cardCode: code, floor, attempts, x, y });
      }
    }
  });

  onRequest('game:minigameAction', ({ cardCode, action, payload }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });
    if (player.role === 'gm') return callback?.({ error: '主持人無法直接操作小遊戲' });

    const activeMissions = getActiveMissions(room);
    const mission = activeMissions.find((m) => m.missionCode === cardCode || m.cardCode === cardCode);
    if (!mission) return callback?.({ error: '該任務不在本局範圍內' });
    if (!player.hand.includes(mission.cardCode)) {
      return callback?.({ error: '只有持有該張任務卡牌的玩家本人才能操作機關！' });
    }

    const mCode = mission.missionCode;
    if (room.cardProgress[mCode]?.solved) {
      return callback?.({ ok: true, solved: true, alreadySolved: true });
    }

    if (!room.minigameStates || !room.minigameStates[mCode]) {
      return callback?.({ error: '此任務沒有互動小遊戲狀態' });
    }

    const cardDef = room.deck && room.deck.cards.find((c) => c.code === mCode);
    const minigameState = room.minigameStates[mCode];
    const guard = ['symbol-lock','seismic-locator','curtain-call'].includes(minigameState.type);
    const cdMs = guard ? [3000,5000,10000][Math.min(2,minigameState.failedChecks || 0)] : cardDef?.wrongCooldownMs ?? 1800;
    const now = Date.now();
    if (action === 'submit' && now < minigameState.submitAfter) {
      const remMs = minigameState.submitAfter - now;
      const waitSec = Math.ceil(remMs / 1000);
      return callback?.({ error: `冷卻中，請稍候 ${waitSec} 秒再試！`, cooldownMs: remMs });
    }

    if (['magnet-twins', 'shadow-maze', 'portal-box', 'phase-bridge', 'prism-relay', 'seal-boundary', 'star-chart', 'parallel-mosaic', 'time-echo', 'twin-cube', 'deep-dive', 'twin-water', 'forbidden-alchemy', 'energy-cores', 'silent-symphony', ...planGames, 'suntrail', 'twin-lift', 'twin-screw', 'duck-home'].includes(minigameState.type)) {
      payload = { ...payload, role: cardDef?.twinRole, previewAll: false };
    }
    if (cardDef) traffic.action(room, cardDef);
    const beforeFloor = floorInfo(minigameState).mgFloor;
    const res = runMissionAction(minigameState, action, payload);
    if (res.error) return callback?.({ error: res.error });
    const moved = new Set();
    for (const item of activeMissions) {
      if (item.missionCode===mCode || (cardDef?.linkedGroup && room.minigameStates[item.missionCode]===minigameState)) {
        moved.add(item.missionCode);
        (room.cardProgress[item.missionCode] ??= {}).lastActivity=now;
      }
    }

    const replacedNext = (res.rerolled && res.nextState) ? res.nextState : res.replacedState;
    if (replacedNext) {
      room.minigameStates[mCode] = replacedNext;
      const updatedCarriers = minigameState.type === 'balance-scale' ? [] :
        syncRuntimeCluesForCard(room, mCode, replacedNext.clues);
      if (updatedCarriers.length) {
        room.clueCalls?.delete(mCode);
        const progress = room.cardProgress[mCode] ??= {};
        progress.clueRevision = (progress.clueRevision || 0) + 1;
      }
      if (action === 'submit') {
        room.wrongAttempts += 1;
        replacedNext.submitAfter = now + cdMs;
        io.to(room.id).emit('board:wrong', {
          cardCode: mCode,
          playerName: player.name,
          wrongAttempts: room.wrongAttempts,
        });
      }
      const isPoke = room.deck && (room.deck.deckId === POKEMON_DECK_ID || room.deck.isDevelopmentDeck);
      const roleName = room.cardRoles && room.cardRoles[mCode] ? room.cardRoles[mCode].name : '';
      const displayLabel = isPoke && roleName ? roleName : `${mCode}（${mission.title || ''}）`;

      if (updatedCarriers.length > 0) {
        addSystemMessage(room, `🔄 ${player.name} 重置了 ${displayLabel}，相關線索已即時更新！`);
        io.to(room.id).emit('room:clueUpdated', {
          targetCode: mCode,
          title: isPoke && roleName ? roleName : mission.title || mCode,
          displayLabel,
          triggeredBy: player.name,
          carrierCodes: updatedCarriers,
        });
      }
      broadcastRoomState(room);
      return callback?.({
        ok: true,
        solved: false,
        rerolled: true,
        wrongSubmit: action === 'submit',
        cooldownMs: action === 'submit' ? cdMs : 0,
        message: res.message,
        clientState: getClientMinigameState(room.minigameStates[mCode],cardDef?.twinRole),
      });
    }

    if (res.wrongSubmit && !res.solved) {
      room.wrongAttempts += 1;
      minigameState.submitAfter = now + cdMs;
      if (guard) minigameState.failedChecks = (minigameState.failedChecks || 0) + 1;
      io.to(room.id).emit('board:wrong', {
        cardCode: mCode,
        playerName: player.name,
        wrongAttempts: room.wrongAttempts,
      });
      broadcastRoomState(room);
      return callback?.({
        ok: true,
        solved: false,
        rerolled: false,
        wrongSubmit: true,
        retriesLeft: res.retriesLeft,
        cooldownMs: cdMs,
        message: res.message,
        clientState: getClientMinigameState(room.minigameStates[mCode],cardDef?.twinRole),
      });
    }

    if (res.solved) {
      const groupCards =
        cardDef && cardDef.linkedGroup
          ? getActiveCards(room).filter((ac) => ac.linkedGroup === cardDef.linkedGroup)
          : [cardDef || { code: mCode }];
      for (const gc of groupCards) {
        if (!room.cardProgress[gc.code]?.solved) {
          const gcOwner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(gc.code));
          room.cardProgress[gc.code] = {
            ...(room.cardProgress[gc.code] || {}),
            solved: true,
            solvedBy: player.name,
            creditedId: gcOwner?.id,
            completedBy: gcOwner?.name,
            solvedAt: now,
          };
          if (gcOwner) gcOwner.solvedCount = (gcOwner.solvedCount || 0) + 1;
        }
      }

      const isPoke = room.deck && (room.deck.deckId === POKEMON_DECK_ID || room.deck.isDevelopmentDeck);
      const roleName = room.cardRoles && room.cardRoles[mCode] ? room.cardRoles[mCode].name : '';
      const displayLabel = isPoke && roleName ? `${roleName}（${mission.title || ''}）` : `${mCode}（${mission.title || ''}）`;

      const {total:totalActive, solved:totalSolved} = partyRound(room, activeMissions);
      const news = groupCards.length > 1
        ? groupCards.map(c=>room.cardProgress[c.code].completedBy).join(' × ') + ' 聯手破解《' + mission.title.split('・')[0] + '》'
        : player.name + ' 破解了互動機關 ' + displayLabel;
      addSystemMessage(room, `🎮 ${news}！目前進度 ${totalSolved} / ${totalActive}`);

      if (totalSolved >= totalActive) {
        room.status = 'finished';
        room.finishedAt = now;
        addSystemMessage(room, `🏆 恭喜全隊！本局全部 ${totalActive} 道任務已全數解開，挑戰成功！`);
      }

      io.to(room.id).emit('board:celebrate', {
        cardCode: mCode,
        cardCodes: groupCards.map((gc) => gc.code),
        solverId: player.id,
        title: mission.title || mCode,
        solverName: player.name,
        solvedCount: totalSolved,
        totalCount: totalActive,
        isVictory: totalSolved >= totalActive,
      });

      broadcastRoomState(room);
      return callback?.({
        ok: true,
        solved: true,
        message: res.message,
        clientState: getClientMinigameState(room.minigameStates[mCode],cardDef?.twinRole),
      });
    }

    const simpleMove = usesWallSlots(room) && cardDef && !res.floorCleared &&
      beforeFloor === floorInfo(minigameState).mgFloor;
    broadcastRoomState(room, false, { moved: simpleMove ? moved : null });
    const revision = socket.handshake.auth?.syncAck && stream.revision(socket);
    return callback?.({
      ok: true,
      solved: false,
      hitTrap: !!res.hitTrap,
      hitWall: !!res.hitWall,
      floorCleared: !!res.floorCleared,
      conflictIds: res.conflictIds || [],
      conflictSide: res.conflictSide || null,
      result: res.result || null,
      message: res.message,
      ...(revision ? { revision } : { clientState: getClientMinigameState(room.minigameStates[mCode],cardDef?.twinRole) }),
    });
  });

  // 取消一般玩家幫全隊開提示功能（統一由主持人透過 gm:pushHint 或現場口頭給予提示）
  onRequest('game:revealHint', (_, callback) => {
    return callback?.({ error: '已取消玩家開啟提示功能，需要提示請直接詢問主持人（GM）！' });
  });

  // GM 專用：手動推送提示（可附帶自訂提示文字，或使用內建提示）
  onRequest('gm:pushHint', ({ cardCode, customHint }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.role !== 'gm') return callback?.({ error: '只有主持人可以執行此操作' });
    if (room.status !== 'playing') return callback?.({ error: '僅在遊戲進行中可用' });

    const mission = getActiveMissions(room).find((m) => m.missionCode === cardCode || m.cardCode === cardCode);
    if (!mission) return callback?.({ error: '該任務不在本局範圍內' });

    const mCode = mission.missionCode;
    const trimmedCustom = (customHint || '').trim().slice(0, 300);
    (room.cardProgress[mCode] ??= {}).lastActivity = Date.now();
    const alreadyRevealed = !!room.cardProgress[mCode]?.hintRevealed;

    room.cardProgress[mCode] = {
      ...(room.cardProgress[mCode] || {}),
      hintRevealed: true,
      ...(trimmedCustom ? { customHint: trimmedCustom } : {}),
    };

    if (!alreadyRevealed) {
      room.hintsUsed += 1;
    }

    const hintText = trimmedCustom || room.cardProgress[mCode].customHint || mission.hint || '此題沒有額外提示';
    const label = mission.linkedGroup ? mission.title.split('・')[0] : mCode + '（' + (mission.title || '') + '）';
    addSystemMessage(room, `💡 主持人推送了 ${label} 的提示：${hintText}`);
    io.to(room.id).emit('room:gmAlert', {
      kind: 'hint',
      title: `💡 主持人推送了 ${mission.linkedGroup ? label : mCode} 的提示`,
      text: hintText,
    });
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // GM 專用：審核實體過關／強制過關
  onRequest('gm:forceSolve', ({ cardCode }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.role !== 'gm') return callback?.({ error: '只有主持人可以執行此操作' });
    if (room.status !== 'playing') return callback?.({ error: '僅在遊戲進行中可用' });

    const activeMissions = getActiveMissions(room);
    const mission = activeMissions.find((m) => m.missionCode === cardCode || m.cardCode === cardCode);
    if (!mission) return callback?.({ error: '該任務不在本局範圍內' });

    const mCode = mission.missionCode;
    if (room.cardProgress[mCode]?.solved) return callback?.({ error: `${mCode} 已經解開過了` });

    const now = Date.now();
    const isPhysicalApprove = mission.verifyType === 'gm-approve';
    const owner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(mission.cardCode));
    const solverLabel = isPhysicalApprove && owner ? `${owner.name}（主持人審核通過）` : '主持人（強制過關）';

    const group = mission.linkedGroup
      ? activeMissions.filter(m=>m.linkedGroup===mission.linkedGroup) : [mission];
    for (const item of group) {
      const holder = room.players.find(p=>p.hand.includes(item.cardCode));
      room.cardProgress[item.missionCode] = {
        ...room.cardProgress[item.missionCode],
        solved: true,
        solvedBy: solverLabel,
        completedBy: holder?.name,
        creditedId: isPhysicalApprove ? owner?.id : null,
        forceSolved: !isPhysicalApprove,
        solvedAt: now,
      };
    }
    if (isPhysicalApprove && owner) {
      owner.solvedCount = (owner.solvedCount || 0) + 1;
    }

    const {total:totalActive, solved:totalSolved} = partyRound(room, activeMissions);

    const topic = group.length > 1
      ? '《' + mission.title.split('・')[0] + '》' + group.map(m=>room.cardProgress[m.missionCode].completedBy).join(' × ')
      : mCode + '（' + (mission.title || '') + '）';
    addSystemMessage(
      room,
      isPhysicalApprove
        ? `✅ 主持人已審核通過 ${mCode}（${mission.title || ''}）實體作品！目前進度 ${totalSolved} / ${totalActive}`
        : `⚡ 主持人將 ${topic} 設為強制過關！目前進度 ${totalSolved} / ${totalActive}`
    );

    if (mission.onSolveNotice) {
      addSystemMessage(room, mission.onSolveNotice);
    }

    io.to(room.id).emit('room:gmAlert', {
      kind: 'forceSolve',
      title: isPhysicalApprove ? `✅ ${mCode} 實體審核通過` : `⚡ ${mCode} 已由主持人強制過關`,
      text: mission.onSolveNotice || `${mission.title || mCode} 已標記為完成。`,
    });

    if (totalSolved >= totalActive) {
      room.status = 'finished';
      room.finishedAt = now;
      addSystemMessage(room, `🏆 本局全部 ${totalActive} 道任務已完成，遊戲結束！`);
    }

    io.to(room.id).emit('board:celebrate', {
      cardCode: mCode,
      cardCodes: group.map(m=>m.missionCode),
      title: mission.title || mCode,
      solverName: solverLabel,
      solvedCount: totalSolved,
      totalCount: totalActive,
      isVictory: totalSolved >= totalActive,
    });

    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // GM 專用：發送全場廣播公告
  onRequest('gm:broadcast', ({ text }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.role !== 'gm') return callback?.({ error: '只有主持人可以發送全場廣播' });

    const clean = (text || '').trim().slice(0, 300);
    if (!clean) return callback?.({ error: '請輸入廣播內容' });

    const broadcastObj = {
      id: crypto.randomBytes(6).toString('hex'),
      text: clean,
      sender: player.name,
      time: nowTimeStr(),
    };
    room.latestBroadcast = broadcastObj;

    room.chat.push({
      id: broadcastObj.id,
      type: 'gm',
      sender: `📢 主持人 ${player.name}`,
      text: clean,
      time: broadcastObj.time,
    });
    if (room.chat.length > 150) {
      room.chat.shift();
    }

    io.to(room.id).emit('room:gmAlert', {
      kind: 'broadcast',
      title: `📢 主持人廣播`,
      text: clean,
    });
    io.to(room.id).emit('board:broadcast', {
      text: clean,
      sender: player.name,
      time: broadcastObj.time,
    });
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 輔助：更新大螢幕復盤狀態（GM 手機遙控與大螢幕直接點擊共用）
  function applyDebriefControl(room, payload = {}) {
    const activeMissions = getActiveMissions(room);
    const total = activeMissions.length;
    const d = getDebriefState(room);
    const action = payload.action;

    if (action === 'enter') {
      d.active = true;
      if (typeof payload.index === 'number' && total > 0) {
        d.index = Math.max(0, Math.min(total - 1, payload.index));
      } else if (d.index >= total) {
        d.index = 0;
      }
      d.showAnswer = false;
      d.propIndex = 0;
    } else if (action === 'exit') {
      d.active = false;
    } else if (action === 'prev' && total > 0) {
      d.active = true;
      d.index = (d.index - 1 + total) % total;
      d.showAnswer = false;
      d.propIndex = 0;
    } else if (action === 'next' && total > 0) {
      d.active = true;
      d.index = (d.index + 1) % total;
      d.showAnswer = false;
      d.propIndex = 0;
    } else if (action === 'goto' && total > 0) {
      d.active = true;
      const idx = Number(payload.index);
      if (Number.isFinite(idx)) {
        d.index = Math.max(0, Math.min(total - 1, idx));
        d.showAnswer = false;
        d.propIndex = 0;
      }
    } else if (action === 'toggleAnswer') {
      d.showAnswer = typeof payload.showAnswer === 'boolean' ? payload.showAnswer : !d.showAnswer;
    } else if (action === 'toggleInk') {
      d.showInk = typeof payload.showInk === 'boolean' ? payload.showInk : !d.showInk;
    } else if (action === 'setProp') {
      const pIdx = Number(payload.propIndex);
      if (Number.isFinite(pIdx) && pIdx >= 0) {
        d.propIndex = pIdx;
      }
    }
    return d;
  }

  // GM 專用：時間到提前結束本局（可選擇直接開啟大螢幕復盤）
  onRequest('gm:finishGame', ({ enterDebrief = true } = {}, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.role !== 'gm') return callback?.({ error: '只有主持人可以結束本局' });
    if (room.status === 'lobby') return callback?.({ error: '尚未開始遊戲' });
    exchange.schedule(room, 0);

    if (room.status !== 'finished') {
      room.status = 'finished';
      room.finishedAt = Date.now();
      const activeMissions = getActiveMissions(room);
      const {solved,total} = getPartyState(room, activeMissions);
      addSystemMessage(
        room,
        `⏹️ 主持人已結束本局（完成 ${solved} / ${total} 關）${enterDebrief ? '，進入復盤解說！' : '。'}`
      );
    }
    if (enterDebrief) {
      applyDebriefControl(room, { action: 'enter', index: 0 });
    }
    callback?.({ ok: true, debrief: getDebriefState(room) });
    broadcastRoomState(room);
  });

  // GM 專用：手機簡報遙控器控制大螢幕復盤（上一題 / 下一題 / 揭曉答案 / 顯示學生筆跡 / 切道具）
  onRequest('gm:debriefControl', (payload, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.role !== 'gm') return callback?.({ error: '只有主持人可以遙控大螢幕復盤' });
    if (room.status !== 'finished') return callback?.({ error: '請先結束本局遊戲再啟動大螢幕復盤' });

    const d = applyDebriefControl(room, payload || {});
    callback?.({ ok: true, debrief: { ...d } });
    broadcastRoomState(room);
  });

  // 大螢幕端直接操作復盤（僅限本局 status === 'finished' 後解鎖，方便老師在講台直接點或按方向鍵）
  onRequest('board:debriefControl', (payload, callback) => {
    const roomId = socket.data?.boardRoomId || socket.data?.roomId;
    const room = roomId ? rooms.get(roomId) : null;
    if (!room) return callback?.({ error: '未連線到房間' });
    if (room.status !== 'finished') return callback?.({ error: '遊戲尚未結束，無法開啟復盤' });

    const d = applyDebriefControl(room, payload || {});
    callback?.({ ok: true, debrief: { ...d } });
    broadcastRoomState(room);
  });

  // 切換卡牌「放到桌面共享 / 從桌面收回」
  onRequest('game:toggleShare', ({ cardCode }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });
    if (!room.selectedCardCodes.includes(cardCode)) return callback?.({ error: '該卡牌不在本局範圍內' });

    const idx = room.sharedSlots.indexOf(cardCode);
    if (idx !== -1) {
      const isOwner = player.hand.includes(cardCode);
      if (!isOwner && player.id !== room.hostId && player.role !== 'gm') {
        return callback?.({ error: '只有持牌人或主持人／房主可以收回這張牌' });
      }
      room.sharedSlots.splice(idx, 1);
      addSystemMessage(room, `📥 ${player.name} 將 ${cardCode} 從桌面共享區收回。`);
      callback?.({ ok: true, shared: false });
      broadcastRoomState(room);
      return;
    }

    // 放到桌面：一般玩家只能放自己手上的牌；主持人可協助公開任意本局卡牌
    if (player.role !== 'gm' && !player.hand.includes(cardCode)) {
      return callback?.({ error: '只能將自己手上的卡牌放到桌面共享' });
    }
    const maxSlots = room.deck.maxSharedSlots || 3;
    if (room.sharedSlots.length >= maxSlots) {
      return callback?.({ error: `桌面共享槽已滿（上限 ${maxSlots} 張），請先收回其他牌再放置。` });
    }

    room.sharedSlots.push(cardCode);
    addSystemMessage(room, `📤 ${player.name} 將 ${cardCode} 攤開放到桌面共享區，大家現在都能看到它的謎題與線索！`);
    callback?.({ ok: true, shared: true });
    broadcastRoomState(room);
  });

  // 房主／主持人收回「離線玩家」的手牌並平均分配給在線一般玩家
  onRequest('room:reclaimOfflineCards', ({ targetPlayerId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以執行此操作' });

    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target) return callback?.({ error: '找不到該玩家' });
    if (target.role === 'gm') return callback?.({ error: '主持人沒有手牌可收回' });
    if (target.online) return callback?.({ error: '該玩家目前仍在線上，無法強制收回手牌' });

    const onlinePlayers = room.players.filter((p) => p.online && p.role !== 'gm');
    if (onlinePlayers.length === 0) return callback?.({ error: '沒有其他在線玩家可接收卡牌' });

    const orphanCards = [...target.hand];
    room.players = room.players.filter((p) => p.id !== targetPlayerId);

    dealCodesSeparatingLinked(room, orphanCards, onlinePlayers);
    onlinePlayers.forEach((p) => p.hand.sort());

    addSystemMessage(
      room,
      `🔄 已收回離線玩家「${target.name}」的 ${orphanCards.length} 張卡牌，並平均重新分配給在線隊友。`
    );
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // GM 專用：遊戲中將單張卡牌轉移給指定玩家
  onRequest('gm:transferCard', ({ cardCode, targetPlayerId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId && player.role !== 'gm') {
      return callback?.({ error: '只有主持人可以轉移卡牌' });
    }
    if (room.status !== 'playing') return callback?.({ error: '僅在遊戲進行中可用' });

    const target = room.players.find((p) => p.id === targetPlayerId && p.role !== 'gm');
    if (!target) return callback?.({ error: '找不到目標玩家' });

    const card = room.deck.cards.find((c) => c.code === cardCode);
    if (!card) return callback?.({ error: '找不到該張卡牌' });

    const currentOwner = room.players.find((p) => p.role !== 'gm' && p.hand.includes(cardCode));
    if (currentOwner && currentOwner.id === target.id) {
      return callback?.({ error: '這張牌已經在這位玩家手上了' });
    }

    if (currentOwner) {
      currentOwner.hand = currentOwner.hand.filter((c) => c !== cardCode);
    }
    if (!target.hand.includes(cardCode)) {
      target.hand.push(cardCode);
      target.hand.sort();
    }

    const label = card.character ? `${card.character}（${card.code}）` : card.code;
    addSystemMessage(room, `🔄 ${label} 已移交給 ${target.name}。`);
    callback?.({ ok: true, cardCode, targetName: target.name });
    broadcastRoomState(room);
  });

  // 房主／主持人重新平均發牌給所有在線一般玩家（並重新防斷鏈掛載線索）
  onRequest('room:redistributeAll', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以重新發牌' });
    if (room.status !== 'playing') return callback?.({ error: '僅在遊戲進行中可用' });

    const onlinePlayers = room.players.filter((p) => p.online && p.role !== 'gm');
    if (onlinePlayers.length === 0) return callback?.({ error: '沒有在線的一般玩家' });

    for (const p of room.players) {
      p.hand = [];
    }
    dealCodesSeparatingLinked(room, room.selectedCardCodes, onlinePlayers);
    room.dealRevision = (room.dealRevision || 0) + 1;
    onlinePlayers.forEach((p) => p.hand.sort());

    // 重新掛載防斷鏈線索（僅 puzzle 模式）
    room.deliveredClues = {};
    if (room.deck.deckMode !== 'badge') {
      mountCluesForActiveCards(room, {redeal:true});
    }

    addSystemMessage(
      room,
      `🔀 已將本局 ${room.selectedCardCodes.length} 張卡牌重新平均分配給目前的 ${onlinePlayers.length} 位在線玩家並重新掛載線索（解題進度保留）。`
    );
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 若原房主離線，任一在線玩家可接管房主（僅限非主持人模式，避免外洩答案）
  onRequest('room:claimHost', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.gmMode) {
      return callback?.({ error: '主持人模式中無法由玩家接管主持人權限，請原主持人重新整理網頁歸隊。' });
    }

    const currentHost = room.players.find((p) => p.id === room.hostId);
    if (currentHost && currentHost.online) {
      return callback?.({ error: '目前房主仍在線上' });
    }

    room.hostId = player.id;
    addSystemMessage(room, `👑 ${player.name} 接管成為新房主。`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 回到大廳重開一局
  onRequest('game:returnLobby', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有主持人／房主可以回到大廳' });

    room.status = 'lobby';
    exchange.schedule(room, 0);
    room.clueCalls?.clear();
    room.cardProgress = {};
    room.sharedSlots = [];
    room.runtimeClues = {};
    room.deliveredClues = {};
    room.playerInks = {};
    room.latestBroadcast = null;
    room.startedAt = null;
    room.finalParty = null;
    room.finishedAt = null;
    room.wrongAttempts = 0;
    room.hintsUsed = 0;
    for (const p of room.players) {
      p.hand = [];
      p.solvedCount = 0;
    }

    addSystemMessage(room, `已將房間重置回大廳，可重新挑選牌卡開新局！`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 聊天室訊息
  onRequest('chat:send', ({ text }) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;
    const clean = (text || '').trim().slice(0, 300);
    if (!clean) return;

    room.chat.push({
      id: crypto.randomBytes(6).toString('hex'),
      type: player.role === 'gm' ? 'gm-chat' : 'user',
      sender: player.role === 'gm' ? `🎙️ 主持人 ${player.name}` : player.name,
      senderId: player.id,
      text: clean,
      time: nowTimeStr(),
    });
    if (room.chat.length > 150) {
      room.chat.shift();
    }
    broadcastRoomState(room, false, { chatOnly: true });
  });

  // 全隊共享筆記本同步
  onRequest('notes:update', ({ content }) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;
    room.sharedNotes = (content || '').slice(0, 5000);
    for (const member of room.players) {
      for (const sid of member.socketIds || []) {
        const target = io.sockets.sockets.get(sid);
        if (target?.data.roomId !== room.id || target.data.playerToken !== member.token) continue;
        if (!stream.roomField(target, room, 'sharedNotes', room.sharedNotes, player.name) && target !== socket) {
          target.emit('notes:synced', { content: room.sharedNotes, updatedBy: player.name });
        }
      }
    }
  });

  // 玩家畫板筆跡同步給主持人（GM）檢視
  onRequest('player:syncInk', ({ inkKey, label, imageUrl, strokes, base, keep }, reply) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player || player.role === 'gm') return;
    if (room.status !== 'playing' || !inkKey) return;

    if (!room.playerInks) room.playerInks = {};
    const safeKey = String(inkKey).slice(0, 64);
    const mapKey = `${player.id}::${safeKey}`;
    let cleanStrokes = Array.isArray(strokes) ? strokes.slice(-250) : [];
    if (base !== undefined) {
      const previous = room.playerInks[mapKey]?.strokes || [];
      if (base !== previous.length || !Number.isInteger(keep) || keep < 0 || keep > base) {
        return reply({ reset: true });
      }
      cleanStrokes = previous.slice(0, keep).concat(cleanStrokes).slice(-250);
    }

    if (cleanStrokes.length === 0) {
      delete room.playerInks[mapKey];
    } else {
      room.playerInks[mapKey] = {
        playerId: player.id,
        playerName: player.name,
        inkKey: safeKey,
        label: String(label || safeKey).slice(0, 80),
        imageUrl: typeof imageUrl === 'string' && imageUrl.startsWith('/') ? imageUrl : null,
        strokes: cleanStrokes,
        updatedAt: Date.now(),
      };
    }

    // 即時通知所有在線 GM 裝置更新玩家畫板
    const allInks = Object.values(room.playerInks);
    for (const gm of room.players) {
      if (gm.role !== 'gm' || !gm.online) continue;
      const targets = gm.socketIds && gm.socketIds.size > 0 ? [...gm.socketIds] : gm.socketId ? [gm.socketId] : [];
      for (const sid of targets) {
        const sock = io.sockets.sockets.get(sid);
        if (sock?.data.roomId !== room.id || sock.data.playerToken !== gm.token) continue;
        if (!stream.roomField(sock, room, 'gmPlayerInks', allInks)) {
          sock.emit('gm:inksUpdated', { inks: allInks });
        }
      }
    }
    reply({ ok: true });
  });

  // 斷線處理（支援 GM 多裝置連線與大螢幕記分板清理）
  socket.on('disconnect', () => {
    const { boardRoomId } = socket.data || {};
    releaseMusic(rooms.get(boardRoomId));
    releaseMusic(rooms.get(socket.data?.roomId));
    if (boardRoomId) {
      const boardRoom = rooms.get(boardRoomId);
      if (boardRoom && boardRoom.boardSockets) {
        boardRoom.boardSockets.delete(socket.id);
        relay.detach(boardRoom,socket,true);
        broadcastRoomState(boardRoom,true);
      }
    }

    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;

    if (player.socketIds) {
      player.socketIds.delete(socket.id);
    }

    const stillConnected = player.socketIds ? player.socketIds.size > 0 : player.socketId !== socket.id;
    if (!stillConnected) {
      player.online = false;
      addSystemMessage(
        room,
        `⚠️ ${player.name}（${player.role === 'gm' ? '主持人' : '玩家'}）暫時斷線了（身分與資料已保留，重新整理即可無縫歸隊）。`
      );
      broadcastRoomState(room);
    }
  });
});

const { SIM_KEY, requireSimKey } = registerSimulator({
  app, monthly,
  rooms,
  getPort: () => (server.address() && server.address().port) || PORT,
  loadDecks,
});

server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🧩 線上共同協力解謎桌遊伺服器已啟動！`);
  console.log(`👉 請在瀏覽器開啟：http://localhost:${PORT}`);
  console.log(`🧪 教師模擬測試台：http://localhost:${PORT}/sim`);
  console.log(`==================================================`);
});
