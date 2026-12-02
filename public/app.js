const socket = io();

const IS_GM_PORTAL = window.location.pathname.startsWith('/gm');
const IS_DEBUG_MODE = new URLSearchParams(window.location.search).get('debug') === '1';
const STORAGE_KEY = IS_GM_PORTAL ? 'coop_puzzle_gm_session_v2' : 'coop_puzzle_player_session_v2';
const USED_CLUES_PREFIX = 'coop_used_clues_';
const CARD_NOTE_PREFIX = 'coop_card_note_';
const CLUE_DOTS_PREFIX = 'coop_clue_dots_';
const INK_STROKES_PREFIX = 'coop_ink_strokes_';

let currentState = null;
let boardState = null;
let isBoardMode = false;
let boardSoundEnabled = true;
let boardCelebrateTimer = null;
let boardTimerInterval = null;
let decksList = [];
let timerInterval = null;
let victoryShownForRoom = false;
let notesDebounce = null;
let isEditingNotes = false;
let dismissedBroadcastId = null;
let activeMobileTab = 'hand';
let activePuzzleCode = null;
let lastSeenChatCount = 0;
let selectedHandIndex = 0;
let lastCardSwipeDir = null;
const openNoteCards = new Set();

// DOM 元件快取
const views = {
  home: document.getElementById('view-home'),
  lobby: document.getElementById('view-lobby'),
  game: document.getElementById('view-game'),
  board: document.getElementById('view-board'),
};

const el = {
  toastContainer: document.getElementById('toast-container'),
  homeBrandBadge: document.getElementById('home-brand-badge'),
  homeTitle: document.getElementById('home-title'),
  homeSubtitle: document.getElementById('home-subtitle'),
  labelInputName: document.getElementById('label-input-name'),
  panelPlayerJoin: document.getElementById('panel-player-join'),
  panelGmCreate: document.getElementById('panel-gm-create'),
  reconnectBanner: document.getElementById('reconnect-banner'),
  reconnectInfo: document.getElementById('reconnect-info'),
  btnReconnect: document.getElementById('btn-reconnect'),
  btnClearSession: document.getElementById('btn-clear-session'),
  inputName: document.getElementById('input-name'),
  selectDeck: document.getElementById('select-deck'),
  deckDescPreview: document.getElementById('deck-desc-preview'),
  checkboxGmMode: document.getElementById('checkbox-gm-mode'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  inputGmRoomId: document.getElementById('input-gm-room-id'),
  inputGmPin: document.getElementById('input-gm-pin'),
  btnJoinBoard: document.getElementById('btn-join-board'),
  btnSyncGm: document.getElementById('btn-sync-gm'),
  inputRoomId: document.getElementById('input-room-id'),
  btnJoinRoom: document.getElementById('btn-join-room'),

  // Lobby
  lobbyDeckTitle: document.getElementById('lobby-deck-title'),
  lobbyDeckDesc: document.getElementById('lobby-deck-desc'),
  lobbyRoomId: document.getElementById('lobby-room-id'),
  btnOpenQr: document.getElementById('btn-open-qr'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnCopyCode: document.getElementById('btn-copy-code'),
  lobbyGmToolsBar: document.getElementById('lobby-gm-tools-bar'),
  lobbyGmPinPill: document.getElementById('lobby-gm-pin-pill'),
  btnLobbyOpenBoard: document.getElementById('btn-lobby-open-board'),
  lobbyQrWrap: document.getElementById('lobby-qr-wrap'),
  lobbyQrImg: document.getElementById('lobby-qr-img'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  lobbyPlayerList: document.getElementById('lobby-player-list'),
  hostDeckSwitcher: document.getElementById('host-deck-switcher'),
  lobbySelectDeck: document.getElementById('lobby-select-deck'),
  lobbySelectedSummary: document.getElementById('lobby-selected-summary'),
  lobbyCardPicker: document.getElementById('lobby-card-picker'),
  lobbyCardGrid: document.getElementById('lobby-card-grid'),
  btnPickAll: document.getElementById('btn-pick-all'),
  btnPickNone: document.getElementById('btn-pick-none'),
  btnPickRand5: document.getElementById('btn-pick-rand-5'),
  btnPickRand10: document.getElementById('btn-pick-rand-10'),
  btnPickRand15: document.getElementById('btn-pick-rand-15'),
  dealModeBox: document.getElementById('deal-mode-box'),
  manualAssignPanel: document.getElementById('manual-assign-panel'),
  manualAssignStats: document.getElementById('manual-assign-stats'),
  manualAssignList: document.getElementById('manual-assign-list'),
  btnClearAssignments: document.getElementById('btn-clear-assignments'),
  btnStartGame: document.getElementById('btn-start-game'),
  waitingHostMsg: document.getElementById('waiting-host-msg'),
  btnLeaveLobby: document.getElementById('btn-leave-lobby'),

  // Game top bar
  gameRoomId: document.getElementById('game-room-id'),
  gmModeBadge: document.getElementById('gm-mode-badge'),
  gameDeckTitle: document.getElementById('game-deck-title'),
  btnOpenQrGame: document.getElementById('btn-open-qr-game'),
  btnCopyInviteGame: document.getElementById('btn-copy-invite-game'),
  progressLabel: document.getElementById('progress-label'),
  progressFill: document.getElementById('progress-fill'),
  statTimer: document.getElementById('stat-timer'),
  statWrong: document.getElementById('stat-wrong'),
  statHints: document.getElementById('stat-hints'),
  btnOpenPlayers: document.getElementById('btn-open-players'),
  gamePlayerCount: document.getElementById('game-player-count'),

  // GM Broadcast Banner & Console
  gmBroadcastBanner: document.getElementById('gm-broadcast-banner'),
  gmBroadcastText: document.getElementById('gm-broadcast-text'),
  gmBroadcastTime: document.getElementById('gm-broadcast-time'),
  btnDismissBroadcast: document.getElementById('btn-dismiss-broadcast'),
  gmConsoleSection: document.getElementById('gm-console-section'),
  gmConsolePinPill: document.getElementById('gm-console-pin-pill'),
  btnGmOpenBoard: document.getElementById('btn-gm-open-board'),
  gmBroadcastForm: document.getElementById('gm-broadcast-form'),
  inputGmBroadcast: document.getElementById('input-gm-broadcast'),
  gmPlayersHands: document.getElementById('gm-players-hands'),
  gmCardsCount: document.getElementById('gm-cards-count'),
  inputGmFilter: document.getElementById('input-gm-filter'),
  selectGmStatus: document.getElementById('select-gm-status'),
  gmCardsContainer: document.getElementById('gm-cards-container'),
  btnGmRedistribute: document.getElementById('btn-gm-redistribute'),
  btnGmReturnLobby: document.getElementById('btn-gm-return-lobby'),

  // Game main
  sharedCountBadge: document.getElementById('shared-count-badge'),
  sharedCardsContainer: document.getElementById('shared-cards-container'),
  handSection: document.getElementById('hand-section'),
  myCardsCount: document.getElementById('my-cards-count'),
  btnPrevCard: document.getElementById('btn-prev-card'),
  btnNextCard: document.getElementById('btn-next-card'),
  handPageIndicator: document.getElementById('hand-page-indicator'),
  handCardPills: document.getElementById('hand-card-pills'),
  myCardsContainer: document.getElementById('my-cards-container'),
  inputFilterCode: document.getElementById('input-filter-code'),

  // TV Scoreboard View
  boardRoomId: document.getElementById('board-room-id'),
  boardDeckTitle: document.getElementById('board-deck-title'),
  boardProgressText: document.getElementById('board-progress-text'),
  boardProgressFill: document.getElementById('board-progress-fill'),
  boardTimer: document.getElementById('board-timer'),
  boardWrong: document.getElementById('board-wrong'),
  btnBoardSound: document.getElementById('btn-board-sound'),
  btnBoardBackGm: document.getElementById('btn-board-back-gm'),
  boardBroadcastStrip: document.getElementById('board-broadcast-strip'),
  boardBroadcastText: document.getElementById('board-broadcast-text'),
  boardLobbyStage: document.getElementById('board-lobby-stage'),
  boardLobbyQrImg: document.getElementById('board-lobby-qr-img'),
  boardLobbyCode: document.getElementById('board-lobby-code'),
  boardLobbyCount: document.getElementById('board-lobby-count'),
  boardLobbyPlayers: document.getElementById('board-lobby-players'),
  boardPlayingStage: document.getElementById('board-playing-stage'),
  boardMiniQrBtn: document.getElementById('board-mini-qr-btn'),
  boardCaseGrid: document.getElementById('board-case-grid'),
  boardLeaderboard: document.getElementById('board-leaderboard'),
  boardFeed: document.getElementById('board-feed'),
  boardCelebrateOverlay: document.getElementById('board-celebrate-overlay'),
  boardCelIcon: document.getElementById('board-cel-icon'),
  boardCelTitle: document.getElementById('board-cel-title'),
  boardCelSub: document.getElementById('board-cel-sub'),

  // Side
  answerBox: document.getElementById('answer-box'),
  answerForm: document.getElementById('answer-form'),
  selectAnswerCode: document.getElementById('select-answer-code'),
  inputAnswer: document.getElementById('input-answer'),
  answerFeedback: document.getElementById('answer-feedback'),
  overviewGrid: document.getElementById('overview-grid'),
  overviewDetail: document.getElementById('overview-detail'),
  chatMessages: document.getElementById('chat-messages'),
  chatForm: document.getElementById('chat-form'),
  inputChat: document.getElementById('input-chat'),
  sharedNotesInput: document.getElementById('shared-notes-input'),
  notesSyncStatus: document.getElementById('notes-sync-status'),

  // Modals
  modalPlayers: document.getElementById('modal-players'),
  btnClosePlayers: document.getElementById('btn-close-players'),
  gamePlayerList: document.getElementById('game-player-list'),
  hostTools: document.getElementById('host-tools'),
  btnRedistribute: document.getElementById('btn-redistribute'),
  btnReturnLobby: document.getElementById('btn-return-lobby'),
  claimHostWrap: document.getElementById('claim-host-wrap'),
  btnClaimHost: document.getElementById('btn-claim-host'),

  modalVictory: document.getElementById('modal-victory'),
  victorySubtitle: document.getElementById('victory-subtitle'),
  vTime: document.getElementById('v-time'),
  vWrong: document.getElementById('v-wrong'),
  vHints: document.getElementById('v-hints'),
  vPlayerRanking: document.getElementById('v-player-ranking'),
  btnVictoryLobby: document.getElementById('btn-victory-lobby'),
  btnVictoryClose: document.getElementById('btn-victory-close'),

  // QR Modal
  modalQr: document.getElementById('modal-qr'),
  btnCloseQr: document.getElementById('btn-close-qr'),
  modalQrImg: document.getElementById('modal-qr-img'),
  modalQrRoomId: document.getElementById('modal-qr-room-id'),
  modalQrUrl: document.getElementById('modal-qr-url'),
  btnQrCopyInvite: document.getElementById('btn-qr-copy-invite'),
  btnQrCopyCode: document.getElementById('btn-qr-copy-code'),

  // Debug Home Box
  debugHomeBox: document.getElementById('debug-home-box'),
  btnDebugQuickMissions: document.getElementById('btn-debug-quick-missions'),
  btnDebugQuickAll: document.getElementById('btn-debug-quick-all'),

  // Debug Hand Bar
  debugHandBar: document.getElementById('debug-hand-bar'),
  debugOnlyMissions: document.getElementById('debug-only-missions'),
  debugMissionSelect: document.getElementById('debug-mission-select'),
  btnDebugPull: document.getElementById('btn-debug-pull'),
  btnDebugAnswer: document.getElementById('btn-debug-answer'),

  // Prop Image Viewer & 5-Color Canvas
  modalPropViewer: document.getElementById('modal-prop-viewer'),
  pvTitle: document.getElementById('pv-title'),
  pvTabs: document.getElementById('pv-tabs'),
  btnClosePv: document.getElementById('btn-close-pv'),
  pvStage: document.getElementById('pv-stage'),
  pvCanvasWrap: document.getElementById('pv-canvas-wrap'),
  pvImg: document.getElementById('pv-img'),
  pvCanvas: document.getElementById('pv-canvas'),
  btnPvUndo: document.getElementById('btn-pv-undo'),
  btnPvClear: document.getElementById('btn-pv-clear'),
  btnPvToggleInk: document.getElementById('btn-pv-toggle-ink'),

  // Mobile Bottom Nav
  mnavHandIcon: document.getElementById('mnav-hand-icon'),
  mnavHandLabel: document.getElementById('mnav-hand-label'),
  mnavBadgeHand: document.getElementById('mnav-badge-hand'),
  mnavBadgeTable: document.getElementById('mnav-badge-table'),
  mnavBadgeOverview: document.getElementById('mnav-badge-overview'),
  mnavDotChat: document.getElementById('mnav-dot-chat'),

  // Full-Screen Puzzle Modal
  modalPuzzle: document.getElementById('modal-puzzle'),
  btnClosePuzzle: document.getElementById('btn-close-puzzle'),
  pmCode: document.getElementById('pm-code'),
  pmTitle: document.getElementById('pm-title'),
  pmMeta: document.getElementById('pm-meta'),
  pmStatusBadge: document.getElementById('pm-status-badge'),
  pmPuzzleText: document.getElementById('pm-puzzle-text'),
  pmHintBox: document.getElementById('pm-hint-box'),
  puzzleMinigameSlot: document.getElementById('puzzle-minigame-slot'),
  pmCluesSection: document.getElementById('pm-clues-section'),
  pmCluesWrap: document.getElementById('pm-clues-wrap'),
  pmAnswerSection: document.getElementById('pm-answer-section'),
  pmAnswerForm: document.getElementById('pm-answer-form'),
  pmAnswerInput: document.getElementById('pm-answer-input'),
  pmAnswerFeedback: document.getElementById('pm-answer-feedback'),
  pmBtnHint: document.getElementById('pm-btn-hint'),
  pmBtnShare: document.getElementById('pm-btn-share'),
};

// ===== 工具函式 =====
function showToast(msg, type = 'info') {
  const div = document.createElement('div');
  div.className = `toast ${type}`;
  div.textContent = msg;
  el.toastContainer.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    setTimeout(() => div.remove(), 220);
  }, 3200);
}

function switchView(name) {
  Object.entries(views).forEach(([key, node]) => {
    node.classList.toggle('active', key === name);
  });
}

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 安全富文本渲染：先跳脫 HTML，僅轉換 [red]/[blue]/[orange]/[green] 彩色字標籤（供 A3 奶奶謎題使用）
function formatRichText(str) {
  return escapeHtml(str)
    .replace(/\[red\](.*?)\[\/red\]/g, '<span class="rt-red">$1</span>')
    .replace(/\[blue\](.*?)\[\/blue\]/g, '<span class="rt-blue">$1</span>')
    .replace(/\[orange\](.*?)\[\/orange\]/g, '<span class="rt-orange">$1</span>')
    .replace(/\[green\](.*?)\[\/green\]/g, '<span class="rt-green">$1</span>');
}

// 使用 sessionStorage 讓同一瀏覽器的不同分頁／無痕視窗身分完全獨立，重整仍可斷線重連
function saveSession(data) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function clearSession() {
  sessionStorage.removeItem(STORAGE_KEY);
}

function getUsedClues(roomId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(USED_CLUES_PREFIX + roomId) || '[]'));
  } catch {
    return new Set();
  }
}

