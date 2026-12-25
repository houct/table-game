const IS_STUDIO = location.pathname === '/sim/play' && parent !== window && !!parent.TeacherStudio;
const studioTrial = IS_STUDIO && parent.StudioTrials?.context(window);
if(IS_STUDIO) {
  const tools=parent.document.getElementById('trial-tools');
  document.getElementById('trial-tools-slot').replaceWith(document.importNode(tools.content,true));
}
const IS_GM_PORTAL = IS_STUDIO || window.location.pathname.startsWith('/gm');
// Keep local preview requests independent of the long-polling connection during startup.
const localGm = IS_GM_PORTAL && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const hostPortal = IS_GM_PORTAL && !IS_STUDIO && !new URLSearchParams(location.search).has('board');
const socket = io({
  autoConnect: !studioTrial?.side,
  ...(localGm ? { transports: ['websocket', 'polling'], tryAllTransports: true } : {}),
  auth: { syncVersion: RoomSync.version, syncAck: true, hostPortal, boardPortal: IS_GM_PORTAL && !IS_STUDIO },
});
let boundMissions = false;
async function prepareMission(type) {
  await MissionAssets.prepare(type);
  if (!boundMissions && !studioTrial?.side) {
    window.MinigameUI.bindShadowPings(socket);
    boundMissions = true;
  }
}
const IS_LINE_BROWSER = /\bLine\//i.test(navigator.userAgent || '');

// 同步實際可視高度給 CSS (--app-vh)，修正 LINE 內建瀏覽器對 100dvh 的高度誤判
(function initMobileViewportFix() {
  if (IS_LINE_BROWSER) {
    document.body.classList.add('is-line-browser');
  }
  const syncAppVh = () => {
    const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    if (h && h > 100) {
      document.documentElement.style.setProperty('--app-vh', `${Math.round(h)}px`);
    }
  };
  syncAppVh();
  window.addEventListener('resize', syncAppVh, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(syncAppVh, 120), { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncAppVh, { passive: true });
  }
})();
const STORAGE_KEY = studioTrial?.host ? 'studio-rehearsal' : IS_STUDIO ? 'studio-room' : IS_GM_PORTAL ? 'coop_puzzle_gm_session_v2' : 'coop_puzzle_player_session_v2';
const USED_CLUES_PREFIX = 'coop_used_clues_';
const CARD_NOTE_PREFIX = 'coop_card_note_';
const CLUE_DOTS_PREFIX = 'coop_clue_dots_';
const INK_STROKES_PREFIX = 'coop_ink_strokes_';

let currentState = null;
let boardState = null;
let isBoardMode = false;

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
const HAND_BOOKMARK = STORAGE_KEY + '_hand';
let lastHand = GameHealth.storage.read(HAND_BOOKMARK);
let restoreHand = true;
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
  lobbyQrWrap: document.getElementById('lobby-qr-wrap'),
  lobbyQrImg: document.getElementById('lobby-qr-img'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  lobbyPlayerList: document.getElementById('lobby-player-list'),
  hostDeckSwitcher: document.getElementById('host-deck-switcher'),
  lobbySelectDeck: document.getElementById('lobby-select-deck'),
  lobbySelectedSummary: document.getElementById('lobby-selected-summary'),
  lobbyCardPicker: document.getElementById('lobby-card-picker'),
  lobbyCardGrid: document.getElementById('lobby-card-grid'),
  btnPickByPlayers: document.getElementById('btn-pick-by-players'),
  btnPickAll: document.getElementById('btn-pick-all'),
  btnPickNone: document.getElementById('btn-pick-none'),
  clueOnlyBar: document.getElementById('clue-only-control-bar'),
  btnClueDec: document.getElementById('btn-clue-dec'),
  btnClueInc: document.getElementById('btn-clue-inc'),
  btnClueFillPlayers: document.getElementById('btn-clue-fill-players'),
  clueOnlyCountVal: document.getElementById('clue-only-count-val'),
  clueOnlyMaxVal: document.getElementById('clue-only-max-val'),
  lobbyPickHealth: document.getElementById('lobby-pick-health'),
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
  boardMiniQrBtn: document.getElementById('board-mini-qr-btn'),
  boardCelebrateOverlay: document.getElementById('board-celebrate-overlay'),
  boardCelIcon: document.getElementById('board-cel-icon'),
  boardCelTitle: document.getElementById('board-cel-title'),
  boardCelSub: document.getElementById('board-cel-sub'),

  // Board Debriefing & GM Phone Presentation Remote
  btnGmFinishDebrief: document.getElementById('btn-gm-finish-debrief'),
  gmDebriefRemote: document.getElementById('gm-debrief-remote'),
  gmRemoteStatus: document.getElementById('gm-remote-status'),
  btnRemoteToggleMode: document.getElementById('btn-remote-toggle-mode'),
  gmRemoteControls: document.getElementById('gm-remote-controls'),
  gmRemoteSlideTitle: document.getElementById('gm-remote-slide-title'),
  gmRemoteSelect: document.getElementById('gm-remote-select'),
  btnRemotePrev: document.getElementById('btn-remote-prev'),
  btnRemoteNext: document.getElementById('btn-remote-next'),
  btnRemoteAnswer: document.getElementById('btn-remote-answer'),
  btnRemoteInk: document.getElementById('btn-remote-ink'),
  gmRemoteProps: document.getElementById('gm-remote-props'),
  btnBoardDebriefToggle: document.getElementById('btn-board-debrief-toggle'),
  boardDebriefStage: document.getElementById('board-debrief-stage'),
  boardDebriefPills: document.getElementById('board-debrief-pills'),
  btnBdPrev: document.getElementById('btn-bd-prev'),
  btnBdNext: document.getElementById('btn-bd-next'),
  bdCode: document.getElementById('bd-code'),
  bdStatus: document.getElementById('bd-status'),
  bdOwner: document.getElementById('bd-owner'),
  bdTitle: document.getElementById('bd-title'),
  bdPuzzle: document.getElementById('bd-puzzle'),
  bdRelatedWrap: document.getElementById('bd-related-wrap'),
  bdRelatedList: document.getElementById('bd-related-list'),
  btnBdToggleAnswer: document.getElementById('btn-bd-toggle-answer'),
  bdAnswerBox: document.getElementById('bd-answer-box'),
  bdAnswerText: document.getElementById('bd-answer-text'),
  bdHintText: document.getElementById('bd-hint-text'),
  bdPropTabs: document.getElementById('bd-prop-tabs'),
  btnBdToggleInk: document.getElementById('btn-bd-toggle-ink'),
  bdInkMeta: document.getElementById('bd-ink-meta'),
  bdStage: document.getElementById('bd-stage'),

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
function showToast(msg, type = 'info', durationMs = 3200) {
  const div = document.createElement('div');
  div.className = `toast ${type}`;
  div.textContent = msg;
  div.addEventListener('click', () => div.remove());
  el.toastContainer.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    setTimeout(() => div.remove(), 220);
  }, durationMs);
}

function switchView(name) {
  if (name !== 'game') ClueExchange.close();
  document.body.classList.toggle('board-mode', name === 'board');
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
  GameHealth.storage.write(STORAGE_KEY, data);
}

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function clearSession() {
  GameHealth.storage.write(STORAGE_KEY, null);
  GameHealth.storage.write(HAND_BOOKMARK, null);
  lastHand = null;
}

function getUsedClues(roomId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(USED_CLUES_PREFIX + roomId) || '[]'));
  } catch {
    return new Set();
  }
}

function clueMarkKey(state, card, idx) {
  const key = `${card.code}_${idx}`;
  if (!isPokemonDeck(state)) return key;
  if (state.isPreview) return key + '_preview_' + (card.previewVariantIndex || 0);
  const clue = card.clues[idx];
  const deal = state.dealRevision ? '_' + state.dealRevision : '';
  return `${key}_${state.startedAt}${deal}_${clue.id}_${clue.revision || 0}`;
}

function toggleUsedClue(roomId, clueKey) {
  const set = getUsedClues(roomId);
  if (set.has(clueKey)) set.delete(clueKey);
  else set.add(clueKey);
  try { localStorage.setItem(USED_CLUES_PREFIX + roomId, JSON.stringify([...set])); } catch { showToast('無法儲存線索標記，請檢查瀏覽器儲存空間。', 'error'); }
  return set.has(clueKey);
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
  try { localStorage.setItem(`${CLUE_DOTS_PREFIX}${roomId}_${cardCode}`, JSON.stringify([...set])); } catch { showToast('無法儲存線索標記，請檢查瀏覽器儲存空間。', 'error'); }
}

// ===== 免音檔 Web Audio 合成音效 ＋ 彩帶粒子 ＋ 閃爍暈光 ＋ 震動回饋 =====
function playFxSound(type) {
  if (!SoundDesk.allow(type,type==='pop'?130:42)) return;
  if (type==='broadcast') SoundDesk.duck();
  const ctx = SoundDesk.context();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const tone = (freq, start, dur, wave = 'triangle', gainVal = 0.16, freqEnd = null) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + start);
      if (freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, now + start + dur);
      }
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.linearRampToValueAtTime(gainVal, now + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(SoundDesk.effects);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    if (type === 'stele-tide') {
      tone(146.83, 0, 1.42, 'sine', .105, 220);
      [440, 659.25, 880, 1174.66].forEach((hz, i) => {
        tone(hz, .08 + i * .18, 1.05, 'sine', .10);
        tone(hz * 2.01, .1 + i * .18, .55, 'sine', .032);
      });
    } else if (type === 'stele-turn') {
      tone(235, 0, .095, 'triangle', .06, 165);
      tone(710, .07, .24, 'sine', .055, 570);
    } else if (/^chime-[0-4]-[1-3]$/.test(type)) {
      const [,pitch,beats]=type.split('-');
      const hz=[523.25,587.33,659.25,783.99,880][pitch];
      tone(hz,0,.30*beats,'sine',.22);
      tone(hz*2,0,.14,'triangle',.05);
    } else if (type === 'solve' || type === 'correct') {
      // 清脆上升和弦琶音＋高頻閃亮尾音
      tone(523.25, 0, 0.16, 'triangle', 0.16);
      tone(659.25, 0.09, 0.18, 'triangle', 0.16);
      tone(783.99, 0.18, 0.22, 'triangle', 0.17);
      tone(1046.5, 0.27, 0.42, 'sine', 0.18);
      tone(1318.5, 0.32, 0.38, 'sine', 0.09);
    } else if (type === 'victory') {
      // 大調凱旋號角和弦序列
      tone(523.25, 0, 0.14, 'triangle', 0.18);
      tone(659.25, 0.11, 0.14, 'triangle', 0.18);
      tone(783.99, 0.22, 0.14, 'triangle', 0.18);
      tone(1046.5, 0.34, 0.24, 'triangle', 0.2);
      tone(783.99, 0.56, 0.14, 'triangle', 0.16);
      tone(1046.5, 0.68, 0.72, 'triangle', 0.22);
      tone(1318.5, 0.68, 0.72, 'sine', 0.12);
      tone(1567.98, 0.72, 0.68, 'sine', 0.1);
    } else if (type === 'wrong') {
      // 兩段式低沉降調警示蜂鳴
      tone(220, 0, 0.14, 'sawtooth', 0.09, 175);
      tone(165, 0.16, 0.24, 'sawtooth', 0.1, 125);
    } else if (type === 'broadcast') {
      // 密室／車站感「叮－咚－噹」三音提示鐘
      tone(659.25, 0, 0.22, 'sine', 0.15);
      tone(880.0, 0.16, 0.24, 'sine', 0.15);
      tone(1046.5, 0.32, 0.48, 'sine', 0.14);
    } else if (type === 'pour') {
      // 魔藥倒入冒泡聲
      tone(320, 0, 0.08, 'sine', 0.11, 480);
      tone(460, 0.07, 0.09, 'sine', 0.09, 680);
    } else if (type === 'coin') {
      // 金幣輕脆叮噹聲
      tone(1318.5, 0, 0.07, 'sine', 0.1, 1568);
      tone(1760, 0.05, 0.12, 'triangle', 0.08);
    } else if (type === 'weigh') {
      // 天平黃銅擺動聲
      tone(392, 0, 0.12, 'triangle', 0.12, 330);
      tone(523.25, 0.1, 0.18, 'sine', 0.09);
    } else if (type === 'maze-curse') {
      tone(310, 0, .48, 'triangle', .12, 62);
      tone(195, .08, .5, 'sine', .1, 48);
    } else if (type === 'maze-spike') {
      tone(1850, 0, .12, 'triangle', .08, 490);
      tone(148, .06, .19, 'triangle', .15, 60);
    } else if (type === 'maze-door') {
      tone(112, 0, .55, 'triangle', .12, 50);
      tone(880, .29, .36, 'sine', .07);
    } else if (type === 'circus-start') {
      for (let i=0;i<6;i++) tone(175+i*12,i*.085,.1,'triangle',.08,72);
      tone(659,.54,.25,'sine',.07);
    } else if (type === 'circus-beat') {
      tone(784,0,.15,'triangle',.07);
      tone(1175,.04,.20,'sine',.05);
    } else if (type === 'circus-bravo') {
      [523,659,784,1047].forEach((hz,i)=>tone(hz,i*.13,.34,'triangle',.075));
      tone(1568,.48,.45,'sine',.04);
    } else if (type === 'scale-lift') {
      tone(665, 0, .07, 'triangle', .08, 520);
      tone(934, .045, .12, 'sine', .057);
    } else if (type === 'scale-swing') {
      tone(710, 0, .10, 'triangle', .055, 610);
      tone(615, .14, .09, 'sine', .033);
      tone(540, .29, .08, 'sine', .018);
    } else if (type === 'scale-settle') {
      tone(526, 0, .16, 'sine', .066);
    } else if (type === 'map-fold' || type === 'map-unfold') {
      const duration = .36;
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate*duration), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i=0;i<samples.length;i++) {
        const t=i/samples.length;
        samples[i]=(Math.random()*2-1)*Math.sin(Math.PI*t)*(.7+.3*Math.cos(t*32));
      }
      const paper=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), vol=ctx.createGain();
      paper.buffer=buffer;
      filter.type='bandpass';
      filter.frequency.setValueAtTime(type==='map-fold'?4600:900,now);
      filter.frequency.exponentialRampToValueAtTime(type==='map-fold'?900:4600,now+duration);
      vol.gain.value=.085;
      paper.connect(filter); filter.connect(vol); vol.connect(SoundDesk.effects);
      paper.start(now);
      tone(225,.31,.09,'triangle',.06,115);
    } else if (type === 'map-route') {
      [392,494,587,784].forEach((hz,i)=>tone(hz,i*.16,.32,'sine',.075));
    } else if (type === 'tc-rewind') {
      tone(1120,0,.3,'sine',.07,240);
      tone(330,.22,.28,'triangle',.05,660);
    } else if (type === 'tc-tick' || type === 'tc-tock') {
      tone(type === 'tc-tick' ? 780 : 525,0,.05,'triangle',.07,180);
    } else if (type === 'echo-bridge') {
      tone(330, 0, .18, 'triangle', .065, 494);
      tone(660, .09, .32, 'sine', .065);
      tone(988, .17, .34, 'sine', .034);
    } else if (type === 'echo-call') {
      tone(784, 0, .16, 'sine', .065);
      tone(587, .14, .24, 'sine', .06);
    } else if (type === 'step') {
      // 石板輕腳步聲
      tone(190, 0, 0.06, 'triangle', 0.1, 120);
    } else if (type === 'hanoi-wood') {
      tone(248, 0, 0.075, 'triangle', 0.11, 160);
      tone(415, 0.014, 0.055, 'sine', 0.065, 290);
    } else if (type === 'lock-tick') {
      tone(580, 0, 0.038, 'triangle', 0.079, 430);
    } else if (type === 'curtain-shutter') {
      tone(730, 0, 0.036, 'triangle', 0.09, 440);
      tone(390, 0.045, 0.057, 'triangle', 0.085, 275);
    } else if (type === 'curtain-reel') {
      for (let i=0; i<4; i++) tone(560+i*60, i*.035, .033, 'triangle', .045, 190);
      tone(270, .15, .06, 'triangle', .08, 95);
    } else if (type === 'curtain-applause') {
      // Short, staggered noise bursts from different parts of the audience.
      const bank = ctx.createBuffer(2, Math.ceil(ctx.sampleRate*1.3), ctx.sampleRate);
      for (let c=0; c<2; c++) {
        const data = bank.getChannelData(c);
        for (let i=0; i<58; i++) {
          const t = Math.random();
          const start = Math.floor(t*1.18*ctx.sampleRate);
          const amplitude = .11*Math.sin(Math.PI*Math.sqrt(t));
          for (let j=0; j<ctx.sampleRate*.095; j++) {
            data[start+j] += amplitude*(Math.random()*2-1)*Math.exp(-j/(ctx.sampleRate*.018));
          }
        }
      }
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      source.buffer = bank;
      filter.type = 'bandpass';
      filter.frequency.value = 1450;
      source.connect(filter).connect(SoundDesk.effects);
      source.start(now);
    } else if (type === 'key') {
      // 拾取鑰匙閃亮提示音
      tone(880, 0, 0.1, 'sine', 0.13);
      tone(1174.66, 0.08, 0.12, 'sine', 0.14);
      tone(1567.98, 0.16, 0.26, 'triangle', 0.14);
    } else if (type === 'ding') {
      // 餐廳點餐出餐鈴
      tone(1046.5, 0, 0.16, 'sine', 0.13);
      tone(2093, 0.02, 0.22, 'sine', 0.06);
    } else if (type === 'chem-pour') {
      // 實驗室倒液清脆「咕嚕—啵！」雙連音
      tone(340, 0, 0.07, 'sine', 0.12, 540);
      tone(510, 0.07, 0.08, 'sine', 0.11, 760);
    } else if (type === 'chem-empty') {
      // 傾倒潤洗「嘩啦～唰」下行水流聲＋柔和白噪音
      tone(520, 0, 0.16, 'sine', 0.09, 170);
      const bufSize = Math.floor(ctx.sampleRate * 0.2);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(450, now + 0.2);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(SoundDesk.effects);
      noise.start(now);
    } else if (type === 'chem-boom') {
      // 實驗違規「嘶——砰！」強酸沸騰接低頻悶爆
      const bufSize = Math.floor(ctx.sampleRate * 0.28);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - (i / bufSize) * 0.5);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1800, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.11, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(SoundDesk.effects);
      noise.start(now);
      tone(160, 0.1, 0.28, 'sawtooth', 0.16, 48);
      tone(110, 0.12, 0.26, 'triangle', 0.14, 38);
    } else if (type === 'rc-sail') {
      // 渡輪划水波浪聲＋柔和木笛音
      tone(293.66, 0, 0.14, 'sine', 0.1, 392);
      tone(392, 0.1, 0.18, 'sine', 0.11, 523.25);
      const bufSize = Math.floor(ctx.sampleRate * 0.28);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufSize) * Math.PI);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(600, now);
      filter.frequency.exponentialRampToValueAtTime(950, now + 0.28);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.06, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(SoundDesk.effects);
      noise.start(now);
    } else if (type === 'cb-flip') {
      tone(280,0,.11,'triangle',.09,780);
      tone(820,.09,.12,'sine',.08,510);
    } else if (type === 'cb-lock') {
      tone(156,.15,.08,'triangle',.14,70);
      tone(748,.21,.15,'sine',.07,736);
      tone(1104,.25,.23,'sine',.04);
    } else if (type === 'duck-whistle') {
      tone(980,0,.15,'sine',.052,1460);
      tone(1350,.12,.1,'sine',.042,1180);
    } else if (type === 'duck-bark') {
      tone(310,0,.13,'triangle',.13,98);
      tone(370,.14,.14,'triangle',.11,120);
    } else if (type === 'cb-stop') {
      tone(144,0,.18,'triangle',.13,64);
      tone(104,.10,.19,'sine',.10,60);
    } else if (type === 'cb-sonar') {
      tone(1030,0,.48,'sine',.08,980);
      tone(980,.24,.45,'sine',.035,970);
    } else if (type === 'cb-dive') {
      tone(125,0,.54,'sine',.12,60);
      [270,420,369].forEach((hz,i)=>tone(hz,.11*i,.14,'sine',.06,hz*1.5));
    } else if (type === 'cb-send' || type === 'cb-receive') {
      const arrive=type==='cb-receive';
      tone(arrive?140:650,arrive ? .18:0,.35,'sine',.11,arrive?860:155);
      tone(arrive?1050:430,arrive ? .42:.11,.3,'triangle',.05,arrive?1260:90);
    } else if (type === 'mag-pull') {
      // 異極相吸：由低到高平滑電磁咻聲
      tone(220, 0, 0.18, 'sine', 0.14, 780);
      tone(440, 0.06, 0.16, 'triangle', 0.08, 1040);
    } else if (type === 'mag-push') {
      // 同極相斥：清脆磁力彈射脈衝
      tone(680, 0, 0.14, 'sawtooth', 0.09, 180);
      tone(340, 0, 0.12, 'triangle', 0.14, 140);
    } else if (type === 'gate-click') {
      // 電磁門解鎖／極性切換清脆機械音
      tone(740, 0, 0.05, 'square', 0.06, 980);
    } else if (type === 'gear-tick') {
      // 拖轉齒輪時的微弱棘輪「喀」觸感音
      tone(920, 0, 0.025, 'triangle', 0.05, 540);
    } else if (type === 'gear-turn' || type === 'gear-mesh') {
      // 鐘錶重型黃銅齒輪轉動：低頻軸承滾動＋三段棘輪喀嗒＋終點卡榫鎖定聲
      tone(96, 0, 0.34, 'sawtooth', 0.055, 74);
      tone(420, 0.02, 0.04, 'triangle', 0.08, 280);
      tone(470, 0.12, 0.04, 'triangle', 0.08, 310);
      tone(520, 0.22, 0.045, 'triangle', 0.09, 340);
      tone(220, 0.33, 0.09, 'square', 0.075, 110);
      if (type === 'gear-mesh') {
        // 咬合連動時多一層金屬齒牙傳動共鳴與高頻咬合微響
        tone(680, 0.07, 0.07, 'sine', 0.065, 860);
        tone(820, 0.19, 0.08, 'triangle', 0.06, 620);
        tone(1180, 0.31, 0.06, 'sine', 0.05, 880);
      }
    } else if (type === 'clutch-toggle') {
      // 離合器液壓踏板脫鉤／重新咬合「鏗—喀！」
      tone(260, 0, 0.09, 'sawtooth', 0.08, 520);
      tone(780, 0.08, 0.11, 'triangle', 0.11, 460);
      tone(1040, 0.12, 0.08, 'sine', 0.07, 1320);
    } else if (type === 'floor-up') {
      // 登樓上行三音階
      tone(523.25, 0, 0.11, 'triangle', 0.14);
      tone(659.25, 0.09, 0.11, 'triangle', 0.14);
      tone(783.99, 0.18, 0.22, 'sine', 0.16);
    } else if (type === 'pop') {
      // 輕點／退回音效
      tone(520, 0, 0.06, 'sine', 0.08, 360);
    }
  } catch {}
}
window.playFxSound = playFxSound;

function triggerHaptic(pattern) {
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {}
}

function triggerScreenFlash(kind) {
  const flashEl = document.getElementById('fx-screen-flash');
  if (!flashEl) return;
  flashEl.className = 'fx-screen-flash';
  void flashEl.offsetWidth;
  flashEl.classList.add(`flash-${kind}`);
}

let fxStampTimer = null;
function showFxStamp({ icon, title, sub = '', isError = false }) {
  const wrap = document.getElementById('fx-stamp-banner');
  const card = document.getElementById('fx-stamp-card');
  const iconEl = document.getElementById('fx-stamp-icon');
  const titleEl = document.getElementById('fx-stamp-title');
  const subEl = document.getElementById('fx-stamp-sub');
  if (!wrap || !card) return;
  iconEl.textContent = icon;
  titleEl.textContent = title;
  subEl.textContent = sub;
  subEl.classList.toggle('hidden', !sub);
  card.classList.toggle('error', !!isError);
  wrap.classList.remove('hidden');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  clearTimeout(fxStampTimer);
  fxStampTimer = setTimeout(() => {
    wrap.classList.add('hidden');
  }, isError ? 1100 : 1500);
}

let confettiParticles = [];
let confettiRafId = null;

function launchConfetti({ count = 70, waves = 1 } = {}) {
  const canvas = document.getElementById('fx-confetti-canvas');
  if (!canvas || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const colors = ['#facc15', '#34c77b', '#f59e0b', '#38bdf8', '#f472b6', '#ffffff'];

  const spawnWave = (n) => {
    if (document.hidden) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    n = Math.min(n, 160 - confettiParticles.length);
    const originX = w * (0.25 + Math.random() * 0.5);
    const originY = h * 0.38;
    for (let i = 0; i < n; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
      const speed = 5 + Math.random() * 11;
      confettiParticles.push({
        x: originX + (Math.random() - 0.5) * 80,
        y: originY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        size: 6 + Math.random() * 6,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 1,
        decay: 0.011 + Math.random() * 0.008,
      });
    }
  };

  spawnWave(count);
  for (let wIdx = 1; wIdx < waves; wIdx++) {
    setTimeout(() => spawnWave(Math.round(count * 0.75)), wIdx * 420);
  }

  if (confettiRafId) return;
  const tick = () => {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    confettiParticles = confettiParticles.filter((p) => p.life > 0 && p.y < h + 40);
    for (const p of confettiParticles) {
      p.vy += 0.26;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      p.life -= p.decay;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (confettiParticles.length > 0) {
      confettiRafId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
      confettiRafId = null;
    }
  };
  confettiRafId = requestAnimationFrame(tick);
}

// 僅觸發在「正在解任務並送出答案的那位玩家」手機上（避免全場 40 支手機同時爆音）
function triggerPlayerSolveFx(cardCode) {
  playFxSound('solve');
  triggerHaptic([40, 50, 95]);
  triggerScreenFlash('success');
  launchConfetti({ count: 65, waves: 1 });
  let subLabel = cardCode ? `任務 ${cardCode} 已解鎖` : '';
  if (cardCode && currentState && isPokemonDeck(currentState)) {
    const disp = typeof getCardDisplayName === 'function' ? getCardDisplayName(currentState, cardCode) : '';
    subLabel = disp ? `${disp} 任務已達成！` : '任務已達成！';
  }
  showFxStamp({ icon: '🔓', title: '破解成功！', sub: subLabel });
}

function triggerPlayerWrongFx(msg) {
  playFxSound('wrong');
  triggerHaptic([120, 60, 120]);
  triggerScreenFlash('error');
  showFxStamp({ icon: '❌', title: '密碼錯誤', sub: msg || '請再核對線索試試', isError: true });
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
  SoundDesk.attach(socket);
  if (IS_STUDIO) {
    document.body.classList.add('studio-player');
    SoundDesk.scene('studio');
    views.home.classList.remove('active');
    if (studioTrial?.side) {
      document.body.classList.add('studio-side');
      const slot = document.createElement('main');
      slot.className = 'pv-minigame-wrap';
      document.body.append(slot);
      try {
        await prepareMission(studioTrial.game);
        studioTrial.mount(slot);
      } catch {
        studioTrial.failed('機關下載失敗，請關閉後再試。');
      }
      return;
    }
    if (studioTrial?.host) {
      Hall.init(true);
      socket.timeout(15000).emit('gm:syncJoin', studioTrial.host, (err, result) => {
        if (err || !result?.ok) return studioTrial.failed(result?.error || '同步控場失敗，請再試一次。');
        enterHostedRoom(result);
      });
      return;
    }
    const launch = parent.TeacherStudio.current();
    if (!launch) return parent.TeacherStudio.close();
    const {deck,selected,onlyMissions,resume} = launch;
    await launchGmPlayerPreview(onlyMissions, deck.isDevelopmentDeck ? {deckId:deck.deckId} : null,
      resume ? bookmark : null, deck, selected);
    const card=currentState?.myCards?.[selectedHandIndex];
    if(launch.playNow && card?.minigame)window.openMinigameLightbox(card.code);
    else if (launch.playNow && card && isSteleMission(card)) window.openCardPropImages(card.code);
    return;
  }
  el.panelPlayerJoin.classList.toggle('hidden', IS_GM_PORTAL);
  el.panelGmCreate.classList.toggle('hidden', !IS_GM_PORTAL);
  Hall.init(IS_GM_PORTAL);
  if (IS_GM_PORTAL) {
    document.title='主持人控制台｜共同協力解謎';
    el.homeBrandBadge.textContent='星夜冒險';
    el.homeTitle.textContent='主持人控制台';
    el.labelInputName.textContent='主持人暱稱';
    el.inputName.placeholder='輸入主持人名稱';
    el.inputName.enterKeyHint='go';
  }
  if(IS_GM_PORTAL)loadDecksForRoom();
  // 掃碼房號在牌庫摘要下載前即可使用。
  // 檢查網址是否帶有 ?room=XXXX（掃 QR Code 或點邀請連結進入）
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    // Hall.init 已格式化四碼房號。
    if (!IS_GM_PORTAL) {
      el.inputName.focus();
    }
  }

  // 檢查網址是否帶有 ?board=XXXX（獨立大螢幕記分板視窗）
  const urlBoard = params.get('board');
  if (urlBoard) {
    const targetRoomId = urlBoard.trim().toUpperCase();
    const joinBoardAuto = () => {
      socket.emit('board:join', LiveCast.request(targetRoomId), (res) => {
        if (res && res.error) return showToast(res.error, 'error');
        LiveCast.connected(res);
        isBoardMode = true;
        el.btnBoardBackGm.textContent='返回入口';
        el.btnBoardBackGm.classList.remove('hidden');
        switchView('board');
      });
    };
    if (socket.connected) joinBoardAuto();
    else socket.once('connect', joinBoardAuto);
    return;
  }

  if (hostPortal && params.has('sync')) return;
  // 檢查同分頁上次的 session
  const session = loadSession();
  if (session && session.roomId && session.playerToken && (!urlRoom || el.inputRoomId.value===session.roomId)) {
    if (!el.inputName.value && session.playerName) {
      el.inputName.value = session.playerName;
    }
    el.reconnectInfo.textContent = `房號 ${session.roomId}（暱稱：${session.playerName || '成員'}）`;
    el.reconnectBanner.classList.remove('hidden');
    if (hostPortal) el.btnClearSession.textContent='清除紀錄';
  } else if (hostPortal) {
    findHostedRoom();
  }
}

let previousHostRoom;
function findHostedRoom() {
  if (!socket.connected) return socket.once('connect',findHostedRoom);
  socket.timeout(8000).emit('gm:recovery',{action:'info'},(err,res)=>{
    if (err || !res?.roomId || currentState || isBoardMode || loadSession()?.playerToken) return;
    previousHostRoom=res.roomId;
    const status={lobby:'等待入座',playing:'遊戲中',finished:'已結束'}[res.status];
    el.reconnectBanner.querySelector('strong').textContent='繼續主持上次遊戲';
    el.reconnectInfo.textContent=`房號 ${res.roomId} · ${status}`;
    el.btnReconnect.textContent='恢復主持';
    el.btnClearSession.textContent='清除紀錄';
    el.reconnectBanner.classList.remove('hidden');
  });
}

function forgetHost(button,roomId,done) {
  if (!hostPortal || !roomId) return done();
  if (!socket.connected) return showToast('請等重新連線後再清除主持紀錄。','error');
  Hall.busy(button,true);
  socket.timeout(5000).emit('gm:recovery',{action:'clear',roomId},(err,res)=>{
    Hall.busy(button,false);
    if (err || !res?.ok) return showToast('尚未清除主持紀錄，請確認連線後再試。','error');
    previousHostRoom=null;
    done();
  });
}

async function loadDecksForRoom() {
  el.btnCreateRoom.disabled=true;
  try {
    const response=await fetch('/api/decks');
    if (!response.ok) throw Error('decks');
    decksList=await response.json();
    renderDeckSelectors();
    document.getElementById('hall-state').onclick=null;
    if (IS_GM_PORTAL) Hall.covers(decksList);
    if (currentState) el.lobbySelectDeck.value=currentState.deckId;
    el.btnCreateRoom.disabled=!decksList.length;
  } catch {
    if (IS_GM_PORTAL) {
      Hall.signal('劇本載入失敗，點此重試。',true);
      document.getElementById('hall-state').onclick=()=>{Hall.signal(); loadDecksForRoom();};
    }
  }
}

function renderDeckSelectors() {
  const optionsHtml = decksList
    .map((d) => `<option value="${escapeHtml(d.deckId)}">${escapeHtml(Hall.title(d))}（${d.cardCount} 張）</option>`)
    .join('');

  el.selectDeck.innerHTML = optionsHtml;
  el.lobbySelectDeck.innerHTML = optionsHtml;
  updateDeckPreview();
}

function updateDeckPreview() {
  const deck = decksList.find((d) => d.deckId === el.selectDeck.value);
  el.deckDescPreview.textContent = deck ? deck.description : '';
}

// ===== 教師工作室免開房試玩 =====
let isGmPreviewMode = false;
let gmPreviewCards = [];

function normalizeLocalAnswer(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

function buildGmPreviewState(deck) {
  const isBadge = deck.deckMode === 'badge';
  const deckCards = deck.cards || [];
  // 預覽模式中，互動關卡牌組採逆向排序（最新關卡排在第一張方便測試）
  const rawCards = isBadge || deck.deckId === 'minigame-lab' || deck.isDevelopmentDeck
    ? deckCards
    : [...deckCards].reverse();

  const allRoles = Array.isArray(deck.candidateRoles) ? [...deck.candidateRoles] : [];
  const reservedPreviewNames = new Set(
    rawCards.map((c) => c.fixedRole || c.fixedCharacter).filter(Boolean)
  );
  const rolePool = allRoles.filter((r) => !reservedPreviewNames.has(r.name));
  for (let i = rolePool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rolePool[i], rolePool[j]] = [rolePool[j], rolePool[i]];
  }
  let roleIdx = 0;

  const myCards = rawCards.map((c, idx) => {
    if (isBadge) {
      const m = c.mission;
      return {
        code: c.code,
        isBadge: true,
        character: c.character,
        title: c.character,
        trait: c.trait || '',
        props: c.props || [],
        propImages: c.propImages || [],
        notes: c.notes || [],
        isShared: false,
        solved: false,
        clues: [],
        mission: m
          ? {
              code: m.code,
              title: m.title || c.character,
              puzzle: m.puzzle,
              verifyType: m.verifyType || 'text',
              minuteStep: m.minuteStep || 1,
              answers: m.answers || [],
              solved: false,
              solvedBy: null,
              hintRevealed: false,
              hint: m.hint || null,
            }
          : null,
      };
    }
    const fixedName = c.fixedRole || c.fixedCharacter || '';
    const fixedRoleObj = fixedName ? allRoles.find((r) => r.name === fixedName) : null;
    const pickedRole = !fixedName && rolePool.length > 0 ? rolePool[roleIdx++ % rolePool.length] : null;
    const fixedClues = (c.fixedClues || []).filter(clue => clue?.text);
    const previewClues = fixedClues.length ? fixedClues : (c.requiredClues || []);
    return {
      code: c.code,
      cardNumber: c.cardNumber || null,
      isBadge: false,
      title: c.title || c.code,
      character: fixedName || (pickedRole ? pickedRole.name : c.character || ''),
      trait: fixedRoleObj ? fixedRoleObj.trait || '' : pickedRole ? pickedRole.trait || '' : c.trait || '',
      type: c.type || 'text',
      verifyType: c.verifyType || 'text',
      minuteStep: c.minuteStep || 1,
      minigame: c.minigame || null,
      linkedGroup: c.linkedGroup || null,
      twinRole: c.twinRole || null,
      puzzle: c.puzzle,
      story: c.story || '',
      detailRule: c.detailRule || '',
      wrongPolicy: c.wrongPolicy || null,
      maxRetries: typeof c.maxRetries === 'number' ? c.maxRetries : undefined,
      wrongCooldownMs: typeof c.wrongCooldownMs === 'number' ? c.wrongCooldownMs : 1800,
      answers: c.answers || [],
      propImages: c.propImages || [],
      requiredClueCount: previewClues.length,
      previewUsesFixedClues: fixedClues.length > 0,
      receivedClues: [],
      clues: previewClues.map((clue, idx2) => ({
        id: `pv_${c.code}_${idx2}`,
        targetCode: c.code,
        text: typeof clue === 'string' ? clue : clue?.text || '',
        ...(clue?.imageUrl ? { imageUrl: clue.imageUrl } : {}),
        hideTarget: !!clue?.hideTarget,
        ...(c.minigame === 'dial-lock' ? { emblemRole: clue.carrierRole } : {}),
        delivered: false,
      })),
      solved: false,
      solvedBy: null,
      hintRevealed: false,
      hint: c.hint || null,
      isShared: false,
    };
  });

  return {
    isPreview: true,
    roomId: `PREVIEW_${deck.deckId}`,
    status: 'playing',
    deckId: deck.deckId,
    isDevelopmentDeck: !!deck.isDevelopmentDeck,
    deckMode: deck.deckMode || 'puzzle',
    deckTitle: deck.title,
    me: { id: 'gm-preview', name: '教師試玩', isGM: false, isHost: false },
    players: [],
    myCards,
    sharedCards: [],
    overview: [],
    chat: [],
    sharedNotes: '',
  };
}

function setGmPreviewCardFilter(onlyMissions) {
  const active = currentState.myCards[selectedHandIndex];
  currentState.myCards = onlyMissions
    ? gmPreviewCards.filter((card) => card.isBadge ? !!card.mission : card.type !== 'clue-only')
    : gmPreviewCards;
  selectedHandIndex = Math.max(0, currentState.myCards.indexOf(active));
}

const PREVIEW_BOOKMARK = 'gm-preview-v1';

const previewQueues = new WeakMap();
let gmPreviewSessionSeed = null;
let previewLoading = false;
let previewDevelopment = null;

function bookmarkPreview() {
  if (!currentState?.isPreview || previewLoading || !gmPreviewSessionSeed) return;
  const selected = currentState.myCards[selectedHandIndex];
  if (!selected || !IS_STUDIO) return;
  GameHealth.storage.write(PREVIEW_BOOKMARK, {
    seed: gmPreviewSessionSeed, deckId: currentState.deckId, development: previewDevelopment,
    onlyMissions: document.getElementById('gm-preview-only-missions').checked,
    focus:gmPreviewCards.map(c=>c.code),
    selected: selected.code, variants: Object.fromEntries(gmPreviewCards.filter(c => c.minigameState).map(c => [c.code, c.previewVariantIndex || 0])),
    solvedText: gmPreviewCards.filter(c => !c.minigame && c.solved).map(c => c.code),
  });
}

const bookmark = GameHealth.storage.read(PREVIEW_BOOKMARK);
function newPreviewId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}


