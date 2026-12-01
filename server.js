const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const PUZZLES_DIR = path.join(__dirname, 'puzzles');

app.use(express.static(path.join(__dirname, 'public')));

// 讀取 puzzles 資料夾內所有 JSON 劇本
function loadDecks() {
  if (!fs.existsSync(PUZZLES_DIR)) return [];
  const files = fs.readdirSync(PUZZLES_DIR).filter((f) => f.endsWith('.json'));
  const decks = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(PUZZLES_DIR, file), 'utf-8');
      const data = JSON.parse(raw);
      if (data.deckId && Array.isArray(data.cards)) {
        decks.push(data);
      }
    } catch (err) {
      console.error(`讀取劇本失敗 (${file}):`, err.message);
    }
  }
  return decks;
}

function getDeckSummaries() {
  return loadDecks().map((d) => ({
    deckId: d.deckId,
    title: d.title,
    description: d.description || '',
    cardCount: d.cards.length,
    maxSharedSlots: d.maxSharedSlots || 3,
  }));
}

function getDeckById(deckId) {
  return loadDecks().find((d) => d.deckId === deckId) || null;
}

// 取得劇本清單 API（供大廳下拉選單使用）
app.get('/api/decks', (req, res) => {
  res.json(getDeckSummaries());
});

// 房間狀態儲存（記憶體內）
const rooms = new Map();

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

function addSystemMessage(room, text) {
  room.chat.push({
    id: crypto.randomBytes(6).toString('hex'),
    type: 'system',
    sender: '系統',
    text,
    time: new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }),
  });
  if (room.chat.length > 150) {
    room.chat.shift();
  }
}

// 組裝「該玩家專屬」的安全狀態（嚴格隔離手牌，絕對不外洩答案）
function buildClientState(room, playerToken) {
  const me = room.players.find((p) => p.token === playerToken);
  const deck = room.deck;

  const myHandCodes = me ? me.hand : [];
  const cardMap = new Map();
  if (deck) {
    for (const c of deck.cards) {
      cardMap.set(c.code, c);
    }
  }

  // 我的完整手牌（不含 answers）
  const myCards = myHandCodes
    .map((code) => {
      const c = cardMap.get(code);
      if (!c) return null;
      const progress = room.cardProgress[code] || {};
      return {
        code: c.code,
        title: c.title || c.code,
        puzzle: c.puzzle,
        clues: c.clues || [],
        solved: !!progress.solved,
        solvedBy: progress.solvedBy || null,
        hintRevealed: !!progress.hintRevealed,
        hint: progress.hintRevealed ? c.hint || '此題沒有額外提示' : null,
        isShared: room.sharedSlots.includes(c.code),
      };
    })
    .filter(Boolean);

  // 桌面共享槽卡牌（不含 answers）
  const sharedCards = room.sharedSlots
    .map((code) => {
      const c = cardMap.get(code);
      if (!c) return null;
      const owner = room.players.find((p) => p.hand.includes(code));
      const progress = room.cardProgress[code] || {};
      return {
        code: c.code,
        title: c.title || c.code,
        puzzle: c.puzzle,
        clues: c.clues || [],
        ownerName: owner ? owner.name : '未知',
        ownerId: owner ? owner.id : null,
        solved: !!progress.solved,
        solvedBy: progress.solvedBy || null,
        hintRevealed: !!progress.hintRevealed,
        hint: progress.hintRevealed ? c.hint || '此題沒有額外提示' : null,
      };
    })
    .filter(Boolean);

  // 全場進度總覽盤（僅公開代號、標題、持有人、是否已解開、以及已公開的提示）
  const overview = deck
    ? deck.cards.map((c) => {
        const owner = room.players.find((p) => p.hand.includes(c.code));
        const progress = room.cardProgress[c.code] || {};
        return {
          code: c.code,
          title: c.title || c.code,
          ownerId: owner ? owner.id : null,
          ownerName: owner ? owner.name : '未分配',
          ownerOnline: owner ? owner.online : false,
          solved: !!progress.solved,
          solvedBy: progress.solvedBy || null,
          isShared: room.sharedSlots.includes(c.code),
          hintRevealed: !!progress.hintRevealed,
          hint: progress.hintRevealed ? c.hint || '此題沒有額外提示' : null,
        };
      })
    : [];

  const solvedCount = overview.filter((o) => o.solved).length;
  const totalCount = overview.length;

  return {
    roomId: room.id,
    status: room.status, // 'lobby' | 'playing' | 'finished'
    deckId: room.deckId,
    deckTitle: deck ? deck.title : '',
    deckDescription: deck ? deck.description : '',
    maxSharedSlots: deck ? deck.maxSharedSlots || 3 : 3,
    hostId: room.hostId,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
    wrongAttempts: room.wrongAttempts,
    hintsUsed: room.hintsUsed,
    solvedCount,
    totalCount,
    me: me
      ? {
          id: me.id,
          name: me.name,
          isHost: me.id === room.hostId,
        }
      : null,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      online: p.online,
      isHost: p.id === room.hostId,
      cardCount: p.hand.length,
      solvedCount: p.solvedCount || 0,
    })),
    myCards,
    sharedCards,
    overview,
    sharedNotes: room.sharedNotes,
    chat: room.chat,
  };
}

