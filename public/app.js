const socket = io();

const STORAGE_KEY = 'coop_puzzle_session_v1';
const USED_CLUES_PREFIX = 'coop_used_clues_';

let currentState = null;
let decksList = [];
let timerInterval = null;
let victoryShownForRoom = false;
let notesDebounce = null;
let isEditingNotes = false;

// DOM 元件快取
const views = {
  home: document.getElementById('view-home'),
  lobby: document.getElementById('view-lobby'),
  game: document.getElementById('view-game'),
};

const el = {
  toastContainer: document.getElementById('toast-container'),
  reconnectBanner: document.getElementById('reconnect-banner'),
  reconnectInfo: document.getElementById('reconnect-info'),
  btnReconnect: document.getElementById('btn-reconnect'),
  btnClearSession: document.getElementById('btn-clear-session'),
  inputName: document.getElementById('input-name'),
  selectDeck: document.getElementById('select-deck'),
  deckDescPreview: document.getElementById('deck-desc-preview'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  inputRoomId: document.getElementById('input-room-id'),
  btnJoinRoom: document.getElementById('btn-join-room'),

  // Lobby
  lobbyDeckTitle: document.getElementById('lobby-deck-title'),
  lobbyDeckDesc: document.getElementById('lobby-deck-desc'),
  lobbyRoomId: document.getElementById('lobby-room-id'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  lobbyPlayerList: document.getElementById('lobby-player-list'),
  hostDeckSwitcher: document.getElementById('host-deck-switcher'),
  lobbySelectDeck: document.getElementById('lobby-select-deck'),
  btnStartGame: document.getElementById('btn-start-game'),
  waitingHostMsg: document.getElementById('waiting-host-msg'),
  btnLeaveLobby: document.getElementById('btn-leave-lobby'),

  // Game top bar
  gameRoomId: document.getElementById('game-room-id'),
  gameDeckTitle: document.getElementById('game-deck-title'),
  btnCopyInviteGame: document.getElementById('btn-copy-invite-game'),
  progressLabel: document.getElementById('progress-label'),
  progressFill: document.getElementById('progress-fill'),
  statTimer: document.getElementById('stat-timer'),
  statWrong: document.getElementById('stat-wrong'),
  statHints: document.getElementById('stat-hints'),
  btnOpenPlayers: document.getElementById('btn-open-players'),
  gamePlayerCount: document.getElementById('game-player-count'),

  // Game main
  sharedCountBadge: document.getElementById('shared-count-badge'),
  sharedCardsContainer: document.getElementById('shared-cards-container'),
  myCardsCount: document.getElementById('my-cards-count'),
  myCardsContainer: document.getElementById('my-cards-container'),
  inputFilterCode: document.getElementById('input-filter-code'),
  toggleHideSolved: document.getElementById('toggle-hide-solved'),

  // Side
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

function saveSession(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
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

function formatDuration(ms) {
  if (!ms || ms < 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function copyInviteLink(roomId) {
  const url = `${window.location.origin}/?room=${roomId}`;
  navigator.clipboard
    .writeText(url)
    .then(() => showToast(`已複製邀請連結（房號 ${roomId}）！`, 'success'))
    .catch(() => showToast(`請手動分享房號：${roomId}`, 'info'));
}

// ===== 初始化：載入劇本與檢查邀請連結/斷線重連 =====
async function init() {
  try {
    const res = await fetch('/api/decks');
    decksList = await res.json();
    renderDeckSelectors();
  } catch {
    showToast('無法載入劇本清單，請確認伺服器是否運行中', 'error');
  }

  // 檢查網址是否帶有 ?room=XXXX
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    el.inputRoomId.value = urlRoom.toUpperCase();
  }

  // 檢查上次的 session
  const session = loadSession();
  if (session && session.roomId && session.playerToken) {
    if (!el.inputName.value && session.playerName) {
      el.inputName.value = session.playerName;
    }
    el.reconnectInfo.textContent = `房號 ${session.roomId}（暱稱：${session.playerName || '玩家'}）`;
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

el.btnCreateRoom.addEventListener('click', () => {
  const playerName = el.inputName.value.trim();
  if (!playerName) {
    showToast('請先輸入你的暱稱！', 'error');
    el.inputName.focus();
    return;
  }
  const deckId = el.selectDeck.value;
  socket.emit('room:create', { playerName, deckId }, (res) => {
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
  const tokenToTry = saved && saved.roomId === roomId ? saved.playerToken : null;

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

// ===== 事件綁定：大廳 =====
el.btnCopyInvite.addEventListener('click', () => {
  if (currentState) copyInviteLink(currentState.roomId);
});

el.btnCopyInviteGame.addEventListener('click', () => {
  if (currentState) copyInviteLink(currentState.roomId);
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

el.btnLeaveLobby.addEventListener('click', () => {
  clearSession();
  window.location.href = '/';
});

// ===== 事件綁定：遊戲互動 =====
el.inputFilterCode.addEventListener('input', () => {
  if (currentState) renderMyCards(currentState);
});

el.toggleHideSolved.addEventListener('change', () => {
  if (currentState) renderMyCards(currentState);
});

el.answerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const cardCode = el.selectAnswerCode.value;
  const answer = el.inputAnswer.value.trim();
  if (!cardCode || !answer) return;

  socket.emit('game:submitAnswer', { cardCode, answer }, (res) => {
    if (res.error) {
      showAnswerFeedback(res.error, 'error');
      return;
    }
    if (res.correct) {
      showAnswerFeedback(`🎉 太棒了！${cardCode} 解題成功！`, 'success');
      el.inputAnswer.value = '';
    } else {
      showAnswerFeedback(res.message || '答案不正確，請再試試！', 'error');
    }
  });
});

function showAnswerFeedback(text, type) {
  el.answerFeedback.textContent = text;
  el.answerFeedback.className = `answer-feedback ${type}`;
  el.answerFeedback.classList.remove('hidden');
}

// 右側分頁切換
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  });
});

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
    stopTimer();
    switchView('lobby');
    renderLobby(state);
  } else {
    switchView('game');
    renderGame(state);
    if (state.status === 'playing') {
      startTimer(state.startedAt);
    } else if (state.status === 'finished') {
      stopTimer();
      el.statTimer.textContent = formatDuration(state.finishedAt - state.startedAt);
      if (!victoryShownForRoom) {
        victoryShownForRoom = true;
        renderVictoryModal(state);
        el.modalVictory.classList.remove('hidden');
      }
    }
  }
});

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
  el.lobbyPlayerCount.textContent = state.players.length;

  el.lobbyPlayerList.innerHTML = state.players
    .map(
      (p) => `
      <li class="player-item ${p.online ? '' : 'offline'}">
        <div class="player-meta">
          <span class="dot ${p.online ? '' : 'offline'}"></span>
          <strong>${escapeHtml(p.name)}</strong>
          ${p.isHost ? '<span class="tag tag-host">房主</span>' : ''}
          ${state.me && p.id === state.me.id ? '<span class="tag tag-me">我</span>' : ''}
        </div>
        <span class="muted-text small">${p.online ? '在線' : '離線中'}</span>
      </li>`
    )
    .join('');

  const isHost = state.me && state.me.isHost;
  el.hostDeckSwitcher.classList.toggle('hidden', !isHost);
  el.btnStartGame.classList.toggle('hidden', !isHost);
  el.waitingHostMsg.classList.toggle('hidden', isHost);

  if (isHost) {
    el.lobbySelectDeck.value = state.deckId;
  }
}

function renderGame(state) {
  el.gameRoomId.textContent = state.roomId;
  el.gameDeckTitle.textContent = state.deckTitle;
  el.progressLabel.textContent = `${state.solvedCount} / ${state.totalCount}`;
  const pct = state.totalCount > 0 ? Math.round((state.solvedCount / state.totalCount) * 100) : 0;
  el.progressFill.style.width = `${pct}%`;

  el.statWrong.textContent = state.wrongAttempts;
  el.statHints.textContent = state.hintsUsed;
  el.gamePlayerCount.textContent = state.players.filter((p) => p.online).length;

  renderSharedCards(state);
  renderMyCards(state);
  renderAnswerSelector(state);
  renderOverview(state);
  renderChat(state);
  renderPlayersModal(state);

  if (!isEditingNotes && el.sharedNotesInput.value !== state.sharedNotes) {
    el.sharedNotesInput.value = state.sharedNotes || '';
  }
}

function renderSharedCards(state) {
  el.sharedCountBadge.textContent = `${state.sharedCards.length} / ${state.maxSharedSlots}`;
  if (state.sharedCards.length === 0) {
    el.sharedCardsContainer.innerHTML = `<div class="empty-slot">目前桌面上沒有共享的卡牌（可從自己手牌點「📤 放到桌面」讓大家一起看）</div>`;
    return;
  }

  const isHost = state.me && state.me.isHost;
  el.sharedCardsContainer.innerHTML = state.sharedCards
    .map((card) => {
      const canPullBack = (state.me && card.ownerId === state.me.id) || isHost;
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
              !card.solved
                ? `<button class="btn btn-primary btn-xs" onclick="quickFillAnswer('${escapeHtml(card.code)}')">✏️ 作答此題</button>`
                : '<span></span>'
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

function renderMyCards(state) {
  el.myCardsCount.textContent = `${state.myCards.length} 張`;

  if (state.myCards.length === 0) {
    el.myCardsContainer.innerHTML = `<div class="empty-slot">你目前手上沒有卡牌（若你是中途加入，請房主點擊右上角「玩家 → 重新平均分配全部卡牌」）。</div>`;
    return;
  }

  const keyword = el.inputFilterCode.value.trim().toUpperCase();
  const hideSolvedPuzzle = el.toggleHideSolved.checked;
  const usedClues = getUsedClues(state.roomId);

  const filtered = state.myCards.filter((card) => {
    if (!keyword) return true;
    const matchSelf =
      card.code.toUpperCase().includes(keyword) ||
      card.title.toUpperCase().includes(keyword) ||
      card.puzzle.toUpperCase().includes(keyword);
    const matchClue = card.clues.some(
      (c) => c.targetCode.toUpperCase().includes(keyword) || c.text.toUpperCase().includes(keyword)
    );
    return matchSelf || matchClue;
  });

  if (filtered.length === 0) {
    el.myCardsContainer.innerHTML = `<div class="empty-slot">找不到符合「${escapeHtml(keyword)}」的手牌或線索</div>`;
    return;
  }

  el.myCardsContainer.innerHTML = filtered
    .map((card) => {
      const hasMatchingClue = keyword && card.clues.some((c) => c.targetCode.toUpperCase().includes(keyword));
      return `
        <article class="puzzle-card ${card.solved ? 'solved' : ''} ${hasMatchingClue ? 'highlighted' : ''}">
          <div class="card-top">
            <div class="card-code-wrap">
              <span class="card-code">${escapeHtml(card.code)}</span>
              <span class="card-title">${escapeHtml(card.title)}</span>
            </div>
            <span class="card-status-badge ${card.solved ? 'status-solved' : 'status-open'}">
              ${card.solved ? `✅ 已解開` : '未解開'}
            </span>
          </div>

          ${
            !(card.solved && hideSolvedPuzzle)
              ? `
            <div class="puzzle-body">
              <div class="puzzle-body-label">📌 本卡謎題</div>
              <div>${escapeHtml(card.puzzle)}</div>
              ${card.hintRevealed ? `<div class="hint-box">💡 提示：${escapeHtml(card.hint)}</div>` : ''}
            </div>`
              : `<div class="muted-text small">（本卡謎題已解開並折疊，下方給隊友的線索仍保留）</div>`
          }

          <div class="clues-wrap">
            ${card.clues
              .map((cl, idx) => {
                const clueKey = `${card.code}_${idx}`;
                const isUsed = usedClues.has(clueKey);
                return `
                  <div class="clue-item ${isUsed ? 'used' : ''}">
                    <div class="clue-header">
                      <span class="clue-target">🔑 給 ${escapeHtml(cl.targetCode)} 的線索</span>
                      <label class="clue-used-toggle">
                        <input type="checkbox" ${isUsed ? 'checked' : ''} onchange="onToggleClueUsed('${escapeHtml(clueKey)}')" />
                        已用畢
                      </label>
                    </div>
                    <div>${escapeHtml(cl.text)}</div>
                  </div>`;
              })
              .join('')}
          </div>

          <div class="card-actions">
            <div style="display:flex; gap:6px;">
              ${
                !card.solved
                  ? `<button class="btn btn-primary btn-xs" onclick="quickFillAnswer('${escapeHtml(card.code)}')">✏️ 作答</button>`
                  : ''
              }
              ${
                !card.solved && !card.hintRevealed
                  ? `<button class="btn btn-ghost btn-xs" onclick="revealHint('${escapeHtml(card.code)}')">💡 提示</button>`
                  : ''
              }
            </div>
            <button class="btn ${card.isShared ? 'btn-secondary' : 'btn-ghost'} btn-xs" onclick="toggleShareCard('${escapeHtml(card.code)}')">
              ${card.isShared ? '📥 收回桌面' : '📤 放到桌面'}
            </button>
          </div>
        </article>`;
    })
    .join('');
}

function renderAnswerSelector(state) {
  const prev = el.selectAnswerCode.value;
  const unsolved = state.overview.filter((o) => !o.solved);
  if (unsolved.length === 0) {
    el.selectAnswerCode.innerHTML = `<option value="">全部已解開！</option>`;
    return;
  }

  el.selectAnswerCode.innerHTML = unsolved
    .map((o) => `<option value="${escapeHtml(o.code)}">${escapeHtml(o.code)} (${escapeHtml(o.ownerName)})</option>`)
    .join('');

  if (unsolved.some((o) => o.code === prev)) {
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
      return `
        <div class="chat-msg">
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
  el.claimHostWrap.classList.toggle('hidden', isHost || !hostOffline);

  el.gamePlayerList.innerHTML = state.players
    .map((p) => {
      const canReclaim = isHost && !p.online;
      return `
        <li class="player-item ${p.online ? '' : 'offline'}">
          <div class="player-meta">
            <span class="dot ${p.online ? '' : 'offline'}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            ${p.isHost ? '<span class="tag tag-host">房主</span>' : ''}
            ${state.me && p.id === state.me.id ? '<span class="tag tag-me">我</span>' : ''}
            <span class="muted-text small">手牌 ${p.cardCount} 張 · 解題 ${p.solvedCount}</span>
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
  el.victorySubtitle.textContent = `你們成功解開了《${state.deckTitle}》全部 ${state.totalCount} 道謎題！`;
  el.vTime.textContent = formatDuration((state.finishedAt || Date.now()) - state.startedAt);
  el.vWrong.textContent = state.wrongAttempts;
  el.vHints.textContent = state.hintsUsed;

  const sorted = [...state.players].sort((a, b) => b.solvedCount - a.solvedCount);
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

window.onToggleClueUsed = (clueKey) => {
  if (!currentState) return;
  toggleUsedClue(currentState.roomId, clueKey);
  renderMyCards(currentState);
};

window.selectOverviewCard = (code) => {
  if (!currentState) return;
  const item = currentState.overview.find((o) => o.code === code);
  if (!item) return;

  if (!item.solved) {
    window.quickFillAnswer(code);
  }

  el.overviewDetail.classList.remove('hidden');
  el.overviewDetail.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <strong>${escapeHtml(item.code)} · ${escapeHtml(item.title)}</strong>
      <span class="muted-text small">${item.solved ? `✅ 由 ${escapeHtml(item.solvedBy || '')} 解開` : `持牌人：${escapeHtml(item.ownerName)}`}</span>
    </div>
    ${
      item.hintRevealed
        ? `<div class="hint-box" style="margin-top:6px;">💡 已公開提示：${escapeHtml(item.hint)}</div>`
        : !item.solved
        ? `<button class="btn btn-ghost btn-xs" style="margin-top:6px;" onclick="revealHint('${escapeHtml(item.code)}')">💡 開啟此題提示</button>`
        : ''
    }
  `;
};

window.reclaimOffline = (targetPlayerId, name) => {
  if (!confirm(`確定要移出離線玩家「${name}」，並把他的手牌平均分配給目前在線隊友嗎？`)) return;
  socket.emit('room:reclaimOfflineCards', { targetPlayerId }, (res) => {
    if (res.error) showToast(res.error, 'error');
    else showToast(`已收回並重新分配 ${name} 的手牌！`, 'success');
  });
};

init();
