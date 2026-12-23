// 4 款高質感實物工藝互動小遊戲 UI（對齊 triratio 工藝與手勢標準：去方框化、留白、真拖放＋輕點雙軌、SVG 柔邊聚光燈＋Touch Puck 教學）
(function () {
  const localSelections = new Map();
  const cooldownUntilMap = new Map();
  const cooldownTimers = new Map();
  let activeMazeKeyHandler = null;
  let activeTutCleanup = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function playSfx(type) {
    if (typeof window.playFxSound === 'function') {
      window.playFxSound(type);
    }
  }

  // Short mechanical transients and resonances use the shared FX volume.
  function instrumentTone(hz, endHz, duration, delay = 0, level = 0.065, type = 'sine') {
    const ctx = window.SoundDesk?.context();
    if (!ctx) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const start = ctx.currentTime + delay / 1000, end = start + duration / 1000;
    osc.type = type;
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(SoundDesk.effects);
    osc.start(start);
    osc.stop(end);
  }

  // The room update and the action acknowledgement can report the same
  // position. Preserve in-flight animations and ignore the duplicate.
  const boardFrames = new WeakMap();
  function boardFrame(container, card, st, role, disabled, preview) {
    const key = JSON.stringify([card.code, st.floorIdx, st.attempts, role, preview]);
    const signature = JSON.stringify([st, disabled]);
    const last = boardFrames.get(container);
    const prev = last?.key === key && container.firstElementChild === last.root ? last : null;
    if (prev?.signature === signature) return null;
    const frame = { key, signature };
    boardFrames.set(container, frame);
    return { prev, frame };
  }

  function getUiState(code, initFn) {
    if (!localSelections.has(code)) {
      localSelections.set(code, initFn());
    }
    return localSelections.get(code);
  }

  function getCooldownRemainingSec(code) {
    const until = cooldownUntilMap.get(code) || 0;
    const rem = until - Date.now();
    return rem > 0 ? Math.ceil(rem / 1000) : 0;
  }

  function setCooldown(code, ms) {
    if (!ms || ms <= 0) return;
    cooldownUntilMap.set(code, Date.now() + ms);
  }

  function bindCooldownButton(code, btn, normalLabel, isDisabledBase, getWaitSeconds) {
    if (!btn) return;
    if (cooldownTimers.has(code)) {
      clearInterval(cooldownTimers.get(code));
      cooldownTimers.delete(code);
    }
    const update = () => {
      const wait = getWaitSeconds?.() || 0;
      if (getWaitSeconds) btn.style.setProperty('--remaining', Math.min(100, wait / 30 * 100) + '%');
      if (wait > 0) {
        btn.disabled = true;
        btn.textContent = `指認倒數 ${wait} 秒`;
        return true;
      }
      const sec = getCooldownRemainingSec(code);
      if (sec > 0) {
        btn.disabled = true;
        btn.textContent = `⏳ ${sec}s`;
        return true;
      }
      btn.textContent = normalLabel;
      btn.disabled = !!isDisabledBase;
      return false;
    };
    if (update()) {
      const id = setInterval(() => {
        if (!document.body.contains(btn) || !update()) {
          clearInterval(id);
          cooldownTimers.delete(code);
        }
      }, 250);
      cooldownTimers.set(code, id);
    }
  }

  function clearMazeKeyboard() {
    if (activeMazeKeyHandler) {
      window.removeEventListener('keydown', activeMazeKeyHandler);
      activeMazeKeyHandler = null;
    }
  }

  // ===== 共用 Pointer Events 物理拖放 ＋ 輕點雙軌系統（含觸控防遮擋上移 44px） =====
  // Pointer capture can outlive the element if the viewer closes during a drag.
  const activeDrags = new Map();
  function cancelDrags(container) {
    for (const [cancel, owner] of activeDrags) {
      if (!container || owner === container) cancel();
    }
  }
  window.addEventListener('blur', () => cancelDrags());

  const slotTimers = new WeakMap();
  function slotLater(container, fn, delay) {
    let timers = slotTimers.get(container);
    if (!timers) slotTimers.set(container, timers = new Set());
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, delay);
    timers.add(id);
  }

  function bindDragAndTap(el, { dropSelector, onTap, onDrop, onHover, disabled, dropRoot = document, dragButton = false, dropSlop = 8 }) {
    if (!el || disabled) return;
    el.addEventListener('pointerdown', (e) => {
      const button = e.target.closest('button, [data-chem-clear]');
      if (button && (!dragButton || button !== el)) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const isTouch = e.pointerType === 'touch';
      let dragging = false;
      let ghost = null;
      let currentHover = null;

      const clearHover = () => {
        if (currentHover) {
          currentHover.classList.remove('is-drop-hover');
          currentHover = null;
        }
      };

      const findDropZone = (cx, cy) => {
        const zones = dropRoot.querySelectorAll(dropSelector);
        for (const z of zones) {
          const r = z.getBoundingClientRect();
          if (cx >= r.left - dropSlop && cx <= r.right + dropSlop && cy >= r.top - dropSlop && cy <= r.bottom + dropSlop) {
            return z;
          }
        }
        return null;
      };

      const onMove = (ev) => {
        if (e.pointerId !== ev.pointerId) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) >= 8) {
          dragging = true;
          el.classList.add('is-dragging-src');
          ghost = el.cloneNode(true);
          ghost.className = `${el.className} mg-drag-ghost`;
          const r = el.getBoundingClientRect();
          ghost.style.width = `${r.width}px`;
          ghost.style.height = `${r.height}px`;
          document.body.appendChild(ghost);
          playSfx('pop');
        }
        if (dragging && ghost) {
          const offsetY = isTouch ? -44 : 0;
          const gx = ev.clientX;
          const gy = ev.clientY + offsetY;
          ghost.style.left = `${gx}px`;
          ghost.style.top = `${gy}px`;

          const hit = findDropZone(gx, gy);
          if (hit !== currentHover) {
            onHover?.(hit);
            clearHover();
            if (hit) {
              hit.classList.add('is-drop-hover');
              currentHover = hit;
            }
          }
        }
      };

      const cleanup = () => {
        activeDrags.delete(cleanup);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        onHover?.(null);
        el.classList.remove('is-dragging-src');
        clearHover();
        if (ghost && ghost.parentElement) ghost.parentElement.removeChild(ghost);
      };

      const onUp = (ev) => {
        if (e.pointerId !== ev.pointerId) return;
        const offsetY = isTouch ? -44 : 0;
        const hit = dragging ? findDropZone(ev.clientX, ev.clientY + offsetY) : null;
        const wasDragging = dragging;
        cleanup();
        if (!wasDragging) {
          if (onTap) onTap();
        } else if (hit && onDrop) {
          onDrop(hit);
        }
      };

      const onCancel = ev => { if (ev.pointerId === e.pointerId) cleanup(); };
      activeDrags.set(cleanup, el.closest('[data-mission]'));

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
  }

  function retryDotsHtml(st) {
    if (st.wrongPolicy !== 'retry-then-reroll' || !st.maxRetries) return '';
    const totalLives = (st.maxRetries || 0) + 1;
    const livesLeft = Math.max(0, totalLives - (st.retriesUsed || 0));
    const themeMap = {
      'blind-maze': { icon: '🕯️', label: '燭火' },
      'monster-diner': { icon: '🍽️', label: '耐心' },
      'potion-bench': { icon: '⚗️', label: '爐火' },
      'chemical-mix': { icon: '🧪', label: '穩定' },
      'symbol-lock': { icon: '🛡️', label: '安全' },
      'seismic-locator': { icon: '📡', label: '額度' },
    };
    const meta = themeMap[st.type] || { icon: '🛡️', label: '穩定' };
    const dots = Array.from({ length: totalLives }, (_, i) =>
      `<span class="mg-life-dot ${i < livesLeft ? 'on' : 'off'}"></span>`
    ).join('');
    const isWarn = livesLeft <= 1;
    return `<span class="mg-led-pill mg-life-pill ${isWarn ? 'warn' : ''}" title="共 ${totalLives} 次機會，熄滅歸零將重新洗牌">${meta.icon} ${meta.label} <span class="mg-life-dots">${dots}</span></span>`;
  }

  function tutBtnHtml() {
    return `<button type="button" class="mg-tut-pill-btn" data-mg-tut="1" title="查看操作教學">❓ 教學</button>`;
  }

  // ===== 1. 煉金木桌魔藥台 =====
  function renderBottleSvg(shape, hex, mini = false) {
    const cls = mini ? 'mg-bottle-mini-svg' : 'mg-bottle-svg';
    const gloss = `<ellipse cx="26" cy="40" rx="2.8" ry="7" fill="rgba(255,255,255,0.48)" transform="rotate(-12 26 40)"/>`;
    if (shape === 'square') {
      return `<svg viewBox="0 0 64 76" class="${cls}">
        <rect x="24" y="6" width="16" height="10" rx="2.5" fill="#d6a86e" stroke="#5c3a1d" stroke-width="2"/>
        <rect x="21" y="15" width="22" height="8" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <rect x="12" y="23" width="40" height="46" rx="7" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.55)" stroke-width="2.2"/>
        <rect x="15" y="34" width="34" height="32" rx="5" fill="${hex}" opacity="0.94"/>
        ${gloss}
      </svg>`;
    }
    if (shape === 'round') {
      return `<svg viewBox="0 0 64 76" class="${cls}">
        <rect x="24" y="6" width="16" height="10" rx="2.5" fill="#d6a86e" stroke="#5c3a1d" stroke-width="2"/>
        <rect x="21" y="15" width="22" height="10" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <circle cx="32" cy="47" r="22" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.55)" stroke-width="2.2"/>
        <path d="M12 48 A20 20 0 0 0 52 48 Z" fill="${hex}" opacity="0.94"/>
        <ellipse cx="32" cy="48" rx="20" ry="5" fill="${hex}" opacity="0.8"/>
        ${gloss}
      </svg>`;
    }
    if (shape === 'flask') {
      return `<svg viewBox="0 0 64 76" class="${cls}">
        <rect x="25" y="6" width="14" height="9" rx="2.5" fill="#d6a86e" stroke="#5c3a1d" stroke-width="2"/>
        <rect x="23" y="14" width="18" height="12" rx="2" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <polygon points="24,26 40,26 56,66 8,66" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.55)" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="17,42 47,42 53,64 11,64" fill="${hex}" opacity="0.94"/>
        ${gloss}
      </svg>`;
    }
    if (shape === 'tall') {
      return `<svg viewBox="0 0 64 76" class="${cls}">
        <rect x="25" y="5" width="14" height="9" rx="2.5" fill="#d6a86e" stroke="#5c3a1d" stroke-width="2"/>
        <rect x="20" y="14" width="24" height="56" rx="11" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.55)" stroke-width="2.2"/>
        <rect x="22" y="30" width="20" height="38" rx="9" fill="${hex}" opacity="0.94"/>
        ${gloss}
      </svg>`;
    }
    return `<svg viewBox="0 0 64 76" class="${cls}">
      <rect x="25" y="5" width="14" height="9" rx="2.5" fill="#d6a86e" stroke="#5c3a1d" stroke-width="2"/>
      <polygon points="32,16 39,31 55,33 43,44 46,61 32,53 18,61 21,44 9,33 25,31" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.55)" stroke-width="2.2" stroke-linejoin="round"/>
      <polygon points="32,24 37,35 49,37 40,45 42,57 32,51 22,57 24,45 15,37 27,35" fill="${hex}" opacity="0.94"/>
    </svg>`;
  }

  function renderCauldronSvg(liquidHex, count, isSolved, isErr) {
    const glow = isSolved ? '#facc15' : isErr ? '#94a3b8' : liquidHex;
    const fill = isSolved ? '#facc15' : count === 0 ? '#1c1917' : liquidHex;
    const bubbles =
      count > 0 || isSolved
        ? `<circle cx="72" cy="24" r="4" fill="${glow}" opacity="0.88" class="mg-bubble b1"/>
           <circle cx="94" cy="18" r="5.5" fill="${glow}" opacity="0.75" class="mg-bubble b2"/>
           <circle cx="110" cy="26" r="3.5" fill="${glow}" opacity="0.85" class="mg-bubble b3"/>`
        : '';
    return `<svg viewBox="0 0 180 104" class="mg-cauldron-svg">
      <defs>
        <radialGradient id="cauldronGlow" cx="50%" cy="32%" r="60%">
          <stop offset="0%" stop-color="${glow}" stop-opacity="0.58"/>
          <stop offset="100%" stop-color="${glow}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="90" cy="36" rx="68" ry="28" fill="url(#cauldronGlow)"/>
      ${bubbles}
      <path d="M40 40 C32 76 54 90 90 90 C126 90 148 76 140 40 Z" fill="#292524" stroke="#78716c" stroke-width="2.8"/>
      <path d="M52 86 L46 96 M128 86 L134 96" stroke="#44403c" stroke-width="5" stroke-linecap="round"/>
      <path d="M74 97 Q90 88 106 97" fill="none" stroke="#f97316" stroke-width="3" opacity="0.7"/>
      <ellipse cx="90" cy="40" rx="52" ry="12" fill="#0c0a09" stroke="#78716c" stroke-width="2.8"/>
      <ellipse cx="90" cy="40" rx="44" ry="8" fill="${fill}" opacity="${count > 0 || isSolved ? '0.94' : '0.45'}"/>
      <text x="90" y="72" text-anchor="middle" font-size="13" font-weight="bold" fill="#fef3c7">${isSolved ? '✨ 完美煉製' : `${count} / 5`}</text>
    </svg>`;
  }

  function renderPotionBench(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ sequence: [], variantId: st.variantId }));
    if (ui.variantId !== st.variantId) {
      ui.sequence = [];
      ui.variantId = st.variantId;
    }

    const bottles = st.bottles || [];
    const bottleMap = new Map(bottles.map((b) => [b.color, b]));
    const lastBottle = ui.sequence.length ? bottleMap.get(ui.sequence[ui.sequence.length - 1]) : null;
    const liquidHex = lastBottle ? lastBottle.hex : '#f59e0b';

    const runesHtml = [0, 1, 2, 3, 4]
      .map((i) => {
        const col = ui.sequence[i];
        const b = col ? bottleMap.get(col) : null;
        return `<button type="button" class="mg-rune-slot ${b ? 'filled' : ''}" data-slot-idx="${i}" ${!b || !isOwner || isSolved ? 'disabled' : ''} title="${b ? `點擊退回 ${b.label}` : `第 ${i + 1} 瓶`}">
          <span class="mg-rune-idx">${i + 1}</span>
          ${b ? renderBottleSvg(b.shape, b.hex, true) : `<span class="mg-rune-empty">＋</span>`}
        </button>`;
      })
      .join('');

    const bottlesHtml = bottles
      .map((b) => {
        const usedIdx = ui.sequence.indexOf(b.color);
        const isUsed = usedIdx !== -1;
        return `<div class="mg-shelf-bottle ${isUsed ? 'used' : ''}" data-color="${esc(b.color)}" title="${esc(b.label)}（${esc(b.shapeLabel)}）">
          ${renderBottleSvg(b.shape, b.hex)}
          <span class="mg-shelf-label">${esc(b.label.replace('藥水', ''))}・${esc(b.shapeLabel)}</span>
        </div>`;
      })
      .join('');

    container.innerHTML = `
      <div class="mg-apparatus mg-wood-alchemy">
        <div class="mg-top-bar">
          <span class="mg-app-title">🧪 煉金魔藥台</span>
          <div class="mg-top-right">
            ${retryDotsHtml(st)}
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-cauldron-zone mg-drop-zone ${feedback?.type === 'err' ? 'shake' : ''}" data-drop="cauldron">
          <div class="mg-cauldron-head-row">
            ${renderCauldronSvg(liquidHex, ui.sequence.length, isSolved, feedback?.type === 'err')}
            <button type="button" class="mg-inline-clear-btn" id="mg-potion-clear" ${!isOwner || isSolved || ui.sequence.length === 0 ? 'disabled' : ''}>🧹 倒空</button>
          </div>
          <div class="mg-runes-row">${runesHtml}</div>
        </div>

        <div class="mg-wood-shelf">${bottlesHtml}</div>

        ${feedback ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>` : `<div class="mg-msg-slot whisper"><span>拖曳或輕點藥水倒入大釜，點已放入的瓶子可退回</span></div>`}

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-amber" id="mg-potion-submit">✨ 開始煉製</button>
        </div>
      </div>`;

    const pourBottle = (col) => {
      if (!isOwner || isSolved || ui.sequence.includes(col) || ui.sequence.length >= 5) return;
      ui.sequence.push(col);
      playSfx('pour');
      renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
    };

    container.querySelectorAll('.mg-shelf-bottle').forEach((el) => {
      const col = el.dataset.color;
      const isUsed = ui.sequence.includes(col);
      bindDragAndTap(el, {
        dropSelector: '[data-drop="cauldron"]',
        disabled: !isOwner || isSolved || isUsed,
        onTap: () => pourBottle(col),
        onDrop: () => pourBottle(col),
      });
    });

    container.querySelectorAll('.mg-rune-slot.filled').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotIdx);
        if (idx >= 0 && idx < ui.sequence.length) {
          ui.sequence.splice(idx, 1);
          playSfx('pop');
          renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
        }
      });
    });

    const clearBtn = container.querySelector('#mg-potion-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.sequence = [];
        playSfx('pop');
        renderPotionBench(container, card, st, isOwner, isSolved, onAction, null);
      });
    }

    const submitBtn = container.querySelector('#mg-potion-submit');
    bindCooldownButton(card.code, submitBtn, '✨ 開始煉製', !isOwner || isSolved || ui.sequence.length !== 5);
    if (submitBtn) {
      submitBtn.addEventListener('click', () => onAction('submit', { sequence: [...ui.sequence] }));
    }
  }

  // ===== 2. 黃銅提秤：橫桿、懸繩與水平秤盤分開運動 =====
  const balanceNames = { left: '左盤', right: '右盤', tray: '錢盤', suspect: '鑑定槽' };
  const balanceResults = { 'left-heavy': '左重', 'right-heavy': '右重', balanced: '平衡' };
  const balanceAngles = { 'left-heavy': -9, 'right-heavy': 9, balanced: 0 };
  const balanceLiftMs = 190;
  const balanceSettleMs = 850;

  function coinFace(n) {
    return `<span class="mg-coin-metal"><span>${n}</span></span>`;
  }

  function balanceCoin(n, place, disabled, selected, occupied = false) {
    return `<button type="button" class="mg-velvet-coin ${occupied ? 'placed' : ''}" data-scale-coin="${n}" data-coin-place="${place}"
      aria-label="${n} 號金幣，${balanceNames[place]}" aria-pressed="${selected === n && !occupied}" ${disabled || occupied ? 'disabled' : ''}>
      ${coinFace(n)}</button>`;
  }

  function balancePan(side, coins, disabled, selected, fixedPan, choosing) {
    // Split only crowded pans. Keep the front row resting on the rim.
    const split = coins.length > 4 ? Math.floor(coins.length / 2) : 0;
    const rows = split ? [coins.slice(0, split), coins.slice(split)] : [coins];
    return `<div class="mg-scale-pan" data-scale-pan="${side}" data-drop="${side}">
      ${choosing ? '' : `<button type="button" class="mg-scale-pan-target" data-scale-target="${side}"
        aria-label="${balanceNames[side]}" aria-pressed="${fixedPan === side}" ${disabled ? 'disabled' : ''}></button>`}
      <div class="mg-scale-pan-coins" data-columns="${coins.length - split}">
        ${rows.map(row => `<div class="mg-scale-pan-row">${row.map(n => balanceCoin(n, side, disabled, selected)).join('')}</div>`).join('')}
      </div>
      <span class="mg-scale-pan-name" aria-hidden="true">${balanceNames[side]}</span>
    </div>`;
  }

  function animateBalanceScale(root, lift, angle, lagAngle, sway, handAlpha) {
    const pivotY = 72 - 21 * lift;
    root.querySelector('[data-scale-beam]').setAttribute('transform', `translate(180 ${pivotY}) rotate(${angle})`);
    const grip = root.querySelector('[data-scale-grip]');
    grip.setAttribute('transform', `translate(180 ${pivotY})`);
    grip.querySelector('[data-scale-hand]').setAttribute('opacity', handAlpha);
    const beamAngle = angle * Math.PI / 180;
    const panAngle = lagAngle * Math.PI / 180;
    for (const [side, direction] of [['left', -1], ['right', 1]]) {
      const endX = 180 + direction * 98 * Math.cos(beamAngle);
      const endY = pivotY + direction * 98 * Math.sin(beamAngle);
      const x = 180 + direction * 98 * Math.cos(panAngle) + direction * sway;
      const y = pivotY + direction * 98 * Math.sin(panAngle) + 57;
      root.querySelector(`[data-scale-chain="${side}"]`).setAttribute('d',
        `M${endX} ${endY} L${x - 48} ${y} M${endX} ${endY} L${x + 48} ${y}`);
      root.querySelector(`[data-scale-bowl="${side}"]`).setAttribute('transform', `translate(${x} ${y})`);
      const pan = root.querySelector(`[data-scale-pan="${side}"]`);
      pan.style.left = `${x / 3.6}%`;
      pan.style.top = `${y / 1.78}%`;
    }
  }

  function renderBalanceScale(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const attempts = st.attempts || 0;
    const ui = getUiState(card.code, () => ({}));
    cancelAnimationFrame(ui.scaleFrame);
    if (ui.roundId !== st.roundId || ui.attempts !== attempts) {
      Object.assign(ui, {
        left: [], right: [], guess: null, selected: null, motion: null, target: null, nextPan: 'left',
        roundId: st.roundId, attempts, wasSolved: false, answerAvailableAt: null, answerDeadline: null, startRequest: null,
      });
    }
    if (st.answerAvailableAt != null && st.answerAvailableAt !== ui.answerAvailableAt) {
      ui.answerAvailableAt = st.answerAvailableAt;
      ui.answerDeadline = performance.now() + Math.max(0, st.answerWaitMs ?? (st.answerAvailableAt - Date.now()));
    }
    const waitSeconds = () => ui.answerDeadline == null ? 0 : Math.max(0, Math.ceil((ui.answerDeadline - performance.now()) / 1000));

    const history = st.history || [];
    const motion = ui.motion;
    if (motion && history[motion.index] && !motion.result) {
      motion.result = history[motion.index].result;
      motion.settleAt = Math.max(motion.started + balanceLiftMs - 55, performance.now());
    }
    const busy = !!motion;
    const maxWeighs = st.maxWeighs || 2;
    const records = busy ? history.slice(0, motion.index) : history;
    const last = records.at(-1);
    const remaining = Math.max(0, maxWeighs - records.length);
    const choosing = !busy && (remaining === 0 || isSolved);
    const disabled = !isOwner || isSolved || busy;
    // The last weighing is evidence. Choosing a suspect must never move its coins.
    const { left, right } = choosing && last ? last : ui;
    const sameCoins = (a, b) => a.length === b.length && a.every(n => b.includes(n));
    const perched = last && sameCoins(left, last.left) && sameCoins(right, last.right);
    const selected = choosing ? ui.guess : ui.selected;
    const trayLabel = choosing ? (isSolved ? '鑑定完成' : '指認假幣')
      : ui.target === 'suspect' ? '錢盤 · 選擇假幣'
      : ui.target ? `錢盤 · 固定${balanceNames[ui.target]}` : `錢盤 · 下枚入${balanceNames[ui.nextPan]}`;
    const showSeal = isSolved && !ui.wasSolved && !!ui.guess;
    ui.wasSolved = isSolved;
    const tray = Array.from({ length: 9 }, (_, i) => {
      const n = i + 1;
      return balanceCoin(n, 'tray', disabled, selected, !choosing && (left.includes(n) || right.includes(n) || ui.guess === n));
    }).join('');
    const recordRows = Array.from({ length: maxWeighs }, (_, i) => {
      const record = records[i];
      return `<div class="mg-scale-record" data-scale-record="${i}" data-result="${record?.result || ''}">
        <span>第 ${i + 1} 次</span>
        <span>左 ${record ? record.left.join('、') : '—'}</span>
        <span>右 ${record ? record.right.join('、') : '—'}</span>
        <strong>${record ? balanceResults[record.result] : '待秤'}</strong>
      </div>`;
    }).join('');

    container.innerHTML = `<div class="mg-apparatus mg-velvet-scale ${choosing ? 'mg-scale-choosing' : ''} ${showSeal ? 'mg-scale-celebrate' : ''}">
      <div class="mg-top-bar">
        <span class="mg-app-title">⚖️ 黃銅天平鑑定台</span>
        <div class="mg-top-right">
          ${choosing ? (!disabled ? '<button type="button" class="mg-tut-pill-btn" id="mg-scale-reset" aria-expanded="false" aria-controls="mg-scale-reset-panel">↻ 重抽</button>' : '')
            : `<span class="mg-led-pill">剩餘秤重 ${remaining}/${maxWeighs}</span>`}
          ${tutBtnHtml()}
        </div>
        ${choosing && !disabled ? `<div id="mg-scale-reset-panel" role="group" aria-label="重抽確認" hidden>
          <p>重抽會清空秤重紀錄，並重新計時。</p>
          <button type="button" class="mg-key-ghost" data-reset-cancel>取消</button>
          <button type="button" class="mg-key-brass" data-reset-confirm>確認重抽</button>
        </div>` : ''}
      </div>
      <div class="mg-scale-section">
        <div class="mg-scale-stage" aria-label="黃銅天平">
          <svg viewBox="0 0 360 178" class="mg-scale-svg" aria-hidden="true">
            <defs>
              <linearGradient id="balance-brass" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#ffe3a3"/><stop offset="45%" stop-color="#cb9050"/><stop offset="100%" stop-color="#79411e"/>
              </linearGradient>
            </defs>
            <ellipse cx="180" cy="151" rx="160" ry="16" fill="#101210" opacity=".5"/>
            <path d="M156 142H204L211 149H149Z" fill="#553117" stroke="#b7834c" stroke-width="1.2"/>
            <path d="M169 142L175 73H185L191 142Z" fill="url(#balance-brass)" stroke="#79512d"/>
            <path d="M172 74Q180 80 188 74" fill="none" stroke="#efd2a0" stroke-width="2"/>
            <path data-scale-chain="left" fill="none" stroke="#b98757" stroke-width="1.65"/>
            <path data-scale-chain="right" fill="none" stroke="#b98757" stroke-width="1.65"/>
            <g data-scale-beam>
              <rect x="-104" y="-3.7" width="208" height="7.4" rx="3.7" fill="url(#balance-brass)" stroke="#a06e3e"/>
              <circle cx="-98" r="3" fill="#f3c980"/><circle cx="98" r="3" fill="#f3c980"/>
            </g>
            <g data-scale-grip>
              <path d="M0 0V-22" stroke="#c58f51" stroke-width="3"/>
              <circle cy="-25" r="7.4" fill="none" stroke="url(#balance-brass)" stroke-width="2.8"/>
              <circle r="6" fill="#cc975a" stroke="#683e23" stroke-width="1.7"/>
              <path data-scale-hand d="M65 -48h-27q-6 0-11 3l-15 9q-4 3-9 3h-8q-3 0-3 3t3 3h14l11-2 8-2 11 3h26"
                fill="#f0cfaa" stroke="#895e45" stroke-width="1.3" stroke-linejoin="round"/>
            </g>
            ${['left', 'right'].map(side => `<g data-scale-bowl="${side}">
              <path d="M-55 0Q-40 15 0 16Q40 15 55 0Z" fill="url(#balance-brass)" stroke="#8f613b" stroke-width="1.4"/>
              <path d="M-55 0Q0 7 55 0M-44 6Q0 15 44 6" fill="none" stroke="#edc285" stroke-width="1.2"/>
            </g>`).join('')}
          </svg>
          ${balancePan('left', left, disabled, selected, ui.target, choosing)}
          ${balancePan('right', right, disabled, selected, ui.target, choosing)}
        </div>
        ${choosing ? `<div class="mg-scale-reading" role="status">
          ${last ? ({'left-heavy':'左盤較重', 'right-heavy':'右盤較重', balanced:'兩盤平衡'})[last.result] : '鑑定完成'}
        </div>` : `<div class="mg-scale-mid-actions">
          <button type="button" class="mg-key-ghost" id="mg-scale-clear" ${disabled || (!left.length && !right.length) ? 'disabled' : ''}>清空雙盤</button>
          <button type="button" class="mg-key-brass" id="mg-scale-weigh" ${disabled || !left.length || !right.length ? 'disabled' : ''}>${busy ? '秤重中…' : '⚖️ 提秤'}</button>
        </div>`}
      </div>
      <div class="mg-scale-coins">
        <div class="mg-scale-tray-header" data-next-pan="${choosing ? '' : ui.target || ui.nextPan}">
          <span>${choosing ? MissionKit.icon('search') : ''}${trayLabel}</span>
          ${choosing ? '<strong data-scale-choice aria-live="polite"></strong>'
            : `<button type="button" class="mg-key-ghost" data-scale-target="tray" ${disabled || ui.selected == null ? 'disabled' : ''}>放回錢盤</button>`}
        </div>
        <div class="mg-velvet-tray" data-drop="tray">${tray}</div>
      </div>
      <div class="mg-scale-history" aria-label="秤重紀錄">${recordRows}</div>
      ${!busy && feedback?.type === 'err' ? `<div class="mg-msg-slot err" role="alert">${esc(feedback.text)}</div>` : ''}
      ${isSolved ? `<div class="mg-scale-found">${ui.guess ? coinFace(ui.guess) : ''}<b>找到假幣！</b></div>` :
        `<div class="mg-suspect-row">
          ${choosing ? `<div class="mg-scale-suspect mg-scale-sample">假幣鑑定槽<span data-scale-sample></span></div>` : `<div class="mg-scale-suspect" data-drop="suspect">
            <button type="button" class="mg-scale-suspect-target" data-scale-target="suspect" aria-pressed="${ui.target === 'suspect'}" ${disabled ? 'disabled' : ''}>假幣鑑定槽</button>
            ${ui.guess ? balanceCoin(ui.guess, 'suspect', disabled, selected) : ''}
          </div>`}
          <button type="button" class="mg-key-amber" id="mg-scale-submit" disabled>指認假幣</button>
        </div>`}
    </div>`;

    function draw(now) {
      if (!ui.view?.isConnected) return;
      if (!motion) {
        const tilt = perched ? balanceAngles[last.result] : 0;
        animateBalanceScale(ui.view, perched ? 1 : 0, tilt, tilt, 0, perched ? 1 : 0);
        return;
      }
      const elapsed = now - motion.started;
      const takingOff = Math.min(1, elapsed / balanceLiftMs);
      const lift = takingOff * takingOff * (3 - 2 * takingOff);
      const wobble = (ms) => 1.7 * Math.sin(ms / 54) * Math.exp(-Math.max(0, ms) / 310);
      const settling = motion.result ? Math.max(0, now - motion.settleAt) / balanceSettleMs : 0;
      const target = balanceAngles[motion.result];
      const spring = (t) => {
        if (!motion.result || t <= 0) return wobble(elapsed);
        const initial = wobble(motion.settleAt - motion.started);
        return target + ((initial - target) * Math.cos(t * 13) + 3.1 * Math.sin(t * 13)) * Math.exp(-5.1 * t);
      };
      if (settling >= 1 || (motion.result && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        animateBalanceScale(ui.view, 1, target, target, 0, 1);
        ui.scaleFrame = requestAnimationFrame(() => {
          if (ui.motion !== motion || !ui.view?.isConnected) return;
          ui.motion = null;
          if (ui.view.getClientRects().length) playSfx('scale-settle');
          renderBalanceScale(container, card, st, isOwner, isSolved, onAction, feedback);
        });
        return;
      }
      if (settling > .13 && !motion.chimed) {
        motion.chimed = true;
        if (ui.view.getClientRects().length) playSfx('scale-swing');
      }
      animateBalanceScale(ui.view, lift, spring(settling), spring(settling - .045),
        Math.sin(elapsed / 92) * Math.exp(-elapsed / 420) * 3.2 * lift, Math.min(1, takingOff * 3));
      ui.scaleFrame = requestAnimationFrame(draw);
    }

    ui.view = container.firstElementChild;
    draw(performance.now());

    if (isOwner && !isSolved && ui.answerDeadline == null && !ui.startRequest) {
      const request = {};
      ui.startRequest = request;
      const release = () => { if (ui.startRequest === request) ui.startRequest = null; };
      queueMicrotask(() => {
        if (ui.startRequest !== request || !ui.view.getClientRects().length) { release(); return; }
        Promise.resolve(onAction('start', {})).catch(release);
        setTimeout(release, 3000);
      });
    }

    const submitBtn = container.querySelector('#mg-scale-submit');
    function updateChoice() {
      if (choosing) {
        container.querySelector('[data-scale-choice]').textContent = ui.guess ? `已選 ${ui.guess} 號` : isSolved ? '' : '點選任一金幣';
        const sample = container.querySelector('[data-scale-sample]');
        if (sample) sample.innerHTML = ui.guess ? coinFace(ui.guess) : '';
        for (const coin of container.querySelectorAll('[data-scale-coin]')) {
          coin.setAttribute('aria-pressed', String(Number(coin.dataset.scaleCoin) === ui.guess));
        }
      }
      const label = ui.guess ? `確認 ${ui.guess} 號為假幣` : '指認假幣';
      bindCooldownButton(card.code, submitBtn, label, disabled || !ui.guess || ui.answerDeadline == null, waitSeconds);
    }
    updateChoice();
    if (disabled) return;
    submitBtn.onclick = () => {
      if (container.querySelector('#mg-scale-reset-panel:not([hidden])')) return;
      if (!submitBtn.disabled && ui.guess && !waitSeconds()) onAction('submit', { coin: ui.guess });
    };

    if (choosing) {
      const reset = container.querySelector('#mg-scale-reset');
      const panel = container.querySelector('#mg-scale-reset-panel');
      const cancel = panel.querySelector('[data-reset-cancel]');
      function toggleReset(open) {
        panel.hidden = !open;
        reset.setAttribute('aria-expanded', String(open));
        (open ? cancel : reset).focus({ preventScroll: true });
      }
      reset.onclick = () => toggleReset(panel.hidden);
      cancel.onclick = () => toggleReset(false);
      panel.onkeydown = event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        toggleReset(false);
      };
      panel.querySelector('[data-reset-confirm]').onclick = () => {
        toggleReset(false);
        onAction('reset', {});
      };
      for (const coin of container.querySelectorAll('[data-scale-coin]')) {
        coin.onclick = () => {
          if (!panel.hidden) toggleReset(false);
          ui.guess = Number(coin.dataset.scaleCoin);
          playSfx('coin');
          updateChoice();
        };
      }
      return;
    }

    const redraw = () => renderBalanceScale(container, card, st, isOwner, isSolved, onAction, null);
    const placeCoin = (n, origin, target) => {
      if (disabled || ui.motion) return;
      ui.selected = null;
      if (target === 'suspect' && ui.target === 'suspect') ui.target = null;
      if (origin !== target) {
        ui.left = ui.left.filter(x => x !== n);
        ui.right = ui.right.filter(x => x !== n);
        if (ui.guess === n) ui.guess = null;
        if (target === 'left' || target === 'right') ui[target].push(n);
        else if (target === 'suspect') ui.guess = n;
        playSfx('coin');
      }
      redraw();
      if (origin !== target && (target === 'left' || target === 'right')) {
        container.querySelector(`[data-coin-place="${target}"][data-scale-coin="${n}"]`)?.classList.add('mg-coin-land');
      }
    };
    container.querySelectorAll('[data-scale-coin]:enabled').forEach(button => {
      const n = Number(button.dataset.scaleCoin);
      const origin = button.dataset.coinPlace;
      const tapCoin = (keyboard = false) => {
        if (ui.target === 'suspect') placeCoin(n, origin, 'suspect');
        else if (origin === 'tray') {
          const target = ui.target || ui.nextPan;
          if (!ui.target) ui.nextPan = target === 'left' ? 'right' : 'left';
          placeCoin(n, origin, target);
        } else {
          ui.selected = ui.selected === n ? null : n;
          playSfx('pop');
          redraw();
        }
        if (keyboard) container.querySelector(`[data-scale-coin="${n}"]:enabled`)?.focus({ preventScroll: true });
      };
      bindDragAndTap(button, {
        dropSelector: '[data-drop]',
        dropRoot: ui.view,
        dropSlop: 2,
        dragButton: true,
        onTap: tapCoin,
        onDrop: zone => placeCoin(n, origin, zone.dataset.drop),
      });
      button.onclick = event => { if (event.detail === 0) tapCoin(true); };
    });

    container.querySelectorAll('[data-scale-target]:enabled').forEach(button => {
      button.onclick = event => {
        const n = ui.selected;
        const target = button.dataset.scaleTarget;
        if (n == null) {
          ui.target = ui.target === target ? null : target;
          playSfx('pop');
          redraw();
          if (event.detail === 0) container.querySelector(`[data-scale-target="${target}"]`)?.focus({ preventScroll: true });
          return;
        }
        const origin = ui.left.includes(n) ? 'left' : ui.right.includes(n) ? 'right' : ui.guess === n ? 'suspect' : 'tray';
        placeCoin(n, origin, target);
      };
    });

    const weighBtn = container.querySelector('#mg-scale-weigh');
    if (weighBtn && !weighBtn.disabled) weighBtn.onclick = () => {
      if (ui.motion) return;
      const flight = { index: history.length, started: performance.now() };
      ui.motion = flight;
      ui.selected = null;
      playSfx('scale-lift');
      redraw();
      onAction('weigh', { left: [...ui.left], right: [...ui.right] });
      slotLater(container, () => {
        if (ui.motion !== flight || flight.result) return;
        ui.motion = null;
        if (container.firstElementChild === ui.view) {
          renderBalanceScale(container, card, st, isOwner, isSolved, onAction, { type: 'err', text: '秤重尚未取得結果，請再確認。' });
        }
      }, 3500);
    };

    const clearBtn = container.querySelector('#mg-scale-clear');
    clearBtn.onclick = () => {
      ui.left = [];
      ui.right = [];
      ui.selected = null;
      ui.nextPan = 'left';
      playSfx('pop');
      redraw();
    };
  }

  // ===== 3. 古老石磚暗室迷宮（純淨棋盤＋質感十字鈕＋兼容滑動與點按） =====
  function renderBlindMaze(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ lastTrapAt: 0, lastKeyAt: 0, trapLockUntil: 0 }));
    const [px, py] = st.pos || [1, 1];
    const [ex, ey] = st.exit || [6, 6];
    const visited = new Set(st.visited || ['1,1']);

    const trapEv = st.lastTrapEvent || null;
    const isFreshTrap = !!(trapEv && trapEv.at && trapEv.at !== ui.lastTrapAt && Date.now() - trapEv.at < 2500);
    if (isFreshTrap) {
      ui.lastTrapAt = trapEv.at;
      ui.trapLockUntil = Date.now() + 1050;
      playSfx(trapEv.kind === 'curse' ? 'maze-curse' : 'maze-spike');
    }
    const isFreshKey = !!(st.lastKeyAt && st.lastKeyAt !== ui.lastKeyAt && Date.now() - st.lastKeyAt < 2500);
    if (isFreshKey) {
      ui.lastKeyAt = st.lastKeyAt;
      playSfx('chime');
    }

    const trapPos = isFreshTrap && Array.isArray(trapEv.pos) ? trapEv.pos : null;
    const traveler = '<svg class="maze-traveler" viewBox="0 0 60 60" aria-hidden="true">' +
      '<ellipse cx="29" cy="53" rx="22" ry="4" fill="#100e19" opacity=".7"/>' +
      '<g class="maze-cloak"><path fill="#bd8041" stroke="#342039" stroke-width="2" d="M6 48Q13 40 11 26Q10 8 36 4L46 14L38 13Q48 20 44 34L50 48L39 46L34 52L25 48L16 52L15 46Z"/>' +
      '<path fill="#ffe2a0" d="M9 44Q16 33 13 25Q13 10 35 6L41 11L31 11Q43 15 42 29Q36 35 42 43L33 47L26 44L18 48L19 38Z"/>' +
      '<path fill="#23192c" d="M16 31Q17 18 30 17Q41 18 42 31Q29 39 16 31"/>' +
      '<path stroke="#90512e" stroke-dasharray="2 2" fill="none" d="M20 13L27 18M24 37L28 46"/>' +
      '<g fill="#fff7a1"><rect x="46" y="27" width="10" height="13" rx="3" stroke="#a65721" stroke-width="2" style="filter:drop-shadow(0 0 4px orange)"/><path d="M48 26Q51 15 54 26" fill="none" stroke="#ffe494"/></g></g>' +
      '<path stroke="#fff2ab" stroke-width="3.5" stroke-linecap="round" d="M25 25v4m10-5v4"/></svg>';
    const door = '<span class="maze-door"><i></i><i></i></span>';
    const spikeSvg = `<svg class="mg-maze-spike-svg" viewBox="0 0 48 48" aria-hidden="true">
      <ellipse cx="24" cy="39" rx="18" ry="5" fill="rgba(239,68,68,0.45)"/>
      <polygon points="10,38 16,13 22,38" fill="#e2e8f0" stroke="#991b1b" stroke-width="1.6"/>
      <polygon points="19,38 24,8 29,38" fill="#ffffff" stroke="#b91c1c" stroke-width="1.8"/>
      <polygon points="26,38 32,14 38,38" fill="#cbd5e1" stroke="#991b1b" stroke-width="1.6"/>
    </svg>`;

    let rowsHtml = '';
    for (let y = ey; y >= 1; y--) {
      rowsHtml += `<div class="mg-maze-row"><span class="mg-maze-axis-y">${y}</span>`;
      for (let x = 1; x <= ex; x++) {
        const isHere = x === px && y === py;
        const isExit = x === ex && y === ey;
        const isStart = x === 1 && y === 1;
        const isVisited = visited.has(`${x},${y}`);
        const isTrapCell = !!(trapPos && trapPos[0] === x && trapPos[1] === y);
        const dist = Math.abs(x - px) + Math.abs(y - py);
        const isAdj = dist === 1;
        const adjDir = isAdj ? (y > py ? 'up' : y < py ? 'down' : x > px ? 'right' : 'left') : '';

        const fogClass = isTrapCell ? 'trap-burst' : isHere ? 'lit-here' : isVisited || isExit ? 'lit-dim' : 'in-fog';
        let content = '';
        if (isTrapCell) content = trapEv.kind === 'curse' ? '<span class="mg-maze-curse-burst">🌀</span>' : spikeSvg;
        else if (isHere) content = (isExit ? door : '') + traveler;
        else if (isExit) content = door;
        else if (isStart) content = '<span class="maze-stairs"></span>';
        else if (isVisited) content = '<span class="mg-maze-ember"></span>';

        const tag = isAdj && isOwner && !isSolved ? 'button' : 'div';
        const attrs =
          tag === 'button' ? `type="button" data-step-dir="${adjDir}" aria-label="移至 (${x},${y})"` : '';

        rowsHtml += `<${tag} class="mg-stone-cell ${fogClass} ${isHere ? 'here' : ''} ${isHere && isFreshKey ? 'key-got' : ''} ${isExit ? (st.hasKey ? 'exit unlocked' : 'exit') : ''} ${isAdj ? 'steppable' : ''}" ${attrs}>
          <span class="mg-stone-icon">${content}</span>
        </${tag}>`;
      }
      rowsHtml += `</div>`;
    }

    container.innerHTML = `
      <div class="mg-apparatus mg-stone-maze">
        <div class="mg-top-bar">
          <span class="mg-app-title">🕯️ 暗室迷宮</span>
          <div class="mg-top-right">
            <button type="button" class="mg-tut-pill-btn" id="mg-maze-reset" ${!isOwner || isSolved ? 'disabled' : ''}>↺ 重置</button>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-maze-status-strip">
          <span class="mg-led-pill">位置 (${px},${py})</span>
          <span class="mg-led-pill maze-key-slot ${st.hasKey ? 'lit' : ''}"><b>🗝️</b> ${st.hasKey ? '已持鑰匙' : '未取鑰匙'}</span>
          ${retryDotsHtml(st)}
        </div>

        <div class="mg-stone-board ${isFreshTrap ? 'trap-flash shake' : feedback?.type === 'err' ? 'shake' : ''}" id="mg-swipe-board" style="--maze-size:${ex}">
          ${rowsHtml}
          <div class="mg-maze-axis-x"><span></span>${Array.from({ length: ex }, (_, i) => `<span>${i + 1}</span>`).join('')}</div>
        </div>

        ${feedback ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>` : `<div class="mg-msg-slot whisper"><span>報出目前位置給隊友確認安全後再移動</span></div>`}

        <div class="mg-dpad-wrap">
          <div class="mg-stone-dpad">
            <button type="button" class="mg-dpad-key up" data-dir="up" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="上">▲</button>
            <button type="button" class="mg-dpad-key left" data-dir="left" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="左">◀</button>
            <span class="mg-dpad-core">${traveler}</span>
            <button type="button" class="mg-dpad-key right" data-dir="right" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="右">▶</button>
            <button type="button" class="mg-dpad-key down" data-dir="down" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="下">▼</button>
          </div>
        </div>
      </div>`;

    const hero = container.querySelector('.maze-traveler');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (hero && !reduced) {
      const dx = ui.x - px, dy = py - ui.y;
      if (isFreshTrap) {
        hero.querySelector('.maze-cloak').animate([{opacity:0}, {opacity:0,offset:.72}, {opacity:1}], 1050);
      } else if (Math.abs(dx) + Math.abs(dy) === 1) {
        hero.animate([{ transform: 'translate(' + dx*112 + '%, ' + dy*112 + '%)' },
          { transform: 'translate(' + dx*56 + '%, ' + (dy*56-12) + '%)' }, {transform:'none'}], 140);
      }
      if (isFreshKey) {
        const key = document.createElement('span');
        key.textContent = '🗝️';
        key.style.cssText = 'position:absolute;z-index:5;pointer-events:none';
        hero.parentNode.append(key);
        const from = key.getBoundingClientRect(), to = container.querySelector('.maze-key-slot').getBoundingClientRect();
        key.animate([{}, {transform:'translateY(-24px) scale(1.4)'}, {
          transform:'translate(' + (to.x + to.width/2 - from.x) + 'px,' + (to.y - from.y) + 'px) scale(.4)', opacity:0
        }], 650).onfinish = () => key.remove();
      }
    }
    ui.x = px;
    ui.y = py;
    if (isFreshTrap) {
      slotLater(container, () => {
        const trapCell = container.querySelector('.mg-stone-cell.trap-burst');
        if (trapCell) {
          trapCell.classList.remove('trap-burst');
          trapCell.classList.add('in-fog');
          const ic = trapCell.querySelector('.mg-stone-icon');
          if (ic) ic.innerHTML = '';
        }
        const b = container.querySelector('#mg-swipe-board');
        if (b) b.classList.remove('trap-flash');
      }, 1050);
    }

    const doMove = (dir) => {
      if (!isOwner || isSolved) return;
      if (Date.now() < (ui.trapLockUntil || 0)) return;
      const wall = (dir === 'up' && py === ey) || (dir === 'down' && py === 1) ||
        (dir === 'left' && px === 1) || (dir === 'right' && px === ex);
      if (wall && !reduced) hero?.animate([{}, {transform:'scale(.83)'}, {}], 180);
      const escaping = st.hasKey && ((dir === 'up' && px === ex && py === ey-1) ||
        (dir === 'right' && py === ey && px === ex-1));
      playSfx(wall ? 'error' : escaping ? 'maze-door' : 'step');
      onAction('move', { dir });
    };

    let swiped = false;
    container.querySelectorAll('.mg-dpad-key[data-dir], .mg-stone-cell[data-step-dir]').forEach((btn) => {
      btn.addEventListener('click', event => { if (!event.detail || !swiped || btn.dataset.dir) doMove(btn.dataset.dir || btn.dataset.stepDir); });
    });

    const board = container.querySelector('#mg-swipe-board');
    if (board && isOwner && !isSolved) {
      let sx = 0;
      let sy = 0;
      board.addEventListener('pointerdown', (e) => {
        swiped = false;
        sx = e.clientX;
        sy = e.clientY;
      });
      board.addEventListener('pointerup', (e) => {
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.hypot(dx, dy) < 28) return;
        swiped = true;
        if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? 'right' : 'left');
        else doMove(dy > 0 ? 'down' : 'up');
      });
    }

    const resetBtn = container.querySelector('#mg-maze-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        playSfx('pop');
        onAction('reset', {});
      });
    }

    if (isOwner && !isSolved) {
      activeMazeKeyHandler = (e) => {
        if (!document.body.contains(container) || container.classList.contains('hidden')) {
          clearMazeKeyboard();
          return;
        }
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
        if (map[e.code]) {
          e.preventDefault();
          doMove(map[e.code]);
        }
      };
      window.addEventListener('keydown', activeMazeKeyHandler);
    }
  }

  // ===== 4. 奇幻小酒館怪獸點餐機 =====
  const MONSTER_HEX = {
    purple: '#a855f7',
    blue: '#3b82f6',
    green: '#22c55e',
    orange: '#f97316',
    pink: '#ec4899',
    yellow: '#eab308',
  };

  function renderMonsterSvg(m, mini = false) {
    const bodyCol = MONSTER_HEX[m.color] || '#94a3b8';
    const wingsSvg = m.wings
      ? `<path d="M14 48 Q2 32 10 24 Q18 32 22 44 Z" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>
         <path d="M66 48 Q78 32 70 24 Q62 32 58 44 Z" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>`
      : '';

    let bodySvg = '';
    if (m.shape === 'round') {
      bodySvg = `<circle cx="40" cy="50" r="22" fill="${bodyCol}" stroke="#1c1917" stroke-width="2.5"/>`;
    } else if (m.shape === 'square') {
      bodySvg = `<rect x="18" y="28" width="44" height="44" rx="9" fill="${bodyCol}" stroke="#1c1917" stroke-width="2.5"/>`;
    } else {
      bodySvg = `<polygon points="40,24 64,70 16,70" fill="${bodyCol}" stroke="#1c1917" stroke-width="2.5" stroke-linejoin="round"/>`;
    }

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
          `<circle cx="${ex}" cy="${ey}" r="4.6" fill="#fff" stroke="#1c1917" stroke-width="1.6"/>
           <circle cx="${ex}" cy="${ey}" r="2.1" fill="#0f172a"/>
           <circle cx="${ex - 1}" cy="${ey - 1}" r="0.8" fill="#fff"/>`
      )
      .join('');

    let hatSvg = '';
    if (m.hat === 'crown') {
      hatSvg = `<polygon points="26,28 29,14 35,22 40,12 45,22 51,14 54,28" fill="#facc15" stroke="#854d0e" stroke-width="2" stroke-linejoin="round"/>`;
    } else if (m.hat && m.hat !== 'none') {
      const hatCol = MONSTER_HEX[m.hat] || '#ef4444';
      hatSvg = `<path d="M24 28 Q40 12 56 28 Z" fill="${hatCol}" stroke="#1c1917" stroke-width="2"/>
                <rect x="20" y="25" width="40" height="5" rx="2.5" fill="${hatCol}" stroke="#1c1917" stroke-width="2"/>`;
    }

    return `<svg viewBox="0 0 80 80" class="${mini ? 'mg-monster-mini-svg' : 'mg-monster-svg'}">
      ${wingsSvg}
      ${bodySvg}
      ${eyesSvg}
      <path d="M33 60 Q40 66 47 60" fill="none" stroke="#1c1917" stroke-width="2.2" stroke-linecap="round"/>
      ${hatSvg}
    </svg>`;
  }

  function renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ sequence: [], variantId: st.variantId }));
    if (ui.variantId !== st.variantId) {
      ui.sequence = [];
      ui.variantId = st.variantId;
    }

    const monsters = st.monsters || [];
    const monsterMap = new Map(monsters.map((m) => [m.id, m]));

    const platesHtml = [0, 1, 2]
      .map((i) => {
        const mid = ui.sequence[i];
        const m = mid ? monsterMap.get(mid) : null;
        return `<button type="button" class="mg-ceramic-plate ${m ? 'filled' : ''}" data-plate-idx="${i}" ${!m || !isOwner || isSolved ? 'disabled' : ''} title="${m ? '點擊退點' : `第 ${i + 1} 道`}">
          ${m ? renderMonsterSvg(m, true) : `<span class="mg-plate-num">${i + 1}</span>`}
        </button>`;
      })
      .join('');

    const charsHtml = monsters
      .map((m, idx) => {
        const used = ui.sequence.includes(m.id);
        return `<div class="mg-tavern-char ${used ? 'used' : ''}" data-mid="${esc(m.id)}">
          ${idx === 0 ? `<span class="mg-tl-seal">左上</span>` : ''}
          ${renderMonsterSvg(m)}
        </div>`;
      })
      .join('');

    container.innerHTML = `
      <div class="mg-apparatus mg-tavern-diner">
        <div class="mg-top-bar">
          <span class="mg-app-title">👾 奇幻酒館吧台</span>
          <div class="mg-top-right">
            ${retryDotsHtml(st)}
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-tavern-counter-wrap mg-drop-zone ${feedback?.type === 'err' ? 'shake' : ''}" data-drop="counter">
          <div class="mg-counter-head">
            <span>🍽️ 出餐托盤（${ui.sequence.length}/3）</span>
            <button type="button" class="mg-inline-clear-btn" id="mg-monster-clear" ${!isOwner || isSolved || ui.sequence.length === 0 ? 'disabled' : ''}>🧹 清空</button>
          </div>
          <div class="mg-tavern-counter">${platesHtml}</div>
        </div>

        <div class="mg-tavern-stage">${charsHtml}</div>

        ${feedback ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>` : `<div class="mg-msg-slot whisper"><span>拖曳或輕點 3 隻怪獸上餐盤，點餐盤可單獨退點</span></div>`}

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-amber" id="mg-monster-submit">🔔 出餐</button>
        </div>
      </div>`;

    const addMonster = (id) => {
      if (!isOwner || isSolved || ui.sequence.includes(id) || ui.sequence.length >= 3) return;
      ui.sequence.push(id);
      playSfx('ding');
      renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, null);
    };

    container.querySelectorAll('.mg-tavern-char').forEach((el) => {
      const id = el.dataset.mid;
      bindDragAndTap(el, {
        dropSelector: '[data-drop="counter"]',
        disabled: !isOwner || isSolved || ui.sequence.includes(id),
        onTap: () => addMonster(id),
        onDrop: () => addMonster(id),
      });
    });

    container.querySelectorAll('.mg-ceramic-plate.filled').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.plateIdx);
        if (idx >= 0 && idx < ui.sequence.length) {
          ui.sequence.splice(idx, 1);
          playSfx('pop');
          renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, null);
        }
      });
    });

    const clearBtn = container.querySelector('#mg-monster-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.sequence = [];
        playSfx('pop');
        renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, null);
      });
    }

    const submitBtn = container.querySelector('#mg-monster-submit');
    bindCooldownButton(card.code, submitBtn, '🔔 出餐', !isOwner || isSolved || ui.sequence.length !== 3);
    if (submitBtn) {
      submitBtn.addEventListener('click', () => onAction('submit', { sequence: [...ui.sequence] }));
    }
  }

  const hanoiViews = new WeakMap();
  const HANOI_MAX_SPEED_DEPTH = 3;

  function renderHanoiTower(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    let view = hanoiViews.get(container);
    const isNewBoard = !view || !container.contains(view.stage) || view.cardCode !== card.code;
    if (isNewBoard) {
      view?.scene.dispose();
      container.innerHTML = `
        <div class="mg-apparatus mg-hanoi-wood">
          <div class="mg-top-bar">
            <span class="mg-app-title">🏛️ 五環河內塔</span>
            <div class="mg-top-right">
              <span class="mg-led-pill" data-hanoi-moves></span>
              <button type="button" class="mg-tut-pill-btn" id="mg-hanoi-reset">↺ 重置</button>
              ${tutBtnHtml()}
            </div>
          </div>
          <div class="mg-hanoi-stage">
            <div class="mg-hanoi-board">
              <canvas aria-hidden="true"></canvas>
              <div class="mg-hanoi-pegs">
                ${['左柱', '中柱', '右柱'].map((name, i) => `<button type="button" class="mg-hanoi-peg" data-drop-peg="${i}" data-name="${name}"><span>${name}</span></button>`).join('')}
              </div>
            </div>
          </div>
          <div class="mg-msg-slot" data-hanoi-status role="status"><span></span></div>
        </div>`;
      const stage = container.querySelector('.mg-hanoi-stage');
      const canvas = stage.querySelector('canvas');
      view = {
        cardCode: card.code,
        stage,
        canvas,
        scene: window.HanoiScene.create(canvas),
        pegs: [...stage.querySelectorAll('[data-drop-peg]')],
        selection: null,
        queue: [],
      };
      hanoiViews.set(container, view);
    }
    const { stage, pegs: controls, scene } = view;
    const { centers, stackHeight, raisedHeight, travelHeight } = window.HanoiScene;
    const pegs = st.pegs || [[], [], []];
    const moves = st.moves || 0;
    const playable = isOwner && !isSolved;
    const advanced = moves === view.moves + 1;
    const reset = moves < view.moves || moves > view.moves + 1 || st.startIdx !== view.startIdx;
    const rejected = view.pending && feedback && !advanced && !reset;
    const unexpectedMove = advanced && view.pending && pegs[view.pending.to].at(-1) !== view.pending.size;
    if (advanced || reset || feedback || !playable) {
      view.pending = null;
      view.drag = null;
    }
    if (reset || rejected || unexpectedMove || !playable) clearQueue();
    if (reset) view.moving = false;
    if (advanced) view.moving = true;
    view.moves = moves;
    view.startIdx = st.startIdx;

    const meter = container.querySelector('[data-hanoi-moves]');
    meter.textContent = `步數 ${moves}`;
    const status = container.querySelector('[data-hanoi-status]');
    const message = feedback?.text || (isSolved ? '五環歸位' : '提起或拖曳頂端圓環，放回原柱不計步數。');
    status.className = `mg-msg-slot ${rejected ? 'err' : feedback?.type || 'whisper'}`;
    status.firstElementChild.textContent = message;

    const topRing = (peg, board = pegs) => board[peg].at(-1);
    const canLand = (size, from, to, board = pegs) => from !== to && (!topRing(to, board) || size < topRing(to, board));
    const columnName = (peg) => controls[peg].dataset.name;

    function clearQueue() {
      view.queue.length = 0;
      view.selection = null;
    }

    function projectedBoard() {
      const board = pegs.map(stack => [...stack]);
      const movesAhead = view.pending?.legal ? [view.pending, ...view.queue] : view.queue;
      for (const { from, to, size } of movesAhead) {
        if (topRing(from, board) !== size || !canLand(size, from, to, board)) break;
        board[to].push(board[from].pop());
      }
      return board;
    }

    function updateBoard(options) {
      const targets = [];
      pegs.forEach((rings, peg) => {
        rings.forEach((size, depth) => {
          const selected = !view.moving && !view.pending && view.selection?.from === peg && size === view.selection.size;
          targets[size - 1] = { x: centers[peg], y: selected ? raisedHeight : .04 + depth * stackHeight };
        });
      });
      const drag = view.drag?.active ? view.drag : null;
      const elevated = drag || view.pending;
      if (elevated) targets[elevated.size - 1] = { x: elevated.x, y: travelHeight, follow: !!drag };
      const source = drag?.from ?? view.selection?.from;
      const forecast = projectedBoard();
      controls.forEach((button, peg) => {
        const ring = topRing(peg);
        button.disabled = !playable;
        button.setAttribute('aria-label', `${columnName(peg)}${ring ? `，頂環 ${ring}` : '，空柱'}`);
        button.setAttribute('aria-pressed', String(source === peg));
        button.classList.toggle('can-drop', source != null && canLand(topRing(source, forecast), source, peg, forecast));
        button.classList.toggle('is-drop-hover', drag?.to === peg && canLand(drag.size, drag.from, peg));
      });
      scene.set(targets, { ...options, queuedMoves: Math.min(view.queue.length, HANOI_MAX_SPEED_DEPTH) });
    }
    updateBoard({
      snap: isNewBoard || reset,
      landed: advanced ? () => {
        view.moving = false;
        if (isOwner && view.canvas.clientWidth) playSfx('hanoi-wood');
        if (isSolved) stage.classList.add('is-complete');
        if (!view.queue.length && !view.selection) return;
        if (playable && view.canvas.clientWidth) {
          const next = view.queue.shift();
          if (next && next.size === topRing(next.from) && canLand(next.size, next.from, next.to)) {
            requestMove(next.from, next.to, centers[next.from]);
            return;
          }
          if (next || (view.selection && view.selection.size !== topRing(view.selection.from))) clearQueue();
        } else clearQueue();
        updateBoard();
      } : null,
    });
    if (!isSolved) stage.classList.remove('is-complete');

    function requestMove(from, to, x) {
      const size = topRing(from);
      const pending = { from, to, size, x, legal: canLand(size, from, to) };
      // A later tap may already have selected the source for the next move.
      view.pending = pending;
      updateBoard();
      onAction('move', { from, to });
      // Recover the control state even if the action never gets a response.
      slotLater(container, () => {
        if (view.pending !== pending || !stage.isConnected) return;
        view.pending = null;
        clearQueue();
        updateBoard();
      }, 1800);
    }

    // Keep one source across server replies and animation boundaries. Commit the
    // second press before the destination ring can start its own drag.
    function pressPeg(peg) {
      if (!playable || view.drag?.active || view.pending?.legal === false) return;
      const forecast = projectedBoard();
      const selected = view.selection;
      if (!selected) {
        const size = topRing(peg, forecast);
        if (!size) return;
        view.selection = { from: peg, size };
        playSfx('pop');
      } else if (selected.from === peg) {
        view.selection = null;
      } else if (view.pending || view.moving) {
        if (!canLand(selected.size, selected.from, peg, forecast)) {
          status.className = 'mg-msg-slot err';
          status.firstElementChild.textContent = '大環不能壓小環';
          return;
        }
        view.queue.push({ ...selected, to: peg });
        view.selection = null;
      } else {
        view.selection = null;
        requestMove(selected.from, peg, centers[selected.from]);
        return;
      }
      updateBoard();
    }

    controls.forEach((button, peg) => {
      // Keyboard and assistive activation have no preceding pointerdown.
      button.onclick = event => { if (event.detail === 0 && !event.pointerType) pressPeg(peg); };
    });

    stage.onpointerdown = event => {
      if (!playable || event.button !== 0 || view.drag?.active) return;
      const button = event.target.closest('[data-drop-peg]');
      if (!button) return;
      const from = Number(button.dataset.dropPeg);
      view.drag = null;
      if ((!view.selection || view.selection.from === from) && !view.pending && !view.moving) {
        const size = topRing(from);
        if (size && scene.hitsRing(size, event.clientX, event.clientY)) {
          view.drag = { id: event.pointerId, startX: event.clientX, from, to: from, size, x: centers[from] };
        }
      }
      pressPeg(from);
    };
    stage.onpointermove = (event) => {
      const drag = view.drag;
      if (!drag || drag.id !== event.pointerId) return;
      // A quick tap can drift vertically. Only a deliberate lateral swipe starts dragging.
      if (!drag.active && Math.abs(event.clientX - drag.startX) < (event.pointerType === 'touch' ? 18 : 8)) return;
      if (!drag.active) {
        stage.setPointerCapture(drag.id);
        drag.active = true;
        view.selection = null;
      }
      const bounds = view.canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const touchOffset = event.pointerType === 'touch' ? 44 : 0;
      const y = event.clientY - bounds.top - touchOffset;
      drag.to = x >= 0 && x < bounds.width && y >= -6 && y <= bounds.height ? Math.floor(x * 3 / bounds.width) : null;
      drag.x = Math.max(centers[0], Math.min(centers[2], centers[drag.from] + scene.dragDistance(event.clientX - drag.startX)));
      updateBoard();
    };
    const finishDrag = (event) => {
      const drag = view.drag;
      if (!drag || drag.id !== event.pointerId) return;
      view.drag = null;
      if (!drag.active) return;
      if (event.type === 'pointerup' && drag.to !== null && drag.to !== drag.from) {
        requestMove(drag.from, drag.to, drag.x);
      } else {
        updateBoard();
      }
    };
    stage.onpointerup = finishDrag;
    stage.onpointercancel = finishDrag;
    stage.onlostpointercapture = (event) => {
      if (event.target === stage) finishDrag(event);
    };

    const resetButton = container.querySelector('#mg-hanoi-reset');
    resetButton.disabled = !playable;
    resetButton.onclick = () => {
      if (view.pending) return;
      view.drag = null;
      view.moving = false;
      clearQueue();
      playSfx('pop');
      updateBoard({ snap: true });
      onAction('reset', {});
    };
  }

  // ===== 6. 三元聯立幾何密碼鎖（對齊奧茲時鐘物理慣性無限循環轉輪） =====
  function renderSymbolLock(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ digits: [0, 0, 0], variantId: st.variantId }));
    if (ui.variantId !== st.variantId) {
      ui.digits = [0, 0, 0];
      ui.variantId = st.variantId;
    }

    const symbols = [
      { sym: '▲', cls: 'sym-tri', label: '三角' },
      { sym: '●', cls: 'sym-cir', label: '圓形' },
      { sym: '■', cls: 'sym-sqr', label: '方塊' },
    ];
    const digitsArr = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const trackItemsHtml = [...digitsArr, ...digitsArr, ...digitsArr]
      .map((d) => `<div class="tw-item">${d}</div>`)
      .join('');

    const colsHtml = symbols
      .map(
        (item, idx) => `<div class="tw-col-group mg-lock-col ${item.cls}">
          <div class="mg-dial-sym ${item.cls}">${item.sym}</div>
          <button type="button" class="tw-step-btn" data-lock-step="${idx}" data-delta="-1" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="${item.label}上一位">▲</button>
          <div class="tw-viewport mg-lock-vp" data-lock-dial="${idx}">
            <div class="tw-center-band"></div>
            <div class="tw-track">${trackItemsHtml}</div>
          </div>
          <button type="button" class="tw-step-btn" data-lock-step="${idx}" data-delta="1" ${!isOwner || isSolved ? 'disabled' : ''} aria-label="${item.label}下一位">▼</button>
        </div>`
      )
      .join('');

    container.innerHTML = `
      <div class="mg-apparatus mg-vault-lock">
        <div class="mg-top-bar">
          <span class="mg-app-title">🔐 幾何密碼鎖</span>
          <div class="mg-top-right">
            ${retryDotsHtml(st)}
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-lock-housing ${isSolved ? 'is-open' : ''} ${isSolved && feedback?.type === 'ok' ? 'is-unlocking' : ''} ${feedback?.type === 'err' ? 'shake' : ''}">
          <span class="mg-dial-rivet tl"></span><span class="mg-dial-rivet tr"></span>
          <span class="mg-dial-rivet bl"></span><span class="mg-dial-rivet br"></span>
          <div class="mg-lock-plaque">
            <div class="mg-plaque-sub">銘文算式</div>
            <div class="mg-plaque-eq">${esc(st.equation || '')}</div>
          </div>
          <div class="tw-wheel-picker mg-lock-picker">${colsHtml}</div>
          <div class="mg-lock-bolt" aria-hidden="true"><span></span></div>
        </div>

        ${feedback ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>` : `<div class="mg-msg-slot whisper"><span>甩動、滑輪或輕點轉輪上下緣調整密碼，問隊友線索</span></div>`}

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-amber" id="mg-lock-submit">🔓 解鎖密碼</button>
        </div>
      </div>`;

    const submitBtn = container.querySelector('#mg-lock-submit');
    const syncSubmitText = () => {
      if (!submitBtn) return;
      if (getCooldownRemainingSec(card.code) > 0) return;
      submitBtn.textContent = `🔓 解鎖密碼（${ui.digits.join('')}）`;
    };
    bindCooldownButton(card.code, submitBtn, `🔓 解鎖密碼（${ui.digits.join('')}）`, !isOwner || isSolved);

    const ITEM_H = 40;
    const COUNT = 10;
    const CYCLE_H = COUNT * ITEM_H;
    const controllers = {};

    container.querySelectorAll('.mg-lock-vp').forEach((vp) => {
      const idx = Number(vp.dataset.lockDial);
      const track = vp.querySelector('.tw-track');
      const items = [...track.querySelectorAll('.tw-item')];
      let offset = (ui.digits[idx] || 0) * ITEM_H;
      let velocity = 0;
      let rafId = null;
      let targetOffset = null;
      let dragging = false;
      let startY = 0;
      let movedPx = 0;
      let lastY = 0;
      let lastTime = 0;
      let lastDigit = ui.digits[idx] || 0;

      const wrapOffset = (val) => ((val % CYCLE_H) + CYCLE_H) % CYCLE_H;

      const renderTrack = (silent = false) => {
        const w = wrapOffset(offset);
        const translateY = ITEM_H - (w + CYCLE_H);
        track.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;
        const activeIdx = Math.round(w / ITEM_H) % COUNT;
        if (activeIdx !== lastDigit) {
          lastDigit = activeIdx;
          if (!silent) playSfx('lock-tick');
        }
        ui.digits[idx] = activeIdx;
        const centerGlobalIdx = COUNT + Math.round(w / ITEM_H);
        items.forEach((it, i) => it.classList.toggle('active', i === centerGlobalIdx));
        syncSubmitText();
      };

      const stopAnim = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        targetOffset = null;
      };

      const animateToNearest = () => {
        const nearest = Math.round(offset / ITEM_H) * ITEM_H;
        targetOffset = nearest;
        const stepSnap = () => {
          if (!vp.isConnected || targetOffset === null) return;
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
          if (!vp.isConnected) return;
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
        if (!isOwner || isSolved) return;
        const base = targetOffset !== null ? targetOffset : Math.round(offset / ITEM_H) * ITEM_H;
        stopAnim();
        targetOffset = base + deltaSteps * ITEM_H;
        const stepSmooth = () => {
          if (!vp.isConnected || targetOffset === null) return;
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

      if (isOwner && !isSolved) {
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
          const instantV = dy / dt;
          velocity = velocity * 0.55 + instantV * 0.45;
          lastY = e.clientY;
          lastTime = now;
          renderTrack();
        });

        const endDrag = (e) => {
          if (!dragging) return;
          dragging = false;
          if (movedPx < 5 && e && typeof e.clientY === 'number') {
            const rect = vp.getBoundingClientRect();
            const relY = e.clientY - rect.top;
            if (relY < rect.height * 0.36) return stepBy(-1);
            if (relY > rect.height * 0.64) return stepBy(1);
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
        vp.addEventListener(
          'wheel',
          (e) => {
            e.preventDefault();
            stepBy(e.deltaY > 0 ? 1 : -1);
          },
          { passive: false }
        );
      }

      controllers[idx] = { stepBy };
      renderTrack(true);
    });

    container.querySelectorAll('[data-lock-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.lockStep);
        const delta = Number(btn.dataset.delta);
        if (controllers[idx]) controllers[idx].stepBy(delta);
      });
    });

    if (submitBtn) {
      submitBtn.addEventListener('click', () => onAction('submit', { code: ui.digits.join('') }));
    }
    if (isSolved && feedback?.type === 'ok') playSfx('gate-click');
  }

  // ===== 7. 盲眼雷射光學陣（純座標 6x6、空白格/寶石標記、SVG 雷射延伸動畫） =====
  const LASER_COLORS = {
    RED: { hex: '#ff3b5c', label: '紅', short: '紅' },
    GREEN: { hex: '#22c55e', label: '綠', short: '綠' },
    BLUE: { hex: '#38bdf8', label: '藍', short: '藍' },
    YELLOW: { hex: '#facc15', label: '黃', short: '黃' },
    CYAN: { hex: '#2dd4bf', label: '青', short: '青' },
    MAGENTA: { hex: '#e879f9', label: '洋紅', short: '紫' },
    WHITE: { hex: '#f8fafc', label: '白', short: '白' },
  };
  const LASER_DIR_SYM = { UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→' };
  const GEM_MARK_LIST = ['RED', 'GREEN', 'BLUE', 'YELLOW', 'CYAN', 'MAGENTA'];
  const FILTER_MARK_LIST = ['RED', 'GREEN', 'BLUE'];
  const CELL_MARK_CYCLE = [null, 'wall', 'filter', 'splitter-b', 'splitter-f'];

  function renderFilterSvg(color, isMini) {
    const ci = LASER_COLORS[color] || LASER_COLORS.RED;
    const cls = isMini ? 'mg-lg-svg' : 'mg-mark-svg';
    return `<svg viewBox="0 0 44 44" class="${cls}">
      <line x1="6" y1="22" x2="34" y2="22" stroke="${ci.hex}" stroke-width="3" stroke-linecap="round"/>
      <polygon points="31,17 40,22 31,27" fill="${ci.hex}"/>
      <rect x="19" y="6" width="6" height="32" rx="3" fill="${ci.hex}" fill-opacity="0.45" stroke="${ci.hex}" stroke-width="2"/>
    </svg>`;
  }

  function renderSplitterSvg(type, isMini) {
    const cls = isMini ? 'mg-lg-svg' : 'mg-mark-svg';
    const isB = type === 1;
    const m = isB ? 'x1="9" y1="9" x2="35" y2="35"' : 'x1="35" y1="9" x2="9" y2="35"';
    const rx2 = isB ? 36 : 8;
    const rArrow = isB ? '32,18 40,22 32,26' : '12,18 4,22 12,26';
    return `<svg viewBox="0 0 44 44" class="${cls}">
      <line x1="22" y1="4" x2="22" y2="36" stroke="#bae6fd" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="18,33 22,40 26,33" fill="#bae6fd"/>
      <line x1="22" y1="22" x2="${rx2}" y2="22" stroke="#bae6fd" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="${rArrow}" fill="#bae6fd"/>
      <line ${m} stroke="#38bdf8" stroke-width="3.2" stroke-dasharray="5 3" stroke-linecap="round" opacity="0.88"/>
    </svg>`;
  }

  function renderCellMark(mark, filterColor) {
    if (mark === 'wall') return `<span class="mg-mark-ic">⬛</span>`;
    if (mark === 'filter') return renderFilterSvg(filterColor || 'RED', false);
    if (mark === 'splitter-b') return renderSplitterSvg(1, false);
    if (mark === 'splitter-f') return renderSplitterSvg(2, false);
    return '';
  }

  function renderEmitterSvg(dir, hex) {
    const rot = dir === 'RIGHT' ? 0 : dir === 'DOWN' ? 90 : dir === 'LEFT' ? 180 : -90;
    return `<svg viewBox="0 0 44 44" class="mg-em-svg" style="transform:rotate(${rot}deg);">
      <rect x="6" y="13" width="18" height="18" rx="4" fill="#1e293b" stroke="${hex}" stroke-width="2.4"/>
      <polygon points="24,10 39,22 24,34" fill="${hex}"/>
      <circle cx="15" cy="22" r="4" fill="#fff" opacity="0.9"/>
    </svg>`;
  }

  const LASER_STEP_MS = 165;
  const LASER_HOLD_MS = 1500;
  const LASER_FADE_MS = 500;
  const laserShots = new WeakMap();

  function laserTravelMs(trace) {
    if (!trace || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    return trace.segments.reduce((ms, seg) => Math.max(ms, (seg.step + 1) * LASER_STEP_MS), 0);
  }

  // One drawing surface for both beams and all splits. No per-segment animation objects.
  function drawLaserTrace(lab, trace, shot, onArrival) {
    const canvas = lab.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const gems = [...lab.querySelectorAll('[data-arrival]')];
    const fadeMs = shot.travel ? LASER_FADE_MS : 0;
    const travelEnd = shot.start + shot.travel;
    const fadeAt = travelEnd + LASER_HOLD_MS;
    const coord = n => n * 100 + 50;
    let arrived = false;
    function frame() {
      if (!lab.isConnected) return;
      const now = performance.now();
      const elapsed = now - shot.start;
      for (const gem of gems) {
        if (elapsed >= Number(gem.dataset.arrival)) gem.classList.remove('receiving');
      }
      if (!arrived && now >= travelEnd) {
        arrived = true;
        if (trace.matched) lab.querySelector('.mg-opt-grid-box').classList.add('solved-glow');
        onArrival();
      }
      ctx.clearRect(0, 0, 600, 600);
      if (now >= fadeAt + fadeMs) return;
      ctx.globalAlpha = now < fadeAt ? 1 : (fadeAt - now + fadeMs) / fadeMs;
      ctx.lineCap = 'round';
      for (const seg of trace.segments) {
        const progress = shot.travel ? Math.min(1, elapsed / LASER_STEP_MS - seg.step) : 1;
        if (progress <= 0) continue;
        ctx.beginPath();
        ctx.moveTo(coord(seg.c1), coord(seg.r1));
        ctx.lineTo(coord(seg.c1 + progress * (seg.c2 - seg.c1)), coord(seg.r1 + progress * (seg.r2 - seg.r1)));
        ctx.strokeStyle = LASER_COLORS[seg.color].hex;
        ctx.lineWidth = 13;
        ctx.stroke();
        ctx.strokeStyle = '#ffffffcc';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      for (const spark of trace.sparks) {
        if (shot.travel && elapsed < (spark.step + 1) * LASER_STEP_MS) continue;
        const x = coord(spark.c), y = coord(spark.r);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = Math.PI * i / 4;
          ctx.moveTo(x, y);
          ctx.lineTo(x + 31 * Math.cos(a), y + 31 * Math.sin(a));
        }
        ctx.strokeStyle = LASER_COLORS[spark.color].hex;
        ctx.stroke();
      }
      if (now < travelEnd || now >= fadeAt) requestAnimationFrame(frame);
      else setTimeout(frame, Math.ceil(fadeAt - now));
    }
    frame();
  }

  function renderLaserArray(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({
      cellMarks: {},
      filterColors: {},
      gemMarks: {},
      editingGemKey: null,
      editingFilterKey: null,
      variantId: st.variantId,
      attempts: st.attempts || 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.cellMarks = {};
      ui.filterColors = {};
      ui.gemMarks = {};
      ui.editingGemKey = null;
      ui.editingFilterKey = null;
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
    }

    const emitters = st.emitters || [];
    const mirrors = st.mirrors || [];
    const gems = st.gems || [];
    const trace = st.lastTrace || null;
    const isStale = !!st.traceStale;
    const shotId = [card.code, st.variantId, st.attempts, st.energyLeft, !!trace?.matched].join('-');
    const currentLab = container.querySelector('.mg-laser-lab');
    if (!feedback && !isStale && currentLab?.dataset.firing === shotId) return;
    const previousShot = laserShots.get(container);
    const fresh = trace && !isStale && (feedback?.type === 'laser-miss' || previousShot?.id !== shotId);
    const shot = fresh ? { id: shotId, start: performance.now(), travel: laserTravelMs(trace) } : previousShot;
    const gemMixed = (!isStale && trace && trace.gemMixed) || {};

    let gridHtml = '';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const key = `${r},${c}`;
        const em = emitters.find((e) => e.r === r && e.c === c);
        const mir = mirrors.find((m) => m.r === r && m.c === c);
        const gm = gems.find((g) => g.r === r && g.c === c);

        if (em) {
          const ci = LASER_COLORS[em.color] || LASER_COLORS.RED;
          gridHtml += `<div class="mg-opt-cell emitter" style="--lc:${ci.hex};" title="${ci.label}光發射器">
            ${renderEmitterSvg(em.dir, ci.hex)}
          </div>`;
        } else if (mir) {
          const ms = mir.state || 0;
          const bar =
            ms === 0
              ? `<span class="mg-mir-idle"></span>`
              : `<span class="mg-mir-bar ${ms === 1 ? 'slash-b' : 'slash-f'}"></span>`;
          gridHtml += `<button type="button" class="mg-opt-cell mirror ${ms ? 'active' : ''}" data-mir-r="${r}" data-mir-c="${c}" ${!isOwner || isSolved ? 'disabled' : ''} title="點擊切換鏡面角度">${bar}</button>`;
        } else if (gm) {
          const hitCol = gemMixed[key];
          const markCol = ui.gemMarks[key] || null;
          const ci = LASER_COLORS[hitCol];
          const arrival = ci && shot?.travel
            ? Math.max(0, ...trace.segments.filter(seg => seg.r2 === r && seg.c2 === c).map(seg => seg.step + 1)) * LASER_STEP_MS
            : 0;
          const isLit = !!(hitCol && trace?.matched);
          const isEditing = ui.editingGemKey === key;
          gridHtml += `<button type="button" class="mg-opt-cell gem ${arrival ? 'receiving' : ''} ${isLit ? 'lit' : ''} ${isEditing ? 'editing' : ''}" data-gem-key="${key}" data-arrival="${arrival}" ${!isOwner || isSolved ? 'disabled' : ''} style="${ci ? `--gc:${ci.hex};` : ''}" title="點擊標記寶石目標色">
            ${MissionKit.icon('gem')}
            ${markCol ? `<span class="mg-gem-tag" style="color:${LASER_COLORS[markCol].hex};">${LASER_COLORS[markCol].short}</span>` : ''}
          </button>`;
        } else {
          const cm = ui.cellMarks[key] || null;
          const isEditingFilter = ui.editingFilterKey === key;
          gridHtml += `<button type="button" class="mg-opt-cell empty ${cm ? 'marked' : ''} ${isEditingFilter ? 'editing' : ''}" data-empty-key="${key}" ${!isOwner || isSolved ? 'disabled' : ''} title="點擊標記黑牆/濾光/分光">
            ${renderCellMark(cm, ui.filterColors[key])}
          </button>`;
        }
      }
    }

    const energyLeft = typeof st.energyLeft === 'number' ? st.energyLeft : 3;
    const maxEnergy = st.maxEnergy || 3;
    const energyDots = Array.from({ length: maxEnergy })
      .map((_, i) => `<span class="mg-energy-bar ${i < energyLeft ? 'on' : ''}"></span>`)
      .join('');

    const paletteHtml = ui.editingGemKey
      ? `<div class="mg-gem-palette">
          <span class="mg-pal-title">目標色：</span>
          ${GEM_MARK_LIST.map((col) => `<button type="button" class="mg-pal-dot ${ui.gemMarks[ui.editingGemKey] === col ? 'active' : ''}" data-pick-gem-col="${col}" style="background:${LASER_COLORS[col].hex};" title="${LASER_COLORS[col].label}">${LASER_COLORS[col].short}</button>`).join('')}
          <button type="button" class="mg-pal-clear" data-pick-gem-col="CLEAR">清除</button>
        </div>`
      : ui.editingFilterKey
        ? `<div class="mg-gem-palette">
            <span class="mg-pal-title">濾光只過：</span>
            ${FILTER_MARK_LIST.map((col) => `<button type="button" class="mg-pal-dot ${(ui.filterColors[ui.editingFilterKey] || 'RED') === col ? 'active' : ''}" data-pick-filter-col="${col}" style="background:${LASER_COLORS[col].hex};" title="${LASER_COLORS[col].label}">${LASER_COLORS[col].short}</button>`).join('')}
            <button type="button" class="mg-pal-clear" data-pick-filter-col="DONE">完成</button>
          </div>`
        : '';

    container.innerHTML = `
      <div class="mg-apparatus mg-laser-lab">
        <div class="mg-top-bar">
          <span class="mg-app-title">⚡ 雷射光陣</span>
          <div class="mg-top-right">
            <span class="mg-led-pill">能量 ${energyLeft}/${maxEnergy} ${energyDots}</span>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-opt-legend">
          <span><em class="lg-em">▶</em>發射</span>
          <span><em class="lg-mir">╲</em>鏡座</span>
          <span><em class="lg-gem">${MissionKit.icon('gem')}</em>寶石</span>
          <span>⬛黑牆</span>
          <span class="lg-svg">${renderFilterSvg('RED', true)}濾光</span>
          <span class="lg-svg">${renderSplitterSvg(1, true)}分光</span>
        </div>

        <div class="mg-opt-board-wrap">
          <div class="mg-opt-col-axis"><span></span><span>A</span><span>B</span><span>C</span><span>D</span><span>E</span><span>F</span></div>
          <div class="mg-opt-body">
            <div class="mg-opt-row-axis"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></div>
            <div class="mg-opt-grid-box">
              <div class="mg-opt-grid">${gridHtml}</div>
              <canvas width="600" height="600" class="mg-opt-beams ${isStale ? 'stale' : ''}" aria-hidden="true"></canvas>
            </div>
          </div>
        </div>

        <div class="mg-opt-tools">
          ${paletteHtml || '<span>點空格標記障礙，點寶石選目標色</span>'}
        </div>
        ${!paletteHtml && feedback?.text ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>` : ''}

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-ghost" id="mg-laser-clear" ${!isOwner || isSolved ? 'disabled' : ''}>🧹 收起鏡面</button>
          ${
            energyLeft > 0
              ? `<button type="button" class="mg-key-amber" id="mg-laser-fire">⚡ 脈衝試射</button>`
              : `<button type="button" class="mg-key-amber" id="mg-laser-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄 換圖重抽</button>`
          }
        </div>
      </div>`;

    const lab = container.querySelector('.mg-laser-lab');
    if (!trace) {
      laserShots.delete(container);
    } else if (shot?.id === shotId) {
      laserShots.set(container, shot);
      const miss = feedback?.type === 'laser-miss';
      if (miss) {
        lab.dataset.firing = shotId;
        lab.inert = true;
      }
      drawLaserTrace(lab, trace, shot, () => {
        if (!miss) return;
        lab.inert = false;
        delete lab.dataset.firing;
        if (!lab.isConnected || !lab.getClientRects().length) return;
        lab.classList.add('mg-err-shake');
        if (feedback.message) {
          const message = document.createElement('div');
          message.className = 'mg-msg-slot err';
          message.textContent = feedback.message;
          lab.append(message);
        }
        feedback.onArrival();
      });
    }

    container.querySelectorAll('[data-mir-r]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.editingGemKey = null;
        ui.editingFilterKey = null;
        playSfx('pop');
        onAction('toggleMirror', { r: Number(btn.dataset.mirR), c: Number(btn.dataset.mirC) });
      });
    });

    container.querySelectorAll('[data-empty-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.editingGemKey = null;
        const key = btn.dataset.emptyKey;
        const cur = ui.cellMarks[key] || null;
        const next = CELL_MARK_CYCLE[(CELL_MARK_CYCLE.indexOf(cur) + 1) % CELL_MARK_CYCLE.length];
        if (next) {
          ui.cellMarks[key] = next;
          if (next === 'filter') {
            ui.filterColors[key] = ui.filterColors[key] || 'RED';
            ui.editingFilterKey = key;
          } else {
            ui.editingFilterKey = null;
          }
        } else {
          delete ui.cellMarks[key];
          delete ui.filterColors[key];
          ui.editingFilterKey = null;
        }
        playSfx('pop');
        renderLaserArray(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    container.querySelectorAll('[data-gem-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.gemKey;
        ui.editingFilterKey = null;
        ui.editingGemKey = ui.editingGemKey === key ? null : key;
        playSfx('pop');
        renderLaserArray(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    container.querySelectorAll('[data-pick-gem-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!ui.editingGemKey) return;
        const col = btn.dataset.pickGemCol;
        if (col === 'CLEAR') delete ui.gemMarks[ui.editingGemKey];
        else ui.gemMarks[ui.editingGemKey] = col;
        ui.editingGemKey = null;
        playSfx('coin');
        renderLaserArray(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    container.querySelectorAll('[data-pick-filter-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!ui.editingFilterKey) return;
        const col = btn.dataset.pickFilterCol;
        if (col !== 'DONE') ui.filterColors[ui.editingFilterKey] = col;
        ui.editingFilterKey = null;
        playSfx('coin');
        renderLaserArray(container, card, st, isOwner, isSolved, onAction, null);
      });
    });

    const clearBtn = container.querySelector('#mg-laser-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.editingGemKey = null;
        ui.editingFilterKey = null;
        playSfx('pop');
        onAction('clearMirrors', {});
      });
    }

    const fireBtn = container.querySelector('#mg-laser-fire');
    bindCooldownButton(card.code, fireBtn, '⚡ 脈衝試射', !isOwner || isSolved);
    if (fireBtn) {
      fireBtn.addEventListener('click', () => {
        ui.editingGemKey = null;
        ui.editingFilterKey = null;
        playSfx('weigh');
        onAction('fire', {});
      });
    }

    const resetBtn = container.querySelector('#mg-laser-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        ui.editingGemKey = null;
        ui.editingFilterKey = null;
        playSfx('pop');
        onAction('reset', {});
      });
    }
  }

  // ===== 8. 盲測溶液調配室 (chemistry-lab) =====
  const CHEM_STYLES = {
    EMPTY:        { bg: 'transparent', glow: 'transparent' },
    CLEAR:        { bg: 'rgba(226, 232, 240, 0.36)', glow: 'rgba(226, 232, 240, 0.25)' },
    DULL:         { bg: 'rgba(100, 116, 139, 0.55)', glow: 'rgba(100, 116, 139, 0.2)' },
    DECOY_AMBER:  { bg: '#fbbf24', glow: 'rgba(251, 191, 36, 0.35)' },
    DECOY_VIOLET: { bg: '#c084fc', glow: 'rgba(192, 132, 252, 0.35)' },
    DECOY_TEAL:   { bg: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.35)' },
    DECOY_ROSE:   { bg: '#fb7185', glow: 'rgba(251, 113, 133, 0.35)' },
    DECOY_ORANGE: { bg: '#fb923c', glow: 'rgba(251, 146, 60, 0.35)' },
    DECOY_MINT:   { bg: '#4ade80', glow: 'rgba(74, 222, 128, 0.35)' },
    DECOY_INDIGO: { bg: '#818cf8', glow: 'rgba(129, 140, 248, 0.35)' },
    YELLOW:       { bg: '#facc15', glow: 'rgba(250, 204, 21, 0.45)' },
    BLUE:         { bg: '#2563eb', glow: 'rgba(37, 99, 235, 0.45)' },
    RED:          { bg: '#e11d48', glow: 'rgba(225, 29, 72, 0.45)' },
    CYAN:         { bg: '#06b6d4', glow: 'rgba(6, 182, 212, 0.45)' },
    VIOLET:       { bg: '#9333ea', glow: 'rgba(147, 51, 234, 0.55)' },
    EMERALD:      { bg: '#10b981', glow: 'rgba(16, 185, 129, 0.6)' },
    AMBER:        { bg: '#f59e0b', glow: 'rgba(245, 158, 11, 0.55)' },
    TEAL:         { bg: '#14b8a6', glow: 'rgba(20, 184, 166, 0.55)' },
  };

  function renderChemBottleSvg() {
    return `<svg viewBox="0 0 44 52" class="mg-chem-bottle-svg">
      <rect x="17" y="3" width="10" height="7" rx="2" fill="#94a3b8"/>
      <path d="M18 10 L18 17 L9 27 L9 44 Q9 48 14 48 L30 48 Q35 48 35 44 L35 27 L26 17 L26 10 Z" fill="rgba(226,232,240,0.14)" stroke="rgba(226,232,240,0.72)" stroke-width="2" stroke-linejoin="round"/>
      <path d="M11 31 L33 31 L33 44 Q33 46 30 46 L14 46 Q11 46 11 44 Z" fill="rgba(226,232,240,0.28)"/>
      <line x1="14" y1="36" x2="28" y2="36" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`;
  }

  function renderChemVesselSvg(vId, v, cs, isMain, isSolved, isBoom) {
    const itemsLen = v.items ? v.items.length : 0;
    const pct = isSolved && isMain ? 76 : Math.min(82, itemsLen * (isMain ? 20 : 38));
    const liqY = 86 - (pct * 0.62);
    const clipId = `chemClip_${vId}_${Math.floor(Math.random() * 10000)}`;
    const hasLiq = pct > 0 && cs.bg !== 'transparent';
    const bubbles = hasLiq
      ? `<circle cx="34" cy="${Math.min(80, liqY + 12)}" r="2.2" fill="rgba(255,255,255,0.6)" class="mg-chem-bub b1"/>
         <circle cx="48" cy="${Math.min(82, liqY + 18)}" r="1.6" fill="rgba(255,255,255,0.5)" class="mg-chem-bub b2"/>`
      : '';
    const boomSvg = isBoom
      ? `<g class="mg-chem-boom-fx">
           <circle cx="42" cy="22" r="14" fill="rgba(239,68,68,0.45)"/>
           <circle cx="32" cy="14" r="9" fill="rgba(251,146,60,0.55)"/>
           <circle cx="52" cy="15" r="8" fill="rgba(148,163,184,0.6)"/>
         </g>`
      : '';

    if (isMain) {
      return `<svg viewBox="0 0 84 94" class="mg-chem-vessel-svg main ${isSolved ? 'solved' : ''}">
        <defs>
          <clipPath id="${clipId}">
            <path d="M34 16 L34 32 L13 78 Q11 86 19 86 L65 86 Q73 86 71 78 L50 32 L50 16 Z"/>
          </clipPath>
        </defs>
        ${
          hasLiq
            ? `<g clip-path="url(#${clipId})">
                <rect x="8" y="${liqY}" width="68" height="${92 - liqY}" fill="${cs.bg}" opacity="0.9"/>
                <ellipse cx="42" cy="${liqY}" rx="28" ry="3.5" fill="rgba(255,255,255,0.32)"/>
                ${bubbles}
              </g>`
            : ''
        }
        <path d="M31 14 L53 14 M34 14 L34 32 L13 78 Q11 86 19 86 L65 86 Q73 86 71 78 L50 32 L50 14" fill="none" stroke="${isSolved ? '#34d399' : 'rgba(226,232,240,0.78)'}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="28" y1="54" x2="36" y2="54" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>
        <line x1="23" y1="68" x2="33" y2="68" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>
        ${boomSvg}
      </svg>`;
    }

    return `<svg viewBox="0 0 84 94" class="mg-chem-vessel-svg">
      <defs>
        <clipPath id="${clipId}">
          <path d="M18 20 L18 78 Q18 86 26 86 L58 86 Q66 86 66 78 L66 20 Z"/>
        </clipPath>
      </defs>
      ${
        hasLiq
          ? `<g clip-path="url(#${clipId})">
              <rect x="14" y="${liqY}" width="56" height="${92 - liqY}" fill="${cs.bg}" opacity="0.88"/>
              <ellipse cx="42" cy="${liqY}" rx="23" ry="3" fill="rgba(255,255,255,0.32)"/>
              ${bubbles}
            </g>`
          : ''
      }
      <path d="M14 18 L18 22 L18 78 Q18 86 26 86 L58 86 Q66 86 66 78 L66 22 L69 18" fill="none" stroke="rgba(226,232,240,0.75)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="24" y1="42" x2="32" y2="42" stroke="rgba(255,255,255,0.38)" stroke-width="1.5"/>
      <line x1="24" y1="58" x2="34" y2="58" stroke="rgba(255,255,255,0.38)" stroke-width="1.5"/>
      <line x1="24" y1="74" x2="31" y2="74" stroke="rgba(255,255,255,0.38)" stroke-width="1.5"/>
      ${boomSvg}
    </svg>`;
  }

  function renderChemistryLab(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ selected: null, variantId: st.variantId, attempts: st.attempts || 0, fx: null }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.selected = null;
      ui.fx = null;
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
    }

    const reagents = st.reagents || [];
    const vessels = st.vessels || {};
    const safetyLeft = typeof st.safetyLeft === 'number' ? st.safetyLeft : 3;
    const maxSafety = st.maxSafety || 3;
    const disabled = !isOwner || isSolved || safetyLeft <= 0;

    const targetCol = (CHEM_STYLES[st.targetStyle] || CHEM_STYLES.EMERALD).bg;
    const phTest = st.lastPhTest;
    const phStripClass = !phTest ? 'idle' : phTest.ph === 'ACID' ? 'acid' : phTest.ph === 'BASE' ? 'base' : 'neutral';
    const phLabel = !phTest ? '待測' : phTest.ph === 'ACID' ? '偏酸' : phTest.ph === 'BASE' ? '偏鹼' : '中性';

    const rackHtml = reagents
      .map((r) => {
        const isSel = ui.selected && ui.selected.type === 'reagent' && ui.selected.id === r.id;
        return `<div class="mg-chem-reagent ${isSel ? 'selected' : ''}" data-chem-reg="${esc(r.id)}">
          ${renderChemBottleSvg()}
          <div class="mg-chem-reg-label">${esc(r.label)} · ${esc(r.code)}</div>
          <div class="mg-chem-reg-trait">${r.icon} ${esc(r.trait)}</div>
        </div>`;
      })
      .join('');

    const recentFx = ui.fx && Date.now() - ui.fx.ts < 650 ? ui.fx : null;

    const renderVessel = (vId, title, isMain) => {
      const baseV = vessels[vId] || { items: [], state: 'EMPTY', label: isMain ? '待合成' : '空燒杯' };
      const v = isSolved && isMain ? { ...baseV, state: st.targetStyle, label: st.targetName } : baseV;
      const cs = CHEM_STYLES[v.state] || CHEM_STYLES.EMPTY;
      const isSel = ui.selected && ui.selected.type === 'vessel' && ui.selected.id === vId;
      const isEmptyAnim = recentFx && recentFx.vesselId === vId && recentFx.type === 'empty';
      const isBoom = feedback?.type === 'err' && (!recentFx || recentFx.vesselId === vId || isMain);
      const seqNames = (v.items || []).map((id) => (reagents.find((r) => r.id === id) || {}).label || id).join('+');
      return `<div class="mg-chem-vessel ${isMain ? 'main' : 'beaker'} ${isSel ? 'selected' : ''} ${isEmptyAnim ? 'tilting' : ''} ${isBoom ? 'boom-shake' : ''}" data-chem-vessel="${vId}" data-chem-drop="${vId}">
        <div class="mg-chem-v-head">
          <span>${title}</span>
          <button type="button" class="mg-inline-clear-btn mg-chem-clr" data-chem-clear="${vId}" ${disabled || !(baseV.items && baseV.items.length) ? 'disabled' : ''}>倒掉</button>
        </div>
        <div class="mg-chem-svg-wrap">
          ${renderChemVesselSvg(vId, v, cs, isMain, isSolved, isBoom)}
        </div>
        <div class="mg-chem-v-caption">${esc(v.label)}${seqNames ? `（${esc(seqNames)}）` : ''}</div>
      </div>`;
    };

    const hintMsg = ui.selected
      ? ui.selected.type === 'reagent'
        ? `已拿起 ${(reagents.find((r) => r.id === ui.selected.id) || {}).label || ''}，請點上方燒杯或反應瓶倒入`
        : '已端起預混燒杯，請點「★ 最終反應瓶」匯入或點「pH 試紙」檢驗'
      : '拖曳或輕點下方試劑倒入上方容器，點右上角「倒掉」可清空';

    container.innerHTML = `
      <div class="mg-apparatus mg-chem-lab" data-holding="${ui.selected?.type || ''}">
        <div class="mg-top-bar">
          <span class="mg-app-title">⚗️ 盲測溶液調配室</span>
          <div class="mg-top-right">
            <span class="mg-chem-safety ${safetyLeft <= 1 ? 'low' : ''}">安全 ${safetyLeft}/${maxSafety}</span>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-chem-bench-wrap">
          <div class="mg-chem-top-strip">
            <div class="mg-chem-target">
              <span class="mg-chem-swatch" style="background:${targetCol};"></span>
              <div class="mg-chem-t-name">目標 · ${esc(st.targetName)}</div>
            </div>
            <button type="button" class="mg-chem-ph-zone" data-chem-drop="ph" id="mg-chem-ph" ${disabled ? 'disabled' : ''} title="點擊或拖曳燒杯至此檢驗 pH">
              <span class="mg-ph-paper ${phStripClass}"></span>
              <span class="mg-ph-txt">pH：${phLabel}</span>
            </button>
          </div>

          <div class="mg-chem-bench">
            ${renderVessel('beakerA', '預混燒杯 A', false)}
            ${renderVessel('finalFlask', '★ 最終反應瓶', true)}
            ${renderVessel('beakerB', '預混燒杯 B', false)}
          </div>
        </div>

        <div class="mg-chem-rack">${rackHtml}</div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>${esc(hintMsg)}</span></div>`
        }

        ${
          safetyLeft <= 0
            ? `<div class="mg-bottom-bar"><button type="button" class="mg-key-amber" id="mg-chem-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄 安全額度耗盡，換題重抽</button></div>`
            : ''
        }
      </div>`;

    // 綁定試劑瓶拖曳＋輕點
    container.querySelectorAll('[data-chem-reg]').forEach((el) => {
      const regId = el.dataset.chemReg;
      bindDragAndTap(el, {
        disabled,
        dropSelector: '[data-chem-drop="beakerA"], [data-chem-drop="beakerB"], [data-chem-drop="finalFlask"]',
        onTap: () => {
          ui.selected = ui.selected && ui.selected.type === 'reagent' && ui.selected.id === regId ? null : { type: 'reagent', id: regId };
          playSfx('pop');
          renderChemistryLab(container, card, st, isOwner, isSolved, onAction, null);
        },
        onDrop: (target) => {
          const vesselId = target.dataset.chemDrop;
          ui.selected = null;
          ui.fx = { vesselId, type: 'pour', ts: Date.now() };
          playSfx('chem-pour');
          onAction('pourReagent', { reagentId: regId, vesselId });
        },
      });
    });

    // 綁定預混燒杯拖曳（至最終反應瓶或 pH 試紙）＋輕點
    container.querySelectorAll('[data-chem-vessel]').forEach((el) => {
      const vId = el.dataset.chemVessel;
      const vItems = (vessels[vId] && vessels[vId].items) || [];
      const handleTap = () => {
        if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;
        if (ui.selected && ui.selected.type === 'reagent') {
          const rId = ui.selected.id;
          ui.selected = null;
          ui.fx = { vesselId: vId, type: 'pour', ts: Date.now() };
          playSfx('chem-pour');
          onAction('pourReagent', { reagentId: rId, vesselId: vId });
          return;
        }
        if (ui.selected && ui.selected.type === 'vessel') {
          const fromId = ui.selected.id;
          ui.selected = null;
          if (fromId === vId) {
            renderChemistryLab(container, card, st, isOwner, isSolved, onAction, null);
            return;
          }
          if (vId === 'finalFlask') {
            ui.fx = { vesselId: 'finalFlask', type: 'pour', ts: Date.now() };
            playSfx('chem-pour');
            onAction('pourBeaker', { fromId, toId: 'finalFlask' });
            return;
          }
          renderChemistryLab(container, card, st, isOwner, isSolved, onAction, { type: 'err', text: '預混燒杯之間不可互相傾倒，請匯入中央最終反應瓶！' });
          return;
        }
        if ((vId === 'beakerA' || vId === 'beakerB') && vItems.length > 0) {
          ui.selected = { type: 'vessel', id: vId };
          playSfx('pop');
          renderChemistryLab(container, card, st, isOwner, isSolved, onAction, null);
        }
      };

      if ((vId === 'beakerA' || vId === 'beakerB') && vItems.length > 0) {
        bindDragAndTap(el, {
          disabled,
          dropSelector: '[data-chem-drop="finalFlask"], [data-chem-drop="ph"]',
          onTap: handleTap,
          onDrop: (target) => {
            const dropId = target.dataset.chemDrop;
            ui.selected = null;
            if (dropId === 'ph') {
              playSfx('pop');
              onAction('testPh', { vesselId: vId });
            } else if (dropId === 'finalFlask') {
              ui.fx = { vesselId: 'finalFlask', type: 'pour', ts: Date.now() };
              playSfx('chem-pour');
              onAction('pourBeaker', { fromId: vId, toId: 'finalFlask' });
            }
          },
        });
      } else {
        el.addEventListener('click', (e) => {
          if (e.target.closest('[data-chem-clear]')) return;
          handleTap();
        });
      }
    });

    // 清空按鈕（就近位於容器右上角）
    container.querySelectorAll('[data-chem-clear]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;
        ui.selected = null;
        ui.fx = { vesselId: btn.dataset.chemClear, type: 'empty', ts: Date.now() };
        playSfx('chem-empty');
        onAction('clearVessel', { vesselId: btn.dataset.chemClear });
      });
    });

    // 點擊 pH 試紙區（若已選燒杯）
    const phBtn = container.querySelector('#mg-chem-ph');
    if (phBtn) {
      phBtn.addEventListener('click', () => {
        if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;
        if (ui.selected && ui.selected.type === 'vessel') {
          const fromId = ui.selected.id;
          ui.selected = null;
          playSfx('pop');
          onAction('testPh', { vesselId: fromId });
        } else {
          renderChemistryLab(container, card, st, isOwner, isSolved, onAction, {
            type: 'info',
            text: '請先點選（或拖曳）已調配液體的預混燒杯，再沾取 pH 試紙！',
          });
        }
      });
    }

    const chemResetBtn = container.querySelector('#mg-chem-reset');
    if (chemResetBtn) {
      chemResetBtn.addEventListener('click', () => {
        ui.selected = null;
        playSfx('pop');
        onAction('reset', {});
      });
    }
  }

  // ===== 精品桌遊規則卡解說引擎（單頁免翻頁、去膠囊化、嚴格不劇透隊友線索） =====
  const GUIDE_CARDS = {
    'potion-bench': {
      icon: '🧪',
      title: '魔藥調配台',
      subtitle: '依序調配 5 瓶魔藥完成煉製',
      sections: [
        {
          label: '操作方式',
          items: [
            '將下方 5 瓶魔藥拖曳或點選放入大釜槽位，排好後按「✨ 開始煉製」。',
            '點槽位內魔藥可退回，或按「🧹 倒空」重新排列。',
          ],
        },
        {
          label: '規則限制',
          items: [
            '共有 1 次修正機會；再次失敗將重新洗牌配方。',
          ],
        },
      ],
    },
    'balance-scale': {
      icon:'⚖️', title:'天平秤重找假幣', subtitle:'九枚裡找出唯一假幣',
      diagram:'coin 點幣上秤|scale 提秤兩次|target 選幣指認',
      footnote:'點秤盤可固定放幣方向，再點恢復交替。秤完兩次直接點幣，開局 30 秒後可確認。',
    },
    'blind-maze': {
      icon:'🗺️', title:'暗室盲走迷宮', subtitle:'聽隊友導航，帶鑰匙走到右上角',
      diagram:'pad 走一格|key 取鑰匙|door 到達出口',
      footnote:'報出座標再前進。踩到陷阱會回到起點。',
    },
    'monster-diner': {
      icon: '🍽️',
      title: '怪獸點餐機',
      subtitle: '依正確順序出餐 3 隻指定怪獸',
      sections: [
        {
          label: '操作方式',
          items: [
            '觀察每隻怪獸的外觀特徵，依序放入餐盤後按下送餐驗證。',
          ],
        },
        {
          label: '規則限制',
          items: [
            '送餐錯誤超過修正次數後，菜單將重新洗牌。',
          ],
        },
      ],
    },
    'hanoi-tower': {
      icon:'🗼', title:'五環河內塔', subtitle:'向隊友確認目標柱與步數，再移動五環',
      diagram:'rings 取頂環|hand 拖到另一柱|rings 小環疊上方',
      footnote:'先點來源柱，再點目標柱。再點一次來源柱可取消。',
    },
    'symbol-lock': {
      icon:'🔐', title:'幾何密碼鎖', subtitle:'推算三個圖形的數字，解開密碼',
      diagram:'▲ 問線索|wheel 撥轉輪|lock 解鎖',
      footnote:'轉輪可上下滑動，也可輕點箭頭。',
    },
    'laser-array': {
      icon:'🔦', title:'盲眼雷射光學陣', subtitle:'讓兩道色光同時點亮寶石',
      diagram:'mirror 點鏡轉向|beam 發射光束|gem 點亮寶石',
      footnote:'向兩位隊友確認黑牆、濾光與分光位置。點空格或寶石做記號，記號不會改變實際光路。',
    },
    'chemistry-lab': {
      icon:'⚗️', title:'盲測溶液調配室', subtitle:'避開禁忌，調出指定溶液',
      diagram:'drop 選試劑|beaker 預混 A 或 B|flask 匯入反應瓶',
      footnote:'先在小杯調色，再依序匯入中央。點杯旁的「倒掉」可清空。',
    },
    'dial-lock': {
      icon:'🧬', title:'基因守護箴言', subtitle:'找出守護箴言中的四位數',
      diagram:'page 收集箴言|wheel 撥四輪|lock 開啟基因鎖',
      footnote:'每枚徽記對應一個轉輪。與持有線索的隊友核對。',
    },
    'bridge-path': {
      icon:'🌉', title:'豆子埔溪渡橋記', subtitle:'一筆走遍所有河道格，連到出口',
      diagram:'door 從入口出發|route 連相鄰格|bridge 通往出口',
      footnote:'每格只走一次。木橋可拖到 ①、② 做記號。',
    },
    'river-crossing': {
      icon:'🚤', title:'拉普拉斯盲測渡河', subtitle:'七趟內，讓四位夥伴都到北岸',
      diagram:'hand 點夥伴|boat 最多兩位|↑ 啟航',
      footnote:'點船上夥伴可下船。出發前先核對兩岸的看管禁忌。',
    },
    'water-jugs': {
      icon:'💧', title:'精靈量杯調水台', subtitle:'互倒三座量杯，量出指定水量',
      diagram:'beaker 點來源杯|drop 倒入另一杯|check 驗證水量',
      footnote:'也可直接拖曳。來源倒空或目標裝滿才會停。',
    },
    'rune-fifteen': {
      icon:'🎨', title:'符文彩磚陣', subtitle:'依線索排好彩磚，把最後一片嵌入空位',
      diagram:'grid 找空格|↔ 滑動整列|tile 嵌入封印',
      footnote:'點同排彩磚也能連推。封印磚可以拖到空格。',
    },
    'curtain-call': {
      icon:'📷', title:'百變怪的謝幕照', subtitle:'找出每一幕被百變怪冒充的演員',
      diagram:'↔ 換幕|search 點人放大|target 指認三幕',
      footnote:'與隊友核對後台紀錄。提交前，點下方劇照可重新指認。',
    },
    'backpack-pack': {
      icon:'🎒', title:'探險家背包塞箱', subtitle:'依三條線索，把六件裝備裝滿背包',
      diagram:'piece 選裝備|↻ 轉向|grid 放進背包',
      footnote:'拖曳或點左上定位格放置。共邊要整條邊相接，碰角不算。',
    },
    'dorm-assign': {
      icon:'🏠', title:'寶可夢宿舍分配表', subtitle:'依線索安排八個房間，住滿後點名',
      diagram:'hand 選住客|house 點房入住|⇄ 對調房間',
      footnote:'拖曳也能入住。連點房間兩下可退房。點名有兩次機會。',
    },
    'seismic-locator': {
      icon:'📡', title:'地震波定位台', subtitle:'依三站的紀錄，判斷震央與規模',
      diagram:'wave 選測站|target 調震央距|pin 點圖定位',
      footnote:'藍色到時差問波速，橙色振幅查規模。點深度看剖面，三站畫圓後標記震央。',
    },
    'magnet-twins': {
      icon:'🧲', title:'磁極雙子', subtitle:'兩人同時站上各自顏色的終點',
      roles:[
        {name:'正電拍拍',desc:'踩紅板、發射磁力'},
        {name:'負電拍拍',desc:'踩藍板、切換極性'},
      ],footnote:'金圈是你。用十字鍵、點鄰格或滑動走一格。',
    },
    'shadow-maze': {
      icon:'🌗', title:'光影鏡像迷宮', subtitle:'互報兩種視野，各自走到終點',
      diagram:'sun 白晝|moon 黑夜|stairs 同時登頂',
      roles:[{name:'太陽伊布',desc:'探索白晝'},{name:'月亮伊布',desc:'探索黑夜'}],
      footnote:'長按一格，兩人一起看。十字鍵、滑動或點鄰格移動。元氣用盡只重置本層。',
    },
    'gravity-astrolabe': {
      icon:'🌌', title:'重力星盤', subtitle:'讓兩顆星珠同時停在同色星洞',
      diagram:'tilt 傾斜星盤|ball 雙珠滑行|target 同時入洞',
      roles:[{name:'代歐奇希斯',desc:'南北傾斜，看紅洞'},{name:'巨金怪',desc:'東西傾斜，看藍洞'}],
      footnote:'滑動或按鍵傾盤。星珠撞上牆、石柱或另一顆珠子才會停，單獨停在洞口仍能滾動。',
    },
    'portal-box': {
      icon:'🌀', title:'雙向傳送', subtitle:'把箱子推入核心槽，讓兩室一起亮起',
      roles:[
        {name:'凱西・藍室',desc:'推箱、旋轉藍門'},
        {name:'超夢・橘室',desc:'推箱、旋轉橘門'},
      ],footnote:'虛線標出本室出口。出現 × 時，先移開障礙或轉門。',
    },
    'phase-bridge': {
      icon:'🏛️', title:'相位神殿', subtitle:'保持鎖鏈連接，兩人同站樓梯',
      diagram:'chain 相距 ≤ 3|key 有鑰匙先拿|stairs 一起登樓',
      roles:[{name:'噴火龍',desc:'走紅橋，切換藍橋'},{name:'水箭龜',desc:'走藍橋，切換紅橋'}],
      footnote:'你每走一步，隊友的橋就切換一次。看隊友的畫面找自己的橋，方向鍵亮「!」時先讓隊友下橋。',
    },
    'gear-vault': {
      icon:'⚙️', title:'齒輪密室', subtitle:'連動齒輪，送耿鬼抵達出口',
      diagram:'gear 轉動齒輪|key 前兩層取鑰匙|tile 末層推核心',
      roles:[{name:'齒輪怪',desc:'沿輪緣左右轉'},{name:'耿鬼',desc:'移動、推動核心'}],
      footnote:'輕點順轉，沿輪緣滑動可逆轉。咬合的鄰輪會反轉。',
    },
    'twin-cube': {
      icon:'◈', title:'雙面立方體', subtitle:'讓日月雙珠同時落入各自的環',
      diagram:'cube 拖看背面|grid 點看單面|tilt 按鍵翻轉',
      roles:[{name:'橫軸師',desc:'向左或向右'},{name:'縱軸師',desc:'向上或向下'}],
      footnote:'每次翻 90°。側面珠子朝新正面滑，遇柱停，跨稜後只走一格。正背面珠子不動。',
    },
    'deep-dive': {
      icon:'⚓', title:'深海潛航', subtitle:'回收所有信標，趁氧氣耗盡前返港',
      roles:[
        {name:'航行員',desc:'選航向與深度，淺航返港'},
        {name:'工程員',desc:'分配五點能源，加速走兩格'},
      ],footnote:'雙方確認才航行。每段耗一格氧氣，受阻不耗氧。',
    },
    'twin-water': {
      icon:'≈', title:'雙城水利局', subtitle:'供足城市用水，達成季末目標',
      diagram:'drop 直放當天到|gear 發電隔天到|loop 回收隔天用',
      roles:[{name:'上游局',desc:'分配直放與發電'},{name:'下游局',desc:'安排灌溉與回收'}],
      footnote:'先扣城市用水。每日結算水庫上限 7，下游上限 2。季末庫水至少 2。',
    },
    'clockwork': {
      icon:'⚙', title:'古代機械工坊', subtitle:'用八格指令啟動齒輪，再走到出口',
      diagram:'route 寫入主列|loop 呼叫副列|play 單步或執行',
      footnote:'左右原地轉向，前進走一格。副列跑完會回到主列，主列可循環一至四次。',
    },
    'crystal-mine': {
      icon:'◆', title:'水晶礦坑', subtitle:'依數字找出全部水晶',
      diagram:'hex 點數看鄰格|gem 標水晶|× 排除空格',
      footnote:'數字是周圍六格的水晶數。再點一次取消標記，標滿後開採。',
    },
    'lost-gallery': {
      icon:'▧', title:'消失的第七幅畫', subtitle:'讓相鄰畫作的物件相接',
      diagram:'frame 放進畫框|search 切換遠近|beam 投射光線',
      footnote:'先上排再下排，都從左往右。上一幅右側的物件要接到下一幅左側。',
    },
    'forbidden-alchemy': {
      icon:'⚗', title:'禁忌鍊金術', subtitle:'兩座爐同步運作，依序鍊出配方',
      diagram:'hand 拆到手上|→ 送到對岸|flask 合手中、收盤中',
      roles:[{name:'金爐',desc:'編排金爐指令'},{name:'銀爐',desc:'排銀爐、錯開交接'}],
      footnote:'手、盤各容一顆。送出時對岸盤要在拍初空著，不能同拍互送。空格等一拍。',
    },
    'energy-cores': {
      icon:'ϟ', title:'雙重能源核心', subtitle:'交替調節，讓兩室同時對準目標',
      diagram:'page 互報目標|wheel 每次一格|⇄ 儀表連動',
      roles:[{name:'甲室',desc:'先調一格'},{name:'乙室',desc:'接著調一格'}],
      footnote:'四格循環。依標記同向或反向牽動對室，已對準的儀表仍會變動。',
    },
    'silent-symphony': {
      icon:'♫', title:'沉默的交響樂', subtitle:'交換暗譜，讓音高與節拍合奏',
      diagram:'page 念出符號|note 查表填譜|play 試聽合奏',
      roles:[{name:'音高師',desc:'讀節奏、調音高'},{name:'節奏師',desc:'讀音高、調拍數'}],
      footnote:'用自己的譯表解讀隊友念的符號。音符位置看高低，金線數量看拍長。',
    },
    'moon-circus': {
      icon:'🎪', title:'月光馬戲團', subtitle:'六位演員上台，每次接球都要平衡',
      diagram:'hand 安排站位|scale 左右平衡|ball 開始演出',
      footnote:'兩側「重量 × 距離」加總要相同。接到的球會留到謝幕，別忘了隊友的手記。',
    },
    'folded-realm': {
      icon:'🗺️', title:'摺疊秘境', subtitle:'摺起古圖，接通旗幟與鳥居間的路',
      diagram:'grid 選摺寬|fold 向內摺|route 探路',
      footnote:'拖紙邊或點箭頭。整疊翻面，新摺在上。透光可看紙背，每邊至少留三格。',
    },
    'time-corridor': {
      icon:'⏳', title:'時光迴廊', subtitle:'與自己的殘影合作，取回核心走進鐘門',
      diagram:'pad 走向踏板|time 留下殘影|door 穿過鐘門',
      footnote:'第一輪先到 A。每走一步，殘影重播一步，走完會停下。只有殘影能開門，按中央可等一拍。',
    },
    'time-echo': {
      icon:'⌛', title:'昨日與明日', subtitle:'各自收齊記憶，同時站上自己的門',
      diagram:'pad 踩編號圓盤|bridge 對岸架橋|gem 收集記憶',
      roles:[{name:'昨日植樹人',desc:'用苗圃架樹橋'},{name:'明日守燈人',desc:'用電站架光橋'}],
      footnote:'離開圓盤後橋仍在。踩別的編號會換橋，先等隊友離開橋面。',
    },
    'parallel-mosaic': {
      icon:'✧', title:'平行拼圖', subtitle:'分配共用碎片，補滿兩座彩窗',
      diagram:'piece 選一塊|↻ 只可旋轉|grid 白點對準格子',
      roles:[{name:'天空城',desc:'修復自己的彩窗'},{name:'海底城',desc:'共用同一批碎片'}],
      footnote:'每個字母只有一塊。菱紋不用填，點已放的碎片可歸還。兩窗填滿後各按確認。',
    },
    'star-chart': {
      icon:'✦', title:'雙層星圖', subtitle:'讓每一列、每一欄的星群都亮起',
      diagram:'＋ 兩層重合|↔ 循環移動|★ 整組達標',
      roles:[{name:'橫向觀星員',desc:'左右滑，從左讀'},{name:'直向觀星員',desc:'上下滑，從上讀'}],
      footnote:'☆–☆☆ 表示一星、空至少一格、再連兩星。首尾分開計算，全部亮起後各按確認。',
    },
    'seal-boundary': {
      icon:'🔏', title:'雙印封界', subtitle:'每區一座界碑，湊齊指定格數與印章',
      diagram:'grid 分區|sun 放入對應槽|check 雙方確認',
      roles:[{name:'刻界師',desc:'點按或拖過刻槽'},{name:'掌印師',desc:'拖印章或點選放置'}],
      footnote:'深色石縫不可改。雙形槽可放任一種印，改分界時印章留在原處。',
    },
    'prism-relay': {
      icon:'🔦', title:'雙室光纖陣', subtitle:'跨室接通光路，同時點亮所有寶石',
      diagram:'mirror 點鏡轉向|beam 穿過光孔|gem 點亮寶石',
      roles:[{name:'雷丘',desc:'左室發紅光'},{name:'電龍',desc:'右室發藍光'}],
      footnote:'點金色鏡座轉向，同號光孔相通。鏈環鏡連動，菱形鏡分光。紅藍各收同色，紫色要兩色。',
    },
  };

  const GUIDE_FOOTNOTE = '※ 部分目標條件與隱藏規則，散落於其他玩家的卡片中。';

  function closeTutorial() {
    if (typeof activeTutCleanup === 'function') {
      activeTutCleanup();
      activeTutCleanup = null;
    }
  }

  function startTutorial(container, type, force = false, story = '', card) {
    const guide = GUIDE_CARDS[type];
    if (!guide) return;
    const pages = Array.isArray(guide.pages) && guide.pages.length
      ? guide.pages
      : [{ sections: guide.sections || [], roles: guide.roles || null }];
    const crewRole=container.querySelector(".expedition")?.dataset.role ||
      localSelections.get(card?.code)?.previewRole || card?.twinRole;
    const storageKey = `mg_guide_${guide.diagram?"v8":crewRole?"v7":"v5"}_${type}`;
    if (!force) {
      try {
        if (localStorage.getItem(storageKey) === '1') return;
      } catch {}
    }

    closeTutorial();
    const host = container.closest('.pv-modal-content') || container.closest('.modal-content') || document.body;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';

    const overlay = document.createElement('div');
    overlay.className = 'mg-guide-overlay';
    if(guide.diagram||container.querySelector('.expedition'))overlay.classList.add('ex-guide');
    host.appendChild(overlay);
    // While the tutorial covers the viewer, only its controls are actionable.
    const covered = host === document.body ? [] : Array.from(host.children)
      .filter(node => node !== overlay && !node.inert);
    covered.forEach(node => { node.inert = true; });

    let pageIdx = 0;
    const total = pages.length;

    const markSeen = () => {
      try {
        localStorage.setItem(storageKey, '1');
      } catch {}
    };

    const finish = () => {
      markSeen();
      closeTutorial();
    };

    const renderPage = () => {
      if (!document.body.contains(container) || container.classList.contains('hidden')) {
        closeTutorial();
        return;
      }
      const p = pages[pageIdx];
      const isLast = pageIdx === total - 1;

      const sectionsHtml = (p.sections || [])
        .map(
          (sec) => `
          <div class="mg-guide-sec">
            <div class="mg-guide-sec-label">${esc(sec.label)}</div>
            <ul class="mg-guide-list">
              ${(sec.items || []).map((line) => `<li>${esc(line)}</li>`).join('')}
            </ul>
          </div>`
        )
        .join('');

      const rolesHtml =
        p.roles && p.roles.length
          ? `<div class="mg-guide-sec">
              <div class="mg-guide-sec-label">雙人分工</div>
              <div class="mg-guide-roles">
                ${p.roles
                  .map(
                    (r,i) => `
                  <div class="mg-guide-role ${crewRole==="AB"[i]?"crew-me":""}">
                    <div class="mg-guide-role-name">${esc(r.name)}${crewRole==="AB"[i]?" · 我":""}</div>
                    <div class="mg-guide-role-desc">${esc(r.desc)}</div>
                  </div>`
                  )
                  .join('')}
              </div>
            </div>`
          : '';

      const dotsHtml =
        total > 1
          ? `<div class="mg-guide-dots" role="tablist" aria-label="規則分頁">
              ${pages
                .map(
                  (_, i) =>
                    `<button type="button" class="mg-guide-dot ${i === pageIdx ? 'active' : ''}" data-gpage="${i}" aria-label="第 ${i + 1} 頁" aria-selected="${i === pageIdx}"></button>`
                )
                .join('')}
            </div>`
          : '';

      overlay.innerHTML = `
        <div class="mg-guide-card" role="dialog" aria-modal="true" aria-label="${esc(guide.title)} 關卡說明">
          <div class="mg-guide-head">
            <div class="mg-guide-head-main">
              <span class="mg-guide-emblem" aria-hidden="true">${guide.icon || '📖'}</span>
              <div class="mg-guide-head-text">
                <div class="mg-guide-title">${esc(guide.title)}</div>
                ${guide.subtitle ? `<div class="mg-guide-subtitle">${esc(guide.subtitle)}</div>` : ''}
              </div>
            </div>
            <button type="button" class="mg-guide-close" aria-label="關閉說明">✕</button>
          </div>
          <div class="mg-guide-body">
            ${pageIdx === 0 && story ? `<p class="mg-guide-story">${esc(story)}</p>` : ''}
            ${guide.diagram?MissionKit.diagram(guide.diagram):window.CoopBoards.diagram(type)}
            ${sectionsHtml}
            ${rolesHtml}
            <div class="mg-guide-footnote">${esc(guide.footnote || GUIDE_FOOTNOTE)}</div>
          </div>
          ${dotsHtml}
          <div class="mg-guide-foot">
            <button type="button" class="mg-guide-btn primary" data-gnav="next">
              ${isLast ? '開始挑戰' : '下一頁'}
            </button>
          </div>
        </div>`;

      overlay.querySelector('[data-gnav]')?.focus({ preventScroll: true });
      overlay.querySelector('.mg-guide-close')?.addEventListener('click', (e) => {
        e.stopPropagation();
        playSfx('pop');
        finish();
      });
      overlay.querySelectorAll('[data-gpage]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const next = Number(btn.dataset.gpage) || 0;
          if (next !== pageIdx) {
            playSfx('pop');
            pageIdx = next;
            renderPage();
          }
        });
      });
      overlay.querySelector('[data-gnav="next"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        playSfx('pop');
        if (pageIdx < total - 1) {
          pageIdx += 1;
          renderPage();
        } else {
          finish();
        }
      });
    };

    let swipeStartX = 0;
    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 1) swipeStartX = e.touches[0].clientX;
    };
    const onTouchEnd = (e) => {
      if (!swipeStartX || !e.changedTouches || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      swipeStartX = 0;
      if (Math.abs(dx) < 40) return;
      if (dx < 0 && pageIdx < total - 1) {
        playSfx('pop');
        pageIdx += 1;
        renderPage();
      } else if (dx > 0 && pageIdx > 0) {
        playSfx('pop');
        pageIdx -= 1;
        renderPage();
      }
    };
    overlay.addEventListener('touchstart', onTouchStart, { passive: true });
    overlay.addEventListener('touchend', onTouchEnd, { passive: true });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        playSfx('pop');
        finish();
      }
    });

    activeTutCleanup = () => {
      covered.forEach(node => { node.inert = false; });
      overlay.removeEventListener('touchstart', onTouchStart);
      overlay.removeEventListener('touchend', onTouchEnd);
      if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
    };

    renderPage();
  }

  // ===== 預覽模式本地模擬器 =====
  const previewStates = new Map();
  function getPreviewMinigameState(card) {
    const pvKey = card.linkedGroup || card.code;
    if (previewStates.has(pvKey)) return previewStates.get(pvKey);
    let init = null;
    if (card.minigame === 'potion-bench') {
      init = {
        type: 'potion-bench',
        variantId: 'preview-v1',
        wrongPolicy: card.wrongPolicy || 'retry-then-reroll',
        maxRetries: typeof card.maxRetries === 'number' ? card.maxRetries : 1,
        retriesUsed: 0,
        attempts: 0,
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
      init = {
        type: 'balance-scale',
        wrongPolicy: card.wrongPolicy || 'immediate-reroll',
        maxRetries: 0,
        retriesUsed: 0,
        attempts: 0,
        weighsUsed: 0,
        maxWeighs: 2,
        history: [],
        answerAvailableAt: null,
        _fakeCoin: 5,
        _fakeDir: 'lighter',
      };
    } else if (card.minigame === 'blind-maze') {
      init = {
        type: 'blind-maze',
        start: [1, 1],
        exit: [6, 6],
        pos: [1, 1],
        hasKey: false,
        consecutiveUp: 0,
        maxConsecutiveUp: 1,
        visited: ['1,1'],
        _keyPos: [5, 2],
        _traps: [[1,5],[2,2],[2,6],[6,1],[6,4],[6,5]],
        wrongPolicy: 'retry-then-reroll',
        maxRetries: 2,
        retriesUsed: 0,
      };
    } else if (card.minigame === 'monster-diner') {
      init = {
        type: 'monster-diner',
        variantId: 'preview-d1',
        wrongPolicy: card.wrongPolicy || 'retry-then-reroll',
        maxRetries: typeof card.maxRetries === 'number' ? card.maxRetries : 1,
        retriesUsed: 0,
        attempts: 0,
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
    } else if (card.minigame === 'hanoi-tower') {
      init = {
        type: 'hanoi-tower',
        startIdx: 0,
        _targetIdx: 2,
        pegs: [[5, 4, 3, 2, 1], [], []],
        moves: 0,
      };
    } else if (card.minigame === 'symbol-lock') {
      init = {
        type: 'symbol-lock',
        variantId: 'preview-l1',
        equation: '▲ × ● + ■ = 29',
        wrongPolicy: card.wrongPolicy || 'retry-then-reroll',
        maxRetries: typeof card.maxRetries === 'number' ? card.maxRetries : 1,
        retriesUsed: 0,
        attempts: 0,
        _answer: '378',
      };
    } else if (card.minigame === 'laser-array') {
      init = {
        type: 'laser-array',
        variantId: 'preview-opt1',
        maxRef: 4,
        emitters: [
          { r: 0, c: 0, dir: 'DOWN', color: 'RED' },
          { r: 0, c: 3, dir: 'DOWN', color: 'GREEN' },
        ],
        mirrors: [[1,0],[1,2],[1,3],[1,5],[2,3],[2,5],[4,0]].map(([r,c]) => ({ r, c, state: 0 })),
        gems: [{ r: 5, c: 2, required: 'RED' }, { r: 4, c: 5, required: 'YELLOW' }],
        _walls: [{ r: 3, c: 2 }],
        _filters: [{ r: 1, c: 4, allowColor: 'RED' }],
        _splitters: [{ r: 4, c: 2, type: 1 }],
        energyLeft: 3,
        maxEnergy: 3,
        lastTrace: null,
      };
    } else if (card.minigame === 'chemistry-lab') {
      const pvReagents = [
        { id: 'A', label: '甲', code: 'CH-04', trait: '微冒氣泡', icon: '🫧' },
        { id: 'B', label: '乙', code: 'CH-07', trait: '靜止無異狀', icon: '💧' },
        { id: 'C', label: '丙', code: 'CH-02', trait: '高黏稠度', icon: '🍯' },
        { id: 'D', label: '丁', code: 'CH-09', trait: '瓶身微溫', icon: '🌡️' },
        { id: 'E', label: '戊', code: 'CH-05', trait: '帶淡甜味', icon: '🧪' },
      ];
      for (let i = pvReagents.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pvReagents[i], pvReagents[j]] = [pvReagents[j], pvReagents[i]];
      }
      ['甲', '乙', '丙', '丁', '戊'].forEach((lb, idx) => {
        if (pvReagents[idx]) pvReagents[idx].label = lb;
      });
      init = {
        type: 'chemistry-lab',
        variantId: 'preview-chem1',
        targetStyle: 'EMERALD',
        targetName: '澄清翠綠色',
        targetReqDesc: '需「亮黃＋深藍」合流，安全順序匯入',
        reagents: pvReagents,
        vessels: {
          beakerA: { items: [], state: 'EMPTY', label: '空燒杯', ph: null },
          beakerB: { items: [], state: 'EMPTY', label: '空燒杯', ph: null },
          finalFlask: { items: [], state: 'EMPTY', label: '待合成', ph: null },
        },
        lastPhTest: null,
        safetyLeft: 3,
        maxSafety: 3,
      };
    } else if (card.minigame === 'dial-lock') {
      init = {
        type: 'dial-lock',
        digits: Number(card.digits) || 4,
        _answers: Array.isArray(card.answers) && card.answers.length ? card.answers.map(String) : ['3625'],
      };
    } else if (card.minigame === 'bridge-path') {
      init = {
        type: 'bridge-path',
        variantId: 'br1',
        start: [5, 0],
        end: [0, 5],
        obs: [[5, 1], [4, 1], [3, 5], [2, 0], [4, 3]],
        b1Pos: [2, 1],
        b2Pos: [2, 4],
        _b1Type: 'NS',
        _b2Type: 'EN',
        wrongPolicy: 'retry-then-reroll',
        maxRetries: 1,
        retriesUsed: 0,
        attempts: 0,
      };
    } else if (card.minigame === 'magnet-twins') {
      init = {
        type: 'magnet-twins',
        variantId: '1F',
        floorIdx: 0,
        totalFloors: 3,
        floorTitle: '1F・錨點二段跳',
        posA: [0, 5],
        posB: [1, 5],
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
        polarityB: 'S',
        pulsesLeft: 5,
        maxPulses: 5,
        attempts: 0,
      };
    } else if (card.minigame === 'river-crossing') {
      init = {
        type: 'river-crossing',
        variantId: 'rc1',
        left: ['E', 'F', 'W', 'G'],
        right: [],
        boat: [],
        boatSide: 'L',
        tripsLeft: 7,
        maxTrips: 7,
        safetyLeft: 2,
        maxSafety: 2,
      };
    } else if (card.minigame === 'water-jugs') {
      init = {
        type: 'water-jugs',
        variantId: 'wj1',
        caps: [10, 7, 3],
        amounts: [10, 0, 0],
        poursUsed: 0,
        lastPour: null,
      };
    } else if (card.minigame === 'rune-fifteen') {
      const pvBoard = [
        ['R_bolt', 'B_flame', 'R_drop', 'G_leaf'],
        ['B_bolt', 'R_flame', 'Y_drop', 'B_leaf'],
        ['G_bolt', 'G_flame', 'B_drop', 'Y_leaf'],
        ['Y_bolt', 'Y_flame', 'G_drop', null],
      ];
      init = {
        type: 'rune-fifteen',
        variantId: 'rf1',
        board: pvBoard.map((r) => [...r]),
        _initBoard: pvBoard.map((r) => [...r]),
        missingTile: 'R_leaf',
        inserted: false,
        moves: 0,
      };
    } else if (card.minigame === 'dorm-assign') {
      init = {
        type: 'dorm-assign',
        variantId: 'dm1',
        rooms: [null, null, null, null, null, null, null, null],
        maxRetries: 2,
        retriesUsed: 0,
        attempts: 0,
      };
    } else if (card.minigame === 'seismic-locator') {
      init = {
        type: 'seismic-locator',
        variantId: 'pv-eq1',
        depth: 18,
        stations: [
          { id: '甲', r: 1, c: 3, geo: 'GEO-S', color: '#38bdf8', tp: 8.0, ts: 13.0, dt: 5.0, amp: 20 },
          { id: '乙', r: 4, c: 0, geo: 'GEO-A', color: '#a855f7', tp: 10.0, ts: 16.0, dt: 6.0, amp: 100 },
          { id: '丙', r: 4, c: 6, geo: 'GEO-R', color: '#f43f5e', tp: 12.0, ts: 15.75, dt: 3.75, amp: 10 },
        ],
        _epicenter: 'D5',
        _magnitude: '3.2',
        wrongPolicy: 'retry-then-reroll',
        maxRetries: 1,
        retriesUsed: 0,
        attempts: 0,
      };
    } else if (card.minigame === 'magnet-twins') {
      init = {
        type: 'magnet-twins',
        variantId: '1F',
        floorIdx: 0,
        totalFloors: 3,
        floorTitle: '1F・錨點二段跳',
        posA: [0, 5],
        posB: [1, 5],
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
        polarityB: 'S',
        pulsesLeft: 5,
        maxPulses: 5,
        attempts: 0,
      };
    }
    if (init) previewStates.set(pvKey, init);
    return init;
  }

  function handlePreviewAction(card, action, payload) {
    const st = getPreviewMinigameState(card);
    if (!st) return { error: '無預覽狀態' };
    const cdMs = card.wrongCooldownMs || 1800;

    if (st.type === 'potion-bench' && action === 'submit') {
      const ok = st._answer.every((c, i) => payload.sequence[i] === c);
      if (ok) return { solved: true, message: '✨（預覽試玩）魔藥煉製成功！' };
      if (st.wrongPolicy === 'retry-then-reroll' && st.retriesUsed < st.maxRetries) {
        st.retriesUsed += 1;
        return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: '💨（預覽試玩）配方有誤！還有 1 次修正機會！' };
      }
      st.retriesUsed = 0;
      st.attempts += 1;
      return { solved: false, rerolled: true, wrongSubmit: true, cooldownMs: cdMs, message: '💨（預覽試玩）配方不對，大釜冒黑煙重置！' };
    }
    if (st.type === 'balance-scale') {
      if (action === 'start') {
        st.answerAvailableAt ??= Date.now() + 30_000;
        return { solved: false };
      }

      if (action === 'weigh') {
        if (st.weighsUsed >= st.maxWeighs) return { error: '已達 2 次上限！' };
        const w = (arr) => arr.reduce((s, n) => s + (n === st._fakeCoin ? 9 : 10), 0);
        const lw = w(payload.left);
        const rw = w(payload.right);
        const result = lw > rw ? 'left-heavy' : rw > lw ? 'right-heavy' : 'balanced';
        st.weighsUsed += 1;
        st.history.push({ left: payload.left, right: payload.right, result });
        const resultLabel = { 'left-heavy': '左盤比較重', 'right-heavy': '右盤比較重', balanced: '兩盤一樣重' };
        return { solved: false, message: `⚖️ ${resultLabel[result]}` };
      }
      if (action === 'reset') {
        st.weighsUsed = 0;
        st.history = [];
        st.attempts += 1;
        st.answerAvailableAt = Date.now() + 30_000;
        return { solved: false, message: '🔄 已重置天平' };
      }
      if (action === 'submit') {
        if (st.answerAvailableAt == null) return { error: '請先開啟天平任務開始計時。' };
        const waiting = st.answerAvailableAt - Date.now();
        if (waiting > 0) return { error: `請等 ${Math.ceil(waiting / 1000)} 秒後再指認假幣。` };
        if (Number(payload.coin) === st._fakeCoin) return { solved: true, message: `✨（預覽試玩）答對了！${st._fakeCoin} 號就是假幣！` };
        st.weighsUsed = 0;
        st.history = [];
        st.attempts += 1;
        st.answerAvailableAt = Date.now() + 30_000;
        return { solved: false, rerolled: true, wrongSubmit: true, cooldownMs: cdMs, message: `❌（預覽試玩）不是這枚（預覽預設 ${st._fakeCoin} 號為較輕假幣）` };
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
        if (x < 1 || x > st.exit[0] || y < 1 || y > st.exit[1]) return { hitWall: true, message: '🧱 撞到邊界牆壁！' };
        const nextUp = payload.dir === 'up' ? st.consecutiveUp + 1 : 0;
        if (nextUp > (st.maxConsecutiveUp || 1) || st._traps.some(([tx, ty]) => tx === x && ty === y)) {
          st.pos = [1, 1];
          st.hasKey = false;
          st.consecutiveUp = 0;
          st.visited = ['1,1'];
          if (st.wrongPolicy === 'retry-then-reroll' && (st.retriesUsed || 0) < (st.maxRetries || 0)) {
            st.retriesUsed = (st.retriesUsed || 0) + 1;
            const livesLeft = (st.maxRetries || 0) + 1 - st.retriesUsed;
            return {
              hitTrap: true,
              rerolled: false,
              message:
                livesLeft > 1
                  ? `💥 觸發暗室機關傳回起點！燭火剩 ${livesLeft} 盞。`
                  : '🕯️ 觸發暗室機關傳回起點！僅剩最後 1 盞燭火，再錯將換圖重抽！',
            };
          }
          st.retriesUsed = 0;
          return {
            hitTrap: true,
            rerolled: true,
            message: '🕯️（預覽試玩）燭火全數熄滅，暗室機關已重組換圖！',
          };
        }
        st.pos = [x, y];
        st.consecutiveUp = nextUp;
        if (!st.visited.includes(`${x},${y}`)) st.visited.push(`${x},${y}`);
        if (x === st._keyPos[0] && y === st._keyPos[1]) {
          st.hasKey = true;
          playSfx('key');
          return { solved: false, message: `🗝️ 在 (${x},${y}) 拿到鑰匙！` };
        }
        if (x === st.exit[0] && y === st.exit[1]) {
          return st.hasKey ? { solved: true, message: '✨（預覽試玩）順利逃出迷宮！' } : { solved: false, message: '🔒 大門鎖著，請先去 (5,2) 拿鑰匙！' };
        }
        return { solved: false, message: `移動至 (${x},${y})` };
      }
    }
    if (st.type === 'monster-diner' && action === 'submit') {
      const ok = st._answer.every((id, i) => payload.sequence[i] === id);
      if (ok) return { solved: true, message: '🍽️（預覽試玩）完美上菜！' };
      if (st.wrongPolicy === 'retry-then-reroll' && st.retriesUsed < st.maxRetries) {
        st.retriesUsed += 1;
        return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: '💢（預覽試玩）餐點順序有誤！還有 1 次修正機會！' };
      }
      st.retriesUsed = 0;
      st.attempts += 1;
      return { solved: false, rerolled: true, wrongSubmit: true, cooldownMs: cdMs, message: '💢（預覽試玩）送錯餐點，菜單已重新洗牌！' };
    }
    if (st.type === 'hanoi-tower') {
      if (action === 'reset') {
        st.pegs = [[], [], []];
        st.pegs[st.startIdx] = [5, 4, 3, 2, 1];
        st.moves = 0;
        return { solved: false, message: '🔄（預覽試玩）已重置回起點！' };
      }
      if (action === 'move') {
        const { from, to } = payload;
        if (from === to) return { solved: false, message: '' };
        const ring = st.pegs[from][st.pegs[from].length - 1];
        const topTo = st.pegs[to][st.pegs[to].length - 1];
        if (topTo && ring > topTo) return { hitWall: true, message: '⚠️ 大環不能壓在小環上面！' };
        st.pegs[from].pop();
        st.pegs[to].push(ring);
        st.moves += 1;
        if (st.pegs[st._targetIdx].length === 5) {
          return st.moves <= 31
            ? { solved: true, message: `🏛️（預覽試玩）${st.moves} 步移至右柱通關！` }
            : { hitTrap: true, message: `⏳ 步數超出線索要求，請點重置！` };
        }
        return { solved: false, message: `已移動 ${st.moves} 步` };
      }
    }
    if (st.type === 'symbol-lock' && action === 'submit') {
      if (String(payload.code) === st._answer) {
        return { solved: true, message: `🔓（預覽試玩）密碼 ${st._answer} 正確，保險箱已開啟！` };
      }
      if (st.wrongPolicy === 'retry-then-reroll' && st.retriesUsed < st.maxRetries) {
        st.retriesUsed += 1;
        return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: '🔒（預覽試玩）密碼錯誤！還有 1 次修正機會！' };
      }
      st.retriesUsed = 0;
      st.attempts += 1;
      return { solved: false, rerolled: true, wrongSubmit: true, cooldownMs: cdMs, message: '🔒（預覽試玩）密碼鎖已重置！' };
    }
    if (st.type === 'laser-array') {
      if (action === 'toggleMirror') {
        const m = st.mirrors.find((item) => item.r === Number(payload.r) && item.c === Number(payload.c));
        if (m) m.state = (m.state + 1) % 3;
        if (st.lastTrace) st.traceStale = true;
        return { solved: false, message: '' };
      }
      if (action === 'clearMirrors') {
        st.mirrors.forEach((m) => { m.state = 0; });
        if (st.lastTrace) st.traceStale = true;
        return { solved: false, message: '🧹（預覽試玩）已收起鏡面' };
      }
      if (action === 'reset') {
        st.energyLeft = 3;
        st.mirrors.forEach((m) => { m.state = 0; });
        st.lastTrace = null;
        st.traceStale = false;
        return { solved: false, message: '🔄（預覽試玩）已重置能量與鏡面！' };
      }
      if (action === 'fire') {
        if (st.energyLeft <= 0) return { error: '能量已耗盡，請重置！' };
        const DIRS = { UP: [-1, 0], DOWN: [1, 0], LEFT: [0, -1], RIGHT: [0, 1] };
        const ref = (d, ms) => (ms === 1 ? (d === 'RIGHT' ? 'DOWN' : d === 'DOWN' ? 'RIGHT' : d === 'LEFT' ? 'UP' : 'LEFT') : (d === 'RIGHT' ? 'UP' : d === 'UP' ? 'RIGHT' : d === 'LEFT' ? 'DOWN' : 'LEFT'));
        const mix = (s) => (!s || !s.size ? null : s.has('RED') && s.has('GREEN') ? 'YELLOW' : s.has('RED') ? 'RED' : s.has('GREEN') ? 'GREEN' : 'BLUE');
        const segments = [], sparks = [], gemHits = {};
        let overload = false;
        const q = st.emitters.map((e) => ({ ...e, ref: 0, step: 0 }));
        while (q.length) {
          const b = q.shift();
          if (b.step > 25) continue;
          const [dr, dc] = DIRS[b.dir];
          const nr = b.r + dr, nc = b.c + dc;
          if (nr < 0 || nr >= 6 || nc < 0 || nc >= 6) {
            segments.push({ r1: b.r, c1: b.c, r2: b.r + dr * 0.45, c2: b.c + dc * 0.45, color: b.color, step: b.step });
            continue;
          }
          segments.push({ r1: b.r, c1: b.c, r2: nr, c2: nc, color: b.color, step: b.step });
          if (st._walls.some((w) => w.r === nr && w.c === nc) || st._filters.some(f => f.r === nr && f.c === nc && f.allowColor !== b.color)) { sparks.push({ r: nr, c: nc, color: b.color, step: b.step }); continue; }
          const gm = st.gems.find((g) => g.r === nr && g.c === nc);
          if (gm) { (gemHits[`${nr},${nc}`] = gemHits[`${nr},${nc}`] || new Set()).add(b.color); continue; }
          if (st.emitters.some((e) => e.r === nr && e.c === nc)) { sparks.push({ r: nr, c: nc, color: b.color, step: b.step }); continue; }
          const sp = st._splitters.find((s) => s.r === nr && s.c === nc);
          if (sp) {
            q.push({ r: nr, c: nc, dir: b.dir, color: b.color, ref: b.ref, step: b.step + 1 });
            if (b.ref + 1 > st.maxRef) { overload = true; sparks.push({ r: nr, c: nc, color: b.color, step: b.step }); }
            else q.push({ r: nr, c: nc, dir: ref(b.dir, sp.type), color: b.color, ref: b.ref + 1, step: b.step + 1 });
            continue;
          }
          const mir = st.mirrors.find((m) => m.r === nr && m.c === nc);
          if (mir && (mir.state === 1 || mir.state === 2)) {
            if (b.ref + 1 > st.maxRef) { overload = true; sparks.push({ r: nr, c: nc, color: b.color, step: b.step }); continue; }
            q.push({ r: nr, c: nc, dir: ref(b.dir, mir.state), color: b.color, ref: b.ref + 1, step: b.step + 1 });
            continue;
          }
          q.push({ r: nr, c: nc, dir: b.dir, color: b.color, ref: b.ref, step: b.step + 1 });
        }
        const gemMixed = {};
        for (const [k, set] of Object.entries(gemHits)) gemMixed[k] = mix(set);
        const ok = !overload && st.gems.every((g) => gemMixed[`${g.r},${g.c}`] === g.required);
        st.lastTrace = { segments, sparks, gemMixed, matched: ok };
        st.traceStale = false;
        if (ok) return { solved: true, message: '💎（預覽試玩）光學陣列充能完成！' };
        st.energyLeft -= 1;
        return { solved: false, hitTrap: true, message: `⚡（預覽試玩）未通過（剩 ${st.energyLeft} 次試射）` };
      }
    } else if (st.type === 'chemistry-lab') {
      const resetV = (id) => ({ items: [], state: 'EMPTY', label: id === 'finalFlask' ? '待合成' : '空燒杯', ph: null });
      if (action === 'reset') {
        previewStates.delete(card.code);
        getPreviewMinigameState(card);
        return { solved: false, message: '🔄（預覽試玩）已重置實驗台' };
      }
      if (action === 'clearVessel') {
        st.vessels[payload.vesselId] = resetV(payload.vesselId);
        return { solved: false, message: '🧹（預覽試玩）已清空容器' };
      }
      if (action === 'testPh') {
        const vs = st.vessels[payload.vesselId];
        if (!vs || !vs.items.length) return { error: '空容器無法測酸鹼' };
        st.lastPhTest = { vesselId: payload.vesselId, ph: vs.ph || 'NEUTRAL', label: vs.label };
        return { solved: false, message: vs.ph === 'ACID' ? '🧪 試紙變紅（酸性）' : vs.ph === 'BASE' ? '🧪 試紙變藍（鹼性）' : '🧪 試紙呈中性' };
      }
      const evalMix = (items) => {
        const has = (arr, x, y) => arr.length === 2 && arr.includes(x) && arr.includes(y);
        if (!items.length) return resetV('beakerA');
        if (items.length === 1) return items[0] === 'D' ? { state: 'ERROR', reason: '【安全違規】微溫不可先倒空杯！' } : { state: 'CLEAR', label: '單液', ph: null };
        if (items.length === 2) {
          if (has(items, 'A', 'C')) return { state: 'ERROR', reason: '【隔離違規】兩偶數編號純液不可同杯！' };
          if (has(items, 'A', 'B')) return { state: 'YELLOW', label: '亮黃色溶液', ph: 'ACID' };
          if (has(items, 'C', 'D')) return { state: 'BLUE', label: '深藍色溶液', ph: 'BASE' };
          const decoys = [
            { state: 'DECOY_AMBER', label: '淡琥珀液', ph: 'NEUTRAL' },
            { state: 'DECOY_VIOLET', label: '淺紫混合液', ph: 'NEUTRAL' },
            { state: 'DECOY_TEAL', label: '暗青溶液', ph: 'NEUTRAL' },
            { state: 'DECOY_ROSE', label: '淡粉混合液', ph: 'NEUTRAL' },
            { state: 'DECOY_ORANGE', label: '淡橘溶液', ph: 'NEUTRAL' },
            { state: 'DECOY_MINT', label: '薄荷綠液', ph: 'NEUTRAL' },
            { state: 'DECOY_INDIGO', label: '霧靛溶液', ph: 'NEUTRAL' },
          ];
          const pairOrder = ['AB', 'AC', 'AD', 'AE', 'BC', 'BD', 'BE', 'CD', 'CE', 'DE'];
          const pIdx = pairOrder.indexOf([...items].sort().join(''));
          return decoys[(pIdx >= 0 ? pIdx : 0) % decoys.length];
        }
        if (items.length === 4) {
          const f = items.slice(0, 2);
          const l = items.slice(2, 4);
          if (has(f, 'A', 'B') && has(l, 'C', 'D')) return { state: 'EMERALD', label: '澄清翠綠色', ph: 'NEUTRAL' };
          if (has(f, 'C', 'D') && has(l, 'A', 'B')) return { state: 'ERROR', reason: '【暴沸違規】必須先酸後鹼！' };
          return { state: 'ERROR', reason: '【合流失敗】混合產生混濁沉澱！' };
        }
        return { state: 'DULL', label: '比例失衡', ph: 'NEUTRAL' };
      };
      const apply = (vId, add) => {
        const comb = [...st.vessels[vId].items, ...add];
        const res = evalMix(comb);
        if (res.state === 'ERROR') {
          st.safetyLeft = Math.max(0, st.safetyLeft - 1);
          st.vessels[vId] = resetV(vId);
          return { solved: false, hitTrap: true, message: res.reason };
        }
        st.vessels[vId] = { items: comb, state: res.state, label: res.label, ph: res.ph || null };
        if (vId === 'finalFlask' && res.state === 'EMERALD') return { solved: true, message: '⚗️（預覽試玩）完美合成澄清翠綠色！' };
        return { solved: false, message: `🧪 目前呈現「${res.label}」` };
      };
      if (action === 'pourReagent') return apply(payload.vesselId, [payload.reagentId]);
      if (action === 'pourBeaker') {
        const items = [...st.vessels[payload.fromId].items];
        st.vessels[payload.fromId] = resetV(payload.fromId);
        return apply('finalFlask', items);
      }
    }
    if (st.type === 'dial-lock' && action === 'submit') {
      const code = String(payload?.code || '').trim();
      if ((st._answers || []).includes(code)) {
        return { solved: true, message: '✨（預覽試玩）基因共鳴成功！密碼鎖已開啟！' };
      }
      return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: '❌（預覽試玩）密碼不對，再核對一下詩句吧！' };
    }
    if (st.type === 'bridge-path' && action === 'submit') {
      const path = Array.isArray(payload?.path) ? payload.path : [];
      const obsSet = new Set((st.obs || []).map(([r, c]) => `${r},${c}`));
      const totalFree = 36 - obsSet.size;
      if (path.length !== totalFree) return { error: `還有 ${totalFree - path.length} 格河道尚未連完！` };
      const dirBetween = (from, to) => (to[0] < from[0] ? 'N' : to[0] > from[0] ? 'S' : to[1] < from[1] ? 'W' : 'E');
      const chk = (pos, expected) => {
        const idx = path.findIndex(([r, c]) => r === pos[0] && c === pos[1]);
        if (idx <= 0 || idx >= path.length - 1) return false;
        return [dirBetween(path[idx], path[idx - 1]), dirBetween(path[idx], path[idx + 1])].sort().join('') === expected;
      };
      if (chk(st.b1Pos, st._b1Type) && chk(st.b2Pos, st._b2Type)) {
        return { solved: true, message: '✨（預覽試玩）完美渡橋！' };
      }
      return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: '🌉（預覽試玩）其中一座橋方向不對，再核對密語！' };
    }
    if (st.type === 'river-crossing') {
      if (action === 'reset') {
        st.left = ['E', 'F', 'W', 'G'];
        st.right = [];
        st.boat = [];
        st.boatSide = 'L';
        st.tripsLeft = 7;
        st.safetyLeft = 2;
        return { solved: false, message: '🔄（預覽試玩）已重置南岸（航次 7/7）' };
      }
      if (st.safetyLeft <= 0) return { error: '安全額度已耗盡，請點擊下方重抽！' };
      if (action === 'board') {
        const id = String(payload?.spiritId || '');
        const bank = st.boatSide === 'L' ? st.left : st.right;
        if (st.boat.includes(id)) {
          st.boat = st.boat.filter((x) => x !== id);
          bank.push(id);
          return { solved: false, message: '已下船' };
        }
        if (!bank.includes(id)) return { error: '角色不在渡輪停靠的岸邊！' };
        if (st.boat.length >= 2) return { error: '渡輪最多載 2 位！' };
        if (st.boatSide === 'L') st.left = st.left.filter((x) => x !== id);
        else st.right = st.right.filter((x) => x !== id);
        st.boat.push(id);
        return { solved: false, message: '已登船' };
      }
      if (action === 'sail') {
        if (st.boat.length === 0) return { error: '船上沒有夥伴！' };
        const fail = (msg, conflictIds = [], conflictSide = null) => {
          st.safetyLeft = Math.max(0, st.safetyLeft - 1);
          return { solved: false, hitTrap: true, conflictIds, conflictSide, message: `💥（預覽）${msg}` };
        };
        if (!st.boat.some((x) => x === 'W')) return fail('只有水系能領航，拉普拉斯無法啟航！', [], 'boat');
        const dep = st.boatSide === 'L' ? st.left : st.right;
        if (!dep.includes('W')) {
          for (const p of ['EF', 'FG']) {
            if (dep.includes(p[0]) && dep.includes(p[1])) {
              return fail(`${RC_META[p[0]].name}與${RC_META[p[1]].name}無人看管打起來了！`, [p[0], p[1]], st.boatSide);
            }
          }
        }
        const nextSide = st.boatSide === 'L' ? 'R' : 'L';
        if (nextSide === 'R') st.right = [...st.right, ...st.boat];
        else st.left = [...st.left, ...st.boat];
        st.boat = [];
        st.boatSide = nextSide;
        st.tripsLeft = Math.max(0, (st.tripsLeft || 7) - 1);
        if (st.right.length === 4) return { solved: true, message: '⛵（預覽試玩）全員平安抵達北岸！' };
        if (st.tripsLeft <= 0) {
          st.left = ['E', 'F', 'W', 'G'];
          st.right = [];
          st.boat = [];
          st.boatSide = 'L';
          st.tripsLeft = 7;
          return fail('已達 7 趟上限，拉普拉斯體力耗盡返回南岸！', [], 'boat');
        }
        return { solved: false, message: nextSide === 'R' ? '⛵ 拉普拉斯已靠泊北岸！' : '⛵ 拉普拉斯已返回南岸！' };
      }
    }
    if (st.type === 'water-jugs') {
      const labels = ['大壺', '中壺', '小壺'];
      if (action === 'reset') {
        st.amounts = [st.caps[0], 0, 0];
        st.poursUsed = 0;
        st.lastPour = null;
        return { solved: false, message: '↺（預覽試玩）已倒回大壺、步數歸零！' };
      }
      if (action === 'reroll') {
        st.amounts = [st.caps[0], 0, 0];
        st.poursUsed = 0;
        st.lastPour = null;
        st.attempts = (st.attempts || 0) + 1;
        return { solved: false, rerolled: true, message: '🔄（預覽試玩）已更換一組新題庫！' };
      }
      if (action === 'pour') {
        const from = Number(payload?.from);
        const to = Number(payload?.to);
        if (![0, 1, 2].includes(from) || ![0, 1, 2].includes(to) || from === to) return { error: '請選擇兩個不同的量杯！' };
        if (st.amounts[from] <= 0) return { error: `${labels[from]}是空的！` };
        if (st.amounts[to] >= st.caps[to]) return { error: `${labels[to]}已裝滿！` };
        const moved = Math.min(st.amounts[from], st.caps[to] - st.amounts[to]);
        st.amounts[from] -= moved;
        st.amounts[to] += moved;
        st.poursUsed = (st.poursUsed || 0) + 1;
        st.lastPour = { from, to, moved };
        return { solved: false, message: `💧（預覽）${labels[from]}倒入${labels[to]} ${moved}L（已傾倒 ${st.poursUsed} 次）` };
      }
      if (action === 'submit') {
        const okVol = st.amounts[1] === 5;
        const okSteps = (st.poursUsed || 0) <= 8;
        if (okVol && okSteps) return { solved: true, message: `✨（預覽試玩）共傾倒 ${st.poursUsed} 次，成功在 7L 中壺量出 5L 純水！` };
        if (okVol && !okSteps) return { solved: false, wrongSubmit: true, message: '❌（預覽）水量正確，但傾倒次數已超過規定上限！' };
        if (!okVol && !okSteps) return { solved: false, wrongSubmit: true, message: '❌（預覽）尚未在指定量杯量出目標水量，且傾倒次數已超過規定上限！' };
        return { solved: false, wrongSubmit: true, message: '❌（預覽）尚未在指定量杯量出目標水量，請再核對隊友線索！' };
      }
    }
    if (st.type === 'dorm-assign') {
      if (!Array.isArray(st.rooms) || st.rooms.length !== 8) st.rooms = [null, null, null, null, null, null, null, null];
      if (action === 'place') {
        const pokeId = String(payload?.pokeId || '');
        const roomIdx = Number(payload?.roomIdx);
        const prevIdx = st.rooms.indexOf(pokeId);
        const occ = st.rooms[roomIdx];
        if (prevIdx >= 0) st.rooms[prevIdx] = occ || null;
        st.rooms[roomIdx] = pokeId;
        return { solved: false };
      }
      if (action === 'remove') {
        st.rooms[Number(payload?.roomIdx)] = null;
        return { solved: false };
      }
      if (action === 'clear') {
        st.rooms = [null, null, null, null, null, null, null, null];
        return { solved: false, message: '↺（預覽試玩）已清空所有宿舍房間！' };
      }
      if (action === 'submit') {
        const sol = ['pika', 'eeve', 'jigg', 'char', 'bulb', 'snor', 'psyd', 'squi'];
        const ok = sol.every((id, i) => st.rooms[i] === id);
        if (ok) return { solved: true, message: '🏠（預覽試玩）點名完成！8 隻寶可夢全數正確入住！' };
        return { solved: false, wrongSubmit: true, message: '🚪（預覽試玩）敲門後屋內傳來抗議聲，有人住錯房間了！' };
      }
    }
    if (st.type === 'rune-fifteen') {
      const findEmpty = () => {
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            if (st.board[r][c] === null) return [r, c];
          }
        }
        return [-1, -1];
      };
      if (action === 'reset') {
        st.board = (st._initBoard || st.board).map((row) => [...row]);
        st.moves = 0;
        st.inserted = false;
        return { solved: false, message: '↺（預覽試玩）已還原至初始彩磚排列！' };
      }
      if (action === 'reroll') {
        st.board = (st._initBoard || st.board).map((row) => [...row]);
        st.moves = 0;
        st.inserted = false;
        st.attempts = (st.attempts || 0) + 1;
        return { solved: false, rerolled: true, message: '🔄（預覽試玩）已更換一組新彩磚陣！' };
      }
      if (action === 'slide') {
        const r = Number(payload?.r);
        const c = Number(payload?.c);
        const [er, ec] = findEmpty();
        if (er < 0 || (r === er && c === ec) || (r !== er && c !== ec)) return { solved: false, blocked: true };
        if (r === er) {
          const step = c > ec ? 1 : -1;
          for (let col = ec; col !== c; col += step) st.board[r][col] = st.board[r][col + step];
          st.board[r][c] = null;
        } else {
          const step = r > er ? 1 : -1;
          for (let row = er; row !== r; row += step) st.board[row][c] = st.board[row + step][c];
          st.board[r][c] = null;
        }
        st.moves = (st.moves || 0) + 1;
        return { solved: false, moved: true };
      }
      if (action === 'swipe') {
        const dir = String(payload?.dir || '');
        const [er, ec] = findEmpty();
        let sr = er;
        let sc = ec;
        if (dir === 'left') sc = ec + 1;
        else if (dir === 'right') sc = ec - 1;
        else if (dir === 'up') sr = er + 1;
        else if (dir === 'down') sr = er - 1;
        if (sr < 0 || sr >= 4 || sc < 0 || sc >= 4) return { solved: false, blocked: true };
        st.board[er][ec] = st.board[sr][sc];
        st.board[sr][sc] = null;
        st.moves = (st.moves || 0) + 1;
        return { solved: false, moved: true };
      }
      if (action === 'insert') {
        const rc = ['R', 'B', 'G', 'Y'];
        const cs = ['bolt', 'flame', 'drop', 'leaf'];
        let ok = true;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const want = r === 0 && c === 3 ? null : `${rc[r]}_${cs[c]}`;
            if (st.board[r][c] !== want) ok = false;
          }
        }
        if (ok) {
          st.board[0][3] = st.missingTile;
          st.inserted = true;
          return { solved: true, inserted: true, message: `✨（預覽試玩）封印契合！共滑動 ${st.moves} 步！` };
        }
        return { solved: false, wrongSubmit: true, message: '❌（預覽）彩磚排列尚未對齊，封印磚被彈回了！' };
      }
    }
    if (st.type === 'seismic-locator' && action === 'submit') {
      const epi = String(payload?.epicenter || '').trim().toUpperCase();
      const mag = String(payload?.magnitude || '').trim();
      if (!epi || !mag) return { error: '請先點選震央並選擇規模！' };
      if (epi === st._epicenter && mag === st._magnitude) {
        return { solved: true, message: `📡（預覽試玩）速報正確！震央 ${epi}、規模 ML ${mag}！` };
      }
      const issues = [];
      if (epi !== st._epicenter) issues.push('震央座標偏移');
      if (mag !== st._magnitude) issues.push('芮氏規模誤差');
      if (st.wrongPolicy === 'retry-then-reroll' && st.retriesUsed < st.maxRetries) {
        st.retriesUsed += 1;
        return { solved: false, wrongSubmit: true, cooldownMs: cdMs, message: `⚠️（預覽）${issues.join('、')}，還有 1 次修正機會！` };
      }
      st.retriesUsed = 0;
      st.attempts = (st.attempts || 0) + 1;
      return { solved: false, rerolled: true, wrongSubmit: true, cooldownMs: cdMs, message: '📡（預覽）警報額度耗盡，已重新測報！' };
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
      const checkWon = () => {
        if (samePos(st.posA, st.goalA) && samePos(st.posB, st.goalB)) {
          const curIdx = st.floorIdx || 0;
          const PV_FLOORS = [
            { id: '1F', title: '1F・錨點二段跳', maxPulses: 5, startA: [0, 5], startB: [1, 5], goalA: [5, 0], goalB: [3, 1], chasms: [[2,0],[2,1],[2,2],[2,3],[2,4],[2,5],[3,2]], walls: [[5,2],[4,0]], redPlate: [3,3], redGate: [4,2], bluePlate: [3,0], blueGate: [5,1] },
            { id: '2F', title: '2F・氣閘室', maxPulses: 4, startA: [5, 0], startB: [3, 1], goalA: [0, 5], goalB: [0, 3], chasms: [[1,3],[3,3]], walls: [[2,0],[2,1],[2,2],[2,3],[0,4],[4,1],[4,2]], redPlate: [5,2], redGate: [2,4], bluePlate: [1,4], blueGate: [2,5] },
            { id: '3F', title: '3F・終極核心', maxPulses: 5, startA: [0, 5], startB: [0, 3], goalA: [5, 0], goalB: [5, 1], chasms: [[3,1],[3,2],[3,3],[3,5],[4,2],[2,2],[5,3],[5,2],[1,5]], walls: [[5,5],[1,4],[2,1]], redPlate: [4,0], redGate: [3,4], bluePlate: [1,3], blueGate: [3,0] },
          ];
          if (curIdx + 1 < PV_FLOORS.length) {
            const nf = PV_FLOORS[curIdx + 1];
            Object.assign(st, {
              variantId: nf.id, floorIdx: curIdx + 1, floorTitle: nf.title,
              posA: [...nf.startA], posB: [...nf.startB], startA: [...nf.startA], startB: [...nf.startB],
              goalA: [...nf.goalA], goalB: [...nf.goalB], chasms: nf.chasms.map((p) => [...p]),
              walls: nf.walls.map((p) => [...p]), redPlate: [...nf.redPlate], redGate: [...nf.redGate],
              bluePlate: [...nf.bluePlate], blueGate: [...nf.blueGate], polarityB: 'S',
              pulsesLeft: nf.maxPulses, maxPulses: nf.maxPulses,
            });
            return { solved: false, floorCleared: true, message: `✨ 登上【${nf.title}】！` };
          }
          return { solved: true, message: '🧲⚡（預覽試玩）三層磁力塔全數突破！' };
        }
        return null;
      };
      if (action === 'reset') {
        st.posA = [...st.startA];
        st.posB = [...st.startB];
        st.polarityB = 'S';
        st.pulsesLeft = st.maxPulses || 5;
        return { solved: false, message: `🔄 已重置 ${st.floorTitle || '本樓'}` };
      }
      if (action === 'togglePolarity') {
        st.polarityB = st.polarityB === 'S' ? 'N' : 'S';
        return { solved: false, message: st.polarityB === 'S' ? '🔵 極性切換：S 極（相吸）' : '🔴 極性切換：N 極（相斥）' };
      }
      if (action === 'move') {
        const role = payload?.role === 'B' ? 'B' : 'A';
        const cur = role === 'A' ? st.posA : st.posB;
        let [nx, ny] = cur;
        if (payload?.dir === 'up') ny -= 1;
        else if (payload?.dir === 'down') ny += 1;
        else if (payload?.dir === 'left') nx -= 1;
        else if (payload?.dir === 'right') nx += 1;
        const pinchMsg = pinchLeaveMsg(role);
        if (pinchMsg) return { message: pinchMsg };
        if (!isSolidWalkable([nx, ny], role)) return { message: '🚧 無法移動到該格！' };
        if (role === 'A') st.posA = [nx, ny];
        else st.posB = [nx, ny];
        return checkWon() || { solved: false, message: `${role === 'A' ? '⚡ 正電拍拍' : '🔋 負電拍拍'} 移動至 (${nx + 1},${ny + 1})` };
      }
      if (action === 'pulse') {
        const [ax, ay] = st.posA;
        const [bx, by] = st.posB;
        if (ax !== bx && ay !== by) return { message: '🧲 必須在同一行或同一列才能發射磁力脈衝！' };
        const dx = Math.sign(bx - ax);
        const dy = Math.sign(by - ay);
        let cx = ax + dx;
        let cy = ay + dy;
        const flyer = st.polarityB === 'S' ? 'A' : 'B';
        const pinchMsg = pinchLeaveMsg(flyer);
        if (pinchMsg) return { message: pinchMsg };
        const effA = flyer === 'A' ? [-1, -1] : st.posA;
        const effB = flyer === 'B' ? [-1, -1] : st.posB;
        while (cx !== bx || cy !== by) {
          if (isRayBlocked([cx, cy], effA, effB)) return { message: '🚧 中間有石牆或關閉的電磁門阻擋磁力線！' };
          cx += dx;
          cy += dy;
        }
        if (st.polarityB === 'S') {
          const land = [bx - dx, by - dy];
          if (samePos(land, st.posA)) return { message: '🧲 已經緊鄰隊友身旁！' };
          if (!isSolidWalkable(land, 'A', effA, effB)) return { message: '🚧 隊友身旁沒有安全格可降落！' };
          st.posA = land;
          return checkWon() || { solved: false, message: '🧲✨ 異極相吸！正電拍拍飛越深淵！' };
        }
        let tx = bx + dx;
        let ty = by + dy;
        let landed = null;
        while (tx >= 0 && tx <= 5 && ty >= 0 && ty <= 5) {
          if (isRayBlocked([tx, ty], effA, effB)) break;
          if (!hasPos(st.chasms, [tx, ty])) {
            landed = [tx, ty];
            break;
          }
          tx += dx;
          ty += dy;
        }
        if (!landed) return { message: '🚧 隊友後方沒有安全落點！' };
        st.posB = landed;
        return checkWon() || { solved: false, message: '🧲💥 同極相斥！負電拍拍被推飛到對岸！' };
      }
    }
    return { solved: false };
  }

  const RC_META = {
    E: { name: '皮卡丘', img: '/images/rc/elec.jpg' },
    F: { name: '小火龍', img: '/images/rc/fire.jpg' },
    W: { name: '傑尼龜', img: '/images/rc/water.jpg' },
    G: { name: '妙蛙種子', img: '/images/rc/grass.jpg' },
  };

  function renderRiverCrossing(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({
      prevBoatSide: st.boatSide,
      lastMovedId: null,
      variantId: st.variantId,
      attempts: st.attempts || 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.prevBoatSide = st.boatSide;
      ui.lastMovedId = null;
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
    }

    const safetyLeft = typeof st.safetyLeft === 'number' ? st.safetyLeft : 2;
    const maxSafety = st.maxSafety || 2;
    const tripsLeft = typeof st.tripsLeft === 'number' ? st.tripsLeft : 7;
    const maxTrips = st.maxTrips || 7;
    const disabled = !isOwner || isSolved || safetyLeft <= 0;

    const sailedJustNow = ui.prevBoatSide !== st.boatSide;
    const initialSideClass = sailedJustNow
      ? ui.prevBoatSide === 'L' ? 'south' : 'north'
      : st.boatSide === 'L' ? 'south' : 'north';
    const targetSideClass = st.boatSide === 'L' ? 'south' : 'north';
    ui.prevBoatSide = st.boatSide;

    const conflictIds = Array.isArray(feedback?.conflictIds) ? feedback.conflictIds : [];
    const conflictSide = feedback?.conflictSide || null;
    const hopId = ui.lastMovedId;
    ui.lastMovedId = null;

    const renderSpiritEl = (id, location) => {
      const m = RC_META[id] || RC_META.E;
      const onActiveSide =
        location === 'boat' ||
        (location === 'L' && st.boatSide === 'L') ||
        (location === 'R' && st.boatSide === 'R');
      const fightIdx = conflictIds.indexOf(id);
      const fightClass = fightIdx === 0 ? 'fight-left' : fightIdx === 1 ? 'fight-right' : '';
      const hopClass = hopId === id ? 'hop-in' : '';
      const winClass = isSolved ? 'victory-hop' : '';
      return `<div class="mg-rc-spirit ${onActiveSide && !disabled ? 'active' : 'dim'} ${fightClass} ${hopClass} ${winClass}" data-rc-spirit="${id}" data-rc-loc="${location}">
        <div class="mg-rc-avatar-wrap">
          <img src="${m.img}" alt="${esc(m.name)}" class="mg-rc-avatar" draggable="false" />
          ${fightIdx >= 0 ? `<span class="mg-rc-anger">💢</span>` : ''}
        </div>
        <span class="mg-rc-sp-name">${esc(m.name)}</span>
      </div>`;
    };

    const fightCloudHtml = (side) =>
      conflictIds.length >= 2 && conflictSide === side
        ? `<div class="mg-rc-fight-cloud" aria-hidden="true">💨💥⚡</div>`
        : '';

    const northHtml = (st.right || []).map((id) => renderSpiritEl(id, 'R')).join('') || `<span class="mg-rc-empty">⚑　目的地</span>`;
    const southHtml = (st.left || []).map((id) => renderSpiritEl(id, 'L')).join('') || `<span class="mg-rc-empty">已全數登船離開</span>`;
    const boatHtml = [0,1].map(seat => st.boat?.[seat] != null
      ? renderSpiritEl(st.boat[seat], 'boat')
      : '<span class="mk-boat-seat" aria-label="空位">＋</span>').join('');
    const sailBtnLabel = st.boatSide === 'L' ? '▲ 啟航北岸' : '▼ 返航南岸';

    container.innerHTML = `
      <div class="mg-apparatus mg-rc-storybook">
        <div class="mg-rc-hud-bar">
          <span class="mg-rc-wood-tag">⛵ 航次 <strong>${tripsLeft}/${maxTrips}</strong></span>
          <span class="mg-rc-wood-tag ${safetyLeft <= 1 ? 'low' : ''}">🛡️ 安全 <strong>${safetyLeft}/${maxSafety}</strong></span>
          ${tutBtnHtml()}
        </div>

        <div class="mg-rc-scene-ns ${feedback?.type === 'err' ? 'shake' : ''} ${isSolved ? 'solved' : ''}">
          <!-- 北岸（目標岸） -->
          <div class="mg-rc-bank-ns north ${st.boatSide === 'R' ? 'docked' : ''} ${isSolved ? 'victory' : ''}" data-rc-drop="R">
            ${fightCloudHtml('R')}
            <div class="mg-rc-bank-badge">北岸</div>
            <div class="mg-rc-bank-row">${northHtml}</div>
          </div>

          <!-- 中段：寬闊流動溪流 ＋ 拉普拉斯渡輪 ＋ 就近啟航鈕 -->
          <div class="mg-rc-river-ns">
            <div class="mg-rc-dock-pier top ${st.boatSide === 'R' ? 'active' : ''}"></div>

            <div class="mg-rc-ferry-cluster side-${initialSideClass}" id="mg-rc-ferry-cluster">
              <div class="mg-rc-ferry-ns" data-rc-drop="boat">
                <img src="/images/rc/lapras.jpg" alt="拉普拉斯渡輪" class="mg-rc-lapras-bg" draggable="false" />
                <div class="mg-rc-ferry-overlay">
                  <div class="mg-rc-boat-deck-ns">${isSolved ? '<span class="mg-rc-boat-hint">✨ 全員平安上岸！</span>' : boatHtml}</div>
                </div>
              </div>
              <button type="button" class="mg-rc-sail-pill" id="mg-rc-sail" ${isSolved || disabled || !(st.boat && st.boat.length) ? 'disabled' : ''} ${isSolved ? 'style="visibility:hidden;"' : ''}>${sailBtnLabel}</button>
            </div>
            ${isSolved ? `<div class="mg-rc-victory-banner">🎉 全員平安渡河成功！</div>` : ''}

            <div class="mg-rc-dock-pier bot ${st.boatSide === 'L' ? 'active' : ''}"></div>
          </div>

          <!-- 南岸（出發岸） -->
          <div class="mg-rc-bank-ns south ${st.boatSide === 'L' ? 'docked' : ''}" data-rc-drop="L">
            ${fightCloudHtml('L')}
            <div class="mg-rc-bank-row">${southHtml}</div>
            <div class="mg-rc-bank-badge">南岸</div>
          </div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>輕點或拖曳角色上船，再按船旁「${sailBtnLabel}」</span></div>`
        }

        <div class="mg-rc-foot-row">
          ${
            safetyLeft > 0
              ? `<button type="button" class="mg-inline-clear-btn" id="mg-rc-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄 重回南岸</button>`
              : `<button type="button" class="mg-key-amber" id="mg-rc-reset" ${!isOwner || isSolved ? 'disabled' : ''}>🔄 安全額度耗盡，換題重抽</button>`
          }
        </div>
      </div>`;

    // 兩幀切換渡輪位置，確保跨河滑行動畫真正觸發
    if (sailedJustNow) {
      const cluster = container.querySelector('#mg-rc-ferry-cluster');
      if (cluster) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            cluster.classList.remove(`side-${initialSideClass}`);
            cluster.classList.add(`side-${targetSideClass}`, 'sailing');
          });
        });
      }
    }

    container.querySelectorAll('[data-rc-spirit]').forEach((spEl) => {
      const id = spEl.dataset.rcSpirit;
      const loc = spEl.dataset.rcLoc;
      const canMove = !disabled && (loc === 'boat' || loc === st.boatSide);
      const targetDrop = loc === 'boat' ? `[data-rc-drop="${st.boatSide}"]` : '[data-rc-drop="boat"]';
      bindDragAndTap(spEl, {
        disabled: !canMove,
        dropSelector: targetDrop,
        onTap: () => {
          ui.lastMovedId = id;
          playSfx('pop');
          onAction('board', { spiritId: id });
        },
        onDrop: () => {
          ui.lastMovedId = id;
          playSfx('pop');
          onAction('board', { spiritId: id });
        },
      });
    });

    const sailBtn = container.querySelector('#mg-rc-sail');
    if (sailBtn) {
      sailBtn.addEventListener('click', () => {
        playSfx('rc-sail');
        onAction('sail', {});
      });
    }

    const resetBtn = container.querySelector('#mg-rc-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        playSfx('pop');
        onAction('reset', {});
      });
    }
  }

  function renderWaterJugs(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const JUG_NAMES = ['大壺', '中壺', '小壺'];
    const caps = Array.isArray(st.caps) && st.caps.length === 3 ? st.caps : [8, 5, 3];
    const amounts = Array.isArray(st.amounts) && st.amounts.length === 3 ? st.amounts : [caps[0], 0, 0];
    const maxCap = Math.max(...caps, 1);
    const poursUsed = typeof st.poursUsed === 'number' ? st.poursUsed : 0;
    const disabled = !isOwner || isSolved;

    const ui = getUiState(card.code, () => ({
      selectedJug: null,
      variantId: st.variantId,
      attempts: st.attempts || 0,
      lastAnimKey: '',
      confirmRerollUntil: 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.selectedJug = null;
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
      ui.lastAnimKey = '';
      ui.confirmRerollUntil = 0;
    }
    if (ui.selectedJug !== null && (amounts[ui.selectedJug] <= 0 || disabled)) {
      ui.selectedJug = null;
    }

    const pourKey = st.lastPour ? `${poursUsed}-${st.lastPour.from}-${st.lastPour.to}-${st.lastPour.moved}` : '';
    const animatePour = pourKey && pourKey !== ui.lastAnimKey ? st.lastPour : null;
    if (pourKey) ui.lastAnimKey = pourKey;

    const renderJugSvg = (idx) => {
      const cap = caps[idx];
      const amt = amounts[idx];
      const uid = `wj_${esc(card.code)}_${idx}`;
      // 依容量比例縮放瓶身高度與寬度（大壺高胖、中壺中等、小壺精緻）
      const bodyH = Math.round(76 + (cap / maxCap) * 58); // 94 ~ 134
      const bodyW = idx === 0 ? 74 : idx === 1 ? 64 : 56;
      const svgW = 96;
      const svgH = 152;
      const x0 = Math.round((svgW - bodyW) / 2);
      const yBottom = 140;
      const yTop = yBottom - bodyH;
      const innerPad = 4;
      const innerH = bodyH - innerPad * 2;
      const ratio = Math.max(0, Math.min(1, amt / cap));
      const fillH = Math.round(innerH * ratio);
      const fillY = yBottom - innerPad - fillH;

      // 刻度線（每 1L 一格，偶數或半量較長）
      let ticks = '';
      for (let t = 1; t < cap; t++) {
        const ty = (yBottom - innerPad - (innerH * t) / cap).toFixed(1);
        const isMajor = t % 2 === 0 || t === Math.floor(cap / 2);
        const tw = isMajor ? 11 : 6;
        ticks += `<line x1="${x0 + bodyW - 3 - tw}" y1="${ty}" x2="${x0 + bodyW - 3}" y2="${ty}" stroke="rgba(226,232,240,${isMajor ? 0.78 : 0.45})" stroke-width="${isMajor ? 1.5 : 1}" stroke-linecap="round"/>`;
      }

      const waterSvg =
        amt > 0
          ? `<g clip-path="url(#${uid}_clip)">
              <rect x="${x0}" y="${fillY}" width="${bodyW}" height="${fillH + 6}" fill="url(#${uid}_water)"/>
              <ellipse cx="${x0 + bodyW / 2}" cy="${fillY}" rx="${bodyW / 2 - 2}" ry="3.5" fill="#7dd3fc" opacity="0.85"/>
              <path d="M${x0} ${fillY} Q${x0 + bodyW * 0.25} ${fillY - 3} ${x0 + bodyW * 0.5} ${fillY} T${x0 + bodyW} ${fillY}" fill="none" stroke="#e0f2fe" stroke-width="1.6" opacity="0.9"/>
              ${fillH > 18 ? `<circle cx="${x0 + bodyW * 0.34}" cy="${fillY + fillH * 0.45}" r="2.2" fill="#e0f2fe" opacity="0.55"/><circle cx="${x0 + bodyW * 0.62}" cy="${fillY + fillH * 0.72}" r="1.6" fill="#e0f2fe" opacity="0.45"/>` : ''}
            </g>`
          : '';

      return `<svg viewBox="0 0 ${svgW} ${svgH}" class="mg-wj-svg" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}_water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="55%" stop-color="#0284c7"/>
            <stop offset="100%" stop-color="#0369a1"/>
          </linearGradient>
          <linearGradient id="${uid}_glass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="rgba(255,255,255,0.28)"/>
            <stop offset="22%" stop-color="rgba(255,255,255,0.06)"/>
            <stop offset="82%" stop-color="rgba(255,255,255,0.04)"/>
            <stop offset="100%" stop-color="rgba(255,255,255,0.2)"/>
          </linearGradient>
          <clipPath id="${uid}_clip">
            <rect x="${x0 + 2}" y="${yTop + 2}" width="${bodyW - 4}" height="${bodyH - 4}" rx="8"/>
          </clipPath>
        </defs>
        <!-- 壺嘴 -->
        <path d="M${x0 + 2} ${yTop + 2} L${x0 - 7} ${yTop - 3} L${x0 + 8} ${yTop + 8} Z" fill="rgba(224,242,254,0.35)" stroke="rgba(226,232,240,0.75)" stroke-width="1.5" stroke-linejoin="round"/>
        <!-- 玻璃本體背景 -->
        <rect x="${x0}" y="${yTop}" width="${bodyW}" height="${bodyH}" rx="10" fill="url(#${uid}_glass)" stroke="rgba(226,232,240,0.72)" stroke-width="2.2"/>
        <!-- 水柱 -->
        ${waterSvg}
        <!-- 刻度線 -->
        ${ticks}
        <!-- 玻璃高光 -->
        <rect x="${x0 + 5}" y="${yTop + 8}" width="4" height="${Math.max(12, bodyH - 18)}" rx="2" fill="rgba(255,255,255,0.28)"/>
        <!-- 壺口金環 -->
        <rect x="${x0 - 2}" y="${yTop - 1}" width="${bodyW + 4}" height="4" rx="2" fill="rgba(253,230,138,0.65)"/>
      </svg>`;
    };

    const jugsHtml = [0, 1, 2]
      .map((idx) => {
        const cap = caps[idx];
        const amt = amounts[idx];
        const isSel = ui.selectedJug === idx;
        const canReceive = ui.selectedJug !== null && ui.selectedJug !== idx && amt < cap && !disabled;
        const canDrag = !disabled && amt > 0;
        const pourSrcCls = animatePour && animatePour.from === idx ? 'just-poured-src' : '';
        const pourDstCls = animatePour && animatePour.to === idx ? 'just-poured-dst' : '';
        const deltaBadge =
          animatePour && animatePour.to === idx
            ? `<span class="mg-wj-delta">+${animatePour.moved}L</span>`
            : animatePour && animatePour.from === idx
              ? `<span class="mg-wj-delta out">-${animatePour.moved}L</span>`
              : '';

        return `<div class="mg-wj-jug ${isSel ? 'is-selected' : ''} ${canReceive ? 'is-target-ready' : ''} ${canDrag ? 'is-draggable' : ''} ${pourSrcCls} ${pourDstCls}" data-wj-jug="${idx}">
          ${deltaBadge}
          <div class="mg-wj-vol-pill ${amt > 0 ? 'has-water' : ''}"><strong>${amt}</strong><span>/${cap}L</span></div>
          <div class="mg-wj-vessel-wrap">
            ${renderJugSvg(idx)}
          </div>
          <div class="mg-wj-plate">
            <span class="mg-wj-name">${JUG_NAMES[idx]}</span>
            <span class="mg-wj-cap">${isSel ? '↑' : canReceive ? '↓' : cap + 'L'}</span>
          </div>
        </div>`;
      })
      .join('');

    const defaultWhisper =
      isSolved
        ? '✨ 已精準調配完成！'
        : ui.selectedJug !== null
          ? `已拿起【${JUG_NAMES[ui.selectedJug]}】，請點擊要倒入的量杯（再點一次可放下）`
          : '拖曳量杯互倒或輕點操作，完成後按底部「🔓 驗證調水結果」';

    const atStart = amounts[0] === caps[0] && amounts[1] === 0 && amounts[2] === 0 && poursUsed === 0;
    const isConfirmingReroll = ui.confirmRerollUntil > Date.now();

    container.innerHTML = `
      <div class="mg-apparatus mg-wj-bench">
        <div class="mg-wj-hud">
          <span class="mg-wj-tag">💧 已傾倒 <strong>${poursUsed}</strong> 次</span>
          ${tutBtnHtml()}
        </div>

        <div class="mg-wj-countertop ${feedback?.type === 'err' ? 'shake' : ''} ${isSolved ? 'solved' : ''}">
          <div class="mg-wj-shelf-bar">
            <span class="mg-wj-shelf-title">⚗️ 煉金刻度台</span>
            <button type="button" class="mg-inline-clear-btn mg-wj-refill-btn" id="mg-wj-refill" ${disabled || atStart ? 'disabled' : ''}>↺ 重新嘗試</button>
          </div>
          <div class="mg-wj-stage">
            ${jugsHtml}
          </div>
          <div class="mg-wj-wood-lip" aria-hidden="true"></div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>${esc(defaultWhisper)}</span></div>`
        }

        <div class="mg-wj-foot">
          <button type="button" class="mg-key-amber mg-wj-submit" id="mg-wj-submit" ${disabled ? 'disabled' : ''}>${isSolved ? '✨ 調配已完成' : '🔓 驗證調水結果'}</button>
          ${
            !isSolved
              ? `<button type="button" class="mg-wj-reroll-ghost ${isConfirmingReroll ? 'is-confirming' : ''}" id="mg-wj-reroll" ${disabled ? 'disabled' : ''}>${isConfirmingReroll ? '⚠️ 再點一次確認更換（將更新隊友線索）' : '🔀 更換一組量杯'}</button>`
              : ''
          }
        </div>
      </div>`;

    container.querySelectorAll('[data-wj-jug]').forEach((jugEl) => {
      const idx = Number(jugEl.dataset.wjJug);
      const canDragThis = !disabled && amounts[idx] > 0;
      bindDragAndTap(jugEl, {
        disabled: disabled,
        dropSelector: canDragThis ? `[data-wj-jug]:not([data-wj-jug="${idx}"])` : '__none__',
        onTap: () => {
          if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;
          ui.confirmRerollUntil = 0;
          if (ui.selectedJug === null) {
            if (amounts[idx] <= 0) {
              playSfx('wrong');
              renderWaterJugs(container, card, st, isOwner, isSolved, onAction, {
                type: 'err',
                text: `${JUG_NAMES[idx]}是空的，請先選有水的量杯！`,
              });
              return;
            }
            ui.selectedJug = idx;
            playSfx('pop');
            renderWaterJugs(container, card, st, isOwner, isSolved, onAction, null);
          } else if (ui.selectedJug === idx) {
            ui.selectedJug = null;
            playSfx('pop');
            renderWaterJugs(container, card, st, isOwner, isSolved, onAction, null);
          } else {
            const from = ui.selectedJug;
            ui.selectedJug = null;
            playSfx('chem-pour');
            onAction('pour', { from, to: idx });
          }
        },
        onDrop: (dropZone) => {
          if (!canDragThis || !dropZone) return;
          const to = Number(dropZone.dataset.wjJug);
          if (to === idx || Number.isNaN(to)) return;
          ui.selectedJug = null;
          ui.confirmRerollUntil = 0;
          playSfx('chem-pour');
          onAction('pour', { from: idx, to });
        },
      });
    });

    const refillBtn = container.querySelector('#mg-wj-refill');
    if (refillBtn) {
      refillBtn.addEventListener('click', () => {
        ui.selectedJug = null;
        ui.confirmRerollUntil = 0;
        playSfx('chem-empty');
        onAction('reset', {});
      });
    }

    const submitBtn = container.querySelector('#mg-wj-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        ui.selectedJug = null;
        ui.confirmRerollUntil = 0;
        playSfx('pop');
        onAction('submit', {});
      });
    }

    const rerollBtn = container.querySelector('#mg-wj-reroll');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        ui.selectedJug = null;
        if (ui.confirmRerollUntil > Date.now()) {
          ui.confirmRerollUntil = 0;
          playSfx('pop');
          onAction('reroll', {});
          return;
        }
        ui.confirmRerollUntil = Date.now() + 3500;
        playSfx('pop');
        renderWaterJugs(container, card, st, isOwner, isSolved, onAction, null);
        slotLater(container, () => {
          if (ui.confirmRerollUntil > 0 && Date.now() >= ui.confirmRerollUntil) {
            ui.confirmRerollUntil = 0;
            const liveBtn = container.querySelector('#mg-wj-reroll');
            if (liveBtn && document.body.contains(liveBtn)) {
              liveBtn.classList.remove('is-confirming');
              liveBtn.textContent = '🔀 更換一組量杯';
            }
          }
        }, 3600);
      });
    }
  }

  function renderRuneSymbolSvg(sym) {
    if (sym === 'bolt') {
      // ⚡電：銳利鋸齒閃電
      return `<svg viewBox="0 0 36 36" class="mg-rf-glyph" aria-hidden="true"><path d="M22.5 2.5L7.5 19.5h8.8L13.5 33.5l15-17.5h-8.8L22.5 2.5z" fill="#ffffff" stroke="rgba(15,23,42,0.72)" stroke-width="1.9" stroke-linejoin="round"/></svg>`;
    }
    if (sym === 'flame') {
      // 🔥火：寬底三叉烈焰（與波浪輪廓完全分離）
      return `<svg viewBox="0 0 36 36" class="mg-rf-glyph" aria-hidden="true"><path d="M18 3.2c1.8 4.4.8 7.5 2.6 9.8 1.5-1.9 2.4-4.2 2.4-6.4 4.8 3.2 7.8 8.3 7.8 14 0 6.5-5.3 11.8-12.8 11.8S5.2 27.1 5.2 20.6c0-4.9 2.4-9.2 6.2-12.1-.1 2.4.7 4.4 2.1 5.8-.5-4.3 1.4-8.1 4.5-11.1z" fill="#ffffff" stroke="rgba(15,23,42,0.72)" stroke-width="1.8" stroke-linejoin="round"/><path d="M18 19c2.5 2 4 4.4 4 6.8a4 4 0 0 1-8 0c0-2.4 1.5-4.8 4-6.8z" fill="rgba(249,115,22,0.75)"/></svg>`;
    }
    if (sym === 'drop') {
      // 🌊水：三道橫向平行波浪
      return `<svg viewBox="0 0 36 36" class="mg-rf-glyph" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 11.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="rgba(15,23,42,0.68)" stroke-width="5.6"/><path d="M4.5 19.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="rgba(15,23,42,0.68)" stroke-width="5.6"/><path d="M4.5 27.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="rgba(15,23,42,0.68)" stroke-width="5.6"/><path d="M4.5 11.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="#ffffff" stroke-width="3.2"/><path d="M4.5 19.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="#ffffff" stroke-width="3.2"/><path d="M4.5 27.5c2.8-3.4 5.8-3.4 8.6 0s5.8 3.4 8.6 0 5.8-3.4 9.8 0" stroke="#ffffff" stroke-width="3.2"/></g></svg>`;
    }
    // 🍀草：四葉幸運草＋小草莖
    return `<svg viewBox="0 0 36 36" class="mg-rf-glyph" aria-hidden="true"><path d="M18 18c0-3.8-4.8-12.5 0-12.5s0 8.7 0 12.5zm0 0c3.8 0 12.5-4.8 12.5 0s-8.7 0-12.5 0zm0 0c0 3.8 4.8 12.5 0 12.5s0-8.7 0-12.5zm0 0c-3.8 0-12.5 4.8-12.5 0s8.7 0 12.5 0z" fill="none"/><path d="M18 17.5c-1.8-4.5-6-6.2-8.2-4-2.2 2.2-.5 6.4 4 8.2-4.5 1.8-6.2 6-4 8.2 2.2 2.2 6.4.5 8.2-4 1.8 4.5 6 6.2 8.2 4 2.2-2.2.5-6.4-4-8.2 4.5-1.8 6.2-6 4-8.2-2.2-2.2-6.4-.5-8.2 4z" transform="translate(0,-1.2)" fill="#ffffff" stroke="rgba(15,23,42,0.72)" stroke-width="1.8" stroke-linejoin="round"/><path d="M18 22.5c0 4.2 1.2 7.5 3.6 10" fill="none" stroke="rgba(15,23,42,0.72)" stroke-width="3.8" stroke-linecap="round"/><path d="M18 22.5c0 4.2 1.2 7.5 3.6 10" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="18.3" r="2.2" fill="rgba(16,185,129,0.75)"/></svg>`;
  }

  function renderRuneFifteen(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const board = Array.isArray(st.board) && st.board.length === 4 ? st.board : [];
    const missingTile = String(st.missingTile || 'R_leaf');
    const [mCol, mSym] = missingTile.split('_');
    const moves = typeof st.moves === 'number' ? st.moves : 0;
    const inserted = !!st.inserted || isSolved;
    const disabled = !isOwner || isSolved;

    const ui = getUiState(card.code, () => ({
      variantId: st.variantId,
      attempts: st.attempts || 0,
      prevPos: {},
      confirmRerollUntil: 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
      ui.prevPos = {};
      ui.confirmRerollUntil = 0;
    }

    let emptyR = -1;
    let emptyC = -1;
    const curPos = {};
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const id = board[r] && board[r][c];
        if (id === null) {
          emptyR = r;
          emptyC = c;
        } else if (id) {
          curPos[id] = [r, c];
        }
      }
    }

    const cellsBgHtml = Array.from({ length: 16 }, (_, idx) => {
      const r = Math.floor(idx / 4);
      const c = idx % 4;
      const isEmpty = r === emptyR && c === emptyC;
      return `<div class="mg-rf-slot ${isEmpty ? 'is-empty' : ''}" data-rf-empty="${isEmpty ? '1' : '0'}" data-rf-r="${r}" data-rf-c="${c}"></div>`;
    }).join('');

    const tilesHtml = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const id = board[r] && board[r][c];
        if (!id) continue;
        const [col, sym] = id.split('_');
        const canPush = !disabled && (r === emptyR || c === emptyC);
        const isInsertedNow = inserted && id === missingTile;
        tilesHtml.push(
          `<div class="mg-rf-tile col-${esc(col)} ${canPush ? 'can-push' : ''} ${isInsertedNow ? 'just-inserted' : ''}" data-rf-tile="${esc(id)}" data-rf-r="${r}" data-rf-c="${c}" style="left:calc(${c} * 25% + 3px);top:calc(${r} * 25% + 3px);">
            <div class="mg-rf-tile-face">${renderRuneSymbolSvg(sym)}</div>
          </div>`
        );
      }
    }

    const isConfirmingReroll = ui.confirmRerollUntil > Date.now();
    const defaultWhisper = isSolved
      ? '✨ 第 16 片封印磚已完美嵌入神殿！'
      : '盤面任意處四方向滑動，或輕點同排彩磚連推；排好後拖曳或點擊第 16 片嵌入驗證';

    container.innerHTML = `
      <div class="mg-apparatus mg-rf-temple">
        <div class="mg-rf-hud">
          <span class="mg-rf-tag">🪨 已滑動 <strong>${moves}</strong> 步</span>
          ${tutBtnHtml()}
        </div>

        <div class="mg-rf-pedestal ${inserted ? 'is-sealed' : ''} ${feedback?.type === 'err' ? 'bounce-reject' : ''}">
          <div class="mg-rf-pedestal-left">
            <div class="mg-rf-relic-slot">
              ${
                inserted
                  ? `<div class="mg-rf-relic-done">✨</div>`
                  : `<div class="mg-rf-tile mg-rf-relic-tile col-${esc(mCol)}" id="mg-rf-relic" data-rf-relic="1">
                      <div class="mg-rf-tile-face">${renderRuneSymbolSvg(mSym)}</div>
                    </div>`
              }
            </div>
            <div class="mg-rf-pedestal-info">
              <div class="mg-rf-pedestal-title">${inserted ? '封印已完成' : '第 16 片封印磚'}</div>
              <div class="mg-rf-pedestal-sub">${inserted ? '16 塊符文彩磚全數歸位！' : '拖入空格 ↓'}</div>
            </div>
          </div>
          ${
            inserted
              ? ''
              : `<button type="button" class="mg-key-amber mg-rf-insert-btn" id="mg-rf-insert-btn" ${disabled ? 'disabled' : ''}>🔓 嵌入驗證</button>`
          }
        </div>

        <div class="mg-rf-board-wrap ${isSolved ? 'solved' : ''}">
          <div class="mg-rf-board-bar">
            <span class="mg-rf-board-title">🏛️ 4×4 神殿彩磚盤</span>
            <button type="button" class="mg-inline-clear-btn mg-rf-reset-btn" id="mg-rf-reset" ${disabled || moves === 0 ? 'disabled' : ''}>↺ 重新嘗試</button>
          </div>
          <div class="mg-rf-board" id="mg-rf-board">
            <div class="mg-rf-grid-bg">${cellsBgHtml}</div>
            <div class="mg-rf-tiles-layer">${tilesHtml.join('')}</div>
          </div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>${esc(defaultWhisper)}</span></div>`
        }

        ${
          !isSolved
            ? `<div class="mg-rf-foot">
                <button type="button" class="mg-wj-reroll-ghost ${isConfirmingReroll ? 'is-confirming' : ''}" id="mg-rf-reroll" ${disabled ? 'disabled' : ''}>${isConfirmingReroll ? '⚠️ 再點一次確認更換（將更新隊友線索）' : '🔀 更換一組彩磚'}</button>
              </div>`
            : ''
        }
      </div>`;

    const prevPos = ui.prevPos || {};
    container.querySelectorAll('[data-rf-tile]').forEach((tileEl) => {
      const id = tileEl.dataset.rfTile;
      const oldP = prevPos[id];
      const newP = curPos[id];
      if (oldP && newP && (oldP[0] !== newP[0] || oldP[1] !== newP[1])) {
        const dxPct = (oldP[1] - newP[1]) * 100;
        const dyPct = (oldP[0] - newP[0]) * 100;
        tileEl.style.transition = 'none';
        tileEl.style.transform = `translate3d(${dxPct}%, ${dyPct}%, 0)`;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            tileEl.style.transition = 'transform 0.16s cubic-bezier(0.2, 0.9, 0.3, 1)';
            tileEl.style.transform = 'translate3d(0, 0, 0)';
          });
        });
      }
    });
    ui.prevPos = curPos;

    const boardEl = container.querySelector('#mg-rf-board');
    if (boardEl && !disabled) {
      let ptrDown = false;
      let startX = 0;
      let startY = 0;
      let startTileEl = null;

      boardEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        ptrDown = true;
        startX = e.clientX;
        startY = e.clientY;
        startTileEl = e.target.closest('[data-rf-tile]');
        try { boardEl.setPointerCapture(e.pointerId); } catch {}
      });

      const finishGesture = (ev) => {
        if (!ptrDown) return;
        ptrDown = false;
        ui.confirmRerollUntil = 0;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const dist = Math.hypot(dx, dy);

        if (dist >= 18) {
          const dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
          if (startTileEl) {
            const tr = Number(startTileEl.dataset.rfR);
            const tc = Number(startTileEl.dataset.rfC);
            const towardEmpty =
              (tr === emptyR && ((dir === 'left' && tc > emptyC) || (dir === 'right' && tc < emptyC))) ||
              (tc === emptyC && ((dir === 'up' && tr > emptyR) || (dir === 'down' && tr < emptyR)));
            if (towardEmpty) {
              playSfx('step');
              onAction('slide', { r: tr, c: tc });
              return;
            }
          }
          const canSwipe =
            (dir === 'left' && emptyC < 3) ||
            (dir === 'right' && emptyC > 0) ||
            (dir === 'up' && emptyR < 3) ||
            (dir === 'down' && emptyR > 0);
          if (canSwipe) {
            playSfx('step');
            onAction('swipe', { dir });
          }
          return;
        }

        if (startTileEl) {
          const tr = Number(startTileEl.dataset.rfR);
          const tc = Number(startTileEl.dataset.rfC);
          if (tr === emptyR || tc === emptyC) {
            playSfx('step');
            onAction('slide', { r: tr, c: tc });
          } else {
            startTileEl.classList.remove('mg-rf-nudge');
            void startTileEl.offsetWidth;
            startTileEl.classList.add('mg-rf-nudge');
          }
        }
      };

      boardEl.addEventListener('pointerup', finishGesture);
      boardEl.addEventListener('pointercancel', () => { ptrDown = false; });

      activeMazeKeyHandler = (e) => {
        if (!document.body.contains(boardEl)) {
          clearMazeKeyboard();
          return;
        }
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
        const dir = map[e.key];
        if (!dir) return;
        e.preventDefault();
        playSfx('step');
        onAction('swipe', { dir });
      };
      window.addEventListener('keydown', activeMazeKeyHandler);
    }

    const relicEl = container.querySelector('#mg-rf-relic');
    if (relicEl && !disabled && !inserted) {
      bindDragAndTap(relicEl, {
        disabled: disabled,
        dropSelector: '[data-rf-empty="1"]',
        onTap: () => {
          ui.confirmRerollUntil = 0;
          playSfx('pop');
          onAction('insert', {});
        },
        onDrop: () => {
          ui.confirmRerollUntil = 0;
          playSfx('pop');
          onAction('insert', {});
        },
      });
    }

    const insertBtn = container.querySelector('#mg-rf-insert-btn');
    if (insertBtn) {
      insertBtn.addEventListener('click', () => {
        ui.confirmRerollUntil = 0;
        playSfx('pop');
        onAction('insert', {});
      });
    }

    const resetBtn = container.querySelector('#mg-rf-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        ui.confirmRerollUntil = 0;
        playSfx('pop');
        onAction('reset', {});
      });
    }

    const rerollBtn = container.querySelector('#mg-rf-reroll');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        if (ui.confirmRerollUntil > Date.now()) {
          ui.confirmRerollUntil = 0;
          playSfx('pop');
          onAction('reroll', {});
          return;
        }
        ui.confirmRerollUntil = Date.now() + 3500;
        playSfx('pop');
        renderRuneFifteen(container, card, st, isOwner, isSolved, onAction, null);
        slotLater(container, () => {
          if (ui.confirmRerollUntil > 0 && Date.now() >= ui.confirmRerollUntil) {
            ui.confirmRerollUntil = 0;
            const liveBtn = container.querySelector('#mg-rf-reroll');
            if (liveBtn && document.body.contains(liveBtn)) {
              liveBtn.classList.remove('is-confirming');
              liveBtn.textContent = '🔀 更換一組彩磚';
            }
          }
        }, 3600);
      });
    }
  }

  // ===== 🏠 寶可夢宿舍分配表（dorm-assign：2×4 八房） =====
  const DORM_ROOMS_META = [
    { idx: 0, floor: '2F', num: '201', name: '陽台', icon: '🌤️', theme: 'balcony' },
    { idx: 1, floor: '2F', num: '202', name: '書房', icon: '📚', theme: 'study' },
    { idx: 2, floor: '2F', num: '203', name: '畫室', icon: '🎨', theme: 'studio' },
    { idx: 3, floor: '2F', num: '204', name: '觀星', icon: '🌙', theme: 'star' },
    { idx: 4, floor: '1F', num: '101', name: '暖爐', icon: '🔥', theme: 'hearth' },
    { idx: 5, floor: '1F', num: '102', name: '廚房', icon: '🍳', theme: 'kitchen' },
    { idx: 6, floor: '1F', num: '103', name: '大廳', icon: '🛋️', theme: 'lounge' },
    { idx: 7, floor: '1F', num: '104', name: '魚缸', icon: '🐠', theme: 'tank' },
  ];
  const curtainHeads = ['pika', 'eeve', 'psyd', 'jigg'];

  const DORM_POKES_META = [
    { id: 'pika', name: '皮卡丘', bg: '#fef08a', ring: '#eab308' },
    { id: 'char', name: '小火龍', bg: '#fed7aa', ring: '#ea580c' },
    { id: 'squi', name: '傑尼龜', bg: '#bae6fd', ring: '#0284c7' },
    { id: 'bulb', name: '妙蛙種子', bg: '#bbf7d0', ring: '#16a34a' },
    { id: 'eeve', name: '伊布', bg: '#fde68a', ring: '#b45309' },
    { id: 'jigg', name: '胖丁', bg: '#fbcfe8', ring: '#db2777' },
    { id: 'psyd', name: '可達鴨', bg: '#fef9c3', ring: '#ca8a04' },
    { id: 'snor', name: '卡比獸', bg: '#cbd5e1', ring: '#0f766e' },
  ];

  function renderDormPokeSvg(pokeId) {
    if (pokeId === 'pika') {
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M10 18 L6 4 L19 13 Z" fill="#facc15" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
        <path d="M6 4 L12.5 8.5 L8.3 12.2 Z" fill="#1e293b"/>
        <path d="M38 18 L42 4 L29 13 Z" fill="#facc15" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
        <path d="M42 4 L35.5 8.5 L39.7 12.2 Z" fill="#1e293b"/>
        <circle cx="24" cy="27" r="14.5" fill="#fde047" stroke="#451a03" stroke-width="2"/>
        <circle cx="18.5" cy="25" r="2.5" fill="#1e293b"/><circle cx="17.8" cy="24.2" r="0.9" fill="#fff"/>
        <circle cx="29.5" cy="25" r="2.5" fill="#1e293b"/><circle cx="28.8" cy="24.2" r="0.9" fill="#fff"/>
        <circle cx="14" cy="30" r="3.2" fill="#ef4444" opacity="0.88"/>
        <circle cx="34" cy="30" r="3.2" fill="#ef4444" opacity="0.88"/>
        <path d="M21 30 Q24 33 27 30" fill="none" stroke="#451a03" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    }
    if (pokeId === 'char') {
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M36 16 c3-4 6-3 5 1 c3-1 4 3 1 5 c-2 1-4 0-5-2z" fill="#f97316" stroke="#7c2d12" stroke-width="1.5"/>
        <circle cx="23" cy="26" r="14.5" fill="#fb923c" stroke="#7c2d12" stroke-width="2"/>
        <ellipse cx="23" cy="35" rx="9" ry="5" fill="#fef08a"/>
        <circle cx="17.5" cy="24" r="2.6" fill="#0f172a"/><circle cx="16.8" cy="23.2" r="0.9" fill="#fff"/>
        <circle cx="28.5" cy="24" r="2.6" fill="#0f172a"/><circle cx="27.8" cy="23.2" r="0.9" fill="#fff"/>
        <path d="M19 30 Q23 33.5 27 30" fill="none" stroke="#7c2d12" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    }
    if (pokeId === 'squi') {
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <circle cx="24" cy="26" r="15" fill="#38bdf8" stroke="#0c4a6e" stroke-width="2"/>
        <ellipse cx="24" cy="36" rx="9.5" ry="4.5" fill="#fef3c7"/>
        <circle cx="18.2" cy="24" r="2.6" fill="#0f172a"/><circle cx="17.5" cy="23.2" r="0.9" fill="#fff"/>
        <circle cx="29.8" cy="24" r="2.6" fill="#0f172a"/><circle cx="29.1" cy="23.2" r="0.9" fill="#fff"/>
        <path d="M18.5 29.5 Q24 34 29.5 29.5" fill="none" stroke="#0c4a6e" stroke-width="1.9" stroke-linecap="round"/>
      </svg>`;
    }
    if (pokeId === 'bulb') {
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M14 16 C14 7 24 4 24 4 C24 4 34 7 34 16 Z" fill="#16a34a" stroke="#14532d" stroke-width="2" stroke-linejoin="round"/>
        <path d="M24 5 L21 15 M24 5 L27 15" stroke="#86efac" stroke-width="1.5"/>
        <rect x="9.5" y="15" width="29" height="24" rx="12" fill="#4ade80" stroke="#14532d" stroke-width="2"/>
        <circle cx="17.5" cy="26" r="2.6" fill="#991b1b"/><circle cx="16.8" cy="25.2" r="0.9" fill="#fff"/>
        <circle cx="30.5" cy="26" r="2.6" fill="#991b1b"/><circle cx="29.8" cy="25.2" r="0.9" fill="#fff"/>
        <path d="M19 32 Q24 35.5 29 32" fill="none" stroke="#14532d" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    }
    if (pokeId === 'eeve') {
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M15 19 L7 4 L21 14 Z" fill="#b45309" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
        <path d="M14 16 L10 8 L18 14 Z" fill="#78350f"/>
        <path d="M33 19 L41 4 L27 14 Z" fill="#b45309" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
        <path d="M34 16 L38 8 L30 14 Z" fill="#78350f"/>
        <ellipse cx="24" cy="38" rx="13" ry="6.5" fill="#fef3c7" stroke="#92400e" stroke-width="1.6"/>
        <circle cx="24" cy="25.5" r="13" fill="#d97706" stroke="#451a03" stroke-width="2"/>
        <circle cx="18.8" cy="24.5" r="2.5" fill="#1e293b"/><circle cx="18.1" cy="23.7" r="0.9" fill="#fff"/>
        <circle cx="29.2" cy="24.5" r="2.5" fill="#1e293b"/><circle cx="28.5" cy="23.7" r="0.9" fill="#fff"/>
        <path d="M21 29.5 Q24 32 27 29.5" fill="none" stroke="#451a03" stroke-width="1.7" stroke-linecap="round"/>
      </svg>`;
    }
    if (pokeId === 'psyd') {
      // 可達鴨：鵝黃圓頭＋頭頂三根呆毛＋招牌呆萌白眼＋扁寬鴨嘴
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M22 10 L19 3 M24 10 L24 2 M26 10 L29 4" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="24" cy="25" r="14.5" fill="#facc15" stroke="#713f12" stroke-width="2"/>
        <circle cx="17.8" cy="21.5" r="3.8" fill="#fff" stroke="#713f12" stroke-width="1.4"/>
        <circle cx="17.8" cy="21.5" r="1.2" fill="#0f172a"/>
        <circle cx="30.2" cy="21.5" r="3.8" fill="#fff" stroke="#713f12" stroke-width="1.4"/>
        <circle cx="30.2" cy="21.5" r="1.2" fill="#0f172a"/>
        <ellipse cx="24" cy="31.5" rx="9.5" ry="5.2" fill="#fef3c7" stroke="#92400e" stroke-width="1.8"/>
        <circle cx="21" cy="29.8" r="0.9" fill="#713f12"/>
        <circle cx="27" cy="29.8" r="0.9" fill="#713f12"/>
      </svg>`;
    }
    if (pokeId === 'snor') {
      // 卡比獸：深青藍大圓頭＋尖耳＋奶油臉罩＋招牌瞇瞇眼＋小虎牙
      return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
        <path d="M10 18 L9 6 L20 12 Z" fill="#0f766e" stroke="#134e4a" stroke-width="2" stroke-linejoin="round"/>
        <path d="M38 18 L39 6 L28 12 Z" fill="#0f766e" stroke="#134e4a" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="24" cy="26.5" r="15.5" fill="#115e59" stroke="#0f172a" stroke-width="2"/>
        <path d="M12 24 C12 18 17 16 24 20 C31 16 36 18 36 24 C36 33 31 39 24 39 C17 39 12 33 12 24 Z" fill="#fef3c7" stroke="#134e4a" stroke-width="1.4"/>
        <path d="M15.5 25.5 Q18.5 24 21 25.5" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
        <path d="M27 25.5 Q29.5 24 32.5 25.5" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
        <path d="M19 32 Q24 34.5 29 32" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M20.5 32.5 L21.8 30 L23 32.8 M25 32.8 L26.2 30 L27.5 32.5" fill="#fff" stroke="#0f172a" stroke-width="1"/>
      </svg>`;
    }
    // jigg 胖丁
    return `<svg viewBox="0 0 48 48" class="mg-dm-poke-svg" aria-hidden="true">
      <path d="M11 18 L9 6 L19 13 Z" fill="#f9a8d4" stroke="#831843" stroke-width="2" stroke-linejoin="round"/>
      <path d="M37 18 L39 6 L29 13 Z" fill="#f9a8d4" stroke="#831843" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="24" cy="26.5" r="15" fill="#fbcfe8" stroke="#831843" stroke-width="2"/>
      <path d="M22 12 C27 11 29 16 25 18 C22 19 21 16 23 15" fill="#f9a8d4" stroke="#831843" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="17.5" cy="26" r="4" fill="#fff" stroke="#831843" stroke-width="1.4"/>
      <circle cx="17.5" cy="26" r="2.4" fill="#0d9488"/><circle cx="16.7" cy="25" r="0.9" fill="#fff"/>
      <circle cx="30.5" cy="26" r="4" fill="#fff" stroke="#831843" stroke-width="1.4"/>
      <circle cx="30.5" cy="26" r="2.4" fill="#0d9488"/><circle cx="29.7" cy="25" r="0.9" fill="#fff"/>
      <path d="M21.5 32.5 Q24 34.8 26.5 32.5" fill="none" stroke="#831843" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`;
  }

  // The grip of every prop is at (0, 0), so it follows the paw through each pose.
  const curtainProps = {
    手杖: '<path d="M0 33 L0 -12 Q0 -23 7 -21 Q13 -19 8 -13" fill="none" stroke="#57351d" stroke-width="5"/><path d="M0 32 V-12 Q0 -21 7 -20 Q11 -18 8 -14" fill="none" stroke="#e5b665" stroke-width="2"/>',
    花束: '<path d="M-13 -19 L2 8 L12 -21" fill="#dfbd8c"/><path d="M0 4 L-9 -20 M1 3 L5 -26 M2 4 L12 -19" stroke="#496842" stroke-width="2"/><g stroke="#823d42" fill="#f29b90"><circle cx="-10" cy="-20" r="5"/><circle cx="1" cy="-26" r="6"/><circle cx="11" cy="-20" r="5"/></g><path d="M-4 -2 L5 1" stroke="#a52843" stroke-width="3"/>',
    信封: '<g transform="rotate(-12)"><rect x="-6" y="-15" width="27" height="18" rx="1.5" fill="#f8e5b9" stroke="#795948"/><path d="M-5 -14 L7 -4 L20 -14" fill="none" stroke="#a27a58"/><circle cx="7" cy="-4" r="2" fill="#9b3542"/></g>',
    鈴鼓: '<g transform="translate(4 -10) rotate(-18)"><ellipse rx="13" ry="12" fill="#92592e" stroke="#493225" stroke-width="2"/><ellipse cy="-2" rx="11" ry="9" fill="#efd4a4"/><path d="M-10 4 l2 2 M0 8 h3 M9 3 l2 -2" stroke="#fff1bc" stroke-width="3"/></g>',
  };

  const curtainGroupSpots = [
    { x: 81, y: 197, scale: 1.17, hand: -1 },
    { x: 132, y: 215, scale: 1.28, hand: 1 },
    { x: 228, y: 214, scale: 1.28, hand: 1 },
    { x: 279, y: 196, scale: 1.17, hand: -1 },
  ];

  function curtainPortrait({ actor, badge, prop }, act, spot) {
    const fur = ['#f6cc44', '#bc8558', '#e9b747', '#efa5b4'][actor];
    const coat = ['#294d60', '#713c45', '#456454', '#5e4772'][actor];
    const facing = (spot < 2) !== (act === 1) ? 1 : -1;
    const lean = [-7, 11, 18][act] + (actor % 2 ? 3 : -3);
    const stride = [6, -8, 1][act];
    const groupSpot = curtainGroupSpots[spot];
    const hand = act === 1 || (act === 2 && spot === 2) ? -groupSpot.hand : groupSpot.hand;
    const outer = spot === 0 || spot === 3;
    const x = groupSpot.x + (act === 1 && outer ? (spot === 0 ? 11 : -11) : 0);
    const y = groupSpot.y - (act === 1 && outer ? 8 : act === 2 && spot === 1 ? 7 : 0);
    const bowArm = [6, 27, 12, 6][spot];
    const armByAct = [spot % 2 === 0 ? -10 : 8, outer ? -32 : -3, bowArm];
    const arm = armByAct[act] + actor * 3;
    const pin = badge === '星形'
      ? 'M0 -6 L2 -2 L6 -2 L3 1 L4 5 L0 3 L-4 5 L-3 1 L-6 -2 L-2 -2 Z'
      : 'M3 -6 A6 6 0 1 0 5 4 A5.8 5.8 0 0 1 3 -6 Z';
    return `<g transform="translate(${x} ${y}) scale(${groupSpot.scale}) translate(-50 -113)">
      <ellipse cx="49" cy="115" rx="30" ry="4" fill="#201720" opacity=".38"/>
      <g transform="translate(50 113) scale(${facing} 1)">
        <g fill="#4b342f" stroke="#332825" stroke-width="2">
          <ellipse cx="${-12-stride}" cy="-4" rx="9" ry="4"/><ellipse cx="${12+stride}" cy="-3" rx="9" ry="4"/>
        </g>
        <g transform="rotate(${lean} 0 -8)">
          <path d="M-12 -43 Q-22 -37 -25 -22 Q-25 -17 -19 -18 L-8 -31" fill="${coat}" stroke="#3e3030"/>
          <path d="M-13 -47 Q0 -54 14 -46 L22 -10 Q1 -3 -21 -10 Z" fill="${coat}" stroke="#34292c" stroke-width="2"/>
          <path d="M-12 -46 L-2 -26 L3 -44 L11 -45 L2 -20 L0 -9" fill="none" stroke="#c5a16c" stroke-width="2"/>
          <path class="curtain-pin" transform="translate(${act === 0 ? -9 : -9 * hand} -32)" d="${pin}" fill="#ffe9a3" stroke="#77532e" stroke-width=".8"/>
          <g transform="translate(-34 -105) rotate(${[-4,-11,10][act]} 34 55) scale(1.4)">${renderDormPokeSvg(curtainHeads[actor]).replace('<svg ', '<svg width="48" height="48" ')}</g>
          <g transform="translate(${11 * hand} -39) scale(${hand} 1) rotate(${arm})">
            <path d="M-3 -2 Q5 -7 12 -2 L18 4 L13 11 Q4 9 -2 5 Z" fill="${coat}" stroke="#443035"/>
            <g class="curtain-held-prop" transform="translate(17 6)">${curtainProps[prop]}<ellipse cx="-1" cy="1" rx="4.5" ry="3.8" fill="${fur}" stroke="#795542"/></g>
          </g>
        </g>
      </g></g>`;
  }

  function renderCurtainCall(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({}));
    if (ui.variant !== st.variantId) Object.assign(ui, { variant: st.variantId, act: 0, spot: null, route: [-1, -1, -1] });
    if (isSolved && st.verifiedRoute) ui.route = [...st.verifiedRoute];
    const acts = ['第一幕', '第二幕', '第三幕'];
    const locked = !isOwner || isSolved;
    const celebrate = isSolved && feedback?.type === 'ok' && !ui.celebrated;
    ui.celebrated = isSolved;
    container.innerHTML = `<div class="mg-apparatus curtain-game">
      <div class="mg-top-bar"><span class="mg-app-title">百變怪的謝幕照</span>${tutBtnHtml()}</div>
      <div class="curtain-nav"><button type="button" data-prev aria-label="上一幕">‹</button>
        <strong data-caption aria-live="polite"></strong><button type="button" data-next aria-label="下一幕">›</button></div>
      <div class="curtain-viewport ${celebrate ? 'is-celebrating' : ''}">
      <div class="curtain-reel" tabindex="0" aria-label="三幕劇照，可左右滑動">
        ${st.scenes.map((scene, act) => `<section class="curtain-photo" aria-label="${acts[act]}">
          <div class="curtain-shot"><svg class="curtain-group-art" viewBox="0 0 360 240" aria-hidden="true">
            ${[3, 0, 2, 1].map(spot => curtainPortrait(scene[spot], act, spot)).join('')}
          </svg><div class="curtain-cast">${scene.map((player, spot) => `<button type="button" data-spot="${spot}" aria-label="${acts[act]}第 ${spot+1} 位，${esc(st.cast[player.actor])}，${player.badge}徽章，${player.prop}"></button>`).join('')}</div></div></section>`).join('')}
      </div>
      <div class="curtain-photo-tools">
        <button type="button" class="btn btn-ghost btn-xs" data-wide>看全景</button>
        <button type="button" class="btn btn-primary btn-xs" data-record ${locked ? 'disabled' : ''}></button>
      </div></div>
      <div class="curtain-route" role="group" aria-label="三幕指認紀錄">${acts.map((label, act) => `<button type="button" data-act="${act}" aria-pressed="false">
        <span>${label}</span><strong></strong>
      </button>`).join('')}</div>
      <div class="mg-msg-slot ${feedback?.type || 'whisper'}" role="status">${esc(feedback?.text || '點演員放大，核對後在劇照上記錄指認。')}</div>
      <button type="button" class="btn btn-primary" data-submit>提交三幕指認</button></div>`;
    const reel = container.querySelector('.curtain-reel');
    const prev = container.querySelector('[data-prev]');
    const next = container.querySelector('[data-next]');
    const wide = container.querySelector('[data-wide]');
    const record = container.querySelector('[data-record]');
    const submit = container.querySelector('[data-submit]');
    const choices = [...container.querySelectorAll('[data-act]')];
    const viewport = container.querySelector('.curtain-viewport');
    function update() {
      container.querySelector('[data-caption]').textContent = acts[ui.act] + '　' + (ui.act + 1) + ' / 3';
      prev.disabled = ui.act === 0;
      next.disabled = ui.act === 2;
      wide.hidden = ui.spot === null;
      record.hidden = ui.spot === null || locked;
      if (ui.spot !== null) record.textContent = `指認 ${st.cast[st.scenes[ui.act][ui.spot].actor]}`;
      submit.disabled = locked || ui.route.includes(-1);
      choices.forEach((button, act) => {
        button.setAttribute('aria-pressed', String(ui.act === act));
        button.classList.toggle('marked', ui.route[act] !== -1);
        button.querySelector('strong').textContent = st.cast[ui.route[act]] || '待指認';
      });
    }
    function zoom(spot) {
      ui.spot = spot;
      reel.classList.toggle('zoomed', spot !== null);
      reel.querySelectorAll('[data-spot]').forEach(button => {
        button.tabIndex = spot === null || Number(button.dataset.spot) === spot ? 0 : -1;
      });
      const center = curtainGroupSpots[spot ?? 0].x / 3.6;
      reel.style.setProperty('--shot-origin', `${Math.max(0, Math.min(100, (2.4 * center - 50) / 1.4))}%`);
      update();
    }
    function go(act) {
      if (act !== ui.act) zoom(null);
      ui.act = Math.max(0, Math.min(2, act));
      reel.scrollLeft = reel.clientWidth * ui.act;
      update();
    }
    zoom(ui.spot);
    go(ui.act);
    prev.onclick = () => go(ui.act - 1);
    next.onclick = () => go(ui.act + 1);
    reel.onscroll = () => {
      if (!reel.clientWidth) return;
      const act = Math.max(0, Math.min(2, Math.round(reel.scrollLeft / reel.clientWidth)));
      if (act !== ui.act) {
        ui.act = act;
        zoom(null);
      }
      update();
    };
    reel.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      go(ui.act + (e.key === 'ArrowRight' ? 1 : -1));
    };
    reel.onclick = e => {
      const button = e.target.closest('[data-spot]');
      if (button) zoom(ui.spot === null ? Number(button.dataset.spot) : null);
    };
    wide.onclick = () => zoom(null);
    record.onclick = () => {
      if (ui.spot === null || locked) return;
      ui.route[ui.act] = st.scenes[ui.act][ui.spot].actor;
      playSfx('curtain-shutter');
      viewport.classList.remove('is-recording');
      void viewport.offsetWidth;
      viewport.classList.add('is-recording');
      zoom(null);
      choices[ui.act].focus();
    };
    choices.forEach((button, act) => { button.onclick = () => go(act); });
    submit.onclick = () => onAction('submit', { route: [...ui.route] });
    if (celebrate) playStageClearSfx();
  }

  function renderBackpack(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const disabled = !isOwner || isSolved;
    const ui = getUiState(card.code, () => ({}));
    const round = `${st.variantId}:${st.attempts}`;
    if (ui.round !== round) Object.assign(ui, { round, id: null, turns: {} });

    const board = Array(25).fill(null);
    for (const item of st.items) {
      const p = st.placements[item.id];
      if (!p) continue;
      for (const [r, c] of item.turns[p.turn]) {
        board[(p.r + r) * 5 + p.c + c] = { item, icon: r === item.turns[p.turn][0][0] && c === item.turns[p.turn][0][1] };
      }
    }
    const selected = st.items.find((item) => item.id === ui.id);
    const placed = selected && st.placements[selected.id];
    const turnFor = (item) => ui.turns[item.id] ?? st.placements[item.id]?.turn ?? 0;
    const gear = (item) => {
      const cells = item.turns[turnFor(item)];
      const width = Math.max(...cells.map(([, c]) => c)) + 1;
      const height = Math.max(...cells.map(([r]) => r)) + 1;
      return `<svg class="mg-pack-shape" aria-hidden="true" viewBox="0 0 ${width * 16} ${height * 16}">
        ${cells.map(([r, c]) => `<rect x="${c * 16}" y="${r * 16}" width="16" height="16" rx="2"/>`).join('')}
      </svg>`;
    };
    const count = Object.keys(st.placements).length;
    container.innerHTML = `<div class="mg-apparatus mg-pack ${isSolved && feedback?.type === 'ok' ? 'mg-pack-win' : ''}">
      <div class="mg-top-bar">
        <span class="mg-app-title">🎒 探險背包</span>
        ${tutBtnHtml()}
      </div>
      <div class="mg-pack-meters">${selected ? `<b class="mk-bag-selection">${selected.label} · ${turnFor(selected) * 90}°</b>` : ''}
        <span class="mg-led-pill lit">已裝 ${count} / ${st.items.length}</span>
        <span class="mg-led-pill">剩餘驗證 ${st.maxRetries - st.retriesUsed} / ${st.maxRetries}</span>
      </div>
      <div class="mg-pack-workspace">
        <div class="mg-pack-case">
          <div class="mg-pack-board" aria-label="背包 5×5 盤面">
            ${board.map((cell, index) => {
              const coord = `${'ABCDE'[index % 5]}${Math.floor(index / 5) + 1}`;
              return `<button type="button" class="mg-pack-cell ${cell ? `gear-${cell.item.id}` : ''}"
                data-cell="${index}" ${cell ? `data-gear="${cell.item.id}"` : ''}
                aria-label="${coord} ${cell?.item.label || '空格'}" ${disabled ? 'disabled' : ''}>${cell?.icon ? cell.item.icon : ''}</button>`;
            }).join('')}
          </div>
        </div>
        <div class="mg-pack-tray" aria-label="探險裝備">
          ${st.items.map((item) => `<button type="button" class="mg-pack-gear gear-${item.id}"
            data-gear="${item.id}" data-packed="${!!st.placements[item.id]}" aria-pressed="${item === selected}" ${disabled ? 'disabled' : ''}>
            <span class="mg-pack-preview">${gear(item)}</span><span>${item.label}</span>
            ${st.placements[item.id] ? '<small>已裝入</small>' : ''}
          </button>`).join('')}
        </div>
      </div>
      <div class="mg-msg-slot mg-pack-status ${feedback?.type || 'whisper'}" role="status">${esc(feedback?.text || (selected ? `已選取 ${selected.label}` : '拖曳裝備，或選取裝備後點定位格。'))}</div>
      <div class="mg-pack-controls">
        <button type="button" class="btn btn-sm" data-pack-action="rotate" ${disabled || !selected ? 'disabled' : ''}>↻ 旋轉 90°</button>
        <button type="button" class="btn btn-sm" data-pack-action="remove" ${disabled || !placed ? 'disabled' : ''}>取出裝備</button>
        <button type="button" class="btn btn-ghost btn-sm" data-pack-action="clear" ${disabled || !count ? 'disabled' : ''}>清空背包</button>
        <button type="button" class="btn btn-primary btn-sm" data-pack-action="submit" ${disabled || count !== st.items.length ? 'disabled' : ''}>拉上拉鍊</button>
      </div>
    </div>`;
    if (disabled) return;

    const root = container.firstElementChild;
    const grid = root.querySelector('.mg-pack-board');
    const status = root.querySelector('.mg-pack-status');
    bindCooldownButton(card.code, root.querySelector('[data-pack-action="submit"]'), '拉上拉鍊', count !== st.items.length);
    const redraw = () => renderBackpack(container, card, st, isOwner, isSolved, onAction);
    const select = (id) => {
      ui.id = id;
      playSfx('step');
      redraw();
    };
    const fits = (item, r, c, turn) => item.turns[turn].every(([y, x]) => {
      const row = r + y;
      const col = c + x;
      if (row < 0 || col < 0 || row >= 5 || col >= 5) return false;
      const occupant = board[row * 5 + col];
      return !occupant || occupant.item.id === item.id;
    });
    const place = (item, r, c, turn) => {
      if (!fits(item, r, c, turn)) {
        status.className = 'mg-msg-slot mg-pack-status err';
        status.textContent = '放不下，試試旋轉或換位置。';
        grid.classList.remove('mg-pack-bump');
        void grid.offsetWidth;
        grid.classList.add('mg-pack-bump');
        playSfx('wrong');
        return;
      }
      delete ui.turns[item.id];
      ui.id = item.id;
      playSfx('gate-click');
      onAction('place', { id: item.id, r, c, turn });
    };
    root.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const { cell, gear: id, packAction } = button.dataset;
      if (cell !== undefined) {
        if (selected) place(selected, Math.floor(Number(cell) / 5), Number(cell) % 5, turnFor(selected));
        else if (id) select(id);
      } else if (id) {
        select(id);
      } else if (packAction === 'rotate') {
        const turn = (turnFor(selected) + 1) % 4;
        if (placed) place(selected, placed.r, placed.c, turn);
        else {
          ui.turns[selected.id] = turn;
          playSfx('gate-click');
          redraw();
        }
      } else if (packAction === 'remove') {
        ui.turns[selected.id] = placed.turn;
        onAction('remove', { id: selected.id });
      } else if (packAction === 'clear') {
        Object.assign(ui, { id: null, turns: {} });
        onAction('clear', {});
      } else if (packAction === 'submit') {
        onAction('submit', {});
      }
    };

    root.onpointerdown = (event) => {
      const source = event.target.closest('button[data-gear]');
      if (!source || !event.isPrimary || event.button !== 0) return;
      const item = st.items.find(({ id }) => id === source.dataset.gear);
      const turn = turnFor(item);
      const origin = st.placements[item.id];
      const index = source.dataset.cell === undefined ? null : Number(source.dataset.cell);
      const grabRow = index === null ? 0 : Math.floor(index / 5) - origin.r;
      const grabCol = index === null ? 0 : index % 5 - origin.c;
      const { clientX: startX, clientY: startY, pointerId } = event;
      const lift = event.pointerType === 'touch' ? 44 : 0;
      source.setPointerCapture(pointerId);
      let ghost;
      const target = (e) => {
        const rect = grid.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - lift - rect.top;
        if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
        return {
          r: Math.floor(y / (rect.height / 5)) - grabRow,
          c: Math.floor(x / (rect.width / 5)) - grabCol,
        };
      };
      const highlight = (position) => {
        const cells = position && fits(item, position.r, position.c, turn)
          ? new Set(item.turns[turn].map(([r, c]) => (position.r + r) * 5 + position.c + c))
          : new Set();
        [...grid.children].forEach((cell, i) => cell.classList.toggle('mg-pack-drop', cells.has(i)));
      };
      source.onpointermove = (e) => {
        if (e.pointerId !== pointerId) return;
        if (!ghost && Math.hypot(e.clientX - startX, e.clientY - startY) < 8) return;
        const rect = grid.getBoundingClientRect();
        const cellWidth = rect.width / 5;
        const cellHeight = rect.height / 5;
        if (!ghost) {
          ghost = document.createElement('div');
          ghost.className = `mg-pack-ghost gear-${item.id}`;
          ghost.innerHTML = gear(item);
          ghost.firstElementChild.setAttribute('preserveAspectRatio', 'none');
          root.append(ghost);
          playSfx('step');
        }
        const { width, height } = ghost.firstElementChild.viewBox.baseVal;
        ghost.style.width = `${cellWidth * width / 16}px`;
        ghost.style.height = `${cellHeight * height / 16}px`;
        ghost.style.left = `${e.clientX - (grabCol + 0.5) * cellWidth}px`;
        ghost.style.top = `${e.clientY - lift - (grabRow + 0.5) * cellHeight}px`;
        highlight(target(e));
      };
      const finish = (e) => {
        if (e.pointerId !== pointerId) return;
        source.onpointermove = source.onpointerup = source.onpointercancel = source.onlostpointercapture = null;
        if (!ghost) return;
        ghost.remove();
        highlight(null);
        if (e.type !== 'pointerup') return;
        const ignoreDragClick = (click) => click.stopPropagation();
        source.addEventListener('click', ignoreDragClick, { once: true });
        setTimeout(() => source.removeEventListener('click', ignoreDragClick), 0);
        const position = target(e);
        if (position) place(item, position.r, position.c, turn);
        else if (origin) onAction('remove', { id: item.id });
      };
      source.onpointerup = source.onpointercancel = source.onlostpointercapture = finish;
    };
  }

  function renderDormAssign(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const rooms = Array.isArray(st.rooms) && st.rooms.length === 8 ? st.rooms : [null, null, null, null, null, null, null, null];
    const placedCount = rooms.filter(Boolean).length;
    const disabled = !isOwner || isSolved;
    const maxR = typeof st.maxRetries === 'number' ? st.maxRetries : 2;
    const retriesLeft = Math.max(0, maxR - (st.retriesUsed || 0));

    const ui = getUiState(card.code, () => ({
      selectedPoke: null,
      variantId: st.variantId,
      attempts: st.attempts || 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
      ui.selectedPoke = null;
    }

    const lifeDotsHtml = Array.from({ length: maxR }, (_, i) => {
      const alive = i < retriesLeft;
      return `<span class="mg-life-dot ${alive ? 'on' : 'off'}"></span>`;
    }).join('');

    const buildRoomHtml = (rMeta) => {
      const occupantId = rooms[rMeta.idx];
      const occMeta = occupantId ? DORM_POKES_META.find((p) => p.id === occupantId) : null;
      const isSelected = occupantId && ui.selectedPoke === occupantId;
      return `
        <div class="mg-dm-room theme-${rMeta.theme} ${occMeta ? 'occupied' : 'empty'} ${isSelected ? 'selected' : ''} ${isSolved ? 'celebrate' : ''}" data-dm-room="${rMeta.idx}">
          <div class="mg-dm-room-plate">
            <span class="mg-dm-room-icon">${rMeta.icon}</span>
            <span class="mg-dm-room-name">${rMeta.name}</span>
          </div>
          <div class="mg-dm-room-body">
            ${
              occMeta
                ? `<div class="mg-dm-occupant" data-dm-poke="${occMeta.id}" data-dm-from-room="${rMeta.idx}" style="--dm-bg:${occMeta.bg};--dm-ring:${occMeta.ring};">
                    ${renderDormPokeSvg(occMeta.id)}
                    <span class="mg-dm-poke-label">${occMeta.name}</span>
                  </div>`
                : `<span class="mg-dm-empty-hint">${rMeta.num}</span>`
            }
          </div>
        </div>
      `;
    };

    const trayHtml = DORM_POKES_META.map((p) => {
      const placedRoom = rooms.indexOf(p.id);
      const isPlaced = placedRoom >= 0;
      const isSelected = ui.selectedPoke === p.id;
      return `
        <div class="mg-dm-tray-slot ${isPlaced ? 'is-placed' : ''} ${isSelected ? 'selected' : ''}" data-dm-tray="${p.id}">
          <div class="mg-dm-token" data-dm-poke="${p.id}" data-dm-from-room="-1" style="--dm-bg:${p.bg};--dm-ring:${p.ring};">
            ${renderDormPokeSvg(p.id)}
            <span class="mg-dm-poke-label">${p.name}</span>
          </div>
        </div>
      `;
    }).join('');

    const defaultWhisper = isSolved
      ? '🏠 點名成功！8 隻寶可夢都住進最滿意的房間了！'
      : ui.selectedPoke
        ? `已選中「${DORM_POKES_META.find((p) => p.id === ui.selectedPoke)?.name || ''}」，請點選目標房間入住（再點原房可移回）`
        : '拖曳或輕點下方寶可夢安排進房間，排滿 8 間後點擊底部敲門點名';

    container.innerHTML = `
      <div class="mg-apparatus mg-dm-lodge">
        <div class="mg-dm-hud">
          <span class="mg-dm-tag">🏠 入住 <strong>${placedCount}/8</strong></span>
          <span class="mg-life-pill">🚪 點名機會 ${retriesLeft}/${maxR} ${lifeDotsHtml}</span>
          ${tutBtnHtml()}
        </div>

        <div class="mg-dm-house ${isSolved ? 'solved' : ''} ${feedback?.type === 'err' ? 'knock-shake' : ''}">
          <div class="mg-dm-roof">
            <span class="mg-dm-roof-title">🏡 精靈雙層宿舍（2×4）</span>
            <button type="button" class="mg-inline-clear-btn mg-dm-clear-btn" id="mg-dm-clear" ${disabled || placedCount === 0 ? 'disabled' : ''}>↺ 清空房間</button>
          </div>
          <div class="mg-dm-floor-row">
            <div class="mg-dm-floor-badge">2F</div>
            <div class="mg-dm-floor-grid">
              ${DORM_ROOMS_META.slice(0, 4).map(buildRoomHtml).join('')}
            </div>
          </div>
          <div class="mg-dm-floor-row">
            <div class="mg-dm-floor-badge">1F</div>
            <div class="mg-dm-floor-grid">
              ${DORM_ROOMS_META.slice(4, 8).map(buildRoomHtml).join('')}
            </div>
          </div>
        </div>

        <div class="mg-dm-tray-wrap">
          <div class="mg-dm-tray-title">${ui.selectedPoke ? '↑　選一間房' : '候宿大廳'}</div>
          <div class="mg-dm-tray-grid">${trayHtml}</div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>${esc(defaultWhisper)}</span></div>`
        }

        ${
          !isSolved
            ? `<div class="mg-dm-foot">
                <button type="button" class="mg-key-amber mg-dm-submit-btn" id="mg-dm-submit" ${disabled || placedCount < 8 ? 'disabled' : ''}>🛎️ 敲門點名驗證</button>
              </div>`
            : ''
        }
      </div>`;

    if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;

    const getRoomAtPoint = (x, y) => {
      const els = document.elementsFromPoint(x, y);
      for (const el of els) {
        const roomEl = el.closest && el.closest('[data-dm-room]');
        if (roomEl && container.contains(roomEl)) return roomEl;
      }
      return null;
    };

    const clearHover = () => {
      container.querySelectorAll('.mg-dm-room.drop-hover').forEach((el) => el.classList.remove('drop-hover'));
    };

    // 真拖放 + 輕點雙軌（支援候宿區與已入住房間）
    container.querySelectorAll('[data-dm-poke]').forEach((tokEl) => {
      const pokeId = tokEl.dataset.dmPoke;
      const fromRoom = Number(tokEl.dataset.dmFromRoom);
      if (fromRoom === -1 && rooms.includes(pokeId)) return;

      tokEl.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const isTouch = e.pointerType === 'touch';
        let dragging = false;
        let ghost = null;
        let activeRoomEl = null;

        const moveHandler = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!dragging && Math.hypot(dx, dy) >= 8) {
            dragging = true;
            const meta = DORM_POKES_META.find((p) => p.id === pokeId);
            ghost = document.createElement('div');
            ghost.className = 'mg-dm-drag-ghost';
            ghost.style.setProperty('--dm-bg', meta?.bg || '#fff');
            ghost.style.setProperty('--dm-ring', meta?.ring || '#d97706');
            ghost.innerHTML = `${renderDormPokeSvg(pokeId)}<span>${meta?.name || ''}</span>`;
            document.body.appendChild(ghost);
            tokEl.classList.add('is-dragging');
          }
          if (dragging && ghost) {
            const offsetY = isTouch ? -44 : -10;
            ghost.style.left = `${ev.clientX}px`;
            ghost.style.top = `${ev.clientY + offsetY}px`;
            clearHover();
            activeRoomEl = getRoomAtPoint(ev.clientX, ev.clientY + (isTouch ? -24 : 0));
            if (activeRoomEl) activeRoomEl.classList.add('drop-hover');
          }
        };

        const upHandler = (ev) => {
          if (ev && ev.pointerId !== e.pointerId) return;
          activeDrags.delete(upHandler);
          window.removeEventListener('pointermove', moveHandler);
          window.removeEventListener('pointerup', upHandler);
          window.removeEventListener('pointercancel', upHandler);
          clearHover();
          tokEl.classList.remove('is-dragging');
          if (ghost) ghost.remove();
          if (!ev || ev.type === 'pointercancel') return;

          if (dragging) {
            const dropRoomEl = getRoomAtPoint(ev.clientX, ev.clientY + (isTouch ? -24 : 0));
            if (dropRoomEl) {
              const targetIdx = Number(dropRoomEl.dataset.dmRoom);
              if (targetIdx !== fromRoom) {
                ui.selectedPoke = null;
                playSfx('pop');
                onAction('place', { pokeId, roomIdx: targetIdx });
              }
            } else if (fromRoom >= 0) {
              // 拖到房間外 → 退回候宿區
              ui.selectedPoke = null;
              playSfx('pop');
              onAction('remove', { roomIdx: fromRoom });
            }
            return;
          }

          // 輕點雙軌（移動 < 8px）
          if (ui.selectedPoke === pokeId) {
            ui.selectedPoke = null;
            if (fromRoom >= 0) {
              playSfx('pop');
              onAction('remove', { roomIdx: fromRoom });
            } else {
              renderDormAssign(container, card, st, isOwner, isSolved, onAction, null);
            }
            return;
          }
          if (ui.selectedPoke && fromRoom >= 0) {
            const movingPoke = ui.selectedPoke;
            ui.selectedPoke = null;
            playSfx('pop');
            onAction('place', { pokeId: movingPoke, roomIdx: fromRoom });
            return;
          }
          ui.selectedPoke = pokeId;
          playSfx('pop');
          renderDormAssign(container, card, st, isOwner, isSolved, onAction, null);
        };

        activeDrags.set(upHandler, container);
        window.addEventListener('pointermove', moveHandler);
        window.addEventListener('pointerup', upHandler);
        window.addEventListener('pointercancel', upHandler);
      });
    });

    // 點擊空房間放入已選中的寶可夢
    container.querySelectorAll('[data-dm-room]').forEach((roomEl) => {
      roomEl.addEventListener('click', (e) => {
        if (e.target.closest('[data-dm-poke]')) return;
        const targetIdx = Number(roomEl.dataset.dmRoom);
        if (ui.selectedPoke) {
          const movingPoke = ui.selectedPoke;
          ui.selectedPoke = null;
          playSfx('pop');
          onAction('place', { pokeId: movingPoke, roomIdx: targetIdx });
        }
      });
    });

    const clearBtn = container.querySelector('#mg-dm-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.selectedPoke = null;
        playSfx('pop');
        onAction('clear', {});
      });
    }

    const submitBtn = container.querySelector('#mg-dm-submit');
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        ui.selectedPoke = null;
        playSfx('pop');
        onAction('submit', {});
      });
    }
  }

  const BRIDGE_TYPES = ['EW', 'NS', 'EN', 'NW', 'ES', 'SW'];

  function renderBridgeTypeSvg(bType, sizeClass = '') {
    if (!bType) return `<span class="mg-bp-unmarked">？</span>`;
    const dirs = { N: [24, 0], S: [24, 48], W: [0, 24], E: [48, 24] };
    const p1 = dirs[bType[0]];
    const p2 = dirs[bType[1]];
    // 繪製實木橋：深棕木底＋暖木板＋兩側護欄邊緣＋木紋節點
    return `<svg viewBox="0 0 48 48" class="mg-bp-bridge-svg ${sizeClass}">
      <path d="M${p1[0]} ${p1[1]} L24 24 L${p2[0]} ${p2[1]}" fill="none" stroke="#451a03" stroke-width="22" stroke-linecap="butt" stroke-linejoin="round"/>
      <path d="M${p1[0]} ${p1[1]} L24 24 L${p2[0]} ${p2[1]}" fill="none" stroke="#b45309" stroke-width="16" stroke-linecap="butt" stroke-linejoin="round"/>
      <path d="M${p1[0]} ${p1[1]} L24 24 L${p2[0]} ${p2[1]}" fill="none" stroke="#d97706" stroke-width="11" stroke-dasharray="4 3" stroke-linecap="butt" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="5" fill="#92400e" stroke="#fde68a" stroke-width="1.2" opacity="0.85"/>
    </svg>`;
  }

  function renderBoulderSvg() {
    return `<svg viewBox="0 0 48 48" class="mg-bp-obs-svg" aria-label="巨岩障礙物">
      <ellipse cx="24" cy="39" rx="17" ry="5" fill="rgba(2,6,23,0.55)"/>
      <path d="M8 36 L11 19 L21 11 L35 14 L41 27 L38 37 Z" fill="#475569" stroke="#1e293b" stroke-width="2" stroke-linejoin="round"/>
      <path d="M12 20 L21 12 L34 15 L28 24 L16 25 Z" fill="#64748b"/>
      <path d="M14 17 Q20 12 27 14 Q23 19 16 20 Z" fill="#4d7c0f" opacity="0.85"/>
      <path d="M29 29 Q35 26 38 32 Q33 35 29 33 Z" fill="#3f6212" opacity="0.8"/>
    </svg>`;
  }

  function renderGateSvg(isStart) {
    if (isStart) {
      return `<svg viewBox="0 0 48 48" class="mg-bp-gate-svg" aria-label="入口">
        <rect x="7" y="12" width="34" height="28" rx="6" fill="#0f766e" stroke="#5eead4" stroke-width="2"/>
        <path d="M13 38 L13 21 Q24 14 35 21 L35 38" fill="#134e4a" stroke="#99f6e4" stroke-width="1.5"/>
        <text x="24" y="30" text-anchor="middle" font-size="11.5" font-weight="900" fill="#f0fdfa">入口</text>
      </svg>`;
    }
    return `<svg viewBox="0 0 48 48" class="mg-bp-gate-svg" aria-label="出口">
      <rect x="7" y="10" width="34" height="30" rx="6" fill="#92400e" stroke="#fde047" stroke-width="2"/>
      <path d="M13 38 L13 19 Q24 12 35 19 L35 38" fill="#451a03" stroke="#fef08a" stroke-width="1.5"/>
      <text x="24" y="29" text-anchor="middle" font-size="11.5" font-weight="900" fill="#fef9c3">出口</text>
    </svg>`;
  }

  function renderBridgePath(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({
      path: [[...st.start]],
      marks: { b1: null, b2: null },
      selectedPiece: null,
      variantId: st.variantId,
      attempts: st.attempts || 0,
    }));
    if (ui.variantId !== st.variantId || ui.attempts !== (st.attempts || 0)) {
      ui.path = [[...st.start]];
      ui.marks = { b1: null, b2: null };
      ui.selectedPiece = null;
      ui.variantId = st.variantId;
      ui.attempts = st.attempts || 0;
    }

    const disabled = !isOwner || isSolved;
    const obsSet = new Set((st.obs || []).map(([r, c]) => `${r},${c}`));
    const totalFree = 36 - obsSet.size;
    const pathMap = new Map(ui.path.map(([r, c], i) => [`${r},${c}`, i]));
    const isEnd = (r, c) => r === st.end[0] && c === st.end[1];
    const isStart = (r, c) => r === st.start[0] && c === st.start[1];
    const isB1 = (r, c) => r === st.b1Pos[0] && c === st.b1Pos[1];
    const isB2 = (r, c) => r === st.b2Pos[0] && c === st.b2Pos[1];

    let cellsHtml = '';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const k = `${r},${c}`;
        const isObs = obsSet.has(k);
        const pIdx = pathMap.has(k) ? pathMap.get(k) : -1;
        const visited = pIdx >= 0;
        const isHead = pIdx === ui.path.length - 1;
        const bTag = isB1(r, c) ? 'b1' : isB2(r, c) ? 'b2' : null;
        let inner = '';
        if (isObs) inner = renderBoulderSvg();
        else if (isStart(r, c)) inner = renderGateSvg(true);
        else if (isEnd(r, c)) inner = renderGateSvg(false);
        else if (bTag) {
          inner = `<span class="mg-bp-pier-num">${bTag === 'b1' ? '①' : '②'}</span>${renderBridgeTypeSvg(ui.marks[bTag])}`;
        }

        const dropAttr = bTag ? `data-bp-drop="${bTag}"` : '';
        cellsHtml += `<div class="mg-bp-cell ${isObs ? 'obs' : ''} ${visited ? 'visited' : ''} ${isHead ? 'head' : ''} ${bTag ? 'pier' : ''}" data-bp-r="${r}" data-bp-c="${c}" ${dropAttr}>${inner}</div>`;
      }
    }

    // SVG 路徑連線（座標為 0..600，每格中心 50 + idx*100）
    const pts = ui.path.map(([r, c]) => `${c * 100 + 50},${r * 100 + 50}`).join(' ');
    const pathD = ui.path
      .map(([r, c], i) => `${i === 0 ? 'M' : 'L'}${c * 100 + 50},${r * 100 + 50}`)
      .join(' ');
    const pathSvg =
      ui.path.length > 1
        ? `<svg class="mg-bp-line-svg" viewBox="0 0 600 600" preserveAspectRatio="none">
             <polyline points="${pts}" fill="none" stroke="${isSolved ? '#34d399' : '#fde047'}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>
             ${
               isSolved
                 ? `<path d="${pathD}" fill="none" stroke="#fef9c3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="mg-bp-win-glow"/>
                    <circle r="18" fill="#fef08a" stroke="#10b981" stroke-width="5">
                      <animateMotion dur="1.05s" repeatCount="1" fill="freeze" path="${pathD}"/>
                    </circle>`
                 : ''
             }
           </svg>`
        : '';

    const trayHtml = BRIDGE_TYPES.map((bt) => {
      const isSel = ui.selectedPiece === bt;
      return `<div class="mg-bp-piece ${isSel ? 'selected' : ''}" data-bp-piece="${bt}" title="拖曳至 ① 或 ② 橋墩">
        ${renderBridgeTypeSvg(bt, 'tray')}
      </div>`;
    }).join('');

    const hintText = ui.selectedPiece
      ? '已拿起木橋拼圖，請點擊棋盤上的 ① 或 ② 橋墩放置'
      : '從「入口」拖曳或點擊相鄰格連至「出口」，可拖下方木橋至 ①、② 標記';

    container.innerHTML = `
      <div class="mg-apparatus mg-bp-app">
        <div class="mg-top-bar">
          <span class="mg-app-title">🌉 豆子埔溪渡橋記</span>
          <div class="mg-top-right">
            ${retryDotsHtml(st)}
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-bp-stage-wrap">
          <div class="mg-bp-stage-head">
            <span class="mg-bp-count">河道 ${ui.path.length} / ${totalFree} <progress max="${totalFree}" value="${ui.path.length}"></progress></span>
            <button type="button" class="mg-inline-clear-btn" id="mg-bp-clear" ${disabled || ui.path.length <= 1 ? 'disabled' : ''}>🧹 清空路線</button>
          </div>
          <div class="mg-bp-board-box mg-bp-water-flow">
            <div class="mg-bp-grid" id="mg-bp-grid">${cellsHtml}${pathSvg}</div>
          </div>
        </div>

        <div class="mg-bp-tray-wrap">
          <div class="mg-bp-tray-head">
            <span>🪵 木橋 → ① ②</span>
            <button type="button" class="mg-inline-clear-btn" id="mg-bp-clear-marks" ${disabled || (!ui.marks.b1 && !ui.marks.b2) ? 'disabled' : ''}>清除橋標</button>
          </div>
          <div class="mg-bp-tray">${trayHtml}</div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''} ${feedback.type === 'err' ? 'shake' : ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>${esc(hintText)}</span></div>`
        }

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-amber" id="mg-bp-submit">✨ 確認渡橋路線</button>
        </div>
      </div>`;

    // 綁定 6 塊木橋拼圖拖曳＋輕點
    container.querySelectorAll('[data-bp-piece]').forEach((pieceEl) => {
      const bt = pieceEl.dataset.bpPiece;
      bindDragAndTap(pieceEl, {
        disabled,
        dropSelector: '[data-bp-drop]',
        onTap: () => {
          ui.selectedPiece = ui.selectedPiece === bt ? null : bt;
          playSfx('pop');
          renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
        },
        onDrop: (target) => {
          const bKey = target.dataset.bpDrop;
          ui.marks[bKey] = bt;
          ui.selectedPiece = null;
          playSfx('coin');
          renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
        },
      });
    });

    const tryStepTo = (r, c, isDrag) => {
      if (disabled || obsSet.has(`${r},${c}`)) return false;
      const head = ui.path[ui.path.length - 1];
      if (head[0] === r && head[1] === c) return false;
      const existingIdx = ui.path.findIndex(([pr, pc]) => pr === r && pc === c);
      if (existingIdx >= 0) {
        if (isDrag && existingIdx === ui.path.length - 2) {
          ui.path.pop();
          playSfx('pop');
          return true;
        }
        if (!isDrag) {
          ui.path = ui.path.slice(0, existingIdx + 1);
          playSfx('pop');
          return true;
        }
        return false;
      }
      if (Math.abs(r - head[0]) + Math.abs(c - head[1]) === 1) {
        ui.path.push([r, c]);
        playSfx('step');
        return true;
      }
      return false;
    };

    const gridEl = container.querySelector('#mg-bp-grid');
    if (gridEl && !disabled) {
      let dragging = false;
      let moved = false;
      gridEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const cell = e.target.closest('[data-bp-r]');
        if (!cell) return;
        e.preventDefault();
        dragging = true;
        moved = false;
        const r = Number(cell.dataset.bpR);
        const c = Number(cell.dataset.bpC);
        const onMove = (ev) => {
          if (!dragging || ev.pointerId !== e.pointerId) return;
          const elAt = document.elementFromPoint(ev.clientX, ev.clientY);
          const overCell = elAt && elAt.closest('[data-bp-r]');
          if (!overCell) return;
          const nr = Number(overCell.dataset.bpR);
          const nc = Number(overCell.dataset.bpC);
          if (tryStepTo(nr, nc, true)) {
            moved = true;
            renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
          }
        };
        const onUp = ev => {
          if (ev && ev.pointerId !== e.pointerId) return;
          activeDrags.delete(onUp);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (ev && ev.type !== 'pointercancel' && dragging && !moved) {
            const bDrop = cell.dataset.bpDrop;
            if (ui.selectedPiece && bDrop) {
              ui.marks[bDrop] = ui.selectedPiece;
              ui.selectedPiece = null;
              playSfx('coin');
              renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
            } else if (tryStepTo(r, c, false)) {
              renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
            }
          }
          dragging = false;
        };
        activeDrags.set(onUp, container);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    }

    const clearMarksBtn = container.querySelector('#mg-bp-clear-marks');
    if (clearMarksBtn) {
      clearMarksBtn.addEventListener('click', () => {
        ui.marks = { b1: null, b2: null };
        ui.selectedPiece = null;
        playSfx('pop');
        renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
      });
    }

    const clearBtn = container.querySelector('#mg-bp-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        ui.path = [[...st.start]];
        playSfx('pop');
        renderBridgePath(container, card, st, isOwner, isSolved, onAction, null);
      });
    }

    const submitBtn = container.querySelector('#mg-bp-submit');
    bindCooldownButton(card.code, submitBtn, '✨ 確認渡橋路線', disabled || ui.path.length !== totalFree);
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        onAction('submit', { path: ui.path.map(([r, c]) => [r, c]) });
      });
    }
  }

  function renderDialLock(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const digitsCount = st.digits || 4;
    const ui = getUiState(card.code, () => ({ vals: Array(digitsCount).fill(0) }));
    if (!Array.isArray(ui.vals) || ui.vals.length !== digitsCount) {
      ui.vals = Array(digitsCount).fill(0);
    }
    const disabled = !isOwner || isSolved;

    const dialsHtml = ui.vals
      .map((val, idx) => {
        const prev = (val + 9) % 10;
        const next = (val + 1) % 10;
        return `<div class="mg-dial-col" data-dial-idx="${idx}">
          <button type="button" class="mg-dial-step" data-dial-dir="-1" ${disabled ? 'disabled' : ''} aria-label="第 ${idx + 1} 碼減 1">▲</button>
          <div class="mg-dial-drum">
            <span class="mg-dial-ghost">${prev}</span>
            <span class="mg-dial-cur">${val}</span>
            <span class="mg-dial-ghost">${next}</span>
          </div>
          <button type="button" class="mg-dial-step" data-dial-dir="1" ${disabled ? 'disabled' : ''} aria-label="第 ${idx + 1} 碼加 1">▼</button>
        </div>`;
      })
      .join('');

    const storyHtml = (card.detailRule || card.puzzle || '')
      .split('\n')
      .filter(Boolean)
      .map((line) => `<p>${esc(line)}</p>`)
      .join('');

    const eeveeGems = [
      { label: '伊布', color: '#d97706' },
      { label: '太陽', color: '#e11d48' },
      { label: '月亮', color: '#eab308' },
      { label: '仙子', color: '#ec4899' },
    ];
    const gemsHtml = eeveeGems
      .slice(0, digitsCount)
      .map(
        (g, idx) =>
          `<span class="mg-dial-gem ${ui.vals[idx] > 0 || isSolved ? 'lit' : ''}" style="--gc:${g.color};" title="${g.label}"><i></i>${g.label}</span>`
      )
      .join('');

    container.innerHTML = `
      <div class="mg-apparatus mg-dial-app mg-dial-brass">
        <div class="mg-top-bar">
          <span class="mg-app-title">🔐 ${esc(card.title || '基因密碼鎖')}</span>
          <div class="mg-top-right">
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-dial-story">${storyHtml}</div>

        <div class="mg-dial-housing mg-dial-brass-box ${feedback?.type === 'err' ? 'shake err-flash' : ''} ${isSolved ? 'solved' : ''}">
          <span class="mg-dial-rivet tl"></span><span class="mg-dial-rivet tr"></span>
          <span class="mg-dial-rivet bl"></span><span class="mg-dial-rivet br"></span>
          <div class="mg-dial-row">${dialsHtml}</div>
          <div class="mg-dial-gems">${gemsHtml}</div>
        </div>

        ${
          feedback
            ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>`
            : `<div class="mg-msg-slot whisper"><span>上下滑動黃銅轉輪或按 ▲▼ 對準密碼後解鎖</span></div>`
        }

        <div class="mg-bottom-bar">
          <button type="button" class="mg-key-amber" id="mg-dial-submit">🔓 開啟基因鎖</button>
        </div>
      </div>`;

    container.querySelectorAll('.mg-dial-col').forEach((col) => {
      const idx = Number(col.dataset.dialIdx);
      const stepDial = (dir) => {
        if (feedback?.type === 'err') {
      const roomEls = container.querySelectorAll('.mg-dm-room');
      roomEls.forEach((el, idx) => {
        setTimeout(() => {
          el.classList.add('rollcall-err');
          setTimeout(() => el.classList.remove('rollcall-err'), 520);
        }, idx * 75);
      });
    }

    if (disabled) return;
        ui.vals[idx] = (ui.vals[idx] + dir + 10) % 10;
        playSfx('gate-click');
        renderDialLock(container, card, st, isOwner, isSolved, onAction, null);
      };
      col.querySelectorAll('.mg-dial-step').forEach((btn) => {
        btn.addEventListener('click', () => stepDial(Number(btn.dataset.dialDir)));
      });
      const drum = col.querySelector('.mg-dial-drum');
      if (drum && !disabled) {
        let startY = null;
        drum.addEventListener('pointerdown', (e) => {
          startY = e.clientY;
          drum.setPointerCapture?.(e.pointerId);
        });
        drum.addEventListener('pointermove', (e) => {
          if (startY === null) return;
          const dy = e.clientY - startY;
          if (Math.abs(dy) >= 20) {
            startY = e.clientY;
            stepDial(dy < 0 ? 1 : -1);
          }
        });
        const endDrag = () => { startY = null; };
        drum.addEventListener('pointerup', endDrag);
        drum.addEventListener('pointercancel', endDrag);
        drum.addEventListener('wheel', (e) => {
          e.preventDefault();
          stepDial(e.deltaY > 0 ? 1 : -1);
        }, { passive: false });
      }
    });

    const submitBtn = container.querySelector('#mg-dial-submit');
    bindCooldownButton(card.code, submitBtn, '🔓 開啟基因鎖', disabled);
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        onAction('submit', { code: ui.vals.join('') });
      });
    }
  }

  // ===== 11. 地震波震央與規模定位台 =====
  function renderSeismicLocator(container, card, st, isOwner, isSolved, onAction, feedback) {
    clearMazeKeyboard();
    const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const MAGS = ['1.9', '2.2', '2.5', '2.8', '2.9', '3.2', '3.5', '3.8', '3.9', '4.2', '4.5', '4.8'];
    const ui = getUiState(card.code, () => ({ radii: [0, 0, 0], station: 0, epi: '', mag: '', attempts: st.attempts || 0 }));
    if (ui.attempts !== (st.attempts || 0)) {
      ui.radii = [0, 0, 0];
      ui.station = 0;
      ui.epi = '';
      ui.mag = '';
      ui.attempts = st.attempts || 0;
    }

    const disabled = !isOwner || isSolved;
    const stations = st.stations || [];

    const clock = '<svg viewBox="0 0 20 20"><circle cx="10" cy="11" r="7"/><path d="M7 1h6M10 4V1m0 6v4l3 2"/></svg>';
    const amplitude = '<svg viewBox="0 0 20 20"><path d="M5 6l5-5 5 5m-5-5v18m-5-5 5 5 5-5M1 10h4m10 0h4"/></svg>';
    const seisHtml = stations.map((s, idx) => {
      // Same time scale on all three traces. Compress amplitude to retain
      // legibility from 1.3 to 1000 mm; the readout carries the exact value.
      const pX = 22, sX = pX + s.dt * 13;
      const amp = 7 + Math.log10(s.amp) * 3;
      const trace = (from, to, height) => {
        let path = `M${from} 19`;
        for (let x = from + 1.5, n = 0; x < to; x += 1.5, n++) {
          const dy = height * (.75 + .25 * Math.sin(n * 1.27)) * Math.exp((from - x) / 112);
          path += `L${x} ${(19 + (n % 2 ? -dy : dy)).toFixed(1)}`;
        }
        return path + `L${to} 19`;
      };
      return `<div class="mg-seis-station" data-station-panel="${idx}" style="--station-color:${s.color}" ${ui.station === idx ? '' : 'hidden'}>
        <div class="seis-readings">
          <span class="seis-geo">${s.geo}</span>
          <span class="seis-time" title="P、S 波到時差">${clock} Δt <b>${s.dt} s</b></span>
          <span class="seis-amp" title="最大振幅">${amplitude} 振幅 <b>${s.amp} mm</b></span>
        </div>
        <svg viewBox="0 0 280 38" class="seis-trace" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 19H280" stroke="#385170" stroke-dasharray="3 4"/>
          <g fill="none" stroke-width="1.5" stroke-linejoin="round">
            <path d="${trace(pX, sX, 5.5)}" stroke="#58dcff"/>
            <path d="${trace(sX, 280, amp)}" stroke="#ffb65e"/>
          </g>
          <g fill="#85e7ff"><text x="10" y="12">P</text><path d="M${pX} 3v32" stroke="#58dcff"/></g>
          <g fill="#ffbf79"><text x="${sX - 12}" y="12">S</text><path d="M${sX} 3v32" stroke="#ffb65e"/></g>
          <path d="M0 0V38" stroke="#bafdfa" class="seis-cursor"/>
        </svg>
        <label class="mg-seis-radius">
          <span>震央距 D <strong id="mg-seis-rval-${idx}">${ui.radii[idx]} km</strong></span>
          <input type="range" min="0" max="56" step="8" value="${ui.radii[idx]}" data-seis-range="${idx}" aria-label="${s.id}站震央距" ${disabled ? 'disabled' : ''}/>
        </label>
      </div>`;
    }).join('');

    let cellsHtml = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const coord = `${COLS[c]}${r + 1}`;
        const stAt = stations.find((s) => s.r === r && s.c === c);
        const isSel = ui.epi === coord;
        cellsHtml += `<button type="button" class="mg-seis-cell ${isSel ? 'selected' : ''}" data-seis-cell="${coord}" aria-label="${coord}${stAt ? ` ${stAt.id}站` : ''}" ${disabled ? 'disabled' : ''}>
          ${stAt ? `<span class="mg-seis-pin" style="--pin:${stAt.color};border-color:${stAt.color};background:${stAt.color}33;">${stAt.id}</span>` : ''}
        </button>`;
      }
    }

    const circles = stations.map((s, idx) => `<circle class="seis-ring" cx="${s.c*40+20}" cy="${s.r*40+20}"
      r="${ui.radii[idx] * 5}" fill="${s.color}" stroke="${s.color}" data-active="${ui.station === idx}"/>`).join('');
    const section = `<button type="button" class="seis-section" hidden aria-label="收起震源剖面">
      <strong>地底剖面　×</strong>
      <svg viewBox="0 0 280 178" role="img" aria-label="震源距 R 是斜邊，水平距離 D 是震央距，垂直深度 h 為 ${st.depth} 公里">
        <path fill="#224960" d="M0 41H280V178H0Z"/>
        <path fill="#16344c" d="M0 62Q66 49 116 81T280 89V178H0Z"/>
        <path fill="#10253e" d="M0 98Q100 79 145 122T280 127V178H0Z"/>
        <path fill="#192b35" d="M0 137L80 119 137 150 280 165V178H0Z"/>
        <path d="M0 41H280" stroke="#77bcbc"/>
        <path d="M34 41H201" stroke="#6ce6ff" stroke-width="3"/>
        <path d="M201 41V139" stroke="#ffbb72" stroke-width="2" stroke-dasharray="5 4"/>
        <path d="M34 41L201 139" stroke="#f0fbff" stroke-width="2"/>
        <path d="M188 41V54H201" fill="none" stroke="#abbbc7"/>
        <circle cx="34" cy="41" r="5" fill="#96f3ff"/><circle cx="201" cy="41" r="5" fill="#ffcf88"/>
        <g fill="#fff" text-anchor="middle" font-weight="700" font-size="14">
          <text x="34" y="24">測站</text><text x="201" y="24">震央</text>
          <text x="117" y="25" fill="#84edff">震央距 D</text>
          <text x="78" y="102" transform="rotate(30 78 102)">震源距 R</text>
          <text x="239" y="81" fill="#ffcb84">深度 h</text><text x="239" y="101" fill="#ffcb84">${st.depth} km</text>
          <text x="201" y="146" fill="#ffd58a" font-size="22">★</text><text x="201" y="167">震源</text>
        </g>
      </svg>
    </button>`;

    const stationButtons = stations.map((s, idx) => `<button type="button" data-seis-station="${idx}" aria-pressed="${ui.station === idx}" style="--station-color:${s.color}">
      <i class="mg-seis-dot"></i> ${s.id} ${COLS[s.c]}${s.r+1} <span data-station-distance>${ui.radii[idx] || 0} km</span>
    </button>`).join('');

    const magOpts = MAGS.map(
      (m) => `<option value="${m}" ${ui.mag === m ? 'selected' : ''}>ML ${m}</option>`
    ).join('');

    container.innerHTML = `
      <div class="mg-apparatus mg-seismic-lab">
        <div class="mg-top-bar">
          <span class="mg-app-title">🌋 地震波定位台</span>
          <div class="mg-top-right">
            ${retryDotsHtml(st)}
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-seis-layout">
          <div class="mg-seis-col-map">
            <div class="mg-seis-map-wrap">
              <div class="mg-seis-axis-x"><span></span>${COLS.map((c) => `<span>${c}</span>`).join('')}</div>
              <div class="mg-seis-map-body">
                <div class="mg-seis-axis-y">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<span>${n}</span>`).join('')}</div>
                <div class="mg-seis-grid-box">
                  <div class="mg-seis-grid">${cellsHtml}</div>
                  <svg viewBox="0 0 320 320" class="mg-seis-svg" id="mg-seis-svg">${circles}</svg>
                </div>
              </div>
            </div>
            ${section}
          </div>

          <div class="mg-seis-col-side">
            <div class="mg-seis-badges">
              <span>↔ 1 格 = 8 km</span>
              <button type="button" class="seis-depth" aria-expanded="false">◩ 深度 h = ${st.depth} km　剖面</button>
            </div>

            <div class="mg-seis-instrument ${feedback?.type === 'err' ? 'quake-alarm' : ''}">
              <div class="mg-seis-stations" role="group" aria-label="選擇測站">${stationButtons}</div>
              ${seisHtml}
            </div>

            ${
              feedback
                ? `<div class="mg-msg-slot ${feedback.type || ''}"><span>${esc(feedback.text)}</span></div>`
                : ''
            }

            <div class="mg-bottom-bar mg-seis-submit-bar">
              <span class="mg-led-pill ${ui.epi ? 'lit' : ''}" id="mg-seis-epi-pill">震央 ${ui.epi || '未選'}</span>
              <select class="mg-seis-mag-select" id="mg-seis-mag" aria-label="芮氏規模" ${disabled ? 'disabled' : ''}>
                <option value="">選規模</option>
                ${magOpts}
              </select>
              <button type="button" class="mg-key-amber" id="mg-seis-submit">🚨 發布速報</button>
            </div>
          </div>
        </div>
      </div>`;

    const rings = [...container.querySelectorAll('.seis-ring')];
    const lab = container.querySelector('.mg-seismic-lab');
    const depth = lab.querySelector('.seis-depth');
    const diagram = lab.querySelector('.seis-section');
    const grid = lab.querySelector('.mg-seis-map-wrap');
    const toggleSection = () => {
      diagram.hidden = !diagram.hidden;
      grid.inert = !diagram.hidden;
      depth.setAttribute('aria-expanded', String(!diagram.hidden));
      (diagram.hidden ? depth : diagram).focus({ preventScroll: true });
      instrumentTone(390, diagram.hidden ? 280 : 580, 120);
    };
    depth.onclick = diagram.onclick = toggleSection;
    diagram.onkeydown = e => {
      if (e.key === 'Escape') { e.stopPropagation(); toggleSection(); }
    };
    const stationTabs = [...container.querySelectorAll('[data-seis-station]')];
    const panels = [...container.querySelectorAll('[data-station-panel]')];
    stationTabs.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        ui.station = idx;
        stationTabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === idx)));
        panels.forEach((panel, i) => { panel.hidden = i !== idx; });
        rings.forEach((ring, i) => { ring.dataset.active = String(i === idx); });
        const pin = lab.querySelector(`[data-seis-cell="${COLS[stations[idx].c]}${stations[idx].r+1}"] .mg-seis-pin`);
        if (pin) {
          pin.classList.remove('seis-ping');
          void pin.offsetWidth;
          pin.classList.add('seis-ping');
        }
        instrumentTone(560 + 80 * idx, 770 + 80 * idx, 185);
      });
    });
    container.querySelectorAll('[data-seis-cell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.epi = btn.dataset.seisCell;
        playSfx('step');
        container.querySelectorAll('.mg-seis-cell').forEach((el) => el.classList.toggle('selected', el === btn));
        const pill = container.querySelector('#mg-seis-epi-pill');
        if (pill) {
          pill.textContent = `震央 ${ui.epi}`;
          pill.classList.add('lit');
        }
        grid.classList.remove('seis-missing');
      });
    });

    container.querySelectorAll('[data-seis-range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.seisRange);
        if (ui.radii[idx] === Number(inp.value)) return;
        ui.radii[idx] = Number(inp.value);
        const lbl = container.querySelector(`#mg-seis-rval-${idx}`);
        lbl.textContent = `${ui.radii[idx]} km`;
        stationTabs[idx].querySelector('[data-station-distance]').textContent = lbl.textContent;
        rings[idx].setAttribute('r', ui.radii[idx] * 5);
        instrumentTone(650 + 12 * ui.radii[idx], 330, 65, 0, .054, 'triangle');
      });
    });

    const magSel = container.querySelector('#mg-seis-mag');
    if (magSel) {
      magSel.addEventListener('change', () => {
        ui.mag = magSel.value;
      });
    }

    const submitBtn = container.querySelector('#mg-seis-submit');
    bindCooldownButton(card.code, submitBtn, '🚨 發布速報', disabled);
    submitBtn.addEventListener('click', () => {
      if (!ui.epi || !ui.mag) {
        const missing = !ui.epi ? grid : magSel;
        if (!diagram.hidden) toggleSection();
        missing.classList.add('seis-missing');
        slotLater(container, () => missing.classList.remove('seis-missing'), 850);
        if (ui.epi) magSel.focus();
        instrumentTone(300, 180, 140);
        return;
      }
      const answer = { epicenter: ui.epi, magnitude: ui.mag };
      if (!diagram.hidden) toggleSection();
      lab.classList.add('seis-reporting');
      lab.inert = true;
      instrumentTone(420, 900, 350);
      instrumentTone(115, 46, 350, 160, .12, 'triangle');
      slotLater(container, () => {
        if (!lab.isConnected) return;
        lab.inert = false;
        lab.classList.remove('seis-reporting');
        onAction('submit', answer);
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 490);
    });
  }

  // ===== 雙卡協力階段慶祝與擊掌開門共用工具 =====
  function playStageClearSfx() {
    try {
      const ctx = SoundDesk.context();
      if (!ctx) return;
      const t0 = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 3 ? 'triangle' : 'sine';
        const ts = t0 + idx * 0.085;
        osc.frequency.setValueAtTime(freq, ts);
        g.gain.setValueAtTime(0.001, ts);
        g.gain.linearRampToValueAtTime(idx === 3 ? 0.14 : 0.1, ts + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, ts + (idx === 3 ? 0.48 : 0.28));
        osc.connect(g).connect(SoundDesk.effects);
        osc.start(ts);
        osc.stop(ts + 0.5);
      });
    } catch (_) {}
  }

  function renderCoopStageBanner(floorTitle, praise) {
    return `<div class="mg-coop-clear-banner">
      <strong>🎉 ${esc(floorTitle || '本層')} 突破成功！</strong>
      <span>${esc(praise || '✨ 絕佳雙人默契！')}</span>
    </div>`;
  }

  function renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, btnId) {
    const readyA = !!sc.readyA;
    const readyB = !!sc.readyB;
    const myReady = activeRole === 'A' ? readyA : readyB;
    const nextTitle = sc.nextFloorTitle || '下一層';
    const label = isGmPreview
      ? `✋ 模擬擊掌 · ${esc(nextTitle)}`
      : myReady
      ? '已擊掌 · 等待隊友'
      : `✋ 擊掌 · ${esc(nextTitle)}`;
    return `<div class="mg-coop-ready-bar">
      <div class="mg-coop-ready-dots" aria-label="擊掌進度">
        <span class="mg-coop-rchip ${readyA ? 'on' : ''}">A ${readyA ? '✓' : '…'}</span>
        <span class="mg-coop-rchip ${readyB ? 'on' : ''}">B ${readyB ? '✓' : '…'}</span>
      </div>
      <button type="button" class="mg-coop-highfive-btn ${myReady && !isGmPreview ? 'ready' : ''}" id="${btnId}" ${disabled || (myReady && !isGmPreview) ? 'disabled' : ''}>${label}</button>
    </div>`;
  }

  // ===== 12. 雙人磁極雙子（同圖即時連動） =====
  function renderPlusleSvg() {
    return `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
      <ellipse cx="13" cy="10" rx="4.2" ry="9" transform="rotate(-18 13 10)" fill="#fffbeb" stroke="#dc2626" stroke-width="1.6"/>
      <ellipse cx="12.5" cy="7" rx="3" ry="4.5" transform="rotate(-18 12.5 7)" fill="#ef4444"/>
      <ellipse cx="27" cy="10" rx="4.2" ry="9" transform="rotate(18 27 10)" fill="#fffbeb" stroke="#dc2626" stroke-width="1.6"/>
      <ellipse cx="27.5" cy="7" rx="3" ry="4.5" transform="rotate(18 27.5 7)" fill="#ef4444"/>
      <circle cx="20" cy="23" r="12.5" fill="#fffbeb" stroke="#dc2626" stroke-width="1.8"/>
      <circle cx="15.5" cy="21" r="1.8" fill="#1e293b"/>
      <circle cx="24.5" cy="21" r="1.8" fill="#1e293b"/>
      <circle cx="11.5" cy="25" r="3.4" fill="#ef4444"/>
      <circle cx="28.5" cy="25" r="3.4" fill="#ef4444"/>
      <path d="M10.2 25h2.6M11.5 23.7v2.6M27.2 25h2.6M28.5 23.7v2.6" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M18.3 25.5q1.7 1.6 3.4 0" fill="none" stroke="#1e293b" stroke-width="1.3" stroke-linecap="round"/>
    </svg>`;
  }

  function renderMinunSvg() {
    return `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
      <ellipse cx="13" cy="10" rx="4.2" ry="9" transform="rotate(-18 13 10)" fill="#fffbeb" stroke="#2563eb" stroke-width="1.6"/>
      <ellipse cx="12.5" cy="7" rx="3" ry="4.5" transform="rotate(-18 12.5 7)" fill="#3b82f6"/>
      <ellipse cx="27" cy="10" rx="4.2" ry="9" transform="rotate(18 27 10)" fill="#fffbeb" stroke="#2563eb" stroke-width="1.6"/>
      <ellipse cx="27.5" cy="7" rx="3" ry="4.5" transform="rotate(18 27.5 7)" fill="#3b82f6"/>
      <circle cx="20" cy="23" r="12.5" fill="#fffbeb" stroke="#2563eb" stroke-width="1.8"/>
      <circle cx="15.5" cy="21" r="1.8" fill="#1e293b"/>
      <circle cx="24.5" cy="21" r="1.8" fill="#1e293b"/>
      <circle cx="11.5" cy="25" r="3.4" fill="#3b82f6"/>
      <circle cx="28.5" cy="25" r="3.4" fill="#3b82f6"/>
      <path d="M10.1 25h2.8M27.1 25h2.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M18.3 25.5q1.7 1.6 3.4 0" fill="none" stroke="#1e293b" stroke-width="1.3" stroke-linecap="round"/>
    </svg>`;
  }

  function renderMtWallSvg() {
    return `<svg viewBox="0 0 36 36" class="mg-mt-wall-svg">
      <rect x="0" y="0" width="36" height="36" rx="4" fill="#334155"/>
      <rect x="2" y="2" width="15" height="9" rx="1.5" fill="#64748b" stroke="#1e293b" stroke-width="1"/>
      <rect x="19" y="2" width="15" height="9" rx="1.5" fill="#475569" stroke="#1e293b" stroke-width="1"/>
      <rect x="2" y="13" width="9" height="9" rx="1.5" fill="#475569" stroke="#1e293b" stroke-width="1"/>
      <rect x="13" y="13" width="14" height="9" rx="1.5" fill="#64748b" stroke="#1e293b" stroke-width="1"/>
      <rect x="29" y="13" width="5" height="9" rx="1.5" fill="#475569" stroke="#1e293b" stroke-width="1"/>
      <rect x="2" y="24" width="16" height="10" rx="1.5" fill="#64748b" stroke="#1e293b" stroke-width="1"/>
      <rect x="20" y="24" width="14" height="10" rx="1.5" fill="#475569" stroke="#1e293b" stroke-width="1"/>
      <path d="M3 3 H16 M20 3 H33 M14 14 H26 M3 25 H17" stroke="#94a3b8" stroke-width="1" stroke-linecap="round" opacity="0.55"/>
    </svg>`;
  }

  function renderMtPlateSvg(color, active) {
    const palette = {
      red: ['#ef4444', '#fca5a5'],
      blue: ['#3b82f6', '#93c5fd'],
      gold: ['#f59e0b', '#fde68a'],
      purple: ['#8b5cf6', '#c4b5fd'],
    };
    const [main, glow] = palette[color] || palette.blue;
    return `<svg viewBox="0 0 36 36" class="mg-mt-plate-svg">
      <rect x="4" y="4" width="28" height="28" rx="6" fill="#1e293b" stroke="#64748b" stroke-width="1.4"/>
      <circle cx="18" cy="18" r="10.5" fill="#0f172a" stroke="${main}" stroke-width="1.5" opacity="0.9"/>
      <circle cx="18" cy="${active ? '18.5' : '17.2'}" r="7.5" fill="${main}" opacity="${active ? '1' : '0.82'}"/>
      <ellipse cx="16.5" cy="${active ? '16.5' : '15.2'}" rx="3.2" ry="1.8" fill="${glow}" opacity="0.7"/>
    </svg>`;
  }

  function renderMtStairsSvg(role) {
    const palette = {
      A: { top: '#fca5a5', front: '#ef4444', side: '#b91c1c', edge: '#7f1d1d', arr: '#ef4444', arrHi: '#fecaca' },
      B: { top: '#93c5fd', front: '#3b82f6', side: '#1d4ed8', edge: '#1e3a8a', arr: '#3b82f6', arrHi: '#bfdbfe' },
      gold: { top: '#fde68a', front: '#f59e0b', side: '#b45309', edge: '#78350f', arr: '#fbbf24', arrHi: '#fef3c7' },
      purple: { top: '#c4b5fd', front: '#8b5cf6', side: '#5b21b6', edge: '#4c1d95', arr: '#a78bfa', arrHi: '#ede9fe' },
    };
    const p = palette[role] || palette.gold;
    const step = (x, y) => {
      const x1 = x + 4.2, y1 = y - 2.3;
      const x2 = x + 15.2, y2 = y + 2.4;
      const x3 = x + 11.0, y3 = y + 4.7;
      const h = 2.6;
      return `
        <polygon points="${x},${y} ${x3},${y3} ${x3},${y3 + h} ${x},${y + h}" fill="${p.front}" stroke="${p.edge}" stroke-width="0.9" stroke-linejoin="round"/>
        <polygon points="${x3},${y3} ${x2},${y2} ${x2},${y2 + h} ${x3},${y3 + h}" fill="${p.side}" stroke="${p.edge}" stroke-width="0.9" stroke-linejoin="round"/>
        <polygon points="${x},${y} ${x1},${y1} ${x2},${y2} ${x3},${y3}" fill="${p.top}" stroke="${p.edge}" stroke-width="0.9" stroke-linejoin="round"/>`;
    };
    return `<svg viewBox="0 0 36 36" class="mg-mt-goal-svg" style="width:90%;height:90%;">
      <polygon points="24.5,2.7 29.2,8.1 26.6,8.1 26.6,13.1 22.4,13.1 22.4,8.1 19.8,8.1" fill="${p.side}" stroke="${p.edge}" stroke-width="0.85" stroke-linejoin="round"/>
      <polygon points="23.5,2.2 28.2,7.6 25.6,7.6 25.6,12.6 21.4,12.6 21.4,7.6 18.8,7.6" fill="${p.arr}" stroke="${p.arrHi}" stroke-width="0.85" stroke-linejoin="round"/>
      ${step(13.5, 12.5)}
      ${step(9.0, 18.0)}
      ${step(4.5, 23.5)}
    </svg>`;
  }

  function renderMtPortalSvg(role) {
    const col = role === 'A' ? '#ef4444' : role === 'gold' ? '#f59e0b' : role === 'purple' ? '#8b5cf6' : '#3b82f6';
    const light = role === 'A' ? '#fca5a5' : role === 'gold' ? '#fde68a' : role === 'purple' ? '#c4b5fd' : '#93c5fd';
    return `<svg viewBox="0 0 36 36" class="mg-mt-goal-svg">
      <ellipse cx="18" cy="28" rx="11" ry="4" fill="${col}" fill-opacity="0.32" stroke="${light}" stroke-width="1.4"/>
      <line x1="14" y1="27" x2="14" y2="7" stroke="#f8fafc" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M15 8 L28 12 L15 17 Z" fill="${col}" stroke="${light}" stroke-width="1.1" stroke-linejoin="round"/>
      <circle cx="14" cy="6.5" r="2" fill="#fde047"/>
    </svg>`;
  }

  function renderMtLaserGateSvg(color) {
    const c = color === 'red' ? '#f87171' : color === 'gold' ? '#fbbf24' : color === 'purple' ? '#a78bfa' : '#60a5fa';
    return `<svg viewBox="0 0 36 36" class="mg-mt-gate-svg">
      <rect x="2" y="10" width="4" height="16" rx="1.5" fill="#475569"/>
      <rect x="30" y="10" width="4" height="16" rx="1.5" fill="#475569"/>
      <line x1="6" y1="14" x2="30" y2="14" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="6" y1="22" x2="30" y2="22" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  }

  // ===== 14. 光影鏡像迷宮 (shadow-maze) =====
  function renderEspeonSvg() {
    return `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
      <polygon points="8,19 5,4 16,13" fill="#e9d5ff" stroke="#1e293b" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="32,19 35,4 24,13" fill="#e9d5ff" stroke="#1e293b" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="9,16 8,8 14,13" fill="#312e81"/>
      <polygon points="31,16 32,8 26,13" fill="#312e81"/>
      <circle cx="20" cy="23" r="12" fill="#e9d5ff" stroke="#1e293b" stroke-width="1.6"/>
      <circle cx="20" cy="17.5" r="2.4" fill="#ef4444" stroke="#fca5a5" stroke-width="0.9"/>
      <circle cx="15" cy="23.5" r="2.1" fill="#312e81"/><circle cx="25" cy="23.5" r="2.1" fill="#312e81"/>
      <circle cx="15.6" cy="22.8" r="0.7" fill="#fff"/><circle cx="25.6" cy="22.8" r="0.7" fill="#fff"/>
      <path d="M18 28 Q20 30 22 28" fill="none" stroke="#6b21a8" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;
  }

  function renderUmbreonSvg() {
    return `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
      <polygon points="9,18 6,3 17,13" fill="#1e293b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="31,18 34,3 23,13" fill="#1e293b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M9 11 L13 13" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
      <path d="M31 11 L27 13" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
      <circle cx="20" cy="23" r="12" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
      <circle cx="20" cy="17.5" r="3" fill="none" stroke="#facc15" stroke-width="2"/>
      <circle cx="15" cy="23.5" r="2.2" fill="#ef4444"/><circle cx="25" cy="23.5" r="2.2" fill="#ef4444"/>
      <circle cx="15.6" cy="22.8" r="0.7" fill="#fff"/><circle cx="25.6" cy="22.8" r="0.7" fill="#fff"/>
      <path d="M18 28 Q20 29.8 22 28" fill="none" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round"/>
    </svg>`;
  }

  function renderSmGhostSvg() {
    return `<svg viewBox="0 0 36 36" class="mg-sm-icon-svg">
      <path d="M18 6 C11 6 8 11 8 17 V28 L12 25 L15 28 L18 25 L21 28 L24 25 L28 28 V17 C28 11 25 6 18 6 Z" fill="#a78bfa" fill-opacity="0.88" stroke="#ede9fe" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="14.5" cy="16" r="2" fill="#1e1b4b"/><circle cx="21.5" cy="16" r="2" fill="#1e1b4b"/>
      <ellipse cx="18" cy="21" rx="2.5" ry="1.8" fill="#1e1b4b"/>
    </svg>`;
  }

  function renderSmBridgeSvg() {
    return `<svg viewBox="0 0 36 36" class="mg-sm-bridge-svg">
      <line x1="0" y1="8" x2="36" y2="8" stroke="#c4b5fd" stroke-width="2.4"/>
      <line x1="0" y1="28" x2="36" y2="28" stroke="#c4b5fd" stroke-width="2.4"/>
      <rect x="2" y="9" width="5" height="18" rx="1" fill="#a78bfa" stroke="#2e1065" stroke-width="0.8"/>
      <rect x="9" y="9" width="5" height="18" rx="1" fill="#8b5cf6" stroke="#2e1065" stroke-width="0.8"/>
      <rect x="15.5" y="9" width="5" height="18" rx="1" fill="#a78bfa" stroke="#2e1065" stroke-width="0.8"/>
      <rect x="22" y="9" width="5" height="18" rx="1" fill="#8b5cf6" stroke="#2e1065" stroke-width="0.8"/>
      <rect x="29" y="9" width="5" height="18" rx="1" fill="#a78bfa" stroke="#2e1065" stroke-width="0.8"/>
    </svg>`;
  }

  function renderSmEclipseSvg(flipped) {
    return `<svg viewBox="0 0 36 36" class="mg-sm-icon-svg">
      <circle cx="18" cy="18" r="11" fill="${flipped ? '#312e81' : '#78350f'}" stroke="#fbbf24" stroke-width="1.6"/>
      <path d="M18 7 A11 11 0 0 1 18 29 Z" fill="${flipped ? '#fbbf24' : '#a78bfa'}" opacity="0.85"/>
    </svg>`;
  }

  let shadowSocket;
  const shadowPointers = new WeakMap();
  function bindShadowPings(socket) {
    shadowSocket = socket;
    socket.on('game:shadowPing', data => {
      document.querySelectorAll('.mg-shadow-lab .mg-mt-board').forEach(board => {
        if (board.getClientRects().length) shadowPointers.get(board)?.(data);
      });
    });
  }

  function bindShadowBoard(container, card, st, frame, preview) {
    const board = container.querySelector('.mg-mt-board');
    const floor = st.floorIdx, attempts = st.attempts || 0;
    const show = (point, remaining = 1650) => {
      const tile = board.querySelector(`[data-sm-cell="${point.y * 6 + point.x}"]`);
      if (!tile) return;
      board.querySelector('.sm-pointer')?.remove();
      const marker = document.createElement('span');
      marker.className = 'sm-pointer';
      marker.setAttribute('aria-hidden', 'true');
      tile.append(marker);
      slotLater(container, () => marker.remove(), remaining);
      frame.point = { ...point, until: performance.now() + remaining };
    };
    if (frame.point?.until > performance.now()) show(frame.point, frame.point.until - performance.now());
    if (!preview) shadowPointers.set(board, point => {
      if (point.cardCode !== card.code || point.floor !== floor || point.attempts !== attempts) return;
      show(point);
      instrumentTone(740, 880, 180);
    });

    const pointAt = tile => {
      const n = Number(tile.dataset.smCell);
      const point = { cardCode: card.code, floor, attempts, x: n % 6, y: Math.floor(n / 6) };
      show(point);
      instrumentTone(590, 740, 150);
      if (!preview && shadowSocket?.connected) shadowSocket.volatile.emit('game:shadowPing', point);
    };
    let press;
    board.addEventListener('contextmenu', e => e.preventDefault());
    board.addEventListener('pointerdown', e => {
      const tile = e.target.closest('[data-sm-cell]');
      if (!tile || !e.isPrimary || e.button !== 0) return;
      const start = press = { tile, id: e.pointerId, x: e.clientX, y: e.clientY };
      tile.setPointerCapture(e.pointerId);
      slotLater(container, () => {
        if (press !== start || !board.isConnected || !board.getClientRects().length) return;
        press.held = true;
        pointAt(tile);
      }, 300);
    });
    board.addEventListener('pointermove', e => {
      if (press?.id === e.pointerId && !press.held &&
          Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) press = null;
    });
    board.addEventListener('pointercancel', () => { press = null; });
    board.addEventListener('pointerup', e => {
      if (press?.id !== e.pointerId) return;
      // Do not let the shared swipe or the synthetic click also move the pawn.
      if (press.held) e.stopImmediatePropagation();
      else press = null;
    });
    board.addEventListener('click', e => {
      if (press?.held && e.detail) {
        e.stopImmediatePropagation();
        press = null;
      }
    }, true);
    board.addEventListener('keydown', e => {
      if (e.key === ' ' && !e.repeat && e.target.matches('[data-sm-cell]')) {
        e.preventDefault();
        pointAt(e.target);
      }
    });
  }

  function renderShadowMaze(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    const ui = getUiState(card.code, () => ({ previewRole: card.twinRole || 'A' }));
    const isGmPreview = isPreview || document.body.classList.contains('is-gm-preview');
    const activeRole = isGmPreview ? ui.previewRole :
      (card.shadowRole ? (card.shadowRole === 'moon' ? 'B' : 'A') : card.twinRole || 'A');
    const disabled = !isOwner || isSolved;
    if (feedback?.blocked) {
      const hint = container.querySelector('.mg-shadow-lab .mk-emblem small');
      if (hint) {
        const note = document.createElement('b');
        note.textContent = feedback.text;
        hint.replaceChildren(note);
        slotLater(container, () => {
          if (note.isConnected) hint.replaceChildren(document.createElement('i'), '長按指認');
        }, 1250);
        instrumentTone(160, 66, 140, 0, .1, 'triangle');
      }
    }
    const update = boardFrame(container, card, st, activeRole, disabled, isGmPreview);
    if (!update) return;
    const { prev, frame } = update;
    clearMazeKeyboard();

    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const hasPos = (list, p) => (list || []).some((q) => samePos(q, p));
    const isSunOpen = hasPos(st.sunPlates, st.posA);
    const isMoonOpen = hasPos(st.moonPlates, st.posB);
    frame.point = prev?.point;
    frame.gateOpen = activeRole === 'A' ? isMoonOpen : isSunOpen;
    frame.onPlate = activeRole === 'A' ? isSunOpen : isMoonOpen;
    frame.eclipse = st.eclipseFlipped;
    frame.terrain = new Set((activeRole === 'A' ? st.walls : st.ghosts).map(p => p.join(',')));
    const gateChanged = prev && prev.gateOpen !== frame.gateOpen;
    if (gateChanged) {
      instrumentTone(frame.gateOpen ? 330 : 660, frame.gateOpen ? 660 : 220, 310, 70, .085, 'triangle');
      instrumentTone(988, 988, 420, 185, .035);
    }
    if (prev && prev.onPlate !== frame.onPlate) instrumentTone(300, 90, 140, 0, .1, 'triangle');
    const isFinalFloor = (st.floorIdx || 0) >= (st.totalFloors || 3) - 1;
    const safetyLeft = st.safetyLeft ?? 3;
    const maxSafety = st.maxSafety || 3;
    const haz = st.lastHazard;
    frame.hazardAt = haz?.at;
    const hazInfo = prev && haz?.at && prev.hazardAt !== haz.at ? haz : null;
    const isEclipsing = prev && prev.eclipse !== frame.eclipse;
    if (isEclipsing) instrumentTone(440, 110, 720, 0, .09, 'triangle');

    const myPos = activeRole === 'A' ? st.posA : st.posB;
    let boardHtml = '';
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const p = [x, y];
        const isWall = activeRole === 'A' && hasPos(st.walls, p);
        const isGhost = activeRole === 'B' && hasPos(st.ghosts, p);
        const isBridge = activeRole === 'B' && hasPos(st.bridges, p);
        const isAbyss = activeRole === 'A' && hasPos(st.abyss, p);
        const isGhostPeek = !!(hazInfo && hazInfo.type === 'ghost' && samePos(p, hazInfo.pos));
        const isAbyssPeek = !!(hazInfo && hazInfo.type === 'abyss' && samePos(p, hazInfo.pos));
        const isSunP = activeRole === 'A' && hasPos(st.sunPlates, p);
        const isMoonP = activeRole === 'B' && hasPos(st.moonPlates, p);
        const isSunG = activeRole === 'A' && hasPos(st.sunGates, p);
        const isGhostG = activeRole === 'B' && hasPos(st.ghostGates, p);
        const isEclipse = hasPos(st.eclipsePlates, p);
        const isGoalA = activeRole === 'A' && samePos(p, st.goalA);
        const isGoalB = activeRole === 'B' && samePos(p, st.goalB);
        const hasA = samePos(p, st.posA);
        const hasB = samePos(p, st.posB);

        const dist = Math.abs(x - myPos[0]) + Math.abs(y - myPos[1]);
        const adjDir = dist === 1 ? (y < myPos[1] ? 'up' : y > myPos[1] ? 'down' : x < myPos[0] ? 'left' : 'right') : '';
        const cls = [
          'mg-mt-cell',
          'mg-sm-cell',
          isEclipsing && prev.terrain.has(p.join(',')) !== frame.terrain.has(p.join(',')) ? 'sm-shift' : '',
          (isSunG || isGhostG) && gateChanged ? 'sm-gate-change' : '',
          isSunP || isMoonP ? 'sm-plate' : '',
          ((isSunP && isSunOpen) || (isMoonP && isMoonOpen)) ? 'sm-pressed' : '',
          isWall ? 'wall' : '',
          isAbyss || isAbyssPeek ? 'chasm' : '',
          isBridge ? 'sm-bridge' : '',
          isGhost ? 'sm-ghost' : '',
          isSunG ? (isMoonOpen ? 'gate-open' : 'gate-closed') : '',
          isGhostG ? (isSunOpen ? 'gate-open' : 'gate-closed') : '',
          isEclipse ? 'sm-eclipse' : '',
        ]
          .filter(Boolean)
          .join(' ');

        let inner = '';
        if (isWall) inner += `<span class="mg-sm-obj">${renderMtWallSvg()}</span>`;
        else if (isGhost) inner += `<span class="mg-sm-obj">${renderSmGhostSvg()}</span>`;
        else if (isBridge) inner += renderSmBridgeSvg();
        else if (isAbyss || isAbyssPeek) inner += '<span class="mg-mt-chasm-mark"></span>';
        if (isGhostPeek && !isGhost) inner += `<span class="mg-sm-ghost-peek ${hazInfo?.fromEclipse ? 'delayed' : ''}">${renderSmGhostSvg()}</span>`;
        if (isSunP) inner += `${renderMtPlateSvg('purple', isSunOpen)}<em class="mg-sm-mini-tag">☀</em>`;
        if (isMoonP) inner += `${renderMtPlateSvg('gold', isMoonOpen)}<em class="mg-sm-mini-tag">☾</em>`;
        if (isSunG) inner += renderMtLaserGateSvg('gold');
        if (isGhostG) inner += renderMtLaserGateSvg('purple');
        if (isEclipse) inner += renderSmEclipseSvg(st.eclipseFlipped);
        if (isGoalA) inner += `${isFinalFloor ? renderMtPortalSvg('gold') : renderMtStairsSvg('gold')}<em class="mg-sm-mini-tag goal">☀️</em>`;
        if (isGoalB) inner += `${isFinalFloor ? renderMtPortalSvg('purple') : renderMtStairsSvg('purple')}<em class="mg-sm-mini-tag goal">🌙</em>`;
        if (hasA) {
          const hitA = hazInfo && hazInfo.role === 'A' ? (hazInfo.type === 'ghost' ? 'sm-scared' : 'sm-fell') : '';
          const emoteA = hazInfo && hazInfo.role === 'A' ? `<em class="mg-sm-emote">${hazInfo.type === 'ghost' ? '😱' : '🌀'}</em>` : '';
          inner += `<span class="mg-mt-token role-a ${activeRole === 'A' ? 'mine' : ''} ${isSolved || st.stageClear ? 'celebrate' : ''} ${hitA}">${renderEspeonSvg()}<em class="mg-mt-pol-badge sun">☀️</em>${emoteA}</span>`;
        }
        if (hasB) {
          const hitB = hazInfo && hazInfo.role === 'B' ? (hazInfo.type === 'ghost' ? 'sm-scared' : 'sm-fell') : '';
          const emoteB = hazInfo && hazInfo.role === 'B' ? `<em class="mg-sm-emote">${hazInfo.type === 'ghost' ? '😱' : '🌀'}</em>` : '';
          inner += `<span class="mg-mt-token role-b ${activeRole === 'B' ? 'mine' : ''} ${isSolved || st.stageClear ? 'celebrate' : ''} ${hitB}">${renderUmbreonSvg()}<em class="mg-mt-pol-badge moon">🌙</em>${emoteB}</span>`;
        }

        const coord = 'ABCDEF'[x] + (y + 1);
        boardHtml += `<button type="button" class="${cls}" data-sm-cell="${6*y+x}" aria-label="${coord}，長按指認${adjDir ? '，點一下移動' : ''}"
          ${disabled || st.stageClear ? 'disabled' : adjDir ? `data-sm-dir="${adjDir}"` : ''}>${inner}</button>`;
      }
    }

    const rolePill = isGmPreview
      ? `<button type="button" class="mg-tut-pill-btn" id="mg-sm-switch">⇄ ${activeRole === 'A' ? '☀️ 太陽' : '🌙 月亮'}</button>`
      : `<span class="mg-led-pill ${activeRole === 'A' ? 'warn' : 'lit'}">${activeRole === 'A' ? '☀️ 太陽' : '🌙 月亮'}</span>`;

    const lifeDots = Array.from({ length: maxSafety })
      .map((_, i) => `<span class="mg-life-dot ${i < safetyLeft ? 'on' : 'off'}"></span>`)
      .join('');

    const sc = !isSolved ? st.stageClear : null;
    if (sc && prev && sc.at && ui.lastStageAt !== sc.at) {
      ui.lastStageAt = sc.at;
      playStageClearSfx();
    }
    const floorIdx = st.floorIdx || 0;
    if (ui.lastFloorIdx === undefined) {
      ui.lastFloorIdx = floorIdx;
    } else if (floorIdx > ui.lastFloorIdx || feedback?.floorCleared) {
      ui.bannerUntil = Date.now() + 1450;
      ui.bannerTitle = st.floorTitle || `${floorIdx + 1}F`;
      ui.lastFloorIdx = floorIdx;
    } else if (floorIdx < ui.lastFloorIdx) {
      ui.lastFloorIdx = floorIdx;
      ui.bannerUntil = 0;
    }
    const showFloorBanner = !isSolved && !sc && ui.bannerUntil && Date.now() < ui.bannerUntil;
    const rawTitle = String(ui.bannerTitle || st.floorTitle || `${floorIdx + 1}F`);
    const [bMain, bSub] = rawTitle.includes(' ') ? [rawTitle.split(' ')[0], rawTitle.split(' ').slice(1).join(' ')] : [rawTitle, '光影鏡像挑戰'];

    container.innerHTML = `
      <div class="mg-apparatus mg-shadow-lab ${activeRole === 'A' ? 'view-day' : 'view-night'}">
        <div class="mg-top-bar">
          <strong class="mk-level">${(st.floorIdx||0)+1}/3　${esc((st.floorTitle||'光影鏡像迷宮').replace(/^\d+F[・\s]*/,""))}</strong>
          <div class="mg-top-right">
            ${rolePill}
            <button type="button" class="mg-tut-pill-btn" id="mg-sm-reset" ${disabled ? 'disabled' : ''}>↺ 重置</button>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-mt-status">

          <span class="mg-led-pill mg-life-pill ${safetyLeft <= 1 ? 'warn' : ''}">元氣 ${safetyLeft}/${maxSafety} <span class="mg-life-dots">${lifeDots}</span></span>
          ${st.eclipseFlipped ? '<span class="mg-led-pill warn">🌗 日蝕翻轉</span>' : ''}
        </div>

        <div class="mg-sm-board-wrap">
          <div class="mg-opt-col-axis"><span></span><span>A</span><span>B</span><span>C</span><span>D</span><span>E</span><span>F</span></div>
          <div class="mg-opt-body">
            <div class="mg-opt-row-axis"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></div>
            <div class="mg-mt-board ${showFloorBanner ? 'floor-enter' : ''} ${isEclipsing ? 'sm-eclipsing' : ''} ${sc ? 'stage-clear' : ''} ${isSolved ? 'solved' : ''}">${boardHtml}${
              sc
                ? renderCoopStageBanner(st.floorTitle, sc.praise)
                : showFloorBanner
                ? `<div class="mg-mt-floor-banner"><strong>⬆️ 登上 ${esc(bMain)}</strong><span>${esc(bSub)}</span></div>`
                : ''
            }</div>
          </div>
        </div>

        <div class="mg-mt-actions">
          ${
            sc
              ? renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, 'mg-sm-highfive')
              : `<div class="mg-stone-dpad mg-mt-dpad">
                  <button type="button" class="mg-dpad-key up" data-sm-dir="up" ${disabled ? 'disabled' : ''}>▲</button>
                  <button type="button" class="mg-dpad-key left" data-sm-dir="left" ${disabled ? 'disabled' : ''}>◀</button>
                  <span class="mg-dpad-core">${activeRole==='A'?renderEspeonSvg():renderUmbreonSvg()}</span>
                  <button type="button" class="mg-dpad-key right" data-sm-dir="right" ${disabled ? 'disabled' : ''}>▶</button>
                  <button type="button" class="mg-dpad-key down" data-sm-dir="down" ${disabled ? 'disabled' : ''}>▼</button>
                </div>
                <span class="mk-emblem">${activeRole==="A"?MissionKit.icon("sun"):MissionKit.icon("moon")}${activeRole==="A"?"白晝":"黑夜"}
                  ${disabled ? '' : '<small><i></i>長按指認</small>'}</span>`
          }
        </div>
      </div>`;

    frame.root = container.firstElementChild;
    frame.pawns = [st.posA, st.posB];
    if (prev && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame.pawns.forEach(([x, y], i) => {
        const [px, py] = prev.pawns[i];
        if (Math.abs(px - x) + Math.abs(py - y) !== 1) return;
        const token = container.querySelector('.mg-mt-token.role-' + (i ? 'b' : 'a'));
        const tile = token.parentElement.getBoundingClientRect();
        const from = `${(px - x) * (tile.width + 4)}px ${(py - y) * (tile.height + 4)}px`;
        token.animate([{ translate: from }, { translate: '0px 0px' }], { duration: 135, easing: 'ease-out' });
      });
    }
    if (hazInfo) {
      slotLater(container, () => {
        frame.root.querySelectorAll('.mg-sm-ghost-peek,.mg-sm-emote').forEach(el => el.remove());
        if (hazInfo.type === 'abyss' && activeRole === 'B') {
          frame.root.querySelector('.chasm')?.classList.remove('chasm');
          frame.root.querySelector('.mg-mt-chasm-mark')?.remove();
        }
      }, 1150);
    }
    if (!disabled && !sc) bindShadowBoard(container, card, st, frame, isGmPreview);
    container.querySelector('#mg-sm-highfive')?.addEventListener('click', () => {
      if (disabled) return;
      playSfx('gate-click');
      onAction('readyNext', { role: activeRole, previewAll: isGmPreview });
    });

    const doMove = (dir) => {
      if (disabled || sc) return;
      if (activeRole === 'A') {
        instrumentTone(490, 150, 85, 0, .075, 'triangle');
      } else {
        instrumentTone(320, 200, 130);
        instrumentTone(285, 190, 230, 75, .027);
      }
      onAction('move', { role: activeRole, dir });
    };

    container.querySelectorAll('[data-sm-dir]').forEach((btn) => {
      btn.addEventListener('click', () => doMove(btn.dataset.smDir));
    });

    const swBtn = container.querySelector('#mg-sm-switch');
    if (swBtn) {
      swBtn.addEventListener('click', () => {
        ui.previewRole = activeRole === 'A' ? 'B' : 'A';
        playSfx('gate-click');
        renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
      });
    }

    const smResetBtn = container.querySelector('#mg-sm-reset');
    if (smResetBtn) {
      smResetBtn.addEventListener('click', () => {
        playSfx('pop');
        onAction('reset', {});
      });
    }

    if (!disabled && !sc) {
      activeMazeKeyHandler = (e) => {
        if (!container.isConnected || !container.getClientRects().length || document.querySelector('.mg-guide-overlay')) return;
        const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
        if (map[e.key]) {
          e.preventDefault();
          doMove(map[e.key]);
        }
      };
      window.addEventListener('keydown', activeMazeKeyHandler);
    }
  }

  function playGaRollSfx(dist, hitBall, docked) {
    try {
      const ctx = SoundDesk.context();
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const rollSec = .055 + Math.sqrt(dist) * .172;

      // 1. 機台微傾撥桿機械聲
      const pivOsc = ctx.createOscillator();
      const pivGain = ctx.createGain();
      pivOsc.type = 'triangle';
      pivOsc.frequency.setValueAtTime(300, t0);
      pivOsc.frequency.exponentialRampToValueAtTime(140, t0 + 0.055);
      pivGain.gain.setValueAtTime(0.08, t0);
      pivGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
      pivOsc.connect(pivGain).connect(SoundDesk.effects);
      pivOsc.start(t0);
      pivOsc.stop(t0 + 0.065);

      // 2. 球體在青銅軌道滾動的濾波摩擦聲 + 低頻共鳴
      const bufLen = Math.floor(ctx.sampleRate * (rollSec + 0.04));
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * 0.65;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(220, t0);
      bp.frequency.linearRampToValueAtTime(460, t0 + rollSec * 0.65);
      bp.frequency.linearRampToValueAtTime(240, t0 + rollSec);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t0);
      nGain.gain.linearRampToValueAtTime(0.16, t0 + 0.04);
      nGain.gain.setValueAtTime(0.14, t0 + rollSec * 0.8);
      nGain.gain.exponentialRampToValueAtTime(0.001, t0 + rollSec + 0.02);
      noiseSrc.connect(bp).connect(nGain).connect(SoundDesk.effects);
      noiseSrc.start(t0);
      noiseSrc.stop(t0 + rollSec + 0.03);

      const rumOsc = ctx.createOscillator();
      const rumGain = ctx.createGain();
      rumOsc.type = 'sine';
      rumOsc.frequency.setValueAtTime(92, t0);
      rumOsc.frequency.linearRampToValueAtTime(132, t0 + rollSec * 0.6);
      rumOsc.frequency.linearRampToValueAtTime(78, t0 + rollSec);
      rumGain.gain.setValueAtTime(0.001, t0);
      rumGain.gain.linearRampToValueAtTime(0.075, t0 + 0.05);
      rumGain.gain.exponentialRampToValueAtTime(0.001, t0 + rollSec);
      rumOsc.connect(rumGain).connect(SoundDesk.effects);
      rumOsc.start(t0);
      rumOsc.stop(t0 + rollSec + 0.01);

      // 3. 撞擊邊界／石柱沉穩止停聲
      const tHit = t0 + rollSec;
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(165, tHit);
      thud.frequency.exponentialRampToValueAtTime(46, tHit + 0.085);
      thudGain.gain.setValueAtTime(0.24, tHit);
      thudGain.gain.exponentialRampToValueAtTime(0.001, tHit + 0.095);
      thud.connect(thudGain).connect(SoundDesk.effects);
      thud.start(tHit);
      thud.stop(tHit + 0.1);

      // 4. 雙球互相卡位煞車清脆彈珠撞擊聲
      if (hitBall) {
        [1460, 2340].forEach((freq, idx) => {
          const clack = ctx.createOscillator();
          const cGain = ctx.createGain();
          clack.type = 'sine';
          clack.frequency.setValueAtTime(freq, tHit);
          clack.frequency.exponentialRampToValueAtTime(freq * 0.72, tHit + 0.065);
          cGain.gain.setValueAtTime(idx === 0 ? 0.16 : 0.09, tHit);
          cGain.gain.exponentialRampToValueAtTime(0.001, tHit + 0.075);
          clack.connect(cGain).connect(SoundDesk.effects);
          clack.start(tHit);
          clack.stop(tHit + 0.08);
        });
      }

      // 5. 停入星洞共振和弦
      if (docked) {
        const tDock = tHit + 0.03;
        [523.25, 659.25, 783.99].forEach((f, idx) => {
          const ch = ctx.createOscillator();
          const g = ctx.createGain();
          ch.type = 'sine';
          ch.frequency.setValueAtTime(f, tDock + idx * 0.025);
          g.gain.setValueAtTime(0.06, tDock + idx * 0.025);
          g.gain.exponentialRampToValueAtTime(0.001, tDock + idx * 0.025 + 0.28);
          ch.connect(g).connect(SoundDesk.effects);
          ch.start(tDock + idx * 0.025);
          ch.stop(tDock + idx * 0.025 + 0.3);
        });
      }
    } catch (_) {}
  }

  function renderGravityAstrolabe(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    const ui = getUiState(card.code, () => ({ previewRole: card.twinRole || 'A' }));
    const isGmPreview = isPreview || document.body.classList.contains('is-gm-preview');
    const activeRole = isGmPreview ? ui.previewRole : card.twinRole || 'A';
    const disabled = !isOwner || isSolved;

    const floorIdx = st.floorIdx || 0;
    const sc = !isSolved ? st.stageClear : null;
    const buildControlsHtml = () => {
      if (sc) {
        return renderCoopStageBanner(st.floorTitle, sc.praise) +
          renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, 'mg-ga-highfive');
      }
      return activeRole === 'A'
        ? `
          <div class="mg-ga-rocker axis-v role-a" id="mg-ga-rocker">
            <button type="button" class="mg-ga-paddle top" data-ga-dir="up" ${disabled ? 'disabled' : ''}>
              <span class="mg-ga-chevron">▲</span>
              <span class="mg-ga-lbl">北傾</span>
            </button>
            <div class="mg-ga-fulcrum">
              <span class="mg-ga-axis-dot"></span>
              <span class="mg-ga-axis-name">南北軸</span>
            </div>
            <button type="button" class="mg-ga-paddle bot" data-ga-dir="down" ${disabled ? 'disabled' : ''}>
              <span class="mg-ga-lbl">南傾</span>
              <span class="mg-ga-chevron">▼</span>
            </button>
          </div>`
        : `
          <div class="mg-ga-rocker axis-h role-b" id="mg-ga-rocker">
            <button type="button" class="mg-ga-paddle left" data-ga-dir="left" ${disabled ? 'disabled' : ''}>
              <span class="mg-ga-chevron">◀</span>
              <span class="mg-ga-lbl">西傾</span>
            </button>
            <div class="mg-ga-fulcrum">
              <span class="mg-ga-axis-dot"></span>
              <span class="mg-ga-axis-name">東西軸</span>
            </div>
            <button type="button" class="mg-ga-paddle right" data-ga-dir="right" ${disabled ? 'disabled' : ''}>
              <span class="mg-ga-lbl">東傾</span>
              <span class="mg-ga-chevron">▶</span>
            </button>
          </div>`;
    };

    const mountKey = card.code + '|' + floorIdx;
    let board = container.querySelector('#mg-ga-board');
    const viewKey = JSON.stringify([st, activeRole, disabled, isSolved, feedback?.type === 'err' && feedback.text]);
    if (board?._viewKey === viewKey && board?._mountKey === mountKey) return;
    clearMazeKeyboard();
    if (!board || board._mountKey !== mountKey) {
      const entering = !!board;
      board?._scene?.dispose();
      container.innerHTML = `
        <div class="mg-apparatus mg-ga-lab">
          <div class="mg-top-bar">
            <strong class="mk-level">${floorIdx+1}/3　${esc((st.floorTitle||'重力星盤').replace(/^\d+F[・\s]*/,""))}</strong>
            <div class="mg-top-right">
              ${isGmPreview ? '<button type="button" class="mg-tut-pill-btn" id="mg-ga-switch"></button>' : ''}
              <button type="button" class="mg-tut-pill-btn" id="mg-ga-reset">↺ 重置</button>
              ${tutBtnHtml()}
            </div>
          </div>
          <div class="mg-mt-status">
            <span class="mg-ga-target"></span>
            <span class="mg-led-pill" id="mg-ga-steps-pill"></span>
          </div>
          <div class="mg-ga-board-wrap">
            <div class="mg-opt-col-axis mg-ga-col-axis"><span></span><span>A</span><span>B</span><span>C</span><span>D</span><span>E</span></div>
            <div class="mg-opt-body">
              <div class="mg-opt-row-axis mg-ga-row-axis"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>
              <div class="mg-ga-board" id="mg-ga-board">
                <canvas role="img"></canvas>
              </div>
            </div>
          </div>
          <div class="mg-msg-slot"></div>
          <div class="mg-ga-controls"></div>
        </div>`;
      board = container.querySelector('#mg-ga-board');
      board._mountKey = mountKey;
      board._scene = window.AstrolabeScene.create(board.querySelector('canvas'), playGaRollSfx);
      if (entering && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        board.animate([{opacity:.25,scale:'.94'},{opacity:1,scale:'1'}],{duration:280,easing:'ease-out'});
      }
    }
    const changed = board._steps < st.steps;
    board._steps = st.steps;
    board._viewKey = viewKey;
    const vertical = activeRole === 'A';
    const goal = vertical ? st.goalA : st.goalB;
    const coord = p => 'ABCDE'[p[0]] + (p[1]+1);
    const target = container.querySelector('.mg-ga-target');
    target.className = 'mg-ga-target ' + (vertical ? 'red' : 'blue');
    target.textContent = (vertical ? '紅星洞 ' : '藍星洞 ') + coord(goal);
    board.querySelector('canvas').setAttribute('aria-label',
      `紅球 ${coord(st.posA)}，藍球 ${coord(st.posB)}，${target.textContent}，石柱 ${st.rocks.map(coord).join('、')}`);
    board._scene.update(st, vertical ? 0 : 1);
    container.querySelector('#mg-ga-steps-pill').textContent = `傾倒 ${st.steps} 步`;
    const message = container.querySelector('.mg-msg-slot');
    message.className = 'mg-msg-slot err';
    message.textContent = feedback?.type === 'err' ? feedback.text : '';
    const controls = container.querySelector('.mg-ga-controls');
    const controlKey = JSON.stringify([activeRole,disabled,sc]);
    if (controls._key !== controlKey) {
      controls._key = controlKey;
      controls.innerHTML = buildControlsHtml();
      const rocker = controls.querySelector('.mg-ga-rocker');
      if (rocker) window.CoopBoards.bindSwipe(rocker, dir =>
        rocker.querySelector(`[data-ga-dir="${dir}"]`)?.click());
    }
    if (sc && ui.lastStageAt !== sc.at) {
      ui.lastStageAt = sc.at;
      slotLater(container, () => {
        if (board.isConnected && controls.querySelector('.mg-coop-clear-banner')) playStageClearSfx();
      },changed ? 600 : 0);
    }

    const sw = container.querySelector('#mg-ga-switch');
    if (sw) {
      sw.textContent = vertical ? '⇄ 南北' : '⇄ 東西';
      sw.onclick = () => {
        ui.previewRole = vertical ? 'B' : 'A';
        playSfx('gate-click');
        renderIntoSlot(container,card,isOwner,isSolved,onAction,null,isPreview);
      };
    }
    const reset = container.querySelector('#mg-ga-reset');
    reset.disabled = disabled;
    reset.onclick = () => { playSfx('pop'); onAction('reset', {}); };
    const hf = container.querySelector('#mg-ga-highfive');
    if (hf) hf.onclick = () => {
      if (disabled) return;
      playSfx('gate-click');
      onAction('readyNext', {role:activeRole,previewAll:isGmPreview});
    };
    if (disabled || sc) return;
    const doTilt = dir => {
      const [dx,dy] = {up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[dir];
      const blocked = ([x,y],other) => {
        const nx=x+dx, ny=y+dy;
        return nx<0 || ny<0 || nx>=5 || ny>=5 ||
          [other,...st.rocks].some(([a,b]) => nx===a && ny===b);
      };
      if (blocked(st.posA,st.posB) && blocked(st.posB,st.posA)) {
        playSfx('gate-click');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          board.animate([{translate:'0 0'},{translate:`${dx*4}px ${dy*4}px`},{translate:'0 0'}],160);
        }
        return;
      }
      const rocker = controls.querySelector('.mg-ga-rocker');
      rocker.classList.add('rock-' + dir);
      slotLater(container, () => rocker.classList.remove('rock-' + dir), 155);
      onAction('tilt', {role:activeRole,dir});
    };
    controls.querySelectorAll('[data-ga-dir]').forEach(btn => {
      btn.onclick = () => doTilt(btn.dataset.gaDir);
    });
    const keys = vertical ? {ArrowUp:'up',ArrowDown:'down'} : {ArrowLeft:'left',ArrowRight:'right'};
    activeMazeKeyHandler = e => {
      if (!board.isConnected || !board.getClientRects().length || document.querySelector('.mg-guide-overlay')) return;
      if (keys[e.key]) {
        e.preventDefault();
        doTilt(keys[e.key]);
      }
    };
    window.addEventListener('keydown',activeMazeKeyHandler);
  }

  const renderAbraSvg = () => `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
    <polygon points="9,16 5,4 16,12" fill="#facc15" stroke="#854d0e" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="31,16 35,4 24,12" fill="#facc15" stroke="#854d0e" stroke-width="1.5" stroke-linejoin="round"/>
    <ellipse cx="20" cy="22" rx="13" ry="10.5" fill="#fde047" stroke="#854d0e" stroke-width="1.6"/>
    <ellipse cx="20" cy="26.5" rx="9" ry="5.5" fill="#fef08a"/>
    <path d="M12.5 20 L17 21.5 M27.5 20 L23 21.5" stroke="#422006" stroke-width="2" stroke-linecap="round"/>
    <rect x="15" y="13" width="10" height="4.5" rx="2" fill="#78350f"/>
    <circle cx="20" cy="15.2" r="1.4" fill="#38bdf8"/>
  </svg>`;

  const renderMewtwoSvg = () => `<svg viewBox="0 0 40 40" class="mg-mt-chibi">
    <rect x="11" y="5" width="4.5" height="9" rx="2" fill="#e9d5ff" stroke="#581c87" stroke-width="1.5"/>
    <rect x="24.5" y="5" width="4.5" height="9" rx="2" fill="#e9d5ff" stroke="#581c87" stroke-width="1.5"/>
    <circle cx="20" cy="22.5" r="12" fill="#f3e8ff" stroke="#581c87" stroke-width="1.6"/>
    <path d="M13 19 L17.5 21.5 L13.5 23 Z" fill="#a855f7"/>
    <path d="M27 19 L22.5 21.5 L26.5 23 Z" fill="#a855f7"/>
    <circle cx="15.5" cy="21" r="1.1" fill="#fff"/>
    <circle cx="24.5" cy="21" r="1.1" fill="#fff"/>
    <path d="M17.5 27.5 Q20 26 22.5 27.5" fill="none" stroke="#6b21a8" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`;

  const portalChargerSvg = () => `<svg class="mg-mt-plate-svg" viewBox="0 0 36 36" aria-hidden="true">
    <polygon points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5" fill="#451a03" stroke="#fbbf24" stroke-width="1.5"/>
    <polygon points="18,7 27,12.2 27,23.8 18,29 9,23.8 9,12.2" fill="#78350f" stroke="#fde047" stroke-width="1"/>
    <path d="M19.5 10 L13.5 19 H18 L16.5 26 L22.5 17 H18 Z" fill="#fef08a"/>
  </svg>`;

  const portalSocketSvg = (ok, needCharge) => {
    const ring = ok ? '#34d399' : needCharge ? '#fbbf24' : '#f59e0b';
    const fill = ok ? 'rgba(6, 95, 70, 0.72)' : 'rgba(15, 23, 42, 0.78)';
    const inner = ok ? '#a7f3d0' : '#fde68a';
    return `<svg class="mg-pb-goal-svg ${ok ? 'ok' : ''}" viewBox="0 0 36 36" aria-hidden="true">
      <rect x="3" y="3" width="30" height="30" rx="6" fill="${fill}" stroke="${ring}" stroke-width="1.8" ${ok ? '' : 'stroke-dasharray="4 2.5"'}/>
      <path d="M3 10 V5 Q3 3 5 3 H10 M26 3 H31 Q33 3 33 5 V10 M3 26 V31 Q3 33 5 33 H10 M26 33 H31 Q33 33 33 31 V26" fill="none" stroke="${inner}" stroke-width="2" stroke-linecap="round"/>
      <rect x="11" y="11" width="14" height="14" rx="3" fill="none" stroke="${ring}" stroke-width="1.2" opacity="0.78"/>
      ${
        needCharge && !ok
          ? '<path d="M19 12 L15 18 H18 L17 24 L21 18 H18 Z" fill="#fde047"/>'
          : `<rect x="15" y="15" width="6" height="6" rx="1.5" fill="${inner}" opacity="${ok ? '0.95' : '0.65'}"/>`
      }
    </svg>`;
  };

  function renderPbTokenSvg(role) {
    if (role === 'A') {
      // 噴火龍立繪徽章（雙角、龍吻、熾焰光環）
      return `<svg viewBox="0 0 44 44" aria-hidden="true">
        <defs>
          <radialGradient id="pbCharBg" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stop-color="#fde047"/>
            <stop offset="52%" stop-color="#f97316"/>
            <stop offset="100%" stop-color="#991b1b"/>
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="20" fill="url(#pbCharBg)" stroke="#fef08a" stroke-width="2.2"/>
        <!-- 雙角 -->
        <path d="M13 15 L8 5 L18 11 Z" fill="#ea580c" stroke="#7c2d12" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M31 15 L36 5 L26 11 Z" fill="#ea580c" stroke="#7c2d12" stroke-width="1.2" stroke-linejoin="round"/>
        <!-- 龍頭與下顎 -->
        <path d="M12 20 C12 12 32 12 32 20 C32 27 29 33 22 34 C15 33 12 27 12 20 Z" fill="#fb923c" stroke="#7c2d12" stroke-width="1.3"/>
        <path d="M15 26 Q22 33 29 26 Q26 32 22 33 Q18 32 15 26 Z" fill="#fef3c7"/>
        <!-- 銳利雙眼 -->
        <path d="M14.5 19 L19.5 21 L15.5 22.5 Z" fill="#ffffff"/>
        <circle cx="17.3" cy="21" r="1.2" fill="#0f766e"/>
        <path d="M29.5 19 L24.5 21 L28.5 22.5 Z" fill="#ffffff"/>
        <circle cx="26.7" cy="21" r="1.2" fill="#0f766e"/>
        <!-- 鼻孔與火焰微光 -->
        <circle cx="20" cy="25.5" r="0.9" fill="#7c2d12"/>
        <circle cx="24" cy="25.5" r="0.9" fill="#7c2d12"/>
        <path d="M19 35.5 Q22 39 25 35.5 Q22 37 19 35.5 Z" fill="#fef08a"/>
      </svg>`;
    }
    // 水箭龜立繪徽章（雙肩水砲、龜殼邊框、水藍護盾）
    return `<svg viewBox="0 0 44 44" aria-hidden="true">
      <defs>
        <radialGradient id="pbBlasBg" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stop-color="#bae6fd"/>
          <stop offset="52%" stop-color="#2563eb"/>
          <stop offset="100%" stop-color="#1e3a8a"/>
        </radialGradient>
      </defs>
      <circle cx="22" cy="22" r="20" fill="url(#pbBlasBg)" stroke="#bae6fd" stroke-width="2.2"/>
      <!-- 雙肩水砲 -->
      <rect x="6.5" y="9" width="6.5" height="10" rx="2" transform="rotate(-20 10 14)" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>
      <rect x="31" y="9" width="6.5" height="10" rx="2" transform="rotate(20 34 14)" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>
      <!-- 龜殼弧線 -->
      <path d="M10 26 Q22 18 34 26 L32 34 Q22 38 12 34 Z" fill="#92400e" stroke="#f8fafc" stroke-width="1.5"/>
      <!-- 頭部與耳鰭 -->
      <path d="M13 18 L10 13 L16 15 Z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1"/>
      <path d="M31 18 L34 13 L28 15 Z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1"/>
      <ellipse cx="22" cy="23" rx="9.5" ry="8.5" fill="#60a5fa" stroke="#1e3a8a" stroke-width="1.3"/>
      <!-- 下顎淡黃 -->
      <path d="M14.5 26 Q22 32 29.5 26 Q26 30.5 22 31 Q18 30.5 14.5 26 Z" fill="#fef3c7"/>
      <!-- 堅定雙眼 -->
      <path d="M15.5 20.5 L19.8 21.8 L16 23.2 Z" fill="#ffffff"/>
      <circle cx="17.8" cy="21.9" r="1.2" fill="#7c2d12"/>
      <path d="M28.5 20.5 L24.2 21.8 L28 23.2 Z" fill="#ffffff"/>
      <circle cx="26.2" cy="21.9" r="1.2" fill="#7c2d12"/>
    </svg>`;
  }

  function renderPbWallSvg() {
    return `<svg class="mg-phb-wall-svg" viewBox="0 0 48 48" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="0" width="48" height="48" rx="6" fill="#1e293b"/>
      <rect x="2" y="2" width="21" height="13" rx="2" fill="#475569" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="25" y="2" width="21" height="13" rx="2" fill="#334155" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="2" y="17.5" width="12" height="13" rx="2" fill="#334155" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="16" y="17.5" width="16" height="13" rx="2" fill="#475569" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="34" y="17.5" width="12" height="13" rx="2" fill="#334155" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="2" y="33" width="21" height="13" rx="2" fill="#475569" stroke="#0f172a" stroke-width="1.5"/>
      <rect x="25" y="33" width="21" height="13" rx="2" fill="#334155" stroke="#0f172a" stroke-width="1.5"/>
      <path d="M3 4 H22 M26 4 H45 M17 19.5 H31 M3 35 H22" stroke="rgba(226,232,240,0.32)" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`;
  }

  function renderPbStairsSvg(unlocked, dockedCount) {
    const stepFill = unlocked ? (dockedCount >= 2 ? '#4ade80' : '#fbbf24') : '#94a3b8';
    const stepSide = unlocked ? (dockedCount >= 2 ? '#15803d' : '#b45309') : '#475569';
    const bgGlow = unlocked ? 'rgba(251, 191, 36, 0.2)' : 'rgba(148, 163, 184, 0.12)';
    return `<svg class="mg-phb-stairs-svg ${unlocked ? 'unlocked' : 'locked'}" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="3" y="3" width="42" height="42" rx="7" fill="${bgGlow}" stroke="${stepFill}" stroke-width="1.8" stroke-dasharray="${unlocked ? 'none' : '4 3'}"/>
      <!-- 階梯立體側影與踏面 -->
      <path d="M8 38 H40 V12 H32 V18.5 H24 V25 H16 V31.5 H8 Z" fill="${stepSide}"/>
      <rect x="8" y="31.5" width="32" height="4" rx="1" fill="${stepFill}"/>
      <rect x="16" y="25" width="24" height="4" rx="1" fill="${stepFill}"/>
      <rect x="24" y="18.5" width="16" height="4" rx="1" fill="${stepFill}"/>
      <rect x="32" y="12" width="8" height="4" rx="1" fill="${stepFill}"/>
      <!-- 上樓箭頭 -->
      <path d="M14 20 L21 11 L21 16 L24 16 L24 8 L16 8 L16 11 L19 11 L11.5 18 Z" fill="${unlocked ? '#fef08a' : '#cbd5e1'}"/>
    </svg>`;
  }

  function playPhbSfx(kind) {
    try {
      const ctx = SoundDesk.context();
      if (!ctx) return;
      const now = ctx.currentTime;

      if (kind === 'fall') {
        // 1.1s 卡通下滑墜落哨音 + 落底砰聲
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(760, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.88);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
        osc.connect(gain);
        gain.connect(SoundDesk.effects);
        osc.start(now);
        osc.stop(now + 0.94);

        const thud = ctx.createOscillator();
        const tg = ctx.createGain();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime(130, now + 0.84);
        thud.frequency.exponentialRampToValueAtTime(42, now + 1.08);
        tg.gain.setValueAtTime(0.001, now + 0.84);
        tg.gain.linearRampToValueAtTime(0.24, now + 0.87);
        tg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
        thud.connect(tg);
        tg.connect(SoundDesk.effects);
        thud.start(now + 0.84);
        thud.stop(now + 1.12);
        return;
      }

      if (kind === 'tether') {
        // 0.5s 鎖鏈／橡皮筋繃緊彈回音
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.linearRampToValueAtTime(360, now + 0.14);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.48);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.13, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(gain);
        gain.connect(SoundDesk.effects);
        osc.start(now);
        osc.stop(now + 0.52);
        return;
      }

      if (kind === 'bump') {
        // 0.42s 撞牆悶響
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(155, now);
        osc.frequency.exponentialRampToValueAtTime(62, now + 0.36);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.connect(gain);
        gain.connect(SoundDesk.effects);
        osc.start(now);
        osc.stop(now + 0.42);
        return;
      }

      if (kind === 'key') {
        // 0.85s 取得聖火鑰匙四音琶音
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          const t0 = now + idx * 0.11;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.16, t0 + 0.03);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
          osc.connect(g);
          g.connect(SoundDesk.effects);
          osc.start(t0);
          osc.stop(t0 + 0.45);
        });
      }
    } catch (_) {}
  }

  function renderPhaseBridge(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    const ui = getUiState(card.code, () => ({ previewRole: card.twinRole || 'A', lastPlayedFxId: 0 }));
    const isGmPreview = isPreview || document.body.classList.contains('is-gm-preview');
    const activeRole = isGmPreview ? ui.previewRole : card.twinRole || 'A';

    ui.afterFall = () => {
      if (guideTargets.get(container)?.card === card && container.querySelector('.mg-phb-temple')) {
        renderIntoSlot(container, card, isOwner, isSolved, onAction, feedback, isPreview);
      }
    };
    // 檢查是否有新的墜落／鑰匙演出事件（Show, Don't Just Tell）
    const fx = st.lastFx || null;
    const isNewFall = !!(fx && fx.kind === 'fall' && fx.id && ui.lastPlayedFxId !== fx.id);
    const isNewKey = !!(fx && fx.kind === 'key' && fx.id && ui.lastPlayedFxId !== fx.id);
    if (isNewFall) {
      ui.lastPlayedFxId = fx.id;
      ui.fallShow = { ...fx };
      playPhbSfx('fall');
      if (ui.fallTimer) clearTimeout(ui.fallTimer);
      ui.fallTimer = setTimeout(() => {
        ui.fallShow = null;
        ui.fallTimer = null;
        ui.afterFall();
      }, 1180);
    } else if (isNewKey) {
      ui.lastPlayedFxId = fx.id;
      ui.keyBurst = { at: fx.at, until: Date.now() + 950 };
      playPhbSfx('key');
    }

    const fallShow = ui.fallShow || null;
    const disabled = !isOwner || isSolved || !!fallShow;
    const oldBoard = container.querySelector('#mg-phb-board');
    const viewKey = JSON.stringify([card.code, st, activeRole, disabled, isSolved, fallShow, feedback?.type === 'err' && feedback.text]);
    if (oldBoard?._viewKey === viewKey) return;
    clearMazeKeyboard();

    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const floorIdx = st.floorIdx || 0;
    const isFinalFloor = floorIdx >= (st.totalFloors || 3) - 1;
    const redOn = fallShow ? !!fallShow.prevRedOn : !!st.redOn;
    const blueOn = fallShow ? !!fallShow.prevBlueOn : !!st.blueOn;
    const showPosA = fallShow ? fallShow.prevPosA : st.posA;
    const showPosB = fallShow ? fallShow.prevPosB : st.posB;
    const sc = !isSolved && !fallShow ? st.stageClear : null;
    const buildControlsHtml = () => {
      if (sc) {
        return renderCoopStageBanner(st.floorTitle, sc.praise) +
          renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, 'mg-phb-highfive');
      }
      return `
        <div class="mg-stone-dpad mg-mt-dpad">
          <button type="button" class="mg-dpad-key up" data-phb-dir="up" ${disabled ? 'disabled' : ''}>▲</button>
          <button type="button" class="mg-dpad-key left" data-phb-dir="left" ${disabled ? 'disabled' : ''}>◀</button>
          <span class="mg-dpad-core">${renderPbTokenSvg(activeRole)}</span>
          <button type="button" class="mg-dpad-key right" data-phb-dir="right" ${disabled ? 'disabled' : ''}>▶</button>
          <button type="button" class="mg-dpad-key down" data-phb-dir="down" ${disabled ? 'disabled' : ''}>▼</button>
        </div>`;
    };

    const triggerLocalAnim = (clsName, durMs, alsoChainSnap) => {
      const tokEl = container.querySelector(activeRole === 'A' ? '#mg-phb-tok-a' : '#mg-phb-tok-b');
      if (tokEl) {
        tokEl.classList.remove('bump-up', 'bump-down', 'bump-left', 'bump-right', 'tether-up', 'tether-down', 'tether-left', 'tether-right');
        void tokEl.offsetWidth;
        tokEl.classList.add(clsName);
        slotLater(container, () => tokEl.classList.remove(clsName), durMs);
      }
      if (alsoChainSnap) {
        const chainEl = container.querySelector('.mg-phb-chain-svg');
        if (chainEl) {
          chainEl.classList.remove('snap-shake');
          void chainEl.offsetWidth;
          chainEl.classList.add('snap-shake');
          slotLater(container, () => chainEl.classList.remove('snap-shake'), durMs);
        }
      }
    };

    const bindInteractions = () => {
      const doMove = (dir) => {
        if (disabled || sc) return;
        const block = obstruction(dir);
        if (block) {
          playPhbSfx(block);
          triggerLocalAnim(`${block}-${dir}`, block === 'tether' ? 580 : 480, block === 'tether');
          return;
        }
        playSfx('pop');
        onAction('move', { role: activeRole, dir });
      };

      container.querySelectorAll('[data-phb-dir]').forEach((btn) => {
        btn.onclick = () => doMove(btn.dataset.phbDir);
      });

      container.querySelectorAll('.mg-phb-cell[data-x][data-y]').forEach((cell) => {
        cell.onclick = () => {
          if (disabled || sc) return;
          const tx = Number(cell.dataset.x);
          const ty = Number(cell.dataset.y);
          const myPos = activeRole === 'A' ? st.posA : st.posB;
          const dx = tx - myPos[0];
          const dy = ty - myPos[1];
          if (Math.abs(dx) + Math.abs(dy) !== 1) return;
          const dir = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
          doMove(dir);
        };
      });

      const swBtn = container.querySelector('#mg-phb-switch');
      if (swBtn) {
        swBtn.onclick = () => {
          ui.previewRole = activeRole === 'A' ? 'B' : 'A';
          playSfx('gate-click');
          renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
        };
      }

      const resetBtn = container.querySelector('#mg-phb-reset');
      if (resetBtn) {
        resetBtn.onclick = () => {
          playSfx('pop');
          onAction('reset', {});
        };
      }

      const hfBtn = container.querySelector('#mg-phb-highfive');
      if (hfBtn) {
        hfBtn.onclick = () => {
          if (disabled) return;
          playSfx('gate-click');
          onAction('readyNext', { role: activeRole, previewAll: isGmPreview });
        };
      }

      if (!disabled && !sc) {
        activeMazeKeyHandler = (e) => {
          if (!container.isConnected || !container.getClientRects().length || document.querySelector('.mg-guide-overlay')) return;
          const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
          if (map[e.key]) {
            e.preventDefault();
            doMove(map[e.key]);
          }
        };
        window.addEventListener('keydown', activeMazeKeyHandler);
      }
    };

    const grid = st.grid || [];
    const H = grid.length || 6;
    const W = grid[0]?.length || 6;
    const goalPos = st.goal || st.goalA;
    const maxDist = st.maxDist || 3;
    const curDist = Math.abs(showPosA[0] - showPosB[0]) + Math.abs(showPosA[1] - showPosB[1]);
    const coStand = samePos(showPosA, showPosB);
    const dockedCount = (samePos(showPosA, goalPos) ? 1 : 0) + (samePos(showPosB, goalPos) ? 1 : 0);
    const showKeyBurst = !!(ui.keyBurst && Date.now() < ui.keyBurst.until);

    const mine = activeRole === 'A' ? showPosA : showPosB;
    const mate = activeRole === 'A' ? showPosB : showPosA;
    const controlled = activeRole === 'A' ? 'B' : 'R';
    const bridgeOn = controlled === 'B' ? blueOn : redOn;
    const bridgeName = controlled === 'B' ? '藍橋' : '紅橋';
    const mateOnBridge = bridgeOn && grid[mate[1]][mate[0]] === controlled;
    const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    // 只用本機可見的橋判斷風險，不暗示深淵下的橋能否通行。
    function obstruction(dir) {
      const [dx, dy] = dirs[dir];
      const x = mine[0] + dx, y = mine[1] + dy;
      const tile = grid[y]?.[x];
      if (!tile || tile === '#' || tile === controlled ||
          (samePos([x, y], mate) && !samePos([x, y], goalPos))) return 'bump';
      if (Math.abs(x - mate[0]) + Math.abs(y - mate[1]) > maxDist) return 'tether';
      return '';
    }
    const prev = oldBoard?._phase;
    const moved = prev && prev.floorIdx === floorIdx && !prev.fall && !fallShow &&
      prev.steps + 1 === st.steps && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pulse = moved && prev.role === activeRole && prev.bridgeOn !== bridgeOn;

    let cellsHtml = '';
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const ch = grid[y][x];
        const p = [x, y];
        const isWall = ch === '#';
        const isFallSpot = !!(fallShow && samePos(p, fallShow.at));
        // 反置雙拼視野：兩邊都顯示深淵！噴火龍(A)見藍橋、紅橋顯示為暗黑深淵；水箭龜(B)見紅橋、藍橋顯示為暗黑深淵
        const seeRed = ch === 'R' && (activeRole === 'B' || isFallSpot);
        const seeBlue = ch === 'B' && (activeRole === 'A' || isFallSpot);
        const isHiddenAbyss = (ch === 'R' || ch === 'B') && !seeRed && !seeBlue;
        const isSolid = (seeRed && redOn) || (seeBlue && blueOn) || (!isWall && !seeRed && !seeBlue && !isHiddenAbyss);
        const isGoal = samePos(p, goalPos);
        const showKey = st.keyPos && !st.hasKey && samePos(p, st.keyPos);
        const isKeyBurstCell = showKeyBurst && samePos(p, ui.keyBurst.at);
        const cls = [
          'mg-phb-cell',
          isWall ? 'wall' : seeRed ? 'bridge-r' : seeBlue ? 'bridge-b' : isHiddenAbyss ? 'abyss' : 'stone',
          !isWall && !isHiddenAbyss ? (isSolid ? 'solid' : 'void') : '',
          isFallSpot ? 'fall-reveal' : '',
          isGoal && !st.hasKey ? 'goal-locked' : '',
          isGoal && dockedCount > 0 ? 'docked' : '',
        ].filter(Boolean).join(' ');

        let inner = '';
        if (isWall) inner += renderMtWallSvg();
        if (isGoal) inner += isFinalFloor ? renderMtPortalSvg('gold') : renderMtStairsSvg('gold');
        if (showKey) inner += `<span class="mg-phb-key">🔑</span>`;
        if (isFallSpot) inner += `<span class="mg-phb-fall-splash">💥</span>`;
        if (isKeyBurstCell) inner += `<span class="mg-phb-key-burst">🔑✨</span>`;
        cellsHtml += `<div class="${cls}" data-x="${x}" data-y="${y}">${inner}</div>`;
      }
    }

    // 兩端跟著棋子移動。距離短時鏈節下垂，三格時拉直。
    const chainColor = curDist >= maxDist ? '#ff946b' : curDist === maxDist - 1 ? '#ffda84' : '#c4e5ff';
    const links = Math.ceil(Math.hypot(showPosA[0]-showPosB[0], showPosA[1]-showPosB[1]) * 5);
    function linkAt(a, b, i) {
      const t = (i + .5) / links;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const slack = Math.max(0, maxDist - Math.abs(dx) - Math.abs(dy)) * 13;
      const bow = 4 * t * (1 - t) * slack;
      const side = Math.abs(dy) > Math.abs(dx);
      const x = (a[0] + dx * t) * 100 + 50 + (side ? bow : 0);
      const y = (a[1] + dy * t) * 100 + 50 + (side ? 0 : bow);
      const slope = 4 * (1 - 2 * t) * slack;
      const angle = Math.atan2(dy * 100 + (side ? 0 : slope), dx * 100 + (side ? slope : 0));
      return `translate(${x}px,${y}px) rotate(${angle}rad)`;
    }
    const chainSvgHtml = !coStand
      ? `<svg class="mg-phb-chain-svg ${curDist >= maxDist ? 'tense' : ''}" viewBox="0 0 ${W * 100} ${H * 100}" preserveAspectRatio="none" aria-hidden="true">
          ${Array.from({length: links}, (_, i) => `<g style="transform:${linkAt(showPosA,showPosB,i)}">
            <ellipse rx="13" ry="${i%2 ? 3 : 7}" fill="none" stroke="#0b101e" stroke-width="9"/>
            <ellipse rx="13" ry="${i%2 ? 3 : 7}" fill="none" stroke="${chainColor}" stroke-width="5"/>
          </g>`).join('')}
        </svg>`
      : '';

    const aFalling = !!(fallShow && fallShow.victimRole === 'A');
    const bFalling = !!(fallShow && fallShow.victimRole === 'B');
    const tokenLayerHtml = `
      <div class="mg-phb-token-layer" aria-hidden="true">
        ${chainSvgHtml}
        <div class="mg-phb-token role-a ${activeRole === 'A' ? 'mine' : ''} ${coStand ? 'co-left' : ''} ${aFalling ? 'falling' : ''}" id="mg-phb-tok-a" style="--px:${showPosA[0]};--py:${showPosA[1]};">
          ${renderPbTokenSvg('A')}
        </div>
        <div class="mg-phb-token role-b ${activeRole === 'B' ? 'mine' : ''} ${coStand ? 'co-right' : ''} ${bFalling ? 'falling' : ''}" id="mg-phb-tok-b" style="--px:${showPosB[0]};--py:${showPosB[1]};">
          ${renderPbTokenSvg('B')}
        </div>
      </div>`;

    const rolePill = isGmPreview
      ? `<button type="button" class="mg-tut-pill-btn" id="mg-phb-switch">⇄ ${activeRole === 'A' ? '🔥 噴火龍' : '💧 水箭龜'}</button>`
      : `<span class="mg-led-pill ${activeRole === 'A' ? 'warn' : 'lit'}">${activeRole === 'A' ? '🔥 噴火龍' : '💧 水箭龜'}</span>`;

    const keyPill = st.keyPos
      ? `<span class="mg-led-pill ${st.hasKey ? 'lit' : 'warn'}">${st.hasKey ? '🔑 已取' : '🔑 未取'}</span>`
      : '';

    const chainPill = `<span class="mg-led-pill ${curDist >= maxDist ? 'warn' : 'lit'}"><span class="mk-links" aria-hidden="true">${Array.from({length:maxDist},(_,i)=>`<i class="${i<curDist?'lit':''}"></i>`).join('')}</span> 鎖鏈 ${curDist}/${maxDist}</span>`;

    if (sc && ui.lastStageAt !== sc.at) {
      ui.lastStageAt = sc.at;
      playStageClearSfx();
    }
    container.innerHTML = `
      <div class="mg-apparatus mg-phb-temple">
        <div class="mg-top-bar">
          <strong class="mk-level">${(st.floorIdx||0)+1}/3　${esc((st.floorTitle||'相位神殿').replace(/^\d+F[・\s]*/,""))}</strong>
          <div class="mg-top-right">
            ${rolePill}
            <button type="button" class="mg-tut-pill-btn" id="mg-phb-reset" ${disabled ? 'disabled' : ''}>↺ 重置</button>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-mt-status mg-phb-status">

          <span class="mg-led-pill phb-switch ${mateOnBridge ? 'at-risk' : ''} ${controlled === 'B' ? 'blue' : 'red'}" aria-live="polite">
            ${mateOnBridge ? '先讓隊友下橋' : `一步 ⇄ ${bridgeName}・${bridgeOn ? '開' : '關'}`}
          </span>
          ${chainPill}
          ${keyPill}
        </div>

        <div class="mg-phb-board-wrap">
          <div class="mg-opt-col-axis mg-phb-col-axis"><span></span><span>A</span><span>B</span><span>C</span><span>D</span><span>E</span><span>F</span></div>
          <div class="mg-opt-body">
            <div class="mg-opt-row-axis mg-phb-row-axis"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></div>
            <div class="mg-phb-board ${controlled === 'B' ? 'blue' : 'red'} ${activeRole === 'B' ? (redOn ? 'phase-red' : '') : (blueOn ? 'phase-blue' : '')} ${sc ? 'stage-clear' : ''} ${isSolved ? 'solved' : ''}" id="mg-phb-board">
              ${cellsHtml}
              ${tokenLayerHtml}
            </div>
          </div>
        </div>

        ${feedback?.type === 'err' ? `<div class="mg-msg-slot err"><span>${esc(feedback.text)}</span></div>` : ''}

        <div class="mg-phb-controls">
          ${buildControlsHtml()}
        </div>
      </div>
    `;

    const board = container.querySelector('#mg-phb-board');
    board._viewKey = viewKey;
    board._phase = { floorIdx, role: activeRole, steps: st.steps, bridgeOn,
      a: [...showPosA], b: [...showPosB], fall: !!fallShow };
    if (mateOnBridge && !disabled) {
      container.querySelectorAll('[data-phb-dir]').forEach(btn => {
        if (obstruction(btn.dataset.phbDir)) return;
        btn.classList.add('bridge-risk');
        btn.title = `移動會關閉隊友腳下的${bridgeName}`;
        btn.setAttribute('aria-label', btn.textContent + ' ' + btn.title);
      });
    }
    if (moved) {
      const timing = { duration: 185, easing: 'ease-out' };
      for (const [role, pos] of [['a', showPosA], ['b', showPosB]]) {
        const [x, y] = prev[role];
        if (samePos(prev[role], pos)) continue;
        const token = board.querySelector('#mg-phb-tok-' + role);
        const shift = (token.parentElement.clientWidth + 4) / W;
        token.animate([{ translate: `${(x-pos[0])*shift}px ${(y-pos[1])*shift}px` }, { translate: '0 0' }], timing);
      }
      board.querySelectorAll('.mg-phb-chain-svg g').forEach((el, i) => {
        el.animate([{transform:linkAt(prev.a,prev.b,i)}, {transform:el.style.transform}], timing);
      });
      if (pulse) {
        board.querySelectorAll('.mg-phb-cell:not(.abyss,.wall)').forEach(cell => {
          const delay = 75 + 48 * Math.hypot(cell.dataset.x - mine[0], cell.dataset.y - mine[1]);
          const bridge = cell.matches('.bridge-b,.bridge-r');
          cell.animate([{opacity:0}, {opacity:bridge ? .95 : .36}, {opacity:0}],
            {pseudoElement:'::after', delay, duration:bridge ? 350 : 210});
          if (bridge) cell.animate([{ opacity: bridgeOn ? .23 : 1 }, { opacity: bridgeOn ? 1 : .23 }],
            {pseudoElement:'::before', fill:'backwards', delay, duration:180});
        });
      }
    }
    bindInteractions();
  }

  // ===== 齒輪密室（Gear Vault：齒輪怪 × 耿鬼）=====
  function renderGvGengarSvg() {
    return `<svg class="mg-gv-gengar-svg" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
      <defs>
        <radialGradient id="gvGengarG" cx="38%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#a855f7"/>
          <stop offset="60%" stop-color="#6d28d9"/>
          <stop offset="100%" stop-color="#3b0764"/>
        </radialGradient>
      </defs>
      <path d="M8 15 L6 5 L15 11 L20 7 L25 11 L34 5 L32 15 C35 19 35 28 31 33 L27 36 L23 33 L20 35 L17 33 L13 36 L9 33 C5 28 5 19 8 15 Z"
            fill="url(#gvGengarG)" stroke="#e9d5ff" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="11,17 18,20 12,21.5" fill="#ef4444"/>
      <polygon points="29,17 22,20 28,21.5" fill="#ef4444"/>
      <circle cx="14.2" cy="19.4" r="1" fill="#1e1b4b"/>
      <circle cx="25.8" cy="19.4" r="1" fill="#1e1b4b"/>
      <path d="M12 24.5 Q20 30.5 28 24.5 Q20 27.2 12 24.5 Z" fill="#f8fafc" stroke="#3b0764" stroke-width="0.9"/>
      <line x1="16" y1="26" x2="16" y2="28.3" stroke="#3b0764" stroke-width="0.9"/>
      <line x1="20" y1="26.5" x2="20" y2="29" stroke="#3b0764" stroke-width="0.9"/>
      <line x1="24" y1="26" x2="24" y2="28.3" stroke="#3b0764" stroke-width="0.9"/>
    </svg>`;
  }

  function renderGvGearWheelSvg(color, idx) {
    const palettes = {
      gold: {
        rimHi: '#fde68a', rimMid: '#d97706', rimLo: '#78350f',
        bodyHi: 'rgba(245, 158, 11, 0.24)', bodyLo: 'rgba(120, 53, 15, 0.34)',
        spoke: '#f59e0b', rivet: '#fef3c7', hubHi: '#fbbf24', hubLo: '#92400e',
      },
      blue: {
        rimHi: '#bae6fd', rimMid: '#0284c7', rimLo: '#1e3a8a',
        bodyHi: 'rgba(56, 189, 248, 0.24)', bodyLo: 'rgba(12, 74, 110, 0.36)',
        spoke: '#38bdf8', rivet: '#e0f2fe', hubHi: '#7dd3fc', hubLo: '#0369a1',
      },
      emerald: {
        rimHi: '#a7f3d0', rimMid: '#059669', rimLo: '#064e3b',
        bodyHi: 'rgba(52, 211, 153, 0.24)', bodyLo: 'rgba(6, 78, 59, 0.36)',
        spoke: '#34d399', rivet: '#d1fae5', hubHi: '#6ee7b7', hubLo: '#047857',
      },
    };
    const p = palettes[color] || palettes.gold;
    const uid = `gv_${color}_${idx}`;
    // 16 齒斜角梯形鐘錶齒牙（相鄰輪偏移 11.25° 即可真正齒牙交錯咬合）
    let teeth = '';
    for (let i = 0; i < 16; i++) {
      const ang = i * 22.5;
      teeth += `<polygon points="46.6,1.5 53.4,1.5 55.2,10.5 44.8,10.5" fill="url(#${uid}_rim)" stroke="${p.rimLo}" stroke-width="0.7" transform="rotate(${ang} 50 50)"/>`;
    }
    let rivets = '';
    for (let i = 0; i < 8; i++) {
      const ang = i * 45 + 22.5;
      rivets += `<circle cx="50" cy="14.5" r="1.45" fill="${p.rivet}" opacity="0.88" transform="rotate(${ang} 50 50)"/>`;
    }
    return `<svg class="mg-gv-wheel-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${uid}_rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${p.rimHi}"/>
          <stop offset="48%" stop-color="${p.rimMid}"/>
          <stop offset="100%" stop-color="${p.rimLo}"/>
        </linearGradient>
        <radialGradient id="${uid}_body" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="${p.bodyHi}"/>
          <stop offset="100%" stop-color="${p.bodyLo}"/>
        </radialGradient>
      </defs>
      ${teeth}
      <circle cx="50" cy="50" r="41.5" fill="url(#${uid}_body)" stroke="url(#${uid}_rim)" stroke-width="4.2"/>
      <circle cx="50" cy="50" r="35.5" fill="none" stroke="${p.rimHi}" stroke-width="1" opacity="0.55"/>
      <circle cx="50" cy="50" r="32" fill="none" stroke="${p.rimLo}" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.75"/>
      <!-- 十字機械輻條 -->
      <path d="M47 15 L53 15 L52 40 L48 40 Z M47 85 L53 85 L52 60 L48 60 Z M15 47 L15 53 L40 52 L40 48 Z M85 47 L85 53 L60 52 L60 48 Z" fill="url(#${uid}_rim)" opacity="0.55"/>
      ${rivets}
      <circle cx="50" cy="50" r="11.5" fill="url(#${uid}_rim)" stroke="${p.rimLo}" stroke-width="1.4"/>
      <circle cx="50" cy="50" r="6.5" fill="#0f172a" stroke="${p.rimHi}" stroke-width="1.2"/>
    </svg>`;
  }

  function renderGvClutchSvg(active) {
    // 2.5D 工業黃銅底座＋深槽滑軌＋立體拉桿與金屬球頭（未踩：左傾橘紅鎖定；踩下：右扳翡翠發光脫鉤）
    const id = active ? 'on' : 'off';
    const led = active ? '#34d399' : '#f59e0b';
    const knobHi = active ? '#d1fae5' : '#fef3c7';
    const knobMid = active ? '#10b981' : '#ea580c';
    const knobLo = active ? '#065f46' : '#7c2d12';
    const plateStroke = active ? '#6ee7b7' : '#fbbf24';
    return `<svg class="mg-gv-clutch-svg ${active ? 'active' : ''}" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="gvClBase_${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#64748b"/>
          <stop offset="55%" stop-color="#334155"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
        <linearGradient id="gvClPlinth_${id}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="50%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#090d16"/>
        </linearGradient>
        <linearGradient id="gvClRod_${id}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="45%" stop-color="#cbd5e1"/>
          <stop offset="100%" stop-color="#475569"/>
        </linearGradient>
        <radialGradient id="gvClKnob_${id}" cx="32%" cy="28%" r="68%">
          <stop offset="0%" stop-color="${knobHi}"/>
          <stop offset="48%" stop-color="${knobMid}"/>
          <stop offset="100%" stop-color="${knobLo}"/>
        </radialGradient>
      </defs>
      <!-- 2.5D 地面投影 -->
      <ellipse cx="24" cy="40.5" rx="18" ry="4.5" fill="rgba(0,0,0,0.55)"/>
      <!-- 2.5D 金屬底座側面厚度 -->
      <path d="M8 31 L40 31 L42 38 Q42 40.5 39 40.5 L9 40.5 Q6 40.5 6 38 Z" fill="url(#gvClPlinth_${id})" stroke="#0f172a" stroke-width="1"/>
      <!-- 2.5D 金屬底座上斜面（帶四角鉚釘） -->
      <path d="M11 22 L37 22 L40 32.5 Q40 34.5 37.5 34.5 L10.5 34.5 Q8 34.5 8 32.5 Z" fill="url(#gvClBase_${id})" stroke="${plateStroke}" stroke-width="1.35" stroke-linejoin="round"/>
      <circle cx="12.5" cy="24.5" r="1.15" fill="#cbd5e1"/>
      <circle cx="35.5" cy="24.5" r="1.15" fill="#cbd5e1"/>
      <circle cx="11" cy="31.8" r="1.15" fill="#94a3b8"/>
      <circle cx="37" cy="31.8" r="1.15" fill="#94a3b8"/>
      <!-- 凹陷滑軌溝槽 -->
      <rect x="14" y="26.2" width="20" height="4.4" rx="2.2" fill="#090d16" stroke="#0f172a" stroke-width="0.9"/>
      <line x1="16" y1="28.4" x2="32" y2="28.4" stroke="${led}" stroke-width="1.4" stroke-linecap="round" opacity="${active ? '0.95' : '0.45'}"/>
      <!-- 底座前緣狀態燈 -->
      <rect x="19" y="36.2" width="10" height="2.4" rx="1.2" fill="${led}"/>
      <!-- 2.5D 立體拉桿與金屬球頭 -->
      <g transform="rotate(${active ? 30 : -30} 24 28.4)">
        <!-- 拉桿軸套 -->
        <rect x="20.4" y="23.2" width="7.2" height="6.2" rx="1.8" fill="#475569" stroke="#0f172a" stroke-width="0.9"/>
        <!-- 鍍鉻金屬拉桿 -->
        <rect x="22" y="9" width="4" height="16" rx="2" fill="url(#gvClRod_${id})" stroke="#1e293b" stroke-width="0.8"/>
        <!-- 球頭頸環 -->
        <rect x="20.8" y="11" width="6.4" height="2.4" rx="1" fill="#d97706" stroke="#451a03" stroke-width="0.6"/>
        <!-- 金屬球形握把 -->
        <circle cx="24" cy="7.5" r="5.6" fill="url(#gvClKnob_${id})" stroke="${knobHi}" stroke-width="1.1"/>
        <ellipse cx="22" cy="5.6" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.65" transform="rotate(-25 22 5.6)"/>
      </g>
    </svg>`;
  }

  function renderGvCoreSvg(docked) {
    return `<svg class="mg-gv-core-svg ${docked ? 'docked' : ''}" viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
      <rect x="4" y="4" width="28" height="28" rx="6" fill="${docked ? '#10b981' : '#0ea5e9'}" stroke="${docked ? '#fef08a' : '#bae6fd'}" stroke-width="2.4"/>
      <rect x="10" y="10" width="16" height="16" rx="3" fill="${docked ? '#fef08a' : '#e0f2fe'}" opacity="0.92"/>
      <circle cx="18" cy="18" r="3.5" fill="${docked ? '#047857' : '#0284c7'}"/>
    </svg>`;
  }

  function renderGvPillarSvg(color) {
    const palettes = {
      gold: { hi: '#fef3c7', mid: '#d97706', dark: '#78350f', rim: '#fde68a', slot: '#451a03' },
      blue: { hi: '#e0f2fe', mid: '#0284c7', dark: '#1e3a8a', rim: '#bae6fd', slot: '#0c1f4a' },
      emerald: { hi: '#d1fae5', mid: '#059669', dark: '#064e3b', rim: '#a7f3d0', slot: '#022c22' },
    };
    const p = palettes[color] || palettes.gold;
    const gid = `gvPil_${color || 'gold'}`;
    return `<svg class="mg-gv-pillar-svg" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <radialGradient id="${gid}" cx="34%" cy="30%" r="68%">
          <stop offset="0%" stop-color="${p.hi}"/>
          <stop offset="48%" stop-color="${p.mid}"/>
          <stop offset="100%" stop-color="${p.dark}"/>
        </radialGradient>
      </defs>
      <circle cx="21" cy="22.5" r="15.5" fill="rgba(0,0,0,0.48)"/>
      <circle cx="20" cy="20" r="15" fill="${p.dark}" stroke="${p.rim}" stroke-width="1.6"/>
      <circle cx="20" cy="19.2" r="12.2" fill="url(#${gid})" stroke="${p.hi}" stroke-width="0.9" stroke-opacity="0.7"/>
      <circle cx="20" cy="19.2" r="8.2" fill="none" stroke="${p.slot}" stroke-width="1" stroke-opacity="0.45"/>
      <path d="M15.2 19.2 H24.8 M20 14.4 V24" stroke="${p.slot}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M15.2 18.6 H24.8 M20 13.8 V23.4" stroke="${p.hi}" stroke-width="0.75" stroke-opacity="0.55" stroke-linecap="round"/>
    </svg>`;
  }

  function renderGearVault(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    const ui = getUiState(card.code, () => ({
      previewRole: card.twinRole || 'A',
      prevAngles: null,
      prevFloorIdx: -1,
      prevClutchActive: null,
      liveDragOffsets: null,
    }));
    const isGmPreview = isPreview || document.body.classList.contains('is-gm-preview');
    const activeRole = isGmPreview ? ui.previewRole : card.twinRole || 'A';
    const disabled = !isOwner || isSolved;

    const samePos = (p1, p2) => p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1];
    const viewKey = JSON.stringify([card.code, st, activeRole, disabled, isSolved, feedback?.type === 'err' && feedback.text]);
    if (container.querySelector('#mg-gv-board')?._viewKey === viewKey) return;
    clearMazeKeyboard();
    const N = st.gridSize || (st.grid ? st.grid.length : 5);
    const floorIdx = st.floorIdx || 0;
    const isFinalFloor = floorIdx >= (st.totalFloors || 3) - 1;
    const sc = !isSolved ? st.stageClear : null;
    const gears = st.gears || [];
    const meshes = st.meshes || [];
    const hasMesh = meshes.length > 0;
    const clutchActive = !!st.clutchActive;
    const coreDocked = !!(st.socketPos && samePos(st.corePos, st.socketPos));
    const goalUnlocked = (!st.keyPos || st.hasKey) && (!st.socketPos || coreDocked);

    if (!container.querySelector('#mg-gv-board') || ui.prevFloorIdx !== floorIdx) {
      ui.prevAngles = (st.gearAngles || gears.map(() => 0)).slice();
      ui.prevFloorIdx = floorIdx;
      ui.prevClutchActive = clutchActive;
      ui.liveDragOffsets = null;
    }

    if (ui.prevClutchActive !== null && ui.prevClutchActive !== clutchActive && hasMesh) {
      playSfx('clutch-toggle');
    }

    const gearParity = new Array(gears.length).fill(0);
    if (hasMesh) {
      const visited = new Set();
      for (let start = 0; start < gears.length; start++) {
        if (visited.has(start)) continue;
        const q = [start];
        visited.add(start);
        while (q.length) {
          const cur = q.shift();
          for (const [a, b] of meshes) {
            const nxt = a === cur ? b : b === cur ? a : -1;
            if (nxt >= 0 && !visited.has(nxt)) {
              visited.add(nxt);
              gearParity[nxt] = 1 - gearParity[cur];
              q.push(nxt);
            }
          }
        }
      }
    }

    const getConnectedChain = (startIdx) => {
      const chain = new Map([[startIdx, 1]]);
      if (!hasMesh || clutchActive) return chain;
      const q = [startIdx];
      while (q.length) {
        const cur = q.shift();
        const curSign = chain.get(cur);
        for (const [a, b] of meshes) {
          const nxt = a === cur ? b : b === cur ? a : -1;
          if (nxt >= 0 && !chain.has(nxt)) {
            chain.set(nxt, -curSign);
            q.push(nxt);
          }
        }
      }
      return chain;
    };

    const meshedGearSet = new Set();
    meshes.forEach(([a, b]) => { meshedGearSet.add(a); meshedGearSet.add(b); });

    const buildControlsHtml = () => {
      if (sc) {
        return renderCoopStageBanner(st.floorTitle, sc.praise) +
          renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, 'mg-gv-highfive');
      }
      if (activeRole === 'A') {
        return `
          <div class="mg-gv-crank-plaque">
            <div class="mg-gv-plaque-icon">${MissionKit.icon("gear")}</div>
            <div class="mg-gv-plaque-title">↺　沿輪緣滑動　↻<small>輕點順轉 90°</small></div>
          </div>`;
      }
      // 完全對齊磁極雙子／光影迷宮／雙向傳送／相位神殿的 3×3 Grid 石磚十字鍵
      return `
        <div class="mg-stone-dpad mg-mt-dpad">
          <button type="button" class="mg-dpad-key up" data-gv-move="up" ${disabled ? 'disabled' : ''}>▲</button>
          <button type="button" class="mg-dpad-key left" data-gv-move="left" ${disabled ? 'disabled' : ''}>◀</button>
          <span class="mg-dpad-core">${renderGvGengarSvg()}</span>
          <button type="button" class="mg-dpad-key right" data-gv-move="right" ${disabled ? 'disabled' : ''}>▶</button>
          <button type="button" class="mg-dpad-key down" data-gv-move="down" ${disabled ? 'disabled' : ''}>▼</button>
        </div>`;
    };

    const cellGearMap = new Map();
    gears.forEach((g, idx) => {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          cellGearMap.set(`${g.x + dx},${g.y + dy}`, { idx, dx, dy, color: g.color || 'gold' });
        }
      }
    });

    const curAngles = st.gearAngles || gears.map(() => 0);
    const prevAngles = ui.prevAngles || curAngles.slice();
    const lastRotated = Array.isArray(st.lastRotated) ? st.lastRotated : [];
    const lastRotMap = new Map(lastRotated.map((r, order) => [r.idx, { dir: r.dir, order }]));

    const gearDiscsHtml = gears
      .map((g, idx) => {
        const phase = gearParity[idx] ? 11.25 : 0;
        const targetDeg = curAngles[idx] * 90 + phase;
        const isInMesh = meshedGearSet.has(idx);
        const meshCls = isInMesh ? (clutchActive ? 'decoupled' : 'meshed') : '';
        const rotInfo = lastRotMap.get(idx);
        const pulsed = rotInfo ? (rotInfo.order === 0 ? 'pulsed primary' : 'pulsed driven') : '';
        return `
          <div class="mg-gv-gear-disc color-${g.color || 'gold'} ${meshCls} ${pulsed}"
               data-gv-disc="${idx}"
               data-base-deg="${targetDeg}"
               style="--gx:${g.x};--gy:${g.y};transform:rotate(${targetDeg}deg);">
            ${renderGvGearWheelSvg(g.color || 'gold', idx)}
          </div>`;
      })
      .join('');

    let conduitSvgHtml = '';
    if (hasMesh && st.clutchPos) {
      const cx0 = ((st.clutchPos[0] + 0.5) / N) * 100;
      const cy0 = ((st.clutchPos[1] + 0.5) / N) * 100;
      const lines = meshes
        .map(([a, b]) => {
          const ga = gears[a];
          const gb = gears[b];
          if (!ga || !gb) return '';
          const mx = ((ga.x + 1 + gb.x + 1) / 2 / N) * 100;
          const my = ((ga.y + 1 + gb.y + 1) / 2 / N) * 100;
          return `<line x1="${cx0.toFixed(1)}" y1="${cy0.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" class="mg-gv-conduit-line ${clutchActive ? 'active' : ''}"/>`;
        })
        .join('');
      conduitSvgHtml = `<svg class="mg-gv-conduit-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`;
    }

    const meshBadgesHtml = meshes
      .map(([a, b]) => {
        const ga = gears[a];
        const gb = gears[b];
        if (!ga || !gb) return '';
        const mx = (ga.x + 1 + gb.x + 1) / 2;
        const my = (ga.y + 1 + gb.y + 1) / 2;
        const isSparking = !clutchActive && lastRotMap.has(a) && lastRotMap.has(b);
        return `<div class="mg-gv-mesh-badge ${clutchActive ? 'decoupled' : 'meshed'} ${isSparking ? 'sparking' : ''}"
                     style="--mx:${mx};--my:${my};"
                     title="${clutchActive ? '離合拉桿已脫鉤' : '齒牙咬合中'}">
          <span class="mg-gv-mesh-core">${clutchActive ? '🔓' : '⚡'}</span>
        </div>`;
      })
      .join('');

    const gearCranksHtml = gears
      .map((g, idx) => {
        const crankDeg = curAngles[idx] * 90;
        const isInteractive = activeRole === 'A' && !disabled && !sc;
        return `
          ${
            isInteractive
              ? `<button type="button" class="mg-gv-spin-zone color-${g.color || 'gold'}"
                      data-gv-spin="${idx}"
                      style="--gx:${g.x};--gy:${g.y};"
                      aria-label="旋轉${esc(g.label)} 90 度，左鍵逆轉，右鍵順轉"
                      title="輕點順轉，沿輪緣滑動可逆轉"></button>`
              : ''
          }
          <div class="mg-gv-crank color-${g.color || 'gold'} ${isInteractive ? 'interactive' : 'passive'}"
               data-gv-crank="${idx}"
               data-base-deg="${crankDeg}"
               style="--hx:${g.x + 1};--hy:${g.y + 1};transform:translate(-50%,-50%);">
            <span class="mg-gv-crank-hub">${isInteractive ? '↻' : esc(g.id)}</span>
          </div>`;
      })
      .join('');

    const grid = st.grid || [];
    let cellsHtml = '';
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const ch = (grid[y] && grid[y][x]) || '.';
        const p = [x, y];
        const gInfo = cellGearMap.get(`${x},${y}`);
        const isWall = ch === '#';
        const isAbyss = ch === '~';
        const isClutch = samePos(p, st.clutchPos);
        const isSocket = samePos(p, st.socketPos);
        const isGoal = samePos(p, st.goal);
        const cls = [
          'mg-gv-cell',
          isWall ? (gInfo ? 'floor in-gear' : 'wall') : isAbyss ? 'abyss' : 'floor',
          gInfo ? `in-gear gear-${gInfo.color}` : '',
          isClutch ? (clutchActive ? 'clutch active' : 'clutch') : '',
          isSocket ? (coreDocked ? 'socket docked' : 'socket') : '',
          isGoal ? (goalUnlocked ? 'goal unlocked' : 'goal goal-locked') : '',
        ].filter(Boolean).join(' ');

        let inner = '';
        // 齒輪外的靜態石牆：統一使用與其他關卡一致的立體砌磚石牆 renderMtWallSvg()
        if (isWall && !gInfo) inner += renderMtWallSvg();
        if (isClutch) inner += renderGvClutchSvg(clutchActive);
        if (isSocket) inner += `<div class="mg-gv-socket-frame ${coreDocked ? 'lit' : ''}"></div>`;
        if (isGoal) {
          inner += isFinalFloor ? renderMtPortalSvg('gold') : renderMtStairsSvg('gold');
          if (!goalUnlocked) inner += `<span class="mg-gv-goal-lock" aria-hidden="true">🔒</span>`;
        }
        cellsHtml += `<div class="${cls}" data-x="${x}" data-y="${y}"${gInfo ? ` data-gv-cell-gear="${gInfo.idx}"` : ''}>${inner}</div>`;
      }
    }

    // 齒輪剛體承載層（每個 2×2 齒輪上的石牆、耿鬼、能量核、鑰匙全部綁定在同一旋轉容器內，拖轉與 90° 旋轉完全 100% 同步轉動！）
    const gearPayloadsHtml = gears
      .map((g, idx) => {
        let items = '';
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const gx = g.x + dx;
            const gy = g.y + dy;
            if ((grid[gy] && grid[gy][gx]) === '#') {
              items += `<div class="mg-gv-gear-wall-slot" style="--dx:${dx};--dy:${dy};"><div class="mg-gv-upright" data-gv-upright="${idx}"><div class="mg-gv-pillar-wrap">${renderGvPillarSvg(g.color || 'gold')}</div></div></div>`;
            }
          }
        }
        if (st.keyPos && !st.hasKey) {
          const ki = cellGearMap.get(`${st.keyPos[0]},${st.keyPos[1]}`);
          if (ki && ki.idx === idx) {
            items += `<div class="mg-gv-gear-tok key" style="--dx:${ki.dx};--dy:${ki.dy};"><div class="mg-gv-upright" data-gv-upright="${idx}">🔑</div></div>`;
          }
        }
        if (st.corePos) {
          const ci = cellGearMap.get(`${st.corePos[0]},${st.corePos[1]}`);
          if (ci && ci.idx === idx) {
            items += `<div class="mg-gv-gear-tok core ${coreDocked ? 'docked' : ''}" style="--dx:${ci.dx};--dy:${ci.dy};"><div class="mg-gv-upright" data-gv-upright="${idx}">${renderGvCoreSvg(coreDocked)}</div></div>`;
          }
        }
        const pi = st.pos ? cellGearMap.get(`${st.pos[0]},${st.pos[1]}`) : null;
        if (pi && pi.idx === idx) {
          items += `<div class="mg-gv-gear-tok gengar" style="--dx:${pi.dx};--dy:${pi.dy};"><div class="mg-gv-upright" data-gv-upright="${idx}">${renderGvGengarSvg()}</div></div>`;
        }
        return `<div class="mg-gv-gear-payload" data-gv-payload="${idx}" style="--gx:${g.x};--gy:${g.y};">${items}</div>`;
      })
      .join('');

    // 不在齒輪上的靜態格位物件（平地上的鑰匙、核心、耿鬼）
    const keyOnGear = st.keyPos && !st.hasKey && cellGearMap.has(`${st.keyPos[0]},${st.keyPos[1]}`);
    const coreOnGear = st.corePos && cellGearMap.has(`${st.corePos[0]},${st.corePos[1]}`);
    const gengarOnGear = st.pos && cellGearMap.has(`${st.pos[0]},${st.pos[1]}`);

    const tokenLayerHtml = `
      <div class="mg-gv-token-layer" aria-hidden="true">
        ${gearPayloadsHtml}
        ${st.keyPos && !st.hasKey && !keyOnGear ? `<div class="mg-gv-token key" style="--px:${st.keyPos[0]};--py:${st.keyPos[1]};">🔑</div>` : ''}
        ${st.corePos && !coreOnGear ? `<div class="mg-gv-token core ${coreDocked ? 'docked' : ''}" style="--px:${st.corePos[0]};--py:${st.corePos[1]};">${renderGvCoreSvg(coreDocked)}</div>` : ''}
        ${!gengarOnGear ? `<div class="mg-gv-token gengar" style="--px:${st.pos[0]};--py:${st.pos[1]};">${renderGvGengarSvg()}</div>` : ''}
      </div>`;

    const colLetters = 'ABCDEF'.slice(0, N).split('').map((c) => `<span>${c}</span>`).join('');
    const rowNums = Array.from({ length: N }, (_, i) => `<span>${i + 1}</span>`).join('');

    const rolePill = isGmPreview
      ? `<button type="button" class="mg-tut-pill-btn" id="mg-gv-switch">⇄ ${activeRole === 'A' ? '⚙️ 齒輪怪' : '👻 耿鬼'}</button>`
      : `<span class="mg-led-pill ${activeRole === 'A' ? 'warn' : 'lit'}">${activeRole === 'A' ? '⚙️ 齒輪怪' : '👻 耿鬼'}</span>`;

    const meshPill = hasMesh
      ? `<span class="mg-led-pill ${clutchActive ? 'lit' : 'warn'}">${clutchActive ? '🔓 已脫鉤' : '⚙️ 咬合中'}</span>`
      : '';
    const objPill = st.keyPos
      ? `<span class="mg-led-pill ${st.hasKey ? 'lit' : 'warn'}">${st.hasKey ? '🔑 已取' : '🔑 未取'}</span>`
      : st.socketPos
        ? `<span class="mg-led-pill ${coreDocked ? 'lit' : 'warn'}">${coreDocked ? '💠 已入槽' : '💠 未入槽'}</span>`
        : '';

    if (sc && ui.lastStageAt !== sc.at) {
      ui.lastStageAt = sc.at;
      playStageClearSfx();
    }
    container.innerHTML = `
      <div class="mg-apparatus mg-gv-chamber">
        <div class="mg-top-bar">
          <strong class="mk-level">${(st.floorIdx||0)+1}/3　${esc((st.floorTitle||'齒輪密室').replace(/^\d+F[・\s]*/,""))}</strong>
          <div class="mg-top-right">
            ${rolePill}
            <button type="button" class="mg-tut-pill-btn" id="mg-gv-reset" ${disabled ? 'disabled' : ''}>↺ 重置</button>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-mt-status mg-gv-status-strip">

          ${meshPill}
          ${objPill}
          <span class="mg-led-pill">步 ${st.steps || 0}</span>
        </div>

        <div class="mg-gv-board-wrap">
          <div class="mg-opt-col-axis" style="grid-template-columns: 18px repeat(${N}, 1fr);"><span></span>${colLetters}</div>
          <div class="mg-opt-body">
            <div class="mg-opt-row-axis" style="grid-template-rows: repeat(${N}, 1fr);">${rowNums}</div>
            <div class="mg-gv-board ${sc ? 'stage-clear' : ''} ${isSolved ? 'solved' : ''}" style="--gv-n:${N};" id="mg-gv-board">
              <div class="mg-gv-gear-layer" aria-hidden="true">${conduitSvgHtml}${gearDiscsHtml}</div>
              ${cellsHtml}
              ${tokenLayerHtml}
              <div class="mg-gv-overlay-layer">${meshBadgesHtml}${gearCranksHtml}</div>
            </div>
          </div>
        </div>

        ${feedback?.type === 'err' ? `<div class="mg-msg-slot err"><span>${esc(feedback.text)}</span></div>` : ''}

        <div class="mg-gv-controls">
          ${buildControlsHtml()}
        </div>
      </div>
    `;

    // 相同角度套到輪盤和載物層，載物自身再反轉，保持直立。
    const board = container.querySelector('#mg-gv-board');
    board._viewKey = viewKey;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wheels = gears.map((g, idx) => ({
      disc: board.querySelector(`[data-gv-disc="${idx}"]`),
      load: board.querySelector(`[data-gv-payload="${idx}"]`),
      upright: board.querySelectorAll(`[data-gv-upright="${idx}"]`),
      hub: board.querySelector(`[data-gv-crank="${idx}"] .mg-gv-crank-hub`),
    }));
    function setOffset(idx, deg, duration = 0) {
      const { disc, load, upright } = wheels[idx];
      const turn = (el, angle) => {
        if (!el) return;
        el.style.transition = duration && !reduced
          ? `transform ${duration}ms cubic-bezier(.21,.84,.32,1.09)` : 'none';
        el.style.transform = `rotate(${angle}deg)`;
      };
      turn(disc, Number(disc.dataset.baseDeg) + deg);
      turn(load, deg);
      upright.forEach(el => turn(el, -deg));
    }
    const settling = [];
    if (activeRole === 'B' && st.steps && curAngles.some((n, i) => n !== prevAngles[i])) {
      playSfx(lastRotated.length > 1 ? 'gear-mesh' : 'gear-turn');
    }
    wheels.forEach(({ disc }, idx) => {
      if (!reduced && meshedGearSet.has(idx) && ui.prevClutchActive !== clutchActive) {
        disc.querySelector('svg').animate([
          { transform: clutchActive ? 'scale(1.035)' : 'scale(.88)' },
          { transform: clutchActive ? 'scale(.88)' : 'scale(1.035)' },
        ], { duration: 260, easing: 'ease-out' });
      }
      const delta = curAngles[idx] - prevAngles[idx];
      if (!delta || !st.steps || reduced) return;
      const from = (ui.liveDragOffsets?.get(idx) || 0) - delta * 90;
      setOffset(idx, from);
      settling.push([idx, Math.min(360, 125 + Math.abs(from) * 2.6)]);
    });
    if (settling.length) {
      board.getBoundingClientRect();
      settling.forEach(([idx, ms]) => setOffset(idx, 0, ms));
    }
    ui.prevAngles = curAngles.slice();
    ui.prevClutchActive = clutchActive;
    ui.liveDragOffsets = null;

    const doRotate = (gearIdx, dir) => {
      if (disabled || sc || activeRole !== 'A') return;
      // 連線中斷或指令未被接受時，別讓預覽角度殘留在舊盤面上。
      if (ui.liveDragOffsets) slotLater(container, () => {
        if (!board.isConnected || !ui.liveDragOffsets) return;
        ui.liveDragOffsets.forEach((_, i) => {
          setOffset(i, 0, 180);
          wheels[i].hub.textContent = '↻';
          wheels[i].hub.classList.remove('engaged');
        });
        ui.liveDragOffsets = null;
      }, 900);
      playSfx(getConnectedChain(gearIdx).size > 1 ? 'gear-mesh' : 'gear-turn');
      onAction('rotate', { role: 'A', gearIdx, dir });
    };
    const doMove = (dir) => {
      if (disabled || sc || activeRole !== 'B') return;
      playSfx('step');
      onAction('move', { role: 'B', dir });
    };

    if (activeRole === 'A' && !disabled && !sc) {
      const target = e => e.target.closest('[data-gv-spin],[data-gv-crank],[data-gv-cell-gear]');
      const index = el => Number(el.dataset.gvSpin ?? el.dataset.gvCrank ?? el.dataset.gvCellGear);
      let drag;
      board.onpointerdown = e => {
        const el = target(e);
        if (!el || drag || ui.liveDragOffsets || !e.isPrimary || e.button !== 0) return;
        const idx = index(el);
        const box = wheels[idx].hub.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const angle = p => Math.hypot(p.clientX - x, p.clientY - y) < 10 ? null
          : Math.atan2(p.clientY - y, p.clientX - x);
        drag = { id: e.pointerId, idx, x: e.clientX, y: e.clientY, angle, prev: angle(e),
          chain: getConnectedChain(idx), moved: false, deg: 0, notch: 0 };
        board.setPointerCapture(e.pointerId);
      };
      board.onpointermove = e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 && !drag.moved) return;
        drag.moved = true;
        const a = drag.angle(e), prev = drag.prev;
        drag.prev = a;
        if (a === null || prev === null) return;
        const diff = Math.atan2(Math.sin(a - prev), Math.cos(a - prev)) * 180 / Math.PI;
        drag.deg = Math.max(-90, Math.min(90, drag.deg + diff));
        const notch = Math.abs(drag.deg) >= 30 ? Math.sign(drag.deg) : 0;
        if (notch && notch !== drag.notch) playSfx('gate-click');
        drag.notch = notch;
        drag.chain.forEach((sign, i) => {
          setOffset(i, drag.deg * sign);
          wheels[i].hub.textContent = drag.deg * sign < 0 ? '↺' : '↻';
          wheels[i].hub.classList.toggle('engaged', !!notch);
        });
      };
      const finish = e => {
        if (!drag || e.pointerId !== drag.id) return;
        const { idx, moved, chain, deg, notch } = drag;
        drag = null;
        if (e.type === 'pointerup' && (!moved || notch)) {
          if (moved) {
            ui.liveDragOffsets = new Map();
            chain.forEach((sign, i) => ui.liveDragOffsets.set(i, sign * deg));
          }
          doRotate(idx, notch < 0 ? 'ccw' : 'cw');
        } else {
          chain.forEach((_, i) => {
            setOffset(i, 0, 180);
            wheels[i].hub.textContent = '↻';
            wheels[i].hub.classList.remove('engaged');
          });
        }
      };
      board.onpointerup = board.onpointercancel = board.onlostpointercapture = finish;
      // 指標在放開時已送出，click 只處理鍵盤和輔助工具。
      board.onclick = e => {
        const el = target(e);
        if (el && !e.detail) doRotate(index(el), e.shiftKey ? 'ccw' : 'cw');
      };
      board.onkeydown = e => {
        const el = target(e);
        if (!el || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        doRotate(index(el), e.key === 'ArrowLeft' ? 'ccw' : 'cw');
      };
    }

    container.querySelectorAll('[data-gv-move]').forEach((btn) => {
      btn.onclick = () => doMove(btn.dataset.gvMove);
    });

    container.querySelectorAll('.mg-gv-cell[data-x][data-y]').forEach((cell) => {
      cell.onclick = () => {
        if (disabled || sc || activeRole !== 'B') return;
        const tx = Number(cell.dataset.x);
        const ty = Number(cell.dataset.y);
        const dx = tx - st.pos[0];
        const dy = ty - st.pos[1];
        if (Math.abs(dx) + Math.abs(dy) !== 1) return;
        const dir = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
        doMove(dir);
      };
    });

    const swBtn = container.querySelector('#mg-gv-switch');
    if (swBtn) {
      swBtn.onclick = () => {
        ui.previewRole = activeRole === 'A' ? 'B' : 'A';
        playSfx('gate-click');
        renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
      };
    }

    const resetBtn = container.querySelector('#mg-gv-reset');
    if (resetBtn) {
      resetBtn.onclick = () => {
        playSfx('pop');
        onAction('reset', {});
      };
    }

    const hfBtn = container.querySelector('#mg-gv-highfive');
    if (hfBtn) {
      hfBtn.onclick = () => {
        if (disabled) return;
        playSfx('gate-click');
        onAction('readyNext', { role: activeRole, previewAll: isGmPreview });
      };
    }

    if (!disabled && !sc && activeRole === 'B') {
      activeMazeKeyHandler = (e) => {
        if (!container.isConnected || !container.getClientRects().length || document.querySelector('.mg-guide-overlay')) return;
        const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
        if (map[e.key]) {
          e.preventDefault();
          doMove(map[e.key]);
        }
      };
      window.addEventListener('keydown', activeMazeKeyHandler);
    }
  }

  // ===== 雙室光纖陣（Prism Relay：雷丘 × 電龍）=====
  function renderPrGemSvg(color, lit) {
    const hue = { R: '#ff536b', B: '#38bfff', P: '#ce87ff' }[color] || '#ffdc7e';
    return `<svg class="mg-pr-gem-svg ${lit ? 'lit' : ''}" viewBox="0 0 40 40" style="color:${hue};--gem-glow:${hue}" aria-hidden="true">
      <path d="M20 2 36 14 30 34 10 34 4 14Z" fill="#10162c" stroke="currentColor" stroke-width="3"/>
      <g fill="currentColor" opacity="${lit ? 1 : .64}">
        <path d="M20 2 36 14 30 34 10 34 4 14Z"/>
        <path d="M4 14 13 16 10 34 20 26 30 34 27 16 36 14 20 2 27 16 13 16 20 2Z" fill="#070b2c" opacity=".54"/>
        <path d="M4 14 20 2 13 16ZM10 34 20 26 30 34Z" fill="white" opacity=".62"/>
        <path d="M13 16 27 16 20 26Z" fill="white" opacity=".3"/>
      </g>
      ${lit ? '<path d="m20 3 3 13 11 3-11 3-3 12-3-12-11-3 11-3Z" fill="#fff"/>' : ''}
    </svg>`;
  }

  function renderPrMirrorSvg(state, follower = false) {
    return `<svg class="mg-pr-mirror-svg" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="25" r="21" fill="none" stroke="#030913" stroke-width="3"/>
      <circle cx="24" cy="23" r="20" fill="#193848" fill-opacity=".14" stroke="${follower ? '#70839b' : '#b9722d'}" stroke-width="4"/>
      <path d="M4 23a20 20 0 0 1 40 0" fill="none" stroke="${follower ? '#adc7d5' : '#ffdf85'}" stroke-width="4"/>
      <circle cx="24" cy="23" r="20" fill="none" stroke="#172033" stroke-width="2" stroke-dasharray="1 4.24"/>
      <circle cx="24" cy="23" r="16.8" fill="none" stroke="#fff8d1" stroke-opacity=".7"/>
      <g class="pr-rotor">
        <path d="M10 19Q14 7 28 10L10 25Z" fill="#a9eafa" opacity=".28"/>
        ${state ? `<g transform="rotate(${state === 1 ? -45 : 45} 24 24)">
          <path d="M6 24H42" stroke="#082131" stroke-width="8"/>
          <path d="M6 24H42" stroke="#9defff" stroke-width="5"/>
          <path d="M7 23H41" stroke="white" stroke-width="2"/>
        </g>` : '<path d="M13 18Q18 9 28 12M35 29Q32 36 22 36" fill="none" stroke="#c1f5ff" stroke-width="1.8"/>'}
      </g>
    </svg>`;
  }

  // Compare directed edges across both rooms. The two half-cells of a port
  // share the same crossing instant, including when a split beam comes back.
  function prismPulse(st, previous) {
    const key = (room, s) => [room, s.color, s.x1, s.y1, s.x2, s.y2].join(':');
    const edges = new Set(), changed = new Map(), arrivals = new Map();
    let first = Infinity, last = 0;
    for (const room of ['A', 'B']) {
      for (const s of st['segs' + room]) {
        const id = key(room, s);
        edges.add(id);
        if (!previous || previous.has(id)) continue;
        const start = s.distance || 0;
        const end = start + Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        first = Math.min(first, start);
        last = Math.max(last, end);
        changed.set(s, { start, end });
        const target = [room, s.x2, s.y2].join(':');
        arrivals.set(target, Math.max(arrivals.get(target) || 0, end));
      }
    }
    const speed = Math.min(76, 820 / Math.max(1, last - first));
    const ms = d => d == null ? 0 : Math.round(80 + (d - first) * speed);
    return { edges, changed, ms, arrivals, finish: changed.size ? ms(last) : 0 };
  }

  function renderPrSplitterSvg(kind) {
    const coords = kind === 1 ? 'x1="8" y1="32" x2="32" y2="8"' : 'x1="8" y1="8" x2="32" y2="32"';
    return `<svg class="mg-pr-splitter-svg" viewBox="0 0 40 40" aria-hidden="true">
      <polygon points="20,4 36,20 20,36 4,20" fill="rgba(56,189,248,0.16)" stroke="#7dd3fc" stroke-width="1.6"/>
      <line ${coords} stroke="#e0f2fe" stroke-width="3" stroke-dasharray="4 2.5" stroke-linecap="round"/>
    </svg>`;
  }

  function renderPrismRelay(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({ previewRole: card.twinRole || 'A' }));
    const isGmPreview = isPreview || document.body.classList.contains('is-gm-preview');
    const activeRole = isGmPreview ? ui.previewRole : card.twinRole || 'A';
    const disabled = !isOwner || isSolved;
    const update = boardFrame(container, card, st, activeRole, disabled, isGmPreview);
    if (!update) return;
    const { prev, frame } = update;
    const pulse = prismPulse(st, prev?.edges);
    frame.edges = pulse.edges;
    frame.angles = new Map();
    frame.crystals = new Map();
    frame.complete = !!(st.stageClear || isSolved);
    const justSolved = !!prev && frame.complete && !prev.complete;
    const N = st.gridSize || 5;
    const sc = !isSolved ? st.stageClear : null;
    const isA = activeRole === 'A';

    const mirrorCoords = isA ? (st.mirrorCoordsA || []) : (st.mirrorCoordsB || []);
    const mirrorStates = isA ? (st.mirrorsA || []) : (st.mirrorsB || []);
    const mirrorMap = new Map(mirrorCoords.map(([x, y], idx) => [`${x},${y}`, { idx, state: mirrorStates[idx] || 0 }]));
    const links = (isA ? st.linksA : st.linksB) || [];
    const followers = new Map(links.map((link) => [`${link.x},${link.y}`, link.state]));
    const drivers = new Set(links.map((link) => link.driver));
    const splitterMap = new Map((isA ? st.splittersA : st.splittersB || []).map((s) => [`${s.x},${s.y}`, s.kind]));
    const gemMap = new Map((isA ? st.gemsA : st.gemsB || []).map((g) => [`${g.x},${g.y}`, g]));
    const emitterMap = new Map((st.emitters || []).filter((e) => e.room === activeRole).map((e) => [`${e.x},${e.y}`, e]));
    const segs = isA ? (st.segsA || []) : (st.segsB || []);
    const ports = st.ports || [];
    const portFlows = st.portFlows || {};
    const axes = Array.from({ length: N }, (_, i) => i);

    const allGems = [...(st.gemsA || []), ...(st.gemsB || [])];
    const litCount = allGems.filter((g) => g.lit).length;

    const orientation = ['直通', '右斜鏡 ╱', '左斜鏡 ╲'];
    const portTimes = new Map();
    let chime = null;

    let cellsHtml = '';
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const k = `${x},${y}`;
        const mir = mirrorMap.get(k);
        const follower = followers.get(k);
        const split = splitterMap.get(k);
        const gem = gemMap.get(k);
        const emit = emitterMap.get(k);
        const mixed = gem && !gem.lit && gem.colors.length > 1;
        const angle = mir ? mir.state : follower;
        const turning = angle !== undefined && !!prev && prev.angles.get(k) !== angle;
        if (angle !== undefined) frame.angles.set(k, angle);
        const arrival = pulse.ms(pulse.arrivals.get([activeRole, x, y].join(':')));
        let reaction = '';
        if (gem) {
          const signature = gem.colors.join('');
          frame.crystals.set(k, signature);
          if (prev && signature && prev.crystals.get(k) !== signature) {
            reaction = gem.lit ? 'pr-ignite' : 'pr-refract';
            if (gem.lit) chime = arrival;
          }
        }

        const cls = [
          'mg-pr-cell',
          'floor',
          turning ? 'pr-turn' : '',
          follower !== undefined ? 'pr-follower' : '',
          reaction,
          mir || follower !== undefined ? 'has-mirror' : '',
          mir && !disabled && !sc ? 'interactive' : '',
          gem && gem.lit ? 'gem-lit' : '',
        ].filter(Boolean).join(' ');

        let inner = '';
        if (emit) inner += `<span class="mg-pr-emitter beam-${emit.color.toLowerCase()}" title="${emit.color === 'R' ? '紅光' : '藍光'}發射器">${['▲', '▶', '▼', '◀'][emit.dir]}</span>`;
        if (split) inner += renderPrSplitterSvg(split);
        if (gem) inner += renderPrGemSvg(gem.color, gem.lit);
        if (angle !== undefined) inner += renderPrMirrorSvg(angle, !mir);
        if (follower !== undefined || (mir && drivers.has(mir.idx))) {
          inner += `<span class="mg-pr-link" title="${mir ? '連動鏡座' : '隨連動鏡座轉向'}"><svg viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="2" y="4" width="12" height="8" rx="4"/><rect x="10" y="4" width="12" height="8" rx="4"/></svg></span>`;
        }
        if (mixed) inner += '<span class="mg-pr-mixed" title="混入其他光色">混色</span>';

        const tag = mir ? 'button' : 'div';
        const control = mir ? `type="button" data-pr-mirror="${mir.idx}" aria-label="${'ABCDEF'[x]}${y+1} 鏡座，${orientation[angle]}" ${disabled || sc ? 'disabled' : ''}` : '';
        cellsHtml += `<${tag} class="${cls}" ${control} data-x="${x}" data-y="${y}" style="--arrival:${arrival}ms">${inner}</${tag}>`;
      }
    }

    // 光束座標以每格 100 單位對齊盤面。
    const beamColors = {
      R: { core: '#fecaca', glow: '#ef4444' },
      B: { core: '#bae6fd', glow: '#38bdf8' },
    };
    const edgeKey = (s) => [`${s.x1},${s.y1}`, `${s.x2},${s.y2}`].sort().join(':');
    const edgeColors = new Map();
    for (const s of segs) {
      const key = edgeKey(s);
      if (!edgeColors.has(key)) edgeColors.set(key, new Set());
      edgeColors.get(key).add(s.color);
    }
    const beamLinesHtml = segs
      .map((s) => {
        const bc = beamColors[s.color];
        const offset = edgeColors.get(edgeKey(s)).size > 1 ? (s.color === 'R' ? -5 : 5) : 0;
        const xOffset = s.x1 === s.x2 ? offset : 0;
        const yOffset = s.y1 === s.y2 ? offset : 0;
        const x1 = (s.x1 + 0.5) * 100 + xOffset;
        const y1 = (s.y1 + 0.5) * 100 + yOffset;
        const x2 = (s.x2 + 0.5) * 100 + xOffset;
        const y2 = (s.y2 + 0.5) * 100 + yOffset;
        const travel = pulse.changed.get(s);
        const coords = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
        if (travel && (s.x1 === -.5 || s.x1 === N - .5 || s.x2 === -.5 || s.x2 === N - .5)) {
          const time = pulse.ms(Number.isInteger(s.x1) ? travel.end : travel.start);
          portTimes.set(s.y1, { time, color: bc.core });
        }
        return `<line ${coords} stroke="${bc.glow}" stroke-width="14" stroke-opacity=".38" stroke-linecap="round"/>
          <line ${coords} stroke="${bc.core}" stroke-width="5" stroke-linecap="round"/>
          ${travel ? `<line class="pr-pulse" ${coords} pathLength="100" stroke="#fff" stroke-width="9" stroke-linecap="round"
             style="--depart:${pulse.ms(travel.start)}ms;--travel:${pulse.ms(travel.end)-pulse.ms(travel.start)}ms;color:${bc.glow}"/>` : ''}`;
      })
      .join('');

    // Fiber Port Connectors mounted on Right border (Room A) or Left border (Room B)
    const portLabels = ['①', '②', '③', '④', '⑤'];
    const portsHtml = ports
      .map((row, i) => {
        const flow = portFlows[row] || {};
        const arrows = (colors, arrow) => (colors || []).map((color) =>
          `<span class="beam-${color.toLowerCase()}" title="${color === 'R' ? '紅光' : '藍光'}">${arrow}</span>`).join('');
        const crossing = portTimes.get(row);
        return `<div class="mg-pr-port ${isA ? 'side-right' : 'side-left'} ${crossing ? 'pr-cross' : ''}" style="top:${(row + 0.5) * 100 / N}%;--arrival:${crossing?.time || 0}ms;--glint:${crossing?.color || '#fff'}" title="光纖孔 ${portLabels[i]}">
          <span>${portLabels[i]}${arrows(flow.outAB, '▶')}${arrows(flow.outBA, '◀')}</span>
        </div>`;
      })
      .join('');

    const rolePill = isGmPreview
      ? `<button type="button" class="mg-tut-pill-btn" id="mg-pr-switch">⇄ ${isA ? '左室' : '右室'}</button>`
      : `<span class="mg-led-pill ${isA ? 'warn' : 'lit'}">${isA ? '⚡ 雷丘（左室）' : '💡 電龍（右室）'}</span>`;

    const controlsHtml = sc
      ? renderCoopHighFiveBar(sc, activeRole, isGmPreview, disabled, 'mg-pr-highfive')
      : `<div class="mg-pr-plaque">
           <span class="pr-dial-demo">${renderPrMirrorSvg(0)}</span>
           <div class="mg-pr-plaque-text">
             <strong>點鏡座　直通 → ╱ → ╲</strong><span>左室　同號光孔相通　右室</span>
           </div>
         </div>`;

    container.innerHTML = `
      <div class="mg-apparatus mg-pr-bench" style="--finish:${pulse.finish}ms">
        <div class="mg-top-bar">
          <strong class="mk-level">${(st.floorIdx||0)+1}/3　${esc((st.floorTitle||'雙室光纖陣').replace(/^\d+F[・\s]*/,""))}</strong>
          <div class="mg-top-right">
            ${rolePill}
            <button type="button" class="mg-tut-pill-btn" id="mg-pr-reset" ${disabled ? 'disabled' : ''}>↺ 重置</button>
            ${tutBtnHtml()}
          </div>
        </div>

        <div class="mg-mt-status mg-pr-status">

          <span class="mg-led-pill ${litCount === allGems.length ? 'lit' : 'warn'}">💎 寶石 ${litCount}/${allGems.length}</span>
        </div>

        <div class="mg-pr-board-wrap">
          <div class="mg-opt-col-axis" style="grid-template-columns:${isA ? '18px' : ''} repeat(${N}, 1fr) ${isA ? '' : '18px'};"><span></span>${axes.map((i) => `<span>${'ABCDEF'[i]}</span>`).join('')}</div>
          <div class="mg-opt-body">
            <div class="mg-opt-row-axis" style="grid-template-rows: repeat(${N}, 1fr);">${axes.map((i) => `<span>${i + 1}</span>`).join('')}</div>
            <div class="mg-pr-board-shell ${isA ? 'room-a' : 'room-b'}">
              <div class="mg-pr-board ${sc ? 'stage-clear' : ''} ${isSolved ? 'solved' : ''} ${justSolved ? 'resonance' : ''}" style="--pr-grid-size:${N}">
                ${cellsHtml}
                <svg class="mg-pr-beam-svg" viewBox="0 0 ${N * 100} ${N * 100}" preserveAspectRatio="none" aria-hidden="true">
                  ${beamLinesHtml}
                </svg>
              </div>
              <div class="mg-pr-ports-layer" aria-hidden="true">${portsHtml}</div>
            </div>
          </div>
        </div>

        <div class="mg-pr-controls">
          ${controlsHtml}
        </div>
      </div>
    `;

    frame.root = container.firstElementChild;
    if (portTimes.size) {
      const transit = Math.min(...Array.from(portTimes.values(), v => v.time));
      instrumentTone(460, 920, 175, transit, .045);
    }
    if (chime !== null) {
      instrumentTone(1047, 1047, 340, chime);
      instrumentTone(1568, 1568, 410, chime + 65, .035);
    }
    if (justSolved) {
      [523, 659, 784, 1047].forEach((f, i) => instrumentTone(f, f, 400, pulse.finish + i * 65));
    }
    if (!disabled && !sc) {
      container.querySelectorAll('[data-pr-mirror]').forEach((el) => {
        el.onclick = () => {
          instrumentTone(1320, 350, 62, 0, .08, 'triangle');
          instrumentTone(740, 270, 65, 85, .06, 'triangle');
          onAction('toggleMirror', { role: activeRole, mirrorIdx: Number(el.dataset.prMirror) });
        };
      });
    }

    const swBtn = container.querySelector('#mg-pr-switch');
    if (swBtn) {
      swBtn.onclick = () => {
        ui.previewRole = isA ? 'B' : 'A';
        playSfx('gate-click');
        renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
      };
    }

    const resetBtn = container.querySelector('#mg-pr-reset');
    if (resetBtn) {
      resetBtn.onclick = () => {
        playSfx('pop');
        onAction('reset', {});
      };
    }

    const hfBtn = container.querySelector('#mg-pr-highfive');
    if (hfBtn) {
      hfBtn.onclick = () => {
        if (disabled) return;
        playSfx('gate-click');
        onAction('readyNext', { role: activeRole, previewAll: isGmPreview });
      };
    }
  }

  function sealGlyph(kind) {
    const glyph = kind === 'sun'
      ? '<circle cx="16" cy="16" r="5"/><path d="M16 4v4m0 16v4M4 16h4m16 0h4M7.5 7.5l3 3m11 11 3 3m0-17-3 3m-11 11-3 3"/>'
      : '<path d="M25 22A11 11 0 1 1 14 5a9 9 0 0 0 11 17Z"/>';
    return `<svg viewBox="0 0 32 32" class="mg-seal-glyph seal-${kind}" aria-hidden="true">${glyph}</svg>`;
  }

  function renderSealBoundary(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({}));
    if (ui.floorIdx !== st.floorIdx || (ui.revision > st.revision)) {
      ui.floorIdx = st.floorIdx;
      ui.selected = null;
    }
    const failure = !!st.lastFailure && ui.revision !== st.revision;
    const stage = st.stageClear;
    const celebrate = (!!stage && ui.stageAt !== stage.at) || (isSolved && ui.wasSolved === false);
    ui.revision = st.revision;
    ui.stageAt = stage?.at;
    ui.wasSolved = isSolved;

    const role = isPreview ? ui.previewRole || card.twinRole : card.twinRole;
    const roleName = role === 'B' ? '掌印師' : '刻界師';
    const { floor } = st;
    const editable = isOwner && !isSolved && !stage;
    const etching = editable && role === 'A';
    const stamping = editable && role === 'B';
    const confirmed = st.confirmed.includes(role);
    const coordAt = (i) => `${'ABCDEF'[i % floor.size]}${Math.floor(i / floor.size) + 1}`;
    const apply = (action, params = {}) => onAction(action, { role, floorIdx: st.floorIdx, revision: st.revision, ...params });
    const nameOf = (kind) => kind === 'sun' ? '日印' : '月印';
    const slots = { sun: '日形槽', moon: '月形槽', both: '雙形槽' };
    const wall = (edge, fixed) => {
      const [a, b] = edge.split('-');
      const vertical = a[1] === b[1];
      const x = 'ABCDEF'.indexOf(a[0]) + (vertical ? 1 : 0.5);
      const y = Number(a[1]) - (vertical ? 0.5 : 0);
      const drawn = st.walls.includes(edge);
      const cls = `mg-seal-edge ${vertical ? 'vertical' : 'horizontal'} ${fixed ? 'fixed' : drawn ? 'drawn' : 'open'}`;
      const pos = `style="--x:${x};--y:${y}"`;
      if (!fixed && etching) {
        return `<button type="button" data-edge="${edge}" class="${cls}" ${pos} aria-label="刻槽 ${edge}" aria-pressed="${drawn}"></button>`;
      }
      return `<span class="${cls}" ${pos} aria-hidden="true"></span>`;
    };

    container.innerHTML = `<div class="mg-apparatus mg-seal mk-seal-${role} ${failure ? 'mg-seal-failed' : ''} ${celebrate ? 'mg-seal-celebrate' : ''}">
      <div class="mg-top-bar">
        <strong>${esc(st.floorTitle)}</strong>
        <div class="mg-top-right">
          ${isPreview && isOwner ? `<button type="button" class="mg-tut-pill-btn" data-seal-role>⇄ ${roleName}</button>` : `<span>${roleName}</span>`}
          ${tutBtnHtml()}
        </div>
      </div>
      <div class="mg-seal-table">
        <div class="mg-seal-board" style="--n:${floor.size}" aria-label="共享封印石板">
          ${st.visited.map((regionIndex, i) => {
            const coord = coordAt(i);
            const region = st.regions[regionIndex];
            const anchor = floor.anchors.indexOf(coord);
            const socket = floor.sockets[coord];
            const stamp = st.stamps.find((item) => item.coord === coord);
            const tone = region.anchors.length === 1 ? region.anchors[0] + 1 : 0;
            const marked = floor.pair?.includes(anchor);
            return `<div class="mg-seal-cell seal-region-${tone}">
              <span class="mg-seal-coordinate">${coord}</span>
              ${anchor < 0 ? '' : `<span class="mg-seal-anchor ${marked ? 'paired' : ''}" aria-label="${coord} 界碑，目標 ${floor.areas[anchor]} 格">${marked ? '✦' : '◆'} ${floor.areas[anchor]}</span>`}
              ${!socket ? '' : `<button type="button" class="mg-seal-slot slot-${socket}" data-socket="${coord}"
                ${stamp ? `data-stamp="${stamp.id}"` : ''} ${stamping ? '' : 'disabled'}
                aria-label="${coord} ${slots[socket]}${stamp ? `，已放${nameOf(stamp.kind)}` : ''}">
                ${stamp ? sealGlyph(stamp.kind) : socket === 'both' ? '◐' : sealGlyph(socket)}
              </button>`}
            </div>`;
          }).join('')}
          ${floor.fixed.map((edge) => wall(edge, true)).join('')}
          ${floor.movable.map((edge) => wall(edge, false)).join('')}
        </div>
        <div class="mg-seal-wall-tools">
          <span>刻線 ${st.walls.length} / ${floor.limit}</span>
          <button type="button" class="mg-tut-pill-btn" data-clear-walls ${etching && st.walls.length ? '' : 'disabled'}>磨去刻線</button>
        </div>
      </div>
      <div class="mg-seal-areas" aria-label="界碑需求">
        ${floor.anchors.map((coord, i) => {
          const index = (Number(coord[1]) - 1) * floor.size + 'ABCDEF'.indexOf(coord[0]);
          const area = st.regions[st.visited[index]];
          return `<div class="seal-region-${i + 1}">
            <strong>${floor.pair?.includes(i)?'✦ ':''}${coord}　<span class="${area.area===floor.areas[i]?'mk-met':''}">${area.area}/${floor.areas[i]} 格</span></strong>
            <span class="mk-imprints">${['sun','moon'].map(k=>`<i class="${area[k]===1?'mk-met':area[k]>1?'mk-over':''}">${MissionKit.icon(k)} ${area[k]}/1</i>`).join('')}</span>
          </div>`;
        }).join('')}
      </div>
      <div class="mg-seal-tray" aria-label="印章">
        ${st.stamps.map((stamp) => `<button type="button" class="mg-seal-piece" data-stamp="${stamp.id}"
          aria-label="${nameOf(stamp.kind)} ${stamp.coord || '待放'}" aria-pressed="${stamp.id === ui.selected}" ${stamping ? '' : 'disabled'}>
          ${sealGlyph(stamp.kind)}<small>${stamp.coord || '待放'}</small></button>`).join('')}
      </div>
      <div class="mg-seal-stamp-tools">
        <button type="button" class="mg-tut-pill-btn" data-remove-stamp disabled>取回所選</button>
        <button type="button" class="mg-tut-pill-btn" data-clear-stamps ${stamping && st.stamps.some(({ coord }) => coord) ? '' : 'disabled'}>取回全部</button>
      </div>
      <div class="mg-seal-rule">${floor.pair ? '✦ 標記區的兩枚日印須隔界共邊。' : st.floorIdx === 1 ? '雙形槽可放日印、月印或留空。' : '每區恰有一座界碑，各放一日一月。'}</div>
      <div class="mg-seal-message" role="status">${esc(st.lastFailure || feedback?.text || (stage ? stage.praise : isSolved ? '三層封印完成' : ''))}</div>
      <div class="mg-seal-confirm">
        ${stage && !isSolved ? renderCoopHighFiveBar(stage, role, false, !isOwner, 'mg-seal-highfive') : `
          <span>封印確認 ${st.confirmed.length} / 2</span>
          <button type="button" class="btn btn-primary" data-confirm ${editable && !confirmed ? '' : 'disabled'}>
            ${confirmed && !isSolved ? '等待隊友' : '確認封印'}
          </button>`}
      </div>
    </div>`;
    const root = container.firstElementChild;
    const grid = root.querySelector('.mg-seal-board');
    const bind = (selector, action) => {
      const el = root.querySelector(selector);
      if (el && !el.disabled) el.onclick = action;
    };
    if (celebrate && isOwner) playStageClearSfx();
    if (failure && isOwner && !feedback) playSfx('wrong');
    bind('[data-seal-role]', () => {
      ui.previewRole = role === 'A' ? 'B' : 'A';
      renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
    });
    bind('[data-confirm]', () => apply('confirmSeal'));
    bind('#mg-seal-highfive', () => apply('readyNext'));
    bind('[data-clear-walls]', () => apply('clearWalls'));
    bind('[data-clear-stamps]', () => apply('clearStamps'));

    if (etching) {
      const send = (edges, draw) => {
        playSfx('gate-click');
        apply('etch', { edges, draw });
      };
      grid.onclick = (event) => {
        const edge = event.target.closest('[data-edge]')?.dataset.edge;
        if (edge && event.detail === 0) send([edge], !st.walls.includes(edge));
      };
      grid.onpointerdown = (event) => {
        const start = event.target.closest('[data-edge]');
        if (!start || !event.isPrimary || event.button !== 0) return;
        const draw = !st.walls.includes(start.dataset.edge);
        const touched = new Set();
        const add = (el) => {
          if (!el || !grid.contains(el) || st.walls.includes(el.dataset.edge) === draw) return;
          el.classList.add('sketch');
          touched.add(el);
        };
        add(start);
        grid.setPointerCapture(event.pointerId);
        grid.onpointermove = (e) => {
          if (e.pointerId !== event.pointerId) return;
          const points = e.getCoalescedEvents?.();
          for (const point of points?.length ? points : [e]) {
            add(document.elementFromPoint(point.clientX, point.clientY)?.closest('[data-edge]'));
          }
        };
        const finish = (e) => {
          if (e.pointerId !== event.pointerId) return;
          grid.onpointermove = grid.onpointerup = grid.onlostpointercapture = null;
          for (const el of touched) el.classList.remove('sketch');
          if (e.type === 'pointerup' && touched.size) send([...touched].map((el) => el.dataset.edge), draw);
        };
        grid.onpointerup = grid.onlostpointercapture = finish;
      };
    }
    if (!stamping) return;

    const remove = root.querySelector('[data-remove-stamp]');
    const select = (id) => {
      ui.selected = id;
      const selectedStamp = st.stamps.find((stamp) => stamp.id === id);
      root.querySelectorAll('[data-stamp]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.stamp === id)));
      root.querySelectorAll('[data-socket]:not([data-stamp])').forEach((el) => {
        const slot = floor.sockets[el.dataset.socket];
        el.classList.toggle('seal-compatible', !!selectedStamp && (slot === 'both' || slot === selectedStamp.kind));
      });
      remove.disabled = !selectedStamp?.coord;
    };
    const place = (id, socket) => {
      select(id);
      playSfx('gate-click');
      apply('placeStamp', { id, coord: socket });
    };
    root.querySelectorAll('[data-stamp]').forEach((el) => {
      const id = el.dataset.stamp;
      bindDragAndTap(el, {
        dragButton: true,
        dropRoot: root,
        dropSelector: '[data-socket]',
        dropSlop: 3,
        onTap: () => select(id),
        onDrop: (target) => place(id, target.dataset.socket),
      });
      el.onclick = (e) => { if (e.detail === 0) select(id); };
    });
    root.querySelectorAll('[data-socket]:not([data-stamp])').forEach((el) => {
      el.onclick = () => {
        if (ui.selected) place(ui.selected, el.dataset.socket);
        else root.querySelector('.mg-seal-message').textContent = '請先選一枚日印或月印。';
      };
    });
    remove.onclick = () => apply('placeStamp', { id: ui.selected, coord: null });
    select(ui.selected);
  }

  // Room broadcasts rebuild the board even while a finger is dragging.
  const mosaicViews = new WeakMap();
  // 昨日與明日：同號圓盤與橋分屬兩個時代。
  const corridorArt = {
    traveler: '<ellipse cx="24" cy="42" rx="18" ry="4" fill="#121021" opacity=".5"/><path d="M5 42L17 20H31L43 42L25 38Z" fill="currentColor" stroke="#211827" stroke-width="2"/><path fill="currentColor" stroke="#251e2d" stroke-width="2" d="M6 23Q7 8 24 2Q41 8 42 23Q42 34 24 35Q6 34 6 23Z"/><path fill="#1a1e34" d="M11 24Q24 6 37 24Q35 31 24 31Q13 31 11 24"/><path d="M19 22v4m10-4v4" stroke="#fff9d3" stroke-linecap="round" stroke-width="3"/><path fill="#fff6c5" d="M24 5L28 10L24 15L20 10Z"/>',
    core: '<circle cx="24" cy="24" r="18" fill="#4f3024" stroke="#c4975c" stroke-width="3"/><path d="M24 6L36 24L24 42L12 24Z" fill="#ffad3d"/><path d="M24 6L24 25L12 24ZM24 42L24 25L36 24Z" fill="#fff6ac"/>',
    exit: '<path d="M6 43V21a18 18 0 0 1 36 0v22Z" fill="#232239" stroke="#c9a675" stroke-width="3"/><path d="M12 43V21a12 12 0 0 1 24 0v22Z" fill="currentColor"/><circle cx="24" cy="21" r="10" stroke="#ead5a0" stroke-width="2" fill="#352f40"/><path d="M24 14V21L30 24" stroke="#fff8c2" stroke-width="2.5" fill="none"/>',
  };

  function renderTimeCorridor(container,card,st,isOwner,isSolved,onAction,feedback) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({}));
    const beat = st.run.length, full = beat === st.beats;
    const locked = !isOwner || isSolved || st.completed || !!st.stageClear;
    const canRecord = beat && st.tracks.length < st.limit;
    const arrows = {u:'↑',d:'↓',l:'←',r:'→',w:'等'};
    const people = [st.pos,...st.ghosts];
    const names = ['本體','影一','影二'];
    const art = (name,extra='') => `<svg class="tc-${name} ${extra}" viewBox="0 0 48 48" aria-hidden="true">${corridorArt[name]}</svg>`;
    const cells = [...st.map].map((c,i) => {
      if (c === '#') return '<span class="tc-wall"></span>';
      let cls = '', label = '石階', content = '';
      if ('ABC'.includes(c)) {
        cls = 'tc-plate' + (st.ghosts.includes(i) ? ' held' : '');
        content = '<b>'+c+'</b>';
        label = '踏板 '+c;
      } else if ('ab'.includes(c)) {
        cls = 'tc-gate' + (st.open.includes(c) ? ' open' : '');
        content = '<b>'+(c === 'a' ? 'Ⅰ' : 'Ⅱ')+'</b>';
        label = (c === 'a' ? '一號門' : '二號門') + (st.open.includes(c)?'已開':'關閉');
      } else if (c === 'K' && !st.hasKey) {
        content = art('core'); label = '時光核心';
      } else if (c === 'E') {
        content = art('exit'); label = '出口'; cls = st.hasKey ? 'unlocked' : '';
      } else if (c === 'S') { content = '◎'; label = '起點'; }
      const occupants = people.flatMap((p,j)=>p===i?[j]:[]);
      const figures = occupants.map(j=>art('traveler','tc-p'+j)).join('');
      return `<button data-tc-pos="${i}" class="${cls} tc-count${occupants.length}" aria-label="${label} ${occupants.map(j=>names[j]).join(' ')}" ${locked?'disabled':''}>${content}${figures}</button>`;
    }).join('');
    const timeline = [st.run,...st.tracks].map((path,i) => {
      const slots = Array.from({length:st.beats},(_,j) =>
        `<i class="${beat===j+1?'current':j>=beat?'future':''}">${arrows[path[j]] || (i?'·':'')}</i>`).join('');
      return `<div class="tc-track tc-p${i}"><b>${names[i]}</b>${slots}</div>`;
    }).join('');
    const gates = ['a','b'].filter(g=>st.map.includes(g)).map((g,i)=>
      `<span class="${st.nextOpen.includes(g)?'lit':''}">${i?'Ⅱ':'Ⅰ'} ${st.nextOpen.includes(g)?'開':'關'}</span>`).join('');
    const tip = full?'本輪已滿':!beat&&!st.tracks.length?'先走到 A':
      st.hasKey?'前往鐘門':'ABC'.includes(st.map[st.pos])&&canRecord?'可留下殘影':'';
    const actionButton = (cmd,text,enabled=true) => `<button data-tc-act="${cmd}" ${!enabled||locked?'disabled':''}>${text}</button>`;
    container.innerHTML = `<section class="mg-apparatus tc-game">
      <div class="mg-top-bar"><strong>${st.floorIdx+1}/3　${esc(st.floorTitle)}</strong>
        ${actionButton('reset','重置本層',beat||st.tracks.length)}${tutBtnHtml()}</div>
      <div class="tc-info"><b>第 ${beat} / ${st.beats} 拍</b>
        <span>◆ ${st.hasKey?'已取核心':'未取核心'}</span><div>${full?'本輪結束':'下拍 '+gates}</div></div>
      <div class="tc-board">${cells}</div>
      <div class="tc-timeline">${timeline}</div>
      <div class="tc-message" role="status">${esc(feedback?.text||tip)}</div>
      ${st.stageClear ? `<button class="tc-primary" data-tc-act="nextFloor" ${isOwner?'':'disabled'}>前往「${esc(st.stageClear.nextFloorTitle)}」 →</button>` : `
        <div class="mk-control-row"><div class="tc-moves mk-pad">${['l','u','w','d','r'].map(dir=>`<button data-tc-dir="${dir}" aria-label="${({u:'上',d:'下',l:'左',r:'右',w:'原地等一拍'})[dir]}" ${locked||full?'disabled':''}>${arrows[dir]}</button>`).join('')}</div>
        <div class="tc-tools">
          ${actionButton('undo','退一步',beat)}
          ${actionButton('retry','重走本輪',beat)}
          ${beat || !st.tracks.length ? actionButton('record','留下殘影 '+st.tracks.length+'/'+st.limit,canRecord) : actionButton('editTrack','取回影'+(st.tracks.length===1?'一':'二'))}
        </div></div>`}
    </section>`;
    const root = container.firstElementChild;
    const last = ui.last;
    if (last && last.floor===st.floorIdx && last.revision!==st.revision && root.getClientRects().length) {
      const rewind = beat < last.beat;
      if (st.hasKey && !last.core) playSfx('key');
      else if (st.tracks.length > last.count) playSfx('tc-rewind');
      else if (beat !== last.beat) playSfx(beat%2?'tc-tick':'tc-tock');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        people.forEach((pos,i)=>{
          const from = last.people[i] ?? last.people[0];
          const dx = from%6-pos%6, dy = Math.floor(from/6)-Math.floor(pos/6);
          if (dx || dy) root.querySelector('.tc-traveler.tc-p'+i)?.animate([
            {transform:'translate('+dx*117+'%,'+dy*117+'%)',opacity:rewind ? .32 : 1},
            {transform:'none'}
          ], {duration:rewind?310:150,easing:'ease-out'});
        });
      }
    }
    ui.last = {people,beat,core:st.hasKey,revision:st.revision,floor:st.floorIdx,count:st.tracks.length};
    if (!isOwner || isSolved || st.completed) return;
    const send = (action,dir) => {
      if (root.isConnected) onAction(action,{floorIdx:st.floorIdx,revision:st.revision,dir});
    };
    root.querySelectorAll('[data-tc-act]').forEach(b=>b.onclick=()=>send(b.dataset.tcAct));
    if (st.stageClear || full) return;
    const step = dir => send('step',dir);
    root.querySelectorAll('[data-tc-dir]').forEach(b=>b.onclick=()=>step(b.dataset.tcDir));
    const board = root.querySelector('.tc-board');
    let start, swiped;
    board.onpointerdown = e=>{ start=[e.clientX,e.clientY]; swiped=false; };
    board.onpointercancel = ()=>{ start=null; };
    board.onpointerup = e=>{
      if (!start) return;
      const dx=e.clientX-start[0], dy=e.clientY-start[1];
      start=null;
      if (Math.hypot(dx,dy)<24) return;
      swiped=true;
      step(Math.abs(dx)>Math.abs(dy)?dx>0?'r':'l':dy>0?'d':'u');
    };
    board.onclick = e=>{
      const cell=e.target.closest('[data-tc-pos]');
      if (!cell || (swiped && e.detail)) return;
      const dir=({'-6':'u',6:'d','-1':'l',1:'r',0:'w'})[Number(cell.dataset.tcPos)-st.pos];
      if (dir) step(dir);
      else root.querySelector('.tc-message').textContent='點相鄰格移動，點本體原地等一拍。';
    };
    activeMazeKeyHandler = e=>{
      if (!root.isConnected || !root.getClientRects().length) return clearMazeKeyboard();
      if (e.target.closest('input,textarea') || document.querySelector('.mg-guide-overlay')) return;
      const dir={ArrowUp:'u',ArrowDown:'d',ArrowLeft:'l',ArrowRight:'r',Space:'w'}[e.code];
      if (dir && !(e.code==='Space' && e.target.closest('button'))) {
        e.preventDefault();
        if (!e.repeat) step(dir);
      }
    };
    window.addEventListener('keydown',activeMazeKeyHandler);
  }

  const echoIcons = {
    seed: '<path fill="#7bd89a" d="M24 31Q5 32 5 13Q23 12 24 31M24 23Q24 4 44 5Q44 24 24 23"/><path d="M24 42V23L36 12M24 32L12 21" stroke="#f5ed9e" stroke-width="3" fill="none"/>',
    power: '<path fill="#ffdb77" stroke="#fff6c1" d="M28 3L9 28H22L17 45L40 18H26Z"/>',
    memory: '<path fill="#f2b039" stroke="#fff3aa" stroke-width="2" d="M24 3L39 22L24 45L9 22Z"/><path fill="#fff7c5" d="M24 3L20 22H9M20 22L24 45L30 22Z"/><path fill="#e06e38" d="M30 22L24 45L39 22Z"/>',
    gate: '<path fill="#152837" stroke="#fbd598" stroke-width="4" d="M8 43V21a16 16 0 0 1 32 0v22Z"/><path d="M14 42V21a10 10 0 0 1 20 0v21Z" fill="currentColor"/><path stroke="#fff" d="M24 14V27L29 23" stroke-width="2" fill="none"/>',
    person: '<ellipse cx="24" cy="43" rx="17" ry="4" fill="#07122077"/><path d="M7 42L14 25H34L41 42L25 39Z" fill="currentColor" stroke="#16253a" stroke-width="2"/><path fill="currentColor" stroke="#16253a" stroke-width="2" d="M6 24Q4 8 24 3Q44 8 42 24Q40 35 24 35Q8 35 6 24"/><rect x="11" y="16" width="26" height="14" rx="7" fill="#142337"/><path d="M19 21v4m10-4v4" stroke="#fff6c0" stroke-width="3" stroke-linecap="round"/><path fill="#ffe9a4" d="M24 5L28 10L24 14L20 10Z"/>',
    tree: '<path d="M24 44V23M9 44Q23 37 39 44" stroke="#bd8964" stroke-width="6" fill="none"/><path fill="#76da92" stroke="#b8f6af" stroke-width="2" d="M12 31Q-2 26 9 14Q12 8 17 10Q24 -2 32 10Q42 8 41 19Q50 32 34 32Z"/>',
  };
  function renderTimeEcho(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({}));
    const role = (isPreview && ui.previewRole) || card.twinRole || 'A';
    const past = role === 'A', other = past ? 'B' : 'A';
    const me = st[role], peer = st[other], map = st.maps[role];
    const locked = !isOwner || isSolved || st.completed || !!st.stageClear;
    const count = r => st.maps[r].split('*').length-1;
    const ready = r => st[r].memories.length === count(r);
    const atGate = r => st.maps[r][st[r].pos] === 'E';
    const icon = name => `<svg class="te-${name}" aria-hidden="true" viewBox="0 0 48 48">${echoIcons[name]}</svg>`;
    const bridge = c => 'abc'.indexOf(c)+1;
    const peerOnBridge = bridge(st.maps[other][peer.pos]);
    const requested = st.requests[other];
    const old = ui.last;
    const same = old && old.role === role && old.floor === st.floorIdx;
    const changed = same && peer.channel && peer.channel !== old.channel;
    const cells = [...map].map((c,i) => {
      const n = bridge(c), active = n && n === peer.channel;
      const here = i === me.pos;
      let kind = 'land', label = '石路', art = '';
      if (c === '#') { kind = 'water'; label = '深水'; }
      if (c === 'E') { kind = ready(role) ? 'portal lit' : 'portal'; art = icon('gate'); label = '時間之門'; }
      if (c === '*' && !me.memories.includes(i)) { art = icon('memory'); label = '記憶'; }
      if (n) {
        kind = 'crossing' + (active ? ' open' : '') + (st.requests[role] === n ? ' calling' : '');
        label = n + ' 號橋' + (active ? ' 已通' : ' 點選呼叫');
        art = (active ? icon(past ? 'power' : 'tree') : '') + '<b>'+n+'</b>';
      }
      if (+c) {
        kind = 'switch' + (+c === me.channel ? ' powered' : '') + (+c === requested ? ' calling' : '');
        art = icon(past ? 'seed' : 'power')+'<b>'+c+'</b>';
        label = c + (past ? ' 號苗圃' : ' 號電站');
      }
      return `<button class="${kind}${here ? ' here' : ''}" data-echo="${i}" aria-label="${here?'所在位置 ':''}${label}" ${locked || c==='#'?'disabled':''}>
        ${art}${here ? icon('person') : ''}</button>`;
    }).join('');
    const activated = same && me.channel && me.channel !== old.mine;
    const collected = same && old.gems < me.memories.length;
    const signal=requested?'請開 '+requested+' 號橋':peerOnBridge?'隊友正在過橋':
      st.requests[role]?'呼叫 '+st.requests[role]+' 號橋中':changed||activated?'橋已接通':
      atGate(role)&&!ready(role)?'記憶尚未集齊':'';
    const total = st.A.steps + st.B.steps;
    const rewind = st.restart.includes(role) ? '取消回溯' : st.restart.length ? '同意回溯' : '↶ 回溯';
    container.innerHTML = `<section class="mg-apparatus te-game ${past?'te-past':'te-future'}">
      <div class="mg-top-bar"><strong>${st.floorIdx+1}/3　${esc(st.floorTitle)}</strong>
        ${isPreview ? '<button class="mg-tut-pill-btn" data-era>切至'+(past?'明日':'昨日')+'</button>' : ''}${tutBtnHtml()}</div>
      <div class="te-times"><b>${icon(past?'seed':'power')} ${past?'昨日':'明日'}</b>
        <span aria-label="記憶 ${me.memories.length} / ${count(role)}">${Array.from({length:count(role)},(_,i)=>`<i class="${i<me.memories.length?'lit':''}">${icon('memory')}</i>`).join('')}</span>
        <b>${total} 步 · 挑戰 ${st.par}</b></div>
      <div class="te-map">${cells}</div>
      <div class="te-signal" role="status">${esc(feedback?.text || signal)}</div>
      ${st.stageClear ? renderCoopHighFiveBar(st.stageClear,role,false,!isOwner,'te-ready') : `
        <div class="mk-control-row"><div class="te-arrows mk-pad"><span class="mk-core">${icon('person')}</span>${['←','↑','↓','→'].map((d,i)=>`<button class="mg-key-ghost" data-dir="${[-1,-5,5,1][i]}" ${locked?'disabled':''}>${d}</button>`).join('')}</div>
        <div class="te-score"><span>${icon(past?'seed':'power')} → ${me.channel?me.channel+' 號橋':'架橋'}</span><button class="mg-tut-pill-btn" data-rewind ${locked?'disabled':''}>${rewind}</button></div></div>`}
    </section>`;
    const root = container.firstElementChild;
    const send = (action,data={}) => onAction(action,{role,floorIdx:st.floorIdx,...data});
    const bind = (selector, fn) => { const button = root.querySelector(selector); if (button) button.onclick = fn; };
    bind('[data-era]', () => {
      ui.previewRole = other;
      renderIntoSlot(container,card,isOwner,isSolved,onAction,null,true);
    });
    bind('#te-ready', () => send('readyNext'));
    if (same && root.getClientRects().length) {
      if (changed || activated) playSfx('echo-bridge');
      else if (collected) playSfx('key');
      else if (requested && old.requested !== requested) playSfx('echo-call');
      else if (me.steps > old.steps) playSfx('step');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (collected) {
          const gem = root.querySelector('.here');
          gem.insertAdjacentHTML('beforeend',icon('memory'));
          const spark = gem.querySelector('.te-memory');
          spark.style.zIndex = 4;
          const from = gem.getBoundingClientRect(), to = root.querySelector('.te-times span').getBoundingClientRect();
          spark.animate([{transform:'translateY(0)'},{transform:'translateY(-16px) scale(1.25)'},
            {transform:'translate('+(to.left+to.width/2-from.left-from.width/2)+'px,'+(to.top-from.top-from.height/2)+'px) scale(.3)',opacity:0}],610).onfinish = () => spark.remove();
        }
        if (changed) root.querySelector('.crossing.open')?.animate([{transform:'scale(.55)',opacity:.3}, {transform:'scale(1.08)'}, {transform:'none',opacity:1}],440);
        if (me.steps === old.steps+1) {
          const x = old.pos%5-me.pos%5, y = Math.floor(old.pos/5)-Math.floor(me.pos/5);
          root.querySelector('.te-person').animate([{transform:'translate('+x*125+'%,'+y*125+'%)'},{transform:'none'}],150);
        }
      }
    }
    ui.last = { role, requested, mine:me.channel, floor:st.floorIdx, channel:peer.channel, steps:me.steps, gems:me.memories.length, pos:me.pos };
    if (locked) return;
    bind('[data-rewind]', () => send('rewind'));
    const note = root.querySelector('.te-signal');
    const walk = target => {
      if (!root.isConnected) return;
      if (!map[target] || map[target]==='#' || Math.abs(target%5-me.pos%5)+Math.abs(Math.floor(target/5)-Math.floor(me.pos/5))!==1) {
        note.textContent = '只能沿道路上下左右移動一格。';
        return;
      }
      if (bridge(map[target]) && bridge(map[target]) !== peer.channel) {
        note.textContent = '這座橋還沒通，點橋號呼叫隊友。';
        return;
      }
      send('walk',{target});
    };
    const board = root.querySelector('.te-map');
    let start, swiped = false;
    board.onpointerdown = e => { start = [e.clientX,e.clientY]; swiped = false; };
    board.onpointerup = e => {
      if (!start) return;
      const dx = e.clientX-start[0], dy = e.clientY-start[1];
      start = null;
      if (Math.hypot(dx,dy)<24) return;
      swiped = true;
      walk(me.pos + (Math.abs(dx)>Math.abs(dy)?Math.sign(dx):5*Math.sign(dy)));
    };
    board.onpointercancel = () => { start = null; };
    board.onclick = e => {
      const cell = e.target.closest('[data-echo]');
      if (!cell || (swiped && e.detail)) return;
      const target = Number(cell.dataset.echo), channel = bridge(map[target]);
      if (channel && channel !== peer.channel) send('requestBridge',{channel});
      else walk(target);
    };
    root.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => walk(me.pos+Number(b.dataset.dir)));
    activeMazeKeyHandler = e => {
      if (!root.isConnected || !root.getClientRects().length) return clearMazeKeyboard();
      if (e.target.closest('input,textarea') || document.querySelector('.mg-guide-overlay')) return;
      const delta = {ArrowUp:-5,ArrowDown:5,ArrowLeft:-1,ArrowRight:1}[e.key];
      if (delta) { e.preventDefault(); walk(me.pos+delta); }
    };
    window.addEventListener('keydown',activeMazeKeyHandler);
  }

  function renderMosaic(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    const ui = getUiState(card.code, () => ({}));
    const role = (isPreview && ui.previewRole) || card.twinRole || 'A';
    const other = role === 'A' ? 'B' : 'A';
    const city = { A:'天空城', B:'海底城' };
    const frozen = !isOwner || isSolved || st.completed || !!st.stageClear;
    const usedBy = id => ['A','B'].find(r => st.boards[r].includes(id));
    if (ui.floor !== st.floorIdx || frozen || (ui.id && usedBy(ui.id))) {
      ui.floor = st.floorIdx;
      ui.id = null;
      ui.turn = 0;
    }
    const redraw = () => renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
    const send = (action, data = {}) => onAction(action, { role, floorIdx:st.floorIdx, revision:st.revision, ...data });
    const color = id => ['#eea747','#57c4de','#e06c84','#86c66c','#ac8af0','#f97a45','#45bea5','#7196fc','#e981bb','#d5c747','#95d5ff','#bf936d'][id.charCodeAt(0)-65];
    const selected = st.pieces.find(p => p.id === ui.id);
    const remaining = r => st.boards[r].split('.').length - 1;
    const full = !remaining(role) && !remaining(other);
    function windowGrid(r) {
      const main = r === role;
      const tag = main ? 'button' : 'span';
      const cells = [...st.boards[r]].map((c,i) => {
        const filled = c !== '.' && c !== '#';
        const attrs = main ? `data-cell="${i}" aria-label="第${Math.floor(i/5)+1}列第${i%5+1}欄 ${filled ? '歸還'+c : c === '#' ? '窗框' : '空格'}" ${frozen || c === '#' ? 'disabled' : ''}` : '';
        return `<${tag} ${attrs} class="${filled ? 'pm-glass' : c === '#' ? 'pm-frame' : 'pm-empty'}" style="--glass:${filled ? color(c) : 'transparent'}">${filled ? c : ''}</${tag}>`;
      }).join('');
      return `<div><b>${city[r]} · ${remaining(r) ? '餘 '+remaining(r) : '已滿'}</b><div class="pm-grid">${cells}</div></div>`;
    }
    function fragment(p){
      const shape = p.turns[p === selected ? ui.turn : 0];
      const w = 1 + Math.max(...shape.map(c => c[0]));
      const h = 1 + Math.max(...shape.map(c => c[1]));
      const tiles = shape.map(([x,y],i) => `<i class="pm-glass" style="grid-area:${y+1}/${x+1}">${i ? '' : '•'}</i>`).join('');
      return `<span style="grid-template-columns:repeat(${w},1fr);grid-template-rows:repeat(${h},1fr);aspect-ratio:${w}/${h};--w:${w};--h:${h}">${tiles}</span>`;
    }
    const tray = st.pieces.map(p => {
      const owner=usedBy(p.id);
      return `<button class="pm-piece" data-piece="${p.id}" aria-pressed="${p===selected}" style="--glass:${color(p.id)}" ${frozen||owner?'disabled':''}>
        ${fragment(p)}
        <b>${p.id}${owner ? ' · '+city[owner].slice(0,1) : ''}</b></button>`;
    }).join('');
    const message = selected ? selected.id+'　對準白點放下' : '點窗上碎片可歸還';
    container.innerHTML = `<div class="mg-apparatus pm-game">
      <div class="mg-top-bar"><strong>✧ ${st.floorIdx+1}/3　${esc(st.floorTitle)}</strong>
        ${isPreview ? '<button class="mg-tut-pill-btn" data-swap>切至'+city[other]+'</button>' : ''}${tutBtnHtml()}</div>
      <div class="pm-windows">${windowGrid(role)}<aside><div class="mk-piece-view" aria-hidden="true" style="--glass:${selected?color(selected.id):'transparent'}">${selected?fragment(selected):MissionKit.icon('piece')}</div>
        <button class="mg-key-ghost" data-spin ${selected ? '' : 'disabled'}>↻ 旋轉</button>
      </aside></div>
      <div class="pm-note" role="status">${esc(feedback?.text || (full ? '彩窗已拼滿，兩人各自確認。' : message))}</div>
      <div class="pm-stock">共用碎片　${st.pieces.filter(p => !usedBy(p.id)).length} / ${st.pieces.length}</div>
      <div class="pm-tray">${tray}</div>
      ${st.stageClear ? renderCoopHighFiveBar(st.stageClear,role,false,!isOwner,'pm-ready') :
        `<button class="mg-key-amber" data-confirm ${frozen || !full || st.confirmed.includes(role) ? 'disabled' : ''}>${st.completed ? '彩窗已修復' : st.confirmed.includes(role) ? '等待隊友確認' : '確認兩座城的彩窗'}</button>`}
    </div>`;
    const root = container.firstElementChild;
    const bind = (selector,fn) => { const b = root.querySelector(selector); if (b) b.onclick = fn; };
    bind('[data-swap]', () => { ui.previewRole = other; ui.id = null; redraw(); });
    bind('#pm-ready', () => send('readyNext'));
    mosaicViews.delete(container);
    if (frozen) return;
    bind('[data-confirm]', () => send('confirmMosaic'));
    bind('[data-spin]', () => { ui.turn = (ui.turn+1)%4; playSfx('pop'); redraw(); });
    const cells = [...root.querySelectorAll('[data-cell]')];
    const note = root.querySelector('.pm-note');
    function preview(cell, piece, turn) {
      cells.forEach(c => c.classList.remove('pm-good','pm-bad'));
      if (!cell || !piece) return;
      const n = Number(cell.dataset.cell), shape = piece.turns[turn];
      const x = n%5 - shape[0][0], y = Math.floor(n/5);
      const indices = shape.map(([dx,dy]) => x+dx < 0 || x+dx >= 5 ? -1 : (y+dy)*5+x+dx);
      const valid = indices.every(i => st.boards[role][i] === '.');
      for (const i of indices) cells[i]?.classList.add(valid ? 'pm-good' : 'pm-bad');
      if (valid) return { id:piece.id, x,y,turn };
    }
    function place(cell,piece,turn) {
      const move = preview(cell,piece,turn);
      if (!move) { note.textContent = '這裡放不下，試著旋轉或換個位置。'; playSfx('error'); return; }
      playSfx('pop');
      send('placePiece',move);
    }
    cells.forEach((cell,i) => {
      const id = st.boards[role][i];
      cell.onpointerenter = () => preview(cell,selected,ui.turn);
      cell.onpointerleave = () => preview(null);
      cell.onclick = () => {
        if (id !== '.') { playSfx('pop'); send('returnPiece',{id}); }
        else if (selected) place(cell,selected,ui.turn);
        else note.textContent = '先從下方共用區選一塊碎片。';
      };
    });
    mosaicViews.set(container, { root, role, floor:st.floorIdx, cardCode:card.code, preview, place, usedBy });
    const liveView = () => {
      const view = mosaicViews.get(container);
      if (view?.root.isConnected && view.role === role && view.floor === st.floorIdx && view.cardCode === card.code) return view;
    };
    root.querySelectorAll('[data-piece]:enabled').forEach(button => {
      const p = st.pieces.find(piece => piece.id === button.dataset.piece);
      const turn = p === selected ? ui.turn : 0;
      const select = () => { ui.id = p === selected ? null : p.id; ui.turn = 0; playSfx('pop'); redraw(); };
      bindDragAndTap(button, { dragButton:true, dropRoot:container, dropSelector:'[data-cell]', dropSlop:0,
        onTap:() => {
          const view = liveView();
          if (view?.root === root) select();
          else view?.root.querySelector('[data-piece="' + p.id + '"]:enabled')?.click();
        },
        onHover:cell => liveView()?.preview(cell,p,turn),
        onDrop:cell => {
          const view = liveView();
          if (!view) return;
          if (view.usedBy(p.id)) view.root.querySelector('.pm-note').textContent = p.id + ' 已被取用，請另選碎片。';
          else view.place(cell,p,turn);
        }
      });
      button.onclick = e => { if (!e.detail) select(); };
    });
  }

  const starChartGestures = new WeakMap();

  function starBelt(axis, index, band, shift) {
    const lane = index + 2;
    const placement = axis === 'row'
      ? `grid-area:${lane}/2/span 1/-1`
      : `grid-area:2/${lane}/-1/span 1`;
    const marks = band.at(-1) + band + band[0];
    const direction = axis === 'row' ? 'horizontal' : 'vertical';
    return `<span class="mg-star-belt ${axis}" data-belt="${axis}-${index}" data-shift="${shift}" style="${placement}" aria-hidden="true">
      <span class="mg-star-strip">${Array.from(marks, (lit, i) => lit === '1'
        ? `<i class="mg-star-mark ${direction}" style="--stop:${i - 1}"></i>` : '').join('')}</span>
    </span>`;
  }

  function starBeltPitch(belt, size) {
    const bounds = belt.getBoundingClientRect();
    return ((belt.classList.contains('row') ? bounds.width : bounds.height) + 2) / size;
  }

  function starBeltTransform(belt, distance) {
    return belt.classList.contains('row') ? `translateX(${distance}px)` : `translateY(${distance}px)`;
  }

  function showStarBeltMotion(board, belt, moving) {
    if (belt.classList.contains('star-moving') === moving) return;
    const [axis, index] = belt.dataset.belt.split('-');
    belt.classList.toggle('star-moving', moving);
    board.querySelectorAll(`[data-star-${axis}="${index}"]`).forEach((cell) => {
      cell.classList.toggle(`star-${axis}-moving`, moving);
    });
  }

  function renderStarChart(container, card, st, isOwner, isSolved, onAction, feedback, isPreview) {
    clearMazeKeyboard();
    const ui = getUiState(card.code, () => ({}));
    const role = (isPreview ? ui.previewRole || card.twinRole : card.twinRole) || 'A';
    const isRowRole = role === 'A';
    const roleName = isRowRole ? '橫向觀星員' : '直向觀星員';
    const size = st.stars.length;
    const stage = st.stageClear;
    const finished = isSolved || st.completed;
    const canEdit = isOwner && !finished && !stage;
    const matched = [...st.rowMatches, ...st.columnMatches].filter(Boolean).length;
    const confirmed = st.confirmed.includes(role);
    const movable = isRowRole ? st.movableRows : st.movableColumns;
    const celebrate = (!!stage && ui.stageAt !== stage.at) || (finished && ui.wasSolved === false);
    const focusedShift = container.contains(document.activeElement) ? document.activeElement.dataset.starShift : undefined;
    ui.stageAt = stage?.at;
    ui.wasSolved = finished;
    if (ui.floorIdx !== st.floorIdx || ui.role !== role || !movable.includes(ui.selected)) {
      Object.assign(ui, { floorIdx: st.floorIdx, role, selected: movable[0] });
    }
    const rowLabel = (i) => `第 ${i + 1} 列`;
    const columnLabel = (i) => `${'ABCDE'[i]} 欄`;
    const lineLabel = isRowRole ? rowLabel : columnLabel;
    const arrows = isRowRole ? ['←', '→'] : ['↑', '↓'];
    const shiftLabels = isRowRole ? ['向左移一格', '向右移一格'] : ['向上移一格', '向下移一格'];
    const apply = (action, params = {}) => onAction(action, { role, floorIdx: st.floorIdx, revision: st.revision, ...params });

    const ownAxis = isRowRole ? 'row' : 'column';
    const layersOpen = ui.layersOpen ?? !window.matchMedia('(max-width: 600px) and (orientation: portrait)').matches;
    const clue = (axis, index, runs, match, unlocked) => {
      const label = axis === 'row' ? rowLabel(index) : columnLabel(index);
      const direction = axis === 'row' ? '由左往右' : '由上往下';
      const target = runs.length ? `${direction}依序連亮 ${runs.join('、')} 格` : '全暗';
      const title = `${label}，目標${target}，${match ? '已達標' : '待校準'}，${unlocked ? '可移動' : '固定'}`;
      const style = `mg-star-clue ${axis} ${match ? 'is-match' : ''} ${unlocked ? 'is-movable' : 'is-fixed'} ${axis === ownAxis ? 'is-own-axis' : ''}`;
      const star = match ? '★' : '☆';
      const groups = runs.map((count) => `<span class="mg-star-clue-group">${star.repeat(count)}</span>`)
        .join('<span class="mg-star-clue-gap"></span>') || '0';
      const content = `<small aria-hidden="true">${axis === 'row' ? index + 1 : 'ABCDE'[index]}</small><strong aria-hidden="true">${groups}</strong>`;
      if (canEdit && unlocked && axis === ownAxis) {
        return `<button type="button" class="${style}" data-star-select="${index}" aria-label="${title}" aria-pressed="false">${content}</button>`;
      }
      return `<span class="${style}" role="img" aria-label="${title}">${content}</span>`;
    };

    const layer = (title, cells, axis, movableLines) => `<figure class="mg-star-layer ${axis === ownAxis ? 'is-own-axis' : ''}">
      <figcaption>${title}</figcaption>
      <div class="mg-star-layer-grid" role="img" aria-label="${title}。各列星點排列 ${cells.map((row) =>
        row.map((lit) => lit ? '有' : '空').join('')).join('、')}">
        ${cells.map((row, r) => row.map((lit, c) => `<span class="${movableLines.includes(axis === 'row' ? r : c) ? '' : 'is-fixed'}"
          aria-hidden="true">${lit ? `<i class="mg-star-mark ${axis === 'row' ? 'horizontal' : 'vertical'}"></i>` : ''}</span>`).join('')).join('')}
      </div>
    </figure>`;
    const rows = st.horizontal.map((band) => Array.from(band, (cell) => cell === '1'));
    const columns = st.vertical.map((_, row) => st.vertical.map((band) => band[row] === '1'));
    const previousBoard = container.querySelector('.mg-star-board');
    const previousCells = previousBoard && Number(previousBoard.dataset.floor) === st.floorIdx &&
      Number(previousBoard.dataset.revision) < st.revision
      ? [...previousBoard.querySelectorAll('.mg-star-cell')]
      : [];
    const previousBelts = previousCells.length
      ? new Map([...previousBoard.querySelectorAll('[data-belt]')].map((belt) => [belt.dataset.belt, belt.dataset]))
      : new Map();

    container.innerHTML = `<div class="mg-apparatus mg-star ${celebrate ? 'mg-star-celebrate' : ''}" style="--n:${size}">
      <div class="mg-top-bar">
        <strong>${esc(st.floorTitle)}</strong>
        <div class="mg-top-right">
          ${isPreview && isOwner
            ? `<button type="button" class="mg-tut-pill-btn" data-star-role aria-label="⇄ ${roleName}">⇄ ${isRowRole ? '橫向' : '直向'}<span class="mg-star-role-suffix">觀星員</span></button>`
            : `<span aria-label="${roleName}">${isRowRole ? '橫向' : '直向'}<span class="mg-star-role-suffix">觀星員</span></span>`}
          ${tutBtnHtml()}
        </div>
      </div>
      <div class="mg-star-stage">
        <div class="mg-star-legend" aria-label="星點圖例">
          <span><i class="mg-star-mark horizontal" aria-hidden="true"></i> 橫層星點</span>
          <span><i class="mg-star-mark vertical" aria-hidden="true"></i> 直層星點</span>
          <span><i class="mg-star-overlap" aria-hidden="true">+</i> 重合亮星</span>
          <span><i class="mg-star-fixed-key" aria-hidden="true"></i> 固定星帶</span>
        </div>
        <div class="mg-star-board ${isRowRole ? 'star-rows' : 'star-columns'}" data-floor="${st.floorIdx}" data-revision="${st.revision}" aria-label="亮星圖">
          <span class="mg-star-corner">亮星圖</span>
          ${st.columnClues.map((runs, i) => clue('column', i, runs, st.columnMatches[i], st.movableColumns.includes(i))).join('')}
          ${st.stars.map((row, r) => clue('row', r, st.rowClues[r], st.rowMatches[r], st.movableRows.includes(r)) +
            row.map((lit, c) => {
              const index = isRowRole ? r : c;
              const operable = canEdit && movable.includes(index);
              const hasHorizontal = rows[r][c];
              const hasVertical = columns[r][c];
              const previous = previousCells[r * size + c];
              const changed = previous && previous.classList.contains('is-lit') !== lit;
              const label = lit ? '兩層重合亮星' : hasHorizontal ? '只有橫層星點' : hasVertical ? '只有直層星點' : '空格';
              return `<span class="mg-star-cell ${lit ? 'is-lit' : ''} ${changed ? 'has-light-change' : ''}"
                data-star-row="${r}" data-star-column="${c}" data-star-line="${index}" ${operable ? 'data-star-drag' : ''}
                role="img" aria-label="${'ABCDE'[c]}${r + 1} ${label}">
                ${lit ? '<span class="mg-star-spark" aria-hidden="true"></span>' : ''}
              </span>`;
            }).join('')).join('')}
          ${st.horizontal.map((band, i) => starBelt('row', i, band, st.rowShifts[i])).join('')}
          ${st.vertical.map((band, i) => starBelt('column', i, band, st.columnShifts[i])).join('')}
        </div>
        <div class="mg-star-shifts">
          <button type="button" class="mg-tut-pill-btn" data-star-shift="-1" aria-label="${shiftLabels[0]}" ${canEdit ? '' : 'disabled'}>${arrows[0]}</button>
          <span data-star-current>${lineLabel(ui.selected)}</span>
          <button type="button" class="mg-tut-pill-btn" data-star-shift="1" aria-label="${shiftLabels[1]}" ${canEdit ? '' : 'disabled'}>${arrows[1]}</button>
        </div>
      </div>
      <details class="mg-star-layer-details" ${layersOpen ? 'open' : ''}>
        <summary>查看星層</summary>
        <div class="mg-star-layers">
          ${layer('↔ 橫向星層', rows, 'row', st.movableRows)}
          ${layer('↕ 直向星層', columns, 'column', st.movableColumns)}
        </div>
      </details>
      <div class="mg-star-status" role="status">${esc(feedback?.text || (finished ? '三層星圖校準完成' : stage?.praise || (confirmed ? '已確認，等待隊友。' : '')))}</div>
      <div class="mg-star-confirm">
        ${stage && !finished ? renderCoopHighFiveBar(stage, role, false, !isOwner, 'mg-star-highfive') : `
          <span class="mk-stars" aria-label="線索符合 ${matched} / ${size*2}">${Array.from({length:size*2},(_,i)=>i<matched?'★':'☆').join('')}</span>
          <button type="button" class="btn btn-primary" data-star-confirm ${canEdit && !confirmed && matched === size * 2 ? '' : 'disabled'}>${confirmed?'等隊友確認':'確認星圖'}</button>
        `}
      </div>
    </div>`;

    const root = container.firstElementChild;
    const board = root.querySelector('.mg-star-board');
    const referenceLayers = root.querySelector('.mg-star-layer-details');
    referenceLayers.querySelector('summary').onclick = () => { ui.layersOpen = !referenceLayers.open; };
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motionTime = 210;
    let awaitingShift = false;
    const busy = () => awaitingShift || starChartGestures.has(container);
    if (!reduceMotion) {
      board.querySelectorAll('[data-belt]').forEach((belt) => {
        const previous = previousBelts.get(belt.dataset.belt);
        const delta = (Number(belt.dataset.shift) - Number(previous?.shift) + size) % size;
        if (delta !== 1 && delta !== size - 1) return;
        const direction = delta === 1 ? 1 : -1;
        if (Number(previous.arrived) === direction) return;
        showStarBeltMotion(board, belt, true);
        const animation = belt.firstElementChild.animate([
          { transform: starBeltTransform(belt, -direction * starBeltPitch(belt, size)) },
          { transform: starBeltTransform(belt, 0) },
        ], { duration: motionTime, easing: 'ease-out' });
        animation.onfinish = () => showStarBeltMotion(board, belt, false);
      });
    }
    const bind = (selector, callback) => {
      const control = root.querySelector(selector);
      if (control && !control.disabled) control.onclick = () => {
        if (!busy()) callback();
      };
    };
    if (celebrate && isOwner) playStageClearSfx();
    bind('[data-star-role]', () => {
      ui.previewRole = isRowRole ? 'B' : 'A';
      renderIntoSlot(container, card, isOwner, isSolved, onAction, null, isPreview);
    });
    bind('#mg-star-highfive', () => apply('readyNext'));
    bind('[data-star-confirm]', () => apply('confirmChart'));

    if (!canEdit) return;
    const clueButtons = [...board.querySelectorAll('[data-star-select]')];
    const select = (index) => {
      ui.selected = index;
      root.querySelector('[data-star-current]').textContent = lineLabel(index);
      clueButtons.forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.starSelect) === index)));
      board.querySelectorAll('[data-star-line]').forEach((el) => el.classList.toggle('is-selected', Number(el.dataset.starLine) === index));
    };
    clueButtons.forEach((button) => {
      button.onclick = () => {
        if (!busy()) select(Number(button.dataset.starSelect));
      };
    });

    const beginMove = (index) => {
      const belt = board.querySelector(`[data-belt="${isRowRole ? 'row' : 'column'}-${index}"]`);
      const gesture = { cardCode: card.code, board, floorIdx: st.floorIdx };
      const strip = belt.firstElementChild;
      const pitch = starBeltPitch(belt, size);
      let offset = 0;
      strip.getAnimations().forEach((animation) => animation.cancel());
      starChartGestures.set(container, gesture);
      const clear = () => {
        strip.style.transform = '';
        showStarBeltMotion(board, belt, false);
        delete belt.dataset.arrived;
      };
      const move = (distance) => {
        offset = Math.max(-pitch, Math.min(pitch, distance));
        showStarBeltMotion(board, belt, offset !== 0);
        strip.style.transform = starBeltTransform(belt, offset);
      };
      const settle = (direction) => {
        const commit = () => {
          if (starChartGestures.get(container) !== gesture) return;
          starChartGestures.delete(container);
          if (direction && board.isConnected) {
            awaitingShift = true;
            belt.dataset.arrived = direction;
            playSfx('gate-click');
            apply('shiftBand', { index, direction });
            // Release the visual offset if the server rejects the move.
            slotLater(container, () => {
              if (!board.isConnected) return;
              awaitingShift = false;
              clear();
              gesture.refresh?.();
            }, 1100);
          } else {
            clear();
            gesture.refresh?.();
          }
        };
        const target = direction * pitch;
        if (reduceMotion || target === offset) {
          move(target);
          commit();
          return;
        }
        const animation = strip.animate([
          { transform: starBeltTransform(belt, offset) },
          { transform: starBeltTransform(belt, target) },
        ], { duration: motionTime, easing: 'cubic-bezier(.2,.8,.25,1)' });
        showStarBeltMotion(board, belt, true);
        animation.onfinish = () => { move(target); commit(); };
      };
      return { move, settle };
    };
    select(ui.selected);
    bind('[data-star-shift="-1"]', () => beginMove(ui.selected).settle(-1));
    bind('[data-star-shift="1"]', () => beginMove(ui.selected).settle(1));
    if (focusedShift) root.querySelector(`[data-star-shift="${focusedShift}"]`)?.focus({ preventScroll: true });

    board.onpointerdown = (event) => {
      const cell = event.target.closest('[data-star-drag]');
      if (!cell || !event.isPrimary || event.button !== 0 || busy()) return;
      const index = Number(cell.dataset.starLine);
      select(index);
      const drag = beginMove(index);
      const { clientX, clientY, pointerId } = event;
      board.setPointerCapture(pointerId);
      const displacement = (point) => {
        const dx = point.clientX - clientX;
        const dy = point.clientY - clientY;
        const [along, across] = isRowRole ? [dx, dy] : [dy, dx];
        return Math.abs(along) > Math.abs(across) ? along : 0;
      };
      board.onpointermove = (move) => {
        if (move.pointerId === pointerId) drag.move(displacement(move));
      };
      const finish = (end) => {
        if (end.pointerId !== pointerId) return;
        board.onpointermove = board.onpointerup = board.onpointercancel = board.onlostpointercapture = null;
        const distance = end.type === 'pointerup' ? displacement(end) : 0;
        drag.settle(Math.abs(distance) >= 8 ? Math.sign(distance) : 0);
      };
      board.onpointerup = board.onpointercancel = board.onlostpointercapture = finish;
    };
  }

  // A successful move arrives both through room:state and its acknowledgement.
  // Keep the first scene alive so the second delivery can't cut off a replay.
  const expeditionViews=new WeakMap();
  // Several puzzles repaint controls locally between server updates.
  const guideTargets = new WeakMap();
  function openGuide(event) {
    const container = event.currentTarget;
    const target = guideTargets.get(container);
    if (!target || !event.target.closest('[data-mg-tut]')) return;
    playSfx('pop');
    startTutorial(container, target.type, true, target.card.story, target.card);
  }

  function resetCard(card) {
    localSelections.delete(card.code);
    cooldownUntilMap.delete(card.code);
    previewStates.delete(card.linkedGroup || card.code);
  }

  function disposeSlot(container) {
    if (!container) return;
    const target = guideTargets.get(container);
    if (!target && !container.dataset.mission) return;
    cancelDrags(container);
    boardFrames.delete(container);
    clearMazeKeyboard();
    closeTutorial();
    for (const id of slotTimers.get(container) || []) clearTimeout(id);
    slotTimers.delete(container);
    const code = target?.card.code;
    const ui = localSelections.get(code);
    if (ui) {
      cancelAnimationFrame(ui.scaleFrame);
      clearTimeout(ui.tiltTimer);
      clearTimeout(ui.fallTimer);
      ui.view = ui.motion = ui.startRequest = ui.fallShow = ui.afterFall = null;
      ui.confirmRerollUntil = 0;
    }
    clearInterval(cooldownTimers.get(code));
    cooldownTimers.delete(code);
    container.querySelector('#mg-ga-board')?._scene?.dispose();
    hanoiViews.get(container)?.scene.dispose();
    hanoiViews.delete(container);
    for (const map of [starChartGestures, laserShots, mosaicViews, guideTargets]) map.delete(container);
    for (const renderer of [window.DuoUI, window.SoloUI, window.MoonCircusUI, window.FoldedRealmUI]) {
      renderer?.dispose?.(container);
    }
    container.removeEventListener('click', openGuide);
    container.replaceChildren();
    delete container.dataset.mission;
    if (target) window.GameHealth?.record('關閉', target.card);
  }

  function resetSession() {
    cancelDrags();
    for (const id of cooldownTimers.values()) clearInterval(id);
    for (const map of [localSelections, previewStates, cooldownTimers, cooldownUntilMap]) map.clear();
  }

  function renderIntoSlot(container, card, isOwner, isSolved, onAction, feedback = null, isPreview = false) {
    const st = isPreview && !card.minigameState ? getPreviewMinigameState(card) : card.minigameState;
    const prev = guideTargets.get(container);
    if (prev && (prev.card.code !== card.code || prev.type !== st?.type)) disposeSlot(container);
    if (st && !guideTargets.has(container)) window.GameHealth?.record('開啟', card);
    container.dataset.mission=st?.type||'';
    if (st?.type !== 'hanoi-tower' && hanoiViews.has(container)) {
      hanoiViews.get(container).scene.dispose();
      hanoiViews.delete(container);
    }
    const starGesture = starChartGestures.get(container);
    if (starGesture) {
      if (st?.type === 'star-chart' && starGesture.board.isConnected && starGesture.cardCode === card.code &&
          st.floorIdx === starGesture.floorIdx && !st.stageClear && !st.completed && isOwner && !isSolved) {
        starGesture.refresh = () => renderIntoSlot(container, card, isOwner, isSolved, onAction, feedback, isPreview);
        return;
      }
      starChartGestures.delete(container);
    }
    if (!st) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }
    container.classList.remove('hidden');
    if (st.type === 'potion-bench') renderPotionBench(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'balance-scale') renderBalanceScale(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'blind-maze') renderBlindMaze(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'monster-diner') renderMonsterDiner(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'hanoi-tower') renderHanoiTower(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'symbol-lock') renderSymbolLock(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'laser-array') renderLaserArray(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'chemistry-lab') renderChemistryLab(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'dial-lock') renderDialLock(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'bridge-path') renderBridgePath(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'river-crossing') renderRiverCrossing(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'water-jugs') renderWaterJugs(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'rune-fifteen') renderRuneFifteen(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'dorm-assign') renderDormAssign(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'backpack-pack') renderBackpack(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'curtain-call') renderCurtainCall(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'seismic-locator') renderSeismicLocator(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'shadow-maze') renderShadowMaze(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'gravity-astrolabe') renderGravityAstrolabe(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'phase-bridge') renderPhaseBridge(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'gear-vault') renderGearVault(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'prism-relay') renderPrismRelay(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'seal-boundary') renderSealBoundary(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (Object.hasOwn(window.DuoUI.names,st.type) || ['clockwork','crystal-mine','lost-gallery'].includes(st.type)) {
      const signature=JSON.stringify([card.code,card.twinRole,isOwner,isSolved,isPreview,st]);
      const current=container.querySelector('.expedition');
      if(current&&expeditionViews.get(current)===signature)return;
      clearMazeKeyboard();
      const refresh=()=>{
        expeditionViews.delete(container.querySelector('.expedition'));
        renderIntoSlot(container,card,isOwner,isSolved,onAction,null,isPreview);
      };
      const art={
        plus:renderPlusleSvg, minus:renderMinunSvg, blue:renderAbraSvg, orange:renderMewtwoSvg,
        wall:renderMtWallSvg, gate:renderMtLaserGateSvg, plate:renderMtPlateSvg,
        stairs:renderMtStairsSvg, flag:renderMtPortalSvg, socket:portalSocketSvg, charger:portalChargerSvg,
      };
      function bindKeys(root,handle){
        activeMazeKeyHandler=e=>{
          if(!root.isConnected||!root.getClientRects().length||document.querySelector('.mg-guide-overlay')||
              e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
          handle(e);
        };
        window.addEventListener('keydown',activeMazeKeyHandler);
      }
      const helpers={playSfx,tutBtnHtml,renderCoopHighFiveBar,getUiState,refresh,bindDragAndTap,art,bindKeys,esc};
      if (Object.hasOwn(window.DuoUI.names,st.type)) {
        window.DuoUI.render(container,card,st,isOwner,isSolved,onAction,isPreview,helpers);
      } else window.SoloUI.render(container,card,st,isOwner,isSolved,onAction,helpers);
      expeditionViews.set(container.querySelector('.expedition'),signature);
    }
    else if (st.type === 'moon-circus') {
      clearMazeKeyboard();
      window.MoonCircusUI.render(container,card,st,isOwner,isSolved,onAction,{playSfx,esc,tutBtnHtml,bindDragAndTap});
    }
    else if (st.type === 'folded-realm') {
      clearMazeKeyboard();
      window.FoldedRealmUI.render(container,card,st,isOwner,isSolved,onAction,{playSfx,esc,tutBtnHtml});
    }
    else if (st.type === 'time-corridor') renderTimeCorridor(container, card, st, isOwner, isSolved, onAction, feedback);
    else if (st.type === 'time-echo') renderTimeEcho(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'parallel-mosaic') renderMosaic(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else if (st.type === 'star-chart') renderStarChart(container, card, st, isOwner, isSolved, onAction, feedback, isPreview);
    else {
      container.innerHTML = '';
      return;
    }

    if (feedback && feedback.type === 'err') {
      const appEl = container.querySelector('.mg-apparatus');
      if (appEl) {
        appEl.classList.remove('mg-err-shake');
        void appEl.offsetWidth;
        appEl.classList.add('mg-err-shake');
      }
      const lifePill = container.querySelector('.mg-life-pill');
      if (lifePill) {
        const lostDot = lifePill.querySelector('.mg-life-dot.off');
        if (lostDot) {
          lostDot.classList.add('just-lost');
          lifePill.classList.add('mg-life-drop');
        }
      }
    }

    MissionKit.bindPad(container);
    container.addEventListener('click', openGuide);
    guideTargets.set(container, {type:st.type,card});
    if (isOwner && !isSolved && !feedback) {
      startTutorial(container, st.type, false, card.story, card);
    }
  }

  window.MinigameUI = {
    bindShadowPings,
    disposeSlot,
    resetCard,
    resetSession,
    laserTravelMs,
    renderIntoSlot(container, card, ...args) {
      try {
        renderIntoSlot(container, card, ...args);
      } catch (err) {
        window.GameHealth?.record('盤面繪製失敗', card, err.name);
        console.error('Mission render failed', card.code, err);
        disposeSlot(container);
        const message = document.createElement('p');
        message.textContent = '盤面暫時無法顯示，請關閉後重新開啟。若問題持續，請查看首頁的本分頁執行紀錄。';
        container.replaceChildren(message);
        container.classList.remove('hidden');
      }
    },
    handlePreviewAction,
    setCooldown,
  };
})();
