const express = require('express');
const assets = require('./public-assets');
const crypto = require('crypto');
const RoomSync = require('./public/room-sync');
const traffic = require('./room-traffic');
const { io: ioClient } = require('socket.io-client');

const MAX_CONCURRENT_SIMS = 3;
const MAX_BOTS = 40;
const AUTO_STOP_MS = 20 * 60 * 1000; // 20 分鐘自動清理，保護免費主機記憶體
const MAX_LOGS = 150;

const BOT_CHAT_LINES = [
  '這題的線索在誰那裡？',
  '我剛剛把線索傳過去了！',
  '這張圖片可以放大旋轉來看喔',
  '好像差一點就解出來了！',
  '大家加油，再核對一下數字～',
  '有人拿到相關道具嗎？',
  '我先在畫板上做個記號',
  '差一點答對，再想一下！',
];

const WRONG_TEXT_POOL = [
  '1234',
  '9999',
  '0000',
  'ABC',
  '測試錯答',
  '不知道',
  '紅藍綠',
  '42',
  '5678',
  'XYZ',
];

const WRONG_TIME_POOL = ['01:05', '03:15', '06:20', '09:35', '11:50', '04:10', '08:25'];
const WRONG_SHAPE_POOL = ['○△□', '□○△', '△□⬠', '⬡○△', '□⬠⬡'];
const INK_COLORS = ['#ef4444', '#2563eb', '#16a34a', '#d97706', '#7c3aed'];

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function nowTimeStr() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function normalizeAnswer(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function createEmptyStats() {
  return {
    joinedCount: 0,
    joinErrors: 0,
    correctSubmitted: 0,
    wrongSubmitted: 0,
    cooldownBlocked: 0,
    gmForceSolved: 0,
    cluesDelivered: 0,
    inksSynced: 0,
    chatsSent: 0,
    sharesToggled: 0,
    reconnects: 0,
    rttCount: 0,
    rttSumMs: 0,
    maxRttMs: 0,
  };
}

function registerSimulator({ app, rooms, getPort, loadDecks, monthly }) {
  const SIM_KEY = String(process.env.SIM_KEY || 'oz2026').trim();
  const sessions = new Map(); // simId -> session object

  function getRunningSessions() {
    return [...sessions.values()].filter((s) => s.running);
  }

  function pruneOldStoppedSessions() {
    const stopped = [...sessions.values()]
      .filter((s) => !s.running)
      .sort((a, b) => (b.stoppedAt || 0) - (a.stoppedAt || 0));
    for (const old of stopped.slice(3)) {
      sessions.delete(old.id);
    }
  }

  function addLog(sim, level, msg) {
    sim.logs.push({
      time: nowTimeStr(),
      level,
      msg,
    });
    if (sim.logs.length > MAX_LOGS) {
      sim.logs.shift();
    }
  }

  function recordRtt(sim, ms) {
    if (typeof ms !== 'number' || Number.isNaN(ms) || ms < 0) return;
    sim.stats.rttCount += 1;
    sim.stats.rttSumMs += ms;
    if (ms > sim.stats.maxRttMs) sim.stats.maxRttMs = ms;
  }

  function getBaseUrl() {
    return `http://127.0.0.1:${getPort()}`;
  }

  function emitWithAck(sim, socket, event, payload, timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (!socket || !socket.connected) {
        return resolve({ error: 'socket 未連線' });
      }
      const t0 = Date.now();
      socket.timeout(timeoutMs).emit(event, payload, (err, res) => {
        if (err) return resolve({ error: '事件 ' + event + ' 逾時或已斷線' });
        recordRtt(sim, Date.now() - t0);
        resolve(res || {});
      });
    });
  }

  function createBotSocket() {
    return ioClient(getBaseUrl(), {
      auth: { syncVersion: RoomSync.version },
      extraHeaders: { 'x-local-simulation': require('./monthly-traffic').botKey },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      timeout: 8000,
    });
  }

  function waitConnect(socket, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (socket.connected) return resolve();
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('WebSocket 連線逾時'));
      }, timeoutMs);
      const onConnect = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(err || new Error('WebSocket 連線失敗'));
      };
      function cleanup() {
        clearTimeout(timer);
        socket.off('connect', onConnect);
        socket.off('connect_error', onError);
      }
      socket.once('connect', onConnect);
      socket.once('connect_error', onError);
    });
  }

  function getServerMission(roomId, missionCode) {
    const room = rooms.get(roomId);
    if (!room || !room.deck) return null;
    if (room.deck.deckMode === 'badge') {
      const card = room.deck.cards.find((c) => c.mission && c.mission.code === missionCode);
      return card ? card.mission : null;
    }
    return room.deck.cards.find((c) => c.code === missionCode) || null;
  }

  function makeWrongAnswer(missionMeta) {
    const validSet = new Set((missionMeta?.answers || []).map(normalizeAnswer));
    let pool = WRONG_TEXT_POOL;
    if (missionMeta?.verifyType === 'time') {
      pool = WRONG_TIME_POOL;
    } else if (missionMeta?.verifyType === 'shapes' || missionMeta?.tool === 'king-buttons') {
      pool = WRONG_SHAPE_POOL;
    }
    const candidates = pool.filter((a) => !validSet.has(normalizeAnswer(a)));
    return pickRandom(candidates) || `錯答_${Math.floor(Math.random() * 900 + 100)}`;
  }

  function getBotUnsolvedMissions(bot) {
    const myCards = bot.state?.myCards || [];
    const list = [];
    for (const card of myCards) {
      if (card.isBadge) {
        if (card.mission && !card.mission.solved) {
          list.push({
            cardCode: card.code,
            missionCode: card.mission.code,
            verifyType: card.mission.verifyType || 'text',
            tool: card.mission.tool || null,
            propImages: card.propImages || [],
          });
        }
      } else if (!card.solved) {
        list.push({
          cardCode: card.code,
          missionCode: card.code,
          verifyType: card.verifyType || 'text',
          tool: card.tool || null,
          propImages: card.propImages || [],
        });
      }
    }
    return list;
  }

  function getBotUndeliveredClues(bot) {
    const myCards = bot.state?.myCards || [];
    const list = [];
    for (const card of myCards) {
      if (!card.isBadge && Array.isArray(card.clues)) {
        for (const cl of card.clues) {
          if (!cl.delivered) {
            list.push({ fromCardCode: card.code, clueId: cl.id, targetCode: cl.targetCode });
          }
        }
      }
    }
    return list;
  }

  async function botSubmitWrong(sim, bot, target, alsoTestCooldown = false) {
    if (!bot || !bot.socket?.connected || !target) return;
    if (target.verifyType === 'gm-approve') return;

    const meta = getServerMission(sim.roomId, target.missionCode);
    const wrongAns = makeWrongAnswer(meta);
    const res = await emitWithAck(sim, bot.socket, 'game:submitAnswer', {
      cardCode: target.missionCode,
      answer: wrongAns,
    });

    if (res.ok && res.correct === false) {
      sim.stats.wrongSubmitted += 1;
      bot.wrongAttemptsOn[target.missionCode] = (bot.wrongAttemptsOn[target.missionCode] || 0) + 1;
      addLog(sim, 'warn', `❌ ${bot.name} 對 ${target.missionCode} 送出錯誤答案「${wrongAns}」`);

      if (alsoTestCooldown) {
        const res2 = await emitWithAck(sim, bot.socket, 'game:submitAnswer', {
          cardCode: target.missionCode,
          answer: makeWrongAnswer(meta),
        });
        if (res2.error && String(res2.error).includes('2 秒')) {
          sim.stats.cooldownBlocked += 1;
          addLog(sim, 'info', `🛡️ ${bot.name} 連點測試成功：已觸發 2 秒冷卻攔截`);
        }
      }
    } else if (res.error && String(res.error).includes('2 秒')) {
      sim.stats.cooldownBlocked += 1;
    }
  }

  async function botSubmitCorrect(sim, bot, target) {
    if (!bot || !bot.socket?.connected || !target) return;

    if (target.verifyType === 'gm-approve') {
      if (sim.gmSocket?.connected && sim.config?.autoGmApprove) {
        const res = await emitWithAck(sim, sim.gmSocket, 'gm:forceSolve', { cardCode: target.missionCode });
        if (res.ok) {
          sim.stats.gmForceSolved += 1;
          addLog(sim, 'ok', `🎙️ 虛擬 GM 已審核過關 ${target.missionCode}（${bot.name} 持有）`);
        }
      }
      return;
    }

    const meta = getServerMission(sim.roomId, target.missionCode);
    const ans = meta?.answers?.[0];
    if (!ans) return;

    const res = await emitWithAck(sim, bot.socket, 'game:submitAnswer', {
      cardCode: target.missionCode,
      answer: ans,
    });

    if (res.ok && res.correct) {
      sim.stats.correctSubmitted += 1;
      addLog(sim, 'ok', `✅ ${bot.name} 解開 ${target.missionCode}（正解：${ans}）`);
    } else if (res.error && String(res.error).includes('2 秒')) {
      sim.stats.cooldownBlocked += 1;
    }
  }

  function botSendSimulatedInk(sim, bot) {
    if (!bot || !bot.socket?.connected) return false;
    const myCards = bot.state?.myCards || [];
    const cardWithImg = myCards.find((c) => Array.isArray(c.propImages) && c.propImages.length > 0);
    const img = cardWithImg ? cardWithImg.propImages[0] : null;
    const color = pickRandom(INK_COLORS);
    const baseX = 0.2 + Math.random() * 0.4;
    const baseY = 0.2 + Math.random() * 0.4;
    const pts = [];
    for (let i = 0; i < 8; i++) {
      pts.push({
        x: clamp(baseX + i * 0.04 + (Math.random() - 0.5) * 0.03, 0.05, 0.95),
        y: clamp(baseY + Math.sin(i * 0.8) * 0.06, 0.05, 0.95),
      });
    }
    bot.socket.emit('player:syncInk', {
      inkKey: img ? `prop_${img.code || cardWithImg.code}` : `blank_${bot.name}`,
      label: img ? img.label || img.code || '道具圖' : `${bot.name} 的草稿紙`,
      imageUrl: img ? img.url || null : null,
      strokes: [{ color, pts }],
    });
    sim.stats.inksSynced += 1;
    addLog(sim, 'info', `✏️ ${bot.name} 同步了模擬畫筆筆跡給 GM`);
    return true;
  }

  async function botReconnectTest(sim, bot) {
    if (!bot || bot.reconnecting || !bot.playerToken || !sim.running) return false;
    bot.reconnecting = true;
    addLog(sim, 'warn', `🔌 ${bot.name} 模擬斷線中（2.5 秒後重連）...`);
    try {
      bot.socket?.disconnect();
    } catch {}

    bot.reconnectTimer = setTimeout(async () => {
      if (!sim.running) return;
      try {
        const sock = createBotSocket();
        bot.socket = sock;
        RoomSync.bind(sock, 'room', (state) => {
          bot.state = state;
        });
        await waitConnect(sock);
        const res = await emitWithAck(sim, sock, 'room:join', {
          roomId: sim.roomId,
          playerName: bot.name,
          playerToken: bot.playerToken, resumeOnly: true,
        });
        if (res.ok && res.reconnected) {
          sim.stats.reconnects += 1;
          addLog(sim, 'ok', `🔄 ${bot.name} 攜帶 Token 無縫重連成功！`);
        } else {
          addLog(sim, 'err', `⚠️ ${bot.name} 重連失敗：${res.error || '未知錯誤'}`);
        }
      } catch (err) {
        addLog(sim, 'err', `⚠️ ${bot.name} 重連異常：${err.message}`);
      } finally {
        bot.reconnecting = false;
      }
    }, 2500);
    return true;
  }

  async function runSimulationTick(sim) {
    if (!sim.running || !sim.config) return;
    const room = rooms.get(sim.roomId);
    if (!room) {
      addLog(sim, 'err', `房間 ${sim.roomId} 已不存在，自動停止模擬。`);
      stopSession(sim.id, '房間已消失');
      return;
    }

    if (room.status === 'finished') {
      addLog(sim, 'ok', `🏆 房間 ${sim.roomId} 已全數破關！模擬進入待命（可隨時停止清場）。`);
      if (sim.tickTimer) {
        clearInterval(sim.tickTimer);
        sim.tickTimer = null;
      }
      return;
    }

    if (room.status !== 'playing') {
      return;
    }

    const activeBots = sim.bots.filter((b) => b.socket?.connected && !b.reconnecting);
    if (activeBots.length === 0) return;

    const cfg = sim.config;
    const actionsPerTick = cfg.behaviorMode === 'stress' ? Math.min(4, activeBots.length) : 1;

    for (let i = 0; sim.running && i < actionsPerTick; i++) {
      const bot = pickRandom(activeBots);
      if (!bot) continue;

      if (cfg.features.deliverClue) {
        const clues = getBotUndeliveredClues(bot);
        if (clues.length > 0 && Math.random() < 0.55) {
          const cl = pickRandom(clues);
          const res = await emitWithAck(sim, bot.socket, 'game:deliverClue', {
            fromCardCode: cl.fromCardCode,
            clueId: cl.clueId,
          });
          if (res.ok && !res.already) {
            sim.stats.cluesDelivered += 1;
            addLog(sim, 'info', `📨 ${bot.name} 交付了給 ${cl.targetCode} 的線索`);
            continue;
          }
        }
      }

      const rollAux = Math.random();
      if (cfg.features.randomDisconnect && rollAux < 0.03) {
        botReconnectTest(sim, bot);
        continue;
      }
      if (cfg.features.syncInk && rollAux >= 0.03 && rollAux < 0.13) {
        botSendSimulatedInk(sim, bot);
        continue;
      }
      if (cfg.features.chatAndShare && rollAux >= 0.13 && rollAux < 0.22) {
        if (Math.random() < 0.5 && (bot.state?.myCards || []).length > 0) {
          const card = pickRandom(bot.state.myCards);
          const res = await emitWithAck(sim, bot.socket, 'game:toggleShare', { cardCode: card.code });
          if (res.ok) {
            sim.stats.sharesToggled += 1;
            addLog(sim, 'info', `🖥️ ${bot.name} 切換共享卡牌 ${card.code}`);
          }
        } else {
          bot.socket.emit('chat:send', { text: pickRandom(BOT_CHAT_LINES) });
          sim.stats.chatsSent += 1;
        }
        continue;
      }

      const unsolved = getBotUnsolvedMissions(bot);
      if (unsolved.length === 0) continue;

      const target = pickRandom(unsolved);
      const wrongProb = clamp(Number(cfg.wrongRate) || 0, 0, 100) / 100;

      if (cfg.behaviorMode === 'companion') {
        if (target.verifyType !== 'gm-approve' && Math.random() < wrongProb) {
          await botSubmitWrong(sim, bot, target, cfg.features.testCooldown && Math.random() < 0.35);
        }
      } else {
        const alreadyWrong = bot.wrongAttemptsOn[target.missionCode] || 0;
        const shouldWrong =
          target.verifyType !== 'gm-approve' &&
          alreadyWrong < 3 &&
          Math.random() < wrongProb;

        if (shouldWrong) {
          await botSubmitWrong(sim, bot, target, cfg.features.testCooldown && Math.random() < 0.35);
        } else {
          await botSubmitCorrect(sim, bot, target);
        }
      }
    }
  }

  function stopSession(simId, reason = '手動停止') {
    const sim = sessions.get(simId);
    if (!sim) return false;

    if (sim.tickTimer) {
      clearInterval(sim.tickTimer);
      sim.tickTimer = null;
    }
    if (sim.autoStopTimer) {
      clearTimeout(sim.autoStopTimer);
      sim.autoStopTimer = null;
    }

    for (const bot of sim.bots) {
      clearTimeout(bot.reconnectTimer);
      try {
        bot.socket?.disconnect();
      } catch {}
    }
    sim.bots = [];
    sim.absent = null;

    if (sim.gmSocket) {
      try {
        sim.gmSocket.disconnect();
      } catch {}
      sim.gmSocket = null;
    }
    sim.gmState = null;

    if (sim.running) {
      addLog(sim, 'warn', `⏹️ 模擬已停止（${reason}），所有虛擬連線已斷開。`);
    }
    sim.running = false;
    sim.stoppedAt = Date.now();
    sim.autoStopAt = null;
    pruneOldStoppedSessions();
    return true;
  }

  function stopAllSessions(reason = '全部停止') {
    for (const sim of getRunningSessions()) {
      stopSession(sim.id, reason);
    }
  }

  async function startSimulation(rawConfig) {
    const runningList = getRunningSessions();
    if (runningList.length >= MAX_CONCURRENT_SIMS) {
      const err = new Error(
        `目前已有 ${runningList.length} 場模擬同時執行中（全站上限 ${MAX_CONCURRENT_SIMS} 場），請先停止其中一場再啟動新模擬。`
      );
      err.status = 409;
      throw err;
    }

    const rehearsal = rawConfig.rehearsal === true;
    if (rehearsal) {
      const deck = loadDecks().find(d => d.deckId === 'minigame-lab');
      if (!deck?.cards.length) throw new Error('找不到正式任務卡');
      rawConfig = {
        roomMode: 'create', deckId: deck.deckId, botCount: deck.cards.length,
        behaviorMode: 'companion', autoStartGame: rawConfig.autoStartGame !== false,
      };
    }
    const botCount = clamp(parseInt(rawConfig.botCount, 10) || 10, 1, MAX_BOTS);
    const roomMode = rawConfig.roomMode === 'join' ? 'join' : 'create';
    const behaviorMode = ['companion', 'realistic', 'stress'].includes(rawConfig.behaviorMode)
      ? rawConfig.behaviorMode
      : 'realistic';
    const wrongRate = clamp(
      rawConfig.wrongRate === undefined ? 45 : parseInt(rawConfig.wrongRate, 10),
      0,
      100
    );
    const pace = ['slow', 'medium', 'fast'].includes(rawConfig.pace) ? rawConfig.pace : 'medium';

    const config = {
      rehearsal,
      roomMode,
      roomId: String(rawConfig.roomId || '').trim().toUpperCase(),
      deckId: String(rawConfig.deckId || 'oz-fairytale').trim(),
      autoStartGame: rawConfig.autoStartGame !== false,
      autoGmApprove: rawConfig.autoGmApprove !== false,
      botCount,
      behaviorMode,
      wrongRate,
      pace,
      features: {
        deliverClue: rawConfig.features?.deliverClue !== false,
        syncInk: rawConfig.features?.syncInk !== false,
        chatAndShare: rawConfig.features?.chatAndShare !== false,
        randomDisconnect: !!rawConfig.features?.randomDisconnect,
        testCooldown: rawConfig.features?.testCooldown !== false,
      },
    };

    if (config.roomMode === 'join') {
      if (!config.roomId || !rooms.has(config.roomId)) {
        const err = new Error(`找不到房號「${config.roomId || '（空白）'}」，請先於 /gm 建立房間再輸入房號。`);
        err.status = 400;
        throw err;
      }
      const dup = runningList.find((s) => s.roomId === config.roomId);
      if (dup) {
        const err = new Error(`房間 ${config.roomId} 已經有一場進行中的模擬（${dup.id}），請勿重複派駐同一房間。`);
        err.status = 409;
        throw err;
      }
    }

    const simId = `SIM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = Date.now();
    const sim = {
      id: simId,
      running: true,
      startedAt: now,
      stoppedAt: null,
      autoStopAt: now + AUTO_STOP_MS,
      autoStopTimer: null,
      tickTimer: null,
      config,
      roomId: null,
      gmPin: null,
      gmSocket: null,
      gmState: null,
      bots: [],
      logs: [],
      stats: createEmptyStats(),
    };
    sessions.set(simId, sim);

    sim.autoStopTimer = setTimeout(() => {
      stopSession(sim.id, '達 20 分鐘安全上限自動清場');
    }, AUTO_STOP_MS);

    addLog(
      sim,
      'info',
      `🚀 啟動模擬 [${simId}]：${botCount} 位 Bot｜模式=${behaviorMode}｜答錯率=${wrongRate}%｜節奏=${pace}`
    );

    if (config.roomMode === 'create') {
      const gmSock = createBotSocket();
      sim.gmSocket = gmSock;
      RoomSync.bind(gmSock, 'room', (st) => {
        sim.gmState = st;
        if (st && st.gmPin) sim.gmPin = st.gmPin;
      });
      try {
        await waitConnect(gmSock);
      } catch (err) {
        stopSession(sim.id, '主持人連線失敗');
        throw err;
      }
      const createRes = await emitWithAck(sim, gmSock, 'room:create', {
        playerName: '模擬主持人GM',
        deckId: config.deckId,
        gmMode: true,
      });
      if (!createRes.ok) {
        stopSession(sim.id, '建房失敗');
        const err = new Error(createRes.error || '模擬 GM 建房失敗');
        err.status = 400;
        throw err;
      }
      sim.roomId = createRes.roomId;
      const room = rooms.get(sim.roomId);
      sim.gmPin = room ? room.gmPin : null;
      addLog(sim, 'ok', `🏠 虛擬 GM 已建立房間 ${sim.roomId}（GM 同步碼：${sim.gmPin || '—'}）`);
    } else {
      sim.roomId = config.roomId;
      const room = rooms.get(sim.roomId);
      sim.gmPin = room ? room.gmPin : null;
      addLog(sim, 'info', `🔗 準備將 ${botCount} 位 Bot 派入現有房間 ${sim.roomId}`);
    }

    const batchSize = 10;
    for (let i = 0; i < botCount; i += batchSize) {
      if (!sim.running) break;
      const batch = [];
      for (let j = i; j < Math.min(i + batchSize, botCount); j++) {
        const idx = j + 1;
        const botName = `Bot${String(idx).padStart(2, '0')}`;
        batch.push(
          (async () => {
            const sock = createBotSocket();
            const bot = {
              name: botName,
              socket: sock,
              playerToken: null,
              state: null,
              wrongAttemptsOn: {},
              reconnecting: false,
            };
            RoomSync.bind(sock, 'room', (state) => {
              bot.state = state;
            });
            try {
              await waitConnect(sock);
              if (!sim.running) return sock.disconnect();
              const joinRes = await emitWithAck(sim, sock, 'room:join', {
                roomId: sim.roomId,
                playerName: botName,
              });
              if (!sim.running) return sock.disconnect();
              if (joinRes.ok) {
                bot.playerToken = joinRes.playerToken;
                sim.bots.push(bot);
                sim.stats.joinedCount += 1;
              } else {
                sim.stats.joinErrors += 1;
                addLog(sim, 'err', `⚠️ ${botName} 加入失敗：${joinRes.error}`);
                sock.disconnect();
              }
            } catch (err) {
              sim.stats.joinErrors += 1;
              addLog(sim, 'err', `⚠️ ${botName} 連線錯誤：${err.message}`);
              try {
                sock.disconnect();
              } catch {}
            }
          })()
        );
      }
      await Promise.all(batch);
    }

    addLog(sim, 'ok', `👥 已完成進房：${sim.stats.joinedCount} / ${botCount} 位 Bot 在線`);
    if (rehearsal && (!sim.gmSocket?.connected || sim.bots.filter(bot => bot.socket.connected).length !== botCount)) {
      stopSession(sim.id, '試玩連線未完成');
      throw new Error('試玩連線未完成，請再試一次。');
    }

    if (config.roomMode === 'create' && config.autoStartGame && sim.gmSocket?.connected) {
      const startRes = await emitWithAck(sim, sim.gmSocket, 'game:start', {});
      if (startRes.ok) {
        addLog(sim, 'ok', `🎮 虛擬 GM 已自動開局並發牌！`);
      } else {
        addLog(sim, 'err', `⚠️ 自動開局失敗：${startRes.error || '未知錯誤'}`);
        if (rehearsal) {
          stopSession(sim.id, '開局失敗');
          throw new Error(startRes.error || '開局失敗');
        }
      }
    }

    // In a host rehearsal only the teacher advances the class.
    if (!sim.running) throw new Error('模擬已停止');
    if (rehearsal) return sim;
    const tickIntervalMs =
      config.behaviorMode === 'stress'
        ? 450
        : config.pace === 'fast'
        ? 900
        : config.pace === 'slow'
        ? 3800
        : 2000;

    let busy = false;
    sim.tickTimer = setInterval(() => {
      if (busy) return;
      busy = true;
      runSimulationTick(sim).catch((err) => {
        addLog(sim, 'err', `模擬迴圈錯誤：${err.message}`);
      }).finally(() => { busy = false; });
    }, tickIntervalMs);

    return sim;
  }

  function buildSessionSnapshot(sim, includeLogs = true) {
    const room = sim.roomId ? rooms.get(sim.roomId) : null;
    let solvedCount = 0;
    let totalCount = 0;
    let roomWrongAttempts = 0;
    let roomOnlinePlayers = 0;

    if (room && room.deck) {
      const isBadge = room.deck.deckMode === 'badge';
      const activeSet = new Set(room.selectedCardCodes || room.deck.cards.map((c) => c.code));
      const missions = isBadge
        ? room.deck.cards.filter((c) => activeSet.has(c.code) && c.mission).map((c) => c.mission.code)
        : room.deck.cards.filter((c) => activeSet.has(c.code)).map((c) => c.code);
      totalCount = missions.length;
      solvedCount = missions.filter((code) => room.cardProgress[code]?.solved).length;
      roomWrongAttempts = room.wrongAttempts || 0;
      roomOnlinePlayers = room.players.filter((p) => p.role !== 'gm' && p.online).length;
    }

    const connectedBots = sim.bots.filter((b) => b.socket?.connected).length;
    const avgRttMs =
      sim.stats.rttCount > 0 ? Math.round((sim.stats.rttSumMs / sim.stats.rttCount) * 10) / 10 : 0;

    return {
      simId: sim.id,
      running: sim.running,
      config: sim.config,
      roomId: sim.roomId,
      gmPin: sim.gmPin,
      hasVirtualGm: !!(sim.gmSocket && sim.gmSocket.connected),
      roomStatus: room ? room.status : null,
      roomOnlinePlayers,
      connectedBots,
      targetBots: sim.config ? sim.config.botCount : 0,
      solvedCount,
      totalCount,
      roomWrongAttempts,
      stats: {
        ...sim.stats,
        avgRttMs,
      },
      elapsedSec: sim.running && sim.startedAt ? Math.floor((Date.now() - sim.startedAt) / 1000) : 0,
      autoStopInSec:
        sim.running && sim.autoStopAt ? Math.max(0, Math.floor((sim.autoStopAt - Date.now()) / 1000)) : 0,
      ...(includeLogs ? { logs: sim.logs } : {}),
    };
  }

  function requireSimKey(req, res, next) {
    const provided = String(req.headers['x-sim-key'] || '').trim();
    if (!provided || provided !== SIM_KEY) {
      return res.status(401).json({ error: '模擬測試密碼錯誤' });
    }
    next();
  }

  app.get('/sim', assets.page('sim.html'));

  app.post('/api/sim/auth', express.json(), (req, res) => {
    const key = String(req.body?.key || '').trim();
    if (!key || key !== SIM_KEY) {
      return res.status(401).json({ ok: false, error: '密碼錯誤，請向主辦教師確認測試密碼' });
    }
    res.json({ ok: true });
  });

  app.post('/api/sim/bandwidth', requireSimKey, (req, res) => {
    const value = monthly.calibrate(req.body);
    res.set('Cache-Control','no-store');
    if (!value) return res.status(400).json({error:'月份已變更或用量格式錯誤，請重新確認。'});
    res.json(value);
  });

  app.get('/api/sim/status', requireSimKey, (req, res) => {
    res.set('Cache-Control','no-store');
    const requestedId = String(req.query.simId || '').trim();
    const runningList = getRunningSessions();
    const allOrdered = [
      ...runningList.sort((a, b) => a.startedAt - b.startedAt),
      ...[...sessions.values()]
        .filter((s) => !s.running)
        .sort((a, b) => (b.stoppedAt || 0) - (a.stoppedAt || 0)),
    ];

    let selectedSim = requestedId ? sessions.get(requestedId) : null;
    if (!selectedSim) {
      selectedSim = runningList[0] || allOrdered[0] || null;
    }

    // Only sample the selected room while the teacher has the panel open.
    let usage;
    if (req.query.traffic) {
      const ids = [...rooms.keys()];
      const room = rooms.get(req.query.traffic) || rooms.get(selectedSim?.roomId) || rooms.get(ids.at(-1));
      usage = { rooms: ids, selected: room ? traffic.report(room) : null };
    }
    const summary = { usage, monthly:monthly.read(), maxConcurrentSims: MAX_CONCURRENT_SIMS, activeCount: runningList.length };
    if (req.query.compact === '1') return res.json(summary);

    const memMB = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
    const decks = loadDecks().map((d) => ({
      deckId: d.deckId,
      title: d.title,
      deckMode: d.deckMode || 'puzzle',
      cardCount: d.cards.length,
    }));
    res.json({
      ...summary,
      sessions: allOrdered.map((s) => buildSessionSnapshot(s, false)),
      selected: selectedSim ? buildSessionSnapshot(selectedSim, true) : null,
      memoryMB: memMB,
      decks,
    });
  });

  app.post('/api/sim/start', requireSimKey, express.json(), async (req, res) => {
    try {
      const sim = await startSimulation(req.body || {});
      if (sim.config.rehearsal && res.destroyed) {
        stopSession(sim.id, '已離開試玩');
        return;
      }
      res.json({
        ok: true,
        simId: sim.id,
        roomId: sim.roomId,
        gmPin: sim.gmPin,
        autoStopInSec: Math.max(1, Math.floor((sim.autoStopAt - Date.now()) / 1000)),
        activeCount: getRunningSessions().length,
        maxConcurrentSims: MAX_CONCURRENT_SIMS,
      });
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/sim/stop', requireSimKey, express.json(), (req, res) => {
    if (req.body?.all) {
      stopAllSessions('由控制台全部清場');
      return res.json({ ok: true, activeCount: 0 });
    }
    const simId = String(req.body?.simId || '').trim();
    const target = simId ? sessions.get(simId) : getRunningSessions()[0];
    if (target) {
      stopSession(target.id, '由控制台停止');
    }
    res.json({ ok: true, activeCount: getRunningSessions().length });
  });

  async function rehearse(sim, action) {
    const room = rooms.get(sim.roomId);
    if (!room || room.status !== 'playing' || !sim.gmSocket?.connected) throw new Error('請先開始遊戲');
    if (action === 'offline') {
      if (sim.absent) throw new Error('請先讓離線學生重新加入');
      const bot = pickRandom(sim.bots.filter(b => b.socket.connected && b.state?.myCards.length));
      if (!bot) throw new Error('找不到持牌的虛擬學生');
      sim.absent = bot;
      bot.socket.disconnect();
      return { absent: bot.name, message: bot.name + ' 已離線，原手牌保留。' };
    }
    if (action === 'rejoin') {
      const bot = sim.absent;
      if (!bot) throw new Error('請先模擬學生離線');
      const socket = createBotSocket();
      try {
        await waitConnect(socket);
        if (!sim.running) throw new Error('試玩已結束');
        RoomSync.bind(socket, 'room', state => { bot.state = state; });
        const joined = await emitWithAck(sim, socket, 'room:join', {roomId:room.id, playerName:bot.name});
        if (!joined.ok || !sim.running) throw new Error(joined.error || '試玩已結束');
        bot.socket = socket;
        bot.playerToken = joined.playerToken;
        sim.absent = null;
        return { absent: null, message: bot.name + ' 已同名加入，可在「玩家持牌狀態」練習移交。' };
      } catch (err) {
        socket.disconnect();
        throw err;
      }
    }
    if (action === 'burst') {
      const laser = b => b.state?.myCards.find(c => c.minigame === 'laser-array' && !c.solved);
      const bot = sim.bots.find(b => b.socket.connected && laser(b)?.minigameState?.mirrors?.length);
      if (!bot) throw new Error('請在雷射光學陣有人持牌且未通關時測試');
      const card = laser(bot);
      const {r,c} = card.minigameState.mirrors[0];
      const timings = [];
      for (let i=0; i<18 && sim.running; i++) {
        const start = Date.now();
        const result = await emitWithAck(sim, bot.socket, 'game:minigameAction', {
          cardCode:card.code, action:'toggleMirror', payload:{r,c},
        });
        if (!result.ok) throw new Error(result.error || '操作中斷');
        timings.push(Date.now() - start);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const mean = Math.round(timings.reduce((sum,t) => sum+t,0) / timings.length);
      return {message:`虛擬學生操作 ${timings.length} 次，伺服器端往返平均 ${mean} ms，最長 ${Math.max(...timings)} ms。`};
    }
    const pending = new Map();
    for (const card of sim.gmState?.gmCards || []) {
      if (!card.solved) pending.set(card.linkedGroup || card.code, card.code);
    }
    const count = action === 'one' ? 1 : action === 'lastThree' ? pending.size - 3 : pending.size;
    if (count <= 0) throw new Error('已進入最後三關');
    const startedAt = room.startedAt;
    for (const cardCode of [...pending.values()].slice(0,count)) {
      if (!sim.running || startedAt !== room.startedAt) throw new Error('原場次已結束');
      const result = await emitWithAck(sim, sim.gmSocket, 'gm:forceSolve', {cardCode});
      if (!result.ok) throw new Error(result.error || '無法模擬通關');
      sim.stats.gmForceSolved++;
    }
    return {message:`已由主持人標記 ${count} 關完成。`};
  }

  app.post('/api/sim/action', requireSimKey, express.json(), async (req, res) => {
    const action = String(req.body?.action || '');
    const simId = String(req.body?.simId || '').trim();
    const sim = simId ? sessions.get(simId) : getRunningSessions()[0];

    if (!sim || !sim.running) {
      return res.status(400).json({ ok: false, error: '找不到執行中的模擬場次' });
    }

    const activeBots = sim.bots.filter((b) => b.socket?.connected && !b.reconnecting);

    if (['offline','rejoin','one','lastThree','finish','burst'].includes(action)) {
      if (!simId || !sim.config.rehearsal) return res.status(400).json({error:'僅限主持人試玩場次'});
      if (sim.busy) return res.status(409).json({error:'上一個模擬操作進行中'});
      sim.busy = true;
      try {
        const result = await rehearse(sim, action);
        return res.json({ok:true, ...result});
      } catch (err) {
        return res.status(400).json({error:err.message});
      } finally {
        sim.busy = false;
      }
    }

    if (action === 'startGame') {
      if (!sim.gmSocket?.connected) {
        return res.status(400).json({ ok: false, error: '此模式由外部 /gm 控場，請在 /gm 按開始遊戲' });
      }
      const r = await emitWithAck(sim, sim.gmSocket, 'game:start', {});
      if (r.ok) {
        addLog(sim, 'ok', '🎮 已由虛擬 GM 觸發開局！');
        return res.json({ ok: true });
      }
      return res.status(400).json({ ok: false, error: r.error || '開局失敗' });
    }

    if (action === 'triggerWrong' || action === 'triggerCooldownTest') {
      const candidates = activeBots
        .map((bot) => ({
          bot,
          missions: getBotUnsolvedMissions(bot).filter((m) => m.verifyType !== 'gm-approve'),
        }))
        .filter((x) => x.missions.length > 0);

      if (candidates.length === 0) {
        return res.status(400).json({ ok: false, error: '目前沒有 Bot 持有尚未解開的可作答任務' });
      }
      const pick = pickRandom(candidates);
      await botSubmitWrong(sim, pick.bot, pickRandom(pick.missions), action === 'triggerCooldownTest');
      return res.json({ ok: true });
    }

    if (action === 'triggerSolveOne') {
      const candidates = activeBots
        .map((bot) => ({
          bot,
          missions: getBotUnsolvedMissions(bot),
        }))
        .filter((x) => x.missions.length > 0);

      if (candidates.length === 0) {
        return res.status(400).json({ ok: false, error: '目前沒有 Bot 持有尚未解開的任務' });
      }
      const pick = pickRandom(candidates);
      await botSubmitCorrect(sim, pick.bot, pickRandom(pick.missions));
      return res.json({ ok: true });
    }

    if (action === 'triggerReconnect') {
      const bot = pickRandom(activeBots);
      if (!bot) return res.status(400).json({ ok: false, error: '沒有在線 Bot' });
      botReconnectTest(sim, bot);
      return res.json({ ok: true });
    }

    if (action === 'triggerInk') {
      const bot = pickRandom(activeBots);
      if (!bot) return res.status(400).json({ ok: false, error: '沒有在線 Bot' });
      botSendSimulatedInk(sim, bot);
      return res.json({ ok: true });
    }

    res.status(400).json({ ok: false, error: '未知的操作指令' });
  });

  process.on('SIGINT', () => stopAllSessions('伺服器關閉'));
  process.on('SIGTERM', () => stopAllSessions('伺服器關閉'));

  return { SIM_KEY, requireSimKey, stopAllSessions };
}

module.exports = { registerSimulator };