function toggleUsedClue(roomId, clueKey) {
  const set = getUsedClues(roomId);
  if (set.has(clueKey)) set.delete(clueKey);
  else set.add(clueKey);
  localStorage.setItem(USED_CLUES_PREFIX + roomId, JSON.stringify([...set]));
}

function getCardNote(roomId, cardCode) {
  try {
    return localStorage.getItem(`${CARD_NOTE_PREFIX}${roomId}_${cardCode}`) || '';
  } catch {
    return '';
  }
}

function saveCardNote(roomId, cardCode, val) {
  try {
    localStorage.setItem(`${CARD_NOTE_PREFIX}${roomId}_${cardCode}`, val);
  } catch {}
}

function getClueDots(roomId, cardCode) {
  try {
    return new Set(JSON.parse(localStorage.getItem(`${CLUE_DOTS_PREFIX}${roomId}_${cardCode}`) || '[]'));
  } catch {
    return new Set();
  }
}

function toggleClueDot(roomId, cardCode, dotIdx) {
  const set = getClueDots(roomId, cardCode);
  if (set.has(dotIdx)) set.delete(dotIdx);
  else set.add(dotIdx);
  localStorage.setItem(`${CLUE_DOTS_PREFIX}${roomId}_${cardCode}`, JSON.stringify([...set]));
}

// 免音檔 Web Audio 合成音效（供電視大螢幕記分板炒熱氣氛）
function playBoardSound(type) {
  if (!boardSoundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (freq, start, dur, wave = 'triangle', gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(gainVal, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur);
    };

    if (type === 'solve') {
      tone(523.25, 0, 0.16);
      tone(659.25, 0.12, 0.18);
      tone(783.99, 0.24, 0.35);
    } else if (type === 'victory') {
      tone(523.25, 0, 0.15);
      tone(659.25, 0.12, 0.15);
      tone(783.99, 0.24, 0.15);
      tone(1046.5, 0.36, 0.55);
    } else if (type === 'wrong') {
      tone(180, 0, 0.22, 'sawtooth', 0.08);
    } else if (type === 'broadcast') {
      tone(880, 0, 0.1, 'sine', 0.1);
      tone(660, 0.11, 0.16, 'sine', 0.1);
    }
  } catch {}
}