// 針對房間內每位在線玩家個別推播屬於他們的畫面狀態
function broadcastRoomState(room) {
  for (const player of room.players) {
    if (player.online && player.socketId) {
      const sock = io.sockets.sockets.get(player.socketId);
      if (sock) {
        sock.emit('room:state', buildClientState(room, player.token));
      }
    }
  }
}

function getRoomAndPlayer(socket) {
  const { roomId, playerToken } = socket.data || {};
  if (!roomId || !playerToken) return { room: null, player: null };
  const room = rooms.get(roomId);
  if (!room) return { room: null, player: null };
  const player = room.players.find((p) => p.token === playerToken);
  return { room, player };
}

io.on('connection', (socket) => {
  // 建立房間
  socket.on('room:create', ({ playerName, deckId }, callback) => {
    const name = (playerName || '').trim().slice(0, 16);
    if (!name) return callback?.({ error: '請輸入玩家暱稱' });

    const decks = loadDecks();
    const deck = decks.find((d) => d.deckId === deckId) || decks[0];
    if (!deck) return callback?.({ error: '找不到可用的謎題劇本' });

    const roomId = generateRoomId();
    const playerToken = generateToken();
    const playerId = crypto.randomBytes(6).toString('hex');

    const player = {
      id: playerId,
      token: playerToken,
      name,
      socketId: socket.id,
      online: true,
      hand: [],
      solvedCount: 0,
      lastWrongAt: 0,
    };

    const room = {
      id: roomId,
      status: 'lobby',
      deckId: deck.deckId,
      deck,
      hostId: playerId,
      players: [player],
      cardProgress: {},
      sharedSlots: [],
      sharedNotes: '',
      chat: [],
      startedAt: null,
      finishedAt: null,
      wrongAttempts: 0,
      hintsUsed: 0,
    };

    rooms.set(roomId, room);
    socket.join(roomId);
    socket.data = { roomId, playerToken };

    addSystemMessage(room, `${name} 建立了房間（房號 ${roomId}）。`);
    callback?.({ ok: true, roomId, playerToken });
    broadcastRoomState(room);
  });

  // 加入房間（支援一般加入與斷線重連）
  socket.on('room:join', ({ roomId, playerName, playerToken }, callback) => {
    const normalizedRoomId = (roomId || '').trim().toUpperCase();
    const room = rooms.get(normalizedRoomId);
    if (!room) return callback?.({ error: '找不到此房間代碼，請確認房號是否正確' });

    // 1. 檢查是否為原本玩家斷線重連
    if (playerToken) {
      const existing = room.players.find((p) => p.token === playerToken);
      if (existing) {
        existing.online = true;
        existing.socketId = socket.id;
        socket.join(room.id);
        socket.data = { roomId: room.id, playerToken: existing.token };
        addSystemMessage(room, `${existing.name} 重新連線回到房間！`);
        callback?.({ ok: true, roomId: room.id, playerToken: existing.token, reconnected: true });
        broadcastRoomState(room);
        return;
      }
    }

    // 2. 新玩家加入
    const name = (playerName || '').trim().slice(0, 16);
    if (!name) return callback?.({ error: '請輸入玩家暱稱' });

    if (room.players.some((p) => p.name === name && p.online)) {
      return callback?.({ error: '房間內已經有相同暱稱的玩家，請換一個名字' });
    }

    const newToken = generateToken();
    const playerId = crypto.randomBytes(6).toString('hex');
    const newPlayer = {
      id: playerId,
      token: newToken,
      name,
      socketId: socket.id,
      online: true,
      hand: [],
      solvedCount: 0,
      lastWrongAt: 0,
    };

    room.players.push(newPlayer);
    socket.join(room.id);
    socket.data = { roomId: room.id, playerToken: newToken };

    if (room.status === 'playing') {
      addSystemMessage(room, `${name} 中途加入房間（目前為協作觀戰狀態，房主可點擊「重新平均發牌」分牌給他）。`);
    } else {
      addSystemMessage(room, `${name} 加入了房間。`);
    }

    callback?.({ ok: true, roomId: room.id, playerToken: newToken });
    broadcastRoomState(room);
  });

  // 切換劇本（限大廳 & 房主）
  socket.on('room:selectDeck', ({ deckId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有房主可以切換劇本' });
    if (room.status !== 'lobby') return callback?.({ error: '遊戲進行中無法切換劇本' });

    const deck = getDeckById(deckId);
    if (!deck) return callback?.({ error: '找不到指定的劇本' });

    room.deckId = deck.deckId;
    room.deck = deck;
    addSystemMessage(room, `房主將劇本切換為「${deck.title}」。`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 開始遊戲並平均發牌
  socket.on('game:start', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有房主可以開始遊戲' });

    // 重新從硬碟載入最新劇本，方便開發者改完 JSON 直接重開測試
    const latestDeck = getDeckById(room.deckId);
    if (latestDeck) room.deck = latestDeck;

    const activePlayers = room.players.filter((p) => p.online);
    if (activePlayers.length === 0) return callback?.({ error: '沒有在線玩家' });

    // 移除大廳中離線的幽靈玩家
    room.players = activePlayers;
    for (const p of room.players) {
      p.hand = [];
      p.solvedCount = 0;
    }

    // 洗牌並盡量平均發給每位在線玩家
    const shuffledCodes = shuffle(room.deck.cards.map((c) => c.code));
    shuffledCodes.forEach((code, idx) => {
      const targetPlayer = room.players[idx % room.players.length];
      targetPlayer.hand.push(code);
    });

    // 整理每位玩家手牌順序（按代號排序，方便查找）
    for (const p of room.players) {
      p.hand.sort();
    }

    room.status = 'playing';
    room.cardProgress = {};
    room.sharedSlots = [];
    room.startedAt = Date.now();
    room.finishedAt = null;
    room.wrongAttempts = 0;
    room.hintsUsed = 0;

    addSystemMessage(
      room,
      `遊戲開始！共 ${room.deck.cards.length} 張卡牌已平均發給 ${room.players.length} 位玩家，請互相交換線索解開所有謎題！`
    );
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 提交答案
  socket.on('game:submitAnswer', ({ cardCode, answer }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });

    const card = room.deck.cards.find((c) => c.code === cardCode);
    if (!card) return callback?.({ error: '找不到該卡牌代號' });

    if (room.cardProgress[cardCode]?.solved) {
      return callback?.({ error: `${cardCode} 已經解開過了！` });
    }

    // 簡易防連點冷卻（2 秒）
    const now = Date.now();
    if (now - player.lastWrongAt < 2000) {
      return callback?.({ error: '請稍等 2 秒再重新嘗試作答。' });
    }

    const userAns = normalizeAnswer(answer);
    if (!userAns) return callback?.({ error: '請輸入答案' });

    const validAnswers = (card.answers || [card.answer]).map(normalizeAnswer);
    const isCorrect = validAnswers.includes(userAns);

    if (isCorrect) {
      room.cardProgress[cardCode] = {
        ...(room.cardProgress[cardCode] || {}),
        solved: true,
        solvedBy: player.name,
        solvedAt: now,
      };
      player.solvedCount = (player.solvedCount || 0) + 1;

      const totalSolved = Object.values(room.cardProgress).filter((p) => p.solved).length;
      addSystemMessage(
        room,
        `🎉 ${player.name} 解開了 ${cardCode}（${card.title || ''}）！目前進度 ${totalSolved} / ${room.deck.cards.length}`
      );

      // 檢查是否全部通關
      if (totalSolved >= room.deck.cards.length) {
        room.status = 'finished';
        room.finishedAt = now;
        addSystemMessage(room, `🏆 恭喜全隊！全部 ${room.deck.cards.length} 道謎題已全數解開，挑戰成功！`);
      }

      callback?.({ ok: true, correct: true, cardCode });
      broadcastRoomState(room);
    } else {
      room.wrongAttempts += 1;
      player.lastWrongAt = now;
      callback?.({ ok: true, correct: false, message: `「${answer}」不是 ${cardCode} 的正確答案，請再核對線索！` });
      broadcastRoomState(room);
    }
  });

  // 開啟某張牌的提示（全隊共享）
  socket.on('game:revealHint', ({ cardCode }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });

    const card = room.deck.cards.find((c) => c.code === cardCode);
    if (!card) return callback?.({ error: '找不到該卡牌' });

    if (!room.cardProgress[cardCode]?.hintRevealed) {
      room.cardProgress[cardCode] = {
        ...(room.cardProgress[cardCode] || {}),
        hintRevealed: true,
      };
      room.hintsUsed += 1;
      addSystemMessage(room, `💡 ${player.name} 開啟了 ${cardCode} 的提示。`);
      broadcastRoomState(room);
    }
    callback?.({ ok: true });
  });

  // 切換卡牌「放到桌面共享 / 從桌面收回」
  socket.on('game:toggleShare', ({ cardCode }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (room.status !== 'playing') return callback?.({ error: '目前不在遊戲進行中' });

    const idx = room.sharedSlots.indexOf(cardCode);
    if (idx !== -1) {
      // 持牌人或房主可以收回
      const isOwner = player.hand.includes(cardCode);
      if (!isOwner && player.id !== room.hostId) {
        return callback?.({ error: '只有持牌人或房主可以收回這張牌' });
      }
      room.sharedSlots.splice(idx, 1);
      addSystemMessage(room, `📥 ${player.name} 將 ${cardCode} 從桌面共享區收回。`);
      callback?.({ ok: true, shared: false });
      broadcastRoomState(room);
      return;
    }

    // 放到桌面（必須是自己手上的牌）
    if (!player.hand.includes(cardCode)) {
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

  // 房主收回「離線玩家」的手牌並平均分配給在線玩家（防卡死機制）
  socket.on('room:reclaimOfflineCards', ({ targetPlayerId }, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有房主可以執行此操作' });

    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target) return callback?.({ error: '找不到該玩家' });
    if (target.online) return callback?.({ error: '該玩家目前仍在線上，無法強制收回手牌' });

    const onlinePlayers = room.players.filter((p) => p.online);
    if (onlinePlayers.length === 0) return callback?.({ error: '沒有其他在線玩家可接收卡牌' });

    const orphanCards = [...target.hand];
    // 先把該玩家移出房間
    room.players = room.players.filter((p) => p.id !== targetPlayerId);

    // 優先分給目前手牌較少的在線玩家
    orphanCards.forEach((code) => {
      onlinePlayers.sort((a, b) => a.hand.length - b.hand.length);
      onlinePlayers[0].hand.push(code);
    });
    onlinePlayers.forEach((p) => p.hand.sort());

    addSystemMessage(
      room,
      `🔄 房主收回了離線玩家「${target.name}」的 ${orphanCards.length} 張卡牌，並已平均重新分配給在線隊友。`
    );
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 房主重新平均發牌給所有在線玩家（適合中途有新玩家補位）
  socket.on('room:redistributeAll', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有房主可以重新發牌' });
    if (room.status !== 'playing') return callback?.({ error: '僅在遊戲進行中可用' });

    const onlinePlayers = room.players.filter((p) => p.online);
    if (onlinePlayers.length === 0) return callback?.({ error: '沒有在線玩家' });

    const allCodes = shuffle(room.deck.cards.map((c) => c.code));
    for (const p of room.players) {
      p.hand = [];
    }
    allCodes.forEach((code, idx) => {
      onlinePlayers[idx % onlinePlayers.length].hand.push(code);
    });
    onlinePlayers.forEach((p) => p.hand.sort());

    addSystemMessage(room, `🔀 房主已將全部 ${allCodes.length} 張卡牌重新平均分配給目前的 ${onlinePlayers.length} 位在線玩家（解題進度保留）。`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 若原房主離線，任一在線玩家可接管房主
  socket.on('room:claimHost', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });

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
  socket.on('game:returnLobby', (_, callback) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return callback?.({ error: '未加入房間' });
    if (player.id !== room.hostId) return callback?.({ error: '只有房主可以回到大廳' });

    room.status = 'lobby';
    room.cardProgress = {};
    room.sharedSlots = [];
    room.startedAt = null;
    room.finishedAt = null;
    room.wrongAttempts = 0;
    room.hintsUsed = 0;
    for (const p of room.players) {
      p.hand = [];
      p.solvedCount = 0;
    }

    addSystemMessage(room, `房主已將房間重置回大廳，準備開新局！`);
    callback?.({ ok: true });
    broadcastRoomState(room);
  });

  // 聊天室訊息
  socket.on('chat:send', ({ text }) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;
    const clean = (text || '').trim().slice(0, 300);
    if (!clean) return;

    room.chat.push({
      id: crypto.randomBytes(6).toString('hex'),
      type: 'user',
      sender: player.name,
      senderId: player.id,
      text: clean,
      time: new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }),
    });
    if (room.chat.length > 150) {
      room.chat.shift();
    }
    broadcastRoomState(room);
  });

  // 全隊共享筆記本同步
  socket.on('notes:update', ({ content }) => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;
    room.sharedNotes = (content || '').slice(0, 5000);
    // 廣播給房間內其他人（避免覆蓋正在打字的人）
    socket.to(room.id).emit('notes:synced', {
      content: room.sharedNotes,
      updatedBy: player.name,
    });
  });

  // 斷線處理（保留手牌與身分，等待重連）
  socket.on('disconnect', () => {
    const { room, player } = getRoomAndPlayer(socket);
    if (!room || !player) return;

    // 確認是否已經由新 socket 重連取代
    if (player.socketId === socket.id) {
      player.online = false;
      addSystemMessage(room, `⚠️ ${player.name} 暫時斷線了（手牌已保留，重新整理即可無縫歸隊）。`);
      broadcastRoomState(room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🧩 線上共同協力解謎桌遊伺服器已啟動！`);
  console.log(`👉 請在瀏覽器開啟：http://localhost:${PORT}`);
  console.log(`==================================================`);
});
