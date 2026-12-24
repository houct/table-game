// Both the opening and the pocket envelope read the current hand. They never
// replace the mission viewer, so its local gestures and notes survive a visit.
window.ClueExchange = (() => {
  const id = name => document.getElementById(name);
  const sheet = id('clue-wallet'), intro = id('exchange-start'), notice = id('mail-notice');
  const clock = new Map(), calls = new Map(), sending = new Set();
  let connection, noticeTimer, ticker, focusId;
  const icon = '<svg aria-hidden="true" viewBox="0 0 28 22"><rect x="1.5" y="2" width="25" height="18" rx="3"/><path d="m3 4 11 9L25 4M3 18l7-7m15 7-7-7"/></svg>';
  const eligible = s => s?.status === 'playing' && s.me && !s.me.isGM && !s.isPreview && s.deckMode !== 'badge';
  const name = (s,card) => isPokemonDeck(s) ? card.character || card.code : card.code;
  const target = (s,cl) => cl.hideTarget ? '密語' : getCardDisplayName(s,cl.targetCode);
  const ask = '我需要情報';
  const buttonLabel = n => '隨身情報' + (n ? '，待轉告 ' + n + ' 條' : '');
  const stamp = n => icon + (n ? '<b>' + n + '</b>' : '');

  function list(s) {
    const used = getUsedClues(s.roomId);
    const open = new Set(s.overview.filter(o=>!o.solved && o.ownerId !== s.me.id).map(o=>o.code));
    return s.myCards.flatMap(card => card.clues.flatMap((cl,i) => {
      if (!open.has(cl.targetCode)) return [];
      const key = clueMarkKey(s,card,i);
      return [{cl, key, marked:used.has(key) || cl.delivered}];
    }));
  }

  function handButton(s) {
    if (!eligible(s) || s.party?.exchange) return '';
    const n = list(s).filter(item=>!item.marked).length;
    return `<button type="button" class="mail-toggle" aria-label="${buttonLabel(n)}">${stamp(n)}</button>`;
  }

  function requestButton(s,card) {
    if (!eligible(s) || !card.canRequestClue) return '';
    return `<button class="mail-ask" type="button" data-ask="${escapeHtml(card.code)}">${ask}</button>`;
  }

  function time(node,s) {
    const phase = s.party?.exchange;
    node.classList.toggle('hidden', !phase);
    if (!phase) return clock.delete(node);
    clock.set(node,{until:performance.now()+phase.remainingMs, total:phase.durationMs});
    tick();
  }

  // Only count client-side for display. The server opens the missions and
  // sends a fresh snapshot even if no one has touched a phone during the minute.
  function tick() {
    clearTimeout(ticker);
    const now = performance.now();
    for (const [node,{until,total}] of clock) {
      const ms = Math.min(total, Math.max(0,until-now));
      const text = formatDuration(Math.ceil(ms/1000)*1000);
      const timer = node.querySelector('time');
      if (timer.textContent !== text) timer.textContent = text;
      node.style.setProperty('--time-left',ms/total);
      if (!ms) clock.delete(node);
    }
    for (const [key,end] of calls) if (end <= now) calls.delete(key);
    for (const btn of document.querySelectorAll('[data-ask]')) {
      const key = btn.dataset.ask;
      const seconds = Math.ceil(((calls.get(key)||0)-now)/1000);
      btn.disabled = sending.has(key) || seconds > 0;
      const text = seconds>0 ? '已呼叫 · '+seconds+' 秒' : sending.has(key) ? '呼叫中…' : ask;
      if (text !== btn.textContent) btn.textContent = text;
    }
    for (const row of document.querySelectorAll('.mail-entry')) {
      row.classList.toggle('calling',calls.has(row.dataset.clueId));
    }
    if (clock.size || calls.size) ticker = setTimeout(tick,250);
  }

  function receipts(s,card) {
    if (!card.requiredClueCount || card.solved) return '';
    const key = isPokemonDeck(s) ? AtlasHand.tallyKey(s,card) : card.code;
    const marks = getClueDots(s.roomId,key);
    const dots = Array.from({length:card.requiredClueCount},(_,i)=>
      `<button type="button" data-receipt="${escapeHtml(key)}" data-dot="${i}" aria-pressed="${marks.has(i)}"
        aria-label="已收到第 ${i+1} 條情報">${marks.has(i)?'✓':i+1}</button>`);
    return `<div class="mail-receipts">已收到 ${marks.size}/${dots.length} ${dots.join('')}</div>`;
  }

  function page(s, root, entries) {
    const players = s.myCards.map(card=>{
      const title = isPokemonDeck(s) ? card.title : '';
      const role = escapeHtml(name(s,card));
      const goal = card.puzzle && card.type !== 'clue-only' ?
        `<details><summary>${escapeHtml(title || '查看任務')}</summary><p>${escapeHtml(card.puzzle)}</p></details>` : '';
      return `<div class="mail-identity"><div>${AtlasHand.insignia(card.character)}<strong>${role}</strong>
        ${requestButton(s,card)}</div>${goal}${receipts(s,card)}</div>`;
    }).join('');
    const n = entries.filter(e=>!e.marked).length;
    const letters = entries.map(({cl,key,marked})=>{
      const label = cl.hideTarget ? window.Workbench.clueBadge(cl.emblemRole) || '隨身密語'
        : '給 ' + escapeHtml(target(s,cl));
      return `<article class="mail-entry" data-clue-id="${escapeHtml(cl.id)}">
        <div><strong>${label}</strong>
          <button type="button" data-mail-mark="${escapeHtml(key)}" aria-pressed="${marked}" ${cl.delivered?'disabled':''}>
            ${marked?'✓ 已轉告':'標為已轉告'}
          </button></div>
        <p>${escapeHtml(cl.text)}</p>
        ${cl.imageUrl ? `<details><summary>查看圖卡</summary><img src="${escapeHtml(cl.imageUrl)}" alt="情報圖卡"></details>` : ''}
      </article>`;
    }).join('');
    const roles = `<h3 class="mail-roles">我的角色</h3>${players || '<p>這局沒有手牌，幫忙找隊友吧！</p>'}`;
    const first = s.party.exchange && s.myCards.length <= 1;
    const shortcuts = s.myCards.length>1 || entries.length>3 ? `<nav aria-label="快速跳到">
      <button type="button" data-mail-jump="letters">待轉告 · ${n}</button>
      <button type="button" data-mail-jump="roles">我的角色 · ${s.myCards.length}</button>
    </nav>` : '';
    const html = `${shortcuts}${first ? roles : ''}<h3 class="mail-letters">${n?'待轉告 · '+n+' 條':entries.length?'已轉告情報':'暫無待轉告情報'}</h3>
      ${n?'<p>找到對方，說出線索或直接給對方看。</p>':''}
      ${letters}
      ${first ? '' : roles}`;
    if (root.markup !== html) {
      const scroll = root.scrollTop;
      const expanded = [...root.querySelectorAll('details')].map(el=>el.open);
      const active = document.activeElement?.dataset.mailMark;
      root.innerHTML = root.markup = html;
      root.querySelectorAll('details').forEach((el,i)=>{el.open = !!expanded[i];});
      if (active) [...root.querySelectorAll('[data-mail-mark]')].find(el=>el.dataset.mailMark===active)?.focus({preventScroll:true});
      root.scrollTop = scroll;
    }
    tick();
  }

  function refresh(s) {
    const show = eligible(s);
    const entries = show ? list(s) : [];
    const n = entries.filter(e=>!e.marked).length;
    const opening = show && !!s.party?.exchange;
    for (const btn of [id('mail-pv'),id('mail-puzzle'),id('mail-hand')]) {
      btn.classList.toggle('hidden', !show || opening || (btn.id==='mail-hand' && isPokemonDeck(s)));
      const label = buttonLabel(n);
      if (btn.getAttribute('aria-label') !== label) {
        btn.innerHTML = stamp(n);
        btn.setAttribute('aria-label',label);
      }
    }
    id('hand-section').classList.toggle('exchanging', opening);
    if (!show) return close();
    if (focusId && !entries.some(e=>e.cl.id === focusId)) dismiss();
    if (opening || sheet.open) page(s,(opening?intro:sheet).querySelector('.mail-pages'),entries);
    if (calls.size) requestAnimationFrame(tick);
  }

  function dismiss() {
    clearTimeout(noticeTimer);
    notice.classList.add('hidden');
    focusId = null;
  }
  function close() {
    dismiss();
    if (sheet.open) sheet.close();
  }
  function open(clueId) {
    const s = currentState;
    if (!eligible(s)) return;
    dismiss();
    const opening = s.party?.exchange;
    sheet.querySelector('[role=status]').textContent = '';
    if (!opening && !sheet.open) sheet.showModal();
    refresh(s);
    const root = (opening?intro:sheet).querySelector('.mail-pages');
    const row = [...root.querySelectorAll('.mail-entry')].find(el=>el.dataset.clueId===clueId);
    if (row) row.scrollIntoView({block:'center'});
    else root.scrollTop = 0;
    SoundDesk.cue('flip');
  }

  function receive(msg) {
    const s = currentState;
    if (!eligible(s) || msg.startedAt!==s.startedAt || msg.dealRevision!==s.dealRevision) return;
    const matches = list(s).filter(e=>msg.ids.includes(e.cl.id));
    if (!matches.length) return;
    for (const e of matches) calls.set(e.cl.id,performance.now()+msg.wait);
    tick();
    triggerHaptic([50,40,50]);
    if (sheet.open) return;
    dismiss();
    const cl = matches[0].cl;
    focusId = cl.id;
    notice.innerHTML = icon + '<span>' + (cl.hideTarget ? '隊友正在找密語' : escapeHtml(target(s,cl))+' 需要情報') + '</span><b>查看</b>';
    notice.classList.remove('hidden');
    noticeTimer = setTimeout(dismiss,6000);
  }

  function send(event, data, callback) {
    if (!connection.connected) return callback({error:'連線中斷，請稍後再試。'});
    connection.timeout(5000).emit(event,data,(err,res)=>callback(err ? {error:'連線逾時，請稍後再試。'} : res));
  }
  function request(code) {
    const s = currentState;
    if (!eligible(s) || sending.has(code) || calls.get(code) > performance.now()) return;
    sending.add(code);
    tick();
    send('game:requestClue',{cardCode:code},res=>{
      sending.delete(code);
      if (currentState?.startedAt!==s.startedAt || currentState?.dealRevision!==s.dealRevision) return;
      if (res.wait) calls.set(code,performance.now()+res.wait);
      tick();
      if (res.error && sheet.open) sheet.querySelector('[role=status]').textContent = res.error;
      else if (res.error) showToast(res.error,'error');
      else triggerHaptic(25);
    });
  }

  function sync(s,previous) {
    const same = previous?.roomId===s.roomId && previous.startedAt===s.startedAt;
    if (!same || previous.dealRevision!==s.dealRevision || !eligible(s)) {
      close();
      sending.clear();
      calls.clear();
      for (const root of [intro,sheet].map(n=>n.querySelector('.mail-pages'))) {
        root.replaceChildren();
        root.markup = null;
      }
    }
    time(id('exchange-host'), s.me?.isHost ? s : {});
    time(intro,eligible(s) ? s : {});
    if (!eligible(s)) return;
    const now = performance.now();
    for (const card of s.myCards) {
      if (card.callMs) calls.set(card.code,now+card.callMs);
      for (const cl of card.clues) if (cl.callMs) calls.set(cl.id,now+cl.callMs);
    }
    if (same && previous.party?.exchange && !s.party.exchange) {
      intro.querySelector('.mail-pages').replaceChildren();
      showToast('任務開放！點信封仍可查看情報。','success');
      triggerHaptic(40);
    }
  }

  function bind(socket) {
    connection = socket;
    socket.on('room:clueCall',receive);
    id('exchange-seconds').onchange = e => send('room:setDealConfig',{exchangeSeconds:Number(e.target.value)},res=>{
      if (res.error) { lobby(currentState); showToast(res.error,'error'); }
    });
    notice.onclick = ()=>open(focusId);
    sheet.querySelector('header button').onclick = close;
    sheet.onkeydown = e => e.stopPropagation();
    sheet.onclick = e => { if (e.target===sheet) close(); };
    document.addEventListener('click',e=>{
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.matches('.mail-toggle')) return open();
      if (btn.dataset.mailJump) {
        const pages = btn.closest('.mail-pages');
        const section = pages.querySelector('.mail-'+btn.dataset.mailJump);
        section.scrollIntoView({block:'start'});
        return;
      }
      if (btn.dataset.ask) {
        sheet.querySelector('[role=status]').textContent = '';
        return request(btn.dataset.ask);
      }
      if (btn.dataset.mailMark) {
        onToggleClueUsed(btn.dataset.mailMark);
        SoundDesk.cue('stamp');
        triggerHaptic(18);
      }
      if (btn.dataset.receipt) {
        onToggleClueDot(btn.dataset.receipt,Number(btn.dataset.dot));
        SoundDesk.cue('stamp');
        triggerHaptic(18);
      }
      if (btn.dataset.exchange) {
        btn.disabled = true;
        send('room:exchange',{action:btn.dataset.exchange,startedAt:currentState.startedAt},res=>{
          btn.disabled = false;
          if (res.error) showToast(res.error,'error');
        });
      }
    });
  }
  function lobby(s) {
    id('exchange-setting').classList.toggle('hidden', !s.me?.isHost || s.deckMode==='badge');
    id('exchange-seconds').value = s.exchangeSeconds;
  }
  function blocked(s) {
    if (!s.party?.exchange) return false;
    showToast('先交換情報，倒數結束後就能挑戰。');
    return true;
  }
  return {bind,sync,lobby,refresh,close,blocked,handButton,requestButton,
    board:s => time(id('exchange-board'),s)};
})();