function formatDuration(ms) {
  if (!ms || ms < 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getJoinUrl(roomId) {
  return `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
}

function getQrImageUrl(roomId) {
  return `/api/qrcode?text=${encodeURIComponent(getJoinUrl(roomId))}`;
}

function openQrModal(roomId) {
  const url = getJoinUrl(roomId);
  el.modalQrRoomId.textContent = roomId;
  el.modalQrUrl.textContent = url;
  el.modalQrImg.src = getQrImageUrl(roomId);
  el.modalQr.classList.remove('hidden');
}

function copyInviteLink(roomId) {
  const url = getJoinUrl(roomId);
  const text = `🧩 共同協力解謎桌遊邀請！\n房號：${roomId}\n點擊加入：${url}`;
  navigator.clipboard
    .writeText(text)
    .then(() => showToast(`已複製邀請文案（含房號 ${roomId} 與連結）！`, 'success'))
    .catch(() => showToast(`請手動分享房號：${roomId}`, 'info'));
}

function copyRoomCode(roomId) {
  navigator.clipboard
    .writeText(roomId)
    .then(() => showToast(`已複製 4 碼房號：${roomId}`, 'success'))
    .catch(() => showToast(`房號：${roomId}`, 'info'));
}

// ===== 初始化：設定入口模式（/ 玩家頁 vs /gm 主持人頁）、載入劇本與檢查重連 =====
async function init() {
  // 切換首頁呈現（/gm 為主持人專屬開房頁；/ 為玩家加入頁）
  if (IS_GM_PORTAL) {
    document.title = '主持人專頁｜線上共同協力解謎桌遊';
    el.homeBrandBadge.textContent = 'GAME MASTER PORTAL';
    el.homeTitle.textContent = '🎙️ 主持人（GM）開房專頁';
    el.homeSubtitle.textContent = '建立房間後可顯示現場 QR Code 讓玩家掃碼進房，並自由挑選題卡與發牌方式。';
    el.labelInputName.textContent = '主持人暱稱';
    el.inputName.placeholder = '例如：主持人阿明、GM';
    el.panelPlayerJoin.classList.add('hidden');
    el.panelGmCreate.classList.remove('hidden');
  } else {
    el.panelPlayerJoin.classList.remove('hidden');
    el.panelGmCreate.classList.add('hidden');
  }

  try {
    const res = await fetch('/api/decks');
    decksList = await res.json();
    renderDeckSelectors();
  } catch {
    showToast('無法載入劇本清單，請確認伺服器是否運行中', 'error');
  }

  // 檢查網址是否帶有 ?room=XXXX（掃 QR Code 或點邀請連結進入）
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    el.inputRoomId.value = urlRoom.toUpperCase();
    if (!IS_GM_PORTAL) {
      el.inputName.focus();
    }
  }

  // 檢查同分頁上次的 session
  const session = loadSession();
  if (session && session.roomId && session.playerToken) {
    if (!el.inputName.value && session.playerName) {
      el.inputName.value = session.playerName;
    }
    el.reconnectInfo.textContent = `房號 ${session.roomId}（暱稱：${session.playerName || '成員'}）`;
    el.reconnectBanner.classList.remove('hidden');
  }
}

function renderDeckSelectors() {
  const optionsHtml = decksList
    .map((d) => `<option value="${escapeHtml(d.deckId)}">${escapeHtml(d.title)}（${d.cardCount} 張牌）</option>`)
    .join('');

  el.selectDeck.innerHTML = optionsHtml;
  el.lobbySelectDeck.innerHTML = optionsHtml;
  updateDeckPreview();
}

function updateDeckPreview() {
  const deck = decksList.find((d) => d.deckId === el.selectDeck.value);
  el.deckDescPreview.textContent = deck ? deck.description : '';
}

// ===== 事件綁定：首頁 =====
el.selectDeck.addEventListener('change', updateDeckPreview);

// /gm 首頁子分頁切換（建立新房間 / 記分板＆雙機同步）
document.querySelectorAll('.gm-ptab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.gmPtab;
    document.querySelectorAll('.gm-ptab').forEach((b) => b.classList.toggle('active', b === btn));
    document.getElementById('gm-ptab-create').classList.toggle('hidden', target !== 'create');
    document.getElementById('gm-ptab-connect').classList.toggle('hidden', target !== 'connect');
  });
});

el.btnJoinBoard.addEventListener('click', () => {
  const roomId = el.inputGmRoomId.value.trim().toUpperCase();
  if (!roomId) {
    showToast('請輸入 4 碼房號！', 'error');
    el.inputGmRoomId.focus();
    return;
  }
  socket.emit('board:join', { roomId }, (res) => {
    if (res.error) return showToast(res.error, 'error');
    isBoardMode = true;
    el.btnBoardBackGm.classList.add('hidden');
    switchView('board');
    showToast(`已連線至房間 ${res.roomId} 大螢幕記分板！`, 'success');
  });
});

el.btnSyncGm.addEventListener('click', () => {
  const roomId = el.inputGmRoomId.value.trim().toUpperCase();
  const gmPin = el.inputGmPin.value.trim();
  if (!roomId || !gmPin) {
    showToast('請輸入 4 碼房號與 4 碼 GM 同步碼！', 'error');
    return;
  }
  socket.emit('gm:syncJoin', { roomId, gmPin }, (res) => {
    if (res.error) return showToast(res.error, 'error');
    saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName: res.playerName });
    victoryShownForRoom = false;
    isBoardMode = false;
    showToast(`已同步成為房間 ${res.roomId} 的主持人控場裝置！`, 'success');
  });
});

// GM 畫面一鍵切換大螢幕記分板
function enterBoardModeFromGM() {
  if (!currentState) return;
  socket.emit('board:join', { roomId: currentState.roomId }, (res) => {
    if (res && res.error) return showToast(res.error, 'error');
    isBoardMode = true;
    el.btnBoardBackGm.classList.remove('hidden');
    switchView('board');
  });
}

el.btnLobbyOpenBoard.addEventListener('click', enterBoardModeFromGM);
el.btnGmOpenBoard.addEventListener('click', enterBoardModeFromGM);
el.btnBoardBackGm.addEventListener('click', () => {
  isBoardMode = false;
  if (currentState) {
    switchView(currentState.status === 'lobby' ? 'lobby' : 'game');
  } else {
    switchView('home');
  }
});

el.btnBoardSound.addEventListener('click', () => {
  boardSoundEnabled = !boardSoundEnabled;
  el.btnBoardSound.textContent = boardSoundEnabled ? '🔊 音效：開' : '🔇 音效：關';
  if (boardSoundEnabled) playBoardSound('broadcast');
});

el.boardMiniQrBtn.addEventListener('click', () => {
  if (boardState) openQrModal(boardState.roomId);
});

// GM 控場內部分頁（案件與救援 / 玩家持牌狀態）
document.querySelectorAll('.gm-subtab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.gmSubtab;
    document.querySelectorAll('.gm-subtab').forEach((b) => b.classList.toggle('active', b === btn));
    document.getElementById('gm-subpane-cases').classList.toggle('hidden', target !== 'cases');
    document.getElementById('gm-subpane-players').classList.toggle('hidden', target !== 'players');
  });
});

el.btnCreateRoom.addEventListener('click', () => {
  const playerName = el.inputName.value.trim();
  if (!playerName) {
    showToast('請先輸入你的暱稱！', 'error');
    el.inputName.focus();
    return;
  }
  const deckId = el.selectDeck.value;
  const gmMode = el.checkboxGmMode ? el.checkboxGmMode.checked : true;
  socket.emit('room:create', { playerName, deckId, gmMode }, (res) => {
    if (res.error) return showToast(res.error, 'error');
    saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName });
    victoryShownForRoom = false;
    showToast(`房間 ${res.roomId} 建立成功！`, 'success');
  });
});

el.btnJoinRoom.addEventListener('click', () => {
  const playerName = el.inputName.value.trim();
  const roomId = el.inputRoomId.value.trim().toUpperCase();
  if (!playerName) {
    showToast('請先輸入你的暱稱！', 'error');
    el.inputName.focus();
    return;
  }
  if (!roomId) {
    showToast('請輸入 4 碼房號！', 'error');
    el.inputRoomId.focus();
    return;
  }
  const saved = loadSession();
  const tokenToTry =
    saved && saved.roomId === roomId && saved.playerName === playerName ? saved.playerToken : null;

  socket.emit('room:join', { roomId, playerName, playerToken: tokenToTry }, (res) => {
    if (res.error) return showToast(res.error, 'error');
    saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName });
    victoryShownForRoom = false;
    showToast(res.reconnected ? '已無縫重連回房間！' : `成功加入房間 ${res.roomId}！`, 'success');
  });
});

el.btnReconnect.addEventListener('click', () => {
  const session = loadSession();
  if (!session) return;
  socket.emit(
    'room:join',
    { roomId: session.roomId, playerName: session.playerName, playerToken: session.playerToken },
    (res) => {
      if (res.error) {
        showToast(`重連失敗：${res.error}`, 'error');
        clearSession();
        el.reconnectBanner.classList.add('hidden');
        return;
      }
      showToast('已重新連回房間並恢復手牌！', 'success');
    }
  );
});

el.btnClearSession.addEventListener('click', () => {
  clearSession();
  el.reconnectBanner.classList.add('hidden');
});

// ===== 事件綁定：大廳與 QR Code =====
el.btnCopyInvite.addEventListener('click', () => {
  if (currentState) copyInviteLink(currentState.roomId);
});

el.btnCopyCode.addEventListener('click', () => {
  if (currentState) copyRoomCode(currentState.roomId);
});

el.btnOpenQr.addEventListener('click', () => {
  if (currentState) openQrModal(currentState.roomId);
});

el.lobbyQrWrap.addEventListener('click', () => {
  if (currentState) openQrModal(currentState.roomId);
});

el.btnOpenQrGame.addEventListener('click', () => {
  if (currentState) openQrModal(currentState.roomId);
});

el.btnCopyInviteGame.addEventListener('click', () => {
  if (currentState) copyInviteLink(currentState.roomId);
});

el.btnCloseQr.addEventListener('click', () => el.modalQr.classList.add('hidden'));
el.modalQr.querySelector('.modal-backdrop').addEventListener('click', () => el.modalQr.classList.add('hidden'));
el.btnQrCopyInvite.addEventListener('click', () => {
  if (currentState) copyInviteLink(currentState.roomId);
});
el.btnQrCopyCode.addEventListener('click', () => {
  if (currentState) copyRoomCode(currentState.roomId);
});

// 發牌方式切換（隨機平均 / 手動指定）
document.querySelectorAll('input[name="deal-mode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!currentState) return;
    socket.emit('room:setDealConfig', { dealMode: radio.value }, (res) => {
      if (res && res.error) showToast(res.error, 'error');
    });
  });
});

el.btnClearAssignments.addEventListener('click', () => {
  if (!currentState) return;
  socket.emit('room:setDealConfig', { manualAssignments: {} }, (res) => {
    if (res && res.error) showToast(res.error, 'error');
    else showToast('已清空所有手動指定', 'info');
  });
});

el.lobbySelectDeck.addEventListener('change', () => {
  socket.emit('room:selectDeck', { deckId: el.lobbySelectDeck.value }, (res) => {
    if (res.error) showToast(res.error, 'error');
  });
});

el.btnStartGame.addEventListener('click', () => {
  socket.emit('game:start', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
  });
});

// 大廳選牌快捷按鈕
function emitSelectCards(cardCodes) {
  socket.emit('room:selectCards', { cardCodes }, (res) => {
    if (res && res.error) showToast(res.error, 'error');
  });
}

function pickRandomCards(count) {
  if (!currentState || !currentState.deckCards) return;
  const codes = currentState.deckCards.map((c) => c.code);
  for (let i = codes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [codes[i], codes[j]] = [codes[j], codes[i]];
  }
  emitSelectCards(codes.slice(0, Math.min(count, codes.length)));
}

el.btnPickAll.addEventListener('click', () => {
  if (!currentState || !currentState.deckCards) return;
  emitSelectCards(currentState.deckCards.map((c) => c.code));
});
el.btnPickNone.addEventListener('click', () => emitSelectCards([]));
el.btnPickRand5.addEventListener('click', () => pickRandomCards(5));
el.btnPickRand10.addEventListener('click', () => pickRandomCards(10));
el.btnPickRand15.addEventListener('click', () => pickRandomCards(15));

// GM 中控台事件
el.btnDismissBroadcast.addEventListener('click', () => {
  if (currentState && currentState.latestBroadcast) {
    dismissedBroadcastId = currentState.latestBroadcast.id;
  }
  el.gmBroadcastBanner.classList.add('hidden');
});

el.gmBroadcastForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.inputGmBroadcast.value.trim();
  if (!text) return;
  socket.emit('gm:broadcast', { text }, (res) => {
    if (res.error) return showToast(res.error, 'error');
    el.inputGmBroadcast.value = '';
    showToast('已發送全場廣播！', 'success');
  });
});

el.inputGmFilter.addEventListener('input', () => {
  if (currentState) renderGmCards(currentState);
});

el.selectGmStatus.addEventListener('change', () => {
  if (currentState) renderGmCards(currentState);
});

el.btnGmRedistribute.addEventListener('click', () => el.btnRedistribute.click());
el.btnGmReturnLobby.addEventListener('click', () => el.btnReturnLobby.click());

socket.on('room:gmAlert', (alert) => {
  if (!alert) return;
  const msg = alert.title ? `${alert.title}：${alert.text}` : alert.text;
  showToast(msg, alert.kind === 'broadcast' ? 'info' : 'success');
});

el.btnLeaveLobby.addEventListener('click', () => {
  clearSession();
  window.location.href = IS_GM_PORTAL ? '/gm' : '/';
});

// ===== 事件綁定：遊戲互動（一頁一張手牌翻頁與觸控滑動） =====
el.inputFilterCode.addEventListener('input', () => {
  if (!currentState) return;
  const kw = el.inputFilterCode.value.trim().toUpperCase();
  if (kw && currentState.myCards) {
    const matchIdx = currentState.myCards.findIndex((c) => {
      if (c.isBadge) {
        return (
          (c.character || '').toUpperCase().includes(kw) ||
          (c.trait || '').toUpperCase().includes(kw) ||
          (c.mission && (c.mission.code.toUpperCase().includes(kw) || c.mission.puzzle.toUpperCase().includes(kw))) ||
          (c.props || []).some((pr) => pr.toUpperCase().includes(kw)) ||
          (c.notes || []).some((n) => n.toUpperCase().includes(kw))
        );
      }
      return (
        c.code.toUpperCase().includes(kw) ||
        c.title.toUpperCase().includes(kw) ||
        c.clues.some((cl) => cl.targetCode.toUpperCase().includes(kw) || cl.text.toUpperCase().includes(kw))
      );
    });
    if (matchIdx !== -1) selectedHandIndex = matchIdx;
  }
  renderMyCards(currentState);
});

el.btnPrevCard.addEventListener('click', () => {
  if (!currentState) return;
  const list = getVisibleHandCards(currentState);
  if (list.length === 0) return;
  lastCardSwipeDir = 'prev';
  selectedHandIndex = (selectedHandIndex - 1 + list.length) % list.length;
  renderMyCards(currentState);
});

el.btnNextCard.addEventListener('click', () => {
  if (!currentState) return;
  const list = getVisibleHandCards(currentState);
  if (list.length === 0) return;
  lastCardSwipeDir = 'next';
  selectedHandIndex = (selectedHandIndex + 1) % list.length;
  renderMyCards(currentState);
});

// 手機左右滑動翻牌（避開輸入框，觸發靈敏並附帶滑入動畫）
let touchStartX = 0;
let touchStartY = 0;
let touchIgnored = false;
el.myCardsContainer.addEventListener(
  'touchstart',
  (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    touchIgnored = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!touchIgnored && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }
  },
  { passive: true }
);
el.myCardsContainer.addEventListener(
  'touchend',
  (e) => {
    if (touchIgnored || !currentState || !currentState.myCards || currentState.myCards.length <= 1) return;
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) el.btnNextCard.click();
      else el.btnPrevCard.click();
    }
  },
  { passive: true }
);

function scrollActiveHandPillIntoView() {
  const activePill = el.handCardPills.querySelector('.hand-pill.active');
  if (activePill && typeof activePill.scrollIntoView === 'function') {
    activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

// ===== Debug 工具列（僅 ?debug=1 顯示） =====
if (IS_DEBUG_MODE) {
  if (el.debugHomeBox && !IS_GM_PORTAL) {
    el.debugHomeBox.classList.remove('hidden');
    const launchQuickDebug = (mode) => {
      const deckId = el.selectDeck?.value || (decksList[0] && decksList[0].deckId) || 'oz-fairytale';
      const playerName = el.inputName.value.trim() || '測試偵探';
      socket.emit('debug:quickStart', { deckId, mode, playerName }, (res) => {
        if (res && res.error) return showToast(res.error, 'error');
        saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName: res.playerName });
        victoryShownForRoom = false;
        showToast(`⚡ 已進入 Debug 快速測試局（房號 ${res.roomId}）`, 'success');
      });
    };
    el.btnDebugQuickMissions.addEventListener('click', () => launchQuickDebug('missions'));
    el.btnDebugQuickAll.addEventListener('click', () => launchQuickDebug('all'));
  }
}

if (IS_DEBUG_MODE && el.debugHandBar) {
  el.debugHandBar.classList.remove('hidden');

  el.debugOnlyMissions.addEventListener('change', () => {
    selectedHandIndex = 0;
    if (currentState) renderMyCards(currentState);
  });

  el.btnDebugPull.addEventListener('click', () => {
    const target = el.debugMissionSelect.value;
    if (!target) return;
    socket.emit('debug:pullMission', { target }, (res) => {
      if (res && res.error) return showToast(res.error, 'error');
      showToast(`🛠️ 已調取任務卡到手牌（${(res.pulled || []).length} 張）`, 'success');
      if (target !== 'ALL_MISSIONS' && currentState) {
        setTimeout(() => {
          const cards = getVisibleHandCards(currentState);
          const idx = cards.findIndex((c) => c.mission && c.mission.code === target || c.code === target);
          if (idx !== -1) {
            selectedHandIndex = idx;
            renderMyCards(currentState);
          }
        }, 120);
      }
    });
  });

  el.btnDebugAnswer.addEventListener('click', () => {
    if (!currentState) return;
    const cards = getVisibleHandCards(currentState);
    const card = cards[selectedHandIndex];
    if (!card) return;
    const code = card.isBadge ? card.mission?.code : card.code;
    if (!code) return showToast('這張卡沒有個人任務', 'info');
    socket.emit('debug:getAnswer', { cardCode: code }, (res) => {
      if (res && res.error) return showToast(res.error, 'error');
      if (res.verifyType === 'gm-approve') {
        showToast(`🔑 ${code} 為實體成品驗收題（交給 GM 按審核過關）`, 'info');
        return;
      }
      const ans = (res.answers || [])[0] || '';
      const input = document.getElementById(`inline-ans-${code}`);
      if (input && ans) {
        input.value = ans;
        input.focus();
      }
      showToast(`🔑 ${code} 答案：${(res.answers || []).join(' / ')}`, 'success');
    });
  });
}

// ===== 道具圖片檢視器 ＋ 5 色觸控畫筆 =====
const pvState = {
  items: [],
  activeIdx: 0,
  blankKey: null,
  color: '#1e1b18',
  strokes: [],
  currentStroke: null,
  drawing: false,
  inkVisible: true,
};

function getInkStorageKey() {
  if (!currentState) return null;
  if (pvState.items.length > 0) {
    const item = pvState.items[pvState.activeIdx];
    return `${INK_STROKES_PREFIX}${currentState.roomId}_prop_${item.code || pvState.activeIdx}`;
  }
  return `${INK_STROKES_PREFIX}${currentState.roomId}_blank_${pvState.blankKey || 'pad'}`;
}

function loadPvStrokes() {
  const key = getInkStorageKey();
  if (!key) {
    pvState.strokes = [];
    return;
  }
  try {
    pvState.strokes = JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    pvState.strokes = [];
  }
}

function savePvStrokes() {
  const key = getInkStorageKey();
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(pvState.strokes));
  } catch {}
}

function redrawPvCanvas() {
  const canvas = el.pvCanvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!pvState.inkVisible) return;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lineWidth = Math.max(3, Math.round(canvas.width * 0.0055));

  for (const stroke of pvState.strokes) {
    if (!stroke.pts || stroke.pts.length === 0) continue;
    ctx.strokeStyle = stroke.color || '#1e1b18';
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    const p0 = stroke.pts[0];
    ctx.moveTo(p0[0] * canvas.width, p0[1] * canvas.height);
    for (let i = 1; i < stroke.pts.length; i++) {
      ctx.lineTo(stroke.pts[i][0] * canvas.width, stroke.pts[i][1] * canvas.height);
    }
    if (stroke.pts.length === 1) {
      ctx.lineTo(p0[0] * canvas.width + 0.1, p0[1] * canvas.height + 0.1);
    }
    ctx.stroke();
  }
}

function setupPvSlide() {
  const hasImg = pvState.items.length > 0;
  pvState.inkVisible = true;
  el.btnPvToggleInk.textContent = '👁️ 隱藏';
  loadPvStrokes();

  if (hasImg) {
    const item = pvState.items[pvState.activeIdx];
    el.pvCanvasWrap.classList.remove('blank-pad');
    el.pvImg.classList.remove('hidden');
    el.pvImg.onload = () => {
      el.pvCanvas.width = el.pvImg.naturalWidth || 900;
      el.pvCanvas.height = el.pvImg.naturalHeight || 650;
      redrawPvCanvas();
    };
    el.pvImg.src = item.url;
    if (el.pvImg.complete && el.pvImg.naturalWidth) {
      el.pvCanvas.width = el.pvImg.naturalWidth;
      el.pvCanvas.height = el.pvImg.naturalHeight;
      redrawPvCanvas();
    }
  } else {
    el.pvCanvasWrap.classList.add('blank-pad');
    el.pvImg.classList.add('hidden');
    el.pvImg.removeAttribute('src');
    el.pvCanvas.width = 900;
    el.pvCanvas.height = 1100;
    redrawPvCanvas();
  }

  el.pvTabs.innerHTML = pvState.items
    .map(
      (it, idx) =>
        `<button type="button" class="pv-tab-btn ${idx === pvState.activeIdx ? 'active' : ''}" onclick="switchPvTab(${idx})">${escapeHtml(it.label || it.code || `圖 ${idx + 1}`)}</button>`
    )
    .join('');
}

function openPropViewer({ title, items = [], activeIdx = 0, blankKey = null }) {
  pvState.items = items;
  pvState.activeIdx = activeIdx;
  pvState.blankKey = blankKey;
  el.pvTitle.textContent = title || '🖼️ 道具檢視';
  el.modalPropViewer.classList.remove('hidden');
  setupPvSlide();
}

window.switchPvTab = (idx) => {
  pvState.activeIdx = idx;
  setupPvSlide();
};

function getNormalizedCanvasPoint(e) {
  const rect = el.pvCanvas.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
  return [Number(x.toFixed(4)), Number(y.toFixed(4))];
}

el.pvCanvas.addEventListener('pointerdown', (e) => {
  if (!pvState.inkVisible) {
    pvState.inkVisible = true;
    el.btnPvToggleInk.textContent = '👁️ 隱藏';
  }
  el.pvCanvas.setPointerCapture(e.pointerId);
  pvState.drawing = true;
  pvState.currentStroke = { color: pvState.color, pts: [getNormalizedCanvasPoint(e)] };
  pvState.strokes.push(pvState.currentStroke);
  redrawPvCanvas();
});

el.pvCanvas.addEventListener('pointermove', (e) => {
  if (!pvState.drawing || !pvState.currentStroke) return;
  pvState.currentStroke.pts.push(getNormalizedCanvasPoint(e));
  redrawPvCanvas();
});

function endPvStroke() {
  if (!pvState.drawing) return;
  pvState.drawing = false;
  pvState.currentStroke = null;
  savePvStrokes();
}

el.pvCanvas.addEventListener('pointerup', endPvStroke);
el.pvCanvas.addEventListener('pointercancel', endPvStroke);

document.querySelectorAll('.pv-color-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    pvState.color = btn.dataset.color;
    document.querySelectorAll('.pv-color-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

el.btnPvUndo.addEventListener('click', () => {
  if (pvState.strokes.length === 0) return;
  pvState.strokes.pop();
  savePvStrokes();
  redrawPvCanvas();
});

el.btnPvClear.addEventListener('click', () => {
  if (pvState.strokes.length === 0) return;
  pvState.strokes = [];
  savePvStrokes();
  redrawPvCanvas();
});

el.btnPvToggleInk.addEventListener('click', () => {
  pvState.inkVisible = !pvState.inkVisible;
  el.btnPvToggleInk.textContent = pvState.inkVisible ? '👁️ 隱藏' : '👁️ 顯示';
  redrawPvCanvas();
});

el.btnClosePv.addEventListener('click', () => el.modalPropViewer.classList.add('hidden'));
el.modalPropViewer.querySelector('.modal-backdrop').addEventListener('click', () => el.modalPropViewer.classList.add('hidden'));

el.answerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const cardCode = el.selectAnswerCode.value;
  const answer = el.inputAnswer.value.trim();
  if (!cardCode || !answer) return;

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      showAnswerFeedback(res.error, 'error');
      triggerAnim(el.inputAnswer, 'anim-shake');
      return;
    }
    if (res.correct) {
      showAnswerFeedback(`🎉 太棒了！${cardCode} 解題成功！`, 'success');
      triggerAnim(el.answerBox, 'anim-unlock');
      el.inputAnswer.value = '';
    } else {
      showAnswerFeedback(res.message || '答案不正確，請再試試！', 'error');
      triggerAnim(el.inputAnswer, 'anim-shake');
    }
  });
});

function showAnswerFeedback(text, type) {
  el.answerFeedback.textContent = text;
  el.answerFeedback.className = `answer-feedback ${type}`;
  el.answerFeedback.classList.remove('hidden');
}

// 右側分頁切換
function activateSideTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => activateSideTab(btn.dataset.tab));
});

// 手機直式底部導覽列切換
function setMobileTab(tab) {
  activeMobileTab = tab;
  views.game.dataset.mobileTab = tab;
  document.querySelectorAll('.mnav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mobileTab === tab);
  });

  if (tab === 'overview') {
    activateSideTab('overview');
  } else if (tab === 'interact') {
    const activeSide = document.querySelector('.tab-btn.active')?.dataset.tab;
    if (!activeSide || activeSide === 'overview') {
      activateSideTab('chat');
    }
    if (currentState) {
      lastSeenChatCount = (currentState.chat || []).length;
    }
    el.mnavDotChat.classList.add('hidden');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('.mnav-btn').forEach((btn) => {
  btn.addEventListener('click', () => setMobileTab(btn.dataset.mobileTab));
});

// 全螢幕解謎視窗事件
function closePuzzleModal() {
  activePuzzleCode = null;
  el.modalPuzzle.classList.add('hidden');
  el.pmAnswerFeedback.classList.add('hidden');
}

el.btnClosePuzzle.addEventListener('click', closePuzzleModal);
el.modalPuzzle.querySelector('.modal-backdrop').addEventListener('click', closePuzzleModal);

el.pmAnswerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!activePuzzleCode) return;
  const answer = el.pmAnswerInput.value.trim();
  if (!answer) return;

  socket.emit('game:submitAnswer', { cardCode: activePuzzleCode, answer }, (res) => {
    el.pmAnswerFeedback.classList.remove('hidden', 'success', 'error');
    if (res.error) {
      el.pmAnswerFeedback.textContent = res.error;
      el.pmAnswerFeedback.classList.add('error');
      triggerAnim(el.pmAnswerInput, 'anim-shake');
      return;
    }
    if (res.correct) {
      el.pmAnswerFeedback.textContent = `🔓 解鎖成功！${activePuzzleCode} 已破案！`;
      el.pmAnswerFeedback.classList.add('success');
      el.pmAnswerInput.value = '';
      triggerAnim(el.pmAnswerSection, 'anim-unlock');
      showToast(`🎉 ${activePuzzleCode} 解謎成功！`, 'success');
    } else {
      el.pmAnswerFeedback.textContent = res.message || '密碼不正確，請再核對線索！';
      el.pmAnswerFeedback.classList.add('error');
      triggerAnim(el.pmAnswerInput, 'anim-shake');
    }
  });
});

el.pmBtnHint.addEventListener('click', () => {
  if (!activePuzzleCode) return;
  window.revealHint(activePuzzleCode);
});

el.pmBtnShare.addEventListener('click', () => {
  if (!activePuzzleCode) return;
  window.toggleShareCard(activePuzzleCode);
});

function triggerAnim(node, className) {
  if (!node) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
}

// 聊天室送出
el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.inputChat.value.trim();
  if (!text) return;
  socket.emit('chat:send', { text });
  el.inputChat.value = '';
});

// 共享筆記同步
el.sharedNotesInput.addEventListener('focus', () => {
  isEditingNotes = true;
});
el.sharedNotesInput.addEventListener('blur', () => {
  isEditingNotes = false;
});
el.sharedNotesInput.addEventListener('input', () => {
  el.notesSyncStatus.textContent = '同步中...';
  clearTimeout(notesDebounce);
  notesDebounce = setTimeout(() => {
    socket.emit('notes:update', { content: el.sharedNotesInput.value });
    el.notesSyncStatus.textContent = '已同步';
  }, 300);
});

socket.on('notes:synced', ({ content, updatedBy }) => {
  if (!isEditingNotes) {
    el.sharedNotesInput.value = content;
  } else if (el.sharedNotesInput.value !== content) {
    el.sharedNotesInput.value = content;
  }
  el.notesSyncStatus.textContent = `由 ${updatedBy} 更新`;
});

// 玩家管理彈窗
el.btnOpenPlayers.addEventListener('click', () => el.modalPlayers.classList.remove('hidden'));
el.btnClosePlayers.addEventListener('click', () => el.modalPlayers.classList.add('hidden'));
el.modalPlayers.querySelector('.modal-backdrop').addEventListener('click', () => el.modalPlayers.classList.add('hidden'));

el.btnRedistribute.addEventListener('click', () => {
  if (!confirm('確定要將全部卡牌重新平均分配給目前所有在線玩家嗎？（已解題進度會完整保留）')) return;
  socket.emit('room:redistributeAll', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast('已完成重新發牌！', 'success');
  });
});

el.btnReturnLobby.addEventListener('click', () => {
  if (!confirm('確定要重置目前進度並回到大廳嗎？')) return;
  socket.emit('game:returnLobby', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
    else el.modalPlayers.classList.add('hidden');
  });
});

el.btnClaimHost.addEventListener('click', () => {
  socket.emit('room:claimHost', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast('你已接管成為房主！', 'success');
  });
});

// 通關彈窗按鈕
el.btnVictoryClose.addEventListener('click', () => el.modalVictory.classList.add('hidden'));
el.modalVictory.querySelector('.modal-backdrop').addEventListener('click', () => el.modalVictory.classList.add('hidden'));
el.btnVictoryLobby.addEventListener('click', () => {
  socket.emit('game:returnLobby', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
    else el.modalVictory.classList.add('hidden');
  });
});

// ===== Socket 接收最新房間狀態 =====
socket.on('room:state', (state) => {
  currentState = state;
  if (state.status === 'lobby') {
    victoryShownForRoom = false;
    el.modalVictory.classList.add('hidden');
    closePuzzleModal();
    stopTimer();
    if (!isBoardMode) switchView('lobby');
    renderLobby(state);
  } else {
    if (!isBoardMode) switchView('game');
    renderGame(state);
    if (state.status === 'playing') {
      startTimer(state.startedAt);
    } else if (state.status === 'finished') {
      stopTimer();
      el.statTimer.textContent = formatDuration(state.finishedAt - state.startedAt);
      if (!victoryShownForRoom && !isBoardMode) {
        victoryShownForRoom = true;
        renderVictoryModal(state);
        el.modalVictory.classList.remove('hidden');
      }
    }
  }
});

// 收到隊友一鍵交付的線索通知
socket.on('room:clueReceived', ({ targetCode, fromPlayerName }) => {
  showToast(`📨 ${fromPlayerName} 交給你一條 ${targetCode} 的線索，已自動抄錄到你的手牌！`, 'success');
});

// 大螢幕記分板事件
socket.on('board:state', (bState) => {
  boardState = bState;
  renderBoard(bState);
});

socket.on('board:celebrate', ({ cardCode, title, solverName, isVictory }) => {
  if (!isBoardMode) return;
  playBoardSound(isVictory ? 'victory' : 'solve');
  el.boardCelIcon.textContent = isVictory ? '🏆' : '🔓';
  el.boardCelTitle.textContent = isVictory ? '全案偵破！挑戰成功！' : `${cardCode} · ${title}`;
  el.boardCelSub.textContent = isVictory
    ? `恭喜全隊解開本局所有謎題！`
    : `由 ${solverName} 成功破解！`;
  el.boardCelebrateOverlay.classList.remove('hidden');
  clearTimeout(boardCelebrateTimer);
  boardCelebrateTimer = setTimeout(() => {
    el.boardCelebrateOverlay.classList.add('hidden');
  }, isVictory ? 6000 : 3400);
});

socket.on('board:wrong', () => {
  if (!isBoardMode) return;
  playBoardSound('wrong');
  triggerAnim(views.board, 'anim-shake');
});

function renderBoard(bState) {
  el.boardRoomId.textContent = bState.roomId;
  el.boardDeckTitle.textContent = bState.deckTitle || '偵探案件進度看板';
  el.boardProgressText.textContent = `${bState.solvedCount} / ${bState.totalCount}`;
  const pct = bState.totalCount > 0 ? Math.round((bState.solvedCount / bState.totalCount) * 100) : 0;
  el.boardProgressFill.style.width = `${pct}%`;
  el.boardWrong.textContent = bState.wrongAttempts || 0;

  if (bState.latestBroadcast) {
    el.boardBroadcastText.textContent = `${bState.latestBroadcast.text}（${bState.latestBroadcast.time}）`;
    el.boardBroadcastStrip.classList.remove('hidden');
  } else {
    el.boardBroadcastStrip.classList.add('hidden');
  }

  // 計時器
  if (boardTimerInterval) {
    clearInterval(boardTimerInterval);
    boardTimerInterval = null;
  }
  if (bState.status === 'playing' && bState.startedAt) {
    const tick = () => {
      el.boardTimer.textContent = formatDuration(Date.now() - bState.startedAt);
    };
    tick();
    boardTimerInterval = setInterval(tick, 1000);
  } else if (bState.status === 'finished' && bState.startedAt) {
    el.boardTimer.textContent = formatDuration((bState.finishedAt || Date.now()) - bState.startedAt);
  } else {
    el.boardTimer.textContent = '00:00';
  }

  const isLobby = bState.status === 'lobby';
  el.boardLobbyStage.classList.toggle('hidden', !isLobby);
  el.boardPlayingStage.classList.toggle('hidden', isLobby);

  if (isLobby) {
    el.boardLobbyCode.textContent = bState.roomId;
    if (el.boardLobbyQrImg.dataset.roomId !== bState.roomId) {
      el.boardLobbyQrImg.src = getQrImageUrl(bState.roomId);
      el.boardLobbyQrImg.dataset.roomId = bState.roomId;
    }
    el.boardLobbyCount.textContent = bState.leaderboard.length;
    el.boardLobbyPlayers.innerHTML = bState.leaderboard.length
      ? bState.leaderboard
          .map(
            (p) => `
          <span class="board-player-chip ${p.online ? '' : 'offline'}">
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            ${escapeHtml(p.name)}
          </span>`
          )
          .join('')
      : `<span class="muted-text">等待偵探們掃碼入座中...</span>`;
    return;
  }

  // 案件進度牆
  el.boardCaseGrid.innerHTML = bState.overview
    .map(
      (o) => `
      <div class="board-case-tile ${o.solved ? 'solved' : ''} ${o.isShared ? 'shared' : ''}">
        <div class="bct-top">
          <span class="bct-code">${escapeHtml(o.code)}</span>
          <span class="bct-icon">${o.solved ? '✅' : o.isShared ? '🖥️' : '🔒'}</span>
        </div>
        <div class="bct-title">${escapeHtml(o.title)}</div>
        <div class="bct-owner">${o.solved ? `破案：${escapeHtml(o.solvedBy || '')}` : `持牌：${escapeHtml(o.ownerName)}`}</div>
      </div>`
    )
    .join('');

  // MVP 排行榜
  el.boardLeaderboard.innerHTML = bState.leaderboard.length
    ? bState.leaderboard
        .map(
          (p, idx) => `
        <div class="board-rank-row ${idx === 0 && p.solvedCount > 0 ? 'mvp' : ''}">
          <div class="board-rank-left">
            <span class="board-rank-num">${idx === 0 && p.solvedCount > 0 ? '👑' : `#${idx + 1}`}</span>
            <strong>${escapeHtml(p.name)}</strong>
          </div>
          <span class="board-rank-score">${p.solvedCount} 題</span>
        </div>`
        )
        .join('')
    : `<div class="muted-text">尚無玩家資料</div>`;

  // 即時戰報
  el.boardFeed.innerHTML = (bState.recentEvents || [])
    .map(
      (ev) => `
      <div class="board-feed-item ${ev.type === 'gm' ? 'gm' : ''}">
        <span class="board-feed-time">${escapeHtml(ev.time)}</span>
        <span>${escapeHtml(ev.text)}</span>
      </div>`
    )
    .join('');
}

// Socket 斷線後自動嘗試重連
socket.on('connect', () => {
  const session = loadSession();
  if (currentState && session && session.roomId && session.playerToken) {
    socket.emit('room:join', {
      roomId: session.roomId,
      playerName: session.playerName,
      playerToken: session.playerToken,
    });
  }
});

// ===== 畫面渲染 =====
function renderLobby(state) {
  el.lobbyRoomId.textContent = state.roomId;
  el.lobbyDeckTitle.textContent = state.deckTitle;
  el.lobbyDeckDesc.textContent = state.deckDescription;

  const normalPlayersCount = state.players.filter((p) => !p.isGM).length;
  el.lobbyPlayerCount.textContent = state.gmMode
    ? `${normalPlayersCount} 位玩家 + 主持人`
    : `${state.players.length}`;

  el.lobbyPlayerList.innerHTML = state.players
    .map(
      (p) => `
      <li class="player-item ${p.online ? '' : 'offline'}">
        <div class="player-meta">
          <span class="dot ${p.online ? '' : 'offline'}"></span>
          <strong>${escapeHtml(p.name)}</strong>
          ${p.isGM ? '<span class="tag tag-gm">🎙️ 主持人</span>' : p.isHost ? '<span class="tag tag-host">房主</span>' : ''}
          ${state.me && p.id === state.me.id ? '<span class="tag tag-me">我</span>' : ''}
        </div>
        <span class="muted-text small">${p.online ? '在線' : '離線中'}</span>
      </li>`
    )
    .join('');

  el.lobbySelectedSummary.textContent = `本局挑選：${state.selectedCardCount} / ${state.deckTotalCards} 張`;

  const isHost = state.me && state.me.isHost;
  const isGM = state.me && state.me.isGM;
  el.hostDeckSwitcher.classList.toggle('hidden', !isHost);
  el.lobbyCardPicker.classList.toggle('hidden', !isHost);
  el.btnStartGame.classList.toggle('hidden', !isHost);
  el.waitingHostMsg.classList.toggle('hidden', isHost);

  // 全員在大廳皆可秀 QR Code 邀人入房
  const qrSrc = getQrImageUrl(state.roomId);
  if (el.lobbyQrImg.dataset.roomId !== state.roomId) {
    el.lobbyQrImg.src = qrSrc;
    el.lobbyQrImg.dataset.roomId = state.roomId;
  }

  // GM 專屬同步碼與一鍵切換大螢幕記分板
  el.lobbyGmToolsBar.classList.toggle('hidden', !isGM);
  if (isGM && state.gmPin) {
    el.lobbyGmPinPill.textContent = `🔑 GM 同步碼：${state.gmPin}`;
  }

  if (isHost) {
    el.lobbySelectDeck.value = state.deckId;
    const modeLabel = state.dealMode === 'manual' ? '依指定發牌' : '隨機平均發牌';
    const readyCount = state.players.filter((p) => !p.isGM && p.online).length;
    el.btnStartGame.textContent =
      readyCount === 0
        ? `⏳ 等待玩家掃碼進房後即可發牌（已選 ${state.selectedCardCount} 張）`
        : `🚀 發牌開始遊戲（${readyCount} 位玩家 · ${state.selectedCardCount} 張 · ${modeLabel}）`;
    renderLobbyCardPicker(state);
    renderDealConfig(state);
  }
}

function renderDealConfig(state) {
  const dealMode = state.dealMode || 'random';
  document.querySelectorAll('input[name="deal-mode"]').forEach((radio) => {
    radio.checked = radio.value === dealMode;
  });

  const isManual = dealMode === 'manual';
  el.manualAssignPanel.classList.toggle('hidden', !isManual);
  if (!isManual) return;

  const normalPlayers = state.players.filter((p) => !p.isGM && p.online);
  const selectedCards = (state.deckCards || []).filter((c) => c.selected);
  const assignments = state.manualAssignments || {};

  if (normalPlayers.length === 0) {
    el.manualAssignStats.innerHTML = `<span class="muted-text small">⏳ 等待玩家掃描 QR Code 或輸入房號進房中…玩家進房後即可在此直接指定牌卡！</span>`;
    el.manualAssignList.innerHTML = '';
    return;
  }

  // 統計每位玩家已指定的張數
  const counts = new Map(normalPlayers.map((p) => [p.id, 0]));
  let unassignedCount = 0;
  for (const c of selectedCards) {
    const pid = assignments[c.code];
    if (pid && counts.has(pid)) counts.set(pid, counts.get(pid) + 1);
    else unassignedCount += 1;
  }

  const statBadges = normalPlayers
    .map((p) => `<span class="badge">${escapeHtml(p.name)}：${counts.get(p.id)} 張</span>`)
    .join('');
  el.manualAssignStats.innerHTML =
    statBadges +
    `<span class="badge badge-muted">未指定（隨機補發）：${unassignedCount} 張</span>`;

  if (selectedCards.length === 0) {
    el.manualAssignList.innerHTML = `<div class="empty-slot">請先在上方勾選至少 1 張牌卡</div>`;
    return;
  }

  el.manualAssignList.innerHTML = selectedCards
    .map((c) => {
      const currentPid = assignments[c.code] || '';
      const optionsHtml =
        `<option value="">🎲 隨機補發</option>` +
        normalPlayers
          .map(
            (p) =>
              `<option value="${escapeHtml(p.id)}" ${currentPid === p.id ? 'selected' : ''}>🎯 ${escapeHtml(p.name)}</option>`
          )
          .join('');
      return `
        <div class="manual-assign-row">
          <div class="manual-assign-card">
            <span class="picker-code">${escapeHtml(c.code)}</span>
            <span class="picker-title">${escapeHtml(c.title)}</span>
          </div>
          <select class="manual-assign-select" onchange="onManualAssignChange('${escapeHtml(c.code)}', this.value)">
            ${optionsHtml}
          </select>
        </div>`;
    })
    .join('');
}

function renderLobbyCardPicker(state) {
  const cards = state.deckCards || [];
  el.lobbyCardGrid.innerHTML = cards
    .map(
      (c) => `
      <button type="button" class="picker-chip ${c.selected ? 'selected' : ''}" onclick="toggleLobbyCard('${escapeHtml(c.code)}')" title="${escapeHtml(c.puzzle || c.title)}">
        <span class="picker-check">${c.selected ? '☑' : '☐'}</span>
        <span class="picker-code">${escapeHtml(c.code)}</span>
        <span class="picker-title">${escapeHtml(c.title)}</span>
      </button>`
    )
    .join('');
}

function renderGame(state) {
  const isGM = !!(state.me && state.me.isGM);

  el.gameRoomId.textContent = state.roomId;
  el.gmModeBadge.classList.toggle('hidden', !isGM);
  if (isGM && state.gmPin) {
    el.gmConsolePinPill.textContent = `🔑 雙機同步碼：${state.gmPin}`;
  }
  el.gameDeckTitle.textContent = state.deckTitle;
  el.progressLabel.textContent = `${state.solvedCount} / ${state.totalCount}`;
  const pct = state.totalCount > 0 ? Math.round((state.solvedCount / state.totalCount) * 100) : 0;
  el.progressFill.style.width = `${pct}%`;

  el.statWrong.textContent = state.wrongAttempts;
  el.statHints.textContent = state.hintsUsed;
  el.gamePlayerCount.textContent = state.players.filter((p) => p.online && !p.isGM).length;

  // 主持人廣播橫幅
  if (state.latestBroadcast && state.latestBroadcast.id !== dismissedBroadcastId) {
    el.gmBroadcastText.textContent = state.latestBroadcast.text;
    el.gmBroadcastTime.textContent = `(${state.latestBroadcast.time})`;
    el.gmBroadcastBanner.classList.remove('hidden');
  } else {
    el.gmBroadcastBanner.classList.add('hidden');
  }

  // GM vs 一般玩家畫面切換
  el.gmConsoleSection.classList.toggle('hidden', !isGM);
  el.handSection.classList.toggle('hidden', isGM);
  el.answerBox.classList.toggle('hidden', isGM);

  renderSharedCards(state);
  if (isGM) {
    renderGmPlayersHands(state);
    renderGmCards(state);
  } else {
    renderMyCards(state);
    renderAnswerSelector(state);
  }
  renderOverview(state);
  renderChat(state);
  renderPlayersModal(state);
  updateMobileNavBadges(state);

  if (activePuzzleCode) {
    renderPuzzleModal(state);
  }

  if (!isEditingNotes && el.sharedNotesInput.value !== state.sharedNotes) {
    el.sharedNotesInput.value = state.sharedNotes || '';
  }
}

function updateMobileNavBadges(state) {
  const isGM = !!(state.me && state.me.isGM);
  el.mnavHandIcon.textContent = isGM ? '🎙️' : '🃏';
  el.mnavHandLabel.textContent = isGM ? '控場' : '手牌';

  const unsolvedHand = isGM
    ? state.totalCount - state.solvedCount
    : (state.myCards || []).filter((c) => !c.solved).length;
  el.mnavBadgeHand.textContent = String(unsolvedHand);
  el.mnavBadgeHand.classList.toggle('hidden', unsolvedHand <= 0);

  const sharedLen = (state.sharedCards || []).length;
  el.mnavBadgeTable.textContent = String(sharedLen);
  el.mnavBadgeTable.classList.toggle('hidden', sharedLen <= 0);

  el.mnavBadgeOverview.textContent = `${state.solvedCount}/${state.totalCount}`;

  const chatLen = (state.chat || []).length;
  if (activeMobileTab === 'interact') {
    lastSeenChatCount = chatLen;
    el.mnavDotChat.classList.add('hidden');
  } else if (chatLen > lastSeenChatCount) {
    el.mnavDotChat.classList.remove('hidden');
  }
}

function renderPuzzleModal(state) {
  if (!activePuzzleCode) return;
  const isGM = !!(state.me && state.me.isGM);
  const myCard = (state.myCards || []).find((c) => c.code === activePuzzleCode);
  const sharedCard = (state.sharedCards || []).find((c) => c.code === activePuzzleCode);
  const ovCard = (state.overview || []).find((o) => o.code === activePuzzleCode);
  const card = myCard || sharedCard;

  if (!card && !ovCard) {
    closePuzzleModal();
    return;
  }

  const solved = card ? card.solved : ovCard.solved;
  const solvedBy = card ? card.solvedBy : ovCard.solvedBy;
  const title = card ? card.title : ovCard.title;
  const ownerName = myCard ? '我的手牌' : sharedCard ? `持牌：${sharedCard.ownerName}（桌面共享）` : `持牌：${ovCard.ownerName}`;

  el.pmCode.textContent = activePuzzleCode;
  el.pmTitle.textContent = title;
  el.pmMeta.textContent = solved ? `✅ 已由 ${solvedBy || '隊友'} 解開` : ownerName;
  el.pmStatusBadge.textContent = solved ? '✅ 已破案' : '🔒 未解開';
  el.pmStatusBadge.className = `card-status-badge ${solved ? 'status-solved' : 'status-open'}`;

  if (card) {
    el.pmPuzzleText.textContent = card.puzzle;
  } else {
    el.pmPuzzleText.textContent = `此牌目前在「${ovCard.ownerName}」手上，尚未放到桌面共享。若已透過口頭討論得知答案，仍可直接於下方輸入解鎖！`;
  }

  const hintRevealed = card ? card.hintRevealed : ovCard.hintRevealed;
  const hintText = card ? card.hint : ovCard.hint;
  if (hintRevealed && hintText) {
    el.pmHintBox.textContent = `💡 提示：${hintText}`;
    el.pmHintBox.classList.remove('hidden');
  } else {
    el.pmHintBox.classList.add('hidden');
  }

  // 階段 3 小遊戲插槽（目前文字題先隱藏）
  el.puzzleMinigameSlot.classList.add('hidden');
  el.puzzleMinigameSlot.innerHTML = '';

  // 顯示本卡附帶的線索（僅持有該牌或桌面共享時顯示）
  if (card && card.clues && card.clues.length > 0) {
    const usedClues = getUsedClues(state.roomId);
    el.pmCluesSection.classList.remove('hidden');
    el.pmCluesWrap.innerHTML = card.clues
      .map((cl, idx) => {
        const clueKey = `${card.code}_${idx}`;
        const isUsed = myCard && usedClues.has(clueKey);
        return `
          <div class="clue-item ${isUsed ? 'used' : ''}">
            <div class="clue-header">
              <span class="clue-target">🔑 給 ${escapeHtml(cl.targetCode)} 的線索</span>
              ${
                myCard
                  ? `<label class="clue-used-toggle">
                      <input type="checkbox" ${isUsed ? 'checked' : ''} onchange="onToggleClueUsed('${escapeHtml(clueKey)}')" />
                      已用畢
                    </label>`
                  : ''
              }
            </div>
            <div>${escapeHtml(cl.text)}</div>
          </div>`;
      })
      .join('');
  } else {
    el.pmCluesSection.classList.add('hidden');
  }

  // 作答鎖頭區（僅持牌人本人且未解開時顯示）
  el.pmAnswerSection.classList.toggle('hidden', isGM || solved || !myCard);

  // 底部動作鈕（已取消玩家開提示功能）
  el.pmBtnHint.classList.add('hidden');
  const canShareToggle = !!myCard || (!!sharedCard && (isGM || (state.me && state.me.isHost)));
  el.pmBtnShare.classList.toggle('hidden', !canShareToggle);
  if (canShareToggle) {
    const isCurrentlyShared = myCard ? myCard.isShared : true;
    el.pmBtnShare.textContent = isCurrentlyShared ? '📥 從桌面收回' : '📤 放到桌面共享';
  }
}

function renderGmPlayersHands(state) {
  const normalPlayers = state.players.filter((p) => !p.isGM);
  if (normalPlayers.length === 0) {
    el.gmPlayersHands.innerHTML = `<div class="empty-slot">目前沒有一般玩家</div>`;
    return;
  }

  const solvedSet = new Set((state.overview || []).filter((o) => o.solved).map((o) => o.code));
  const playersHtml = normalPlayers
    .map((p) => {
      const codes = p.handCodes || [];
      const chips = codes.length
        ? codes
            .map(
              (code) =>
                `<span class="gm-hand-chip ${solvedSet.has(code) ? 'solved' : ''}">${escapeHtml(code)}</span>`
            )
            .join('')
        : `<span class="muted-text small">（無手牌）</span>`;

      return `
        <div class="gm-player-row ${p.online ? '' : 'offline'}">
          <div class="gm-player-head">
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            <span class="muted-text small">持牌 ${p.cardCount} · 破案 ${p.solvedCount}</span>
            ${
              !p.online
                ? `<button class="btn btn-danger btn-xs" onclick="reclaimOffline('${escapeHtml(p.id)}', '${escapeHtml(p.name)}')">收回重發</button>`
                : ''
            }
          </div>
          <div class="gm-hand-chips">${chips}</div>
        </div>`;
    })
    .join('');

  // 若為識別證劇本，附上「📦 開場實體道具發放清單」供 GM 快速發放道具袋
  let propsHtml = '';
  if (state.gmPropChecklist && state.gmPropChecklist.length > 0) {
    propsHtml = `
      <div class="gm-prop-checklist">
        <h4>📦 開場實體道具發放清單（✪）</h4>
        <div class="gm-prop-list">
          ${state.gmPropChecklist
            .map(
              (item) => `
              <div class="gm-prop-row">
                <strong>${escapeHtml(item.ownerName)}</strong>
                <span class="gm-prop-char">（${escapeHtml(item.character)}）</span>
                <span>：${item.props.map((pr) => `✪ ${escapeHtml(pr)}`).join('、')}</span>
              </div>`
            )
            .join('')}
        </div>
      </div>`;
  }

  el.gmPlayersHands.innerHTML = playersHtml + propsHtml;
}

function renderGmCards(state) {
  const cards = state.gmCards || [];
  el.gmCardsCount.textContent = `${cards.length} 題`;

  const keyword = el.inputGmFilter.value.trim().toUpperCase();
  const statusFilter = el.selectGmStatus.value;

  const filtered = cards.filter((c) => {
    if (statusFilter === 'unsolved' && c.solved) return false;
    if (statusFilter === 'solved' && !c.solved) return false;
    if (!keyword) return true;
    const ansStr = (c.answers || []).join(' ').toUpperCase();
    return (
      c.code.toUpperCase().includes(keyword) ||
      c.title.toUpperCase().includes(keyword) ||
      (c.ownerName || '').toUpperCase().includes(keyword) ||
      ansStr.includes(keyword)
    );
  });

  if (filtered.length === 0) {
    el.gmCardsContainer.innerHTML = `<div class="empty-slot">沒有符合篩選條件的題目</div>`;
    return;
  }

  el.gmCardsContainer.innerHTML = filtered
    .map((c) => {
      const clueLocHtml =
        c.requiredClueLocations && c.requiredClueLocations.length
          ? c.requiredClueLocations
              .map(
                (loc) =>
                  `<div class="gm-clue-loc">🔑 所需線索在 <strong>${escapeHtml(loc.carrierCode)}</strong>（持牌：${escapeHtml(loc.carrierOwnerName)}）：${escapeHtml(loc.text)}</div>`
              )
              .join('')
          : `<div class="muted-text small">（此題無外部線索）</div>`;

      return `
        <article class="gm-card-item ${c.solved ? 'solved' : ''}">
          <div class="gm-card-top">
            <div class="card-code-wrap">
              <span class="card-code">${escapeHtml(c.code)}</span>
              <span class="card-title">${escapeHtml(c.title)}</span>
              <span class="gm-owner-tag ${c.ownerOnline ? '' : 'offline'}">持牌：${escapeHtml(c.ownerName)}</span>
            </div>
            <span class="card-status-badge ${c.solved ? 'status-solved' : 'status-open'}">
              ${c.solved ? `✅ ${escapeHtml(c.solvedBy || '已解開')}` : '未解開'}
            </span>
          </div>

          <div class="gm-card-body">
            <div class="gm-answer-line">
              <span class="gm-answer-label">${c.verifyType === 'gm-approve' ? '驗收方式' : '正確答案'}</span>
              <code class="gm-answer-code">${c.verifyType === 'gm-approve' ? '📦 實體成品交給主持人審核' : escapeHtml((c.answers || []).join(' / '))}</code>
            </div>
            <div class="gm-puzzle-text">${escapeHtml(c.puzzle)}</div>
            ${c.props && c.props.length ? `<div class="gm-prop-inline">📦 實體道具：${c.props.map((pr) => `✪ ${escapeHtml(pr)}`).join('、')}</div>` : ''}
            ${c.onSolveNotice ? `<div class="gm-hint-preview revealed">🔔 過關連動：${escapeHtml(c.onSolveNotice)}</div>` : ''}
            ${c.requiredClueLocations && c.requiredClueLocations.length ? `<div class="gm-clues-box">${clueLocHtml}</div>` : ''}
            ${
              c.hint || c.customHint
                ? `<div class="gm-hint-preview ${c.hintRevealed ? 'revealed' : ''}">
                    💡 ${c.hintRevealed ? '已公開提示' : '預設提示（未公開）'}：${escapeHtml(c.customHint || c.hint)}
                  </div>`
                : ''
            }
          </div>

          <div class="gm-card-actions">
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${
                !c.solved
                  ? `<button class="btn btn-secondary btn-xs" onclick="gmPushHint('${escapeHtml(c.code)}')">💡 推提示</button>
                     <button class="btn btn-ghost btn-xs" onclick="gmPushCustomHint('${escapeHtml(c.code)}')">✏️ 自訂</button>
                     <button class="btn ${c.verifyType === 'gm-approve' ? 'btn-primary' : 'btn-danger'} btn-xs" onclick="gmForceSolve('${escapeHtml(c.code)}')">${c.verifyType === 'gm-approve' ? '✅ 審核過關' : '⚡ 強制過關'}</button>`
                  : ''
              }
            </div>
            <button class="btn ${c.isShared ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleShareCard('${escapeHtml(c.cardCode || c.code)}')">
              ${c.isShared ? '📥 收回桌面' : '📤 放桌面'}
            </button>
          </div>
        </article>`;
    })
    .join('');
}

function renderSharedCards(state) {
  el.sharedCountBadge.textContent = `${state.sharedCards.length} / ${state.maxSharedSlots}`;
  if (state.sharedCards.length === 0) {
    el.sharedCardsContainer.innerHTML = `<div class="empty-slot">目前桌面上沒有共享的卡牌（可從自己手牌點「📤 放到桌面」讓大家一起看）</div>`;
    return;
  }

  const isHost = state.me && state.me.isHost;
  const isGM = state.me && state.me.isGM;
  el.sharedCardsContainer.innerHTML = state.sharedCards
    .map((card) => {
      const canPullBack = (state.me && card.ownerId === state.me.id) || isHost || isGM;
      if (card.isBadge) {
        const m = card.mission;
        return `
          <article class="puzzle-card ${card.solved ? 'solved' : ''}">
            <div class="card-top">
              <div class="card-code-wrap">
                <span class="card-code">${escapeHtml(card.character)}</span>
                ${card.trait ? `<span class="badge-trait-pill">${escapeHtml(card.trait)}</span>` : ''}
              </div>
              <span class="card-status-badge ${card.solved ? 'status-solved' : 'status-open'}">
                持牌：${escapeHtml(card.ownerName)}
              </span>
            </div>
            ${
              card.props && card.props.length
                ? `<div class="badge-props-box">
                    ${card.props.map((pr) => `<div class="badge-prop-item">📦 ${escapeHtml(pr)}</div>`).join('')}
                    ${card.propImages && card.propImages.length ? `<button type="button" class="btn btn-primary btn-xs" style="align-self:flex-start;margin-top:4px;" onclick="openCardPropImages('${escapeHtml(card.code)}')">🖼️ 看圖 (${card.propImages.length})</button>` : ''}
                  </div>`
                : ''
            }
            ${
              card.notes && card.notes.length
                ? `<div class="clues-wrap">${card.notes.map((n) => `<div class="clue-item"><div class="clue-body-text">☢ ${formatRichText(n)}</div></div>`).join('')}</div>`
                : ''
            }
            ${
              m
                ? `<div class="puzzle-body">
                    <div class="puzzle-body-label">🎯 任務 ${escapeHtml(m.code)}</div>
                    <div>${escapeHtml(m.puzzle)}</div>
                    ${m.hintRevealed ? `<div class="hint-box">💡 ${escapeHtml(m.hint)}</div>` : ''}
                  </div>`
                : ''
            }
            <div class="card-actions">
              <span></span>
              ${
                canPullBack
                  ? `<button class="btn btn-ghost btn-xs" onclick="toggleShareCard('${escapeHtml(card.code)}')">📥 收回桌面</button>`
                  : ''
              }
            </div>
          </article>`;
      }

      return `
        <article class="puzzle-card ${card.solved ? 'solved' : ''}">
          <div class="card-top">
            <div class="card-code-wrap">
              <span class="card-code">${escapeHtml(card.code)}</span>
              <span class="card-title">${escapeHtml(card.title)}</span>
            </div>
            <span class="card-status-badge ${card.solved ? 'status-solved' : 'status-open'}">
              ${card.solved ? `✅ ${escapeHtml(card.solvedBy || '')} 已解` : `持牌：${escapeHtml(card.ownerName)}`}
            </span>
          </div>
          <div class="puzzle-body">
            <div class="puzzle-body-label">📌 謎題內容</div>
            <div>${escapeHtml(card.puzzle)}</div>
            ${card.hintRevealed ? `<div class="hint-box">💡 提示：${escapeHtml(card.hint)}</div>` : ''}
          </div>
          <div class="clues-wrap">
            ${card.clues
              .map(
                (cl) => `
              <div class="clue-item">
                <div class="clue-header">
                  <span class="clue-target">🔑 給 ${escapeHtml(cl.targetCode)} 的線索</span>
                </div>
                <div>${escapeHtml(cl.text)}</div>
              </div>`
              )
              .join('')}
          </div>
          <div class="card-actions">
            ${
              !card.solved && !isGM
                ? `<button class="btn btn-primary btn-xs" onclick="openPuzzleModal('${escapeHtml(card.code)}')">🔍 展開解謎</button>`
                : `<button class="btn btn-ghost btn-xs" onclick="openPuzzleModal('${escapeHtml(card.code)}')">📜 檢視詳情</button>`
            }
            ${
              canPullBack
                ? `<button class="btn btn-ghost btn-xs" onclick="toggleShareCard('${escapeHtml(card.code)}')">📥 從桌面收回</button>`
                : ''
            }
          </div>
        </article>`;
    })
    .join('');
}

function getVisibleHandCards(state) {
  const all = (state && state.myCards) || [];
  if (IS_DEBUG_MODE && el.debugOnlyMissions && el.debugOnlyMissions.checked) {
    return all.filter((c) => (c.isBadge ? !!c.mission : true));
  }
  return all;
}

function renderMyCards(state) {
  const totalMy = (state.myCards || []).length;
  const cards = getVisibleHandCards(state);
  el.myCardsCount.textContent = `${cards.length}${cards.length !== totalMy ? `/${totalMy}` : ''}`;

  if (IS_DEBUG_MODE && el.debugMissionSelect) {
    const prevVal = el.debugMissionSelect.value;
    const opts =
      `<option value="ALL_MISSIONS">⚡ 全部任務卡（${state.overview.length}張）</option>` +
      (state.overview || [])
        .map((o) => `<option value="${escapeHtml(o.code)}">${escapeHtml(o.code)} · ${escapeHtml(o.title)}</option>`)
        .join('');
    el.debugMissionSelect.innerHTML = opts;
    if (prevVal && [...el.debugMissionSelect.options].some((op) => op.value === prevVal)) {
      el.debugMissionSelect.value = prevVal;
    }
  }

  if (cards.length === 0) {
    el.handCardPills.innerHTML = '';
    el.handPageIndicator.textContent = '0/0';
    el.btnPrevCard.disabled = true;
    el.btnNextCard.disabled = true;
    el.myCardsContainer.innerHTML = `<div class="empty-slot">${totalMy > 0 ? '目前手牌中沒有帶任務的角色（可取消「只看任務卡」或用上方 Debug 調取）' : '目前無手牌'}</div>`;
    return;
  }

  if (selectedHandIndex < 0 || selectedHandIndex >= cards.length) {
    selectedHandIndex = 0;
  }

  const keyword = el.inputFilterCode.value.trim().toUpperCase();
  const usedClues = getUsedClues(state.roomId);

  // 水平手牌膠囊切換列
  el.handCardPills.innerHTML = cards
    .map((c, idx) => {
      const hasMatch =
        keyword &&
        (c.isBadge
          ? (c.character || '').toUpperCase().includes(keyword) ||
            (c.mission && c.mission.code.toUpperCase().includes(keyword)) ||
            (c.notes || []).some((n) => n.toUpperCase().includes(keyword))
          : c.code.toUpperCase().includes(keyword) ||
            c.title.toUpperCase().includes(keyword) ||
            c.clues.some((cl) => cl.targetCode.toUpperCase().includes(keyword) || cl.text.toUpperCase().includes(keyword)));
      const label = c.isBadge
        ? `${c.solved ? '✅' : c.mission ? '🎯' : ''}${escapeHtml(c.character)}`
        : `${c.solved ? '✅' : ''}${escapeHtml(c.code)}`;
      return `
        <button type="button" class="hand-pill ${idx === selectedHandIndex ? 'active' : ''} ${c.solved ? 'solved' : ''} ${hasMatch ? 'matched' : ''}" onclick="selectHandCard(${idx})">
          ${label}
        </button>`;
    })
    .join('');

  el.handPageIndicator.textContent = `${selectedHandIndex + 1}/${cards.length}`;
  el.btnPrevCard.disabled = cards.length <= 1;
  el.btnNextCard.disabled = cards.length <= 1;

  const card = cards[selectedHandIndex];
  const swipeAnimClass =
    lastCardSwipeDir === 'next' ? 'anim-swipe-next' : lastCardSwipeDir === 'prev' ? 'anim-swipe-prev' : '';
  lastCardSwipeDir = null;

  // ===== 識別證模式（去膠囊化＋內部 4 區固定高度＋小熊柔光背景）=====
  if (card.isBadge) {
    const personalNote = getCardNote(state.roomId, card.code);
    const noteOpen = openNoteCards.has(card.code);
    const m = card.mission;

    const propsImagesBtn =
      card.propImages && card.propImages.length > 0
        ? `<button type="button" class="btn btn-primary btn-xs fc-prop-img-btn" onclick="openCardPropImages('${escapeHtml(card.code)}')">🖼️ 看圖 (${card.propImages.length})</button>`
        : '';

    const propsLinesHtml =
      (card.props && card.props.length > 0) || propsImagesBtn
        ? `<div class="fc-props-group">
            <div class="fc-props-lines">
              ${(card.props || []).map((pr) => `<div class="fc-prop-line">📦 ${escapeHtml(pr)}</div>`).join('')}
            </div>
            ${propsImagesBtn}
          </div>`
        : '';

    const notesLinesHtml =
      card.notes && card.notes.length > 0
        ? card.notes
            .map((note, idx) => {
              const clueKey = `${card.code}_${idx}`;
              const isUsed = usedClues.has(clueKey);
              const hit = keyword && note.toUpperCase().includes(keyword);
              return `
                <div class="fc-clue-row ${isUsed ? 'used' : ''} ${hit ? 'hit' : ''}">
                  <div class="fc-clue-text"><span class="fc-bullet">✦</span> ${formatRichText(note)}</div>
                  <label class="fc-used-check" title="標記已用畢">
                    <input type="checkbox" ${isUsed ? 'checked' : ''} onchange="onToggleClueUsed('${escapeHtml(clueKey)}')" />
                  </label>
                </div>`;
            })
            .join('')
        : `<div class="fc-empty-note">（此角色無文字線索）</div>`;

    let missionZoneHtml = `
      <div class="fc-mission-empty">
        <span>✦ 純線索／道具角色 ✦</span>
      </div>`;
    let actionZoneHtml = `<div class="fc-ornament-bar">── ✦ 協助隊友解開謎題 ✦ ──</div>`;

    if (m) {
      missionZoneHtml = `
        <div class="fc-mission-head">
          <span class="fc-mission-title">🎯 任務 ${escapeHtml(m.code)}</span>
          <span class="fc-mission-state ${m.solved ? 'done' : ''}">${m.solved ? '✨ 已達成' : '🔒 進行中'}</span>
        </div>
        <div class="fc-mission-desc">${escapeHtml(m.puzzle)}</div>
        ${m.hintRevealed ? `<div class="fc-gm-hint">💡 ${escapeHtml(m.hint)}</div>` : ''}`;

      if (m.solved) {
        actionZoneHtml = `<div class="fc-solved-line">✨ 任務 ${escapeHtml(m.code)} 已達成！</div>`;
      } else if (m.verifyType === 'gm-approve') {
        actionZoneHtml = `<div class="fc-approve-line">📦 實體成品完成後交給主持人審核過關</div>`;
      } else {
        actionZoneHtml = `
          <form class="dc-inline-answer" onsubmit="submitInlineAnswer(event, '${escapeHtml(m.code)}')">
            <input id="inline-ans-${escapeHtml(m.code)}" type="text" placeholder="輸入任務 ${escapeHtml(m.code)} 答案..." autocomplete="off" required />
            <button type="submit" class="btn btn-primary btn-sm">🔓 解鎖</button>
          </form>
          <div id="inline-fb-${escapeHtml(m.code)}" class="answer-feedback hidden"></div>`;
      }
    }

    el.myCardsContainer.innerHTML = `
      <article class="detective-card fairytale-card fc-flat ${card.solved ? 'solved' : ''} ${swipeAnimClass}">
        <div class="dc-corner dc-tl"></div>
        <div class="dc-corner dc-tr"></div>
        <div class="dc-corner dc-bl"></div>
        <div class="dc-corner dc-br"></div>

        <!-- 區 1：頂部識別區（固定高度） -->
        <div class="fc-zone-head">
          <div class="dc-head-top">
            <div class="dc-seal-wrap">
              <span class="dc-wax-seal">${escapeHtml(m ? m.code : '✦')}</span>
              <div class="fc-id-text">
                <h3 class="dc-title">${escapeHtml(card.character)}</h3>
                ${card.trait ? `<div class="fc-trait-sub">特色：${escapeHtml(card.trait)}</div>` : ''}
              </div>
            </div>
            <div class="dc-mini-tools">
              <button type="button" class="btn btn-ghost btn-xs" onclick="openCardScratchpad('${escapeHtml(card.code)}')" title="5色塗鴉草稿紙">🎨</button>
              <button type="button" class="btn ${noteOpen ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleCardNote('${escapeHtml(card.code)}')" title="文字筆記">
                ✏️${personalNote.trim() ? '●' : ''}
              </button>
              <button type="button" class="btn ${card.isShared ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleShareCard('${escapeHtml(card.code)}')" title="${card.isShared ? '收回桌面' : '放到桌面'}">
                ${card.isShared ? '📥' : '📤'}
              </button>
            </div>
          </div>
          <div class="dc-note-drawer ${noteOpen ? '' : 'hidden'}">
            <textarea
              id="dc-note-${escapeHtml(card.code)}"
              class="dc-note-input"
              rows="2"
              placeholder="隨手筆記..."
              oninput="onCardNoteInput('${escapeHtml(card.code)}', this.value)"
            >${escapeHtml(personalNote)}</textarea>
          </div>
        </div>

        <!-- 區 2：實體道具與隨身線索（固定起始位置，可內部微捲動） -->
        <div class="fc-zone-clues">
          ${propsLinesHtml}
          <div class="fc-clues-list">${notesLinesHtml}</div>
        </div>

        <!-- 區 3：專屬任務區（固定高度與座標） -->
        <div class="fc-zone-mission">${missionZoneHtml}</div>

        <!-- 區 4：作答區（固定貼底高度） -->
        <div class="fc-zone-action">${actionZoneHtml}</div>
      </article>`;
    scrollActiveHandPillIntoView();
    return;
  }

  const reqCount = card.requiredClueCount || 0;
  const personalNote = getCardNote(state.roomId, card.code);
  const noteOpen = openNoteCards.has(card.code);
  const foundDots = getClueDots(state.roomId, card.code);

  const dotsHtml =
    reqCount > 0
      ? `<span class="clue-dots-wrap">${Array.from({ length: reqCount })
          .map(
            (_, i) =>
              `<button type="button" class="clue-dot ${foundDots.has(i) ? 'found' : ''}" onclick="onToggleClueDot('${escapeHtml(card.code)}', ${i})" title="標記已找到第 ${i + 1} 條提示">${foundDots.has(i) ? '●' : '○'}</button>`
          )
          .join('')}</span>`
      : '';

  const clueSummaryText =
    reqCount === 0
      ? `<span class="dc-clue-count self">✨ 外部提示：0 條</span>`
      : `<span class="dc-clue-count">🔎 外部提示：共 ${reqCount} 條</span>${dotsHtml}`;

  let answerAreaHtml = `<div class="badge-solved-bar">✨ 此謎題已破解！</div>`;
  if (!card.solved) {
    if (card.type && card.type !== 'text') {
      answerAreaHtml = `
        <button type="button" class="btn btn-primary btn-full" onclick="openPuzzleModal('${escapeHtml(card.code)}')">
          🎮 開啟互動機關解謎
        </button>`;
    } else {
      answerAreaHtml = `
        <form class="dc-inline-answer" onsubmit="submitInlineAnswer(event, '${escapeHtml(card.code)}')">
          <input id="inline-ans-${escapeHtml(card.code)}" type="text" placeholder="輸入答案..." autocomplete="off" required />
          <button type="submit" class="btn btn-primary btn-sm">🔓 解鎖</button>
        </form>
        <div id="inline-fb-${escapeHtml(card.code)}" class="answer-feedback hidden"></div>`;
    }
  }

  const othersCluesHtml =
    card.clues && card.clues.length > 0
      ? card.clues
          .map((cl, idx) => {
            const clueKey = `${card.code}_${idx}`;
            const isUsed = usedClues.has(clueKey);
            const matchTarget = keyword && cl.targetCode.toUpperCase().includes(keyword);
            return `
              <div class="clue-item ${isUsed ? 'used' : ''} ${matchTarget ? 'clue-hit' : ''}">
                <div class="clue-header">
                  <span class="clue-target">🔑 給 ${escapeHtml(cl.targetCode)}</span>
                  <label class="clue-used-toggle">
                    <input type="checkbox" ${isUsed ? 'checked' : ''} onchange="onToggleClueUsed('${escapeHtml(clueKey)}')" />
                    已用畢
                  </label>
                </div>
                <div class="clue-body-text">${escapeHtml(cl.text)}</div>
              </div>`;
          })
          .join('')
      : `<div class="muted-text small">（無給他人的提示）</div>`;

  el.myCardsContainer.innerHTML = `
    <article class="detective-card fairytale-card ${card.solved ? 'solved' : ''} ${swipeAnimClass}">
      <div class="dc-corner dc-tl"></div>
      <div class="dc-corner dc-tr"></div>
      <div class="dc-corner dc-bl"></div>
      <div class="dc-corner dc-br"></div>

      <div class="dc-fixed-top">
        <div class="dc-head-top">
          <div class="dc-seal-wrap">
            <span class="dc-wax-seal">${escapeHtml(card.code)}</span>
            <h3 class="dc-title">${escapeHtml(card.title)}</h3>
          </div>
          <div class="dc-mini-tools">
            <button type="button" class="btn btn-ghost btn-xs" onclick="openCardScratchpad('${escapeHtml(card.code)}')" title="5色塗鴉草稿紙">🎨</button>
            <button type="button" class="btn ${noteOpen ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleCardNote('${escapeHtml(card.code)}')" title="文字筆記">
              ✏️${personalNote.trim() ? '●' : ''}
            </button>
            <button type="button" class="btn ${card.isShared ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleShareCard('${escapeHtml(card.code)}')" title="${card.isShared ? '收回桌面' : '放到桌面'}">
              ${card.isShared ? '📥' : '📤'}
            </button>
          </div>
        </div>
        <div class="dc-note-drawer ${noteOpen ? '' : 'hidden'}">
          <textarea
            id="dc-note-${escapeHtml(card.code)}"
            class="dc-note-input"
            rows="2"
            placeholder="隨手抄寫線索或算式..."
            oninput="onCardNoteInput('${escapeHtml(card.code)}', this.value)"
          >${escapeHtml(personalNote)}</textarea>
        </div>
      </div>

      <div class="dc-scroll-body">
        <div class="dc-puzzle-parchment">
          <div class="dc-puzzle-text">${escapeHtml(card.puzzle)}</div>
          ${card.hintRevealed ? `<div class="hint-box">💡 主持人提示：${escapeHtml(card.hint)}</div>` : ''}
        </div>

        <div class="dc-clue-bar">
          <div class="dc-clue-bar-left">${clueSummaryText}</div>
        </div>

        <div class="dc-section dc-others-clues-section">
          <div class="dc-section-head">
            <h4>🗝️ 給他人的提示</h4>
          </div>
          <div class="clues-wrap">${othersCluesHtml}</div>
        </div>
      </div>

      <div class="dc-fixed-bottom">${answerAreaHtml}</div>
    </article>`;
  scrollActiveHandPillIntoView();
}

function renderAnswerSelector(state) {
  const prev = el.selectAnswerCode.value;
  const myId = state.me ? state.me.id : null;
  const myUnsolved = state.overview.filter((o) => !o.solved && o.ownerId === myId && o.verifyType !== 'gm-approve');
  if (myUnsolved.length === 0) {
    el.selectAnswerCode.innerHTML = `<option value="">目前無可作答的自有任務</option>`;
    return;
  }

  el.selectAnswerCode.innerHTML = myUnsolved
    .map((o) => `<option value="${escapeHtml(o.code)}">${escapeHtml(o.code)} · ${escapeHtml(o.title)}</option>`)
    .join('');

  if (myUnsolved.some((o) => o.code === prev)) {
    el.selectAnswerCode.value = prev;
  }
}

function renderOverview(state) {
  el.overviewGrid.innerHTML = state.overview
    .map(
      (o) => `
      <div class="ov-cell ${o.solved ? 'solved' : ''} ${o.isShared ? 'shared' : ''}" onclick="selectOverviewCard('${escapeHtml(o.code)}')">
        <span class="ov-code">${escapeHtml(o.code)}</span>
        <span class="ov-owner">${o.solved ? '✅ 已解' : escapeHtml(o.ownerName)}</span>
      </div>`
    )
    .join('');
}

function renderChat(state) {
  const shouldScroll =
    el.chatMessages.scrollTop + el.chatMessages.clientHeight >= el.chatMessages.scrollHeight - 40;

  el.chatMessages.innerHTML = state.chat
    .map((m) => {
      if (m.type === 'system') {
        return `<div class="chat-msg system">${escapeHtml(m.text)} <span class="time">${escapeHtml(m.time)}</span></div>`;
      }
      if (m.type === 'gm') {
        return `
          <div class="chat-msg gm-broadcast">
            <span class="sender">${escapeHtml(m.sender)}</span>
            <span>${escapeHtml(m.text)}</span>
            <span class="time">${escapeHtml(m.time)}</span>
          </div>`;
      }
      return `
        <div class="chat-msg ${m.type === 'gm-chat' ? 'gm-chat' : ''}">
          <span class="sender">${escapeHtml(m.sender)}</span>
          <span>${escapeHtml(m.text)}</span>
          <span class="time">${escapeHtml(m.time)}</span>
        </div>`;
    })
    .join('');

  if (shouldScroll) {
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  }
}

function renderPlayersModal(state) {
  const isHost = state.me && state.me.isHost;
  const hostObj = state.players.find((p) => p.isHost);
  const hostOffline = hostObj && !hostObj.online;

  el.hostTools.classList.toggle('hidden', !isHost);
  el.claimHostWrap.classList.toggle('hidden', state.gmMode || isHost || !hostOffline);

  el.gamePlayerList.innerHTML = state.players
    .map((p) => {
      const canReclaim = isHost && !p.online && !p.isGM;
      return `
        <li class="player-item ${p.online ? '' : 'offline'}">
          <div class="player-meta">
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            ${p.isGM ? '<span class="tag tag-gm">🎙️ 主持人</span>' : p.isHost ? '<span class="tag tag-host">房主</span>' : ''}
            ${state.me && p.id === state.me.id ? '<span class="tag tag-me">我</span>' : ''}
            <span class="muted-text small">${p.isGM ? '控場中（不拿手牌）' : `手牌 ${p.cardCount} 張 · 解題 ${p.solvedCount}`}</span>
          </div>
          <div>
            ${
              canReclaim
                ? `<button class="btn btn-danger btn-xs" onclick="reclaimOffline('${escapeHtml(p.id)}', '${escapeHtml(p.name)}')">收回重發手牌</button>`
                : `<span class="muted-text small">${p.online ? '在線' : '離線中'}</span>`
            }
          </div>
        </li>`;
    })
    .join('');
}

function renderVictoryModal(state) {
  el.victorySubtitle.textContent = `你們成功解開了《${state.deckTitle}》本局全部 ${state.totalCount} 道謎題！`;
  el.vTime.textContent = formatDuration((state.finishedAt || Date.now()) - state.startedAt);
  el.vWrong.textContent = state.wrongAttempts;
  el.vHints.textContent = state.hintsUsed;

  const sorted = [...state.players].filter((p) => !p.isGM).sort((a, b) => b.solvedCount - a.solvedCount);
  el.vPlayerRanking.innerHTML = sorted
    .map(
      (p, idx) => `
      <li class="player-item">
        <div class="player-meta">
          <strong>#${idx + 1} ${escapeHtml(p.name)}</strong>
        </div>
        <span class="tag tag-me">解開 ${p.solvedCount} 題</span>
      </li>`
    )
    .join('');

  const isHost = state.me && state.me.isHost;
  el.btnVictoryLobby.classList.toggle('hidden', !isHost);
}

// ===== 計時器 =====
function startTimer(startedAt) {
  stopTimer();
  if (!startedAt) return;
  const update = () => {
    el.statTimer.textContent = formatDuration(Date.now() - startedAt);
  };
  update();
  timerInterval = setInterval(update, 1000);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

// ===== 掛載給 HTML onclick 呼叫的動作 =====
window.quickFillAnswer = (code) => {
  if ([...el.selectAnswerCode.options].some((opt) => opt.value === code)) {
    el.selectAnswerCode.value = code;
    el.inputAnswer.focus();
    el.inputAnswer.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
};

window.toggleShareCard = (cardCode) => {
  socket.emit('game:toggleShare', { cardCode }, (res) => {
    if (res.error) showToast(res.error, 'error');
  });
};

window.revealHint = (cardCode) => {
  if (!confirm(`確定要為全隊開啟 ${cardCode} 的提示嗎？`)) return;
  socket.emit('game:revealHint', { cardCode }, (res) => {
    if (res.error) showToast(res.error, 'error');
  });
};

window.openPuzzleModal = (code) => {
  if (!currentState) return;
  activePuzzleCode = code;
  el.pmAnswerInput.value = '';
  el.pmAnswerFeedback.classList.add('hidden');
  renderPuzzleModal(currentState);
  el.modalPuzzle.classList.remove('hidden');
  if (!el.pmAnswerSection.classList.contains('hidden')) {
    setTimeout(() => el.pmAnswerInput.focus(), 120);
  }
};

window.selectHandCard = (idx) => {
  selectedHandIndex = idx;
  if (currentState) renderMyCards(currentState);
};

window.deliverClue = (fromCardCode, clueId) => {
  socket.emit('game:deliverClue', { fromCardCode, clueId }, (res) => {
    if (res && res.error) return showToast(res.error, 'error');
    showToast('📨 已將這條線索抄錄交付給對應持牌人！', 'success');
  });
};

window.openCardPropImages = (cardCode) => {
  if (!currentState) return;
  const card =
    (currentState.myCards || []).find((c) => c.code === cardCode) ||
    (currentState.sharedCards || []).find((c) => c.code === cardCode);
  if (!card || !card.propImages || card.propImages.length === 0) return;
  const label = card.character || card.title || card.code;
  openPropViewer({
    title: `🖼️ ${label}｜道具圖（可手繪劃記）`,
    items: card.propImages,
    activeIdx: 0,
  });
};

window.openCardScratchpad = (cardCode) => {
  if (!currentState) return;
  const card = (currentState.myCards || []).find((c) => c.code === cardCode);
  const label = card ? card.character || card.title || card.code : cardCode;
  openPropViewer({
    title: `🎨 ${label}｜5 色塗鴉草稿紙`,
    items: [],
    blankKey: cardCode,
  });
};

window.onCardNoteInput = (cardCode, val) => {
  if (!currentState) return;
  saveCardNote(currentState.roomId, cardCode, val);
};

window.toggleCardNote = (cardCode) => {
  if (openNoteCards.has(cardCode)) openNoteCards.delete(cardCode);
  else openNoteCards.add(cardCode);
  if (currentState) renderMyCards(currentState);
  if (openNoteCards.has(cardCode)) {
    setTimeout(() => document.getElementById(`dc-note-${cardCode}`)?.focus(), 40);
  }
};

window.onToggleClueDot = (cardCode, dotIdx) => {
  if (!currentState) return;
  toggleClueDot(currentState.roomId, cardCode, dotIdx);
  renderMyCards(currentState);
};

window.submitInlineAnswer = (e, cardCode) => {
  e.preventDefault();
  const input = document.getElementById(`inline-ans-${cardCode}`);
  const fb = document.getElementById(`inline-fb-${cardCode}`);
  if (!input) return;
  const answer = input.value.trim();
  if (!answer) return;

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      if (fb) {
        fb.textContent = res.error;
        fb.className = 'answer-feedback error';
      }
      triggerAnim(input, 'anim-shake');
      return;
    }
    if (res.correct) {
      showToast(`🎉 ${cardCode} 解鎖成功！`, 'success');
      input.value = '';
    } else {
      if (fb) {
        fb.textContent = res.message || '答案不正確，請再試試！';
        fb.className = 'answer-feedback error';
      }
      triggerAnim(input, 'anim-shake');
    }
  });
};

window.onToggleClueUsed = (clueKey) => {
  if (!currentState) return;
  toggleUsedClue(currentState.roomId, clueKey);
  renderMyCards(currentState);
  if (activePuzzleCode) renderPuzzleModal(currentState);
};

window.selectOverviewCard = (code) => {
  if (!currentState) return;
  const item = currentState.overview.find((o) => o.code === code);
  if (!item) return;

  const isGM = !!(currentState.me && currentState.me.isGM);
  const isOwner = !!(currentState.me && item.ownerId === currentState.me.id);
  if (!item.solved && isOwner) {
    window.quickFillAnswer(code);
  }

  el.overviewDetail.classList.remove('hidden');
  el.overviewDetail.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <strong>${escapeHtml(item.code)} · ${escapeHtml(item.title)}</strong>
      <span class="muted-text small">${item.solved ? `✅ 由 ${escapeHtml(item.solvedBy || '')} 解開` : `持牌人：${escapeHtml(item.ownerName)}`}</span>
    </div>
    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
      ${
        isGM && !item.hintRevealed && !item.solved
          ? `<button class="btn btn-secondary btn-xs" onclick="gmPushHint('${escapeHtml(item.code)}')">💡 推送此題提示</button>`
          : ''
      }
    </div>
    ${item.hintRevealed ? `<div class="hint-box" style="margin-top:8px;">💡 主持人提示：${escapeHtml(item.hint)}</div>` : ''}
  `;
};

window.reclaimOffline = (targetPlayerId, name) => {
  if (!confirm(`確定要移出離線玩家「${name}」，並把他的手牌平均分配給目前在線隊友嗎？`)) return;
  socket.emit('room:reclaimOfflineCards', { targetPlayerId }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已收回並重新分配 ${name} 的手牌！`, 'success');
  });
};

window.toggleLobbyCard = (code) => {
  if (!currentState || !currentState.deckCards) return;
  const selected = currentState.deckCards.filter((c) => c.selected).map((c) => c.code);
  const next = selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code];
  emitSelectCards(next);
};

window.onManualAssignChange = (cardCode, playerId) => {
  if (!currentState) return;
  const next = { ...(currentState.manualAssignments || {}) };
  if (playerId) next[cardCode] = playerId;
  else delete next[cardCode];
  socket.emit('room:setDealConfig', { manualAssignments: next }, (res) => {
    if (res && res.error) showToast(res.error, 'error');
  });
};

window.gmPushHint = (cardCode) => {
  if (!confirm(`確定要向全場推送 ${cardCode} 的預設提示嗎？`)) return;
  socket.emit('gm:pushHint', { cardCode }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已向全場推送 ${cardCode} 的提示！`, 'success');
  });
};

window.gmPushCustomHint = (cardCode) => {
  const customHint = prompt(`請輸入要推送給全場關於 ${cardCode} 的自訂提示內容：`);
  if (!customHint || !customHint.trim()) return;
  socket.emit('gm:pushHint', { cardCode, customHint: customHint.trim() }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已推送 ${cardCode} 的自訂提示！`, 'success');
  });
};

window.gmForceSolve = (cardCode) => {
  if (!confirm(`確定要將 ${cardCode} 設為「強制過關」嗎？此操作無法復原。`)) return;
  socket.emit('gm:forceSolve', { cardCode }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已將 ${cardCode} 強制過關！`, 'success');
  });
};

init();
