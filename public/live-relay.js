// The projector receives only the host's current program. The score wall and
// the GM console share the same remote commands, never player input handlers.
window.LiveCast = (() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const stage = byId('live-stage');
  const panels = byId('live-views');
  const picker = byId('live-picker');
  const change = byId('live-change');
  const remote = byId('live-desk');
  const pages = byId('remote-pages');
  pages.innerHTML = byId('wall-pages').innerHTML;
  pages.onclick = e => {
    const page = e.target.closest('[data-page]')?.dataset.page;
    if (page) send('page',{page});
  };
  const html = (node, markup) => {
    if (node.liveMarkup === markup) return;
    node.liveMarkup = markup;
    node.innerHTML = markup;
  };
  const toolbar = byId('host-display');
  const setup = byId('live-setup');
  const more = byId('btn-gm-more');
  const toggle = byId('btn-gm-live');
  const project = byId('btn-gm-popout-board');
  const devices = byId('live-devices');
  const filter = byId('live-filter');
  const channels = byId('live-selector');
  const pair = byId('host-pair');
  // The QR contains only the room. The second device must still enter the
  // PIN via the existing GM sign-in flow, separate from display permissions.
  for (const button of document.querySelectorAll('button.gm-pin-pill')) {
    button.onclick = () => {
      if (!currentState?.me?.isGM || !currentState.gmPin || isBoardMode) return;
      const {roomId,gmPin} = currentState;
      const url = new URL('/gm',location.origin);
      url.searchParams.set('sync',roomId);
      pair.querySelector('img').src = '/api/qrcode?text=' + encodeURIComponent(url.href);
      pair.querySelector('b').textContent = roomId;
      pair.querySelector('strong').textContent = gmPin;
      pair.showModal();
    };
  }
  pair.onclose = () => { pair.querySelector('strong').textContent = ''; };
  const screenKey = room => 'projector/' + room;
  let popup, pendingTimer;
  function request(roomId) {
    const payload = {roomId};
    try { payload.screenKey = sessionStorage.getItem(screenKey(roomId)); } catch {}
    return payload;
  }

  function connected({roomId, screenKey:key, restored}) {
    // The launch key is single-use. Only the cookie-less fallback needs
    // a per-tab key to reconnect. No persistent secrets in web storage.
    try {
      if (key) sessionStorage.setItem(screenKey(roomId),key);
      else sessionStorage.removeItem(screenKey(roomId));
    } catch {}
    document.title = '記分板 · ' + roomId;
    if (restored) showToast('已恢復轉播權限','info',2000);
  }

  function expand(open) {
    toggle.setAttribute('aria-expanded',String(open));
    remote.classList.toggle('hidden',!open);
    if (open) {
      byId('host-actions').open = false;
      more.setAttribute('aria-expanded','false');
    }
  }
  more.onclick = () => more.setAttribute('aria-expanded',String(more.getAttribute('aria-expanded')!=='true'));
  toggle.onclick = () => expand(remote.classList.contains('hidden'));

  function finishOpening() {
    clearTimeout(pendingTimer);
    project.disabled = false;
    byId('live-project-hint').textContent = '給延伸螢幕';
  }

  project.onclick = () => {
    if (!socket.connected) return showToast('連線中斷，請稍候再試','error');
    const {roomId,liveDesk} = currentState;
    if (!liveDesk || project.disabled) return;
    expand(true);
    if (popup && !popup.win.closed && popup.roomId === roomId &&
        liveDesk.screens.some(s=>s.number===popup.number && s.online && s.authorized)) {
      popup.win.focus();
      return;
    }
    // Open during the click, before awaiting the host-only server command.
    const win = window.open('', '_blank', 'width=1280,height=800');
    if (!win) return showToast('請允許此網站開啟彈出式視窗，再按一次「開啟投影視窗」。','error');
    win.opener = null;
    win.document.title = '正在開啟記分板';
    win.document.body.textContent = '正在連線到記分板…';
    win.document.body.style.cssText = 'background:#0c192c;color:#fff;display:grid;place-items:center;height:90vh;font:20px system-ui';
    // Only the fresh, empty popup has a copy of the opener's session.
    // Never carry host credentials into the audience window.
    try { win.sessionStorage.clear(); } catch {}
    project.disabled = true;
    byId('live-project-hint').textContent = '連線中…';
    socket.timeout(6000).emit('gm:live',{action:'project'},(err,res)=>{
      if (err || !res?.ok || res.roomId !== currentState?.roomId || win.closed) {
        finishOpening();
        if (!win.closed) win.close();
        return showToast('無法開啟投影，請重新開啟投影視窗。','error');
      }
      popup = {win, roomId, number:res.screenNumber};
      // The one-use reservation stays out of URLs, logs and copied links.
      try { win.sessionStorage.setItem(screenKey(roomId),res.screenKey); }
      catch {
        finishOpening();
        popup = null;
        showToast('瀏覽器未允許儲存，請在轉播控制台核對投影編號並授權。','info');
      }
      win.location.replace('/gm?board=' + encodeURIComponent(roomId));
      if (popup) pendingTimer = setTimeout(()=>{
        finishOpening();
        showToast('尚未連上投影，請確認視窗已開啟。','info');
      },15000);
    });
  };

  function displayCount(data) {
    return (data?.hostDisplays || 0) + (data?.screens.filter(s=>s.authorized && s.online).length || 0);
  }
  function send(action, options = {}) {
    if (!socket.connected) return showToast('連線中斷，請稍候再試','error');
    const display = isBoardMode && !boardState?.director;
    if (display && !boardState?.authorized) return showToast('請先由主持人授權轉播。','info');
    const command = display
      ? {action,code:options.code,roomId:boardState.roomId,startedAt:boardState.startedAt}
      : {action,...options};
    socket.timeout(6000).emit(display ? 'board:live' : 'gm:live',command,(err,res)=>{
      if (err || !res?.ok) showToast(res?.error || '轉播指令未送達，請再試一次','error');
      else if (action === 'show' && !isBoardMode && !project.disabled && !displayCount(currentState?.liveDesk)) {
        enterBoardModeFromGM();
      }
    });
  }
  function start(code) {
    const data = currentState?.liveDesk;
    // Keep the phone at the controls if a scoreboard hasn't been paired yet.
    if (!isBoardMode && !displayCount(data) && data?.screens.some(s=>s.online)) {
      expand(true);
      devices.open = true;
      devices.scrollIntoView({block:'center'});
      showToast('請先核對筆電的投影編號，再按「授權轉播」。','info');
      return;
    }
    send('show',{code});
  }
  let captureTimer;
  function focus(camera) {
    clearInterval(captureTimer);
    const heading = byId('pv-title');
    heading.classList.remove('on-camera');
    if (!camera) return;
    let last;
    captureTimer = setInterval(()=>{
      const item = pvState.items?.[pvState.activeIdx];
      const active = !el.modalPropViewer.classList.contains('hidden') &&
        (item?.stele?.code || item?.cardCode) === camera.code;
      heading.classList.toggle('on-camera',active);
      if (!active || !camera.id || !socket.connected) return;
      let values;
      if (camera.type === 'stele') {
        const {rotation,scale,tx,ty} = pvState;
        const width = byId('pv-img').offsetWidth;
        if (!width) return;
        values = [((Math.round(rotation)%360)+360)%360,Math.round(100*scale),
          Math.round(100*tx/width),Math.round(100*ty/width)];
      } else values = MinigameUI.cameraValues(camera.code,camera.type);
      const signature = JSON.stringify(values);
      if (!values || signature === last) return;
      last = signature;
      socket.emit('live:motion',{id:camera.id,values});
    },100);
  }
  function motion({code,values}) {
    const item = boardState?.live?.find(v=>v.code===code);
    if (isBoardMode && item && views.length===1) views[0].update({...item,motion:values});
  }
  document.addEventListener('click',e=>{
    const button = e.target.closest('[data-live]');
    if (!button) return;
    const {live,code,number} = button.dataset;
    if (picker.contains(button)) picker.close();
    if (live === 'show') start(code);
    else if (live === 'grant' || live === 'revoke') send(live,{number});
    else if (live === 'stop') send(live);
  });
  byId('board-case-grid').addEventListener('keydown',e=>{
    if (!e.target.dataset.live || !['Enter',' '].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) e.target.click();
  });
  document.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && !e.repeat && !picker.open &&
        !stage.classList.contains('hidden') && boardState?.authorized) send('stop');
  });
  byId('live-leave').onclick = () => byId('btn-board-back-gm').click();

  // Only show the role and holder names already visible on this scoreboard.
  // In particular, the public selector never groups the two halves of a pair.
  function renderChoices(state) {
    const choices=state.overview.filter(item=>!item.solved).map(item=>
      `<button type="button" data-live="show" data-code="${escapeHtml(item.code)}">
        <strong>${escapeHtml(item.character || item.title)}</strong><span>${escapeHtml(item.ownerName)}</span>
      </button>`);
    html(byId('live-choices'),choices.join(''));
  }
  change.onclick = () => {
    if (!boardState?.authorized || !boardState.live?.length) return;
    renderChoices(boardState);
    picker.showModal();
  };

  function tile(state, item) {
    return state.authorized && !state.party?.exchange && !item.solved && state.status === 'playing'
      ? `role="button" tabindex="0" data-live="show" data-code="${escapeHtml(item.code)}" aria-label="轉播 ${escapeHtml(item.character || item.title)} · ${escapeHtml(item.ownerName)}"` : '';
  }

  function button(state, item) {
    if (!state.liveDesk || state.party?.exchange || state.status !== 'playing' || item.solved) return '';
    return state.liveDesk.codes.includes(item.code)
      ? '<button class="live-switch on" data-live="stop">停止轉播</button>'
      : `<button class="live-switch" data-live="show" data-code="${escapeHtml(item.code)}">▷ ${item.linkedGroup ? '雙人並排' : '轉播'}</button>`;
  }

  function search() {
    const q = filter.value.trim().toLowerCase();
    let count = 0;
    for (const button of channels.children) {
      button.hidden = !!q && !button.textContent.toLowerCase().includes(q);
      if (!button.hidden) count++;
    }
    byId('live-empty').hidden = !!count;
  }
  filter.oninput = () => { search(); channels.scrollTop = 0; };

  const clock = new Intl.DateTimeFormat('zh-TW',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function memoryLabel(screen) {
    if (!screen.authorized) return '';
    const end = screen.resumeUntil;
    if (!end || end<=Date.now()) return '<small>僅限目前連線</small>';
    const nextDay = new Date(end).toDateString()!==new Date().toDateString();
    return `<small>免重新授權至 ${nextDay?'明天 ':''}${clock.format(end)}</small>`;
  }

  function desk(state) {
    const data = state.liveDesk;
    if (pair.open && (!data || toolbar.dataset.room !== state.roomId || state.status !== toolbar.dataset.phase)) pair.close();
    toolbar.classList.toggle('hidden',!data);
    if (!data) return;
    const lobby = state.status === 'lobby';
    const playing = state.status === 'playing';
    const slot = byId(lobby ? 'lobby-display-slot' : 'gm-display-slot');
    if (toolbar.parentNode !== slot) slot.append(toolbar);
    if (toolbar.dataset.room !== state.roomId || (lobby && toolbar.dataset.phase !== state.status)) {
      expand(false);
      more.setAttribute('aria-expanded','false');
      devices.open = false;
      devices.dataset.waiting = '';
      filter.value = '';
      toolbar.dataset.room = state.roomId;
    }
    toolbar.dataset.phase = state.status;

    const {codes,screens} = data;
    pages.hidden = lobby;
    for (const btn of pages.children) {
      btn.setAttribute('aria-pressed',String(!codes.length && btn.dataset.page===data.page));
    }
    const connected = displayCount(data);
    const waiting = screens.filter(s=>!s.authorized && s.online);
    const waitingIds = waiting.map(s=>s.number).join(',');
    const scoresOnly = !connected && waiting.length > 0;
    setup.hidden = !lobby || !!connected || scoresOnly;
    if (!setup.hidden) setup.querySelector('b').textContent = state.roomId;
    if (waitingIds && waitingIds !== devices.dataset.waiting) {
      // In the lobby the first laptop can be paired right where it appears.
      // Another viewer joining during a game must not displace the controls.
      if (lobby && scoresOnly && !devices.dataset.waiting) expand(true);
      if (!connected) devices.open = true;
    }
    if (!waitingIds && devices.dataset.waiting) devices.open = false;
    devices.dataset.waiting = waitingIds;
    if (project.disabled && popup?.roomId === state.roomId && screens.some(s=>s.number===popup.number && s.online)) {
      finishOpening();
    }
    const cards = state.gmCards || [];
    const live = cards.find(c=>codes.includes(c.code));
    const title = live?.title.split('・')[0];
    const hint = byId('live-remote-hint');
    hint.textContent = live ? '正在播 ' + title : scoresOnly ? '記分板已連線' :
      connected ? connected+' 台可轉播' : lobby ? '管理投影' : '選擇播哪一關';
    toggle.classList.toggle('has-screen',connected > 0);
    toggle.classList.toggle('needs-grant',scoresOnly);
    toggle.classList.toggle('on-air',!!live);
    remote.classList.toggle('on-air',!!live);
    remote.querySelector('.live-stop').hidden = !live;
    byId('live-current').textContent = live ? '正在播 ' + title :
      scoresOnly ? '只看分數免授權' :
      !playing ? (connected ? '已授權轉播' : '尚未連接記分板') + (lobby && connected ? '，開局後就能選台' : '') :
      connected ? '點任務，或在記分板點角色' : '點任務，在這台播放';
    const summary = devices.querySelector('summary');
    summary.textContent = scoresOnly ? '想播任務？核對筆電上的投影編號' :
      waiting.length ? `管理螢幕 · ${connected} 台可轉播，${waiting.length} 台僅記分板` :
      connected ? `管理螢幕 · ${connected} 台已連線` : screens.length ? '管理投影裝置' : '用另一台電腦投影';
    html(byId('live-screens'),screens.map(s =>
      `<div class="live-device">
        <span>投影 ${s.number} · ${!s.online?'離線':s.automatic?'已自動授權':s.authorized?'可點角色轉播':'僅記分板'}${memoryLabel(s)}</span>
        <button type="button" data-live="${s.authorized?'revoke':'grant'}" data-number="${s.number}"
          aria-label="${s.authorized?'撤回授權':'授權轉播'} 投影 ${s.number}">${s.authorized?'撤回授權':'授權轉播'}</button>
      </div>`).join('') +
      (waiting.length ? '<p>授權後，筆電可選台和停止全場轉播。同一瀏覽器 3 小時內重回本房免再授權。</p>' : '') +
      (data.hostDisplays ? '<div>主持人記分板 · 已連線</div>' : '') +
      (!connected && !waiting.length ? `<p>在筆電開啟主持人首頁，選「記分板」並輸入房號 ${escapeHtml(state.roomId)}。</p>` : ''));
    byId('live-channels').hidden = !playing || scoresOnly;
    if (!playing) {
      html(channels,'');
      return;
    }

    const last = new Set(state.party?.last?.flatMap(item=>item.codes));
    const groups = new Map();
    for (const card of cards) {
      const group = card.linkedGroup || card.code;
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(card);
    }
    const picks = [];
    for (const entries of groups.values()) {
      if (entries.some(c=>c.solved)) continue;
      const card = entries[0];
      const name = entries.length > 1 ? card.title.split('・')[0] : card.title;
      const owners = entries.length > 1 ? '雙人視角' : card.ownerName;
      const badge = card.finalFloor ? '最後一層' : last.has(card.code) ? '衝刺' : '';
      picks.push(`<button type="button" data-live="show" data-code="${escapeHtml(card.code)}">
        <strong>${escapeHtml(name)}</strong><span>${escapeHtml(owners)}</span>${badge?'<em>'+badge+'</em>':''}
      </button>`);
    }
    // Don't rebuild the grid on every move. Keep keyboard focus and scroll.
    const markup = picks.join('');
    if (channels.liveMarkup !== markup) {
      html(channels,markup);
      search();
    }
    for (const button of channels.children) {
      button.setAttribute('aria-pressed',String(codes.includes(button.dataset.code)));
    }
  }

  // A separate document per camera isolates duplicate SVG IDs, 3D scenes,
  // keyboard listeners and renderer-local state. No socket or app boot script.
  const source = '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">' +
    [...document.querySelectorAll('link[rel="stylesheet"]')].map(el=>el.outerHTML).join('') +
    '</head><body class="live-camera"><main class="pv-minigame-wrap" inert></main>' +
    [...document.querySelectorAll('script[data-camera]')].map(el=>el.outerHTML).join('') +
    '</body></html>';

  function camera(frame, first) {
    let card, slot, ui, signature;
    const box = frame.parentElement;
    const fit = () => {
      if (!slot || !box.clientHeight || !slot.offsetHeight) return;
      const scale = Math.min(box.clientWidth / slot.offsetWidth, box.clientHeight / slot.offsetHeight);
      frame.style.transform = `translate(-50%,${-slot.offsetHeight*scale/2}px) scale(${scale})`;
      if (slot.offsetHeight > frame.offsetHeight) frame.style.height = slot.offsetHeight + 'px';
      frame.classList.add('ready');
    };
    const observer = new ResizeObserver(fit);
    function draw() {
      if (!slot || !card) return;
      const next = JSON.stringify([card.minigameState,card.motion]);
      if (signature === next) return;
      signature = next;
      const state = {...card.minigameState,cameraValues:card.motion};
      ui.renderIntoSlot(slot,{...card,minigameState:state},false,false,()=>{});
      fit();
    }
    frame.onload = () => {
      if (!frame.isConnected) return;
      const win = frame.contentWindow;
      ui = win.MinigameUI;
      if (!ui) {
        box.textContent = '轉播載入失敗，請重新整理投影。';
        return;
      }
      if (first) win.playFxSound = name => { if (SoundDesk.isSource) playFxSound(name); };
      slot = frame.contentDocument.querySelector('main');
      observer.observe(box);
      observer.observe(slot);
      draw();
    };
    frame.srcdoc = source;
    return {
      update(view) { card = view; draw(); },
      dispose() {
        observer.disconnect();
        frame.onload = null;
        if (slot) ui.disposeSlot(slot);
      },
    };
  }

  const roles = {
    'shadow-maze':['日光','月影'], 'gravity-astrolabe':['紅星','藍星'],
    'phase-bridge':['火相','水相'], 'gear-vault':['齒輪','穿梭'],
    'prism-relay':['左室','右室'], 'star-chart':['橫向星帶','直向星帶'],
    'parallel-mosaic':['天空城','海底城'], 'time-echo':['昨日','明日'],
    'seal-boundary':['刻界師','掌印師'],
  };
  function telemetry(item) {
    const st = item.minigameState;
    if (['symbol-lock','dial-lock'].includes(item.minigame)) return '輸入保密　·　已嘗試 ' + (st?.attempts || 0) + ' 次';
    if (item.minigame !== 'deep-dive' || !st) return '';
    const {A,B} = st.plans;
    const heading = {U:'↑ 北',D:'↓ 南',L:'← 西',R:'→ 東'};
    const systems = ['推進',B.boost && '加速',B.sonar && '聲納',B.light && '照明',B.float && '浮力'];
    const plan = item.twinRole === 'A' ? heading[A.dir] + (A.deep?' · 深潛':' · 淺航')
      : systems.filter(Boolean).join(' · ');
    return plan + (st.confirmed[item.twinRole] ? '　✓ 已確認' : '');
  }
  function createView(view, i) {
    const pane = document.createElement('section');
    pane.className = 'live-pane';
    const label = document.createElement('header');
    const body = document.createElement('div');
    body.className = 'live-body';
    const meter = document.createElement('div');
    meter.className = 'live-meter';
    pane.append(label,body,meter);
    panels.append(pane);
    let feed, image;
    if (view.minigameState) {
      const frame = document.createElement('iframe');
      frame.title = view.title;
      frame.tabIndex = -1;
      frame.setAttribute('inert','');
      body.append(frame);
      feed = camera(frame,i===0);
    } else if (view.image) {
      image = new Image();
      image.alt = view.title;
      image.src = view.image;
      body.append(image);
    } else {
      const text = document.createElement('p');
      text.textContent = view.desc || view.title;
      body.append(text);
    }
    return {
      update(item) {
        meter.textContent = telemetry(item);
        if (image && item.motion) {
          const [angle,scale,x,y] = item.motion;
          image.style.transform = `translate(${x}%,${y}%) rotate(${angle}deg) scale(${scale/100})`;
        }
        const name = item.character === item.title ? '' : item.character;
        const role = (roles[item.minigame] || window.DuoUI.names[item.minigame])?.[i];
        html(label,`${role?`<b>${item.twinRole} · ${escapeHtml(role)}</b>`:''}
          <strong>${escapeHtml(item.ownerName || (role ? '' : '視角 '+item.twinRole))}</strong><span>${escapeHtml(name)}</span>`);
        feed?.update(item);
      },
      dispose() { feed?.dispose(); },
    };
  }

  let views = [], showing = '';
  function clear() {
    if (picker.open) picker.close();
    html(byId('live-choices'),'');
    byId('board-playing-stage').inert=false;
    views.forEach(v=>v.dispose());
    views = [];
    showing = '';
    panels.replaceChildren();
    stage.classList.add('hidden');
    document.body.classList.remove('live-open');
  }

  function render(state) {
    const {live, director, screenNumber, authorized} = state;
    const access = byId('live-access');
    const hint = state.party?.exchange ? '交換結束後可轉播' : state.status==='lobby' ? '開局後可點角色轉播' : '點角色轉播';
    access.textContent = director ? hint : screenNumber
      ? '投影編號 ' + screenNumber + (authorized?' · '+hint:' · 僅記分板') : '';
    access.hidden = !access.textContent || state.status !== 'playing';
    const lobbyAccess = byId('live-lobby-access');
    lobbyAccess.textContent = access.textContent;
    lobbyAccess.hidden = director || !screenNumber || state.status !== 'lobby';
    if (!live?.length || !authorized || state.status !== 'playing') {
      if (showing) clear();
      return;
    }
    const key = state.roomId + '/' + live.map(o=>o.code).join('/');
    const item = live[0];
    if (showing !== key) {
      const keyboard = byId('board-case-grid').contains(document.activeElement);
      clear();
      showing = key;
      stage.classList.remove('hidden');
      byId('board-playing-stage').inert=true;
      if (keyboard) change.focus({preventScroll:true});
      byId('live-leave').textContent = director ? '返回控場' : '離開投影';
      document.body.classList.add('live-open');
      panels.classList.toggle('dual',live.length > 1);
      byId('live-title').textContent = item.title.split('・')[0];
      views = live.map(createView);
    }
    if (picker.open) renderChoices(state);
    live.forEach((view,i)=>views[i].update(view));
    const st = item.minigameState;
    byId('live-floor').textContent = item.mgFloor || '';
    byId('live-note').textContent = st?.stageClear ? '本層完成' : item.finalFloor ? '最後一層' :
      item.image ? '碑文拓印' : live.length>1 ? '雙人協作' : '單人挑戰';
    byId('live-score').textContent = `全隊進度　${state.party.solved} / ${state.party.total} 關`;
  }

  return {request,connected,desk,tile,button,start,clear,render,focus,motion};
})();