function refreshGmPreviewLightbox(cardCode) {
  const item = pvState.items[pvState.activeIdx];
  if (!el.modalPropViewer.classList.contains('hidden') && item?.virtualTool === 'minigame' && item.cardCode === cardCode) {
    const slot = document.getElementById('pv-virtual-minigame');
    clearMinigameVictoryOverlay();
    pendingLightboxCelebrate = null;
    disposeView(slot);
    renderMinigameIntoContainer(slot, cardCode);
  }
}

async function requestGmPreview(body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('/api/gm/preview-minigame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sim-key': sessionStorage.getItem('table_game_sim_key') || '' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Keep rapid changes to the same puzzle in input order, including reset and switch.
function syncGmPreviewMinigame(card, ...args) {
  const seed = gmPreviewSessionSeed;
  const queued = previewQueues.get(card) || Promise.resolve();
  const request = queued.then(() => {
    if (!seed || seed !== gmPreviewSessionSeed) return null;
    return sendGmPreviewMinigame(card, ...args);
  });
  previewQueues.set(card, request.catch(() => null));
  return request;
}

async function sendGmPreviewMinigame(card, mode = 'init', variantIndex = 0, action = null, payload = null) {
  if (!card || card.type !== 'minigame' || !card.minigame) return null;
  const sessionKey = `${gmPreviewSessionSeed}_${card.code}`;
  const shotId = card.minigame === 'laser-array' && action === 'fire' ? newPreviewId() : undefined;
  const body = { sessionKey, type: card.minigame, mode, variantIndex, action, payload, shotId };
  let data = await requestGmPreview(body);
  if (!data && shotId) {
    await new Promise(resolve => setTimeout(resolve, 500));
    data = await requestGmPreview({ sessionKey, type: card.minigame, mode: 'recover-shot', shotId });
  }
  if (!data) GameHealth.record('預覽請求失敗', card, action || mode);
  if (!data) data = { ok: false, error: '暫時無法連上預覽伺服器，請確認連線後重試。' };
  if (!data || !data.ok) {
    if (!card.minigameState) card.previewLoadError = data?.error || '伺服器沒有提供關卡資料';
    return data;
  }
  delete card.previewLoadError;
  if (data.solved || mode !== 'action') {
    card.solved = !!data.solved;
    card.solvedBy = card.solved ? '預覽試玩' : null;
  }
  if (data.clientState) card.minigameState = data.clientState;
  card.previewVariantIndex = data.variantIndex;
  card.previewVariantCount = data.variantCount;
  card.previewAnswerSummary = data.answerSummary || '';
  if (!card.previewUsesFixedClues && Array.isArray(data.clues) && data.clues.length > 0) {
    card.requiredClueCount = data.clues.length;
    const ownClues = data.clues.map((rawClue, idx2) => {
      const text = typeof rawClue === 'string' ? rawClue : (rawClue && rawClue.text) || '';
      const imageUrl = rawClue && typeof rawClue === 'object' ? rawClue.imageUrl || null : null;
      return {
        id: `pv_${card.code}_${data.variantIndex}_${idx2}`,
        targetCode: card.code,
        text,
        ...(imageUrl ? { imageUrl } : {}),
        delivered: false,
      };
    });
    card.clues = ownClues;
  }
  if ((mode === 'reset' || mode === 'switch') && gmPreviewCards.includes(card)) {
    window.MinigameUI?.resetCard(card);
    GameHealth.record(mode === 'switch' ? '換題' : '重置', card);
  }
  if (currentState?.myCards?.[selectedHandIndex] === card) {
    updateGmPreviewVariantBtn(card);
    bookmarkPreview();
  }
  return data;
}

function updateGmPreviewVariantBtn(card) {
  const btn = document.getElementById('btn-gm-preview-variant');
  if (!btn) return;
  if (card && card.type === 'minigame' && (card.previewVariantCount || 0) > 1) {
    btn.classList.remove('hidden');
    btn.textContent = `換題 ${(card.previewVariantIndex || 0) + 1}/${card.previewVariantCount}`;
  } else {
    btn.classList.add('hidden');
  }
}

function prepareTrialCard(state, card) {
  const needsBoard = !!card.minigame && !card.minigameState;
  const reset = document.getElementById('btn-gm-preview-reset');
  reset.disabled = needsBoard && !card.previewLoadError;
  reset.textContent = card.previewLoadError ? '重試' : '重置';
  document.getElementById('btn-gm-preview-answer').disabled = needsBoard;
  if (!needsBoard || previewQueues.has(card)) return;
  syncGmPreviewMinigame(card, 'init').then(result => {
    if (currentState !== state || state.myCards[selectedHandIndex] !== card) return;
    if (!result?.ok) showToast('盤面載入失敗，請按重試。', 'error');
    // Don't tear down the two cards under a finger during a swipe.
    if (touchDraggingHoriz || swipeAnimating) {
      refreshAfterSwipe = card;
    } else {
      renderMyCards(state);
    }
  });
}

async function launchGmPlayerPreview(onlyMissions, development, saved, deck, selected) {
  if (!IS_STUDIO || !deck || previewLoading || isGmPreviewMode) return;
  previewLoading = true;
  try {
    const next = buildGmPreviewState(deck);
    gmPreviewSessionSeed = saved?.seed || newPreviewId();
    // Opening a library card should not wait for every unrelated board in the deck.
    const pending = next.myCards.filter(c => {
      if (c.type !== 'minigame' || !c.minigame) return false;
      if (saved) return c.code === saved.selected || Object.hasOwn(saved.variants || {}, c.code);
      return !selected || deck.cards.length <= 2 || c.code === selected;
    });
    let expired = false;
    let failed = false;
    // Limit parallel requests so the preview can't occupy every connection on the origin.
    async function loadCards() {
      while (pending.length && !failed) {
        const card = pending.shift();
        const result = await syncGmPreviewMinigame(card, saved ? 'resume' : 'init', saved?.variants?.[card.code] || 0);
        if (!result?.ok) failed = true;
        if (saved && !result?.restored) expired = true;
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, pending.length) }, loadCards));
    if (failed) throw new Error('盤面載入失敗');
    window.MinigameUI?.resetSession();
    isGmPreviewMode = true;
    previewDevelopment = development;
    currentState = next;
    gmPreviewCards = next.myCards;
    if (saved) {
      for (const card of gmPreviewCards) {
        if (!card.minigame && saved.solvedText?.includes(card.code)) {
          card.solved = true;
          if (card.mission) card.mission.solved = true;
        }
      }
    }
    document.body.classList.add('is-gm-preview');
    const bar = document.getElementById('gm-preview-bar');
    bar.classList.remove('hidden');
    bar.classList.toggle('development-preview', !!development);
    const focused = deck.cards.length <= 2;
    const clues = gmPreviewCards.filter(c => c.isBadge ? !c.mission : c.type === 'clue-only').length;
    const showFilter = !focused && !development && clues > 0 && clues < gmPreviewCards.length;
    document.querySelector('#trial-picker .debug-chk').classList.toggle('hidden', !showFilter);
    document.getElementById('btn-gm-preview-search').classList.toggle('hidden', focused);
    bar.classList.toggle('focused', focused);
    document.getElementById('gm-preview-label').textContent = development ? '開發' : '試玩';
    developmentRoomButton.classList.toggle('hidden', !development);
    document.getElementById('gm-preview-only-missions').checked = showFilter && !!onlyMissions;
    setGmPreviewCardFilter(showFilter && onlyMissions);
    selectedHandIndex = Math.max(0,currentState.myCards.findIndex(c=>c.code===(saved?.selected || selected)));
    previewLoading = false;
    switchView('game');
    renderMyCards(currentState);
    if (!saved && bookmark?.seed) requestGmPreview({ mode:'release', sessionKey:bookmark.seed });
    parent.TeacherStudio.ready();
    if (expired) showToast('部分盤面已重新建立。','info');
  } catch (err) {
    GameHealth.record('預覽載入失敗', null, err.name);
    if (!saved && gmPreviewSessionSeed) requestGmPreview({ mode:'release', sessionKey:gmPreviewSessionSeed });
    parent.TeacherStudio.close('載入預覽失敗，請確認連線後再試。');
  } finally {
    previewLoading = false;

  }
}

function exitGmPlayerPreview(enterRoom = false) {
  bookmarkPreview();
  gmPreviewSessionSeed = null;
  previewDevelopment = null;

  closePropViewer();
  closePuzzleModal();
  window.MinigameUI?.resetSession();
  isGmPreviewMode = false;
  gmPreviewCards = [];
  currentState = null;
  document.body.classList.remove('is-gm-preview');
  document.getElementById('gm-preview-bar')?.classList.add('hidden');
  if (IS_STUDIO && !enterRoom) parent.TeacherStudio.close();
}

function verifyPreviewAnswer(cardCode, answer) {
  if (!currentState || !currentState.isPreview) return null;
  const card = currentState.myCards.find((c) => (c.isBadge ? c.mission?.code === cardCode : c.code === cardCode));
  if (!card) return { error: '找不到此題目' };
  const target = card.isBadge ? card.mission : card;
  const valid = (target.answers || []).map(normalizeLocalAnswer);
  const userNorm = normalizeLocalAnswer(answer);
  if (valid.includes(userNorm)) {
    target.solved = true;
    card.solved = true;
    bookmarkPreview();
    renderMyCards(currentState);
    return { ok: true, correct: true };
  }
  return { ok: true, correct: false, message: `「${answer}」不正確（可按上方「🔑 看答案」核對）` };
}

// ===== 事件綁定：首頁 =====
el.selectDeck.addEventListener('change', updateDeckPreview);

const developmentRoomButton = document.getElementById('btn-development-room');
developmentRoomButton?.addEventListener('click', () => {
  const card = currentState?.myCards?.[selectedHandIndex];
  if (!previewDevelopment || !card || !currentState.isPreview) return;
  createHostedRoom(currentState.deckId, true, card.code);
});

document.getElementById('btn-gm-preview-exit')?.addEventListener('click', () => exitGmPlayerPreview());
document.getElementById('gm-preview-only-missions')?.addEventListener('change', (e) => {
  if (!isGmPreviewMode || !currentState?.isPreview) return;
  setGmPreviewCardFilter(e.target.checked);
  renderMyCards(currentState);
  drawTrialPicker();
});
document.getElementById('btn-gm-preview-reset')?.addEventListener('click', async () => {
  if (!currentState || !currentState.isPreview) return;
  const visible = getVisibleHandCards(currentState);
  const card = visible[selectedHandIndex] || visible[0];
  if (!card) return;
  if (card.type === 'minigame' && card.minigame) {
    const result = await syncGmPreviewMinigame(card, 'reset', card.previewVariantIndex || 0);
    if (!currentState?.myCards?.includes(card)) return;
    if (!result?.ok) return showToast(result?.error || '重置失敗', 'error');
  }
  card.solved = false;
  card.solvedBy = null;
  if (isSteleMission(card)) {
    SteleViewer.forget();
    if (SteleViewer.active) {
      pendingLightboxCelebrate = null;
      closePropViewer();
    }
  }
  if (card.mission) {
    card.mission.solved = false;
    card.mission.solvedBy = null;
  }
  renderMyCards(currentState);
  refreshGmPreviewLightbox(card.code);
  showToast(`↺ 已重置「${card.title || card.code}」至初始狀態`, 'info');
});

document.getElementById('btn-gm-preview-variant')?.addEventListener('click', async () => {
  if (!currentState || !currentState.isPreview) return;
  const visible = getVisibleHandCards(currentState);
  const card = visible[selectedHandIndex] || visible[0];
  if (!card || card.type !== 'minigame' || !card.minigame) return;
  const nextIdx = ((card.previewVariantIndex || 0) + 1) % Math.max(1, card.previewVariantCount || 1);
  const result = await syncGmPreviewMinigame(card, 'switch', nextIdx);
  if (!currentState?.myCards?.includes(card)) return;
  if (!result?.ok) return showToast(result?.error || '切換題庫失敗', 'error');
  card.solved = false;
  card.solvedBy = null;
  renderMyCards(currentState);
  refreshGmPreviewLightbox(card.code);
  showToast(`🔀 已切換至第 ${nextIdx + 1}/${card.previewVariantCount || 1} 組題庫（提示已同步更新）`, 'success');
});

document.getElementById('btn-gm-preview-answer')?.addEventListener('click', () => {
  if (!currentState || !currentState.isPreview) return;
  const visible = getVisibleHandCards(currentState);
  const card = visible[selectedHandIndex] || visible[0];
  if (!card) return;
  const target = card.isBadge ? card.mission : card;
  if (!target) return showToast('此張為純線索／道具角色，沒有謎題答案', 'info');
  if (target.type === 'minigame' && card.previewAnswerSummary) {
    showToast(`🔑 ${target.code}：${card.previewAnswerSummary}`, 'success');
  } else if (target.verifyType === 'gm-approve') {
    showToast(`📦 ${target.code} 為實體成品，由 GM 審核過關`, 'info');
  } else {
    showToast(`🔑 ${target.code} 標準答案：${(target.answers || []).join(' / ')}`, 'success');
  }
});

el.btnJoinBoard.addEventListener('click', () => {
  const roomId = el.inputGmRoomId.value.trim().toUpperCase();
  if (roomId.length !== 4) {
    Hall.signal('請輸入 4 碼房號',true);
    el.inputGmRoomId.focus();
    return;
  }
  Hall.submit(el.btnJoinBoard, 'board:join', LiveCast.request(roomId), res => {
    if (res.error) return showToast(res.error, 'error');
    LiveCast.connected(res);
    isBoardMode = true;
    el.btnBoardBackGm.textContent='返回入口';
    el.btnBoardBackGm.classList.remove('hidden');
    switchView('board');
  });
});

el.btnSyncGm.addEventListener('click', () => {
  const roomId = el.inputGmRoomId.value.trim().toUpperCase();
  const gmPin = el.inputGmPin.value.trim();
  if (roomId.length!==4 || gmPin.length!==4) {
    Hall.signal('請確認 4 碼房號與同步碼',true);
    return;
  }
  Hall.submit(el.btnSyncGm,'gm:syncJoin',{roomId,gmPin}, enterHostedRoom);
});

function enterHostedRoom({roomId,playerToken,playerName}) {
  saveSession({roomId,playerToken,playerName});
  if (location.search) history.replaceState(null,'',location.pathname);
  victoryShownForRoom = false;
  isBoardMode = false;
  SoundDesk.cue('join');
}

// GM 畫面一鍵切換大螢幕記分板
function enterBoardModeFromGM() {
  if (!currentState) return;
  socket.emit('board:join', { roomId: currentState.roomId }, (res) => {
    if (res && res.error) return showToast(res.error, 'error');
    isBoardMode = true;
    el.btnBoardBackGm.textContent='返回控場';
    el.btnBoardBackGm.classList.remove('hidden');
    switchView('board');
  });
}

el.btnGmOpenBoard.addEventListener('click', enterBoardModeFromGM);
el.btnBoardBackGm.addEventListener('click', () => {
  PartyStage.stop();
  isBoardMode = false;
  LiveCast.clear();
  clearInterval(boardTimerInterval);
  boardState=null;
  if (socket.connected) socket.emit('board:leave', {});
  SoundDesk.scene(currentState?.me?.isGM?'host':'home',currentState||{});
  if (currentState) {
    switchView(currentState.status === 'lobby' ? 'lobby' : 'game');
  } else {
    if(new URLSearchParams(location.search).has('board')) return location.replace(location.pathname);
    switchView('home');
  }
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
    if (currentState?.me?.isGM) {
      if (target === 'players') renderGmPlayersHands(currentState);
      else renderGmCards(currentState);
    }
  });
});

function createHostedRoom(deckId, gmMode, developmentCardCode) {
  if (previewLoading) return showToast('預覽載入中，請稍候。', 'info');
  const playerName = el.inputName.value.trim() || (developmentCardCode ? '測試主持人' : '');
  if (!playerName) {
    showToast('請先輸入你的暱稱！', 'error');
    el.inputName.focus();
    return;
  }
  if (!socket.connected) return showToast('請等重新連線後再開房。', 'error');
  if (developmentCardCode) developmentRoomButton.disabled = true;
  if (!developmentCardCode) Hall.busy(el.btnCreateRoom,true);
  const studioKey = IS_STUDIO && developmentCardCode ? sessionStorage.getItem('table_game_sim_key') : undefined;
  socket.timeout(10000).emit('room:create', { playerName, deckId, gmMode, developmentCardCode,studioKey }, (err, res) => {
    if (!developmentCardCode) Hall.busy(el.btnCreateRoom,false);
    if (developmentCardCode) developmentRoomButton.disabled = false;
    if (err) return showToast('開房未收到回覆，請確認連線。', 'error');
    if (res.error) return showToast(res.error, 'error');
    if (developmentCardCode && isGmPreviewMode) exitGmPlayerPreview(true);
    if (hostPortal && location.search) history.replaceState(null,'',location.pathname);
    saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName });
    victoryShownForRoom = false;
    SoundDesk.cue('join');
  });
}

el.btnCreateRoom.addEventListener('click', () => {
  createHostedRoom(el.selectDeck.value, el.checkboxGmMode ? el.checkboxGmMode.checked : true);
});

el.btnJoinRoom.addEventListener('click', () => {
  const playerName = el.inputName.value.trim();
  const roomId = el.inputRoomId.value.trim().toUpperCase();
  if (!playerName) {
    showToast('請先輸入你的暱稱！', 'error');
    el.inputName.focus();
    return;
  }
  if (roomId.length !== 4) {
    Hall.signal('請輸入 4 碼房號',true);
    el.inputRoomId.focus();
    return;
  }
  const saved = loadSession();
  const tokenToTry =
    saved && saved.roomId === roomId && saved.playerName === playerName ? saved.playerToken : null;

  Hall.submit(el.btnJoinRoom,'room:join',{roomId,playerName,playerToken:tokenToTry}, res => {
    saveSession({ roomId: res.roomId, playerToken: res.playerToken, playerName });
    victoryShownForRoom = false;
    if(res.reconnected)showToast('已重新連回房間','success');
  });
});

function expiredHostSession() {
  previousHostRoom=null;
  clearSession();
  el.reconnectBanner.classList.add('hidden');
  findHostedRoom();
}

el.btnReconnect.addEventListener('click', () => {
  if (el.btnClearSession.disabled) return;
  if (hostPortal && previousHostRoom) {
    return Hall.submit(el.btnReconnect,'gm:recovery',{action:'resume',roomId:previousHostRoom},
      enterHostedRoom,expiredHostSession);
  }
  const session = loadSession();
  if (!session) return;
  Hall.submit(el.btnReconnect,
    'room:join',
    { roomId: session.roomId, playerName: session.playerName, playerToken: session.playerToken, resumeOnly: true },
    () => SoundDesk.cue('join'),
    hostPortal ? expiredHostSession : null
  );
});

el.btnClearSession.addEventListener('click', () => {
  if (el.btnReconnect.disabled) return;
  forgetHost(el.btnClearSession,previousHostRoom || loadSession()?.roomId,()=>{
    clearSession();
    el.reconnectBanner.classList.add('hidden');
    if (hostPortal) Hall.signal('已清除本機主持紀錄，房間仍會保留。');
  });
});

const forgetButton=document.getElementById('btn-forget-host');
let activeHostOnly;
if (hostPortal) {
  forgetButton.classList.remove('hidden');
  forgetButton.onclick=()=>forgetHost(forgetButton,currentState?.roomId,()=>{
    // Retain only in memory for a brief network interruption on this page.
    activeHostOnly=loadSession();
    clearSession();
    forgetButton.textContent='已清除，重開或重整後需用同步碼';
    forgetButton.disabled=true;
  });
}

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

ClueExchange.bind(socket);
el.btnStartGame.addEventListener('click', () => {
  socket.emit('game:start', {countdown:true}, (res) => {
    if (res.error) showToast(res.error, 'error');
  });
});

// 大廳選牌快捷按鈕
function emitSelectCards(cardCodes) {
  socket.emit('room:selectCards', { cardCodes }, (res) => {
    if (res && res.error) showToast(res.error, 'error');
  });
}

function setClueOnlyCount(targetCount) {
  if (!currentState || !currentState.deckCards) return;
  const missionsSelected = currentState.deckCards
    .filter((c) => c.type !== 'clue-only' && c.selected)
    .map((c) => c.code);
  const clueOnlyCards = currentState.deckCards.filter((c) => c.type === 'clue-only');
  const clamped = Math.max(0, Math.min(clueOnlyCards.length, targetCount));
  const pickedClues = clueOnlyCards.slice(0, clamped).map((c) => c.code);
  emitSelectCards([...missionsSelected, ...pickedClues]);
}

function autoPickByPlayerCount() {
  if (!currentState?.deckCards || currentState.isDevelopmentDeck) return;
  const n=currentState.players.filter(p=>!p.isGM&&p.online).length;
  if(!n)return showToast('請先邀請玩家加入。','info');
  const suggested=Hall.recommendation(currentState,n);
  emitSelectCards(suggested.map(c=>c.code));
}

el.btnPickByPlayers?.addEventListener('click', autoPickByPlayerCount);
document.getElementById('use-plan').onclick=autoPickByPlayerCount;
el.btnPickAll.addEventListener('click', () => {
  if (!currentState || !currentState.deckCards) return;
  emitSelectCards(currentState.deckCards.map((c) => c.code));
});
el.btnPickNone.addEventListener('click', () => emitSelectCards([]));
el.btnClueDec?.addEventListener('click', () => {
  if (!currentState || !currentState.deckCards) return;
  const cur = currentState.deckCards.filter((c) => c.type === 'clue-only' && c.selected).length;
  setClueOnlyCount(cur - 1);
});
el.btnClueInc?.addEventListener('click', () => {
  if (!currentState || !currentState.deckCards) return;
  const cur = currentState.deckCards.filter((c) => c.type === 'clue-only' && c.selected).length;
  setClueOnlyCount(cur + 1);
});
el.btnClueFillPlayers?.addEventListener('click', () => {
  if (!currentState || !currentState.deckCards) return;
  const n = Math.max(1, (currentState.players || []).filter((p) => !p.isGM && p.online !== false).length);
  const mSel = currentState.deckCards.filter((c) => c.type !== 'clue-only' && c.selected).length;
  setClueOnlyCount(Math.max(0, n - mSel));
});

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

// 記錄每張目標卡的線索更新版次與未讀狀態：{ count: number, unread: boolean }
const clueUpdateMeta = new Map();

