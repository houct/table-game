// 盤邊標記只由玩家填寫。滑行先在本機呈現，再按伺服器回傳的步數及排列確認。
window.RuneBoard = (() => {
  const views = new WeakMap();
  const colors = { R: '紅', B: '藍', G: '綠', Y: '黃' };
  const symbols = { bolt: '電', flame: '火', drop: '水', leaf: '草' };
  const row = i => Math.floor(i / 4);
  const col = i => i % 4;
  const signature = (moves, cells) => moves + ':' + cells.join(',');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dispose(slot) {
    const view = views.get(slot);
    if (!view) return;
    clearTimeout(view.timeout);
    clearTimeout(view.confirm);
    window.removeEventListener('keydown', view.key);
    views.delete(slot);
  }

  function render(slot, card, st, owner, solved, send, feedback, api) {
    const { getUiState, tutBtnHtml, glyph, bindDragAndTap, playSfx, instrumentTone } = api;
    const locked = !owner || solved || st.inserted;
    const round = [card.code, st.variantId, st.attempts, locked].join(':');
    const cells = st.board.flat();
    const sig = signature(st.moves, cells);
    let view = views.get(slot);
    if (view?.round === round && slot.contains(view.root)) {
      view.send = send;
      view.receive(sig, cells, st.moves, feedback);
      return;
    }
    const sealing = solved && view && !view.locked;
    dispose(slot);
    const notes = getUiState(card.code, () => ({}));
    const puzzle = st.variantId + ':' + st.attempts;
    if (notes.puzzle !== puzzle) Object.assign(notes, { puzzle, marks: [] });
    const tile = (id, relic = false) => {
      const [color, symbol] = id.split('_');
      const attrs = relic ? 'class="mg-rf-tile mg-rf-relic-tile col-' + color + '" id="mg-rf-relic" data-rf-relic="1"'
        : `class="mg-rf-tile col-${color}${sealing && id === st.missingTile ? ' just-inserted' : ''}" data-rf-tile="${id}"`;
      return `<button type="button" ${attrs} aria-label="${colors[color]}色${symbols[symbol]}符文" ${locked ? 'disabled' : ''}>
        <span class="mg-rf-tile-face">${glyph(symbol)}</span></button>`;
    };
    const axis = (offset) => Array.from({length:4}, (_, i) =>
      `<button type="button" data-note="${offset + i}" aria-haspopup="true" aria-expanded="false" ${locked ? 'disabled' : ''}></button>`).join('');
    slot.innerHTML = `<div class="mg-apparatus mg-rf-temple">
      <div class="mg-rf-hud">
        <span class="mg-rf-tag"><strong></strong> 步</span>
        <button type="button" class="mg-inline-clear-btn mg-rf-reset-btn" id="mg-rf-reset">↺ 重排</button>
        ${tutBtnHtml()}
      </div>
      <div class="mg-rf-board-wrap ${solved ? 'solved' : ''}">
        <div class="rf-corner" aria-hidden="true">✎</div>
        <div class="rf-cols">${axis(0)}</div><div class="rf-rows">${axis(4)}</div>
        <div class="mg-rf-board" id="mg-rf-board">
          <div class="mg-rf-grid-bg">${cells.map(() => '<div class="mg-rf-slot"></div>').join('')}</div>
          <div class="mg-rf-tiles-layer">${cells.filter(Boolean).map(id => tile(id)).join('')}</div>
        </div>
        <div class="rf-palette" hidden></div>
      </div>
      <div class="mg-rf-pedestal ${solved ? 'is-sealed' : ''}">
        <div class="mg-rf-pedestal-left">
          <div class="mg-rf-relic-slot">${solved ? '✦' : tile(st.missingTile, true)}</div>
          <div class="mg-rf-pedestal-info"><div class="mg-rf-pedestal-title">${solved ? '封印完成' : '封印磚'}</div>
          <div class="mg-rf-pedestal-sub">${solved ? '全數歸位' : '拖入空格 ↑'}</div></div>
        </div>
        <button type="button" class="mg-key-amber mg-rf-insert-btn" id="mg-rf-insert-btn">嵌入驗證</button>
      </div>
      <div class="mg-rf-foot"><button type="button" class="mg-wj-reroll-ghost" id="mg-rf-reroll"></button></div>
      <div class="mg-msg-slot" role="status"></div>
    </div>`;

    const root = slot.firstElementChild;
    const find = sel => root.querySelector(sel);
    const board = find('#mg-rf-board');
    const layer = find('.mg-rf-tiles-layer');
    const slots = [...root.querySelectorAll('.mg-rf-slot')];
    const tiles = new Map([...layer.children].map(t => [t.dataset.rfTile, t]));
    const reset = find('#mg-rf-reset'), reroll = find('#mg-rf-reroll'), insert = find('#mg-rf-insert-btn');
    const report = find('.mg-msg-slot');
    const palette = find('.rf-palette');
    const marks = [...root.querySelectorAll('[data-note]')];
    const badge = value => colors[value] ? `<i class="rf-${value}">${colors[value]}</i>` : value ? glyph(value) : '?';
    let editing = null;
    function closeNotes() {
      palette.hidden = true;
      editing = null;
      marks.forEach((btn, i) => {
        const value = notes.marks[i];
        btn.innerHTML = badge(value);
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', `第${i % 4 + 1}${i < 4 ? '欄圖案' : '列顏色'}，${symbols[value] || colors[value] || '未記錄'}`);
      });
    }
    closeNotes();
    root.addEventListener('click', e => {
      const mark = e.target.closest('[data-note]');
      const pick = e.target.closest('[data-pick]');
      if (mark && editing !== +mark.dataset.note) {
        closeNotes();
        editing = +mark.dataset.note;
        mark.setAttribute('aria-expanded','true');
        const options = editing < 4 ? symbols : colors;
        palette.innerHTML = [...Object.keys(options), ''].map(k =>
          `<button type="button" data-pick="${k}" aria-label="${options[k] || '清除'}">${k ? badge(k) : '×'}</button>`).join('');
        palette.hidden = false;
        palette.querySelector('button').focus({preventScroll:true});
        playSfx('step');
      } else {
        if (pick && editing !== null) {
          notes.marks[editing] = pick.dataset.pick;
          marks[editing].focus({preventScroll:true});
          playSfx('pop');
        }
        if (editing !== null) closeNotes();
      }
    });

    let current = cells, moves = st.moves, drag = null;
    let confirmed = { sig, cells, moves };
    const pending = [];
    const controls = () => {
      const busy = locked || pending.length > 0;
      reset.disabled = busy || moves === 0;
      reroll.disabled = insert.disabled = busy;
      find('#mg-rf-relic')?.toggleAttribute('disabled', busy);
    };
    function paint() {
      layer.style.setProperty('--speed', pending.length > 1 ? '82ms' : '142ms');
      current.forEach((id, i) => {
        slots[i].dataset.rfEmpty = id ? '0' : '1';
        slots[i].classList.toggle('is-empty', !id);
        if (!id) return;
        const t = tiles.get(id);
        t.dataset.rfR = row(i);
        t.dataset.rfC = col(i);
        t.style.left = `calc(${col(i)*25}% + 3px)`;
        t.style.top = `calc(${row(i)*25}% + 3px)`;
        t.style.transform = '';
        t.classList.remove('rf-held');
      });
      find('.mg-rf-tag strong').textContent = moves;
      controls();
    }
    function cancelConfirm() {
      clearTimeout(view.confirm);
      view.confirm = null;
      reroll.classList.remove('is-confirming');
      reroll.textContent = '🔀 更換彩磚';
    }
    function rollback() {
      pending.length = 0;
      drag = null;
      current = confirmed.cells;
      moves = confirmed.moves;
      report.textContent = '';
      paint();
    }
    function receive(id, next, count, fb) {
      // 同一次操作可能先收到房間廣播、再收到回覆。兩者都不能中斷下一次拖曳。
      if (id !== confirmed.sig) {
        confirmed = { sig:id, cells:next, moves:count };
        const index = pending.indexOf(id);
        if (index < 0) rollback();
        else pending.splice(0, index + 1);
        if (!pending.length) clearTimeout(view.timeout);
        controls();
      }
      if (fb?.type === 'err') {
        report.textContent = '';
        void report.offsetWidth;
        report.className = 'mg-msg-slot err';
        report.textContent = fb.text;
        const pedestal = find('.mg-rf-pedestal');
        pedestal.classList.remove('bounce-reject');
        void pedestal.offsetWidth;
        pedestal.classList.add('bounce-reject');
      }
    }
    function plan(i) {
      const hole = current.indexOf(null);
      if (i < 0 || i > 15 || i === hole || hole < 0) return null;
      const dx = Math.sign(col(hole) - col(i)), dy = Math.sign(row(hole) - row(i));
      if (dx && dy) return null;
      const step = dy * 4 + dx, chain = [];
      for (let j = i; j !== hole; j += step) chain.push(j);
      return { i, dx, dy, step, chain };
    }
    function push(move) {
      if (!move || pending.length >= 4) {
        paint();
        instrumentTone(120, 70, 70);
        return;
      }
      const { i, step, chain } = move;
      const next = current.slice();
      chain.forEach((j, n) => {
        next[j + step] = current[j];
        instrumentTone(290 + 65*n, 145, 72, n*26, .048, 'triangle');
      });
      next[i] = null;
      current = next;
      pending.push(signature(++moves, current));
      report.textContent = '';
      cancelConfirm();
      paint();
      clearTimeout(view.timeout);
      view.timeout = setTimeout(rollback, 10000);
      view.send('slide', { r:row(i), c:col(i) });
    }
    const indexOf = t => 4 * Number(t.dataset.rfR) + Number(t.dataset.rfC);
    function preview(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { x, y, move, t } = drag;
      const dx = e.clientX - x, dy = e.clientY - y;
      const dist = Math.hypot(dx, dy);
      if (dist < 6 && !drag.moved) return;
      drag.moved = true;
      const along = move ? dx * move.dx + dy * move.dy : 0;
      const valid = along > 0 && along >= Math.abs(move.dx * dy - move.dy * dx);
      drag.offset = valid ? Math.min(along, layer.clientWidth / 4) : 0;
      const resistance = Math.min(.2, 6 / (dist || 1));
      const targets = move ? move.chain.map(i => tiles.get(current[i])) : [t];
      for (const el of targets) {
        el.classList.add('rf-held');
        el.style.transform = valid ? `translate(${move.dx * drag.offset}px,${move.dy * drag.offset}px)`
          : el === t ? `translate(${dx * resistance}px,${dy * resistance}px)` : '';
      }
    }
    function finish(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (e.type === 'pointerup') preview(e);
      const { move, moved, offset, t } = drag;
      drag = null;
      if (e.type === 'pointerup' && (!moved || offset >= layer.clientWidth / 16)) {
        if (!move && !reduced()) t.animate([{translate:'0'}, {translate:'0 -4px'}, {translate:'0'}], 185);
        push(move);
      } else {
        if (moved && !offset) instrumentTone(125, 65, 80);
        paint();
      }
    }
    function key(e) {
      if (!root.isConnected || !root.getClientRects().length || document.querySelector('.mg-guide-overlay,#mg-reroll-alert-overlay') ||
          e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'Escape') closeNotes();
      if (editing !== null || drag) return;
      const hole = current.indexOf(null);
      const i = { ArrowUp:hole + 4, ArrowDown:hole - 4, ArrowLeft:hole + 1, ArrowRight:hole - 1 }[e.key];
      if (i !== undefined) {
        e.preventDefault();
        push(plan(i));
      }
    }
    view = { root, round, locked, send, receive, key };
    views.set(slot, view);
    paint();
    cancelConfirm();
    if (locked) return;
    window.addEventListener('keydown', key);
    board.onpointerdown = e => {
      const t = e.target.closest('[data-rf-tile]');
      if (editing !== null) { closeNotes(); return; }
      if (!t || !e.isPrimary || e.button !== 0 || drag) return;
      t.setPointerCapture(e.pointerId);
      drag = { id:e.pointerId, t, x:e.clientX, y:e.clientY, move:plan(indexOf(t)) };
    };
    board.onpointermove = preview;
    board.onpointerup = board.onpointercancel = board.onlostpointercapture = finish;
    board.onclick = e => {
      const t = e.target.closest('[data-rf-tile]');
      if (!e.detail && t && !drag) push(plan(indexOf(t)));
    };
    const seal = () => {
      if (!insert.disabled && !drag) {
        cancelConfirm();
        playSfx('pop');
        view.send('insert', {});
      }
    };
    const relic = find('#mg-rf-relic');
    bindDragAndTap(relic, { dropRoot:root, dragButton:true, dropSelector:'[data-rf-empty="1"]', onTap:seal, onDrop:seal });
    relic.onclick = e => { if (!e.detail) seal(); };
    insert.onclick = seal;
    reset.onclick = () => { cancelConfirm(); playSfx('pop'); view.send('reset', {}); };
    reroll.onclick = () => {
      playSfx('pop');
      if (view.confirm) {
        cancelConfirm();
        view.send('reroll', {});
      } else {
        reroll.classList.add('is-confirming');
        reroll.textContent = '再點一次換題，隊友線索也會更新';
        view.confirm = setTimeout(cancelConfirm, 3500);
      }
    };
  }
  return { render, dispose };
})();
