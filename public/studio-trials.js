// Teacher-only trials. Each player has a separate document for input, SVG IDs and local gestures.
window.StudioTrials = (() => {
  const el = id => document.getElementById(id);
  const dialog = el('studio-trial');
  const frames = el('trial-frames');
  const mission = el('pair-mission');
  const level = el('pair-level');
  const message = el('trial-message');
  const solution = el('pair-solution');
  const plan = el('owner-plan');
  const planButton = el('pair-plan');
  const planNames = {'moving-day':'屋主配置圖','borrow-floor':'卸貨圖','sleepy-dog':'乳酪櫃圖','spray-studio':'彩蛋樣圖'};
  const previewUrl = '/api/gm/preview-minigame';
  const post = (path, body, options = {}) => api(path, {method:'POST', body:JSON.stringify(body), ...options});
  let active = null;

  function begin(kind, title) {
    showErr('global-err','');
    const trial = {kind, panes:[], pending:Promise.resolve()};
    active = trial;
    el('trial-title').textContent = title;
    message.textContent = kind === 'pair' ? '正在準備雙人盤面…' : '正在安排虛擬學生入場…';
    el('pair-tools').hidden = kind !== 'pair';
    el('host-tools').hidden = kind !== 'host';
    frames.inert = false;
    frames.classList.toggle('paired', kind === 'pair');
    dialog.showModal();
    trial.timeout = setTimeout(() => fail(trial, '試玩載入逾時，請再試一次。'), 45000);
    return trial;
  }

  function fail(trial, text) {
    if (active !== trial) return;
    close();
    showErr('global-err', text);
  }

  function close() {
    const trial = active;
    if (!trial) return;
    active = null;
    clearTimeout(trial.timeout);
    clearTimeout(trial.expiry);
    for (const pane of trial.panes) {
      pane.resize?.disconnect();
      if (pane.slot) pane.ui.disposeSlot(pane.slot);
    }
    frames.replaceChildren();
    delete frames.dataset.zoom;
    mission.replaceChildren();
    solution.replaceChildren();
    solution.hidden = true;
    plan.close();
    planButton.hidden = true;
    dialog.close();
    if (trial.key) {
      trial.pending.finally(() => post(previewUrl, {mode:'release', sessionKey:trial.key}, {keepalive:true}).catch(()=>{}));
    }
    if (trial.simId) {
      sessionStorage.removeItem('studio-rehearsal');
      stopHost(trial.simId);
    }
  }

  function stopHost(simId) {
    post('/api/sim/stop', {simId}, {keepalive:true})
      .then(() => { if (simKey) refreshStatus(); })
      .catch(() => showErr('global-err','無法確認試玩已停止，請在進階設定查看場次。'));
  }

  dialog.oncancel = event => { event.preventDefault(); close(); };
  el('trial-back').onclick = close;
  window.addEventListener('pagehide', close);

  function addPane(trial, side) {
    const frame = document.createElement('iframe');
    const pane = {frame, side};
    trial.panes.push(pane);
    frame.title = side ? '玩家 ' + side : '主持人控制台';
    frame.src = '/sim/play';
    if (!side) {
      frames.append(frame);
      return;
    }
    const section = document.createElement('section');
    const label = document.createElement('div');
    label.className = 'side-label';
    const zoom = document.createElement('button');
    zoom.className = 'side-zoom';
    zoom.textContent = '放大';
    zoom.onclick = () => {
      if (frames.dataset.zoom === side) delete frames.dataset.zoom;
      else frames.dataset.zoom = side;
      for (const p of trial.panes) p.zoom.textContent = frames.dataset.zoom === p.side ? '並排' : '放大';
    };
    pane.zoom = zoom;
    const box = document.createElement('div');
    box.className = 'side-viewport';
    pane.label = label;
    box.append(frame);
    section.append(label, box);
    frames.append(section);
    pane.resize = new ResizeObserver(() => {
      if (!box.clientWidth || !box.clientHeight) return;
      const scale = Math.min(1, box.clientWidth/355, box.clientHeight/610);
      frame.style.width = Math.min(500, Math.floor(box.clientWidth/scale)) + 'px';
      frame.style.height = Math.min(900, Math.floor(box.clientHeight/scale)) + 'px';
      frame.style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
    });
    pane.resize.observe(box);
  }

  // Only a frame created for the current dialog can obtain its controller.
  function context(win) {
    const trial = active;
    const pane = trial?.panes.find(p => p.frame.contentWindow === win);
    if (!pane) return null;
    if (trial.kind === 'host') {
      return {
        host:trial.host,
        failed:text => fail(trial,text),
        update(state) {
          if (active !== trial) return;
          clearTimeout(trial.timeout);
          const phase = state.status;
          if (trial.phase !== phase) {
            trial.phase = phase;
            message.textContent = phase === 'lobby' ? '選好手牌後，按「開始遊戲並發牌」。' :
              phase === 'finished' ? '本局已結束，可在控制台復盤或回大廳。' :
              '上方按鈕可模擬學生狀況。通關測試使用主持人強制過關。';
          }
          trial.remaining = state.party?.total - state.party?.solved;
          trial.exchange = !!state.party?.exchange;
          hostButtons(trial);
        },
      };
    }
    return {
      side:pane.side,
      game:trial.groups.find(group => group[0].linkedGroup === mission.value)[0].minigame,
      failed:text => fail(trial,text),
      mount(slot) {
        if (trial !== active) return;
        pane.slot = slot;
        pane.ui = win.MinigameUI;
        win.addEventListener('keydown', routeKey, true);
        // The shadow maze's pointer is transient, outside the saved puzzle state.
        pane.ui.bindShadowPings({
          connected:true,
          on(event, listener) { pane.point = listener; },
          volatile:{emit(event, point) {
            const peer = trial.panes.find(other => other !== pane);
            if (peer?.card) peer.point({...point, cardCode:peer.card.code});
          }},
        });
        if (trial.panes.length === 2 && trial.panes.every(p => p.slot)) {
          clearTimeout(trial.timeout);
          startPair(trial);
        }
      },
    };
  }

  function hostButtons(trial) {
    for (const btn of el('host-tools').children) {
      const action = btn.dataset.drill;
      btn.disabled = trial.busy || trial.phase !== 'playing' ||
        (action === 'rejoin' && !trial.absent) || (action === 'offline' && !!trial.absent) ||
        (action === 'lastThree' && trial.remaining <= 3) ||
        (trial.exchange && !['offline','rejoin'].includes(action));
    }
  }

  async function host(autoStartGame) {
    if (active) return;
    const trial = begin('host','主持人試玩');
    hostButtons(trial);
    try {
      const result = await post('/api/sim/start', {rehearsal:true, autoStartGame});
      if (active !== trial) return stopHost(result.simId);
      trial.simId = result.simId;
      trial.host = {roomId:result.roomId, gmPin:result.gmPin};
      trial.expiry = setTimeout(() => fail(trial,'20 分鐘試玩已結束。'), result.autoStopInSec * 1000);
      addPane(trial);
    } catch (err) {
      fail(trial,err.message);
    }
  }
  el('host-quick').onclick = () => host(true);
  el('host-lobby').onclick = () => host(false);
  el('host-tools').onclick = async event => {
    const action = event.target.dataset.drill;
    const trial = active;
    if (!action || !trial?.simId || trial.busy) return;
    trial.busy = true;
    hostButtons(trial);
    message.textContent = action === 'burst' ? '正在連續操作鏡面，可同時測試下方按鈕。' : '正在模擬…';
    try {
      const result = await post('/api/sim/action', {simId:trial.simId, action});
      if (active !== trial) return;
      if ('absent' in result) trial.absent = result.absent;
      message.textContent = result.message;
    } catch (err) {
      if (active === trial) message.textContent = err.message;
    } finally {
      trial.busy = false;
      if (active === trial) hostButtons(trial);
    }
  };

  const arrows = {KeyW:'ArrowUp', KeyS:'ArrowDown', KeyA:'ArrowLeft', KeyD:'ArrowRight'};
  const movement = {A:'W A S D', B:'↑ ← ↓ →'};
  const keyboardGames = {
    'magnet-twins':movement, 'portal-box':movement, 'shadow-maze':movement, 'phase-bridge':movement,
    'time-echo':movement, 'borrow-floor':{A:movement.A}, 'sleepy-dog':movement, 'moving-day':movement, suntrail:movement, 'duck-home':movement,
    'gravity-astrolabe':{A:'W S', B:'← →'}, 'gear-vault':{B:movement.B}, 'deep-dive':{A:movement.A},
  };
  function routeKey(event) {
    if (active?.kind !== 'pair' || plan.open || event.defaultPrevented || event.altKey || event.ctrlKey ||
        event.metaKey || event.target.closest?.('select,input,textarea,[contenteditable],.audio-settings')) return;
    if (event.key === 'Escape' && !event.target.ownerDocument?.querySelector('.mg-guide-overlay')) {
      event.preventDefault();
      close();
      return;
    }
    if (!keyboardGames[active.type] || active.routing || active.loading) return;
    const direction = arrows[event.code] || event.key;
    if (!Object.values(arrows).includes(direction)) return;
    const pane = active.panes[arrows[event.code] ? 0 : 1];
    if (!pane.slot) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!keyboardGames[active.type][pane.side]) return;
    const win = pane.frame.contentWindow;
    active.routing = true;
    try {
      win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', {
        key:direction, code:direction, repeat:event.repeat, bubbles:true, cancelable:true,
      }));
    } finally {
      active.routing = false;
    }
  }
  window.addEventListener('keydown',routeKey,true);

  function pair(groups, groupId) {
    if (active) return;
    const trial = begin('pair','雙人試玩');
    trial.groups = groups;
    trial.key = Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    mission.replaceChildren(...groups.map(([card]) => new Option(card.title.split('・')[0],card.linkedGroup)));
    mission.value = groupId;
    level.replaceChildren();
    toggleSolution(false);
    setLoading(true);
    addPane(trial,'A');
    addPane(trial,'B');
  }

  function setLoading(value) {
    for (const control of el('pair-tools').children) control.disabled = value;
    frames.inert = value;
  }

  function startPair(trial) {
    const cards = trial.groups.find(group => group[0].linkedGroup === mission.value);
    trial.type = cards[0].minigame;
    for (const pane of trial.panes) {
      const card = cards.find(c => c.twinRole === pane.side);
      pane.card = {...card, character:card.fixedCharacter || card.fixedRole || card.character};
      pane.label.textContent = pane.side + ' · ' + (pane.card.character || card.title.split('・')[1]);
      const binding = keyboardGames[trial.type]?.[pane.side];
      if (binding) {
        const keys = document.createElement('kbd');
        keys.textContent = binding;
        pane.label.append(keys);
      }
      pane.label.append(pane.zoom);
    }
    changeLevel('init',0);
  }

  function toggleSolution(open) {
    solution.hidden = !open;
    el('pair-answer').setAttribute('aria-expanded',String(open));
    el('pair-answer').textContent = open ? '收起提示' : '提示與解法';
  }
  el('pair-answer').onclick = () => toggleSolution(solution.hidden);
  planButton.onclick = () => plan.showModal();
  el('pair-audio').onclick = () => document.querySelector('.audio-button').click();
  mission.onchange = () => startPair(active);
  level.onchange = () => changeLevel('switch',Number(level.value));
  el('pair-reset').onclick = () => changeLevel('reset',active.floor);
  el('pair-restart').onclick = () => changeLevel(planNames[active.type]?'init':'reset',0);

  function changeLevel(mode, variantIndex) {
    toggleSolution(false);
    planButton.hidden = true;
    setLoading(true);
    message.textContent = '正在同步兩側…';
    request(active,{mode,variantIndex});
  }

  function draw(trial, result, reset) {
    trial.floor = result.variantIndex;
    if (level.options.length !== result.variantCount) {
      level.replaceChildren(...Array.from({length:result.variantCount},(_,i)=>new Option('第 '+(i+1)+' 層', i)));
    }
    level.value = String(trial.floor);
    const drawing = planNames[trial.type] && result.clues?.[trial.floor-1];
    planButton.hidden = !drawing;
    if (drawing) {
      const image = plan.querySelector('img');
      planButton.textContent = image.alt = planNames[trial.type];
      plan.setAttribute('aria-label',image.alt);
      if (image.src !== drawing.imageUrl) image.src = drawing.imageUrl;
    }
    const hints = trial.panes.map(({side,card}) => card.hint && side + ' · ' + card.hint);
    solution.textContent = [result.answerSummary, ...hints].filter(Boolean).join('\n') || '此關尚無提示。';
    message.textContent = result.solved ? '任務達成！可重新開始或切換關卡。' :
      result.message || '左右兩側都能直接操作，進度同步。';
    for (const pane of trial.panes) {
      const {ui, slot, card, side} = pane;
      if (reset) {
        ui.disposeSlot(slot);
        ui.resetSession();
        slot.replaceChildren();
        slot.scrollTop = 0;
      }
      card.minigameState = result.sides[side];
      card.solved = result.solved;
      const send = (action,payload,done) => {
        if (active !== trial || trial.loading || card.solved) return;
        return request(trial,{mode:'action',action,payload:{...payload,role:side,previewAll:false}},pane,done);
      };
      const feedback = result.message ? {
        text:result.message, type:result.solved || result.floorCleared ? 'ok' : result.hitTrap ? 'err' : '',
        blocked:result.hitWall, floorCleared:result.floorCleared, conflictIds:result.conflictIds,
        conflictSide:result.conflictSide,
      } : null;
      ui.renderIntoSlot(slot,card,true,!!card.solved,send,feedback,false);
      if (result.solved && ['twin-lift','twin-screw','duck-home','borrow-floor','sleepy-dog','spray-studio'].includes(trial.type)) {
        const board=slot.querySelector('.'+trial.type);
        const message=trial.type==='twin-lift'?'兩梯到站，貨物已送齊。':result.message || '任務達成！';
        const win=pane.frame.contentWindow;
        setTimeout(()=>{
          if (active===trial && board?.isConnected) win.mountVictoryCard(board,card,message,false);
        },win.completionDelay(card,950));
      }
    }
  }

  // A and B must share one queue, including resets and changes of floor.
  function request(trial, body, source, done) {
    const reset = body.mode !== 'action';
    const type = trial.type;
    const sessionKey = trial.key + '_' + type;
    if (reset) trial.loading = true;
    const run = async () => {
      if (trial !== active || type !== trial.type) return;
      let result;
      try {
        const request = post(previewUrl,{...body,sessionKey,type,paired:true},{signal:AbortSignal.timeout(12000)});
        const assets = reset ? trial.panes.map(pane => pane.frame.contentWindow.MissionAssets.prepare(type)) : [];
        [result] = await Promise.all([request, ...assets]);
        if (!result.ok) throw new Error(result.error || '無法完成操作');
      } catch (err) {
        if (trial !== active || type !== trial.type) return;
        done?.({error:err.message});
        if (reset) return fail(trial,err.message);
        message.textContent = err.message;
        return;
      }
      if (trial !== active || type !== trial.type) return;
      if (source) done?.({...result,clientState:result.sides[source.side]});
      if (reset) {
        trial.loading = false;
        setLoading(false);
      }
      draw(trial,result,reset);
    };
    trial.pending = trial.pending.then(run).catch(err => fail(trial,err.message));
    return trial.pending;
  }
  return {pair,context,close};
})();
