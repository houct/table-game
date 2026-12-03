// 4 款手機直式互動小遊戲 UI（魔藥調配台、天平秤重、暗室迷宮、怪獸點餐機）
(function () {
  const localSelections = new Map(); // cardCode -> UI暫存狀態

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getUiState(code, initFn) {
    if (!localSelections.has(code)) {
      localSelections.set(code, initFn());
    }
    return localSelections.get(code);
  }

  // ===== 1. 魔藥調配台 SVG =====
  function renderBottleSvg(shape, hex) {
    if (shape === 'square') {
      return `<svg viewBox="0 0 64 76" class="mg-bottle-svg">
        <rect x="24" y="6" width="16" height="10" rx="2" fill="#d6b88d" stroke="#5c4028" stroke-width="2"/>
        <rect x="22" y="15" width="20" height="8" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <rect x="12" y="23" width="40" height="46" rx="6" fill="rgba(255,255,255,0.65)" stroke="#475569" stroke-width="2.5"/>
        <rect x="15" y="34" width="34" height="32" rx="4" fill="${hex}" opacity="0.9"/>
        <circle cx="24" cy="44" r="3" fill="rgba(255,255,255,0.5)"/>
      </svg>`;
    }
    if (shape === 'round') {
      return `<svg viewBox="0 0 64 76" class="mg-bottle-svg">
        <rect x="24" y="6" width="16" height="10" rx="2" fill="#d6b88d" stroke="#5c4028" stroke-width="2"/>
        <rect x="22" y="15" width="20" height="10" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <circle cx="32" cy="47" r="22" fill="rgba(255,255,255,0.65)" stroke="#475569" stroke-width="2.5"/>
        <path d="M12 48 A20 20 0 0 0 52 48 Z" fill="${hex}" opacity="0.9"/>
        <ellipse cx="32" cy="48" rx="20" ry="5" fill="${hex}" opacity="0.75"/>
      </svg>`;
    }
    if (shape === 'flask') {
      return `<svg viewBox="0 0 64 76" class="mg-bottle-svg">
        <rect x="25" y="6" width="14" height="9" rx="2" fill="#d6b88d" stroke="#5c4028" stroke-width="2"/>
        <rect x="23" y="14" width="18" height="12" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <polygon points="24,26 40,26 56,66 8,66" fill="rgba(255,255,255,0.65)" stroke="#475569" stroke-width="2.5" stroke-linejoin="round"/>
        <polygon points="18,43 46,43 53,64 11,64" fill="${hex}" opacity="0.9"/>
      </svg>`;
    }
    if (shape === 'tall') {
      return `<svg viewBox="0 0 64 76" class="mg-bottle-svg">
        <rect x="25" y="5" width="14" height="9" rx="2" fill="#d6b88d" stroke="#5c4028" stroke-width="2"/>
        <rect x="21" y="14" width="22" height="56" rx="10" fill="rgba(255,255,255,0.65)" stroke="#475569" stroke-width="2.5"/>
        <rect x="23" y="30" width="18" height="38" rx="8" fill="${hex}" opacity="0.9"/>
      </svg>`;
    }
    // star
    return `<svg viewBox="0 0 64 76" class="mg-bottle-svg">
      <rect x="25" y="5" width="14" height="9" rx="2" fill="#d6b88d" stroke="#5c4028" stroke-width="2"/>
      <polygon points="32,16 39,31 55,33 43,44 46,61 32,53 18,61 21,44 9,33 25,31" fill="rgba(255,255,255,0.65)" stroke="#475569" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="32,24 37,35 49,37 40,45 42,57 32,51 22,57 24,45 15,37 27,35" fill="${hex}" opacity="0.9"/>
    </svg>`;
  }

  function renderPotionBench(container, card, st, isOwner, isSolved, onAction, feedback) {
    const ui = getUiState(card.code, () => ({ sequence: [], variantId: st.variantId }));
    if (ui.variantId !== st.variantId) {
      ui.sequence = [];
      ui.variantId = st.variantId;
    }

    const bottles = st.bottles || [];
    const bottleMap = new Map(bottles.map((b) => [b.color, b]));

    const slotsHtml = [0, 1, 2, 3, 4]
      .map((i) => {
        const col = ui.sequence[i];
        const b = col ? bottleMap.get(col) : null;
        return `<div class="mg-potion-slot ${b ? 'filled' : ''}" style="${b ? `border-color:${b.hex};background:${b.hex}22;` : ''}">
          <span class="mg-slot-num">${i + 1}</span>
          <span>${b ? esc(b.label) : '空'}</span>
        </div>`;
      })
      .join('');

    const bottlesHtml = bottles
      .map((b) => {
        const usedIdx = ui.sequence.indexOf(b.color);
        const disabled = !isOwner || isSolved || usedIdx !== -1;
        return `<button type="button" class="mg-bottle-btn ${usedIdx !== -1 ? 'used' : ''}" ${disabled ? 'disabled' : ''} data-color="${esc(b.color)}">
          ${usedIdx !== -1 ? `<span class="mg-order-badge">${usedIdx + 1}</span>` : ''}
          ${renderBottleSvg(b.shape, b.hex)}
          <span class="mg-bottle-name">${esc(b.label)}</span>
          <span class="mg-bottle-shape">${esc(b.shapeLabel)}</span>
        </button>`;
      })
      .join('');

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-stage-head">
          <span>🧪 魔藥調配台</span>
          <span class="mg-badge-muted">依序倒入 5 瓶</span>
        </div>
        <div class="mg-potion-slots">${slotsHtml}</div>
        <div class="mg-bottles-grid">${bottlesHtml}</div>
        ${feedback ? `<div class="mg-feedback ${feedback.type || ''}">${esc(feedback.text)}</div>` : ''}
        <div class="mg-actions-row">
          <button type="button" class="btn btn-ghost btn-sm" id="mg-potion-undo" ${!isOwner || isSolved || ui.sequence.length === 0 ? 'disabled' : ''}>↩️ 退回</button>
          <button type="button" class="btn btn-ghost btn-sm" id="mg-potion-clear" ${!isOwner || isSolved || ui.sequence.length === 0 ? 'disabled' : ''}>🧹 清空</button>
          <button type="button" class="btn btn-primary btn-sm" id="mg-potion-submit" ${!isOwner || isSolved || ui.sequence.length !== 5 ? 'disabled' : ''}>✨ 煉製魔藥</button>
        </div>
      </div>`;

    container.querySelectorAll('.mg-bottle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = btn.dataset.color;
        if (ui.sequence.length < 5 && !ui.sequence.includes(c)) {
          ui.sequence.push(c);
          renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
        }
      });
    });

    const undoBtn = container.querySelector('#mg-potion-undo');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        ui.sequence.pop();
        renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
      });
    }
    const clearBtn = container.querySelector('#mg-potion-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.sequence = [];
        renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
      });
    }
    const submitBtn = container.querySelector('#mg-potion-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        onAction('submit', { sequence: [...ui.sequence] });
      });
    }
  }

  // ===== 2. 天平秤重找假幣 =====
  function renderBalanceScale(container, card, st, isOwner, isSolved, onAction, feedback) {
    const ui = getUiState(card.code, () => ({ left: [], right: [], guess: null, attempts: st.attempts || 0 }));
    if (ui.attempts !== (st.attempts || 0)) {
      ui.left = [];
      ui.right = [];
      ui.guess = null;
      ui.attempts = st.attempts || 0;
    }

    const lastHist = st.history && st.history.length ? st.history[st.history.length - 1] : null;
    const tiltDeg = lastHist
      ? lastHist.result === 'left-heavy'
        ? -11
        : lastHist.result === 'right-heavy'
          ? 11
          : 0
      : 0;

    const coinsHtml = [1, 2, 3, 4, 5, 6]
      .map((n) => {
        const pos = ui.left.includes(n) ? 'left' : ui.right.includes(n) ? 'right' : 'tray';
        const posLabel = pos === 'left' ? '左盤' : pos === 'right' ? '右盤' : '盤外';
        return `<button type="button" class="mg-coin-btn pos-${pos}" data-coin="${n}" ${!isOwner || isSolved ? 'disabled' : ''}>
          <span class="mg-coin-num">${n}</span>
          <span class="mg-coin-pos">${posLabel}</span>
        </button>`;
      })
      .join('');

    const guessBtnsHtml = [1, 2, 3, 4, 5, 6]
      .map(
        (n) => `<button type="button" class="mg-guess-coin ${ui.guess === n ? 'active' : ''}" data-guess="${n}" ${!isOwner || isSolved ? 'disabled' : ''}>${n}號</button>`
      )
      .join('');

    const histHtml =
      st.history && st.history.length
        ? st.history
            .map((h, i) => {
              const resTxt =
                h.result === 'left-heavy' ? '左盤重' : h.result === 'right-heavy' ? '右盤重' : '一樣重';
              return `<div class="mg-scale-log-item">第 ${i + 1} 次：<code>[${h.left.join(',')}]</code> vs <code>[${h.right.join(',')}]</code> → <strong>${resTxt}</strong></div>`;
            })
            .join('')
        : `<div class="mg-scale-log-empty">點擊下方金幣可輪流放入「左盤 / 右盤 / 盤外」</div>`;

    const remWeighs = Math.max(0, (st.maxWeighs || 2) - (st.weighsUsed || 0));

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-stage-head">
          <span>⚖️ 天平秤重找假幣</span>
          <span class="mg-badge-muted">剩餘秤重：${remWeighs} / ${st.maxWeighs || 2} 次</span>
        </div>
        <div class="mg-scale-visual">
          <svg viewBox="0 0 220 92" class="mg-scale-svg">
            <rect x="98" y="78" width="24" height="8" rx="3" fill="#78350f"/>
            <rect x="107" y="24" width="6" height="56" fill="#92400e"/>
            <g transform="rotate(${tiltDeg} 110 26)">
              <rect x="34" y="23" width="152" height="5" rx="2.5" fill="#b45309"/>
              <line x1="42" y1="26" x2="42" y2="52" stroke="#78350f" stroke-width="2"/>
              <path d="M22 52 Q42 64 62 52 Z" fill="#fbbf24" stroke="#92400e" stroke-width="2"/>
              <text x="42" y="47" text-anchor="middle" font-size="10" fill="#78350f" font-weight="bold">${ui.left.join(',') || '左'}</text>
              <line x1="178" y1="26" x2="178" y2="52" stroke="#78350f" stroke-width="2"/>
              <path d="M158 52 Q178 64 198 52 Z" fill="#fbbf24" stroke="#92400e" stroke-width="2"/>
              <text x="178" y="47" text-anchor="middle" font-size="10" fill="#78350f" font-weight="bold">${ui.right.join(',') || '右'}</text>
            </g>
            <circle cx="110" cy="26" r="5" fill="#f59e0b" stroke="#78350f" stroke-width="2"/>
          </svg>
        </div>
        <div class="mg-coins-tray">${coinsHtml}</div>
        <div class="mg-actions-row">
          <button type="button" class="btn btn-primary btn-sm" id="mg-scale-weigh" ${!isOwner || isSolved || remWeighs <= 0 || ui.left.length === 0 || ui.right.length === 0 ? 'disabled' : ''}>⚖️ 開始秤重</button>
          <button type="button" class="btn btn-ghost btn-sm" id="mg-scale-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄 洗牌重置</button>
        </div>
        <div class="mg-scale-log">${histHtml}</div>
        ${feedback ? `<div class="mg-feedback ${feedback.type || ''}">${esc(feedback.text)}</div>` : ''}
        <div class="mg-guess-box">
          <div class="mg-guess-label">🎯 指認較輕的假幣：</div>
          <div class="mg-guess-row">${guessBtnsHtml}</div>
          <button type="button" class="btn btn-primary btn-full btn-sm" id="mg-scale-submit" ${!isOwner || isSolved || !ui.guess ? 'disabled' : ''}>🔓 確認指認 ${ui.guess ? `${ui.guess} 號` : ''}</button>
        </div>
      </div>`;

    container.querySelectorAll('.mg-coin-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const n = Number(btn.dataset.coin);
        if (ui.left.includes(n)) {
          ui.left = ui.left.filter((x) => x !== n);
          ui.right.push(n);
        } else if (ui.right.includes(n)) {
          ui.right = ui.right.filter((x) => x !== n);
        } else {
          ui.left.push(n);
        }
        renderBalanceScale(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    container.querySelectorAll('.mg-guess-coin').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.guess = Number(btn.dataset.guess);
        renderBalanceScale(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    const weighBtn = container.querySelector('#mg-scale-weigh');
    if (weighBtn) {
      weighBtn.addEventListener('click', () => {
        onAction('weigh', { left: [...ui.left], right: [...ui.right] });
      });
    }
    const resetBtn = container.querySelector('#mg-scale-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        ui.left = [];
        ui.right = [];
        ui.guess = null;
        onAction('reset', {});
      });
    }
    const submitBtn = container.querySelector('#mg-scale-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        onAction('submit', { coin: ui.guess });
      });
    }
  }

  // ===== 3. 暗室盲走迷宮 =====
  function renderBlindMaze(container, card, st, isOwner, isSolved, onAction, feedback) {
    const [px, py] = st.pos || [1, 1];
    const [ex, ey] = st.exit || [5, 5];
    const visited = new Set(st.visited || ['1,1']);

    // 由上而下 Y=5..1，由左而右 X=1..5
    let rowsHtml = '';
    for (let y = 5; y >= 1; y--) {
      rowsHtml += `<div class="mg-maze-row"><span class="mg-maze-axis-y">${y}</span>`;
      for (let x = 1; x <= 5; x++) {
        const isHere = x === px && y === py;
        const isExit = x === ex && y === ey;
        const isStart = x === 1 && y === 1;
        const isVisited = visited.has(`${x},${y}`);
        let content = '';
        if (isHere) content = '🧭';
        else if (isExit) content = st.hasKey ? '🚪' : '🔒';
        else if (isStart) content = '🚩';
        else if (isVisited) content = '·';

        rowsHtml += `<div class="mg-maze-cell ${isHere ? 'here' : ''} ${isExit ? 'exit' : ''} ${isVisited ? 'visited' : ''}" title="(${x},${y})">${content}</div>`;
      }
      rowsHtml += `</div>`;
    }

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-stage-head">
          <span>🕯️ 暗室盲走迷宮</span>
          <span class="mg-badge-muted">座標 (${px},${py}) · ${st.hasKey ? '🗝️ 已持鑰匙' : '🔑 未取鑰匙'}</span>
        </div>
        <div class="mg-maze-meta">連續往上：<strong>${st.consecutiveUp || 0} / ${st.maxConsecutiveUp || 2}</strong>（陷阱與鑰匙位置需問導航隊友！）</div>
        <div class="mg-maze-board">
          ${rowsHtml}
          <div class="mg-maze-axis-x"><span></span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>
        </div>
        ${feedback ? `<div class="mg-feedback ${feedback.type || ''}">${esc(feedback.text)}</div>` : ''}
        <div class="mg-dpad">
          <div></div>
          <button type="button" class="btn btn-secondary mg-dir-btn" data-dir="up" ${!isOwner || isSolved ? 'disabled' : ''}>⬆️</button>
          <div></div>
          <button type="button" class="btn btn-secondary mg-dir-btn" data-dir="left" ${!isOwner || isSolved ? 'disabled' : ''}>⬅️</button>
          <button type="button" class="btn btn-ghost mg-dir-btn" id="mg-maze-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄</button>
          <button type="button" class="btn btn-secondary mg-dir-btn" data-dir="right" ${!isOwner || isSolved ? 'disabled' : ''}>➡️</button>
          <div></div>
          <button type="button" class="btn btn-secondary mg-dir-btn" data-dir="down" ${!isOwner || isSolved ? 'disabled' : ''}>⬇️</button>
          <div></div>
        </div>
      </div>`;

    container.querySelectorAll('.mg-dir-btn[data-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        onAction('move', { dir: btn.dataset.dir });
      });
    });
    const resetBtn = container.querySelector('#mg-maze-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => onAction('reset', {}));
    }
  }

  // ===== 4. 怪獸點餐機 =====
  const MONSTER_HEX = {
    purple: '#a855f7',
    blue: '#3b82f6',
    green: '#22c55e',
    orange: '#f97316',
    pink: '#ec4899',
    yellow: '#eab308',
  };

  function renderMonsterSvg(m) {
    const bodyCol = MONSTER_HEX[m.color] || '#94a3b8';
    const wingsSvg = m.wings
      ? `<path d="M14 48 Q2 32 10 24 Q18 32 22 44 Z" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
         <path d="M66 48 Q78 32 70 24 Q62 32 58 44 Z" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>`
      : '';

    let bodySvg = '';
    if (m.shape === 'round') {
      bodySvg = `<circle cx="40" cy="50" r="22" fill="${bodyCol}" stroke="#1e293b" stroke-width="2.5"/>`;
    } else if (m.shape === 'square') {
      bodySvg = `<rect x="18" y="28" width="44" height="44" rx="8" fill="${bodyCol}" stroke="#1e293b" stroke-width="2.5"/>`;
    } else {
      bodySvg = `<polygon points="40,24 64,70 16,70" fill="${bodyCol}" stroke="#1e293b" stroke-width="2.5" stroke-linejoin="round"/>`;
    }

    // 眼睛 (1..4)
    const eyeCoords =
      m.eyes === 1
        ? [[40, 46]]
        : m.eyes === 2
          ? [[32, 46], [48, 46]]
          : m.eyes === 3
            ? [[29, 46], [40, 41], [51, 46]]
            : [[27, 44], [36, 44], [45, 44], [54, 44]];
    const eyesSvg = eyeCoords
      .map(
        ([ex, ey]) =>
          `<circle cx="${ex}" cy="${ey}" r="4.5" fill="#fff" stroke="#1e293b" stroke-width="1.5"/>
           <circle cx="${ex}" cy="${ey}" r="2" fill="#0f172a"/>`
      )
      .join('');

    // 帽子
    let hatSvg = '';
    if (m.hat === 'crown') {
      hatSvg = `<polygon points="26,28 29,14 35,22 40,12 45,22 51,14 54,28" fill="#facc15" stroke="#854d0e" stroke-width="2" stroke-linejoin="round"/>`;
    } else if (m.hat && m.hat !== 'none') {
      const hatCol = MONSTER_HEX[m.hat] || '#ef4444';
      hatSvg = `<path d="M24 28 Q40 12 56 28 Z" fill="${hatCol}" stroke="#1e293b" stroke-width="2"/>
                <rect x="20" y="25" width="40" height="5" rx="2" fill="${hatCol}" stroke="#1e293b" stroke-width="2"/>`;
    }

    return `<svg viewBox="0 0 80 80" class="mg-monster-svg">
      ${wingsSvg}
      ${bodySvg}
      ${eyesSvg}
      <path d="M33 60 Q40 65 47 60" fill="none" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round"/>
      ${hatSvg}
    </svg>`;
  }

  function renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, feedback) {
    const ui = getUiState(card.code, () => ({ sequence: [], variantId: st.variantId }));
    if (ui.variantId !== st.variantId) {
      ui.sequence = [];
      ui.variantId = st.variantId;
    }

    const monsters = st.monsters || [];
    const cardsHtml = monsters
      .map((m, idx) => {
        const order = ui.sequence.indexOf(m.id);
        return `<button type="button" class="mg-monster-card ${order !== -1 ? 'selected' : ''}" data-mid="${esc(m.id)}" ${!isOwner || isSolved ? 'disabled' : ''}>
          ${idx === 0 ? `<span class="mg-corner-tag">左上角</span>` : ''}
          ${order !== -1 ? `<span class="mg-order-badge">第${order + 1}道</span>` : ''}
          ${renderMonsterSvg(m)}
        </button>`;
      })
      .join('');

    container.innerHTML = `
      <div class="mg-stage">
        <div class="mg-stage-head">
          <span>👾 怪獸點餐機</span>
          <span class="mg-badge-muted">依序點選 3 隻上菜（已選 ${ui.sequence.length}/3）</span>
        </div>
        <div class="mg-monsters-grid">${cardsHtml}</div>
        ${feedback ? `<div class="mg-feedback ${feedback.type || ''}">${esc(feedback.text)}</div>` : ''}
        <div class="mg-actions-row">
          <button type="button" class="btn btn-ghost btn-sm" id="mg-monster-clear" ${!isOwner || isSolved || ui.sequence.length === 0 ? 'disabled' : ''}>🧹 重選</button>
          <button type="button" class="btn btn-primary btn-sm" id="mg-monster-submit" ${!isOwner || isSolved || ui.sequence.length !== 3 ? 'disabled' : ''}>🍽️ 送出餐點</button>
        </div>
      </div>`;

    container.querySelectorAll('.mg-monster-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.mid;
        if (ui.sequence.includes(id)) {
          ui.sequence = ui.sequence.filter((x) => x !== id);
        } else if (ui.sequence.length < 3) {
          ui.sequence.push(id);
        }
        renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    const clearBtn = container.querySelector('#mg-monster-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.sequence = [];
        renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, null);
      });
    }
    const submitBtn = container.querySelector('#mg-monster-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        onAction('submit', { sequence: [...ui.sequence] });
      });
    }
  }

  // ===== 預覽模式本地模擬器（免開房試玩） =====
  const previewStates = new Map();
  function getPreviewMinigameState(card) {
    if (previewStates.has(card.code)) return previewStates.get(card.code);
    let init = null;
    if (card.minigame === 'potion-bench') {
      init = {
        type: 'potion-bench',
        variantId: 'preview-v1',
        bottles: [
          { color: 'red', label: '紅藥水', hex: '#ef4444', shape: 'square', shapeLabel: '方瓶' },
          { color: 'yellow', label: '黃藥水', hex: '#eab308', shape: 'flask', shapeLabel: '三角瓶' },
          { color: 'green', label: '綠藥水', hex: '#22c55e', shape: 'tall', shapeLabel: '細長瓶' },
          { color: 'purple', label: '紫藥水', hex: '#a855f7', shape: 'star', shapeLabel: '星形瓶' },
          { color: 'blue', label: '藍藥水', hex: '#3b82f6', shape: 'round', shapeLabel: '圓瓶' },
        ],
        _answer: ['red', 'yellow', 'green', 'purple', 'blue'],
      };
    } else if (card.minigame === 'balance-scale') {
      init = { type: 'balance-scale', weighsUsed: 0, maxWeighs: 2, history: [], _fakeCoin: 2 };
    } else if (card.minigame === 'blind-maze') {
      init = {
        type: 'blind-maze',
        start: [1, 1],
        exit: [5, 5],
        pos: [1, 1],
        hasKey: false,
        consecutiveUp: 0,
        maxConsecutiveUp: 2,
        visited: ['1,1'],
        _keyPos: [4, 2],
        _traps: [[2, 2], [3, 4], [4, 3], [1, 4]],
      };
    } else if (card.minigame === 'monster-diner') {
      init = {
        type: 'monster-diner',
        variantId: 'preview-d1',
        monsters: [
          { id: 'm0', color: 'purple', shape: 'round', eyes: 3, wings: true, hat: 'yellow' },
          { id: 'm1', color: 'blue', shape: 'square', eyes: 2, wings: false, hat: 'none' },
          { id: 'm2', color: 'green', shape: 'triangle', eyes: 4, wings: true, hat: 'red' },
          { id: 'm3', color: 'orange', shape: 'square', eyes: 1, wings: false, hat: 'blue' },
          { id: 'm4', color: 'yellow', shape: 'round', eyes: 2, wings: true, hat: 'none' },
          { id: 'm5', color: 'pink', shape: 'triangle', eyes: 3, wings: false, hat: 'crown' },
        ],
        _answer: ['m1', 'm3', 'm4'],
      };
    }
    if (init) previewStates.set(card.code, init);
    return init;
  }

  function handlePreviewAction(card, action, payload) {
    const st = getPreviewMinigameState(card);
    if (!st) return { error: '無預覽狀態' };
    if (st.type === 'potion-bench' && action === 'submit') {
      const ok = st._answer.every((c, i) => payload.sequence[i] === c);
      return ok
        ? { solved: true, message: '✨（預覽試玩）魔藥煉製成功！' }
        : { solved: false, message: '💨（預覽試玩）配方不對，大釜冒黑煙重置！' };
    }
    if (st.type === 'balance-scale') {
      if (action === 'weigh') {
        if (st.weighsUsed >= st.maxWeighs) return { error: '已達 2 次上限！' };
        const w = (arr) => arr.reduce((s, n) => s + (n === st._fakeCoin ? 9 : 10), 0);
        const lw = w(payload.left);
        const rw = w(payload.right);
        const result = lw > rw ? 'left-heavy' : rw > lw ? 'right-heavy' : 'balanced';
        st.weighsUsed += 1;
        st.history.push({ left: payload.left, right: payload.right, result });
        return { solved: false, message: '⚖️ 秤重完成（預覽假幣預設為 2 號）' };
      }
      if (action === 'reset') {
        st.weighsUsed = 0;
        st.history = [];
        return { solved: false, message: '🔄 已重置天平' };
      }
      if (action === 'submit') {
        return Number(payload.coin) === st._fakeCoin
          ? { solved: true, message: '✨（預覽試玩）答對了！2 號就是假幣！' }
          : { solved: false, message: '❌（預覽試玩）不是這枚（預覽預設 2 號為假幣）' };
      }
    }
    if (st.type === 'blind-maze') {
      if (action === 'reset') {
        st.pos = [1, 1];
        st.hasKey = false;
        st.consecutiveUp = 0;
        st.visited = ['1,1'];
        return { solved: false, message: '🔄 已回起點 (1,1)' };
      }
      if (action === 'move') {
        let [x, y] = st.pos;
        if (payload.dir === 'up') y += 1;
        else if (payload.dir === 'down') y -= 1;
        else if (payload.dir === 'left') x -= 1;
        else if (payload.dir === 'right') x += 1;
        if (x < 1 || x > 5 || y < 1 || y > 5) return { hitWall: true, message: '🧱 撞到邊界牆壁！' };
        const nextUp = payload.dir === 'up' ? st.consecutiveUp + 1 : 0;
        if (nextUp > 2 || st._traps.some(([tx, ty]) => tx === x && ty === y)) {
          st.pos = [1, 1];
          st.hasKey = false;
          st.consecutiveUp = 0;
          st.visited = ['1,1'];
          return { hitTrap: true, message: '💥 踩到陷阱或連上超過 2 步！傳回 (1,1)！' };
        }
        st.pos = [x, y];
        st.consecutiveUp = nextUp;
        if (!st.visited.includes(`${x},${y}`)) st.visited.push(`${x},${y}`);
        if (x === st._keyPos[0] && y === st._keyPos[1]) {
          st.hasKey = true;
          return { solved: false, message: `🗝️ 在 (${x},${y}) 拿到鑰匙！` };
        }
        if (x === 5 && y === 5) {
          return st.hasKey
            ? { solved: true, message: '✨（預覽試玩）順利逃出迷宮！' }
            : { solved: false, message: '🔒 大門鎖著，請先去 (4,2) 拿鑰匙！' };
        }
        return { solved: false, message: `移動至 (${x},${y})` };
      }
    }
    if (st.type === 'monster-diner' && action === 'submit') {
      const ok = st._answer.every((id, i) => payload.sequence[i] === id);
      return ok
        ? { solved: true, message: '🍽️（預覽試玩）完美上菜！' }
        : { solved: false, message: '💢（預覽試玩）送錯餐點，請再核對怪獸特徵！' };
    }
    return { solved: false };
  }

  function renderIntoSlot(container, card, isOwner, isSolved, onAction, feedback = null, isPreview = false) {
    const st = isPreview ? getPreviewMinigameState(card) : card.minigameState;
    if (!st) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }
    container.classList.remove('hidden');

    if (st.type === 'potion-bench') {
      renderPotionBench(container, card, st, isOwner, isSolved, onAction, feedback);
    } else if (st.type === 'balance-scale') {
      renderBalanceScale(container, card, st, isOwner, isSolved, onAction, feedback);
    } else if (st.type === 'blind-maze') {
      renderBlindMaze(container, card, st, isOwner, isSolved, onAction, feedback);
    } else if (st.type === 'monster-diner') {
      renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, feedback);
    } else {
      container.classList.add('hidden');
      container.innerHTML = '';
    }
  }

  window.MinigameUI = {
    renderIntoSlot,
    handlePreviewAction,
  };
})();