// 高優先級「題目重抽／線索更新」警示彈窗（全任務統一，避免被普通訊息淹沒）
function showRerollAlertModal({ role = 'task', title = '', message = '', targetLabel = '', failedAssay = false } = {}) {
  const existing = document.getElementById('mg-reroll-alert-overlay');
  if (existing) existing.remove();

  const isClue = role === 'clue';
  const heading = title || (isClue ? '手上線索已重新洗牌！' : '題目已重新洗牌！');
  const badgeText = isClue ? '線索更新警報' : '機關重置警報';
  const defaultBody = isClue
    ? `「${targetLabel || '隊友的任務'}」已重新洗牌，你手上的對應線索已即時變更，請務必重新通知隊友新規則！`
    : '本關卡已換成全新題目，隊友手上的線索也已同步更新，請重新向隊友確認新規則！';
  const bodyText = message || defaultBody;

  const overlay = document.createElement('div');
  overlay.id = 'mg-reroll-alert-overlay';
  overlay.className = `mg-reroll-overlay ${isClue ? 'is-clue' : 'is-task'}`;
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="mg-reroll-card">
      <div class="mg-reroll-badge">🔀 ${escapeHtml(badgeText)}</div>
      ${failedAssay ? '<div class="assay-stamp">鑑定失敗</div>' : `<div class="mg-reroll-icon" aria-hidden="true">${isClue ? '📜' : '🔄'}</div>`}
      <h3 class="mg-reroll-title">${escapeHtml(heading)}</h3>
      ${targetLabel ? `<div class="mg-reroll-target">${escapeHtml(targetLabel)}</div>` : ''}
      <p class="mg-reroll-msg">${escapeHtml(bodyText)}</p>
      <button type="button" class="mg-reroll-confirm-btn" id="mg-reroll-confirm-btn">✅ 我知道了</button>
    </div>
  `;
  document.body.appendChild(overlay);

  playFxSound('broadcast');
  triggerHaptic([75, 45, 75]);
  triggerScreenFlash('broadcast');

  const close = () => {
    overlay.classList.add('closing');
    setTimeout(() => overlay.remove(), 180);
  };
  overlay.querySelector('#mg-reroll-confirm-btn')?.addEventListener('click', close);
}

socket.on('room:clueUpdated', (info) => {
  if (!info || isBoardMode) return;
  const myCards = (currentState && currentState.myCards) || [];
  const myCardCodes = new Set(myCards.map((c) => c.code));
  const affectsMe = Array.isArray(info.carrierCodes) && info.carrierCodes.some((c) => myCardCodes.has(c));
  if (affectsMe) {
    let nextCount = 1;
    if (info.targetCode) {
      const prev = clueUpdateMeta.get(info.targetCode) || { count: 0, unread: false };
      nextCount = prev.count + 1;
      clueUpdateMeta.set(info.targetCode, { count: nextCount, unread: true });
    }
    const label = info.displayLabel || info.title || '隊友任務';
    showRerollAlertModal({
      role: 'clue',
      title: nextCount >= 2 ? `你手上的線索已更新（第 ${nextCount} 次）！` : '你手上的線索已更新！',
      targetLabel: label,
      message: `${info.triggeredBy ? `${info.triggeredBy} 重置了「${label}」` : `「${label}」機關已重新洗牌`}，你手上對應的線索內容已即時變更，請重新告訴隊友新規則！`,
    });
  }
});

socket.on('room:gmAlert', (alert) => {
  if (!alert) return;
  // The projection already receives a dedicated solve event.
  if (isBoardMode && alert.kind === 'forceSolve') return;
  const msg = alert.title ? `${alert.title}：${alert.text}` : alert.text;
  if (alert.kind === 'broadcast') {
    if(!isBoardMode && SoundDesk.isSource)playFxSound('broadcast');
    showToast(`📢 ${msg}`, 'broadcast', 5500);
  } else {
    showToast(msg, 'success');
  }
  if (!isBoardMode) {
    if (alert.kind === 'broadcast') {
      triggerHaptic([60, 40, 60]);
      triggerScreenFlash('broadcast');
    } else if (alert.kind === 'forceSolve') {
      triggerHaptic([40, 50, 80]);
      triggerScreenFlash('success');
    }
  }
});

el.btnLeaveLobby.addEventListener('click', () => {
  if (studioTrial?.host) return parent.StudioTrials.close();
  forgetHost(el.btnLeaveLobby,currentState?.roomId,()=>{
    clearSession();
    if (IS_STUDIO) return parent.TeacherStudio.close();
    window.location.href = IS_GM_PORTAL ? '/gm' : '/';
  });
});

// ===== 事件綁定：遊戲互動（一頁一張手牌翻頁與觸控滑動） =====
// Only the teacher's embedded hand has this dialog. Searching does not turn
// the card until the teacher chooses a result.
const trialPicker = document.getElementById('trial-picker');
function drawTrialPicker() {
  const list = document.getElementById('trial-picker-cards');
  const kw = el.inputFilterCode.value.trim().toUpperCase();
  const cards = currentState.myCards;
  document.getElementById('trial-picker-position').textContent = `${selectedHandIndex + 1} / ${cards.length}`;
  list.replaceChildren();
  cards.forEach((c, index) => {
    const number = c.cardNumber || c.mission?.code || c.code;
    const title = c.mission?.title || c.title || c.character;
    const fields = [number, c.code, c.character, title, c.trait, c.mission?.puzzle,
      ...(c.props || []), ...(c.notes || []), ...c.clues.map(cl => cl.text)];
    if (kw && !fields.join(' ').toUpperCase().includes(kw)) return;
    const button = document.createElement('button');
    const label = [c.twinRole, c.character !== title && c.character].filter(Boolean).join(' · ');
    button.type = 'button';
    button.setAttribute('aria-current', String(index === selectedHandIndex));
    button.innerHTML = `<b>${escapeHtml(number)}</b><span>${escapeHtml(title)}${label ? `<small>${escapeHtml(label)}</small>` : ''}</span>`;
    button.onclick = () => {
      trialPicker.close();
      window.selectHandCard(index);
    };
    list.append(button);
  });
  if (!list.childElementCount) list.textContent = '沒有符合的卡牌';
  list.scrollTop = 0;
}

if (trialPicker) {
  const input = el.inputFilterCode;
  input.addEventListener('input', drawTrialPicker);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      trialPicker.querySelector('#trial-picker-cards button')?.click();
    }
  });
  document.getElementById('btn-gm-preview-search').onclick = () => {
    input.value = '';
    drawTrialPicker();
    trialPicker.showModal();
    trialPicker.querySelector('[aria-current=true]')?.scrollIntoView({block:'center'});
  };
  trialPicker.onclose = () => { input.value = ''; };
  document.addEventListener('keydown', e => {
    if (!currentState?.isPreview || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    if (e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open], .modal:not(.hidden)')) return;
    e.preventDefault();
    performCardSwipe(e.key === 'ArrowRight' ? 'next' : 'prev');
  });
}

function performCardSwipe(dir) {
  if (!currentState) return;
  const list = getVisibleHandCards(currentState);
  if (list.length <= 1) return;

  if (isPokemonDeck(currentState)) SoundDesk.cue('flip');
  const oldCard = el.myCardsContainer.querySelector('.detective-card');
  let ghost = null;
  if (oldCard) {
    ghost = document.createElement('div');
    ghost.className = 'swipe-ghost-layer';
    const clone = oldCard.cloneNode(true);
    clone.style.transition = 'none';
    clone.style.transform = oldCard.style.transform || '';
    clone.classList.remove('atlas-arrive');
    clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    ghost.appendChild(clone);
  }

  lastCardSwipeDir = dir;
  selectedHandIndex =
    dir === 'next' ? (selectedHandIndex + 1) % list.length : (selectedHandIndex - 1 + list.length) % list.length;
  renderMyCards(currentState);

  if (ghost) {
    el.myCardsContainer.appendChild(ghost);
    const page = ghost.querySelector('.atlas-page');
    if (page) page.scrollTop = oldCard.querySelector('.atlas-page').scrollTop;
    void ghost.offsetWidth;
    ghost.style.transform = dir === 'next' ? 'translateX(-100%)' : 'translateX(100%)';
    setTimeout(() => ghost.remove(), 290);
  }
}

if (el.btnPrevCard) el.btnPrevCard.addEventListener('click', () => performCardSwipe('prev'));
if (el.btnNextCard) el.btnNextCard.addEventListener('click', () => performCardSwipe('next'));

// 手機 1:1 跟手雙卡擠壓輪播翻牌（避開時間滾輪與輸入框）
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;
let touchIgnored = false;
let touchDraggingHoriz = false;
let dragPreviewDir = null;
let dragPreviewEl = null;
let swipeAnimating = false;
let refreshAfterSwipe = null;

function cleanupDragPreview() {
  if (dragPreviewEl) {
    dragPreviewEl.remove();
    dragPreviewEl = null;
  }
  dragPreviewDir = null;
  if (refreshAfterSwipe && !touchDraggingHoriz && !swipeAnimating) {
    const card = refreshAfterSwipe;
    refreshAfterSwipe = null;
    if (currentState?.myCards?.[selectedHandIndex] === card) renderMyCards(currentState);
  }
}

function createAdjacentCardPreview(dir) {
  cleanupDragPreview();
  if (!currentState) return null;
  const list = getVisibleHandCards(currentState);
  if (list.length <= 1) return null;

  const adjIdx =
    dir === 'next' ? (selectedHandIndex + 1) % list.length : (selectedHandIndex - 1 + list.length) % list.length;

  const layer = document.createElement('div');
  layer.className = 'swipe-adjacent-layer';
  layer.style.transition = 'none';
  renderMyCards(currentState, { targetEl: layer, overrideIndex: adjIdx, skipChrome: true });
  layer.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  el.myCardsContainer.appendChild(layer);
  dragPreviewEl = layer;
  dragPreviewDir = dir;
  return layer;
}

el.myCardsContainer.addEventListener(
  'touchstart',
  (e) => {
    if (swipeAnimating) {
      touchIgnored = true;
      return;
    }
    const target = e.target;
    const tag = target && target.tagName ? target.tagName.toUpperCase() : '';
    const inWheel = !!(target && target.closest && target.closest('.tw-viewport, .hand-card-pills'));
    touchIgnored = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || inWheel;
    touchDraggingHoriz = false;
    cleanupDragPreview();
    if (!touchIgnored && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
    }
  },
  { passive: true }
);

el.myCardsContainer.addEventListener(
  'touchmove',
  (e) => {
    if (touchIgnored || swipeAnimating || !currentState) return;
    const list = getVisibleHandCards(currentState);
    if (list.length <= 1 || e.touches.length !== 1) return;

    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;

    if (!touchDraggingHoriz) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
        touchIgnored = true;
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        touchDraggingHoriz = true;
      }
    }

    if (touchDraggingHoriz) {
      const dir = dx < 0 ? 'next' : 'prev';
      if (dragPreviewDir !== dir || !dragPreviewEl) {
        createAdjacentCardPreview(dir);
      }
      const cardEl = el.myCardsContainer.querySelector(':scope > .detective-card');
      if (cardEl) {
        cardEl.style.transition = 'none';
        cardEl.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
      }
      if (dragPreviewEl) {
        const baseOffset = dir === 'next' ? '100% + 12px' : '-100% - 12px';
        dragPreviewEl.style.transition = 'none';
        dragPreviewEl.style.transform = `translate3d(calc(${baseOffset} + ${dx.toFixed(1)}px), 0, 0)`;
      }
    }
  },
  { passive: true }
);

function finishTouchDrag(e) {
  if (touchIgnored || !touchDraggingHoriz || !currentState) {
    touchDraggingHoriz = false;
    cleanupDragPreview();
    return;
  }
  const touch = (e.changedTouches && e.changedTouches[0]) || null;
  const dx = touch ? touch.clientX - touchStartX : 0;
  const width = el.myCardsContainer.clientWidth || 340;
  const elapsed = Date.now() - touchStartTime;
  const isQuickFlick = elapsed < 280 && Math.abs(dx) > 34;
  const shouldCommit = (Math.abs(dx) > width * 0.22 || isQuickFlick) && !!dragPreviewDir;

  const cardEl = el.myCardsContainer.querySelector(':scope > .detective-card');
  const ease = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
  const list = getVisibleHandCards(currentState);

  if (shouldCommit && list.length > 1) {
    if (isPokemonDeck(currentState)) SoundDesk.cue('flip');
    const dir = dragPreviewDir;
    const adjEl = dragPreviewEl;
    const previewAtStart = currentState.isPreview ? currentState : null;
    swipeAnimating = true;

    if (cardEl) {
      cardEl.style.transition = ease;
      cardEl.style.transform = `translate3d(${dir === 'next' ? 'calc(-100% - 12px)' : 'calc(100% + 12px)'}, 0, 0)`;
    }
    if (adjEl) {
      adjEl.style.transition = ease;
      adjEl.style.transform = 'translate3d(0, 0, 0)';
    }

    setTimeout(() => {
      if (!currentState || (previewAtStart && currentState !== previewAtStart)) {
        swipeAnimating = false;
        dragPreviewEl = dragPreviewDir = null;
        return;
      }
      selectedHandIndex =
        dir === 'next' ? (selectedHandIndex + 1) % list.length : (selectedHandIndex - 1 + list.length) % list.length;
      lastCardSwipeDir = null;
      refreshAfterSwipe = null;
      dragPreviewEl = null;
      dragPreviewDir = null;
      swipeAnimating = false;
      renderMyCards(currentState);
    }, 245);
  } else {
    const dir = dragPreviewDir;
    const adjEl = dragPreviewEl;
    if (cardEl) {
      cardEl.style.transition = ease;
      cardEl.style.transform = 'translate3d(0, 0, 0)';
    }
    if (adjEl) {
      adjEl.style.transition = ease;
      adjEl.style.transform = `translate3d(${dir === 'next' ? 'calc(100% + 12px)' : 'calc(-100% - 12px)'}, 0, 0)`;
    }
    setTimeout(() => {
      cleanupDragPreview();
      if (cardEl) {
        cardEl.style.transition = '';
        cardEl.style.transform = '';
      }
    }, 230);
  }

  touchDraggingHoriz = false;
}

el.myCardsContainer.addEventListener('touchend', finishTouchDrag, { passive: true });
el.myCardsContainer.addEventListener('touchcancel', finishTouchDrag, { passive: true });

function scrollActiveHandPillIntoView() {
  const activePill = el.handCardPills.querySelector('.hand-pill.active');
  if (activePill && typeof activePill.scrollIntoView === 'function') {
    const rail = el.handCardPills.getBoundingClientRect();
    const pill = activePill.getBoundingClientRect();
    const jump = currentState?.isPreview && (pill.right < rail.left || pill.left > rail.right);
    const instant = jump || matchMedia('(prefers-reduced-motion: reduce)').matches;
    activePill.scrollIntoView({ behavior: instant ? 'instant' : 'smooth', inline: 'center', block: 'nearest' });
  }
}

// ===== 道具圖片檢視器 ＋ 雙指/滑鼠縮放旋轉 ＋ 5 色觸控畫筆 =====
const pvState = {
  items: [],
  activeIdx: 0,
  blankKey: null,
  color: '#1e1b18',
  strokes: [],
  currentStroke: null,
  drawing: false,
  inkVisible: true,
  mode: 'pan', // 'pan'（移動看圖/縮放旋轉） | 'draw'（畫筆）
  scale: 1,
  rotation: 0,
  tx: 0,
  ty: 0,
  readOnly: false,
  inspectPlayerId: null,
  titleLabel: '',
  pointers: new Map(),
  gestureStart: null,
  spacePanning: false,
};

const pvStageEl = document.getElementById('pv-stage');
const btnPvModePan = document.getElementById('btn-pv-mode-pan');
const btnPvModeDraw = document.getElementById('btn-pv-mode-draw');
const pvDrawBar = document.getElementById('pv-draw-bar');
const btnPvZoomIn = document.getElementById('btn-pv-zoom-in');
const btnPvZoomOut = document.getElementById('btn-pv-zoom-out');
const btnPvRotate = document.getElementById('btn-pv-rotate');
const btnPvResetView = document.getElementById('btn-pv-reset-view');

function applyPvTransform() {
  if (SteleViewer.active) SteleViewer.transform(pvState);
  const { tx, ty, scale, rotation } = pvState;
  el.pvCanvasWrap.style.transform = `translate(${tx}px, ${ty}px) scale(${scale}) rotate(${rotation}deg)`;
}

function resetPvTransform() {
  pvState.scale = 1;
  pvState.rotation = 0;
  pvState.tx = 0;
  pvState.ty = 0;
  applyPvTransform();
}

function setupSteleViewer(card) {
  const state = currentState;
  SteleViewer.open({
    key: [state.roomId, state.startedAt || gmPreviewSessionSeed, card.code].join(':'),
    card, owner: state.myCards.includes(card), preview: state.isPreview,
    transform: pvState, apply: applyPvTransform, reset: resetPvTransform,
    back: closePropViewer, handReturn: solved => setHandReturn(el.btnClosePv, solved),
    sound: playFxSound, vibrate: triggerHaptic,
    submit: async answer => {
      if (state.isPreview) return verifyPreviewAnswer(card.code, answer);
      if (!socket.connected) return {error:'連線中斷，請稍後重試。'};
      return socket.timeout(10000).emitWithAck('game:submitAnswer', {cardCode:card.code, answer});
    },
    celebrate: () => {
      lastSelfSolvedAt = Date.now();
      pendingLightboxCelebrate = { cardCode:card.code, message:'鯨魚廣場的碑文已解讀！' };
      showMinigameVictoryOverlay(card, '拓印上的字跡重現了。', 2100);
    },
  });
}

function setPvMode(mode) {
  pvState.mode = mode;
  pvState.pointers.clear();
  pvState.gestureStart = null;
  pvState.autoPinching = false;
  pvState.drawing = false;
  pvState.currentStroke = null;
  if (btnPvModePan) {
    btnPvModePan.classList.toggle('btn-primary', mode === 'pan');
    btnPvModePan.classList.toggle('btn-ghost', mode !== 'pan');
  }
  if (btnPvModeDraw) {
    btnPvModeDraw.classList.toggle('btn-primary', mode === 'draw');
    btnPvModeDraw.classList.toggle('btn-ghost', mode !== 'draw');
  }
  if (pvDrawBar) {
    pvDrawBar.classList.toggle('hidden', mode !== 'draw');
  }
  if (pvStageEl) {
    pvStageEl.classList.toggle('draw-mode', mode === 'draw');
  }
}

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

// Strokes are immutable once the pointer is released. Reopening a drawing,
// changing rounds or reconnecting starts a new baseline automatically.
let lastInk = null;
const pendingInk = new Map();
const paperKey = state => [state.roomId, state.startedAt, state.me.id].join('/');
function sendDrawing(details, strokes, full = false) {
  const paper = paperKey(currentState);
  if (!socket.connected) {
    pendingInk.set(details.inkKey, { paper, details, strokes: strokes.slice(-250) });
    return;
  }
  const round = [socket.id, paper, details.inkKey].join('/');
  const previous = !full && lastInk?.round === round && lastInk.source === strokes ? lastInk : null;
  const entry = lastInk = { round, source: strokes, saved: strokes.slice(-250), details };
  const packet = { ...details, strokes: entry.saved };
  if (previous) {
    const old = previous.saved;
    // At the cap a single appended line pushes the oldest one off the pad.
    const dropped = old.length === 250 && old[1] === entry.saved[0] ? 1 : 0;
    let keep = dropped;
    while (keep < old.length && old[keep] === entry.saved[keep - dropped]) keep++;
    if (keep || !entry.saved.length) {
      packet.base = old.length;
      packet.keep = keep;
      packet.strokes = entry.saved.slice(keep - dropped);
    }
  }
  socket.timeout(10000).emit('player:syncInk', packet, (err, result) => {
    if (lastInk !== entry) return;
    if (err) {
      lastInk = null;
      if (!socket.connected && !pendingInk.has(details.inkKey)) {
        pendingInk.set(details.inkKey, { paper, details, strokes: entry.saved });
      }
    } else if (result?.reset && !full && currentState && paperKey(currentState) === paper) {
      sendDrawing(details, strokes, true);
    }
  });
}

function savePvStrokes() {
  if (pvState.readOnly) return;
  const key = getInkStorageKey();
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(pvState.strokes));
  } catch {}

  if (currentState && !currentState.isPreview && currentState.status === 'playing' && !(currentState.me && currentState.me.isGM)) {
    const hasImg = pvState.items.length > 0;
    const item = hasImg ? pvState.items[pvState.activeIdx] : null;
    const inkKey = hasImg ? `prop_${item.code || pvState.activeIdx}` : `blank_${pvState.blankKey || 'pad'}`;
    const label = hasImg ? item.label || item.code || '道具圖' : `${pvState.titleLabel || pvState.blankKey || '草稿紙'}`;
    sendDrawing({ inkKey, label, imageUrl: item ? item.url || null : null }, pvState.strokes);
  }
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

function restoreVirtualToolsHome() {
  const modalBody = el.modalPropViewer?.querySelector('.pv-modal-content');
  if (!modalBody) return;
  ['pv-virtual-fib', 'pv-virtual-four-hole', 'pv-virtual-shadow-blocks', 'pv-virtual-minigame'].forEach((id) => {
    const node = document.getElementById(id);
    if (node && node.parentElement !== modalBody) {
      node.classList.add('hidden');
      modalBody.appendChild(node);
    }
  });
}

function setupPvSlide() {
  SteleViewer.close();
  setHandReturn(el.btnClosePv, false);
  restoreVirtualToolsHome();
  const hasItems = pvState.items.length > 0;
  const activeItem = hasItems ? pvState.items[pvState.activeIdx] : null;
  const vTool = activeItem?.virtualTool || null;
  const isVirtualFib = vTool === 'fib-clock';
  const isVirtualFourHole = vTool === 'four-hole-card';
  const isVirtualSB = vTool === 'shadow-blocks';
  const isVirtualMg = vTool === 'minigame';
  if (!isVirtualMg) watchShared(null);
  const isVirtual = isVirtualFib || isVirtualFourHole || isVirtualSB || isVirtualMg;

  const toolbarEl = document.getElementById('pv-toolbar');
  const ruleFooterEl = document.getElementById('pv-rule-footer');
  const virtualFibEl = document.getElementById('pv-virtual-fib');
  const virtualFhcEl = document.getElementById('pv-virtual-four-hole');
  const virtualSbEl = document.getElementById('pv-virtual-shadow-blocks');
  const virtualMgEl = document.getElementById('pv-virtual-minigame');

  disposeView(virtualMgEl);
  const hideToolbar = isVirtual || !!activeItem?.hideToolbar;
  if (toolbarEl) toolbarEl.classList.toggle('hidden', hideToolbar);
  if (ruleFooterEl) {
    if (typeof activeItem?.enterGameIdx === 'number') {
      ruleFooterEl.classList.remove('hidden');
      ruleFooterEl.innerHTML = `<button type="button" class="btn btn-primary btn-full pv-enter-game-btn" onclick="switchPvTab(${activeItem.enterGameIdx})">🕹️ 進入互動挑戰 ▸</button>`;
    } else {
      ruleFooterEl.classList.add('hidden');
      ruleFooterEl.innerHTML = '';
    }
  }
  if (pvStageEl) pvStageEl.classList.toggle('hidden', isVirtual);
  if (virtualFibEl) virtualFibEl.classList.toggle('hidden', !isVirtualFib);
  if (virtualFhcEl) virtualFhcEl.classList.toggle('hidden', !isVirtualFourHole);
  if (virtualSbEl) virtualSbEl.classList.toggle('hidden', !isVirtualSB);
  if (virtualMgEl) virtualMgEl.classList.toggle('hidden', !isVirtualMg);

  if (isVirtualFib) {
    initFibClockTicks();
    renderFibClock();
  } else if (isVirtualFourHole) {
    initFourHoleCard();
  } else if (isVirtualSB) {
    initShadowBlocksTool({
      readOnly: false,
      isPreview: !!(currentState && currentState.isPreview),
      isDebrief: false,
    });
  } else if (isVirtualMg) {
    renderMinigameIntoContainer(virtualMgEl, activeItem.cardCode);
  } else {
    pvState.inkVisible = true;
    el.btnPvToggleInk.textContent = '👁️';
    resetPvTransform();
    if (btnPvModeDraw) btnPvModeDraw.classList.toggle('hidden', pvState.readOnly);

    if (pvState.readOnly) {
      setPvMode('pan');
      pvState.strokes = Array.isArray(activeItem?.strokes) ? activeItem.strokes : [];
      if (activeItem && activeItem.imageUrl) {
        el.pvCanvasWrap.classList.remove('blank-pad');
        el.pvImg.classList.remove('hidden');
        el.pvImg.onload = () => {
          el.pvCanvas.width = el.pvImg.naturalWidth || 900;
          el.pvCanvas.height = el.pvImg.naturalHeight || 650;
          redrawPvCanvas();
        };
        el.pvImg.src = activeItem.imageUrl;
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
    } else {
      setPvMode(hasItems ? 'pan' : 'draw');
      loadPvStrokes();

      if (hasItems) {
        el.pvCanvasWrap.classList.remove('blank-pad');
        el.pvImg.classList.remove('hidden');
        el.pvImg.onload = () => {
          el.pvCanvas.width = el.pvImg.naturalWidth || 900;
          el.pvCanvas.height = el.pvImg.naturalHeight || 650;
          redrawPvCanvas();
        };
        el.pvImg.src = activeItem.url;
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
    }
  }

  if (activeItem?.stele) setupSteleViewer(activeItem.stele);
  if (el.pvTabs) {
    el.pvTabs.classList.toggle('hidden', !!pvState.hideTabs);
    el.pvTabs.innerHTML = pvState.hideTabs
      ? ''
      : pvState.items
          .map(
            (it, idx) =>
              `<button type="button" class="pv-tab-btn ${idx === pvState.activeIdx ? 'active' : ''}" onclick="switchPvTab(${idx})">${escapeHtml(it.label || it.code || `圖 ${idx + 1}`)}</button>`
          )
          .join('');
  }
}

function openPropViewer({ title, items = [], activeIdx = 0, blankKey = null, readOnly = false, inspectPlayerId = null, titleLabel = '', hideTabs = false }) {
  pvState.items = items;
  pvState.activeIdx = activeIdx;
  pvState.blankKey = blankKey;
  pvState.readOnly = !!readOnly;
  pvState.inspectPlayerId = inspectPlayerId;
  pvState.titleLabel = titleLabel;
  pvState.hideTabs = !!hideTabs;
  el.pvTitle.textContent = title || '🖼️ 道具檢視';
  el.modalPropViewer.classList.remove('hidden');
  setupPvSlide();
}

window.switchPvTab = (idx) => {
  pvState.activeIdx = idx;
  setupPvSlide();
};

// 透過中心點逆旋轉與逆縮放，無論任意縮放／旋轉／平移皆精準對齊原圖座標 (0..1)
function getNormalizedCanvasPoint(e) {
  const rect = el.pvCanvasWrap.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = e.clientX - cx;
  const dy = e.clientY - cy;

  const rad = (-pvState.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const ux = (dx * cos - dy * sin) / pvState.scale;
  const uy = (dx * sin + dy * cos) / pvState.scale;

  const baseW = el.pvCanvasWrap.offsetWidth || 1;
  const baseH = el.pvCanvasWrap.offsetHeight || 1;
  const x = Math.max(0, Math.min(1, ux / baseW + 0.5));
  const y = Math.max(0, Math.min(1, uy / baseH + 0.5));
  return [Number(x.toFixed(4)), Number(y.toFixed(4))];
}

function initPvGestureSnapshot() {
  const pts = [...pvState.pointers.values()];
  if (pts.length === 1) {
    pvState.gestureStart = {
      type: 'single',
      x: pts[0].x,
      y: pts[0].y,
      tx: pvState.tx,
      ty: pvState.ty,
    };
  } else if (pts.length >= 2) {
    const [p1, p2] = pts;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const angle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    pvState.gestureStart = {
      type: 'pinch',
      dist,
      angle,
      mx,
      my,
      scale: pvState.scale,
      rotation: pvState.rotation,
      tx: pvState.tx,
      ty: pvState.ty,
    };
  }
}

if (pvStageEl) {
  pvStageEl.addEventListener('contextmenu', (e) => e.preventDefault());

  pvStageEl.addEventListener('pointerdown', (e) => {
    const isRightClickPan = e.pointerType === 'mouse' && e.button === 2;
    const usePan = pvState.mode === 'pan' || isRightClickPan || pvState.spacePanning;

    pvStageEl.setPointerCapture(e.pointerId);
    pvState.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (usePan) {
      pvStageEl.classList.add('panning');
      initPvGestureSnapshot();
      return;
    }

    // 畫筆模式下若偵測到雙指以上觸控，自動暫切為移動／縮放／旋轉模式
    if (pvState.pointers.size >= 2) {
      if (pvState.drawing && pvState.currentStroke && pvState.currentStroke.pts.length <= 8) {
        const idx = pvState.strokes.indexOf(pvState.currentStroke);
        if (idx !== -1) pvState.strokes.splice(idx, 1);
      } else if (pvState.drawing) {
        savePvStrokes();
      }
      pvState.drawing = false;
      pvState.currentStroke = null;
      pvState.autoPinching = true;
      pvStageEl.classList.add('panning');
      initPvGestureSnapshot();
      redrawPvCanvas();
      return;
    }

    if (pvState.autoPinching) return;

    // 單指畫筆模式
    if (!pvState.inkVisible) {
      pvState.inkVisible = true;
      el.btnPvToggleInk.textContent = '👁️';
    }
    pvState.drawing = true;
    pvState.currentStroke = { color: pvState.color, pts: [getNormalizedCanvasPoint(e)] };
    pvState.strokes.push(pvState.currentStroke);
    redrawPvCanvas();
  });

  pvStageEl.addEventListener('pointermove', (e) => {
    if (pvState.pointers.has(e.pointerId)) {
      pvState.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const isPanningNow = pvState.mode === 'pan' || pvState.spacePanning || pvState.autoPinching || pvState.pointers.size >= 2;
    if (isPanningNow && pvState.gestureStart) {
      const pts = [...pvState.pointers.values()];
      const gs = pvState.gestureStart;
      if (pts.length === 1 && gs.type === 'single') {
        pvState.tx = gs.tx + (pts[0].x - gs.x);
        pvState.ty = gs.ty + (pts[0].y - gs.y);
        applyPvTransform();
      } else if (pts.length >= 2 && gs.type === 'pinch') {
        const [p1, p2] = pts;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
        const angle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        pvState.scale = Math.max(0.5, Math.min(4.5, gs.scale * (dist / gs.dist)));
        pvState.rotation = gs.rotation + (angle - gs.angle);
        if (SteleViewer.active) SteleViewer.anchorPinch(gs, mx, my, pvState);
        else {
          pvState.tx = gs.tx + (mx - gs.mx);
          pvState.ty = gs.ty + (my - gs.my);
        }
        applyPvTransform();
      }
      return;
    }

    if (!pvState.drawing || !pvState.currentStroke) return;
    pvState.currentStroke.pts.push(getNormalizedCanvasPoint(e));
    redrawPvCanvas();
  });

  const endPvInteraction = (e) => {
    if (pvState.pointers.has(e.pointerId)) {
      pvState.pointers.delete(e.pointerId);
      if (pvState.pointers.size === 0) {
        pvState.gestureStart = null;
        pvState.autoPinching = false;
        pvStageEl.classList.remove('panning');
      } else if (pvState.mode === 'pan' || pvState.spacePanning || pvState.autoPinching) {
        initPvGestureSnapshot();
      }
    }
    if (pvState.drawing) {
      pvState.drawing = false;
      pvState.currentStroke = null;
      savePvStrokes();
    }
  };

  pvStageEl.addEventListener('pointerup', endPvInteraction);
  pvStageEl.addEventListener('pointercancel', endPvInteraction);

  // 滑鼠滾輪縮放
  pvStageEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      pvState.scale = Math.max(0.5, Math.min(4.5, Number((pvState.scale * factor).toFixed(3))));
      applyPvTransform();
    },
    { passive: false }
  );
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !el.modalPropViewer.classList.contains('hidden')) {
    pvState.spacePanning = true;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') pvState.spacePanning = false;
});

if (btnPvModePan) btnPvModePan.addEventListener('click', () => setPvMode('pan'));
if (btnPvModeDraw) btnPvModeDraw.addEventListener('click', () => setPvMode('draw'));
if (btnPvZoomIn) {
  btnPvZoomIn.addEventListener('click', () => {
    pvState.scale = Math.min(4.5, Number((pvState.scale * 1.25).toFixed(3)));
    applyPvTransform();
  });
}
if (btnPvZoomOut) {
  btnPvZoomOut.addEventListener('click', () => {
    pvState.scale = Math.max(0.5, Number((pvState.scale / 1.25).toFixed(3)));
    applyPvTransform();
  });
}
if (btnPvRotate) {
  btnPvRotate.addEventListener('click', () => {
    pvState.rotation = Math.round(pvState.rotation / 90) * 90 + 90;
    applyPvTransform();
  });
}
if (btnPvResetView) {
  btnPvResetView.addEventListener('click', resetPvTransform);
}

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
  el.btnPvToggleInk.textContent = pvState.inkVisible ? '👁️' : '🙈';
  redrawPvCanvas();
});

let pendingLightboxCelebrate = null;

function handIcon() {
  return `<svg class="mg-hand-icon" viewBox="0 0 36 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
    <rect x="5" y="8" width="14" height="20" rx="2.3" transform="rotate(-20 12 18)" fill="var(--card-paper)"/>
    <rect x="17" y="8" width="14" height="20" rx="2.3" transform="rotate(20 24 18)" fill="var(--card-paper)"/>
    <rect x="10.5" y="3.5" width="15" height="22" rx="2.4" fill="var(--card-paper)"/>
    <path d="m18 9-3.6 5.5L18 20l3.6-5.5Z" fill="currentColor" stroke="none"/>
  </svg>`;
}

// Retain the viewer's original close handler and hit area when admiring a solved puzzle.
function setHandReturn(button, solved) {
  if (button.classList.contains('mg-hand-return') === !!solved) return;
  button.classList.toggle('mg-hand-return', !!solved);
  button.innerHTML = solved ? handIcon() : '✕';
  button.setAttribute('aria-label', solved ? '返回手牌' : '關閉');
  button.title = solved ? '返回手牌' : '關閉';
  if (button === el.btnClosePv) {
    el.pvTitle.textContent = el.pvTitle.textContent.replace(solved ? /^🕹️ /u : /^🏆 /u, solved ? '🏆 ' : '🕹️ ');
  }
}

function closePropViewer() {
  watchShared(null);
  SteleViewer.close();
  disposeView(document.getElementById('pv-virtual-minigame'));
  clearMinigameVictoryOverlay();
  setHandReturn(el.btnClosePv, false);
  if (el.modalPropViewer) el.modalPropViewer.classList.add('hidden');
  if (pendingLightboxCelebrate) {
    const celeb = pendingLightboxCelebrate;
    pendingLightboxCelebrate = null;
    if (currentState) renderMyCards(currentState);
    if (AtlasHand.celebrate(el.myCardsContainer, celeb.cardCode)) return;
    playFxSound('correct');
    triggerHaptic([40, 30, 80]);
    triggerScreenFlash('success');
    launchConfetti({ count: 75, waves: 1 });
    const activeCardEl = el.myCardsContainer && el.myCardsContainer.querySelector('.fairytale-card, .detective-card');
    if (activeCardEl) triggerAnim(activeCardEl, 'anim-unlock');
    showToast(celeb.message || '🎉 任務達成！', 'success');
  }
}

el.btnClosePv.addEventListener('click', closePropViewer);
el.modalPropViewer.querySelector('.modal-backdrop').addEventListener('click', closePropViewer);

// ===== 費氏時鐘互動模擬器（手撥傳統圓形時鐘 → 即時顯示 5 格費氏正方形顏色） =====
const fibModal = document.getElementById('modal-fib-clock');
const fibSvg = document.getElementById('fib-analog-svg');
const fibHourHand = document.getElementById('fib-hour-hand');
const fibMinHand = document.getElementById('fib-min-hand');
const fibMinKnob = document.getElementById('fib-min-knob');
const fibDigital = document.getElementById('fib-digital-time');
const fibBoard = document.getElementById('fib-squares-board');
const fibState = {
  totalMins: 720, // 0..719 (720 = 12:00)
  dragging: false,
  lastAngle: 0,
};

function initFibClockTicks() {
  const ticksGroup = document.getElementById('fib-clock-ticks');
  if (!ticksGroup || ticksGroup.childElementCount > 0) return;
  let html = '';
  for (let i = 1; i <= 12; i++) {
    const deg = i * 30 - 90;
    const rad = (deg * Math.PI) / 180;
    const x1 = 120 + Math.cos(rad) * 95;
    const y1 = 120 + Math.sin(rad) * 95;
    const x2 = 120 + Math.cos(rad) * 104;
    const y2 = 120 + Math.sin(rad) * 104;
    const nx = 120 + Math.cos(rad) * 82;
    const ny = 120 + Math.sin(rad) * 82;
    html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="fib-tick-line" />`;
    html += `<text x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" class="fib-tick-num">${i}</text>`;
  }
  ticksGroup.innerHTML = html;
}

// 將 0..12 拆解為費氏權重 [1, 1, 2, 3, 5] 的 5 位元旗標（由大到小貪婪拆解）
function decomposeFib(val) {
  const weights = [1, 1, 2, 3, 5];
  const flags = [false, false, false, false, false];
  let rem = val;
  for (let i = 4; i >= 0; i--) {
    if (rem >= weights[i]) {
      flags[i] = true;
      rem -= weights[i];
    }
  }
  return flags;
}

function renderFibClock() {
  const norm = ((Math.round(fibState.totalMins / 5) * 5) % 720 + 720) % 720;
  const hRaw = Math.floor(norm / 60);
  const hour = hRaw === 0 ? 12 : hRaw;
  const minute = norm % 60;

  // 更新指針角度
  const minDeg = minute * 6 - 90;
  const hourDeg = ((hour % 12) + minute / 60) * 30 - 90;
  const minRad = (minDeg * Math.PI) / 180;
  const hourRad = (hourDeg * Math.PI) / 180;

  const mx = 120 + Math.cos(minRad) * 76;
  const my = 120 + Math.sin(minRad) * 76;
  const hx = 120 + Math.cos(hourRad) * 52;
  const hy = 120 + Math.sin(hourRad) * 52;

  if (fibMinHand) {
    fibMinHand.setAttribute('x2', mx.toFixed(1));
    fibMinHand.setAttribute('y2', my.toFixed(1));
  }
  if (fibMinKnob) {
    fibMinKnob.setAttribute('cx', mx.toFixed(1));
    fibMinKnob.setAttribute('cy', my.toFixed(1));
  }
  if (fibHourHand) {
    fibHourHand.setAttribute('x2', hx.toFixed(1));
    fibHourHand.setAttribute('y2', hy.toFixed(1));
  }
  if (fibDigital) {
    fibDigital.textContent = `${hour}:${String(minute).padStart(2, '0')}`;
  }

  // 更新 5 格費氏正方形顏色：紅=時、綠=分(÷5)、藍=時+分、白=無
  if (fibBoard) {
    const hFlags = decomposeFib(hour);
    const mFlags = decomposeFib(minute / 5);
    fibBoard.querySelectorAll('.fib-sq').forEach((sq) => {
      const idx = Number(sq.dataset.idx);
      const isH = hFlags[idx];
      const isM = mFlags[idx];
      sq.classList.remove('c-white', 'c-red', 'c-green', 'c-blue');
      if (isH && isM) sq.classList.add('c-blue');
      else if (isH) sq.classList.add('c-red');
      else if (isM) sq.classList.add('c-green');
      else sq.classList.add('c-white');
    });
  }
}

