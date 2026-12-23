// The projector receives only the host's current program. The score wall and
// the GM console share the same remote commands, never player input handlers.
window.LiveCast = (() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const stage = byId('live-stage');
  const panels = byId('live-views');
  const remote = byId('live-desk');
  const html = (node, markup) => {
    if (node.liveMarkup === markup) return;
    node.liveMarkup = markup;
    node.innerHTML = markup;
  };
  let popup;
  const screenKey = room => 'projector/' + room;
  function request(roomId) {
    const payload = {roomId};
    try { payload.screenKey = sessionStorage.getItem(screenKey(roomId)); } catch {}
    return payload;
  }

  function connected({roomId, screenKey:key, screenNumber}) {
    if (!key) return;
    try { sessionStorage.setItem(screenKey(roomId),key); } catch {}
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({type:'projector-ready',roomId,number:screenNumber},location.origin);
    }
  }

  // Only the specific window just opened by this GM can auto-pair, once.
  window.addEventListener('message', event => {
    if (!popup || event.source !== popup || event.origin !== location.origin ||
        event.data?.type !== 'projector-ready' || event.data.roomId !== currentState?.roomId) return;
    popup = null;
    send('grant',{number:event.data.number});
  });

  function send(action, options = {}) {
    if (!socket.connected) return showToast('連線中斷，請稍候再試','error');
    socket.timeout(6000).emit('gm:live',{action,...options},(err,res)=>{
      if (err || !res?.ok) showToast(res?.error || '轉播指令未送達，請再試一次','error');
      else if (action === 'show' && !isBoardMode && !currentState?.liveDesk?.screens.some(s=>s.authorized && s.online)) {
        enterBoardModeFromGM();
      }
    });
  }
  const start = code => send('show',{code});
  byId('live-selector').onchange = event => {
    const select = event.currentTarget;
    if (select.value) start(select.value);
    select.value = '';
  };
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
    if (live === 'show') start(code);
    else if (live === 'grant' || live === 'revoke') send(live,{number});
    else if (live === 'stop') send(live);
  });
  byId('board-case-grid').addEventListener('keydown',e=>{
    if (!e.target.dataset.live || !['Enter',' '].includes(e.key)) return;
    e.preventDefault();
    e.target.click();
  });
  document.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && !stage.classList.contains('hidden') && boardState?.director) send('stop');
  });
  byId('live-leave').onclick = () => byId('btn-board-back-gm').click();

  function tile(state, item) {
    return state.director && !item.solved && state.status === 'playing'
      ? `role="button" tabindex="0" data-live="show" data-code="${escapeHtml(item.code)}" title="轉播這一關"` : '';
  }

  function button(state, item) {
    if (!state.liveDesk || state.status !== 'playing' || item.solved) return '';
    return state.liveDesk.codes.includes(item.code)
      ? '<button class="live-switch on" data-live="stop">停止轉播</button>'
      : `<button class="live-switch" data-live="show" data-code="${escapeHtml(item.code)}">▷ ${item.linkedGroup ? '雙人並排' : '轉播'}</button>`;
  }

  function desk(state) {
    const data = state.liveDesk;
    remote.classList.toggle('hidden',!data || state.status !== 'playing');
    if (!data || state.status !== 'playing') return;
    const {codes,screens} = data;
    const live = state.gmCards.find(c=>codes.includes(c.code));
    remote.classList.toggle('on-air',!!live);
    remote.querySelector('.live-stop').hidden = !live;
    byId('live-current').textContent = live ? live.title.split('・')[0] + (codes.length > 1 ? ' · 雙視角' : '')
      : screens.some(s=>s.authorized && s.online) ? '選擇任務即可投影' : '點任務在本機轉播，或另開投影';
    html(byId('live-screens'),screens.length ? '<span>投影授權</span>'+screens.map(s =>
      `<button type="button" data-live="${s.authorized?'revoke':'grant'}" data-number="${s.number}">
        ${s.number} ${!s.online?'離線 · ':''}${s.authorized?'撤回':'授權'}</button>`).join('') : '');
    const last = new Set(state.party?.last?.flatMap(item=>item.codes));
    const groups = new Map();
    const picks = [];
    for (const card of state.gmCards) {
      const group = card.linkedGroup || card.code;
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(card);
    }
    const options = ['<option value="">選擇轉播任務與玩家…</option>'];
    for (const entries of groups.values()) {
      if (entries.some(c=>c.solved)) continue;
      const card = entries[0];
      const title = entries.length > 1 ? card.title.split('・')[0] : card.title;
      const owners = entries.map(c=>c.ownerName).join(' × ');
      options.push(`<option value="${escapeHtml(card.code)}">${escapeHtml(title)} · ${escapeHtml(owners)}</option>`);
      if (!(card.finalFloor || last.has(card.code))) continue;
      picks.push(`<button type="button" data-live="show" data-code="${escapeHtml(card.code)}"
        ${codes.includes(card.code)?'disabled':''}>${card.finalFloor?'最後一層':'衝刺'} · ${escapeHtml(card.title.split('・')[0])}</button>`);
    }
    html(byId('live-selector'),options.join(''));
    html(byId('live-picks'),picks.join(''));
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
          <strong>${escapeHtml(item.ownerName)}</strong><span>${escapeHtml(name)}</span>`);
        feed?.update(item);
      },
      dispose() { feed?.dispose(); },
    };
  }

  let views = [], showing = '';
  function clear() {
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
    access.textContent = director ? '點選任務轉播' : screenNumber
      ? '投影 ' + screenNumber + (authorized?' · 已授權':' · 僅進度') : '';
    access.hidden = !access.textContent || state.status !== 'playing';
    if (!live?.length || !authorized || state.status !== 'playing') {
      if (showing) clear();
      return;
    }
    const key = state.roomId + '/' + live.map(o=>o.code).join('/');
    const item = live[0];
    if (showing !== key) {
      clear();
      showing = key;
      stage.classList.remove('hidden');
      stage.querySelector('.live-stop').hidden = !director;
      byId('live-leave').textContent = director ? '返回控場' : '離開投影';
      document.body.classList.add('live-open');
      panels.classList.toggle('dual',live.length > 1);
      byId('live-title').textContent = item.title.split('・')[0];
      views = live.map(createView);
    }
    live.forEach((view,i)=>views[i].update(view));
    const st = item.minigameState;
    byId('live-floor').textContent = item.mgFloor || '';
    byId('live-note').textContent = st?.stageClear ? '本層完成' : item.finalFloor ? '最後一層' :
      item.image ? '碑文拓印' : live.length>1 ? '雙人協作' : '單人挑戰';
    byId('live-score').textContent = `全隊進度　${state.party.solved} / ${state.party.total} 關`;
  }

  return {request,connected,expect:win=>{popup=win;},desk,tile,button,start,clear,render,focus,motion};
})();
