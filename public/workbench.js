// Instruments for the three single-player table puzzles. The server resolves
// every mix, transfer and code. No solution or per-digit check lives here.
window.Workbench = (() => {
  const views = new WeakMap();
  const colors = {
    EMPTY:'#addef6', CLEAR:'#b9edfa', DULL:'#928f98', DECOY_AMBER:'#fbbf24',
    DECOY_VIOLET:'#c084fc', DECOY_TEAL:'#2dd4bf', DECOY_ROSE:'#fb7185',
    DECOY_ORANGE:'#fb923c', DECOY_MINT:'#4ade80', DECOY_INDIGO:'#818cf8',
    YELLOW:'#ffd42e', BLUE:'#3262ff', RED:'#ed2b50', CYAN:'#17cbe4',
    VIOLET:'#ab54ef', EMERALD:'#1de391', AMBER:'#ffad2a', TEAL:'#1ae0d3',
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const names = ['大壺', '中壺', '小壺'];
  const flask = 'finalFlask';
  const vessels = ['beakerA', flask, 'beakerB'];
  const vesselNames = { beakerA:'燒杯 A', beakerB:'燒杯 B', finalFlask:'反應瓶' };
  const tip = (view, message, error = false) => {
    const slot = view.root.querySelector('.wb-note');
    slot.textContent = message;
    slot.classList.toggle('alert',error);
    slot.hidden = false;
    clearTimeout(view.tipTimer);
    view.tipTimer = setTimeout(() => { slot.hidden = true; }, error ? 3200 : 1850);
  };
  const slot = id => `<span class="wb-glass" data-glass="${id}"></span>`;
  const clamp = (value, bound) => Math.min(bound,Math.max(-bound,value));

  function labMarkup(view) {
    const {st, solved, disabled, api, items} = view;
    const {esc} = api;
    const test=st.lastPhTest;
    const reading={ACID:'酸性', BASE:'鹼性', NEUTRAL:'中性'};
    const paper=test ? `${test.vesselId===flask?'瓶':test.vesselId.slice(-1)} · ${reading[test.ph]}` : '待測';
    const rack=st.reagents.map(reg=>{
      const id='reg'+reg.id;
      items[id]={kind:'bottle',color:colors.CLEAR,fill:.56,label:reg.label};
      return `<button type="button" data-wb-id="${id}" data-chem-reg="${esc(reg.id)}" aria-label="${esc(reg.label+' '+reg.code+' '+reg.trait)}" ${disabled?'disabled':''}>
        ${slot(id)}<b>${esc(reg.code)}</b><span class="wb-trait"><i>${esc(reg.icon)}</i>${esc(reg.trait)}</span>
      </button>`;
    }).join('');
    const bench=vessels.map(id=>{
      const v=st.vessels[id], main=id===flask;
      items[id]={kind:main?'flask':'cup', capacity:4, color:colors[v.state] || colors.CLEAR,
        fill:v.items.length*.215, cloudy:v.state==='DULL', size:main?1:.79};
      const mix=v.items.map(key=>st.reagents.find(r=>r.id===key)?.label).join('·');
      const label=v.state==='CLEAR'?'無色單液':v.label;
      return `<div class="wb-station ${main?'flask':''}">
        <button type="button" data-wb-id="${id}" data-chem-vessel="${id}" data-chem-drop="${id}" ${disabled?'disabled':''}>
          <b>${vesselNames[id]}</b>${slot(id)}
          <span class="wb-result">${esc(label)}</span>
          <span class="wb-mix">${esc(mix) || '—'}</span>
        </button>
        <button type="button" class="wb-clear" data-chem-clear="${id}" aria-label="倒掉${vesselNames[id]}" ${disabled||!mix?'disabled':''}>↺ 倒掉</button>
      </div>`;
    }).join('');
    return `<div class="mg-top-bar">
        <strong class="mk-level">調配目標</strong>
        <span class="wb-safety ${st.safetyLeft<2?'low':''}">安全 <b>${st.safetyLeft} / ${st.maxSafety}</b></span>
        ${api.tutBtnHtml()}
      </div>
      <div class="wb-samples">
        <span class="wb-target" style="--sample:${colors[st.targetStyle]}"><i></i>${esc(st.targetName)}</span>
        <button type="button" id="mg-chem-ph" data-wb-id="ph" data-chem-drop="ph" data-test="${test?.ph || ''}" ${disabled?'disabled':''}>
          <i class="wb-paper"></i><span>pH 試紙<b>${paper}</b></span>
        </button>
      </div>
      <div class="wb-stage">${bench}</div>
      <div class="wb-rack" style="--bottles:${st.reagents.length}">${rack}</div>
      ${!st.safetyLeft ? `<button type="button" id="mg-chem-reset" class="mg-key-amber" ${view.owner&&!solved?'':'disabled'}>換一組配方</button>` : ''}`;
  }

  function jugMarkup(view) {
    const {st, solved, disabled, api, items}=view;
    const jugs=st.caps.map((cap,i)=>{
      const id=String(i), water=st.amounts[i];
      items[id]={kind:'jug',color:'#30c9fc', fill:.91*water/cap, capacity:cap, size:.54+.46*cap/st.caps[0]};
      return `<button type="button" data-wb-id="${id}" data-wj-jug="${id}" ${disabled?'disabled':''}>
        <span class="wb-amount"><b>${water}</b> / ${cap} L</span>
        ${slot(id)}
        <strong>${names[i]}</strong>
      </button>`;
    }).join('');
    return `<div class="mg-top-bar">
        <strong class="mk-level">已傾倒 <b>${st.poursUsed}</b> 次</strong>
        <div class="mg-top-right">
          <button type="button" class="mg-tut-pill-btn" id="mg-wj-refill" ${disabled || !st.poursUsed ? 'disabled' : ''}>↺ 重新嘗試</button>
          ${api.tutBtnHtml()}
        </div>
      </div>
      <div class="wb-water-stage">${jugs}</div>
      <div class="wb-water-actions">
        <button type="button" class="mg-key-amber" id="mg-wj-submit">${solved?'調水完成':'驗證水量'}</button>
        ${solved?'':`<button type="button" id="mg-wj-reroll" ${disabled?'disabled':''}>⇄ 更換量杯</button>`}
      </div>`;
  }

  function soakPaper(view) {
    const strip=view.root.querySelector('.wb-paper');
    strip.classList.remove('soak');
    void strip.offsetWidth;
    strip.classList.add('soak');
    view.api.instrumentTone(440,880,290);
  }

  function liquidBench(view, old) {
    const {root,st,disabled,api}=view;
    const chemistry = st.type==='chemistry-lab';
    view.items={};
    root.innerHTML=(chemistry?labMarkup(view):jugMarkup(view))+
      '<canvas class="wb-scene" aria-hidden="true"></canvas><div class="wb-note" role="status" hidden></div>';
    const glass=view.glass=Glassware.mount(root,view.items,api.instrumentTone);
    const event=old?.pending;
    const failed=old && st.safetyLeft<old.st.safetyLeft;
    if(event && old.st.variantId===st.variantId) {
      if(event.to==='ph' && st.lastPhTest) {
        soakPaper(view);
      } else if (event.from && event.to!=='ph') {
        const units=chemistry ? old.st.vessels[event.from]?.items.length || 1 : st.lastPour?.moved;
        glass.animate({...event,units,before:old.items,failed});
        if (event.to) {
          const el=root.querySelector(`[data-wb-id="${event.to}"]`);
          el.classList.add(failed?'wb-failed':'wb-received');
          if(!chemistry) {
            for(const [id,sign] of [[event.from,'−'],[event.to,'+']]){
              const delta=document.createElement('span');
              delta.className='wb-delta';
              delta.textContent=sign+units+' L';
              root.querySelector(`[data-wb-id="${id}"]`).append(delta);
              api.slotLater(root.parentElement,()=>delta.remove(),940);
            }
          }
        }
      }
    }
    if (failed) tip(view,st.safetyLeft?'反應失敗，已清空容器':'安全次數已用完，請換題',true);
    root.querySelector('#mg-chem-reset')?.addEventListener('click',()=>view.send('reset',{}));
    if (!chemistry) {
      const submit=root.querySelector('#mg-wj-submit');
      api.bindCooldownButton(view.code,submit,view.solved?'調水完成':'驗證水量',disabled);
      submit.onclick=()=>view.send('submit',{});
      root.querySelector('#mg-wj-refill').onclick=()=>{api.playSfx('chem-empty');view.send('reset',{});};
      const reroll=root.querySelector('#mg-wj-reroll');
      if(reroll) reroll.onclick=()=>{
        if (reroll.dataset.confirm) return view.send('reroll',{});
        reroll.dataset.confirm='yes';
        reroll.textContent='再按一次換題，隊友線索也會更新';
        api.slotLater(root.parentElement,()=>{delete reroll.dataset.confirm;reroll.textContent='⇄ 更換量杯';},3500);
      };
    }
    if(disabled) return;

    const controls=[...root.querySelectorAll('[data-wb-id]')];
    let selected=null, press=null;
    const reagent=id=>id.startsWith('reg');
    function targets(id) {
      if(!id || id==='ph')return [];
      if(!chemistry)return st.amounts[id] ? Object.keys(view.items).filter(k=>k!==id&&st.amounts[k]<st.caps[k]) : [];
      if(reagent(id))return vessels;
      if (!st.vessels[id].items.length) return [];
      return id===flask ? ['ph'] : [flask,'ph'];
    }
    function select(id, drag) {
      selected=id;
      const ready=targets(id);
      for(const el of controls) {
        const key=el.dataset.wbId;
        el.setAttribute('aria-pressed',String(key===id));
        el.classList.toggle('ready',ready.includes(key));
        if(!drag) el.classList.remove('aim');
      }
      glass.select(id,drag);
    }
    function react(op,payload) {
      const event=view.pending;
      event.liftedAt=performance.now();
      const target=controls.find(el=>el.dataset.wbId===(event.to || event.from));
      target.classList.add('wb-wait');
      root.setAttribute('aria-busy','true');
      root.inert=true;
      if (event.to!=='ph') glass.prepare(event);
      // Chemistry results are private. Hold the bottle at the rim until the
      // server supplies the new scene. A rejected or unchanged action has no scene.
      view.send(op,payload,res=>queueMicrotask(()=>{
        if (!root.isConnected) return;
        root.inert=false;
        root.removeAttribute('aria-busy');
        target.classList.remove('wb-wait');
        if (view.pending===event) {
          glass.select(null);
          if (!res?.error && event.to==='ph' && res?.clientState?.lastPhTest) soakPaper(view);
          view.pending=null;
        }
      }));
    }
    function transfer(from,to,drop) {
      select(null);
      view.pending={from,to,drop};
      if(!chemistry) view.send('pour',{from:Number(from),to:Number(to)});
      else if(reagent(from)) react('pourReagent',{reagentId:from.slice(3),vesselId:to});
      else if(to==='ph') react('testPh',{vesselId:from});
      else react('pourBeaker',{fromId:from,toId:to});
    }
    function tap(id) {
      if(selected===id) return select(null);
      if(targets(selected).includes(id))return transfer(selected,id);
      if(targets(id).length) {
        select(id);
        api.instrumentTone(990,760,104,0,.045);
      } else {
        tip(view, !chemistry ? (selected?'這壺已滿':'先選有水的壺') :
          id==='ph'?'選有液體的容器，再沾試紙':'先選試劑或有液體的燒杯');
      }
    }
    for(const el of controls) {
      const id=el.dataset.wbId;
      let suppress=false;
      el.addEventListener('click',e=>{ if(!suppress || !e.detail) tap(id); suppress=false; });
      el.addEventListener('pointerdown',e=>{
        if(!e.isPrimary||e.button!==0)return;
        suppress=false;
        if (!targets(id).length)return;
        el.setPointerCapture(e.pointerId);
        press={pid:e.pointerId, x:e.clientX, y:e.clientY, time:performance.now()};
      });
      el.addEventListener('pointermove',e=>{
        if(press?.pid!==e.pointerId)return;
        const now=performance.now();
        if(!press.drag && Math.hypot(e.clientX-press.x,e.clientY-press.y)<8)return;
        const box=root.querySelector('canvas').getBoundingClientRect();
        const tilt=clamp((e.clientX-press.x)/Math.max(12,now-press.time)*.15,.26);
        const drag={id,x:e.clientX-box.x,y:e.clientY-box.y-32,tilt,time:now};
        press={pid:e.pointerId,x:e.clientX,y:e.clientY,time:now,drag};
        select(id,drag);
        const over=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-wb-id]');
        for(const target of controls) target.classList.toggle('aim',over===target&&target.classList.contains('ready'));
      });
      const release=e=>{
        if(press?.pid!==e.pointerId)return;
        const drag=press.drag;
        press=null;
        if(!drag)return;
        suppress=true;
        const over=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-wb-id]');
        const to=over?.dataset.wbId;
        if(e.type==='pointerup'&&root.contains(over)&&targets(id).includes(to))transfer(id,to,drag);
        else select(null);
      };
      for (const type of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(type,release);
    }
    root.querySelectorAll('[data-chem-clear]').forEach(btn=>{
      btn.onclick=()=>{
        select(null);
        const vesselId=btn.dataset.chemClear;
        view.pending={from:vesselId};
        react('clearVessel',{vesselId});
      };
    });
  }

  // The same stamp appears by the anonymous verse and on its wheel.
  const crests = [
    ['伊布','#ffce87','<path d="M5 18Q0 8 20 3Q23 21 7 20M3 22L15 9M9 16L9 11M11 14L16 14"/>'],
    ['太陽伊布','#e8adff','<circle cx="12" cy="12" r="5"/><path d="M12 1V4M12 20V23M1 12H4M20 12H23M4 4L6 6M18 18L20 20M20 4L18 6M6 18L4 20"/>'],
    ['月亮伊布','#86dcff','<path d="M19 17A9 9 0 0 1 9 3A9.5 9.5 0 1 0 19 17ZM17 3V11M13 7H21"/>'],
    ['仙子伊布','#ffa1c5','<path d="M10 10Q0 -2 3 14Q4 16 10 12M14 10Q24 -2 21 14Q20 16 14 12M11 13Q10 20 4 20M13 13Q14 20 20 20"/><circle cx="12" cy="11" r="2"/>'],
  ];
  function crest([name,color,shape]) {
    return `<span class="wb-crest" style="--ink:${color}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${shape}</svg>${name}</span>`;
  }
  function clueBadge(role) {
    const stamp=crests.find(([name])=>name===role);
    return stamp ? crest(stamp)+' · 密語' : '';
  }

  function wheel(view, col, values, index) {
    const drum=col.querySelector('.mg-dial-drum'), rotor=drum.firstElementChild;
    let angle=values[index], goal=angle, raf, press;
    function paint(n) {
      angle=n;
      rotor.style.transform=`translateZ(calc(-1 * var(--radius))) rotateX(${36*n}deg)`;
      const digit=(Math.round(n)%10+10)%10;
      if (values[index]!==digit) {
        values[index]=digit;
        view.api.instrumentTone(510+index*52,230,48,0,.052,'triangle');
      }
      drum.setAttribute('aria-valuenow',digit);
    }
    function settle(n) {
      cancelAnimationFrame(raf);
      goal=Math.round(n);
      const from=angle, start=performance.now();
      const duration=Math.min(265,115+45*Math.abs(goal-from));
      function spin(now) {
        const t=Math.min(1,Math.max(0,(now-start)/duration));
        paint(goal+(from-goal)*(1-t)**3);
        if(t<1)raf=requestAnimationFrame(spin);
      }
      if(reduced())paint(goal);
      else raf=requestAnimationFrame(spin);
    }
    paint(angle);
    if(view.disabled)return;
    view.stop.push(()=>cancelAnimationFrame(raf));
    view.snap.push(()=>{
      cancelAnimationFrame(raf);
      if(press)goal=Math.round(angle);
      press=null;
      paint(goal);
    });
    col.querySelectorAll('[data-dial-dir]').forEach(btn=>{
      btn.onclick=()=>settle(goal+Number(btn.dataset.dialDir));
    });
    drum.onkeydown=e=>{
      if(e.key!=='ArrowUp' && e.key!=='ArrowDown')return;
      e.preventDefault();
      settle(goal+(e.key==='ArrowUp'?1:-1));
    };
    let lastWheel=-Infinity;
    drum.addEventListener('wheel',e=>{
      if(!e.deltaY || e.ctrlKey)return;
      e.preventDefault();
      if(e.timeStamp-lastWheel<70)return;
      lastWheel=e.timeStamp;
      settle(goal+Math.sign(e.deltaY));
    },{passive:false});
    drum.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      cancelAnimationFrame(raf);
      drum.setPointerCapture(e.pointerId);
      press={pid:e.pointerId,y:e.clientY,t:e.timeStamp,speed:0,offset:0,
        step:rotor.offsetHeight || 48};
    };
    drum.onpointermove=e=>{
      if(press?.pid!==e.pointerId)return;
      const change=(press.y-e.clientY)/press.step;
      press.speed=change/Math.max(12,e.timeStamp-press.t);
      press.t=e.timeStamp;
      press.offset+=Math.abs(change);
      press.y=e.clientY;
      paint(angle+change);
    };
    const release=e=>{
      if(press?.pid!==e.pointerId)return;
      const p=press;
      press=null;
      const coast=e.type==='pointerup' && e.timeStamp-p.t<85 && p.offset>.32 && !reduced();
      let next=angle+(coast?clamp(p.speed*46,1.65):0);
      if (e.type==='pointerup' && p.offset<.1) {
        const box=drum.getBoundingClientRect(), fraction=(e.clientY-box.y)/box.height;
        next+=fraction<.32?-1:fraction>.68?1:0;
      }
      settle(next);
    };
    drum.onpointerup=drum.onpointercancel=drum.onlostpointercapture=release;
  }

  function combination(view,won) {
    const {root,st,api,disabled,solved}=view;
    const {vals}=api.getUiState(view.code,()=>({vals:Array(st.digits).fill(0)}));
    const ring=Array.from({length:10},(_,n)=>`<span style="transform:rotateX(${-36*n}deg) translateZ(var(--radius))">${n}</span>`).join('');
    const columns=vals.map((_,i)=>{
      const stamp=crests[i] || [`第 ${i+1} 碼`,'#ffda92',''];
      const step=dir=>`<button type="button" aria-label="${stamp[0]}${dir>0?'加':'減'}一" data-dial-dir="${dir}" ${disabled?'disabled':''}>${dir>0?'▼':'▲'}</button>`;
      return `<div class="wb-wheel" data-dial-idx="${i}" style="--ink:${stamp[1]}">
        ${crest(stamp)}${step(-1)}
        <div class="mg-dial-drum" tabindex="${disabled?-1:0}" role="spinbutton" aria-label="${stamp[0]}" aria-valuemin="0" aria-valuemax="9" aria-disabled="${disabled}">
          <div class="wb-rotor" aria-hidden="true">${ring}</div>
        </div>${step(1)}
      </div>`;
    }).join('');
    root.innerHTML=`<div class="mg-top-bar"><strong class="mk-level">守護箴言</strong>${api.tutBtnHtml()}</div>
      <div class="wb-vault ${solved?'open':''}">
        <svg class="wb-seal" viewBox="0 0 300 44" fill="none" stroke-width="2" aria-hidden="true">
          <path d="M5 22Q40 -9 78 22T151 22T224 22T295 22" pathLength="1" stroke="#87edff"/>
          <path d="M5 22Q40 53 78 22T151 22T224 22T295 22" pathLength="1" stroke="#ffadd2"/>
          <circle cx="150" cy="22" r="20" stroke="#eac381" fill="#21192d"/>
          <path d="M143 21V16A7 7 0 0 1 157 16V21" stroke="#ffda98" class="wb-latch"/>
          <rect x="140" y="19" width="20" height="14" rx="3" fill="#ffda98"/>
          <path d="M150 23V29" stroke="#21192d" stroke-width="3"/>
        </svg>
        <div class="wb-wheels">${columns}</div>
      </div>
      <button type="button" id="mg-dial-submit" class="mg-key-amber"></button>
      <div class="wb-note" role="status" hidden></div>`;
    view.snap=[];
    root.querySelectorAll('.wb-wheel').forEach((col,i)=>wheel(view,col,vals,i));
    const btn=root.querySelector('#mg-dial-submit');
    api.bindCooldownButton(view.code,btn,solved?'封印解除':'開啟基因鎖',disabled);
    btn.onclick=()=>{
      view.snap.forEach(finish=>finish());
      view.send('submit',{code:vals.join('')});
    };
    if(won) [392,494,587,784].forEach((hz,i)=>api.instrumentTone(hz,hz,390,i*125,.055));
  }

  function dispose(container) {
    const view=views.get(container);
    if (!view)return;
    view.glass?.dispose();
    view.stop.forEach(stop=>stop());
    clearTimeout(view.tipTimer);
    views.delete(container);
  }

  function render(container,card,st,owner,solved,onAction,feedback,api) {
    const signature=JSON.stringify([card.code,st,owner,solved]);
    const old=views.get(container);
    const dial=st.type==='dial-lock';
    let view=old;
    // A room update and its action acknowledgement may contain the same board.
    // Preserve both the in-flight gesture and the animation on duplicate snapshots.
    if(old?.signature===signature && container.contains(old.root)) {
      old.send=onAction;
      if(old.pending?.to==='ph' && feedback) {
        soakPaper(old);
        old.pending=null;
      }
    } else {
      dispose(container);
      const prev=old?.code===card.code ? old : null;
      const won=solved && prev && !prev.solved;
      const mode=dial?'mg-dial-app':st.type==='water-jugs'?'mg-wj-bench':'mg-chem-lab';
      container.innerHTML=`<div class="mg-apparatus wb-root ${mode} ${won?'wb-won':''}"></div>`;
      view={root:container.firstElementChild,code:card.code,owner,solved,signature,api,stop:[],
        send:onAction,st:structuredClone(st),disabled:!owner||solved||st.safetyLeft===0};
      views.set(container,view);
      if(dial) combination(view,won);
      else liquidBench(view,prev);
    }
    if(feedback?.type==='err') {
      const exhausted=st.safetyLeft===0;
      const message=exhausted ? '安全次數已用完，請換一組配方' : feedback.text;
      tip(view,message,true);
      view.pending=null;
      const btn=view.root.querySelector('#mg-dial-submit,#mg-wj-submit');
      if(btn)api.bindCooldownButton(view.code,btn,dial?'開啟基因鎖':'驗證水量',view.disabled);
    }
  }
  return {render,dispose,clueBadge};
})();