window.openFibClockModal = () => {
  if (!fibModal) return;
  initFibClockTicks();
  fibModal.classList.remove('hidden');
  renderFibClock();
};

function getSvgClockAngle(e) {
  const rect = fibSvg.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  return deg;
}

if (fibSvg) {
  fibSvg.addEventListener('pointerdown', (e) => {
    fibSvg.setPointerCapture(e.pointerId);
    fibState.dragging = true;
    const angle = getSvgClockAngle(e);
    fibState.lastAngle = angle;
    // 點擊鐘面直接將分針吸附到該 5 分鐘位置
    const snappedMin = Math.round(angle / 30) * 5;
    const currentHourBlock = Math.floor((((fibState.totalMins % 720) + 720) % 720) / 60) * 60;
    fibState.totalMins = currentHourBlock + (snappedMin % 60);
    renderFibClock();
  });

  fibSvg.addEventListener('pointermove', (e) => {
    if (!fibState.dragging) return;
    const angle = getSvgClockAngle(e);
    let delta = angle - fibState.lastAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    fibState.lastAngle = angle;
    // 每 6 度 = 1 分鐘，連續轉動自動跨越小時
    fibState.totalMins = ((fibState.totalMins + delta / 6) % 720 + 720) % 720;
    renderFibClock();
  });

  const endFibDrag = () => {
    if (!fibState.dragging) return;
    fibState.dragging = false;
    fibState.totalMins = ((Math.round(fibState.totalMins / 5) * 5) % 720 + 720) % 720;
    renderFibClock();
  };
  fibSvg.addEventListener('pointerup', endFibDrag);
  fibSvg.addEventListener('pointercancel', endFibDrag);
}

document.getElementById('btn-fib-minus')?.addEventListener('click', () => {
  fibState.totalMins = ((Math.round(fibState.totalMins / 5) * 5 - 5) % 720 + 720) % 720;
  renderFibClock();
});
document.getElementById('btn-fib-plus')?.addEventListener('click', () => {
  fibState.totalMins = ((Math.round(fibState.totalMins / 5) * 5 + 5) % 720 + 720) % 720;
  renderFibClock();
});
document.getElementById('btn-close-fib')?.addEventListener('click', () => fibModal?.classList.add('hidden'));
fibModal?.querySelector('.modal-backdrop')?.addEventListener('click', () => fibModal.classList.add('hidden'));

// ===== 冰雪女王 25 字可旋轉四洞卡虛擬道具 =====
const FHC_CHARS = [
  '保', '鄉', '？', '猜', '所',
  '始', '寺', '？', '從', '密',
  '參', '字', '妻', '大', '這',
  '玲', '造', '開', '出', '奈',
  '山', '害', '兩', '為', '馬',
];
const FHC_HOLES = new Set([5, 8, 14, 17]); // (1,0), (1,3), (2,4), (3,2)
let fhcAngle = 0;
let fhcDragging = false;
let fhcLastPointerAngle = 0;

function renderFourHoleAngle(showRaw = false) {
  const maskEl = document.getElementById('fhc-mask-overlay');
  const badgeEl = document.getElementById('fhc-angle-badge');
  if (maskEl) maskEl.style.transform = `rotate(${fhcAngle}deg)`;
  if (badgeEl) {
    const displayDeg = showRaw ? Math.round(fhcAngle) : Math.round(fhcAngle / 90) * 90;
    badgeEl.textContent = `${((displayDeg % 360) + 360) % 360}°`;
  }
}

function getFhcPointerAngle(stageEl, e) {
  const rect = stageEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  return (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
}

function initFourHoleCard() {
  const charGrid = document.getElementById('fhc-char-grid');
  const maskEl = document.getElementById('fhc-mask-overlay');
  const stageEl = document.querySelector('.fhc-stage');

  if (charGrid && charGrid.childElementCount === 0) {
    charGrid.innerHTML = FHC_CHARS.map((ch) => `<div class="fhc-char-cell">${escapeHtml(ch)}</div>`).join('');
  }
  if (maskEl && maskEl.childElementCount === 0) {
    maskEl.innerHTML = Array.from({ length: 25 }, (_, i) =>
      `<div class="fhc-mask-cell ${FHC_HOLES.has(i) ? 'hole' : ''}"></div>`
    ).join('');
  }

  if (stageEl && !stageEl.dataset.dragBound) {
    stageEl.dataset.dragBound = '1';
    stageEl.addEventListener('pointerdown', (e) => {
      stageEl.setPointerCapture(e.pointerId);
      fhcDragging = true;
      fhcLastPointerAngle = getFhcPointerAngle(stageEl, e);
      document.getElementById('fhc-mask-overlay')?.classList.add('dragging');
    });

    stageEl.addEventListener('pointermove', (e) => {
      if (!fhcDragging) return;
      const curAngle = getFhcPointerAngle(stageEl, e);
      let delta = curAngle - fhcLastPointerAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      fhcLastPointerAngle = curAngle;
      fhcAngle += delta;
      renderFourHoleAngle(true);
    });

    const endFhcDrag = () => {
      if (!fhcDragging) return;
      fhcDragging = false;
      document.getElementById('fhc-mask-overlay')?.classList.remove('dragging');
      // 放開後自動平滑磁吸對齊最接近的 90° 倍數
      fhcAngle = Math.round(fhcAngle / 90) * 90;
      renderFourHoleAngle(false);
    };
    stageEl.addEventListener('pointerup', endFhcDrag);
    stageEl.addEventListener('pointercancel', endFhcDrag);
  }

  fhcAngle = 0;
  renderFourHoleAngle();
}

document.getElementById('btn-fhc-cw')?.addEventListener('click', () => {
  fhcAngle += 90;
  renderFourHoleAngle();
});
document.getElementById('btn-fhc-ccw')?.addEventListener('click', () => {
  fhcAngle -= 90;
  renderFourHoleAngle();
});

// ===== 國王 5 種幾何圖案按鈕作答（A、B、C 三個位置） =====
const SHAPE_DEFS = [
  { key: '圈', symbol: '○', label: '圓形' },
  { key: '角', symbol: '△', label: '三角形' },
  { key: '方', symbol: '□', label: '正方形' },
  { key: '五', symbol: '⬠', label: '五邊形' },
  { key: '六', symbol: '⬡', label: '六邊形' },
];
const shapeSeqSelection = {};

function getShapeSeq(code) {
  if (!shapeSeqSelection[code]) shapeSeqSelection[code] = [];
  return shapeSeqSelection[code];
}

function buildShapeSeqHtml(code) {
  const seq = getShapeSeq(code);
  const labels = ['A', 'B', 'C'];
  const slotsHtml = labels
    .map((lb, idx) => {
      const def = SHAPE_DEFS.find((d) => d.key === seq[idx]);
      return `<div class="shape-slot"><span class="shape-slot-label">${lb}</span><span>${def ? def.symbol : '？'}</span></div>`;
    })
    .join('');

  const paletteHtml = SHAPE_DEFS.map(
    (d) =>
      `<button type="button" class="shape-btn" title="${d.label}" onclick="pickShapeSeq('${escapeHtml(code)}', '${d.key}')">${d.symbol}</button>`
  ).join('');

  return `
    <div class="shape-seq-wrap" id="shape-seq-${escapeHtml(code)}">
      <div class="shape-slots-row">
        <div class="shape-slots">${slotsHtml}</div>
        <button type="button" class="btn btn-ghost btn-xs" onclick="backspaceShapeSeq('${escapeHtml(code)}')" title="退回">⌫</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="submitShapeSeqAnswer('${escapeHtml(code)}')">🔓 解鎖</button>
      </div>
      <div class="shape-palette">${paletteHtml}</div>
      <div id="inline-fb-${escapeHtml(code)}" class="answer-feedback hidden"></div>
    </div>`;
}

function refreshShapeSeqSlots(code) {
  const wrap = document.getElementById(`shape-seq-${code}`);
  if (!wrap) return;
  const seq = getShapeSeq(code);
  const labels = ['A', 'B', 'C'];
  const slotsEl = wrap.querySelector('.shape-slots');
  if (slotsEl) {
    slotsEl.innerHTML = labels
      .map((lb, idx) => {
        const def = SHAPE_DEFS.find((d) => d.key === seq[idx]);
        return `<div class="shape-slot"><span class="shape-slot-label">${lb}</span><span>${def ? def.symbol : '？'}</span></div>`;
      })
      .join('');
  }
}

window.pickShapeSeq = (code, key) => {
  const seq = getShapeSeq(code);
  if (seq.length >= 3) seq.shift();
  seq.push(key);
  refreshShapeSeqSlots(code);
};

window.backspaceShapeSeq = (code) => {
  const seq = getShapeSeq(code);
  if (seq.length > 0) seq.pop();
  refreshShapeSeqSlots(code);
};

window.submitShapeSeqAnswer = (cardCode) => {
  const seq = getShapeSeq(cardCode);
  const fbEl = document.getElementById(`inline-fb-${cardCode}`);
  if (seq.length < 3) {
    if (fbEl) {
      fbEl.textContent = '請依序點選 A、B、C 三個圖案';
      fbEl.className = 'answer-feedback error';
      fbEl.classList.remove('hidden');
    }
    return;
  }
  const answer = seq.join('');

  if (currentState && currentState.isPreview) {
    const res = verifyPreviewAnswer(cardCode, answer);
    if (res?.correct) {
      showToast(`🎉 ${cardCode} 預覽解鎖成功！`, 'success');
    } else if (fbEl) {
      fbEl.textContent = res?.message || '圖案組合不正確';
      fbEl.className = 'answer-feedback error';
      fbEl.classList.remove('hidden');
    }
    return;
  }

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      if (fbEl) {
        fbEl.textContent = res.error;
        fbEl.className = 'answer-feedback error';
        fbEl.classList.remove('hidden');
      }
      return;
    }
    if (res.correct) {
      showToast(`🎉 ${cardCode} 解鎖成功！`, 'success');
    } else if (fbEl) {
      fbEl.textContent = res.message || `「${answer}」不正確，請再試試`;
      fbEl.className = 'answer-feedback error';
      fbEl.classList.remove('hidden');
    }
  });
};

// ===== 物理慣性無限循環時間滾輪（手機觸控甩動慣性 ＋ 電腦滑鼠滾輪／拖曳／▲▼ 按鈕） =====
const timeWheelSelection = {};
const TW_ITEM_H = 30;

function getTimeWheelValue(code, minuteStep = 1) {
  if (!timeWheelSelection[code]) {
    timeWheelSelection[code] = { h: 12, m: 0, step: minuteStep };
  }
  timeWheelSelection[code].step = minuteStep;
  return timeWheelSelection[code];
}

function getMinuteValues(step) {
  const s = Math.max(1, Number(step) || 1);
  const arr = [];
  for (let m = 0; m < 60; m += s) arr.push(m);
  return arr;
}

function buildTimeWheelHtml(code, minuteStep = 1) {
  const sel = getTimeWheelValue(code, minuteStep);
  const hours = Array.from({ length: 12 }, (_, i) => i + 1);
  const mins = getMinuteValues(minuteStep);
  const tripleHours = [...hours, ...hours, ...hours];
  const tripleMins = [...mins, ...mins, ...mins];

  return `
    <div class="time-wheel-wrap compact" data-wheel-code="${escapeHtml(code)}" data-minute-step="${minuteStep}">
      <div class="tw-compact-row">
        <div class="tw-wheel-picker">
          <div class="tw-viewport" data-part="h" data-code="${escapeHtml(code)}" data-step="1" title="滑動、滾輪或點擊上下方數字調整">
            <div class="tw-center-band"></div>
            <div class="tw-track">
              ${tripleHours.map((h) => `<div class="tw-item" data-val="${h}">${String(h).padStart(2, '0')}</div>`).join('')}
            </div>
          </div>
          <span class="tw-colon">:</span>
          <div class="tw-viewport" data-part="m" data-code="${escapeHtml(code)}" data-step="${minuteStep}" title="滑動、滾輪或點擊上下方數字調整">
            <div class="tw-center-band"></div>
            <div class="tw-track">
              ${tripleMins.map((m) => `<div class="tw-item" data-val="${m}">${String(m).padStart(2, '0')}</div>`).join('')}
            </div>
          </div>
        </div>
        <button type="button" class="btn btn-primary tw-compact-submit" onclick="submitTimeWheelAnswer('${escapeHtml(code)}')"><span>🔓</span><span>送出</span></button>
      </div>
      <div id="inline-fb-${escapeHtml(code)}" class="answer-feedback hidden"></div>
    </div>`;
}

function bindTimeWheelsInContainer(container) {
  if (!container) return;
  container.querySelectorAll('.time-wheel-wrap').forEach((wrap) => {
    const code = wrap.dataset.wheelCode;
    const controllers = {};

    wrap.querySelectorAll('.tw-viewport').forEach((vp) => {
      const part = vp.dataset.part;
      const step = Number(vp.dataset.step) || 1;
      const values = part === 'h' ? Array.from({ length: 12 }, (_, i) => i + 1) : getMinuteValues(step);
      const count = values.length;
      const cycleH = count * TW_ITEM_H;
      const track = vp.querySelector('.tw-track');
      const items = [...track.querySelectorAll('.tw-item')];
      const sel = getTimeWheelValue(code, part === 'm' ? step : timeWheelSelection[code]?.step || 1);

      let initialIdx = values.indexOf(sel[part]);
      if (initialIdx < 0) initialIdx = 0;

      let offset = initialIdx * TW_ITEM_H;
      let velocity = 0;
      let rafId = null;
      let targetOffset = null;
      let dragging = false;
      let startY = 0;
      let movedPx = 0;
      let lastY = 0;
      let lastTime = 0;

      const wrapOffset = (val) => ((val % cycleH) + cycleH) % cycleH;

      const renderTrack = () => {
        const w = wrapOffset(offset);
        // 永遠停在中間組（第 2 組），上下各保留完整一組緩衝，無線循環完全不斷裂
        const translateY = TW_ITEM_H - (w + cycleH);
        track.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;

        const activeIdx = Math.round(w / TW_ITEM_H) % count;
        timeWheelSelection[code][part] = values[activeIdx];
        const centerGlobalIdx = count + activeIdx;
        items.forEach((it, i) => it.classList.toggle('active', i === centerGlobalIdx));
      };

      const stopAnim = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        targetOffset = null;
      };

      const animateToNearest = () => {
        const nearest = Math.round(offset / TW_ITEM_H) * TW_ITEM_H;
        targetOffset = nearest;
        const stepSnap = () => {
          if (targetOffset === null) return;
          const diff = targetOffset - offset;
          if (Math.abs(diff) < 0.4) {
            offset = wrapOffset(targetOffset);
            targetOffset = null;
            rafId = null;
            renderTrack();
            return;
          }
          offset += diff * 0.24;
          renderTrack();
          rafId = requestAnimationFrame(stepSnap);
        };
        rafId = requestAnimationFrame(stepSnap);
      };

      const startInertia = () => {
        let prevTs = performance.now();
        const tick = (ts) => {
          const dt = Math.min(32, Math.max(8, ts - prevTs));
          prevTs = ts;
          offset += velocity * dt;
          velocity *= Math.pow(0.92, dt / 16);
          renderTrack();
          if (Math.abs(velocity) < 0.05) {
            velocity = 0;
            animateToNearest();
            return;
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      };

      const stepBy = (deltaSteps) => {
        const base = targetOffset !== null ? targetOffset : Math.round(offset / TW_ITEM_H) * TW_ITEM_H;
        stopAnim();
        targetOffset = base + deltaSteps * TW_ITEM_H;
        const stepSmooth = () => {
          if (targetOffset === null) return;
          const diff = targetOffset - offset;
          if (Math.abs(diff) < 0.4) {
            offset = wrapOffset(targetOffset);
            targetOffset = null;
            rafId = null;
            renderTrack();
            return;
          }
          offset += diff * 0.28;
          renderTrack();
          rafId = requestAnimationFrame(stepSmooth);
        };
        rafId = requestAnimationFrame(stepSmooth);
      };

      // 手指與滑鼠左鍵拖曳（皆具物理甩動慣性）
      vp.addEventListener('pointerdown', (e) => {
        vp.setPointerCapture(e.pointerId);
        stopAnim();
        dragging = true;
        velocity = 0;
        startY = e.clientY;
        movedPx = 0;
        lastY = e.clientY;
        lastTime = performance.now();
      });

      vp.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const now = performance.now();
        const dy = lastY - e.clientY;
        movedPx = Math.max(movedPx, Math.abs(e.clientY - startY));
        const dt = Math.max(1, now - lastTime);
        offset += dy;
        // 指數平滑速度估計，讓甩動手感自然不暴衝
        const instantV = dy / dt;
        velocity = velocity * 0.55 + instantV * 0.45;
        lastY = e.clientY;
        lastTime = now;
        renderTrack();
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        // 若幾乎沒拖曳（純點擊上下方數字），則直接跳一格
        if (movedPx < 5 && e && typeof e.clientY === 'number') {
          const rect = vp.getBoundingClientRect();
          const relY = e.clientY - rect.top;
          if (relY < rect.height * 0.36) {
            stepBy(-1);
            return;
          }
          if (relY > rect.height * 0.64) {
            stepBy(1);
            return;
          }
        }
        const idleMs = performance.now() - lastTime;
        if (idleMs > 90 || Math.abs(velocity) < 0.08) {
          velocity = 0;
          animateToNearest();
        } else {
          velocity = Math.max(-2.6, Math.min(2.6, velocity));
          startInertia();
        }
      };

      vp.addEventListener('pointerup', endDrag);
      vp.addEventListener('pointercancel', endDrag);

      // 滑鼠滾輪精準逐格跳轉並帶平滑動畫
      vp.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const dir = e.deltaY > 0 ? 1 : -1;
          stepBy(dir);
        },
        { passive: false }
      );

      controllers[part] = { stepBy };
      renderTrack();
    });

    // 上下 ▲▼ 箭頭微調按鈕
    wrap.querySelectorAll('.tw-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const part = btn.dataset.stepPart;
        const dir = Number(btn.dataset.stepDir) || 1;
        controllers[part]?.stepBy(dir);
      });
    });
  });
}

window.submitTimeWheelAnswer = (cardCode) => {
  const sel = getTimeWheelValue(cardCode);
  const answer = `${sel.h}:${String(sel.m).padStart(2, '0')}`;
  const fbEl = document.getElementById(`inline-fb-${cardCode}`);

  if (currentState && currentState.isPreview) {
    const res = verifyPreviewAnswer(cardCode, answer);
    if (res?.correct) {
      triggerPlayerSolveFx(cardCode);
      showToast(`🎉 ${cardCode} 預覽解鎖成功！`, 'success');
    } else {
      triggerPlayerWrongFx(res?.message || `「${answer}」不正確`);
      if (fbEl) {
        fbEl.textContent = res?.message || '答案不正確';
        fbEl.className = 'answer-feedback error';
        fbEl.classList.remove('hidden');
      }
    }
    return;
  }

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      triggerPlayerWrongFx(res.error);
      if (fbEl) {
        fbEl.textContent = res.error;
        fbEl.className = 'answer-feedback error';
        fbEl.classList.remove('hidden');
      }
      return;
    }
    if (res.correct) {
      triggerPlayerSolveFx(cardCode);
      showToast(`🎉 ${cardCode} 解鎖成功！`, 'success');
    } else {
      triggerPlayerWrongFx(res.message || `「${answer}」不正確，請再試試`);
      if (fbEl) {
        fbEl.textContent = res.message || `「${answer}」不正確，請再試試`;
        fbEl.className = 'answer-feedback error';
        fbEl.classList.remove('hidden');
      }
    }
  });
};

if (el.answerForm) {
  el.answerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const cardCode = el.selectAnswerCode ? el.selectAnswerCode.value : '';
    const answer = el.inputAnswer ? el.inputAnswer.value.trim() : '';
    if (!cardCode || !answer) return;

    socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
      if (res.error) {
        showAnswerFeedback(res.error, 'error');
        triggerAnim(el.inputAnswer, 'anim-shake');
        triggerPlayerWrongFx(res.error);
        return;
      }
      if (res.correct) {
        showAnswerFeedback(`🎉 太棒了！${cardCode} 解題成功！`, 'success');
        triggerAnim(el.answerBox, 'anim-unlock');
        triggerPlayerSolveFx(cardCode);
        if (el.inputAnswer) el.inputAnswer.value = '';
      } else {
        showAnswerFeedback(res.message || '答案不正確，請再試試！', 'error');
        triggerAnim(el.inputAnswer, 'anim-shake');
        triggerPlayerWrongFx(res.message || '答案不正確，請再試試！');
      }
    });
  });
}

function showAnswerFeedback(text, type) {
  if (!el.answerFeedback) return;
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
  if (views.game) views.game.dataset.mobileTab = tab;
  document.querySelectorAll('.mnav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mobileTab === tab);
  });

  if (tab === 'overview') {
    if (typeof window.openOverviewModal === 'function') window.openOverviewModal();
  } else if (tab === 'interact') {
    const activeSide = document.querySelector('.tab-btn.active')?.dataset.tab;
    if (!activeSide || activeSide === 'overview') {
      activateSideTab('chat');
    }
    if (currentState) {
      lastSeenChatCount = (currentState.chat || []).length;
    }
    if (el.mnavDotChat) el.mnavDotChat.classList.add('hidden');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let lastSeenFeedCount = null;

window.openOverviewModal = () => {
  const modal = document.getElementById('modal-overview');
  if (modal) modal.classList.remove('hidden');
  if (currentState) {
    renderOverview(currentState);
    lastSeenFeedCount = (currentState.chat || []).filter((m) => m.type === 'system' || m.type === 'gm').length;
  }
  document.getElementById('top-overview-dot')?.classList.add('hidden');
};

window.closeOverviewModal = () => {
  const modal = document.getElementById('modal-overview');
  if (modal) modal.classList.add('hidden');
};

document.getElementById('btn-open-overview')?.addEventListener('click', () => window.openOverviewModal());
document.getElementById('btn-close-overview')?.addEventListener('click', () => window.closeOverviewModal());
document.querySelector('#modal-overview .modal-backdrop')?.addEventListener('click', () => window.closeOverviewModal());

document.querySelectorAll('.ov-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.ovTab;
    document.querySelectorAll('.ov-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.getElementById('ov-pane-grid')?.classList.toggle('hidden', tab !== 'grid');
    document.getElementById('ov-pane-feed')?.classList.toggle('hidden', tab !== 'feed');
  });
});

document.querySelectorAll('.mnav-btn').forEach((btn) => {
  btn.addEventListener('click', () => setMobileTab(btn.dataset.mobileTab));
});

let mgVictoryTimer = null;
let pvVictoryTimer = null;

function clearMinigameVictoryOverlay() {
  if (mgVictoryTimer) {
    clearTimeout(mgVictoryTimer);
    mgVictoryTimer = null;
  }
  if (pvVictoryTimer) {
    clearTimeout(pvVictoryTimer);
    pvVictoryTimer = null;
  }
  const existing = el.puzzleMinigameSlot && el.puzzleMinigameSlot.querySelector('.mg-victory-overlay');
  if (existing) existing.remove();
  const pvExisting = el.modalPropViewer && el.modalPropViewer.querySelector('.mg-victory-overlay');
  if (pvExisting) pvExisting.remove();
}

function completionDelay(card, fallback) {
  const st=card?.minigameState;
  if (card?.minigame === 'symbol-lock') return 1870;
  if (card?.minigame === 'curtain-call') return 3200;
  if (card?.minigame === 'star-chart') return 1150;
  if (card?.minigame === 'backpack-pack') return 1400;
  if (['blind-maze', 'rune-fifteen'].includes(card?.minigame)) return 1050;
  if (card?.minigame === 'bridge-path') return 2150;
  if (card?.minigame === 'dorm-assign') return 1580;
  if (card?.minigame === 'river-crossing') return 1250;
  if (card?.minigame === 'dial-lock' || card?.minigame === 'chemistry-lab') return 1550;
  if (card?.minigame === 'prism-relay') return 1550;
  if (card?.minigame === 'hanoi-tower') return 1950;
  if (card?.minigame === 'laser-array' && window.MinigameUI) return window.MinigameUI.laserTravelMs(st?.lastTrace) + 500;
  if(['magnet-twins','portal-box','deep-dive','balance-scale','twin-lift','twin-screw','duck-home'].includes(card?.minigame))return 1150;
  if(card?.minigame==='forbidden-alchemy'&&st?.ticks)return st.ticks*430+320;
  if(card?.minigame==='silent-symphony'&&st?.plans?.B?.line)
    return [...st.plans.B.line].reduce((ms,n)=>ms+300*(Number(n)+1),320);
  return fallback;
}
function mountVictoryCard(host, card, message, viewer) {
  const ov = document.createElement('div');
  ov.className = viewer ? 'mg-victory-overlay mg-victory-overlay-pv' : 'mg-victory-overlay';
  if (card.minigame === 'laser-array') ov.classList.add('laser-victory');
  const coin = card.minigame === 'balance-scale' && host.querySelector('.mg-scale-found .mg-coin-metal');
  ov.innerHTML = `
    <div class="mg-victory-card" role="dialog" aria-label="任務達成">
      <div class="mg-victory-ribbon">✦ 任務達成 ✦</div>
      <h4 class="mg-victory-title">${coin ? '找到假幣！' : escapeHtml(card.title || '機關破解')}</h4>
      <p class="mg-victory-msg">${escapeHtml(message || '恭喜順利破解機關！')}</p>
      <div class="mg-victory-actions">
        <button type="button" class="btn btn-primary mg-victory-back">${handIcon()}返回手牌</button>
        <button type="button" class="mg-victory-stay">${isSteleMission(card) ? '欣賞碑文' : '欣賞機關'}</button>
      </div>
    </div>`;
  if (coin) ov.querySelector('.mg-victory-title').before(coin.cloneNode(true));
  const back = ov.querySelector('.mg-victory-back');
  if (studioTrial?.side) {
    back.textContent = '返回工作室';
    back.onclick = () => parent.StudioTrials.close();
  } else back.onclick = viewer ? closePropViewer : closePuzzleModal;
  ov.querySelector('.mg-victory-stay').onclick = () => {
    ov.remove();
    if (studioTrial?.side) return host.querySelector('button:enabled')?.focus({preventScroll:true});
    const close = viewer ? el.btnClosePv : el.btnClosePuzzle;
    setHandReturn(close, true);
    close.focus({ preventScroll: true });
  };
  host.appendChild(ov);
  back.focus({ preventScroll: true });
}

function showMinigameVictoryOverlay(card, message, delayMsOverride) {
  if (pvVictoryTimer) {
    clearTimeout(pvVictoryTimer);
    pvVictoryTimer = null;
  }
  const prevOv = el.modalPropViewer && el.modalPropViewer.querySelector('.mg-victory-overlay');
  if (prevOv) prevOv.remove();
  const targetCode = card && card.code;
  const delayMs =
    typeof delayMsOverride === 'number'
      ? delayMsOverride
      : completionDelay(card,950);
  pvVictoryTimer = setTimeout(() => {
    pvVictoryTimer = null;
    if (!targetCode || !el.modalPropViewer || el.modalPropViewer.classList.contains('hidden')) return;
    const activePvItem = Array.isArray(pvState.items) ? pvState.items[pvState.activeIdx] : null;
    if (activePvItem?.stele?.code !== targetCode &&
        (activePvItem?.virtualTool !== 'minigame' || activePvItem.cardCode !== targetCode)) return;
    const host = el.modalPropViewer.querySelector('.pv-modal-content') || el.modalPropViewer;
    if (!host) return;
    mountVictoryCard(host, card, message, true);
  }, delayMs);
}

function scheduleMinigameVictoryOverlay(card, message) {
  clearMinigameVictoryOverlay();
  const targetCode = card && card.code;
  mgVictoryTimer = setTimeout(() => {
    mgVictoryTimer = null;
    if (!targetCode || activePuzzleCode !== targetCode) return;
    if (!el.modalPuzzle || el.modalPuzzle.classList.contains('hidden')) return;
    const host = el.puzzleMinigameSlot.querySelector('.mg-apparatus') || el.puzzleMinigameSlot;
    if (!host) return;
    mountVictoryCard(host, card, message, false);
  }, completionDelay(card,800));
}

// 全螢幕解謎視窗事件
function closePuzzleModal() {
  disposeView(el.puzzleMinigameSlot);
  setHandReturn(el.btnClosePuzzle, false);
  clearMinigameVictoryOverlay();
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
      triggerPlayerWrongFx(res.error);
      return;
    }
    if (res.correct) {
      el.pmAnswerFeedback.textContent = `🔓 解鎖成功！${activePuzzleCode} 已破案！`;
      el.pmAnswerFeedback.classList.add('success');
      el.pmAnswerInput.value = '';
      triggerAnim(el.pmAnswerSection, 'anim-unlock');
      triggerPlayerSolveFx(activePuzzleCode);
      showToast(`🎉 ${activePuzzleCode} 解謎成功！`, 'success');
    } else {
      el.pmAnswerFeedback.textContent = res.message || '密碼不正確，請再核對線索！';
      el.pmAnswerFeedback.classList.add('error');
      triggerAnim(el.pmAnswerInput, 'anim-shake');
      triggerPlayerWrongFx(res.message || '密碼不正確，請再核對線索！');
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
if (el.chatForm) {
  el.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = el.inputChat ? el.inputChat.value.trim() : '';
    if (!text) return;
    socket.emit('chat:send', { text });
    if (el.inputChat) el.inputChat.value = '';
  });
}

// 共享筆記同步
if (el.sharedNotesInput) {
  el.sharedNotesInput.addEventListener('focus', () => {
    isEditingNotes = true;
  });
  el.sharedNotesInput.addEventListener('blur', () => {
    isEditingNotes = false;
  });
  el.sharedNotesInput.addEventListener('input', () => {
    if (el.notesSyncStatus) el.notesSyncStatus.textContent = '同步中...';
    clearTimeout(notesDebounce);
    notesDebounce = setTimeout(() => {
      socket.emit('notes:update', { content: el.sharedNotesInput.value });
      if (el.notesSyncStatus) el.notesSyncStatus.textContent = '已同步';
    }, 300);
  });
}

socket.on('notes:synced', showNotes);
function showNotes({ content, updatedBy }) {
  if (!el.sharedNotesInput) return;
  if (!isEditingNotes) {
    el.sharedNotesInput.value = content;
  } else if (el.sharedNotesInput.value !== content) {
    el.sharedNotesInput.value = content;
  }
  if (el.notesSyncStatus) el.notesSyncStatus.textContent = `由 ${updatedBy} 更新`;
}

// 玩家管理彈窗
el.btnOpenPlayers.addEventListener('click', () => {
  el.modalPlayers.classList.remove('hidden');
  if (currentState) renderPlayersModal(currentState);
});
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
document.getElementById('btn-party-result').onclick=()=>{
  if(currentState?.status!=='finished')return;
  window.closeOverviewModal();
  renderVictoryModal(currentState);
  el.modalVictory.classList.remove('hidden');
};
el.btnVictoryClose.addEventListener('click', () => el.modalVictory.classList.add('hidden'));
el.modalVictory.querySelector('.modal-backdrop').addEventListener('click', () => el.modalVictory.classList.add('hidden'));
el.btnVictoryLobby.addEventListener('click', () => {
  socket.emit('game:returnLobby', {}, (res) => {
    if (res.error) showToast(res.error, 'error');
    else el.modalVictory.classList.add('hidden');
  });
});

// ===== ARS 進房名牌視覺與頭像配發 =====
const ARS_AVATARS = ['🦊', '🐱', '🐶', '🐼', '🐨', '🐸', '🦁', '🐯', '🐰', '🐻', '🦄', '🦉', '🐙', '🐳', '🐧', '🐝'];
const ARS_PALETTE = ['#38bdf8', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#fb7185', '#2dd4bf', '#818cf8'];
const knownLobbyPlayerIds = new Set();
const knownBoardLobbyIds = new Set();

function getPlayerArsStyle(seed) {
  const s = String(seed || 'player');
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return {
    avatar: ARS_AVATARS[h % ARS_AVATARS.length],
    accent: ARS_PALETTE[h % ARS_PALETTE.length],
  };
}

// ===== Socket 接收最新房間狀態 =====
socket.on('room:kicked', ({ reason }) => {
  activeHostOnly=null;
  clearSession();
  pendingLightboxCelebrate = null;
  closePropViewer();
  closePuzzleModal();
  window.MinigameUI?.resetSession();
  currentState = null;
  knownLobbyPlayerIds.clear();
  if (!isBoardMode) { SoundDesk.scene('home'); switchView('home'); }
  showToast(reason || '你已被移出等待室', 'error');
});

const syncedMission = RoomSync.bind(socket, 'room', (state, changes, author) => {
  if (isGmPreviewMode) return;
  const previous=currentState;
  if (changes && previous && previous.roomId === state.roomId && state.status === 'playing') {
    if (changes.every(([path]) => path[0] === 'chat')) {
      currentState = state;
      renderChat(state);
      updateMobileNavBadges(state);
      if (state.chat.length === 150 || ['system','gm'].includes(state.chat.at(-1)?.type)) renderOverview(state);
      return;
    }
    if (changes.every(([path]) => path[0] === 'sharedNotes')) {
      currentState = state;
      if (author !== state.me.name || !isEditingNotes) showNotes({ content: state.sharedNotes, updatedBy: author });
      return;
    }
    if (changes.every(([path]) => path[0] === 'gmPlayerInks')) {
      currentState = state;
      showPlayerInks({ inks: state.gmPlayerInks });
      return;
    }
    const activity = ([key, , field]) => key === 'gmCards' && field === 'lastActivity';
    const board = ([key, , field]) => (key === 'myCards' || key === 'sharedCards') && field === 'minigameState';
    if (changes.every(([path]) => activity(path) || board(path))) {
      currentState = state;
      if (studioTrial?.host) studioTrial.update(state);
      if (changes.some(([path]) => activity(path) && Hall.idle(previous.gmCards[path[1]], previous))) renderGmCards(state);
      if (changes.some(([path]) => board(path))) refreshOpenMission(state);
      return;
    }
  }
  if (!isBoardMode) {
    SoundDesk.scene(state.me?.isGM?'host':'player',state);
    PartyStage.opening(state);
    if (!previous && state.status==='lobby' && !state.me?.isGM) {
      Hall.welcome(state);
      SoundDesk.cue('join');
    }
    if (state.me?.isGM && previous?.status==='playing' && state.gmCards?.some(c=>c.reviewAt&&!previous.gmCards?.find(p=>p.code===c.code)?.reviewAt)) {
      SoundDesk.cue('approve');
      showToast('收到實體任務驗收請求','info');
    }
  }
  if (currentState && (state.roomId !== currentState.roomId || state.startedAt !== currentState.startedAt || (state.status === 'lobby' && currentState.status !== 'lobby'))) {
    clueUpdateMeta.clear();
    pendingLightboxCelebrate = null;
    closePropViewer();
    closePuzzleModal();
    window.MinigameUI?.resetSession();
  }
  currentState = state;
  if (!changes && watchedCode && !state.sharedCards.some(c => c.code === watchedCode && c.minigameState)) {
    watchedCode = null;
  }
  // Use the opening countdown and clue exchange to warm this hand only.
  if (state.status === 'playing') {
    const game = state.myCards.find(c => c.minigame)?.minigame;
    if (game && !MissionAssets.ready(game)) prepareMission(game).catch(() => {});
  }
  if (!changes && pendingInk.size) {
    for (const pad of pendingInk.values()) {
      if (state.status === 'playing' && pad.paper === paperKey(state)) sendDrawing(pad.details, pad.strokes, true);
    }
    pendingInk.clear();
  }
  if (studioTrial?.host) studioTrial.update(state);
  ClueExchange.sync(state,previous);
  LiveCast.desk(state);
  if (previous?.dealRevision !== state.dealRevision) clueUpdateMeta.clear();
  document.getElementById('btn-party-result').classList.toggle('hidden',state.status!=='finished');
  if (state.status === 'lobby') {
    PartyStage.resetResult();
    document.getElementById('host-actions').open=false;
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
      if (!timerInterval || previous?.startedAt !== state.startedAt) startTimer(state.startedAt);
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

// GM 即時接收玩家畫板筆跡更新
socket.on('gm:inksUpdated', showPlayerInks);
function showPlayerInks({ inks }) {
  if (!currentState || !currentState.me || !currentState.me.isGM) return;
  currentState.gmPlayerInks = inks || [];
  renderGmPlayersHands(currentState);

  if (!el.modalPropViewer.classList.contains('hidden') && pvState.readOnly && pvState.inspectPlayerId) {
    const playerInks = (inks || []).filter((i) => i.playerId === pvState.inspectPlayerId);
    if (playerInks.length > 0) {
      const currentInkKey = pvState.items[pvState.activeIdx]?.inkKey;
      pvState.items = playerInks.map((i) => ({ ...i, code: i.inkKey }));
      const nextIdx = playerInks.findIndex((i) => i.inkKey === currentInkKey);
      pvState.activeIdx = nextIdx !== -1 ? nextIdx : 0;
      pvState.strokes = pvState.items[pvState.activeIdx]?.strokes || [];
      redrawPvCanvas();
    } else {
      pvState.strokes = [];
      redrawPvCanvas();
    }
  }
}

// 大螢幕記分板事件
socket.on('live:focus', LiveCast.focus);
socket.on('live:motion', LiveCast.motion);
RoomSync.bind(socket, 'board', (bState, changes) => {
  if (!isBoardMode) return;
  if (changes?.every(([path]) => path[0] === 'live') && boardState?.roomId === bState.roomId) {
    boardState = bState;
    LiveCast.render(bState);
    return;
  }
  SoundDesk.scene('board',bState);
  PartyStage.opening(bState);
  const previousBoard=boardState;
  boardState = bState;
  ClueExchange.board(bState);
  if ((bState.party.last?.length && !previousBoard?.party?.last?.length) ||
      (bState.party.clear && !previousBoard?.party?.clear)) window.scrollTo(0,0);
  if (bState.status !== 'playing') {
    clearTimeout(boardCelebrateTimer);
    el.boardCelebrateOverlay.classList.add('hidden');
    if (bState.party.clear && previousBoard?.status==='playing' && !PartyStage.still()) {
      launchConfetti({count:95,waves:3});
    }
  }
  renderBoard(bState);
  RoleWall.celebrate(previousBoard,bState);
});

let boardWrongTimer = null;
let boardBroadcastTimer = null;
let lastSelfSolvedAt = 0;

socket.on('board:celebrate', ({ cardCode, cardCodes, title, solverName, solverId, isVictory }) => {
  const codes = Array.isArray(cardCodes) && cardCodes.length ? cardCodes : [cardCode];
  if (!isVictory && SoundDesk.isSource) playFxSound('solve');
  if (!isBoardMode) {
    // 雙卡協力隊友端同步慶祝與統一退出浮層（若剛才不是自己本地 callback 觸發）
    const handList = (currentState && (currentState.myCards || currentState.myHand)) || [];
    const holdsAny = Array.isArray(handList) && handList.some((c) => codes.includes(c.code));
    if (holdsAny && (solverId ? solverId !== currentState.me?.id : Date.now() - lastSelfSolvedAt > 1500)) {
      const msg = `🎉 與 ${solverName || '隊友'} 協力破解「${title || cardCode}」！`;
      const activePvItem = Array.isArray(pvState.items) ? pvState.items[pvState.activeIdx] : null;
      const inMatchingLightbox =
        el.modalPropViewer &&
        !el.modalPropViewer.classList.contains('hidden') &&
        activePvItem &&
        activePvItem.virtualTool === 'minigame' &&
        codes.includes(activePvItem.cardCode);
      if (inMatchingLightbox) {
        const myCard = handList.find((c) => c.code === activePvItem.cardCode);
        pendingLightboxCelebrate = { cardCode: activePvItem.cardCode, message: msg };
        playFxSound('key');
        if (myCard) showMinigameVictoryOverlay(myCard, msg);
      } else {
        playFxSound('correct');
        triggerHaptic([40, 30, 80]);
        launchConfetti({ count: 75, waves: 1 });
        showToast(msg, 'success');
        if (activePuzzleCode && codes.includes(activePuzzleCode) && typeof scheduleMinigameVictoryOverlay === 'function') {
          const myCard = handList.find((c) => c.code === activePuzzleCode);
          if (myCard) scheduleMinigameVictoryOverlay(myCard, msg);
        }
      }
    }
    return;
  }
  if (isVictory) return; // The final state brings up the album and the closing score.
  if (codes.length > 1) return; // Reveal both identities from the completed wall.
  if (boardState?.live && !boardState.live.some(view=>codes.includes(view.code))) {
    showToast((title || '任務') + ' 已完成','success');
    return;
  }
  if (!PartyStage.still()) {
    triggerScreenFlash('success');
    launchConfetti({count:55,waves:1});
  }
  el.boardCelIcon.textContent = '✦';
  el.boardCelTitle.textContent = title;
  el.boardCelSub.textContent = solverName+' 完成挑戰！';
  el.boardCelebrateOverlay.classList.remove('hidden');
  clearTimeout(boardCelebrateTimer);
  boardCelebrateTimer = setTimeout(() => {
    el.boardCelebrateOverlay.classList.add('hidden');
  }, 1900);
});

socket.on('board:wrong', (payload = {}) => {
  if (SoundDesk.isSource) playFxSound('wrong');
  if (!isBoardMode) return;
  triggerScreenFlash('error');
  triggerAnim(views.board, 'anim-shake');
  const banner = document.getElementById('board-wrong-banner');
  if (banner) {
    const who = payload.playerName ? `${payload.playerName} ` : '';
    const cnt = typeof payload.wrongAttempts === 'number' ? `（累計錯誤 ${payload.wrongAttempts} 次）` : '';
    banner.textContent = `⚠️ ${who}驗證失敗！${cnt}`;
    banner.classList.remove('hidden');
    clearTimeout(boardWrongTimer);
    boardWrongTimer = setTimeout(() => {
      banner.classList.add('hidden');
    }, 1800);
  }
});

socket.on('board:broadcast', ({ text, time }) => {
  if (!isBoardMode || !text) return;
  if (SoundDesk.isSource) playFxSound('broadcast');
  triggerScreenFlash('broadcast');
  const spot = document.getElementById('board-broadcast-spotlight');
  const textEl = document.getElementById('bbs-text');
  if (spot && textEl) {
    textEl.textContent = text;
    spot.classList.remove('hidden');
    const card = spot.querySelector('.bbs-card');
    if (card) {
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';
    }
    clearTimeout(boardBroadcastTimer);
    boardBroadcastTimer = setTimeout(() => {
      spot.classList.add('hidden');
    }, 4200);
  }
});

function renderBoard(bState) {
  LiveCast.render(bState);
  el.boardRoomId.textContent = bState.roomId;
  el.boardDeckTitle.textContent = bState.deckTitle ? Hall.title({title:bState.deckTitle}) : '全隊進度';
  const {solved,total}=bState.party;
  el.boardProgressText.textContent = `${solved} / ${total} 關`;
  const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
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
  const isFinished = bState.status === 'finished';
  const isDebrief = isFinished && !!(bState.debrief && bState.debrief.active && Array.isArray(bState.debriefItems));

  if (el.btnBoardDebriefToggle) {
    el.btnBoardDebriefToggle.classList.toggle('hidden', !isFinished);
    el.btnBoardDebriefToggle.textContent = isDebrief ? '🏆 回到結算看板' : '🎓 進入復盤解說';
  }

  el.boardLobbyStage.classList.toggle('hidden', !isLobby);
  PartyStage.board(bState,isDebrief);
  if (el.boardDebriefStage) {
    el.boardDebriefStage.classList.toggle('hidden', !isDebrief);
  }

  if (isDebrief) {
    renderBoardDebrief(bState);
    return;
  } else {
    restoreVirtualToolsHome();
  }

  if (isLobby) {
    el.boardLobbyCode.textContent = bState.roomId;
    if (el.boardLobbyQrImg.dataset.roomId !== bState.roomId) {
      el.boardLobbyQrImg.src = getQrImageUrl(bState.roomId);
      el.boardLobbyQrImg.dataset.roomId = bState.roomId;
    }
    el.boardLobbyCount.textContent = bState.leaderboard.length;
    let hasNewBoardPlayer = false;
    el.boardLobbyPlayers.innerHTML = bState.leaderboard.length
      ? bState.leaderboard
          .map((p) => {
            const key = p.id || p.name;
            const isNew = !knownBoardLobbyIds.has(key);
            if (isNew) {
              knownBoardLobbyIds.add(key);
              hasNewBoardPlayer = true;
            }
            const ars = getPlayerArsStyle(key);
            return `
          <span class="board-player-chip ${p.online ? '' : 'offline'} ${isNew ? 'ars-pop-in' : ''}" style="--ars-c:${ars.accent};">
            <span class="ars-avatar">${ars.avatar}</span>
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            <span>${escapeHtml(p.name)}</span>
          </span>`;
          })
          .join('')
      : `<span class="muted-text">等待偵探們掃碼入座中...</span>`;
    if (hasNewBoardPlayer && bState.leaderboard.length > 0 && typeof playFxSound === 'function') {
      SoundDesk.cue('join');
    }
    return;
  }

  RoleWall.render(bState);
}
socket.on('disconnect', () => {
  LiveCast.focus(null);
  GameHealth.record('連線中斷');
  if (isBoardMode) LiveCast.clear();
});
// Socket 斷線後自動嘗試重連
socket.on('connect', () => {
  if (isGmPreviewMode) return;
  const session = loadSession() || activeHostOnly;
  const restoreBoard = () => {
    if (!isBoardMode || !boardState?.roomId) return;
    socket.timeout(10000).emit('board:join', LiveCast.request(boardState.roomId), (err, res) => {
      if (err || !res?.ok) showToast(res?.error || '記分板重新連線失敗，請確認房間狀態。', 'error');
      else { LiveCast.connected(res); GameHealth.record('記分板已重新連線'); SoundDesk.reconnect(); }
    });
  };
  if (currentState && session && session.roomId && session.playerToken) {
    socket.timeout(10000).emit('room:join', {
      roomId: session.roomId,
      playerName: session.playerName,
      playerToken: session.playerToken, resumeOnly: true,
    }, (err, res) => {
      if (err || !res?.ok) {
        GameHealth.record('重新入房失敗');
        showToast(res?.error || '暫時無法重新入房，請確認連線後再試。', 'error');
      } else { GameHealth.record('重新連線'); if(!isBoardMode)SoundDesk.reconnect(); }
      restoreBoard();
    });
  } else restoreBoard();
});

// ===== 畫面渲染 =====
function renderLobby(state) {
  el.lobbyRoomId.textContent = state.roomId;
  el.lobbyDeckTitle.textContent = Hall.title({title:state.deckTitle});
  el.lobbyDeckDesc.textContent = state.deckDescription;

  const normalPlayersCount = state.players.filter((p) => !p.isGM).length;
  el.lobbyPlayerCount.textContent = state.gmMode
    ? `${normalPlayersCount} 位玩家 + 主持人`
    : `${state.players.length} 位玩家`;

  const isHost = state.me && state.me.isHost;
  ClueExchange.lobby(state);
  let hasNewLobbyPlayer = false;
  el.lobbyPlayerList.classList.add('ars-lobby-wall');
  el.lobbyPlayerList.innerHTML = state.players
    .map((p) => {
      const isMe = !!(state.me && p.id === state.me.id);
      const isNew = !knownLobbyPlayerIds.has(p.id);
      if (isNew) {
        knownLobbyPlayerIds.add(p.id);
        hasNewLobbyPlayer = true;
      }
      const ars = getPlayerArsStyle(p.id);
      const roleTag = p.isGM
        ? '<span class="tag tag-gm">🎙️ 主持人</span>'
        : p.isHost
          ? '<span class="tag tag-host">房主</span>'
          : isMe
            ? '<span class="tag tag-me">我</span>'
            : '';
      const kickBtn =
        isHost && !isMe
          ? `<button type="button" class="ars-kick-btn" data-kick-pid="${escapeHtml(p.id)}" title="移出等待室">×</button>`
          : '';
      return `
      <li class="ars-player-chip ${p.online ? '' : 'offline'} ${isMe ? 'is-me' : ''} ${isNew ? 'ars-pop-in' : ''}" style="--ars-c:${ars.accent};">
        <span class="ars-avatar">${ars.avatar}</span>
        <span class="dot ${p.online ? '' : 'offline'}"></span>
        <strong class="ars-name">${escapeHtml(p.name)}</strong>
        ${roleTag}
        ${kickBtn}
      </li>`;
    })
    .join('');

  if (hasNewLobbyPlayer && state.players.length > 1 && typeof playFxSound === 'function') {
    SoundDesk.cue('join');
  }

  el.lobbyPlayerList.querySelectorAll('[data-kick-pid]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetPlayerId = btn.dataset.kickPid;
      socket.emit('room:kickPlayer', { targetPlayerId }, (res) => {
        if (res && res.error) showToast(res.error, 'error');
      });
    });
  });

  el.lobbySelectedSummary.textContent = `本局挑選：${state.selectedCardCount} / ${state.deckTotalCards} 張`;

  const isGM = state.me && state.me.isGM;
  el.hostDeckSwitcher.classList.toggle('hidden', !isHost);
  document.getElementById('deal-guide').classList.toggle('hidden', !isHost||state.isDevelopmentDeck);
  el.lobbyCardPicker.classList.toggle('hidden', !isHost);
  el.btnStartGame.classList.toggle('hidden', !isHost);
  el.waitingHostMsg.classList.toggle('hidden', isHost);

  // 全員在大廳皆可秀 QR Code 邀人入房
  const qrSrc = getQrImageUrl(state.roomId);
  if (el.lobbyQrImg.dataset.roomId !== state.roomId) {
    el.lobbyQrImg.src = qrSrc;
    el.lobbyQrImg.dataset.roomId = state.roomId;
  }

  el.lobbyGmToolsBar.classList.toggle('hidden', !isGM);

  if (isHost) {
    el.lobbySelectDeck.closest('.form-group')?.classList.toggle('hidden', !!state.isDevelopmentDeck);
    el.lobbySelectDeck.value = state.deckId;
    el.btnPickByPlayers?.classList.toggle('hidden',!!state.isDevelopmentDeck);
    const readyCount=state.players.filter(p=>!p.isGM&&p.online).length;
    el.btnStartGame.disabled=!readyCount||!state.selectedCardCount;
    el.btnStartGame.textContent= !readyCount?'等待玩家加入':!state.selectedCardCount?'請先挑選牌卡':
      '發牌開始　'+readyCount+' 人 · '+state.selectedCardCount+' 張';
    Hall.plan(state,readyCount);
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
  const clueOnlyCards = cards.filter((c) => c.type === 'clue-only');
  const missionCards = clueOnlyCards.length > 0 ? cards.filter((c) => c.type !== 'clue-only') : cards;

  el.lobbyCardGrid.innerHTML = missionCards
    .map(
      (c) => `
      <button type="button" class="picker-chip ${c.selected ? 'selected' : ''}" onclick="toggleLobbyCard('${escapeHtml(c.code)}')" title="${escapeHtml(c.title)}">
        <span class="picker-check">${c.selected ? '☑' : '☐'}</span>
        <span class="picker-code">${escapeHtml(c.cardNumber || c.code)}</span>
        <span class="picker-title">${escapeHtml(c.title)}</span>
        ${c.releaseStatus === 'draft' ? '<span class="picker-twin-tag">開發中</span>' : ''}
        ${c.linkedGroup ? '<span class="picker-twin-tag">🧲雙子</span>' : ''}
      </button>`
    )
    .join('');

  const selMissionCount = missionCards.filter((c) => c.selected).length;
  const selClueCount = clueOnlyCards.filter((c) => c.selected).length;
  const totalSelected = selMissionCount + selClueCount;
  const playerCount = (state.players || []).filter((p) => !p.isGM && p.online !== false).length;

  if (el.clueOnlyBar) {
    el.clueOnlyBar.classList.toggle('hidden', clueOnlyCards.length === 0);
    if (el.clueOnlyCountVal) el.clueOnlyCountVal.textContent = selClueCount;
    if (el.clueOnlyMaxVal) el.clueOnlyMaxVal.textContent = clueOnlyCards.length;
    if (el.btnClueDec) el.btnClueDec.disabled = selClueCount <= 0;
    if (el.btnClueInc) el.btnClueInc.disabled = selClueCount >= clueOnlyCards.length;
  }

  if (el.lobbyPickHealth) {
    const hasMg10 = missionCards.some((c) => c.selected && (c.clueCount || 0) >= 4);
    let cls = 'lobby-pick-health';
    let msg = `已選 ${selMissionCount} 張任務${clueOnlyCards.length > 0 ? ` ＋ ${selClueCount} 張情報` : ''} ＝ 共 ${totalSelected} 張（目前 ${playerCount} 位玩家）`;
    if (hasMg10 && totalSelected < 5) {
      cls += ' warn';
      msg += ` ｜ ⚠️ 含 4 線索任務（如夢幻），總牌數建議至少 5 張！`;
    } else if (playerCount > 0 && totalSelected < playerCount) {
      cls += ' warn';
      msg += ` ｜ ⚠️ 牌數少於人數，會有 ${playerCount - totalSelected} 人分不到牌！`;
    } else if (totalSelected > 0) {
      cls += ' ok';
      msg += playerCount > 0 ? ` ｜ ✅ 每人至少 1 張牌` : '';
    }
    el.lobbyPickHealth.className = cls;
    el.lobbyPickHealth.textContent = msg;
  }
}

function renderGame(state) {
  const isGM = !!(state.me && state.me.isGM);
  document.body.classList.toggle('is-gm-playing', isGM);

  el.gameRoomId.textContent = state.roomId;
  el.gmModeBadge.classList.toggle('hidden', !isGM);
  el.gameDeckTitle.textContent = state.deckTitle;
  const solved=state.party?.solved ?? state.solvedCount;
  const total=state.party?.total ?? state.totalCount;
  if (el.progressLabel) el.progressLabel.textContent = `${solved} / ${total}`;
  const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
  if (el.progressFill) el.progressFill.style.width = `${pct}%`;
  const topOvBadge = document.getElementById('top-overview-badge');
  if (topOvBadge) topOvBadge.textContent = `${solved}/${total}`;
  const modalOvCount = document.getElementById('modal-overview-count');
  if (modalOvCount) modalOvCount.textContent = `${solved}/${total} 關`;
  if (el.handPageIndicator) el.handPageIndicator.classList.toggle('hidden',
    (isGM && !state.isPreview) || (isPokemonDeck(state) && state.myCards.length <= 1));

  el.statWrong.textContent = state.wrongAttempts;
  el.statHints.textContent = state.hintsUsed;
  el.gamePlayerCount.textContent = state.players.filter((p) => p.online && !p.isGM).length;

  // 主持人廣播橫幅
  // 主持人廣播改採浮動膠囊通知（不佔用頂欄下方橫幅高度）
  if (el.gmBroadcastBanner) {
    el.gmBroadcastBanner.classList.add('hidden');
  }

  // GM vs 一般玩家畫面切換
  el.gmConsoleSection.classList.toggle('hidden', !isGM);
  el.handSection.classList.toggle('hidden', isGM);
  if (el.answerBox) el.answerBox.classList.toggle('hidden', true);

  renderSharedCards(state);
  if (isGM) {
    renderGmDebriefRemote(state);
    renderGmPlayersHands(state);
    renderGmCards(state);
  } else {
    renderMyCards(state);
    renderAnswerSelector(state);
  }
  renderOverview(state);
  renderChat(state);
  if (!el.modalPlayers.classList.contains('hidden')) renderPlayersModal(state);
  updateMobileNavBadges(state);
  refreshOpenMission(state);

  if (!isEditingNotes && el.sharedNotesInput && el.sharedNotesInput.value !== state.sharedNotes) {
    el.sharedNotesInput.value = state.sharedNotes || '';
  }
}

function refreshOpenMission(state) {
  if (activePuzzleCode) {
    renderPuzzleModal(state);
  }

  // 若玩家正開啟互動機關燈箱（如磁極雙子／光影鏡像），即時同步隊友操作後的最新狀態
  if (el.modalPropViewer && !el.modalPropViewer.classList.contains('hidden')) {
    const activePvItem = Array.isArray(pvState.items) ? pvState.items[pvState.activeIdx] : null;
    if (activePvItem?.stele && SteleViewer.active) {
      const mine = state.myCards.find(c=>c.code === activePvItem.stele.code);
      const card = mine || state.sharedCards.find(c=>c.code === activePvItem.stele.code);
      if (card) SteleViewer.sync(card, !!mine);
      else closePropViewer();
    }
    if (activePvItem && activePvItem.virtualTool === 'minigame' && activePvItem.cardCode) {
      const virtualMgEl = document.getElementById('pv-virtual-minigame');
      if (virtualMgEl) renderMinigameIntoContainer(virtualMgEl, activePvItem.cardCode);
    }
  }
}

function updateMobileNavBadges(state) {
  const isGM = !!(state.me && state.me.isGM);
  if (el.mnavHandIcon) el.mnavHandIcon.textContent = isGM ? '🎙️' : '🃏';
  if (el.mnavHandLabel) el.mnavHandLabel.textContent = isGM ? '控場' : '手牌';

  const unsolvedHand = isGM
    ? state.totalCount - state.solvedCount
    : (state.myCards || []).filter((c) => !c.solved).length;
  if (el.mnavBadgeHand) {
    el.mnavBadgeHand.textContent = String(unsolvedHand);
    el.mnavBadgeHand.classList.toggle('hidden', unsolvedHand <= 0);
  }

  const sharedLen = (state.sharedCards || []).length;
  if (el.mnavBadgeTable) {
    el.mnavBadgeTable.textContent = String(sharedLen);
    el.mnavBadgeTable.classList.toggle('hidden', sharedLen <= 0);
  }

  if (el.mnavBadgeOverview) el.mnavBadgeOverview.textContent =
    `${state.party?.solved ?? state.solvedCount}/${state.party?.total ?? state.totalCount}`;

  const chatLen = (state.chat || []).length;
  if (activeMobileTab === 'interact') {
    lastSeenChatCount = chatLen;
    if (el.mnavDotChat) el.mnavDotChat.classList.add('hidden');
  } else if (chatLen > lastSeenChatCount) {
    if (el.mnavDotChat) el.mnavDotChat.classList.remove('hidden');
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

  // 互動小遊戲插槽
  const isMinigameCard = !!(card && card.type === 'minigame' && card.minigame && window.MinigameUI);
  setHandReturn(el.btnClosePuzzle, isMinigameCard && solved);
  if (isMinigameCard) {
    const canOperate = !!myCard || !!(state && state.isPreview);
    const active = beginMissionView(el.puzzleMinigameSlot, card, canOperate);
    const runMinigameAction = async (action, payload, settled) => {
      if (!active?.()) return;
      GameHealth.record('操作', card, action);
      if (state && state.isPreview) {
        const res = card.minigameState
          ? await syncGmPreviewMinigame(card, 'action', card.previewVariantIndex || 0, action, payload)
          : window.MinigameUI.handlePreviewAction(card, action, payload);
        if (!active()) return;
        settled?.(res);
        if (res?.solved) GameHealth.record('過關', card);
        if (!res || res.error) {
          showToast(res?.error || '操作失敗', 'error');
          return;
        }
        if (renderLaserMiss(el.puzzleMinigameSlot, card, action, res, canOperate, runMinigameAction, true)) return;
        const isErr = !!(res.rerolled || res.hitTrap || res.wrongSubmit);
        const fb = res.message
          ? { text: res.message, blocked: res.hitWall, conflictIds: res.conflictIds, conflictSide: res.conflictSide, type: res.solved ? 'ok' : isErr ? 'err' : '' }
          : null;
        if (res.solved) {
          card.solved = true;
          card.solvedBy = '預覽試玩';
          playFxSound('correct');
          scheduleMinigameVictoryOverlay(card, res.message);
        } else if (res.rerolled) {
          showRerollAlertModal({
            role: 'task',
            failedAssay: card.minigame === 'balance-scale' && res.wrongSubmit,
            title: '金幣已重新洗牌，輕重情報不變',
            targetLabel: card.title || '',
            message: res.message || '請重新秤重兩次。',
          });
        } else if (isErr) {
          playFxSound('wrong');
          triggerHaptic([80, 40, 80]);
          triggerScreenFlash('wrong');
        }
        window.MinigameUI.renderIntoSlot(
          el.puzzleMinigameSlot,
          card,
          canOperate,
          !!card.solved,
          runMinigameAction,
          fb,
          true
        );
        return;
      }

      sendMissionAction(card, action, payload, active, (res) => {
        settled?.(res);
        if (!res || res.error) {
          showToast((res && res.error) || '操作失敗', 'error');
          return;
        }
        if (res.clientState) {
          card.minigameState = res.clientState;
        }
        if (renderLaserMiss(el.puzzleMinigameSlot, card, action, res, canOperate, runMinigameAction, false)) return;
        if (res.solved) {
          lastSelfSolvedAt = Date.now();
          playFxSound('correct');
          triggerHaptic([40, 30, 80]);
          launchConfetti({ count: 75, waves: 1 });
          showToast(res.message || '🎉 破解成功！', 'success');
          scheduleMinigameVictoryOverlay(card, res.message);
        } else if (res.rerolled) {
          showRerollAlertModal({
            role: 'task',
            failedAssay: card.minigame === 'balance-scale' && res.wrongSubmit,
            title: '金幣已重新洗牌，輕重情報不變',
            targetLabel: card.title || '',
            message: res.message || '請重新秤重兩次。',
          });
        } else if (res.hitTrap || res.wrongSubmit) {
          playFxSound('wrong');
          triggerHaptic([80, 40, 80]);
          triggerScreenFlash('wrong');
        }
        const isErr = !!(res.rerolled || res.hitTrap || res.wrongSubmit);
        const fb = res.message
          ? { text: res.message, blocked: res.hitWall, conflictIds: res.conflictIds, conflictSide: res.conflictSide, type: res.solved ? 'ok' : isErr ? 'err' : '' }
          : null;
        window.MinigameUI.renderIntoSlot(
          el.puzzleMinigameSlot,
          card,
          canOperate,
          !!res.solved || !!card.solved,
          runMinigameAction,
          fb,
          false
        );
      });
    };

    if (active) window.MinigameUI.renderIntoSlot(
      el.puzzleMinigameSlot,
      card,
      canOperate,
      !!solved,
      runMinigameAction,
      null,
      !!(state && state.isPreview)
    );
  } else {
    el.puzzleMinigameSlot.classList.add('hidden');
    disposeView(el.puzzleMinigameSlot);
  }

  // 顯示本卡附帶的線索（僅持有該牌或桌面共享時顯示）
  if (card && card.clues && card.clues.length > 0) {
    const usedClues = getUsedClues(state.roomId);
    el.pmCluesSection.classList.remove('hidden');
    el.pmCluesWrap.innerHTML = card.clues
      .map((cl, idx) => {
        const clueKey = clueMarkKey(state, card, idx);
        const isUsed = myCard && usedClues.has(clueKey);
        return `
          <div class="clue-item ${isUsed ? 'used' : ''}">
            <div class="clue-header">
              <span class="clue-target">${cl.hideTarget ? (window.Workbench.clueBadge(cl.emblemRole) || '📜 隨身密語') : `🔑 給 ${escapeHtml(cl.targetCode)} 的線索`}</span>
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

  // 作答鎖頭區（僅持牌人本人且未解開時顯示；互動小遊戲直接於小遊戲舞台內解鎖）
  el.pmAnswerSection.classList.toggle('hidden', isGM || solved || !myCard || isMinigameCard);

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
  if (document.getElementById('gm-subpane-players').classList.contains('hidden')) return;
  const normalPlayers = state.players.filter((p) => !p.isGM);
  if (normalPlayers.length === 0) {
    el.gmPlayersHands.previousMarkup = null;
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
                `<button type="button" class="gm-hand-chip ${solvedSet.has(code) ? 'solved' : ''}" title="移交手牌" data-code="${escapeHtml(code)}" data-owner="${escapeHtml(p.id)}" onclick="promptGmTransferCard(this.dataset.code, this.dataset.owner)">${escapeHtml(code)} ⇄</button>`
            )
            .join('')
        : `<span class="muted-text small">（無手牌）</span>`;

      const playerInks = (state.gmPlayerInks || []).filter((i) => i.playerId === p.id);
      return `
        <div class="gm-player-row ${p.online ? '' : 'offline'}">
          <div class="gm-player-head">
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            <span class="muted-text small">持牌 ${p.cardCount} · 破案 ${p.solvedCount}</span>
            ${
              playerInks.length > 0
                ? `<button class="btn btn-secondary btn-xs" onclick="gmInspectPlayerInk('${escapeHtml(p.id)}')">🎨 看畫板 (${playerInks.length})</button>`
                : ''
            }
            ${
              !p.online
                ? `<button class="btn btn-danger btn-xs" data-name="${escapeHtml(p.name)}" onclick="reclaimOffline('${escapeHtml(p.id)}', this.dataset.name)">收回重發</button>`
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

  const markup = playersHtml + propsHtml;
  if (el.gmPlayersHands.previousMarkup !== markup) {
    el.gmPlayersHands.innerHTML = markup;
    el.gmPlayersHands.previousMarkup = markup;
  }
}

// Keep tap targets and open controls mounted while other players make moves.
function renderGmCards(state) {
  Hall.brief(state);
  if (document.getElementById('gm-subpane-cases').classList.contains('hidden')) return;

  const list = el.gmCardsContainer;
  const round = state.roomId + '/' + state.startedAt;
  if (list.dataset.round !== round) {
    list.replaceChildren();
    list.dataset.round = round;
  }
  const keyword = el.inputGmFilter.value.trim().toUpperCase();
  const status = el.selectGmStatus.value;
  const rows = new Map(Array.from(list.children, row => [row.dataset.code, row]));
  let previousRow = null;
  let count = 0;
  for (const card of state.gmCards || []) {
    const idle = Hall.idle(card, state);
    const matches = status === 'all' || (status === 'review' && card.reviewAt) ||
      (status === 'idle' && idle) || (status === 'solved' && card.solved) ||
      (status === 'unsolved' && !card.solved);
    if (!matches || (keyword && ![card.code, card.cardNumber, card.title, card.ownerName]
      .some(value => value?.toUpperCase().includes(keyword)))) continue;

    let row = rows.get(card.code);
    if (!row) {
      row = document.createElement('details');
      row.className = 'gm-task';
      row.dataset.code = card.code;
      row.innerHTML = '<summary><span class="gm-number"></span><span><strong></strong><small></small></span><span class="gm-status"></span></summary><div class="gm-tools"></div>';
      row.addEventListener('toggle', () => {
        if (row.open && row.isConnected) renderGmCards(currentState);
      });
    }
    rows.delete(card.code);
    if (!row.parentNode) {
      if (previousRow) previousRow.after(row);
      else list.prepend(row);
    }
    previousRow = row;
    count++;
    const label = card.solved ? '已完成' : card.reviewAt ? '待驗收' : idle ? '需關注' : '進行中';
    const owner = card.ownerName + (card.ownerId && !card.ownerOnline ? '（離線）' : '');
    const fields = [card.cardNumber || card.code, card.title, owner, label];
    const key = JSON.stringify(fields);
    if (row.dataset.info !== key) {
      row.dataset.info = key;
      row.classList.toggle('attention', !!card.reviewAt || !!idle);
      row.classList.toggle('solved', !!card.solved);
      row.firstElementChild.querySelectorAll('.gm-number,strong,small,.gm-status').forEach((node,i) => {
        node.textContent = fields[i];
      });
    }
    if (row.open) renderGmTools(row.lastElementChild, state, card);
  }
  for (const row of rows.values()) row.remove();
  const countText = count ? '共 ' + count + ' 張任務卡' : '沒有符合條件的任務';
  if (el.gmCardsCount.textContent !== countText) el.gmCardsCount.textContent = countText;
}

function renderGmTools(panel, state, card) {
  const players = state.players.filter(p => !p.isGM);
  const actions = [];
  if (state.status === 'playing' && !card.solved) {
    actions.push(LiveCast.button(state, card));
    if (card.hint || card.customHint) {
      actions.push('<button class="btn btn-secondary" data-action="hint">發送提示</button>');
    }
    actions.push('<button class="btn btn-ghost" data-action="custom">自訂提示</button>');
    actions.push(card.verifyType === 'gm-approve'
      ? '<button class="btn btn-primary" data-action="solve">審核過關</button>'
      : '<button class="btn btn-ghost" data-action="solve">強制過關</button>');
  }
  const carriers = [...new Set((card.requiredClueLocations || []).map(loc => loc.carrierOwnerName))];
  const info = [];
  if (card.solved) info.push('已完成 · ' + (card.solvedBy || card.ownerName));
  if (card.verifyType === 'gm-approve') info.push(card.puzzle);
  if (card.props?.length) info.push('實體道具 · ' + card.props.join('、'));
  if (card.onSolveNotice) info.push(card.onSolveNotice);
  if (carriers.length) info.push('線索持有人 · ' + carriers.join('、'));
  if (card.hintRevealed) info.push('已發送提示');
  const markup = info.map(text => '<p>' + escapeHtml(text) + '</p>').join('') + actions.join('');
  if (panel.previousMarkup !== markup) {
    panel.previousMarkup = markup;
    let controls = panel.firstElementChild;
    if (!controls) {
      controls = document.createElement('div');
      controls.className = 'gm-task-actions';
      panel.append(controls);
    }
    controls.innerHTML = markup;
    controls.onclick = event => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'hint') gmPushHint(card.code);
      if (action === 'custom') gmPushCustomHint(card.code);
      if (action === 'solve') gmForceSolve(card.code);
    };
  }
  let select = panel.querySelector('select');
  if (state.status !== 'playing' || players.length < 2) {
    select?.remove();
    return;
  }
  if (!select) {
    select = document.createElement('select');
    select.className = 'gm-transfer-select';
    select.setAttribute('aria-label', '移交' + card.title);
    select.onchange = () => {
      const target = select.value;
      select.value = '';
      gmTransferCard(card.cardCode || card.code, target);
    };
    panel.append(select);
  }
  const options = '<option value="">移交給其他玩家…</option>' + players
    .filter(p => p.id !== card.ownerId && p.online)
    .map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('');
  if (select.previousOptions !== options) {
    select.innerHTML = options;
    select.previousOptions = options;
  }
}

window.gmTransferCard = (cardCode, targetPlayerId, selectEl) => {
  if (!targetPlayerId) return;
  socket.emit('gm:transferCard', { cardCode, targetPlayerId }, (res) => {
    if (res.error) {
      showToast(res.error, 'error');
      if (currentState) renderGmCards(currentState);
    } else {
      showToast(`🔄 已將 ${cardCode} 移交給 ${res.targetName}`, 'success');
    }
  });
};

window.promptGmTransferCard = (cardCode, ownerId) => {
  if (!currentState) return;
  const currentOwnerName = currentState.players.find(p => p.id === ownerId)?.name;
  const candidates = currentState.players.filter(p => !p.isGM && p.id !== ownerId && p.online);
  if (candidates.length === 0) {
    showToast('目前沒有其他玩家可移交', 'info');
    return;
  }
  const listText = candidates.map((p, i) => `${i + 1}. ${p.name}${p.cardCount ? '' : '（無手牌）'}`).join('\n');
  const pick = prompt(`要將「${cardCode}」（目前：${currentOwnerName}）移交給哪位玩家？請輸入編號：\n${listText}`);
  if (!pick) return;
  const idx = Number(pick.trim()) - 1;
  if (Number.isNaN(idx) || !candidates[idx]) {
    showToast('編號無效', 'error');
    return;
  }
  window.gmTransferCard(cardCode, candidates[idx].id);
};

function renderSharedCards(state) {
  if (!el.sharedCardsContainer) return;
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

      const sharedDispName = isPokemonDeck(state) ? card.character || card.title : card.code;
      return `
        <article class="puzzle-card ${card.solved ? 'solved' : ''}">
          <div class="card-top">
            <div class="card-code-wrap">
              ${isPokemonDeck(state) ? `<span class="dc-pokeball-seal">◓</span>` : `<span class="card-code">${escapeHtml(card.code)}</span>`}
              <span class="card-title">${escapeHtml(isPokemonDeck(state) ? `${sharedDispName}${card.title && card.title !== sharedDispName ? ` · ${card.title}` : ''}` : card.title)}</span>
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
                  <span class="clue-target">${cl.hideTarget ? (window.Workbench.clueBadge(cl.emblemRole) || '📜 隨身密語') : `🔑 給 ${escapeHtml(getCardDisplayName(state, cl.targetCode))} 的線索`}</span>
                </div>
                <div>${escapeHtml(cl.text)}</div>
              </div>`
              )
              .join('')}
          </div>
          <div class="card-actions">
            ${
              !card.solved && !isGM
                ? `<button class="btn btn-primary btn-xs" onclick="openPuzzleModal('${escapeHtml(card.code)}')">${card.minigame && card.ownerId !== state.me.id ? '觀看盤面' : isPokemonDeck(state) ? '🕹️ 挑戰任務' : '🔍 展開解謎'}</button>`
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

function isPokemonDeck(state) {
  return !!(state && (state.deckId === 'minigame-lab' || state.isDevelopmentDeck));
}

function getCardDisplayName(state, code) {
  if (!state || !code) return code || '';
  if (!isPokemonDeck(state)) return code;
  const found =
    (state.myCards || []).find((c) => c.code === code) ||
    (state.sharedCards || []).find((c) => c.code === code) ||
    (state.overview || []).find((o) => o.code === code || o.cardCode === code);
  if (found && found.character) return found.character;
  if (found && found.title) return found.title;
  return code;
}

function getVisibleHandCards(state) {
  return (state && state.myCards) || [];
}

function renderMyCards(state, opts = {}) {
  const targetEl = opts.targetEl || el.myCardsContainer;
  const skipChrome = !!opts.skipChrome;
  if (!skipChrome) ClueExchange.refresh(state);
  const totalMy = (state.myCards || []).length;
  const cards = getVisibleHandCards(state);
  const singleAtlas = isPokemonDeck(state) && cards.length <= 1;

  if (!skipChrome) {
    el.handSection.classList.toggle('atlas-single', singleAtlas);
    el.handSection.classList.toggle('atlas-deck', isPokemonDeck(state));
    if (el.myCardsCount) {
      el.myCardsCount.textContent = `${cards.length}${cards.length !== totalMy ? `/${totalMy}` : ''}`;
    }

    if (cards.length === 0) {
      if (el.handCardPills) el.handCardPills.innerHTML = '';
      if (el.handPageIndicator) el.handPageIndicator.textContent = '0/0';
      if (el.btnPrevCard) el.btnPrevCard.disabled = true;
      if (el.btnNextCard) el.btnNextCard.disabled = true;
      targetEl.innerHTML = `<div class="empty-slot">${totalMy > 0 ? '目前手牌中沒有帶任務的角色' : '目前無手牌'}</div>`;
      return;
    }

    if (!state.isPreview && restoreHand) {
      restoreHand = false;
      if (lastHand?.roomId === state.roomId && lastHand.startedAt === state.startedAt) {
        selectedHandIndex = Math.max(0, cards.findIndex(c => c.code === lastHand.code));
      }
    }
    if (selectedHandIndex < 0 || selectedHandIndex >= cards.length) {
      selectedHandIndex = 0;
    }
    if (state.isPreview) {
      prepareTrialCard(state, cards[selectedHandIndex]);
      updateGmPreviewVariantBtn(cards[selectedHandIndex] || cards[0]);
      bookmarkPreview();
    } else if (lastHand?.code !== cards[selectedHandIndex].code || lastHand?.startedAt !== state.startedAt || lastHand?.roomId !== state.roomId) {
      lastHand = { roomId: state.roomId, startedAt: state.startedAt, code: cards[selectedHandIndex].code };
      GameHealth.storage.write(HAND_BOOKMARK, lastHand);
    }
  } else if (cards.length === 0) {
    return;
  }

  const activeIdx = typeof opts.overrideIndex === 'number' ? opts.overrideIndex : selectedHandIndex;
  const keyword = el.inputFilterCode ? el.inputFilterCode.value.trim().toUpperCase() : '';
  const usedClues = getUsedClues(state.roomId);
  // 現場口頭轉告，由玩家自行勾選。即使本卡已解開，隊友仍可能需要這條線索。
  const showReminders = isPokemonDeck(state) && !state.isPreview && state.status === 'playing';
  const openTargets = new Set(showReminders ? state.overview
    .filter(o => !o.solved && o.ownerId !== state.me.id).map(o => o.code) : []);
  function pending(card, idx) {
    const clue = card.clues[idx];
    return openTargets.has(clue.targetCode) && !clue.delivered && !usedClues.has(clueMarkKey(state, card, idx));
  }
  const pendingCount = card => showReminders ? card.clues.filter((_,i) => pending(card, i)).length : 0;

  if (!skipChrome) {
    // 水平手牌膠囊切換列
    el.handCardPills.innerHTML = singleAtlas ? '' : cards
      .map((c, idx) => {
        const hasMatch =
          keyword &&
          (c.isBadge
            ? (c.character || '').toUpperCase().includes(keyword) ||
              (c.mission && c.mission.code.toUpperCase().includes(keyword)) ||
              (c.notes || []).some((n) => n.toUpperCase().includes(keyword))
            : c.code.toUpperCase().includes(keyword) ||
              (c.cardNumber || '').includes(keyword) ||
              (c.character || '').toUpperCase().includes(keyword) ||
              c.title.toUpperCase().includes(keyword) ||
              c.clues.some(
                (cl) =>
                  (!cl.hideTarget && (cl.targetCode.toUpperCase().includes(keyword) ||
                    getCardDisplayName(state, cl.targetCode).toUpperCase().includes(keyword))) ||
                  cl.text.toUpperCase().includes(keyword)
              ));
        const isMissionCard = c.isBadge ? !!c.mission : c.type !== 'clue-only';
        const remaining = pendingCount(c);
        const label = state.isPreview && state.isDevelopmentDeck
          ? (c.solved ? '✅ ' : '') + escapeHtml(c.title)
          : c.isBadge
          ? `${c.solved ? '✅' : c.mission ? '🎯' : ''}${escapeHtml(c.character)}`
          : isPokemonDeck(state)
            ? `${c.solved ? '✓ ' : ''}${c.cardNumber ? `${escapeHtml(c.cardNumber)} ` : ''}${escapeHtml(c.character || c.title)}`
            : `${c.solved ? '✅' : isMissionCard ? '🎯' : ''}${escapeHtml(c.code)}`;
        return `
          <button type="button" class="hand-pill ${idx === selectedHandIndex ? 'active' : ''} ${c.solved ? 'solved' : isMissionCard ? 'is-mission' : ''} ${hasMatch ? 'matched' : ''}" onclick="selectHandCard(${idx})">
            ${label}${remaining ? `<span class="clue-wait-count" aria-label="待轉告 ${remaining} 條">${remaining}</span>` : ''}
          </button>`;
      })
      .join('');

    if (el.handPageIndicator) el.handPageIndicator.textContent = `${selectedHandIndex + 1}/${cards.length}`;
    if (el.btnPrevCard) el.btnPrevCard.disabled = cards.length <= 1;
    if (el.btnNextCard) el.btnNextCard.disabled = cards.length <= 1;
  }

  const card = cards[activeIdx];
  const swipeAnimClass = skipChrome
    ? ''
    : lastCardSwipeDir === 'next'
    ? 'anim-swipe-next'
    : lastCardSwipeDir === 'prev'
    ? 'anim-swipe-prev'
    : '';
  if (!skipChrome) lastCardSwipeDir = null;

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
        actionZoneHtml = `<div class="fc-approve-line">實體成品交給主持人驗收
          ${!state.isPreview && state.gmMode ? `<button class="btn btn-primary btn-xs" onclick="requestReview('${escapeHtml(m.code)}')" ${m.reviewPending?'disabled':''}>${m.reviewPending?'已通知，等待驗收':'通知主持人'}</button>` : ''}</div>`;
      } else if (m.verifyType === 'time') {
        actionZoneHtml = buildTimeWheelHtml(m.code, m.minuteStep || 1);
      } else if (m.verifyType === 'shape-seq') {
        actionZoneHtml = buildShapeSeqHtml(m.code);
      } else {
        actionZoneHtml = `
          <form class="dc-inline-answer" onsubmit="submitInlineAnswer(event, '${escapeHtml(m.code)}')">
            <input id="inline-ans-${escapeHtml(m.code)}" type="text" placeholder="輸入任務 ${escapeHtml(m.code)} 答案..." autocomplete="off" required />
            <button type="submit" class="btn btn-primary btn-sm">🔓 解鎖</button>
          </form>
          <div id="inline-fb-${escapeHtml(m.code)}" class="answer-feedback hidden"></div>`;
      }
    }

    targetEl.innerHTML = `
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
                ${card.trait ? `<div class="fc-trait-sub">${escapeHtml(card.trait)}</div>` : ''}
              </div>
            </div>
            <div class="dc-mini-tools">
              <button type="button" class="btn btn-ghost btn-xs" onclick="openCardScratchpad('${escapeHtml(card.code)}')" title="5色塗鴉草稿紙">🎨</button>
              <button type="button" class="btn ${noteOpen ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleCardNote('${escapeHtml(card.code)}')" title="文字筆記">
                ✏️${personalNote.trim() ? '●' : ''}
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
    if (!skipChrome) {
      bindTimeWheelsInContainer(targetEl);
      scrollActiveHandPillIntoView();
    }
    return;
  }

  if (isPokemonDeck(state)) {
    AtlasHand.render(targetEl, state, card, { usedClues, pending, keyword, swipeAnimClass, skipChrome });
    if (!skipChrome && !singleAtlas) scrollActiveHandPillIntoView();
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

  const isMinigameCard = card.type === 'minigame' && card.minigame;

  let answerAreaHtml = `<div class="badge-solved-bar">✨ 此謎題已破解！</div>`;
  if (!card.solved) {
    if (isMinigameCard) {
      answerAreaHtml = `
        <button type="button" class="dc-mg-status-bar" onclick="openMinigameLightbox('${escapeHtml(card.code)}')">
          <span class="dc-mg-status-text">點擊開啟互動機關開始挑戰</span>
          <span class="dc-mg-status-cta">進入機關 ▸</span>
        </button>`;
    } else if (card.type && card.type !== 'text') {
      answerAreaHtml = `
        <button type="button" class="btn btn-primary btn-full" onclick="openPuzzleModal('${escapeHtml(card.code)}')">
          🎮 開啟互動機關解謎
        </button>`;
    } else if (card.verifyType === 'time') {
      answerAreaHtml = buildTimeWheelHtml(card.code, card.minuteStep || 1);
    } else if (card.verifyType === 'shape-seq') {
      answerAreaHtml = buildShapeSeqHtml(card.code);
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
            const clueKey = clueMarkKey(state, card, idx);
            const isUsed = usedClues.has(clueKey);
            const targetDisp = cl.hideTarget ? '' : getCardDisplayName(state, cl.targetCode);
            const matchTarget =
              !cl.hideTarget &&
              keyword &&
              (cl.targetCode.toUpperCase().includes(keyword) || targetDisp.toUpperCase().includes(keyword));
            const updateMeta = !cl.hideTarget ? clueUpdateMeta.get(cl.targetCode) : null;
            const targetSolved = !!(
              !cl.hideTarget &&
              state.overview &&
              state.overview.find((o) => o.code === cl.targetCode && o.solved)
            );
            if (updateMeta && targetSolved && updateMeta.unread) {
              updateMeta.unread = false;
            }
            const isJustUpdated = !!(updateMeta && updateMeta.unread && !targetSolved);
            const updatedBadgeText = updateMeta && updateMeta.count >= 2 ? `🆕 第 ${updateMeta.count} 次更新` : '🆕 剛更新';
            return `
              <div class="clue-item ${isUsed ? 'used' : ''} ${matchTarget ? 'clue-hit' : ''} ${isJustUpdated ? 'clue-just-updated' : ''}">
                <div class="clue-header">
                  <span class="clue-target">${cl.hideTarget ? (window.Workbench.clueBadge(cl.emblemRole) || '📜 隨身密語') : `🔑 給 ${escapeHtml(targetDisp)}`}${isJustUpdated ? ` <button type="button" class="clue-updated-badge" onclick="dismissClueUpdated('${escapeHtml(cl.targetCode)}')" title="點擊標記已讀">${updatedBadgeText} ✕</button>` : ''}</span>
                  <label class="clue-used-toggle">
                    <input type="checkbox" ${isUsed ? 'checked' : ''} onchange="onToggleClueUsed('${escapeHtml(clueKey)}')" />
                    已用畢
                  </label>
                </div>
                ${
                  cl.imageUrl
                    ? `<div class="clue-body-row">
                        <div class="clue-body-text">${escapeHtml(cl.text)}</div>
                        <button type="button" class="btn btn-primary btn-sm dc-inline-lightbox-btn" onclick="openClueImage('${escapeHtml(cl.imageUrl)}', '${escapeHtml(cl.hideTarget ? '情報圖卡' : `給 ${targetDisp} 的圖卡`)}')">🖼️ 開啟圖卡</button>
                      </div>`
                    : `<div class="clue-body-text">${escapeHtml(cl.text)}</div>`
                }
              </div>`;
          })
          .join('')
      : `<div class="muted-text small">（無給他人的提示）</div>`;

  targetEl.innerHTML = `
    <article class="detective-card fairytale-card ${card.solved ? 'solved' : ''} ${swipeAnimClass}">
      <div class="dc-corner dc-tl"></div>
      <div class="dc-corner dc-tr"></div>
      <div class="dc-corner dc-bl"></div>
      <div class="dc-corner dc-br"></div>

      <div class="dc-fixed-top">
        <div class="dc-head-top">
          <div class="dc-seal-wrap">
            <span class="dc-wax-seal">${escapeHtml(card.code)}</span>
            <div class="fc-id-text">
              <h3 class="dc-title">${escapeHtml(card.character || card.title)}</h3>
              ${card.trait ? `<div class="fc-trait-sub">${escapeHtml(card.trait)}</div>` : ''}
            </div>
          </div>
          <div class="dc-mini-tools">
            <button type="button" class="btn btn-ghost btn-xs" onclick="openCardScratchpad('${escapeHtml(card.code)}')" title="5色塗鴉草稿紙">🎨</button>
            <button type="button" class="btn ${noteOpen ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleCardNote('${escapeHtml(card.code)}')" title="文字筆記">
              ✏️${personalNote.trim() ? '●' : ''}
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
        <div class="dc-puzzle-parchment ${isMinigameCard ? 'dc-puzzle-has-action' : ''}">
          <div class="dc-puzzle-row">
            <div class="dc-puzzle-col">
              ${card.character && card.title && card.character !== card.title ? `<div class="dc-mission-tag">🧩 ${escapeHtml(card.title)}</div>` : ''}
              <div class="dc-puzzle-text">${escapeHtml(card.type === 'clue-only' ? (card.puzzle || '本卡無個人任務，請主動分享上方提示支援隊友！') : card.puzzle)}</div>
            </div>
            ${
              isMinigameCard
                ? `<button type="button" class="btn btn-primary btn-sm dc-inline-lightbox-btn" onclick="openMinigameLightbox('${escapeHtml(card.code)}')" ${state.isPreview && !card.minigameState ? 'disabled' : ''}>
                    ${state.isPreview && !card.minigameState ? (card.previewLoadError ? '尚未載入' : '準備中…') : card.solved ? '🏆 查看成果' : '🕹️ 挑戰任務'}
                  </button>`
                  : ''
            }
          </div>
          ${card.hintRevealed ? `<div class="hint-box">💡 主持人提示：${escapeHtml(card.hint)}</div>` : ''}
        </div>

        ${
          card.type === 'clue-only'
            ? ''
            : `<div class="dc-clue-bar">
                <div class="dc-clue-bar-left">${clueSummaryText}</div>
              </div>`
        }

        <div class="dc-section dc-others-clues-section">
          <div class="dc-section-head">
            <h4>🗝️ 給他人的提示</h4>
          </div>
          <div class="clues-wrap">${othersCluesHtml}</div>
        </div>
      </div>

      ${answerAreaHtml ? `<div class="dc-fixed-bottom">${answerAreaHtml}</div>` : ''}
    </article>`;
  if (!skipChrome) {
    bindTimeWheelsInContainer(targetEl);
    scrollActiveHandPillIntoView();
  }
}

function renderAnswerSelector(state) {
  if (!el.selectAnswerCode) return;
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
  const isPoke = isPokemonDeck(state);
  const modalOpen = !document.getElementById('modal-overview')?.classList.contains('hidden');
  if (modalOpen) el.overviewGrid.innerHTML = state.overview
    .map(
      (o) => `
      <div class="ov-cell ${o.solved ? 'solved' : ''} ${o.isShared ? 'shared' : ''}" onclick="selectOverviewCard('${escapeHtml(o.code)}')">
        <span class="ov-code">${escapeHtml(isPoke ? o.character || o.title || o.code : o.code)}</span>
        <span class="ov-owner">${o.solved ? '✅ 已解' : escapeHtml(o.ownerName)}</span>
      </div>`
    )
    .join('');

  const allEvents = (state.chat || []).filter((m) => m.type === 'system' || m.type === 'gm');
  if (lastSeenFeedCount === null || modalOpen) {
    lastSeenFeedCount = allEvents.length;
    document.getElementById('top-overview-dot')?.classList.add('hidden');
  } else if (allEvents.length > lastSeenFeedCount) {
    document.getElementById('top-overview-dot')?.classList.remove('hidden');
  }

  const feedEl = document.getElementById('overview-feed');
  if (modalOpen && feedEl) {
    const events = allEvents.slice(-100).reverse();
    feedEl.innerHTML = events.length
      ? events
          .map(
            (m) => `
          <div class="ov-feed-item ${m.type === 'gm' ? 'is-gm' : ''}">
            <span class="ov-feed-text">${m.type === 'gm' ? `📢 ${escapeHtml(m.sender)}：` : ''}${escapeHtml(m.text)}</span>
            <span class="ov-feed-time">${escapeHtml(m.time || '')}</span>
          </div>`
          )
          .join('')
      : '<div class="empty-slot">尚無全隊解題動態</div>';
  }
}

function renderChat(state) {
  if (!el.chatMessages) return;
  const shouldScroll =
    el.chatMessages.scrollTop + el.chatMessages.clientHeight >= el.chatMessages.scrollHeight - 40;

  // Socket updates normally append just one message. Avoid dismantling
  // the scrollback or interrupting text selection with every delivery.
  const box = el.chatMessages;
  const offset = box.lastMessage ? state.chat.findIndex(m => m.id === box.lastMessage) : -1;
  const append = offset >= 0 && box.children.length >= offset + 1;
  const html = state.chat.slice(append ? offset + 1 : 0)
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
  if (append) {
    while (box.children.length > offset + 1) box.firstElementChild.remove();
    if (html) box.insertAdjacentHTML('beforeend', html);
  } else box.innerHTML = html;
  box.lastMessage = state.chat.at(-1)?.id;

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

  const markup = state.players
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
                ? `<button class="btn btn-danger btn-xs" data-name="${escapeHtml(p.name)}" onclick="reclaimOffline('${escapeHtml(p.id)}', this.dataset.name)">收回重發手牌</button>`
                : `<span class="muted-text small">${p.online ? '在線' : '離線中'}</span>`
            }
          </div>
        </li>`;
    })
    .join('');
  if (el.gamePlayerList.previousMarkup !== markup) {
    el.gamePlayerList.innerHTML = markup;
    el.gamePlayerList.previousMarkup = markup;
  }
}

function renderVictoryModal(state) {
  PartyStage.result(state);
  el.modalVictory.querySelector('.victory-scroll').scrollTop=0;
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
  let minute = Math.floor(Date.now()/60000);
  const update = () => {
    const next=Math.floor(Date.now()/60000);
    if(next!==minute && currentState?.me?.isGM) { minute=next; renderGmCards(currentState); }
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
  if (el.selectAnswerCode && [...el.selectAnswerCode.options].some((opt) => opt.value === code)) {
    el.selectAnswerCode.value = code;
    if (el.inputAnswer) {
      el.inputAnswer.focus();
      el.inputAnswer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
};

window.requestReview = cardCode => {
  socket.emit('game:review',{cardCode},res=>{
    showToast(res?.ok?'已通知主持人，請準備成品。':res?.error||'送出失敗',res?.ok?'success':'error');
  });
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
  if (!currentState || ClueExchange.blocked(currentState)) return;
  const targetCard =
    (currentState.myCards || []).find((x) => x.code === code) ||
    (currentState.sharedCards || []).find((x) => x.code === code);
  if (targetCard && isSteleMission(targetCard)) return window.openCardPropImages(code);
  if (targetCard && targetCard.type === 'minigame' && targetCard.minigame) {
    return window.openMinigameLightbox(code);
  }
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
  if(idx!==selectedHandIndex) SoundDesk.cue('flip');
  selectedHandIndex = idx;
  if (currentState) renderMyCards(currentState);
};

window.deliverClue = (fromCardCode, clueId) => {
  socket.emit('game:deliverClue', { fromCardCode, clueId }, (res) => {
    if (res && res.error) return showToast(res.error, 'error');
    showToast('📨 已將這條線索抄錄交付給對應持牌人！', 'success');
  });
};

function buildTextCardSvgUrl(card) {
  const escXml = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const raw = String(card.detailRule || card.puzzle || '請點擊下方「進入互動挑戰」開始！');
  const lines = [];
  raw.split(/\r?\n/).forEach((para) => {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      return;
    }
    for (let i = 0; i < trimmed.length; i += 21) {
      lines.push(trimmed.slice(i, i + 21));
    }
  });
  const hasRole = !!(card.character && card.character !== card.title);
  const startY = hasRole ? 305 : 265;
  const tspans = lines
    .slice(0, 11)
    .map(
      (ln, idx) =>
        `<text x="68" y="${startY + idx * 44}" font-size="27" fill="#3a2515" font-family="sans-serif">${escXml(ln)}</text>`
    )
    .join('');

  const roleBanner = hasRole
    ? `<rect x="65" y="164" width="670" height="58" rx="14" fill="#fef3c7" stroke="#e5b869" stroke-width="2"/>
       <text x="86" y="201" font-size="24" font-weight="bold" fill="#78350f" font-family="sans-serif">⭐ 角色：${escXml(card.character)}　｜　${escXml((card.trait || '').slice(0, 20))}</text>`
    : '';

  const headerLeft = hasRole
    ? `<text x="68" y="108" font-size="38" font-weight="bold" fill="#4a2611" font-family="sans-serif">◓ ${escXml(card.title || card.character)}</text>`
    : `<rect x="65" y="70" width="130" height="52" rx="26" fill="#b52b2b"/>
       <text x="130" y="106" text-anchor="middle" font-size="28" font-weight="bold" fill="#fff6df" font-family="sans-serif">${escXml(card.code)}</text>
       <text x="215" y="108" font-size="38" font-weight="bold" fill="#4a2611" font-family="sans-serif">${escXml(card.title || card.code)}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="860" viewBox="0 0 800 860">
    <rect width="800" height="860" rx="28" fill="#fbf3e2" stroke="#c9933b" stroke-width="10"/>
    <rect x="24" y="24" width="752" height="812" rx="18" fill="none" stroke="#d9b26f" stroke-width="3" stroke-dasharray="10 6"/>
    ${headerLeft}
    <line x1="65" y1="144" x2="735" y2="144" stroke="#c9933b" stroke-width="3"/>
    ${roleBanner}
    <text x="68" y="${hasRole ? 256 : 206}" font-size="23" font-weight="bold" fill="#8c4a11" font-family="sans-serif">📜 任務規則說明</text>
    ${tspans}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Both GM and player views wait for the last branch, never the looping light effect.
function renderLaserMiss(container, card, action, result, canOperate, runAction, preview) {
  if (card.minigame !== 'laser-array' || action !== 'fire' || !result.hitTrap) return false;
  window.MinigameUI.renderIntoSlot(container, card, canOperate, false, runAction, {
    type: 'laser-miss',
    onArrival() {
      playFxSound('wrong');
      triggerHaptic([80, 40, 80]);
      triggerScreenFlash('wrong');
    },
    message: result.message,
  }, preview);
  return true;
}

// A response can arrive after close, reset, transfer or even reopening the same card.
const missionViews = new WeakMap();
const pendingViews = new WeakMap();
function disposeView(slot) {
  pendingViews.delete(slot);
  missionViews.delete(slot);
  window.MinigameUI?.disposeSlot(slot);
}

function beginMissionView(slot, card, canOperate) {
  let view = missionViews.get(slot);
  if (!view || view.code !== card.code || view.canOperate !== canOperate) {
    if (view) disposeView(slot);
    view = { code: card.code, canOperate };
    missionViews.set(slot, view);
  }
  const active = () => missionViews.get(slot) === view;
  const snapshot = JSON.stringify([card.solved, card.twinRole, card.shadowRole, card.minigameState]);
  if (view.snapshot === snapshot && slot.childElementCount) return null;
  view.snapshot = snapshot;
  return active;
}

function sendMissionAction(card, action, payload, active, done) {
  if (!socket.connected) return done({error:'連線中斷，請等重新連線後再操作。'});
  socket.timeout(10000).emit('game:minigameAction', { cardCode: card.code, action, payload }, (err, res) => {
    if (!active()) return;
    if (err) {
      GameHealth.record('操作逾時', card, action);
      return done({error:'尚未收到操作結果，請確認盤面後再試。'});
    }
    if (res?.revision != null) {
      res.clientState = syncedMission(card.code, res.revision);
      if (!res.clientState) return done({ error: '正在重新同步盤面。' });
    }
    if (res?.solved) GameHealth.record('過關', card);
    done(res);
  });
}

// A shared card remains visible in the list without streaming the board
// until its reader opens it. Rejoining or showing a hidden tab fetches it anew.
let watchedCode = null;
socket.on('disconnect', () => { watchedCode = null; });
function watchShared(code) {
  if (!socket.connected || currentState?.isPreview || !currentState || watchedCode === code) return;
  watchedCode = code;
  socket.timeout(10000).emit('sync:watchShared', { cardCode:code, startedAt:currentState.startedAt }, (err,res) => {
    if (code && watchedCode === code && (err || !res?.ok)) {
      closePropViewer();
      showToast(res?.error || '暫時無法觀看，請重新開啟共享卡。', 'error');
    }
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) watchShared(null);
  else if (currentState && !el.modalPropViewer.classList.contains('hidden')) refreshOpenMission(currentState);
});

function renderMinigameIntoContainer(containerEl, cardCode) {
  if (!containerEl || !currentState) return;
  const myCard = (currentState.myCards || []).find((c) => c.code === cardCode);
  const sharedCard = (currentState.sharedCards || []).find((c) => c.code === cardCode);
  const card = myCard || sharedCard;
  if (!card) {
    watchShared(null);
    disposeView(containerEl);
    containerEl.textContent = '這張牌已不在手上或共享區。';
    return;
  }
  const watching = !myCard && !currentState.isPreview;
  watchShared(watching && !document.hidden ? cardCode : null);
  if (!MissionAssets.ready(card.minigame)) {
    if (pendingViews.get(containerEl)?.cardCode === cardCode) return;
    const view = { cardCode };
    pendingViews.set(containerEl, view);
    containerEl.textContent = '正在準備機關…';
    prepareMission(card.minigame).then(() => {
      if (pendingViews.get(containerEl) !== view) return;
      pendingViews.delete(containerEl);
      renderMinigameIntoContainer(containerEl, cardCode);
    }, () => {
      if (pendingViews.get(containerEl) !== view) return;
      pendingViews.delete(containerEl);
      const retry = document.createElement('button');
      retry.className = 'btn btn-primary';
      retry.textContent = '下載失敗，點此重試';
      retry.onclick = () => renderMinigameIntoContainer(containerEl, cardCode);
      containerEl.replaceChildren(retry);
    });
    return;
  }
  if (watching && !card.minigameState) {
    disposeView(containerEl);
    containerEl.textContent = '正在同步共享盤面…';
    return;
  }

  const canOperate = !!myCard || !!currentState.isPreview;
  const active = beginMissionView(containerEl, card, canOperate);
  if (!active) return;
  const runAction = async (action, payload, settled) => {
    if (!active()) return;
    GameHealth.record('操作', card, action);
    if (currentState.isPreview) {
      const res = card.minigameState
        ? await syncGmPreviewMinigame(card, 'action', card.previewVariantIndex || 0, action, payload)
        : window.MinigameUI.handlePreviewAction(card, action, payload);
      if (!active()) {
        if (res?.solved && currentState?.myCards?.includes(card)) renderMyCards(currentState);
        return;
      }
      settled?.(res);
      if (res?.solved) GameHealth.record('過關', card);
      if (!res || res.error) return showToast((res && res.error) || '操作失敗', 'error');
      if (renderLaserMiss(containerEl, card, action, res, canOperate, runAction, true)) return;
      const isErr = !!(res.rerolled || res.hitTrap || res.wrongSubmit);
      const fb = res.message
        ? {
            text: res.message,
            blocked: res.hitWall,
            type: res.solved || res.floorCleared ? 'ok' : isErr ? 'err' : '',
            floorCleared: !!res.floorCleared,
            conflictIds: res.conflictIds || [],
            conflictSide: res.conflictSide || null,
          }
        : null;
      if (res.solved) {
        card.solved = true;
        card.solvedBy = '預覽試玩';
        pendingLightboxCelebrate = { cardCode: card.code, message: res.message || '🎉 任務達成！' };
        const delayMs = card.minigame === 'river-crossing' ? 650 : 0;
        setTimeout(() => {
          if (!active()) return;
          playFxSound('key');
          triggerScreenFlash('unlock');
        }, delayMs);
      } else if (res.floorCleared) {
        playFxSound('floor-up');
      } else if (res.rerolled) {
        showRerollAlertModal({
          role: 'task',
          failedAssay: card.minigame === 'balance-scale' && res.wrongSubmit,
          title: '金幣已重新洗牌，輕重情報不變',
          targetLabel: card.title || '',
          message: res.message || '請重新秤重兩次。',
        });
        if (res.cooldownMs && window.MinigameUI.setCooldown) {
          window.MinigameUI.setCooldown(card.code, res.cooldownMs);
        }
      } else if (isErr) {
        playFxSound(card.minigame === 'chemistry-lab' ? 'chem-boom' : 'wrong');
        triggerScreenFlash('wrong');
        if (res.cooldownMs && window.MinigameUI.setCooldown) {
          window.MinigameUI.setCooldown(card.code, res.cooldownMs);
        }
      }
      window.MinigameUI.renderIntoSlot(containerEl, card, canOperate, !!card.solved, runAction, fb, true);
      if (res.solved) {
        showMinigameVictoryOverlay(card, res.message || '🎉 任務達成！');
      } else if (card.solved) {
        setHandReturn(el.btnClosePv, true);
      }
      return;
    }

    sendMissionAction(card, action, payload, active, (res) => {
      settled?.(res);
      if (!res || res.error) {
        if (res && res.cooldownMs && window.MinigameUI.setCooldown) {
          window.MinigameUI.setCooldown(card.code, res.cooldownMs);
          window.MinigameUI.renderIntoSlot(containerEl, card, canOperate, !!card.solved, runAction, { text: res.error, type: 'err' }, false);
        }
        return showToast((res && res.error) || '操作失敗', 'error');
      }
      if (res.clientState) card.minigameState = res.clientState;
      if (renderLaserMiss(containerEl, card, action, res, canOperate, runAction, false)) {
        renderMyCards(currentState);
        return;
      }
      const isErr = !!(res.rerolled || res.hitTrap || res.wrongSubmit);
      if (res.solved) {
        lastSelfSolvedAt = Date.now();
        card.solved = true;
        pendingLightboxCelebrate = { cardCode: card.code, message: res.message || '🎉 任務達成！' };
        const delayMs = card.minigame === 'river-crossing' ? 650 : 0;
        setTimeout(() => {
          if (!active()) return;
          playFxSound('key');
          triggerScreenFlash('unlock');
        }, delayMs);
      } else if (res.floorCleared) {
        playFxSound('floor-up');
      } else if (res.rerolled) {
        showRerollAlertModal({
          role: 'task',
          failedAssay: card.minigame === 'balance-scale' && res.wrongSubmit,
          title: '金幣已重新洗牌，輕重情報不變',
          targetLabel: card.title || '',
          message: res.message || '請重新秤重兩次。',
        });
        if (res.cooldownMs && window.MinigameUI.setCooldown) {
          window.MinigameUI.setCooldown(card.code, res.cooldownMs);
        }
      } else if (isErr) {
        playFxSound(card.minigame === 'chemistry-lab' ? 'chem-boom' : 'wrong');
        triggerHaptic([80, 40, 80]);
        triggerScreenFlash('wrong');
        if (res.cooldownMs && window.MinigameUI.setCooldown) {
          window.MinigameUI.setCooldown(card.code, res.cooldownMs);
        }
      }
      const fb = res.message
        ? {
            text: res.message,
            blocked: res.hitWall,
            type: res.solved || res.floorCleared ? 'ok' : isErr ? 'err' : '',
            floorCleared: !!res.floorCleared,
            conflictIds: res.conflictIds || [],
            conflictSide: res.conflictSide || null,
          }
        : null;
      window.MinigameUI.renderIntoSlot(
        containerEl,
        card,
        canOperate,
        !!res.solved || !!card.solved,
        runAction,
        fb,
        false
      );
      if (res.solved) {
        showMinigameVictoryOverlay(card, res.message || '🎉 任務達成！');
      } else {
        if (card.solved) setHandReturn(el.btnClosePv, true);
        renderMyCards(currentState);
      }
    });
  };

  window.MinigameUI.renderIntoSlot(
    containerEl,
    card,
    canOperate,
    !!card.solved,
    runAction,
    null,
    !!currentState.isPreview
  );
  if (containerEl.childElementCount === 0) {
    containerEl.classList.remove('hidden');
    containerEl.textContent = currentState.isPreview
      ? `無法載入預覽盤面（${card.previewLoadError || '缺少關卡資料'}）。請使用最新版伺服器重新開啟主持人預覽。`
      : '無法取得這關的盤面。請重新整理頁面；若仍無法開啟，請由主持人在最新版伺服器重新開局。';
    return;
  }
  setHandReturn(el.btnClosePv, card.solved);
}

window.openMinigameLightbox = (cardCode) => {
  if (!currentState || ClueExchange.blocked(currentState)) return;
  const card =
    (currentState.myCards || []).find((c) => c.code === cardCode) ||
    (currentState.sharedCards || []).find((c) => c.code === cardCode);
  if (!card) return;

  const items = [
    {
      code: `${card.code}_mg`,
      label: '🕹️ 互動機關',
      virtualTool: 'minigame',
      cardCode: card.code,
    },
  ];

  const title = card.character && ['prism-relay', 'shadow-maze'].includes(card.minigame)
    ? card.title?.split('・')[0] : card.title;
  const titleName = card.character ? `${card.character}｜${title || '互動機關'}` : title || card.code;
  openPropViewer({
    title: `🕹️ ${titleName}`,
    items,
    activeIdx: 0,
    hideTabs: true,
  });
};

window.openClueImage = (imageUrl, title) => {
  if (!imageUrl) return;
  openPropViewer({
    title: `🖼️ ${title || '情報圖卡'}`,
    items: [{ imageUrl, label: title || '圖卡', hideToolbar: true }],
    activeIdx: 0,
    readOnly: true,
    hideTabs: true,
  });
};

window.openCardPropImages = (cardCode) => {
  if (!currentState || ClueExchange.blocked(currentState)) return;
  const card =
    (currentState.myCards || []).find((c) => c.code === cardCode) ||
    (currentState.sharedCards || []).find((c) => c.code === cardCode);
  if (!card || !card.propImages || card.propImages.length === 0) return;
  const label = card.character || card.title || card.code;
  if (isPokemonDeck(currentState) && isSteleMission(card)) {
    const image = card.propImages.find((item) => item.code === 'P_STELE');
    openPropViewer({
      title: card.title,
      items: [{ imageUrl: image.url, stele: card }],
      readOnly: true,
      hideTabs: true,
    });
    return;
  }
  openPropViewer({
    title: `🖼️ ${label}｜道具圖（可手繪劃記）`,
    items: card.propImages,
    activeIdx: 0,
  });
};

function isSteleMission(card) {
  return card.propImages?.some((item) => item.code === 'P_STELE');
}

window.openCardScratchpad = (cardCode) => {
  if (!currentState) return;
  const card = (currentState.myCards || []).find((c) => c.code === cardCode);
  const label = card ? card.character || card.title || card.code : cardCode;
  openPropViewer({
    title: `🎨 ${label}｜5 色塗鴉草稿紙`,
    items: [],
    blankKey: cardCode,
    titleLabel: label,
  });
};

window.gmInspectPlayerInk = (playerId) => {
  if (!currentState || !currentState.gmPlayerInks) return;
  const playerInks = currentState.gmPlayerInks.filter((i) => i.playerId === playerId);
  if (playerInks.length === 0) return showToast('該玩家目前還沒有畫板筆跡', 'info');
  const pName = playerInks[0].playerName || '玩家';
  openPropViewer({
    title: `🎨 ${pName} 的即時畫板（唯讀）`,
    items: playerInks.map((i) => ({ ...i, code: i.inkKey })),
    activeIdx: 0,
    readOnly: true,
    inspectPlayerId: playerId,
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
  submitPokemonAnswer(cardCode, input, fb);
};

function submitPokemonAnswer(cardCode, input, fb) {
  if (!input) return;
  const answer = input.value.trim();
  if (!answer) return;
  const showWrongAnswer = (message) => {
    if (fb) {
      fb.textContent = message;
      fb.classList.add('error');
      fb.classList.remove('hidden');
    }
    triggerAnim(input, 'anim-shake');
    triggerPlayerWrongFx(message);
  };

  if (currentState && currentState.isPreview) {
    const res = verifyPreviewAnswer(cardCode, answer);
    if (res?.correct) {
      triggerPlayerSolveFx(cardCode);
      showToast(`🎉 ${cardCode} 預覽解鎖成功！`, 'success');
      input.value = '';
    } else {
      showWrongAnswer(res?.message || '答案不正確！');
    }
    return;
  }

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      showWrongAnswer(res.error);
      return;
    }
    if (res.correct) {
      triggerPlayerSolveFx(cardCode);
      showToast(`🎉 ${cardCode} 解鎖成功！`, 'success');
      input.value = '';
    } else {
      showWrongAnswer(res.message || '答案不正確，請再試試！');
    }
  });
}

window.dismissClueUpdated = (targetCode) => {
  if (!currentState || !targetCode) return;
  const meta = clueUpdateMeta.get(targetCode);
  if (meta && meta.unread) {
    meta.unread = false;
    if (typeof window.playFxSound === 'function') window.playFxSound('pop');
    renderMyCards(currentState);
    if (activePuzzleCode) renderPuzzleModal(currentState);
  }
};

window.onToggleClueUsed = (clueKey) => {
  if (!currentState) return;
  if (toggleUsedClue(currentState.roomId, clueKey)) {
    const [cardCode, idxStr] = String(clueKey).split('_');
    const idx = Number(idxStr);
    const card = (currentState.myCards || []).find((c) => c.code === cardCode);
    const cl = card && Array.isArray(card.clues) ? card.clues[idx] : null;
    if (cl && cl.targetCode) {
      const meta = clueUpdateMeta.get(cl.targetCode);
      if (meta) meta.unread = false;
    }
  }
  renderMyCards(currentState);
  if (activePuzzleCode) renderPuzzleModal(currentState);
};

window.selectOverviewCard = (code) => {
  if (!currentState) return;
  const item = currentState.overview.find((o) => o.code === code);
  if (!item) return;

  const isGM = !!(currentState.me && currentState.me.isGM);
  const isPoke = isPokemonDeck(currentState);
  const displayName = isPoke ? (item.character || item.title || item.code) : `${item.code} · ${item.title}`;
  const statusBadges = [];
  if (item.mgFloor) statusBadges.push(`<span class="ov-stat-pill">🏢 ${escapeHtml(item.mgFloor)}</span>`);
  else if (item.type === 'minigame' && !item.solved) statusBadges.push(`<span class="ov-stat-pill">🎮 互動機關進行中</span>`);
  if (item.isShared) statusBadges.push(`<span class="ov-stat-pill">🖥️ 已共享至桌面</span>`);

  el.overviewDetail.classList.remove('hidden');
  el.overviewDetail.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; gap:8px;">
      <strong>${escapeHtml(displayName)}</strong>
      <span class="muted-text small">${item.solved ? `✅ 由 ${escapeHtml(item.solvedBy || '')} 解開` : `持牌人：${escapeHtml(item.ownerName)}`}</span>
    </div>
    ${statusBadges.length ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">${statusBadges.join('')}</div>` : ''}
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
  const target = currentState.deckCards.find((c) => c.code === code);
  const groupCodes =
    target && target.linkedGroup
      ? currentState.deckCards.filter((c) => c.linkedGroup === target.linkedGroup).map((c) => c.code)
      : [code];
  const selected = new Set(currentState.deckCards.filter((c) => c.selected).map((c) => c.code));
  const shouldRemove = selected.has(code);
  groupCodes.forEach((gc) => {
    if (shouldRemove) selected.delete(gc);
    else selected.add(gc);
  });
  // 若選入 4 線索任務（如夢幻 MG10）且總牌數不足 5 張，自動從純情報卡補滿至 5 張
  if (!shouldRemove && target && (target.clueCount || 0) >= 4 && selected.size < 5) {
    const fillers = currentState.deckCards.filter((c) => c.type === 'clue-only' && !selected.has(c.code));
    for (const f of fillers) {
      if (selected.size >= 5) break;
      selected.add(f.code);
    }
  }
  emitSelectCards([...selected]);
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
  const card = currentState.gmCards?.find(c => c.code === cardCode);
  if (!confirm(`要向全場發送《${card?.title || cardCode}》的提示嗎？\n\n${card?.customHint || card?.hint || ''}`)) return;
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
  const card = currentState.gmCards?.find(c=>c.code===cardCode);
  const target = card?.linkedGroup ? '《'+card.title.split('・')[0]+'》雙方一起' : cardCode;
  if (!confirm(`確定要將 ${target} 設為「強制過關」嗎？此操作無法復原。`)) return;
  socket.emit('gm:forceSolve', { cardCode }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已將 ${cardCode} 強制過關！`, 'success');
  });
};

// ===== 大螢幕復盤解說 ＋ GM 手機簡報遙控器 =====
function emitGmDebrief(payload) {
  socket.emit('gm:debriefControl', payload, (res) => {
    if (res && res.error) showToast(res.error, 'error');
  });
}

function emitBoardDebrief(payload) {
  socket.emit('board:debriefControl', payload, (res) => {
    if (res && res.error) showToast(res.error, 'error');
  });
}

if (el.btnGmFinishDebrief) {
  el.btnGmFinishDebrief.addEventListener('click', () => {
    if (!currentState) return;
    if (currentState.status !== 'finished') {
      if (!confirm('確定要結束本局並開啟「大螢幕復盤解說」嗎？結束後玩家將無法再送出答案。')) return;
      socket.emit('gm:finishGame', { enterDebrief: true }, (res) => {
        if (res && res.error) return showToast(res.error, 'error');
        showToast('🎓 已結束本局並啟動大螢幕復盤！', 'success');
      });
    } else {
      const active = !!(currentState.debrief && currentState.debrief.active);
      emitGmDebrief({ action: active ? 'exit' : 'enter' });
    }
  });
}

if (el.btnRemoteToggleMode) {
  el.btnRemoteToggleMode.addEventListener('click', () => {
    const active = !!(currentState && currentState.debrief && currentState.debrief.active);
    emitGmDebrief({ action: active ? 'exit' : 'enter' });
  });
}
if (el.btnRemotePrev) el.btnRemotePrev.addEventListener('click', () => emitGmDebrief({ action: 'prev' }));
if (el.btnRemoteNext) el.btnRemoteNext.addEventListener('click', () => emitGmDebrief({ action: 'next' }));
if (el.btnRemoteAnswer) el.btnRemoteAnswer.addEventListener('click', () => emitGmDebrief({ action: 'toggleAnswer' }));
if (el.btnRemoteInk) el.btnRemoteInk.addEventListener('click', () => emitGmDebrief({ action: 'toggleInk' }));
if (el.gmRemoteSelect) {
  el.gmRemoteSelect.addEventListener('change', () => {
    const idx = Number(el.gmRemoteSelect.value);
    if (Number.isFinite(idx)) emitGmDebrief({ action: 'goto', index: idx });
  });
}

if (el.btnBoardDebriefToggle) {
  el.btnBoardDebriefToggle.addEventListener('click', () => {
    const active = !!(boardState && boardState.debrief && boardState.debrief.active);
    emitBoardDebrief({ action: active ? 'exit' : 'enter' });
  });
}
if (el.btnBdPrev) el.btnBdPrev.addEventListener('click', () => emitBoardDebrief({ action: 'prev' }));
if (el.btnBdNext) el.btnBdNext.addEventListener('click', () => emitBoardDebrief({ action: 'next' }));
if (el.btnBdToggleAnswer) el.btnBdToggleAnswer.addEventListener('click', () => emitBoardDebrief({ action: 'toggleAnswer' }));
if (el.btnBdToggleInk) el.btnBdToggleInk.addEventListener('click', () => emitBoardDebrief({ action: 'toggleInk' }));

window.boardDebriefGoto = (idx) => emitBoardDebrief({ action: 'goto', index: idx });
window.boardDebriefSetProp = (pIdx) => emitBoardDebrief({ action: 'setProp', propIndex: pIdx });
window.gmDebriefSetProp = (pIdx) => emitGmDebrief({ action: 'setProp', propIndex: pIdx });

// 大螢幕鍵盤快捷鍵（講台簡報筆 / 方向鍵換題、空白鍵揭曉正解）
document.addEventListener('keydown', (e) => {
  if (!isBoardMode || !boardState || boardState.status !== 'finished') return;
  if (!boardState.debrief || !boardState.debrief.active) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault();
    emitBoardDebrief({ action: 'prev' });
  } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
    e.preventDefault();
    emitBoardDebrief({ action: 'next' });
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    emitBoardDebrief({ action: 'toggleAnswer' });
  }
});

function renderGmDebriefRemote(state) {
  const isFinished = state.status === 'finished';
  const d = state.debrief || { active: false, index: 0, showAnswer: false, showInk: false, propIndex: 0 };

  if (el.btnGmFinishDebrief) {
    el.btnGmFinishDebrief.textContent = !isFinished
      ? '🎓 結束並復盤'
      : d.active
      ? '🏆 切回結算'
      : '🎓 大螢幕復盤';
  }
  if (!el.gmDebriefRemote) return;
  el.gmDebriefRemote.classList.toggle('hidden', !isFinished);
  if (!isFinished) return;

  el.gmRemoteStatus.textContent = d.active ? '大螢幕正處於「復盤解說模式」' : '本局已結束，可隨時啟動大螢幕復盤';
  el.btnRemoteToggleMode.textContent = d.active ? '🏆 切回結算看板' : '📺 啟動大螢幕復盤';
  el.gmRemoteControls.classList.toggle('hidden', !d.active);
  if (!d.active) return;

  const cards = state.gmCards || [];
  const total = cards.length;
  const idx = total > 0 ? Math.max(0, Math.min(total - 1, d.index || 0)) : 0;
  const cur = cards[idx];

  el.gmRemoteSlideTitle.textContent = total > 0 ? `${idx + 1} / ${total}` : '0 / 0';
  el.gmRemoteSelect.innerHTML = cards
    .map(
      (c, i) =>
        `<option value="${i}" ${i === idx ? 'selected' : ''}>${c.solved ? '✅' : '🔒'} ${escapeHtml(c.code)} · ${escapeHtml(c.title)}</option>`
    )
    .join('');

  el.btnRemoteAnswer.textContent = d.showAnswer ? '🙈 隱藏正解' : '👁️ 揭曉正解';
  el.btnRemoteInk.textContent = d.showInk ? '✏️ 隱藏學生筆跡' : '✏️ 疊加學生筆跡';

  const propImgs = (cur && cur.propImages) || [];
  if (propImgs.length > 1) {
    el.gmRemoteProps.classList.remove('hidden');
    el.gmRemoteProps.innerHTML = propImgs
      .map(
        (p, pi) =>
          `<button type="button" class="btn ${pi === (d.propIndex || 0) ? 'btn-primary' : 'btn-ghost'} btn-xs" onclick="gmDebriefSetProp(${pi})">${escapeHtml(p.label || p.code)}</button>`
      )
      .join('');
  } else {
    el.gmRemoteProps.classList.add('hidden');
    el.gmRemoteProps.innerHTML = '';
  }
}

function drawDebriefInkOverlay(canvas, inkEntries) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!Array.isArray(inkEntries) || inkEntries.length === 0) return;

  const w = canvas.width;
  const h = canvas.height;
  for (const entry of inkEntries) {
    for (const stroke of entry.strokes || []) {
      const pts = stroke.points || [];
      if (pts.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color || '#ef4444';
      ctx.lineWidth = Math.max(2, (stroke.width || 4) * (w / 900));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x * w, pts[0].y * h);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * w, pts[i].y * h);
      }
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x * w + 0.5, pts[0].y * h + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}

let lastDebriefVisualKey = '';

function renderBoardDebrief(bState) {
  const items = bState.debriefItems || [];
  const d = bState.debrief || { active: true, index: 0, showAnswer: false, showInk: false, propIndex: 0 };
  if (items.length === 0) return;

  const idx = Math.max(0, Math.min(items.length - 1, d.index || 0));
  const item = items[idx];

  // 1. 頂部 20 題快速切換膠囊
  el.boardDebriefPills.innerHTML = items
    .map(
      (it, i) => `
      <button type="button" class="bd-pill ${it.solved ? 'solved' : ''} ${i === idx ? 'active' : ''}" onclick="boardDebriefGoto(${i})">
        ${it.solved ? '✅' : '🔒'} ${escapeHtml(it.code)}
      </button>`
    )
    .join('');
  const activePill = el.boardDebriefPills.querySelector('.bd-pill.active');
  if (activePill && typeof activePill.scrollIntoView === 'function') {
    activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  // 2. 左欄：題目資訊與線索關聯
  el.bdCode.textContent = `${item.code}（${idx + 1}/${items.length}）`;
  el.bdStatus.textContent = item.solved
    ? item.forceSolved
      ? `✅ GM 審核過關`
      : `✅ 由 ${item.solvedBy || '玩家'} 破解`
    : '🔒 本局尚未破解';
  el.bdStatus.classList.toggle('unsolved', !item.solved);
  el.bdOwner.textContent = `原持牌：${item.ownerName || '未分配'}`;
  el.bdTitle.textContent = item.title || item.character || item.code;
  el.bdPuzzle.textContent = item.puzzle || '（無題目敘述）';

  const relLines = [];
  for (const pr of item.props || []) {
    relLines.push(`📦 道具：${pr}`);
  }
  for (const rn of item.relatedNotes || []) {
    relLines.push(`🤝 隊友「${rn.label}」：${rn.text}`);
  }
  if (relLines.length > 0) {
    el.bdRelatedWrap.classList.remove('hidden');
    el.bdRelatedList.innerHTML = relLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  } else {
    el.bdRelatedWrap.classList.add('hidden');
    el.bdRelatedList.innerHTML = '';
  }

  // 3. 互動式正解揭曉區
  const showAns = !!d.showAnswer;
  el.btnBdToggleAnswer.textContent = showAns ? '🙈 隱藏正解與提示' : '👁️ 揭曉正解與解題提示';
  el.bdAnswerBox.classList.toggle('hidden', !showAns);
  if (showAns) {
    el.bdAnswerText.textContent =
      item.verifyType === 'gm-approve'
        ? '🛠️ 實體成品驗收題（現場檢視過關）'
        : (item.answers || []).join(' ／ ') || '（無預設文字答案）';
    el.bdHintText.textContent = item.hint ? `💡 解析提示：${item.hint}` : '';
  }

  // 4. 右欄：道具圖 ＋ 學生筆跡疊加 ＋ 互動模擬器
  const props = item.propImages || [];
  const pIdx = props.length > 0 ? Math.max(0, Math.min(props.length - 1, d.propIndex || 0)) : 0;
  const activeProp = props[pIdx] || null;

  el.bdPropTabs.innerHTML = props
    .map(
      (p, pi) =>
        `<button type="button" class="btn ${pi === pIdx ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="boardDebriefSetProp(${pi})">${escapeHtml(p.label || p.code)}</button>`
    )
    .join('');

  const matchingInks = activeProp && activeProp.url
    ? (item.inkEntries || []).filter((ink) => ink.url === activeProp.url)
    : [];

  if (activeProp && activeProp.url) {
    el.btnBdToggleInk.classList.remove('hidden');
    el.btnBdToggleInk.textContent = d.showInk
      ? `✏️ 隱藏學生筆跡（${matchingInks.length} 人）`
      : `✏️ 疊加學生筆跡（${matchingInks.length} 人）`;
    el.btnBdToggleInk.disabled = matchingInks.length === 0;
    el.bdInkMeta.textContent =
      matchingInks.length > 0
        ? `畫記玩家：${matchingInks.map((x) => x.playerName).join('、')}`
        : '本圖尚無學生畫記';
  } else {
    el.btnBdToggleInk.classList.add('hidden');
    el.bdInkMeta.textContent = '';
  }

  const visualKey = `${item.code}|${pIdx}|${activeProp ? activeProp.virtualTool || activeProp.url : 'none'}|${d.showInk ? 'ink1' : 'ink0'}|${matchingInks.map((x) => x.updatedAt).join(',')}`;
  if (visualKey === lastDebriefVisualKey) return;
  lastDebriefVisualKey = visualKey;

  restoreVirtualToolsHome();
  el.bdStage.innerHTML = '';

  if (activeProp && activeProp.virtualTool === 'fib-clock') {
    const fibEl = document.getElementById('pv-virtual-fib');
    if (fibEl) {
      fibEl.classList.remove('hidden');
      el.bdStage.appendChild(fibEl);
      initFibClockTicks();
      renderFibClock();
    }
  } else if (activeProp && activeProp.virtualTool === 'four-hole-card') {
    const fhcEl = document.getElementById('pv-virtual-four-hole');
    if (fhcEl) {
      fhcEl.classList.remove('hidden');
      el.bdStage.appendChild(fhcEl);
      initFourHoleCard();
    }
  } else if (activeProp && activeProp.virtualTool === 'shadow-blocks') {
    const sbEl = document.getElementById('pv-virtual-shadow-blocks');
    if (sbEl) {
      sbEl.classList.remove('hidden');
      el.bdStage.appendChild(sbEl);
      initShadowBlocksTool({
        readOnly: true,
        isPreview: false,
        isDebrief: true,
        showAnswer: !!d.showAnswer,
        studentSolution: item.studentShadowBlocks || null,
      });
    }
  } else if (activeProp && activeProp.url) {
    const wrap = document.createElement('div');
    wrap.className = 'bd-img-wrap';
    const img = document.createElement('img');
    img.src = activeProp.url;
    img.alt = activeProp.label || item.code;
    const canvas = document.createElement('canvas');
    wrap.appendChild(img);
    wrap.appendChild(canvas);
    el.bdStage.appendChild(wrap);

    const syncCanvas = () => {
      canvas.width = img.naturalWidth || 900;
      canvas.height = img.naturalHeight || 650;
      if (d.showInk) {
        drawDebriefInkOverlay(canvas, matchingInks);
      } else {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    if (img.complete && img.naturalWidth) syncCanvas();
    else img.onload = syncCanvas;
  } else {
    const hasPhys = (item.props || []).length > 0;
    el.bdStage.innerHTML = `
      <div class="bd-physical-placeholder">
        <div class="bd-phys-icon">${hasPhys ? '📦' : '💬'}</div>
        <h3>${hasPhys ? '實體道具題（現場實物展示）' : '角色線索推理題'}</h3>
        <p>${
          hasPhys
            ? escapeHtml((item.props || []).join('\n'))
            : '本題無需額外圖檔，請依角色提示與隊友口頭線索共同推理！'
        }</p>
      </div>`;
  }
}

// ===== B5 阿拉丁：4×4×4 互動 3D 積木模擬器（Shadow Blocks） =====
const SB_PIECES_DEF = [
  { id: 'black',  name: '黑', count: 6, color: '#52525b', top: '#71717a', side: '#3f3f46', edge: '#cbd5e1', base: [[0,0,0],[0,1,0],[0,2,0],[0,3,0],[1,3,0],[2,3,0]] },
  { id: 'yellow', name: '黃', count: 5, color: '#eab308', top: '#fde047', side: '#ca8a04', edge: 'rgba(15, 23, 42, 0.65)', base: [[0,0,0],[1,0,0],[2,0,0],[3,0,0],[0,1,0]] },
  { id: 'white',  name: '白', count: 5, color: '#e2e8f0', top: '#ffffff', side: '#cbd5e1', edge: 'rgba(15, 23, 42, 0.55)', base: [[0,0,0],[1,0,0],[1,1,0],[2,1,0],[2,2,0]] },
  { id: 'brown',  name: '棕', count: 5, color: '#9a4a16', top: '#b45309', side: '#78350f', edge: '#e2c4a8', base: [[0,0,0],[1,0,0],[2,0,0],[3,0,0],[1,1,0]] },
  { id: 'green',  name: '綠', count: 4, color: '#16a34a', top: '#4ade80', side: '#15803d', edge: 'rgba(15, 23, 42, 0.65)', base: [[0,0,0],[1,0,0],[2,0,0],[0,1,0]] },
  { id: 'blue',   name: '藍', count: 2, color: '#2563eb', top: '#60a5fa', side: '#1d4ed8', edge: 'rgba(15, 23, 42, 0.65)', base: [[0,0,0],[1,0,0]] },
];

// 一組經數學、重力支撐與質心平衡驗證之參考範例解（每塊積木皆穩穩站立不傾倒）
const SB_DEMO_SOLUTION = [
  { id: 'black',  cells: [[0,0,0],[0,1,0],[0,2,0],[0,3,0],[1,3,0],[2,3,0]] },
  { id: 'yellow', cells: [[0,0,3],[0,1,3],[1,0,3],[2,0,3],[3,0,3]] },
  { id: 'white',  cells: [[0,0,1],[0,0,2],[1,0,0],[1,0,1],[2,0,0]] },
  { id: 'brown',  cells: [[3,2,2],[3,3,0],[3,3,1],[3,3,2],[3,3,3]] },
  { id: 'green',  cells: [[2,2,0],[3,0,0],[3,1,0],[3,2,0]] },
  { id: 'blue',   cells: [[3,1,3],[3,2,3]] },
];

const SB_TARGETS_CLIENT = {
  front: [[1,1,1,1],[1,0,1,1],[1,0,0,1],[1,1,1,1]],
  top:   [[1,1,1,1],[1,1,0,1],[1,0,0,1],[1,1,1,1]],
  left:  [[1,1,1,1],[1,0,1,1],[1,0,0,1],[1,1,1,1]],
};

const sbState = {
  initialized: false,
  readOnly: false,
  isPreview: false,
  isDebrief: false,
  studentSolution: null,
  yaw: -0.62,
  pitch: 0.48,
  dragMode: null, // 'orbit' | 'move'
  lastX: 0,
  lastY: 0,
  dragAccumX: 0,
  dragAccumY: 0,
  selectedId: 'black',
  placed: {}, // { [id]: [[x,y,z], ...] }
  renderedFaces: [], // 用於點擊選取與直接拖曳積木（由前到後）
  collapseAnim: null, // 物理傾倒/掉落展示動畫
};

function sbClampCells(cells) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of cells) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  let dx = 0, dy = 0, dz = 0;
  if (minX < 0) dx = -minX; else if (maxX > 3) dx = 3 - maxX;
  if (minY < 0) dy = -minY; else if (maxY > 3) dy = 3 - maxY;
  if (minZ < 0) dz = -minZ; else if (maxZ > 3) dz = 3 - maxZ;
  return cells.map(([x, y, z]) => [x + dx, y + dy, z + dz]);
}

function sbOccupiedByOthers(excludeId) {
  const occ = new Set();
  for (const [id, cells] of Object.entries(sbState.placed)) {
    if (id === excludeId) continue;
    for (const c of cells) occ.add(c.join(','));
  }
  return occ;
}

// 自動找尋 4×4×4 內優先貼底且不重疊的空位放置新積木
function sbFindFreePlacement(pid, baseCells) {
  const occ = sbOccupiedByOthers(pid);
  const norm = sbClampCells(baseCells);
  let maxX = 0, maxY = 0, maxZ = 0;
  for (const [x, y, z] of norm) {
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  for (let dy = 0; dy <= 3 - maxY; dy++) {
    for (let dz = 0; dz <= 3 - maxZ; dz++) {
      for (let dx = 0; dx <= 3 - maxX; dx++) {
        const cand = norm.map(([x, y, z]) => [x + dx, y + dy, z + dz]);
        if (cand.every((c) => !occ.has(c.join(',')))) {
          return cand;
        }
      }
    }
  }
  return norm;
}

function sbRotateSelected(axis) {
  const cells = sbState.placed[sbState.selectedId];
  if (!cells) return;
  const cx = Math.round(cells.reduce((s, c) => s + c[0], 0) / cells.length);
  const cy = Math.round(cells.reduce((s, c) => s + c[1], 0) / cells.length);
  const cz = Math.round(cells.reduce((s, c) => s + c[2], 0) / cells.length);
  const rotated = cells.map(([x, y, z]) => {
    const rx = x - cx, ry = y - cy, rz = z - cz;
    if (axis === 'x') return [cx + rx, cy - rz, cz + ry];
    if (axis === 'y') return [cx + rz, cy + ry, cz - rx];
    return [cx - ry, cy + rx, cz + rz];
  });
  sbState.placed[sbState.selectedId] = sbClampCells(rotated);
  renderShadowBlocks();
}

// 依目前鏡頭面向進行「翻立 90°」（永遠順著眼前方向立起／放倒）
function sbFlipSelectedByCamera() {
  const axis = Math.abs(Math.cos(sbState.yaw)) >= Math.abs(Math.sin(sbState.yaw)) ? 'x' : 'z';
  sbRotateSelected(axis);
}

function sbMoveSelected(dx, dy, dz) {
  const cells = sbState.placed[sbState.selectedId];
  if (!cells) return false;
  const moved = cells.map(([x, y, z]) => [x + dx, y + dy, z + dz]);
  if (moved.every(([x, y, z]) => x >= 0 && x <= 3 && y >= 0 && y <= 3 && z >= 0 && z <= 3)) {
    sbState.placed[sbState.selectedId] = moved;
    renderShadowBlocks();
    return true;
  }
  return false;
}

// 一鍵「⬇️ 落地」：垂直落下直到碰到底座 y=0 或緊貼下方其他積木
function sbDropSelected() {
  const cells = sbState.placed[sbState.selectedId];
  if (!cells) return;
  const occ = sbOccupiedByOthers(sbState.selectedId);
  let cur = cells.map((c) => [...c]);
  while (true) {
    const next = cur.map(([x, y, z]) => [x, y - 1, z]);
    const valid = next.every(([x, y, z]) => y >= 0 && !occ.has(`${x},${y},${z}`));
    if (!valid) break;
    cur = next;
  }
  sbState.placed[sbState.selectedId] = cur;
  renderShadowBlocks();
}

function sbPointInQuad(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].sx, yi = pts[i].sy;
    const xj = pts[j].sx, yj = pts[j].sy;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function sbHitTestPiece(px, py) {
  for (let i = sbState.renderedFaces.length - 1; i >= 0; i--) {
    const f = sbState.renderedFaces[i];
    if (sbPointInQuad(px, py, f.pts)) return f.pieceId;
  }
  return null;
}

function sbBilerp(pts, u, v) {
  const topX = pts[0].sx + (pts[1].sx - pts[0].sx) * u;
  const topY = pts[0].sy + (pts[1].sy - pts[0].sy) * u;
  const botX = pts[3].sx + (pts[2].sx - pts[3].sx) * u;
  const botY = pts[3].sy + (pts[2].sy - pts[3].sy) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

function sbDrawHollowWindows(ctx, pts, isOverlap) {
  const holes = [
    [0.14, 0.44, 0.14, 0.44],
    [0.56, 0.86, 0.14, 0.44],
    [0.14, 0.44, 0.56, 0.86],
    [0.56, 0.86, 0.56, 0.86],
  ];
  ctx.fillStyle = isOverlap ? 'rgba(127, 29, 29, 0.65)' : 'rgba(9, 14, 24, 0.48)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 0.8;
  for (const [u0, u1, v0, v1] of holes) {
    const p0 = sbBilerp(pts, u0, v0);
    const p1 = sbBilerp(pts, u1, v0);
    const p2 = sbBilerp(pts, u1, v1);
    const p3 = sbBilerp(pts, u0, v1);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function sbLoadSolutionList(list) {
  sbState.placed = {};
  for (const item of list || []) {
    sbState.placed[item.id] = item.cells.map((c) => [...c]);
  }
  renderShadowBlocks();
}

function sbGetOverlapSet() {
  const counts = new Map();
  for (const cells of Object.values(sbState.placed)) {
    for (const c of cells) {
      const k = c.join(',');
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  const overlaps = new Set();
  for (const [k, cnt] of counts.entries()) {
    if (cnt > 1) overlaps.add(k);
  }
  return overlaps;
}

function sbComputeProjections() {
  const F = Array.from({ length: 4 }, () => Array(4).fill(0));
  const T = Array.from({ length: 4 }, () => Array(4).fill(0));
  const L = Array.from({ length: 4 }, () => Array(4).fill(0));
  for (const cells of Object.values(sbState.placed)) {
    for (const [x, y, z] of cells) {
      if (x >= 0 && x <= 3 && y >= 0 && y <= 3 && z >= 0 && z <= 3) {
        F[3 - y][x] = 1;
        T[z][x] = 1;
        L[3 - y][z] = 1;
      }
    }
  }
  return { F, T, L };
}

function sbRenderMiniGrid(elId, grid) {
  const node = document.getElementById(elId);
  if (!node) return;
  node.innerHTML = grid
    .flat()
    .map((v) => `<div class="sb-mini-cell ${v ? 'filled' : ''}"></div>`)
    .join('');
}

function sbRenderCanvas() {
  const canvas = document.getElementById('sb-canvas');
  if (!canvas) return;
  const box = canvas.parentElement;
  const cssW = Math.max(240, box ? box.clientWidth : 480);
  const cssH = Math.max(190, box ? box.clientHeight : 320);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = cssW;
  const H = cssH;
  ctx.clearRect(0, 0, W, H);

  const cosY = Math.cos(sbState.yaw);
  const sinY = Math.sin(sbState.yaw);
  const cosP = Math.cos(sbState.pitch);
  const sinP = Math.sin(sbState.pitch);
  const scale = Math.min(W, H) * 0.142;

  const project = (x, y, z) => {
    const cx = x - 2;
    const cy = y - 2;
    const cz = z - 2;
    const x1 = cx * cosY + cz * sinY;
    const z1 = -cx * sinY + cz * cosY;
    const y2 = cy * cosP - z1 * sinP;
    const z2 = cy * sinP + z1 * cosP;
    const persp = 10 / (10 - z2 * 0.52);
    return {
      sx: W / 2 + x1 * scale * persp,
      sy: H / 2 + 8 - y2 * scale * persp,
      depth: z2,
    };
  };

  // 1. 畫 4x4 底座格線與 4x4x4 透明外框
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i <= 4; i++) {
    let a = project(i, 0, 0), b = project(i, 0, 4);
    ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    a = project(0, 0, i); b = project(4, 0, i);
    ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(212, 170, 90, 0.28)';
  const cageEdges = [
    [[0,0,0],[0,4,0]],[[4,0,0],[4,4,0]],[[0,0,4],[0,4,4]],[[4,0,4],[4,4,4]],
    [[0,4,0],[4,4,0]],[[4,4,0],[4,4,4]],[[4,4,4],[0,4,4]],[[0,4,4],[0,4,0]],
  ];
  for (const [p1, p2] of cageEdges) {
    const a = project(...p1), b = project(...p2);
    ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
  }

  ctx.font = 'bold 12px "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  const frontLbl = project(2, 0, 4.45);
  ctx.fillText('▲ 前 FRONT', frontLbl.sx, frontLbl.sy);
  ctx.fillStyle = '#93c5fd';
  const leftLbl = project(-0.55, 0, 2);
  ctx.fillText('左 LEFT', leftLbl.sx, leftLbl.sy);
  ctx.restore();

  // 2. 收集全部已放置方塊的可見面並依深度排序（使用 3D 觀察空間法向量點積，絕不誤剔除任何面或邊）
  const overlaps = sbGetOverlapSet();
  const facesToDraw = [];
  const camZ = 10 / 0.52;
  const faceDefs = [
    { n: [0, 1, 0],  v: [[0,1,0],[1,1,0],[1,1,1],[0,1,1]], shade: 'top' },   // 上面 (+Y)
    { n: [0, -1, 0], v: [[0,0,0],[0,0,1],[1,0,1],[1,0,0]], shade: 'side' },  // 下面 (-Y)
    { n: [0, 0, 1],  v: [[0,0,1],[0,1,1],[1,1,1],[1,0,1]], shade: 'color' }, // 前面 (+Z)
    { n: [0, 0, -1], v: [[0,0,0],[1,0,0],[1,1,0],[0,1,0]], shade: 'side' },  // 後面 (-Z)
    { n: [1, 0, 0],  v: [[1,0,0],[1,0,1],[1,1,1],[1,1,0]], shade: 'color' }, // 右面 (+X)
    { n: [-1, 0, 0], v: [[0,0,0],[0,1,0],[0,1,1],[0,0,1]], shade: 'side' },  // 左面 (-X)
  ];

  const rotateVec = (vx, vy, vz) => {
    const x1 = vx * cosY + vz * sinY;
    const z1 = -vx * sinY + vz * cosY;
    const y2 = vy * cosP - z1 * sinP;
    const z2 = vy * sinP + z1 * cosP;
    return [x1, y2, z2];
  };

  // 羅德里格斯 3D 繞水平軸旋轉（供傾倒動畫使用）
  const rotateAroundAxis = (vx, vy, vz, pivot, axis, angleRad) => {
    if (!angleRad) return [vx, vy, vz];
    const px = vx - pivot[0];
    const py = vy - pivot[1];
    const pz = vz - pivot[2];
    const [ax, ay, az] = axis;
    const c = Math.cos(angleRad);
    const s = Math.sin(angleRad);
    const dotA = px * ax + py * ay + pz * az;
    const cx = ay * pz - az * py;
    const cy = az * px - ax * pz;
    const cz = ax * py - ay * px;
    return [
      pivot[0] + px * c + cx * s + ax * dotA * (1 - c),
      pivot[1] + py * c + cy * s + ay * dotA * (1 - c),
      pivot[2] + pz * c + cz * s + az * dotA * (1 - c),
    ];
  };

  for (const def of SB_PIECES_DEF) {
    const cells = sbState.placed[def.id];
    if (!cells) continue;
    const ownSet = new Set(cells.map(([cx, cy, cz]) => `${cx},${cy},${cz}`));
    const isSel = !sbState.readOnly && sbState.selectedId === def.id;
    const animIssue = sbState.collapseAnim ? sbState.collapseAnim.issues.get(def.id) : null;
    const animProg = sbState.collapseAnim ? sbState.collapseAnim.factor : 0;

    for (const [x, y, z] of cells) {
      const isOverlap = overlaps.has(`${x},${y},${z}`);
      for (const f of faceDefs) {
        const [nx, ny, nz] = f.n;
        // 若同一塊積木在該法線方向有相鄰格，代表此面為內部貼合面，直接剔除不畫
        if (!isOverlap && ownSet.has(`${x + nx},${y + ny},${z + nz}`)) continue;

        let rnx = nx, rny = ny, rnz = nz;
        let center3d = [x + 0.5 + nx * 0.5, y + 0.5 + ny * 0.5, z + 0.5 + nz * 0.5];
        let verts3d = f.v.map(([vx, vy, vz]) => [x + vx, y + vy, z + vz]);

        if (animIssue && animProg > 0) {
          if (animIssue.type === 'drop') {
            const dy = -0.75 * animProg;
            center3d[1] += dy;
            verts3d = verts3d.map(([vx, vy, vz]) => [vx, vy + dy, vz]);
          } else if (animIssue.type === 'tilt') {
            const angle = animProg * 0.72; // 約傾倒 41 度
            [rnx, rny, rnz] = rotateAroundAxis(nx, ny, nz, [0, 0, 0], animIssue.axis, angle);
            center3d = rotateAroundAxis(...center3d, animIssue.pivot, animIssue.axis, angle);
            verts3d = verts3d.map((pt) => rotateAroundAxis(...pt, animIssue.pivot, animIssue.axis, angle));
          }
        }

        // 3D 觀察空間法向量與視線方向點積 > 0 才繪製
        const [nx2, ny2, nz2] = rotateVec(rnx, rny, rnz);
        const [mx, my, mz2] = rotateVec(center3d[0] - 2, center3d[1] - 2, center3d[2] - 2);
        const dot = nx2 * (-mx) + ny2 * (-my) + nz2 * (camZ - mz2);
        if (dot <= 0.001) continue;

        const pts = verts3d.map(([vx, vy, vz]) => project(vx, vy, vz));
        const avgDepth = (pts[0].depth + pts[1].depth + pts[2].depth + pts[3].depth) / 4;
        facesToDraw.push({
          pieceId: def.id,
          pts,
          depth: avgDepth,
          fill: isOverlap ? '#ef4444' : animIssue ? '#f97316' : f.shade === 'top' ? def.top : f.shade === 'side' ? def.side : def.color,
          edgeColor: animIssue ? '#fef08a' : def.edge || 'rgba(15, 23, 42, 0.6)',
          isSel,
          isOverlap,
        });
      }
    }
  }

  facesToDraw.sort((a, b) => a.depth - b.depth);
  sbState.renderedFaces = facesToDraw;

  const overlapFaces = [];
  for (const f of facesToDraw) {
    ctx.beginPath();
    ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(f.pts[i].sx, f.pts[i].sy);
    ctx.closePath();
    ctx.fillStyle = f.fill;
    ctx.globalAlpha = 1;
    ctx.fill();

    // 畫上實體 Shadow Blocks 風格 2×2 田字鏤空窗格
    sbDrawHollowWindows(ctx, f.pts, f.isOverlap);

    if (f.isOverlap) {
      overlapFaces.push(f);
      // 重疊面加上亮白警示 ✕
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].sx, f.pts[0].sy); ctx.lineTo(f.pts[2].sx, f.pts[2].sy);
      ctx.moveTo(f.pts[1].sx, f.pts[1].sy); ctx.lineTo(f.pts[3].sx, f.pts[3].sy);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(f.pts[i].sx, f.pts[i].sy);
    ctx.closePath();
    ctx.lineWidth = f.isOverlap ? 2.4 : f.isSel ? 2.2 : 1.25;
    ctx.strokeStyle = f.isOverlap ? '#fef08a' : f.isSel ? '#facc15' : f.edgeColor;
    ctx.stroke();
  }

  // 3. X 光穿透外框：確保就算重疊格被包在其他積木裡面，也能透視看出位置
  if (overlapFaces.length > 0) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
    for (const f of overlapFaces) {
      ctx.beginPath();
      ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
      for (let i = 1; i < 4; i++) ctx.lineTo(f.pts[i].sx, f.pts[i].sy);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }
}

// 完整剛體靜力學分析（含上層壓重傳遞），回傳不穩積木與其傾倒/掉落資訊
function sbAnalyzeStability() {
  const entries = Object.entries(sbState.placed);
  const issues = new Map();
  if (entries.length === 0) return issues;

  const cellToId = new Map();
  const pieceMap = new Map();
  const deps = new Map();
  const loads = new Map();
  for (const [id, cells] of entries) {
    pieceMap.set(id, cells);
    deps.set(id, new Set());
    loads.set(id, cells.map(([x, y, z]) => ({ x: x + 0.5, z: z + 0.5, w: 1 })));
    for (const [x, y, z] of cells) cellToId.set(`${x},${y},${z}`, id);
  }
  for (const [id, cells] of entries) {
    for (const [x, y, z] of cells) {
      if (y > 0) {
        const belowId = cellToId.get(`${x},${y - 1},${z}`);
        if (belowId && belowId !== id) deps.get(belowId).add(id);
      }
    }
  }

  // 先標記騰空（沒有落地支撐鏈）的積木
  const grounded = new Set();
  for (const [id, cells] of entries) {
    if (cells.some(([, y]) => y === 0)) grounded.add(id);
  }
  let gChanged = true;
  while (gChanged) {
    gChanged = false;
    for (const [id, cells] of entries) {
      if (grounded.has(id)) continue;
      for (const [x, y, z] of cells) {
        if (y > 0) {
          const belowId = cellToId.get(`${x},${y - 1},${z}`);
          if (belowId && grounded.has(belowId)) { grounded.add(id); gChanged = true; break; }
        }
      }
    }
  }

  const remaining = new Set(entries.map(([id]) => id));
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

    const cells = pieceMap.get(pick);
    if (!grounded.has(pick)) {
      issues.set(pick, { id: pick, type: 'drop' });
      continue;
    }

    const sup = [];
    let minSupY = Infinity;
    for (const [x, y, z] of cells) {
      if (y === 0) {
        sup.push([x, z, null]);
        minSupY = Math.min(minSupY, 0);
      } else {
        const belowId = cellToId.get(`${x},${y - 1},${z}`);
        if (belowId && belowId !== pick) {
          sup.push([x, z, belowId]);
          minSupY = Math.min(minSupY, y);
        }
      }
    }

    const ld = loads.get(pick);
    const totalW = ld.reduce((s, t) => s + t.w, 0);
    const cx = ld.reduce((s, t) => s + t.x * t.w, 0) / totalW;
    const cz = ld.reduce((s, t) => s + t.z * t.w, 0) / totalW;

    if (!sbPointInSupportHull(cx, cz, sup.map(([x, z]) => [x, z]))) {
      // 計算支撐幾何中心，求出真實傾倒方向與旋轉軸
      const supCx = sup.reduce((s, [x]) => s + x + 0.5, 0) / sup.length;
      const supCz = sup.reduce((s, [, z]) => s + z + 0.5, 0) / sup.length;
      let dx = cx - supCx;
      let dz = cz - supCz;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      // 與 (dx, 0, dz) 及 +Y 垂直的傾倒軸：axis = (dx,0,dz) × (0,1,0) = (-dz, 0, dx)
      const axisLen = Math.hypot(-dz, dx) || 1;
      const axis = [-dz / axisLen, 0, dx / axisLen];
      const info = { id: pick, type: 'tilt', pivot: [supCx, minSupY, supCz], axis };
      issues.set(pick, info);
      // 壓在它上面的積木也跟著一起傾倒
      const stack = [...deps.get(pick)];
      while (stack.length > 0) {
        const ab = stack.pop();
        if (!issues.has(ab)) {
          issues.set(ab, info);
          for (const nextAb of deps.get(ab)) stack.push(nextAb);
        }
      }
      continue;
    }

    const supCenters = sup.map(([x, z, belowId]) => ({ x, z, belowId, sx: x + 0.5, sz: z + 0.5 }));
    const invDists = supCenters.map((s) => 1 / (Math.hypot(cx - s.sx, cz - s.sz) + 0.15));
    const sumInv = invDists.reduce((a, b) => a + b, 0);
    supCenters.forEach((s, idx) => {
      if (s.belowId && loads.has(s.belowId)) {
        loads.get(s.belowId).push({ x: s.sx, z: s.sz, w: totalW * (invDists[idx] / sumInv) });
      }
    });
  }
  return issues;
}

function sbTriggerCollapseAnimation(issues) {
  if (!issues || issues.size === 0) return;
  const start = performance.now();
  const duration = 1250;
  sbState.collapseAnim = { issues, factor: 0 };

  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    // 前 35% 加速倒下，中間 30% 停住展示，後 35% 平滑復位
    let factor = 0;
    if (t < 0.35) {
      const p = t / 0.35;
      factor = 1 - Math.pow(1 - p, 2);
    } else if (t < 0.65) {
      factor = 1;
    } else {
      const p = (t - 0.65) / 0.35;
      factor = 1 - p * p;
    }
    if (!sbState.collapseAnim) return;
    sbState.collapseAnim.factor = factor;
    sbRenderCanvas();
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      sbState.collapseAnim = null;
      sbRenderCanvas();
    }
  };
  requestAnimationFrame(step);
}

function sbGetFloatingPieceIds() {
  const issues = sbAnalyzeStability();
  const s = new Set();
  for (const [id, info] of issues) if (info.type === 'drop') s.add(id);
  return s;
}

function sbGetUnbalancedPieceIds() {
  const issues = sbAnalyzeStability();
  const s = new Set();
  for (const [id, info] of issues) if (info.type === 'tilt') s.add(id);
  return s;
}

function renderShadowBlocks() {
  sbRenderCanvas();
  const { F, T, L } = sbComputeProjections();
  sbRenderMiniGrid('sb-proj-front', F);
  sbRenderMiniGrid('sb-proj-top', T);
  sbRenderMiniGrid('sb-proj-left', L);

  const overlaps = sbGetOverlapSet();
  const overlappingPieces = new Set();
  if (overlaps.size > 0) {
    for (const [id, cells] of Object.entries(sbState.placed)) {
      if (cells.some(([x, y, z]) => overlaps.has(`${x},${y},${z}`))) {
        overlappingPieces.add(id);
      }
    }
  }

  const stabilityIssues = sbAnalyzeStability();
  const floatingIds = new Set();
  const unbalancedIds = new Set();
  for (const [id, info] of stabilityIssues) {
    if (info.type === 'drop') floatingIds.add(id);
    else if (info.type === 'tilt') unbalancedIds.add(id);
  }

  const tray = document.getElementById('sb-piece-tray');
  if (tray) {
    tray.innerHTML = SB_PIECES_DEF.map((p) => {
      const placed = !!sbState.placed[p.id];
      const sel = sbState.selectedId === p.id;
      const hasOv = overlappingPieces.has(p.id);
      const hasUnstable = stabilityIssues.has(p.id);
      return `
        <button type="button" class="sb-piece-btn ${placed ? 'placed' : ''} ${sel ? 'selected' : ''} ${hasOv ? 'has-overlap' : ''} ${!hasOv && hasUnstable ? 'has-unstable' : ''}" data-sb-id="${p.id}">
          <span class="sb-piece-dot" style="background:${p.color};"></span>
          <span>${p.name}${p.count}${hasOv ? '⚠️' : hasUnstable ? '⚖️' : placed ? '✓' : ''}</span>
        </button>`;
    }).join('');
    tray.querySelectorAll('.sb-piece-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.sbId;
        sbState.selectedId = pid;
        if (!sbState.placed[pid]) {
          const def = SB_PIECES_DEF.find((d) => d.id === pid);
          if (def) sbState.placed[pid] = sbFindFreePlacement(pid, def.base);
        }
        renderShadowBlocks();
      });
    });
  }

  // 更新 3D 畫布角落重疊警示燈號
  const badgeEl = document.getElementById('sb-overlap-badge');
  const badgeTextEl = document.getElementById('sb-overlap-text');
  if (badgeEl && badgeTextEl) {
    badgeEl.classList.toggle('warn', overlaps.size > 0);
    badgeEl.classList.toggle('safe', overlaps.size === 0);
    badgeTextEl.textContent = overlaps.size > 0 ? `重疊 ${overlaps.size} 格` : '重疊 0';
  }

  const placedCount = Object.keys(sbState.placed).length;
  const statusEl = document.getElementById('sb-status-msg');
  if (statusEl) {
    if (overlaps.size > 0) {
      statusEl.textContent = `⚠️ ${overlaps.size} 格重疊（黃框），請移開或按上層！`;
      statusEl.classList.add('error');
    } else if (floatingIds.size > 0) {
      const floatNames = [...floatingIds]
        .map((id) => SB_PIECES_DEF.find((p) => p.id === id)?.name || id)
        .join('、');
      statusEl.textContent = `⚠️ ${floatNames}積木騰空未著地，請往下疊穩！`;
      statusEl.classList.add('error');
    } else if (unbalancedIds.size > 0) {
      const unbalNames = [...unbalancedIds]
        .map((id) => SB_PIECES_DEF.find((p) => p.id === id)?.name || id)
        .join('、');
      statusEl.textContent = `⚖️ ${unbalNames}積木重心不穩會傾倒，請調整支撐！`;
      statusEl.classList.add('error');
    } else {
      const selName = SB_PIECES_DEF.find((p) => p.id === sbState.selectedId)?.name || '';
      statusEl.textContent = `已放 ${placedCount}/6 塊｜選中：${selName}（可直接拖曳移動）`;
      statusEl.classList.remove('error');
    }
  }
}

function initShadowBlocksTool(opts = {}) {
  sbState.readOnly = !!opts.readOnly;
  sbState.isPreview = !!opts.isPreview;
  sbState.isDebrief = !!opts.isDebrief;
  sbState.studentSolution = opts.studentSolution || null;

  const ctrlPanel = document.getElementById('sb-controls-panel');
  const btnDemo = document.getElementById('btn-sb-demo');
  const btnStudent = document.getElementById('btn-sb-student');
  const btnClear = document.getElementById('btn-sb-clear');

  if (ctrlPanel) ctrlPanel.classList.toggle('hidden', sbState.readOnly);
  if (btnClear) btnClear.classList.toggle('hidden', sbState.readOnly);
  if (btnDemo) btnDemo.classList.toggle('hidden', !(sbState.isPreview || sbState.isDebrief));
  if (btnStudent) btnStudent.classList.toggle('hidden', !(sbState.isDebrief && sbState.studentSolution));

  if (sbState.isDebrief) {
    if (sbState.studentSolution && sbState.studentSolution.placements) {
      sbLoadSolutionList(sbState.studentSolution.placements);
    } else if (opts.showAnswer) {
      sbLoadSolutionList(SB_DEMO_SOLUTION);
    } else {
      sbState.placed = {};
    }
  }

  if (!sbState.initialized) {
    sbState.initialized = true;
    const canvas = document.getElementById('sb-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        sbState.lastX = e.clientX;
        sbState.lastY = e.clientY;
        sbState.dragAccumX = 0;
        sbState.dragAccumY = 0;

        const hitId = !sbState.readOnly ? sbHitTestPiece(px, py) : null;
        if (hitId) {
          sbState.selectedId = hitId;
          sbState.dragMode = 'move';
          renderShadowBlocks();
        } else {
          sbState.dragMode = 'orbit';
        }
        canvas.setPointerCapture?.(e.pointerId);
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!sbState.dragMode) return;
        const dx = e.clientX - sbState.lastX;
        const dy = e.clientY - sbState.lastY;
        sbState.lastX = e.clientX;
        sbState.lastY = e.clientY;

        if (sbState.dragMode === 'orbit') {
          sbState.yaw += dx * 0.012;
          sbState.pitch = Math.max(-1.45, Math.min(1.45, sbState.pitch + dy * 0.012));
          sbRenderCanvas();
        } else if (sbState.dragMode === 'move') {
          sbState.dragAccumX += dx;
          sbState.dragAccumY += dy;
          const stepPx = 30;
          // 依目前鏡頭 yaw 計算螢幕「右」與「下(前)」對應的世界 X-Z 軸方向
          const cosY = Math.cos(sbState.yaw);
          const sinY = Math.sin(sbState.yaw);
          // 螢幕向右移動 => 世界向量 (cosY, 0, sinY)
          // 螢幕向下移動 => 世界向量 (-sinY, 0, cosY)
          const rightAxis = Math.abs(cosY) >= Math.abs(sinY)
            ? [cosY >= 0 ? 1 : -1, 0, 0]
            : [0, 0, sinY >= 0 ? 1 : -1];
          const downAxis = Math.abs(sinY) >= Math.abs(cosY)
            ? [sinY >= 0 ? -1 : 1, 0, 0]
            : [0, 0, cosY >= 0 ? 1 : -1];

          while (Math.abs(sbState.dragAccumX) >= stepPx) {
            const sgn = sbState.dragAccumX > 0 ? 1 : -1;
            sbMoveSelected(rightAxis[0] * sgn, 0, rightAxis[2] * sgn);
            sbState.dragAccumX -= stepPx * sgn;
          }
          while (Math.abs(sbState.dragAccumY) >= stepPx) {
            const sgn = sbState.dragAccumY > 0 ? 1 : -1;
            sbMoveSelected(downAxis[0] * sgn, 0, downAxis[2] * sgn);
            sbState.dragAccumY -= stepPx * sgn;
          }
        }
      });

      const stopDrag = () => { sbState.dragMode = null; };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
      window.addEventListener('resize', () => {
        const wrap = document.getElementById('pv-virtual-shadow-blocks');
        if (wrap && !wrap.classList.contains('hidden')) sbRenderCanvas();
      }, { passive: true });
    }

    const setSbCameraView = (cam) => {
      sbState.activeCam = cam;
      if (cam === 'iso') { sbState.yaw = -0.62; sbState.pitch = 0.48; }
      else if (cam === 'front') { sbState.yaw = 0; sbState.pitch = 0; }
      else if (cam === 'top') { sbState.yaw = 0; sbState.pitch = 1.48; }
      else if (cam === 'left') { sbState.yaw = Math.PI / 2; sbState.pitch = 0; }

      document.querySelectorAll('.sb-cam-btn').forEach((b) => {
        const isIso = cam === 'iso' && b.dataset.cam === 'iso';
        b.classList.toggle('btn-primary', isIso);
        b.classList.toggle('btn-ghost', !isIso);
      });
      document.querySelectorAll('.sb-proj-card').forEach((c) => {
        c.classList.toggle('active', c.dataset.cam === cam);
      });
      sbRenderCanvas();
    };

    document.querySelectorAll('.sb-cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => setSbCameraView(btn.dataset.cam || 'iso'));
    });

    document.querySelectorAll('.sb-proj-card').forEach((card) => {
      card.addEventListener('click', () => {
        const cam = card.dataset.cam;
        if (!cam) return;
        // 再點一次目前視角即回立體視角
        setSbCameraView(sbState.activeCam === cam ? 'iso' : cam);
      });
    });

    document.getElementById('btn-sb-spin')?.addEventListener('click', () => sbRotateSelected('y'));
    document.getElementById('btn-sb-flip')?.addEventListener('click', () => sbFlipSelectedByCamera());
    document.getElementById('btn-sb-yp')?.addEventListener('click', () => sbMoveSelected(0, 1, 0));
    document.getElementById('btn-sb-drop')?.addEventListener('click', () => sbDropSelected());
    document.getElementById('btn-sb-remove')?.addEventListener('click', () => {
      delete sbState.placed[sbState.selectedId];
      renderShadowBlocks();
    });
    document.getElementById('btn-sb-clear')?.addEventListener('click', () => {
      sbState.placed = {};
      renderShadowBlocks();
    });
    document.getElementById('btn-sb-demo')?.addEventListener('click', () => {
      sbLoadSolutionList(SB_DEMO_SOLUTION);
      showToast('👁️ 已載入參考範例解（本題答案不唯一，僅供參考）', 'info');
    });
    document.getElementById('btn-sb-student')?.addEventListener('click', () => {
      if (sbState.studentSolution?.placements) {
        sbLoadSolutionList(sbState.studentSolution.placements);
        showToast(`🎨 已載入 ${sbState.studentSolution.playerName} 的獨創解法！`, 'success');
      }
    });

    document.getElementById('btn-sb-submit')?.addEventListener('click', () => {
      const placements = Object.entries(sbState.placed).map(([id, cells]) => ({ id, cells }));
      if (placements.length !== 6) {
        triggerPlayerWrongFx('請先放入全部 6 塊積木！');
        return;
      }
      if (sbGetOverlapSet().size > 0) {
        triggerPlayerWrongFx('有積木互相重疊，請分開後再提交！');
        return;
      }
      const stabilityIssues = sbAnalyzeStability();
      if (stabilityIssues.size > 0) {
        sbTriggerCollapseAnimation(stabilityIssues);
        const dropNames = [];
        const tiltNames = [];
        for (const [id, info] of stabilityIssues) {
          const nm = SB_PIECES_DEF.find((p) => p.id === id)?.name || id;
          if (info.type === 'drop') dropNames.push(nm);
          else tiltNames.push(nm);
        }
        if (dropNames.length > 0) {
          triggerPlayerWrongFx(`${dropNames.join('、')}積木騰空掉下來了！請往下疊在底座或其他積木上。`);
        } else {
          triggerPlayerWrongFx(`${tiltNames.join('、')}積木（含承重）重心不穩傾倒了！請調整支撐。`);
        }
        return;
      }

      if (sbState.isPreview) {
        const { F, T, L } = sbComputeProjections();
        const eq = (a, b) => a.every((r, i) => r.every((v, j) => v === b[i][j]));
        if (eq(F, SB_TARGETS_CLIENT.front) && eq(T, SB_TARGETS_CLIENT.top) && eq(L, SB_TARGETS_CLIENT.left)) {
          triggerPlayerSolveFx('B5');
          showToast('🎉 B5 預覽驗證通過！三視圖 100% 吻合！', 'success');
        } else {
          triggerPlayerWrongFx('三視圖尚未完全吻合，請再核對！');
        }
        return;
      }

      socket.emit('game:submitShadowBlocks', { cardCode: 'B5', placements }, (res) => {
        if (res && res.error) {
          triggerPlayerWrongFx(res.error);
          return showToast(res.error, 'error');
        }
        if (res && res.correct) {
          triggerPlayerSolveFx('B5');
          showToast('🎉 恭喜！B5 特殊造型大腦驗證過關！', 'success');
          closePropViewer();
        } else {
          triggerPlayerWrongFx((res && res.message) || '三視圖尚未吻合，請再核對！');
        }
      });
    });
  }

  requestAnimationFrame(() => renderShadowBlocks());
}

init();
