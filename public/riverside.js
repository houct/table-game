// River, footbridges and inn. Keep gestures and private pencil marks local.
// Only confirmed server snapshots move passengers, change rooms or award a win.
window.Riverside = (() => {
  const views = new WeakMap();
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const find = (root, selector) => root.querySelector(selector);
  const all = (root, selector) => [...root.querySelectorAll(selector)];
  const tag = (value, limit) => `<span class="rs-lives" aria-label="剩餘 ${value} 次">${Array.from({length:limit},(_,i)=>`<i class="${i<value?'lit':''}"></i>`).join('')}</span>`;
  const replay = (el, name) => {
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
  };
  function later(v, fn, ms) {
    const timer = setTimeout(() => { v.timers.delete(timer); fn(); },ms);
    v.timers.add(timer);
    return timer;
  }
  function notice(v, message, error = false) {
    const el = find(v.root,'.rs-note');
    el.textContent = message;
    el.classList.toggle('alert',error);
    clearTimeout(v.note);
    v.note = later(v,()=>{el.textContent='';},error ? 3000 : 1600);
  }
  function positions(root) {
    const rects = new Map();
    for (const el of all(root,'[data-token]')) rects.set(el.dataset.token,el.getBoundingClientRect());
    return rects;
  }
  function jump(el, from, duration = 290, height = 16) {
    if (!from || reduce()) return;
    if (from.landing) {
      el.animate([{transform:'translateY(-6px) scale(1.05)'},{transform:'none'}],{duration:125,easing:'ease-out'});
      return;
    }
    const to = el.getBoundingClientRect();
    const dx = from.left+from.width/2-to.left-to.width/2;
    const dy = from.top+from.height/2-to.top-to.height/2;
    if (Math.hypot(dx,dy) < 2) return;
    const frames = [0,.22,.5,.78,1].map(t=>{
      const arc = Math.sin(t*Math.PI);
      return {offset:t,transform:`translate(${(1-t)*dx}px,${(1-t)*dy-height*arc}px) scale(${1+.1*arc})`,zIndex:10};
    });
    el.animate(frames,{duration,easing:'ease-in-out'});
  }

  // Pointer capture stays on the original control. Moving the ghost never changes
  // the hit target underneath it. A hold always consumes the tap on release.
  function gesture(v, el, {tap,drop,hold,source=el}) {
    if (v.disabled) return;
    let point;
    function cancel() {
      if (!point) return;
      clearTimeout(point.timer);
      point.ghost?.remove();
      point.over?.classList.remove('aim');
      point=null;
    }
    v.clean.push(cancel);
    el.oncontextmenu=e=>e.preventDefault();
    el.onclick=e=>{if (!e.detail)tap?.();};
    el.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0 || v.busy) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      point={id:e.pointerId,x:e.clientX,y:e.clientY};
      if (hold) point.timer=setTimeout(()=>{point.held=true;hold();},440);
    };
    function target(e) {
      const over=document.elementFromPoint(e.clientX,e.clientY)?.closest(drop.selector);
      return v.root.contains(over) ? over : null;
    }
    el.onpointermove=e=>{
      if (point?.id!==e.pointerId || point.held) return;
      if (!point.moved && Math.hypot(e.clientX-point.x,e.clientY-point.y)<8) return;
      clearTimeout(point.timer);
      point.moved=true;
      if (!drop) return;
      if (!point.ghost) {
        const ghost=point.ghost=document.createElement('div');
        ghost.className='rs-ghost';
        ghost.innerHTML=source.innerHTML;
        v.root.append(ghost);
      }
      const box=v.root.getBoundingClientRect();
      point.ghost.style.transform=`translate(${e.clientX-box.left-27}px,${e.clientY-box.top-58}px)`;
      point.over?.classList.remove('aim');
      point.over=target(e);
      point.over?.classList.add('aim');
    };
    el.onpointerup=e=>{
      if (point?.id!==e.pointerId) return;
      const {moved,held}=point;
      const over=moved&&drop?target(e):null;
      cancel();
      if (held || v.busy) return;
      if (over) {
        // A drag already covered the trip. Only a tap or the displaced
        // occupant of a room should travel all the way from the old spot.
        v.landing=source.dataset.token;
        drop.place(over);
        v.landing=null;
      }
      else if (!moved) tap?.();
    };
    el.onlostpointercapture=el.onpointercancel=cancel;
  }

  function dispose(container) {
    const v=views.get(container);
    if (!v) return;
    v.clean.forEach(fn=>fn());
    v.timers.forEach(clearTimeout);
    views.delete(container);
  }
  function render(container,card,st,owner,solved,send,feedback,api) {
    let v=views.get(container);
    const key=JSON.stringify([card.code,st,owner,solved]);
    // The room broadcast and the acknowledgement can arrive in either order.
    if (v?.key===key && container.contains(v.root)) {
      v.send=send;
    } else {
      const same=v?.code===card.code && v.st.variantId===st.variantId && v.st.attempts===st.attempts;
      const prev=same?v.st:null;
      const rects=same?positions(v.root):new Map();
      if (same && v.landing) rects.set(v.landing,{landing:true});
      const won=solved && same && !v.solved;
      dispose(container);
      const mode={'bridge-path':'bridge','river-crossing':'river','dorm-assign':'inn'}[st.type];
      container.innerHTML=`<div class="mg-apparatus rs-table rs-${mode} ${solved?'rs-done':''} ${won?'rs-won':''}"></div>`;
      const local=api.getUiState(card.code,()=>({}));
      const round=`${st.variantId}/${st.attempts || 0}`;
      if (local.round!==round) {
        local.round=round;
        local.notes={};
      }
      v={key,code:card.code,root:container.firstElementChild,st:structuredClone(st),api,send,solved,won,
        disabled:!owner||solved,ui:local.notes,clean:[],timers:new Set()};
      views.set(container,v);
      if (mode==='river') ferry(v,prev,rects);
      if (mode==='bridge') bridge(v);
      if (mode==='inn') inn(v,prev,rects);
    }
    if (feedback?.type==='err' && !v.solved) v.reject?.(feedback);
  }

  // Decorative shore, stones, reeds and wildflowers. Mirror the coast only,
  // keeping people and labels upright on both banks.
  function bankArt() {
    const stones=Array.from({length:18},(_,i)=>{
      const x=i<9 ? 4+13*i : 218+(i-9)*13;
      const y=83+Math.sin(x/21)*4+(i%3)*3;
      return `<ellipse cx="${x}" cy="${y+2}" rx="8" ry="5" fill="#264747"/><ellipse cx="${x}" cy="${y}" rx="7" ry="4" fill="${['#bdb890','#859875','#9ba48b'][i%3]}"/><path d="M${x-5} ${y-1}q3 -3 8 -2" stroke="#e6e0b3" fill="none"/>`;
    }).join('');
    const tufts=Array.from({length:26},(_,i)=>{
      const x=(i*83+9)%318,y=(i*29+7)%69+10;
      return `<g transform="translate(${x} ${y})"><path d="M-7 -6Q-2 -5 0 0L-1 -9L2 -3L6 -6L3 0H-4Z" fill="${i%2?'#87b35d':'#325f43'}"/>${i%4?'':'<circle cy="-6" r="2.5" fill="#fff4aa"/><circle cx="4" cy="-8" r="2" fill="#ffb066"/>'}</g>`;
    }).join('');
    return `<svg class="rs-bank-art" viewBox="0 0 330 106" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 0H330V88Q309 105 260 94T192 98T119 95T48 96T0 93Z" fill="#7ee3ce" opacity=".65"/>
      <path d="M0 0H330V85Q309 101 260 90T192 94T119 91T48 92T0 89Z" fill="#95754a"/>
      <path d="M0 0H330V77Q285 93 234 84T133 89T48 82L0 88Z" fill="#d9b878"/>
      <path d="M0 0H330V75Q279 85 234 78T133 80T48 75L0 80Z" fill="#487a4a"/>
      <ellipse cx="166" cy="53" rx="119" ry="32" fill="#669250"/>
      ${tufts}${stones}
      <g stroke="#60371d" stroke-width="2" fill="#b37440">
        <path d="M122 75H208V105H122Z"/>
        ${[0,1,2].map(i=>`<rect x="119" y="${74+i*9}" width="92" height="9" rx="2" fill="${i%2?'#d79654':'#be8245'}"/><path d="M129 ${77+i*9}h69" stroke="#f5c884" stroke-width="1"/>`).join('')}
        <circle cx="123" cy="96" r="5"/><circle cx="206" cy="96" r="5"/>
      </g></svg>`;
  }

  function ferry(v,prev,rects) {
    const {root,st,api}=v;
    const north=st.boatSide==='R';
    const trip=prev && prev.boatSide!==st.boatSide && prev.tripsLeft===st.tripsLeft+1;
    const sailing=trip && !reduce();
    const exhausted=st.safetyLeft===0;
    const locked=v.disabled||exhausted;
    const caption=v.solved?'全員抵達':north?'▼ 返航南岸':'▲ 啟航北岸';
    const token=(id,loc)=>{
      const {name,img}=api.passengers[id];
      return `<button type="button" class="rs-rider" data-token="${id}" data-rc-spirit="${id}" data-rc-loc="${loc}"
        ${locked || (loc!=='boat' && loc!==st.boatSide)?'disabled':''} aria-label="${name}${loc==='boat'?'下船':'上船'}">
        <img src="${img}" alt="" draggable="false"><span>${name}</span></button>`;
    };
    const shore=(side,ids)=>`<div class="rs-shore ${side==='R'?'north':'south'} ${side===st.boatSide?'here':''}" data-rc-drop="${side}">
      ${bankArt()}<b>${side==='R'?'北岸':'南岸'}</b><div class="rs-bank-row">${ids.map(id=>token(id,side)).join('')}</div>
    </div>`;
    const seat=(id)=>id?token(id,'boat'):'<i class="rs-seat" aria-label="空位">＋</i>';
    const cargo=sailing?prev.boat:st.boat;
    const count=st.maxTrips;
    root.innerHTML=`<div class="mg-top-bar">
        <div class="rs-tickets ${st.tripsLeft<3?'low':''}" aria-label="剩餘 ${st.tripsLeft} 趟">
          <strong>航程</strong>${Array.from({length:count},(_,i)=>`<i class="${i<st.tripsLeft?'lit':''}"></i>`).join('')}
        </div><span class="rs-safe">安全 ${tag(st.safetyLeft,st.maxSafety)}</span>${api.tutBtnHtml()}
      </div>
      <div class="rs-estuary">
        <div class="rs-current"></div>
        ${shore('R',st.right)}${shore('L',st.left)}
        <div class="rs-channel">
          <div class="rs-ship ${north?'up':'down'}" data-rc-drop="boat">
            <div class="rs-hull" style="--load:${cargo.length}">
              <span class="rs-prow"><img src="/images/rc/lapras.jpg" alt="拉普拉斯" draggable="false"></span>
              <div class="rs-seats">${seat(cargo[0])}${seat(cargo[1])}</div>
            </div>
          </div>
        </div>
      </div>
      <div class="rs-note" role="status"></div>
      <div class="rs-actions">
        <button class="rs-tool" id="mg-rc-reset" ${v.disabled?'disabled':''}>${exhausted?'換題重抽':'↺ 重回南岸'}</button>
        <button class="mg-key-amber" id="mg-rc-sail" ${locked||!st.boat.length?'disabled':''}>${sailing?'航行中…':caption}</button>
      </div>`;
    const ship=find(root,'.rs-ship'), seats=find(root,'.rs-seats'), hull=find(root,'.rs-hull');
    const reset=find(root,'#mg-rc-reset'), go=find(root,'#mg-rc-sail');
    const field=find(root,'.rs-estuary');
    function board(id) {
      if (v.busy || locked) return;
      if (st.boat.length===2 && !st.boat.includes(id)) return notice(v,'船上只有兩個座位',true);
      v.send('board',{spiritId:id});
    }
    for (const el of all(root,'.rs-rider:enabled')) {
      const {rcSpirit:id,rcLoc}=el.dataset;
      if (sailing && rcLoc==='boat') continue;
      const dest=rcLoc==='boat'?st.boatSide:'boat';
      gesture(v,el,{tap:()=>board(id),drop:{selector:`[data-rc-drop="${dest}"]`,place:()=>board(id)}});
    }
    reset.onclick=()=>{ if (!v.busy) v.send('reset',{}); };
    go.onclick=()=>{
      if(v.busy)return;
      go.disabled=true;
      later(v,()=>{go.disabled=locked||!st.boat.length;},1100);
      v.send('sail',{});
    };
    if (sailing) {
      v.busy=true;
      reset.disabled=true;
      field.inert=true;
      const arrivals=prev.boat.map(id=>find(root,`.rs-shore [data-token="${id}"]`));
      arrivals.forEach(el=>el.style.visibility='hidden');
      field.classList.add('crossing');
      ship.classList.add('voyage');
      const distance=(ship.parentElement.clientHeight-ship.offsetHeight)*(north?1:-1);
      ship.animate([{transform:`translateY(${distance}px)`},{transform:'translateY(0)'}],
        {duration:620,easing:'cubic-bezier(.46,.06,.28,1)'});
      api.playSfx('rc-sail');
      later(v,()=>{
        const origins=positions(seats);
        seats.innerHTML=seat()+seat();
        hull.style.setProperty('--load',0);
        ship.classList.remove('voyage');
        field.classList.remove('crossing');
        go.textContent=caption;
        replay(hull,'moored');
        arrivals.forEach(el=>{
          el.style.visibility='';
          jump(el,origins.get(el.dataset.token),245,10);
        });
        api.instrumentTone(420,250,145,0,.045);
        api.instrumentTone(730,650,100,90,.035);
      },620);
      later(v,()=>{field.inert=false;v.busy=false;reset.disabled=v.disabled;},865);
    } else if (trip) {
      api.playSfx('rc-sail');
    } else if (prev && prev.boat.length!==st.boat.length && prev.boatSide===st.boatSide) {
      all(root,'[data-token]').forEach(el=>jump(el,rects.get(el.dataset.token)));
      api.playSfx('pop');
      replay(hull,'moored');
    }
    v.reject=fb=>{
      const ids=fb.conflictIds||[];
      if (ids.length) {
        ids.forEach(id=>replay(find(root,`.rs-shore [data-token="${id}"]`),'squabble'));
        notice(v,'岸上起了爭執，請核對看管禁忌',true);
      } else {
        replay(hull,'aground');
        notice(v,st.tripsLeft>prev?.tripsLeft?'航程用盡，已返回南岸':fb.conflictSide==='boat'?'缺少領航員':fb.text,true);
      }
      if (exhausted) notice(v,'安全次數用盡，請換題重抽',true);
    };
    if (v.won) later(v,()=>notice(v,'全員平安抵達北岸'),sailing?865:0);
  }

  const shapes={EW:'東西',NS:'南北',EN:'東北',NW:'西北',ES:'東南',SW:'西南'};
  function planks(shape) {
    const edges={N:'25 0',S:'25 50',E:'50 25',W:'0 25'};
    const d=`M${edges[shape[0]]}L25 25L${edges[shape[1]]}`;
    return `<svg class="rs-planks" viewBox="0 0 50 50" aria-hidden="true" fill="none" stroke-linejoin="round">
      <path d="${d}" stroke="#40251c" stroke-width="25"/>
      <path d="${d}" stroke="#e29a52" stroke-width="21"/>
      <path d="${d}" stroke="#77411e" stroke-width="17"/>
      <path d="${d}" stroke="#ffcd81" stroke-width="16" stroke-dasharray="7 1.3"/>
      <path d="${d}" stroke="#bb7339" stroke-width="15" stroke-dasharray="5 3.3"/>
      <path d="${d}" stroke="#e9a95e" stroke-width="12" stroke-dasharray="5 3.3"/>
      <path d="${d}" stroke="#774120" stroke-width="2" stroke-dasharray="2 6.3"/>
    </svg>`;
  }
  const islet=`<svg viewBox="0 0 50 50" aria-hidden="true">
    <ellipse cx="25" cy="32" rx="23" ry="12" fill="#134958" stroke="#83dbcb"/>
    <path d="M4 29L9 14L19 8L33 11L43 23L38 37L24 40L10 36Z" fill="#384659" stroke="#22364b" stroke-width="2"/>
    <path d="M4 29L9 14L19 8L33 11L27 24L16 31Z" fill="#9da395"/>
    <path d="M33 11L43 23L33 31L16 31L27 24Z" fill="#677986"/>
    <path d="M7 21Q15 6 28 9L25 14L18 14L14 22Z" fill="#8eae49"/>
    <path d="M29 39L34 29L42 27L47 35L42 40Z" fill="#85937e" stroke="#39464b"/>
    <path d="M9 37L4 26L11 31L14 23L15 31L23 28L17 36Z" fill="#68ac62"/>
  </svg>`;
  const skiff=`<g class="rs-skiff"><ellipse rx="38" ry="19" fill="#06344588" cy="6"/>
    <path d="M-21 -16L12 -17L35 0L12 17H-21Q-34 0 -21 -16Z" fill="#bf6631" stroke="#fff5b5" stroke-width="4"/>
    <path d="M-18 -10H11L24 0L11 10H-18Z" fill="#563724"/>
    <path d="M-9 -14V14M6 -14V14" stroke="#ffd384" stroke-width="5"/></g>`;
  function center(id) { return [(id%6)*100+50,Math.floor(id/6)*100+50]; }
  const encode=([r,c])=>r*6+c;
  function course(path) {
    const p=path.map(center);
    let d='M'+p[0].join(' ');
    for(let i=1;i<p.length-1;i++) {
      const [x,y]=p[i], [a,b]=p[i-1], [c,e]=p[i+1];
      d+=`L${x+.22*(a-x)} ${y+.22*(b-y)}Q${x} ${y} ${x+.22*(c-x)} ${y+.22*(e-y)}`;
    }
    if(p.length>1)d+='L'+p.at(-1).join(' ');
    return d;
  }
  function sailCourse(v) {
    const path=find(v.root,'.rs-line'), boat=find(v.root,'.rs-skiff');
    const length=path.getTotalLength();
    if(!length)return;
    const start=performance.now();
    let frame;
    function move(now) {
      const t=reduce()?1:Math.min(1,Math.max(0,(now-start)/1730));
      const dist=t*length;
      const a=path.getPointAtLength(Math.max(0,dist-4)), b=path.getPointAtLength(dist+4);
      const pos=path.getPointAtLength(dist);
      boat.setAttribute('transform',`translate(${pos.x} ${pos.y}) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI})`);
      if(t<1)frame=requestAnimationFrame(move);
      else v.api.instrumentTone(880,1320,320);
    }
    v.clean.push(()=>cancelAnimationFrame(frame));
    move(start);
  }
  function bridge(v) {
    const {st,ui,root,api,disabled}=v;
    const rocks=new Set(st.obs.map(encode)), total=36-rocks.size;
    const first=encode(st.start),last=encode(st.end);
    const piers=[encode(st.b1Pos),encode(st.b2Pos)];
    ui.path ||= [first];
    ui.marks ||= {};
    if (!v.owner && st.cameraValues) ui.path = [...st.cameraValues];
    if(st.verifiedPath) ui.path=st.verifiedPath.map(encode);
    const path=ui.path, marks=ui.marks;
    let selected=null, stroke;
    const cells=Array.from({length:36},(_,id)=>{
      const pier=piers.indexOf(id);
      const dock=id===first||id===last;
      const land=rocks.has(id);
      const label=dock?(id===first?'入口':'出口'):pier>=0?`橋墩 ${pier+1}`:land?'岩石':'河道';
      const icon=land?islet:dock?`<span class="rs-port ${id===first?'start':'finish'}">${label}</span>`:
        pier>=0?`<span class="rs-crossing"></span><b>${pier?'②':'①'}</b>`:'';
      return `<button type="button" data-bp-r="${Math.floor(id/6)}" data-bp-c="${id%6}" data-cell="${id}"
        ${pier>=0?`data-bp-drop="b${pier+1}"`:''} class="${land?'rs-rock':dock?'rs-dock':pier>=0?'rs-pier':''}"
        aria-label="${label} 第 ${Math.floor(id/6)+1} 列第 ${id%6+1} 格" ${land||disabled?'disabled':''}>${icon}</button>`;
    }).join('');
    root.innerHTML=`<div class="mg-top-bar">
        <strong class="mg-bp-count mk-level"></strong>
        <span class="rs-safe">機會 ${tag(st.maxRetries+1-st.retriesUsed,st.maxRetries+1)}</span>${api.tutBtnHtml()}
      </div>
      <div id="mg-bp-grid" class="rs-map">
        ${cells}
        <svg class="rs-course" viewBox="0 0 600 600" fill="none" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
          <path class="rs-shadow" stroke="#0c465ec9" stroke-width="20"/>
          <path class="rs-line" stroke="${v.solved?'#84ffc3':'#ffe798'}" stroke-width="11"/>
          <circle class="rs-head" r="15" fill="#ffe184" stroke="#fff8cb" stroke-width="5"/>
          ${v.won?skiff:''}
        </svg>
      </div>
      <div class="rs-wood">
        <div><strong>橋型筆記</strong><button class="rs-plain" id="mg-bp-clear-marks">清除橋標</button></div>
        <div class="rs-tray">${Object.entries(shapes).map(([shape,name])=>
          `<button type="button" data-bp-piece="${shape}" aria-label="${name}橋" ${disabled?'disabled':''}>${planks(shape)}</button>`).join('')}</div>
      </div>
      <div class="rs-note" role="status"></div>
      <div class="rs-actions">
        <button class="rs-tool" id="mg-bp-clear">↺ 清空路線</button>
        <button class="mg-key-amber" id="mg-bp-submit"></button>
      </div>`;
    const grid=find(root,'.rs-map'), tiles=all(grid,'[data-cell]');
    const courseLines=all(grid,'.rs-shadow,.rs-line'), head=find(grid,'.rs-head');
    const submit=find(root,'#mg-bp-submit'), clear=find(root,'#mg-bp-clear'), erase=find(root,'#mg-bp-clear-marks');
    const parts=all(root,'[data-bp-piece]');
    const display=find(root,'.mg-bp-count');
    const ready=()=>path.length===total && path.at(-1)===last;
    const updateSubmit=()=>api.bindCooldownButton(v.code,submit,v.solved?'順利渡橋':'確認路線',disabled||v.submitting||!ready());
    function select(shape) {
      selected=shape;
      grid.classList.toggle('picking',!!shape);
      parts.forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.bpPiece===shape)));
    }
    // The player's two annotations are the only reference here. Never consult
    // the actual target directions until the server verifies a full path.
    function paint() {
      display.textContent=`河道 ${path.length} / ${total}`;
      const d=course(path);
      courseLines.forEach(el=>el.setAttribute('d',d));
      const [x,y]=center(path.at(-1));
      head.setAttribute('cx',x);head.setAttribute('cy',y);
      head.style.display=path.length===1||v.solved?'none':'';
      tiles.forEach((el,i)=>el.classList.toggle('visited',path.includes(i)));
      let conflict=false;
      for(const id of piers) {
        const tile=tiles[id], span=find(tile,'.rs-crossing');
        const i=path.indexOf(id);
        const direction=p=>({'-6':'N','6':'S','1':'E','-1':'W'})[p-id];
        const edges=i>0?[path[i-1],path[i+1]].filter(p=>p!=null).map(direction):[];
        const shape=v.solved && edges.length===2 ? edges.sort().join('') : marks[id]||'';
        if (span.dataset.shape!==shape) {
          span.innerHTML=shape?planks(shape):'？';
          span.dataset.shape=shape;
        }
        const differs=!v.solved && !!shape && edges.some(edge=>!shape.includes(edge));
        if(differs&&!tile.classList.contains('crack'))api.instrumentTone(210,95,125,0,.05,'triangle');
        tile.classList.toggle('crack',differs);
        conflict ||= differs;
      }
      clear.disabled=disabled || path.length===1;
      erase.disabled=disabled || !piers.some(id=>marks[id]);
      updateSubmit();
      const note=find(root,'.rs-note');
      clearTimeout(v.note);
      note.textContent=conflict?'路線與你的橋型筆記不同':path.at(-1)===last&&!ready()?'還有河道沒走完':'';
      note.classList.toggle('alert',conflict);
    }
    paint();
    if (v.won) sailCourse(v);
    if (disabled) return;
    function mark(id,shape) {
      marks[id]=shape;
      select(null);
      paint();
      api.instrumentTone(420,235,100,0,.075,'triangle');
    }
    for (const btn of parts) {
      const shape=btn.dataset.bpPiece;
      gesture(v,btn,{
        tap:()=>select(shape===selected?null:shape),
        drop:{selector:'[data-bp-drop]',place:el=>mark(Number(el.dataset.cell),shape)}
      });
    }
    function tapCell(id) {
      if (selected && piers.includes(id)) return mark(id,selected);
      if (selected) select(null);
      const i=path.indexOf(id);
      if(i>=0) path.length=i+1;
      else if(!step(id))return;
      paint();
      api.playSfx('pop');
    }
    function step(id) {
      if(rocks.has(id) || id<0 || id>35) return false;
      const end=path.at(-1);
      if(Math.abs(id%6-end%6)+Math.abs(Math.floor(id/6)-Math.floor(end/6))!==1)return false;
      if(path.at(-2)===id) path.pop();
      else if (!path.includes(id)) path.push(id);
      else return false;
      return true;
    }
    function extend(id) {
      let end=path.at(-1);
      if(id===end)return;
      // Sparse pointer events may span multiple cells. Fill straight runs
      // only, stopping at the first obstacle or previously visited cell.
      const width=Math.floor(end/6)===Math.floor(id/6)?1:end%6===id%6?6:0;
      if (!width)return;
      const delta=Math.sign(id-end)*width;
      let moved=false;
      while(end!==id && step(end+delta)) { end+=delta; moved=true; }
      if (moved) {
        stroke.moved=true;
        paint();
        api.instrumentTone(330+path.length*9,280,55,0,.035,'triangle');
      }
    }
    grid.onpointerdown=e=>{
      const cell=e.target.closest('[data-cell]');
      if(!cell||!e.isPrimary||e.button!==0||cell.disabled)return;
      e.preventDefault();
      grid.setPointerCapture(e.pointerId);
      const id=Number(cell.dataset.cell);
      stroke={pid:e.pointerId,id,moved:false,box:grid.getBoundingClientRect()};
      if (!selected && !path.includes(id) && step(id)) {
        stroke.moved=true;
        paint(); api.playSfx('pop');
      }
    };
    grid.onpointermove=e=>{
      if (stroke?.pid!==e.pointerId || selected) return;
      const box=stroke.box;
      const x=Math.floor(6*(e.clientX-box.left)/box.width);
      const y=Math.floor(6*(e.clientY-box.top)/box.height);
      if(x>=0&&x<6&&y>=0&&y<6)extend(y*6+x);
    };
    grid.onpointerup=e=>{
      if(stroke?.pid!==e.pointerId)return;
      if(!stroke.moved) tapCell(stroke.id);
      stroke=null;
    };
    grid.onpointercancel=grid.onlostpointercapture=()=>{stroke=null;};
    grid.onclick=e=>{
      const cell=e.target.closest('[data-cell]');
      if (!e.detail && cell) tapCell(Number(cell.dataset.cell));
    };
    erase.onclick=()=>{piers.forEach(id=>delete marks[id]); select(null);paint();};
    clear.onclick=()=>{path.length=1;select(null);paint();};
    submit.onclick=()=>{
      if (!ready() || v.submitting) return;
      v.submitting=true;
      submit.disabled=true;
      later(v,()=>{v.submitting=false;updateSubmit();},1500);
      v.send('submit',{path:path.map(id=>[Math.floor(id/6),id%6])});
    };
    v.reject=fb=>{updateSubmit();notice(v,fb.text,true);};
  }

  // Miniature interiors, drawn on the same 80 × 68 floor plan.
  const rooms = {
    balcony: `<rect width="80" height="53" fill="#8bd3e8"/><circle cx="58" cy="15" r="9" fill="#ffef9b"/>
      <path fill="#e8ffff" d="M0 19Q5 9 12 15Q19 5 25 15Q34 14 36 19Z"/>
      <path fill="#438778" d="M0 29L12 23L22 28L47 20L72 29L80 20V52H0"/>
      <path stroke="#fff0bf" stroke-width="4" d="M0 32H80M0 49H80M9 32V49M24 32V49M40 32V49M56 32V49M71 32V49"/>
      <path stroke="#265635" fill="none" stroke-width="3" d="M13 1Q24 12 5 27M67 49V32"/>
      <path fill="#669739" d="M16 9Q4 9 5 18Q13 19 16 9M13 18Q23 17 21 26Q12 24 13 18M66 46Q53 45 54 34Q64 34 66 46M67 46Q69 32 78 35Q78 46 67 46"/>
      <path d="M58 45H76L73 58H61Z" fill="#c96541"/><circle cx="68" cy="32" r="5" fill="#f18087"/>`,
    study: `<path fill="#573433" d="M5 3H51V53H5Z"/>
      ${[0,1,2].map(r=>`<g transform="translate(8 ${6+r*15})">
        ${Array.from({length:7},(_,i)=>`<rect x="${i*5.6}" y="${(i+r)%4}" width="4.7" height="${12-(i+r)%4}" fill="${['#35888e','#d37b48','#85ac68','#f9d58e','#a54e46'][(r+i)%5]}"/>`).join('')}
        <path stroke="#bc7843" stroke-width="2" d="M-2 13H41"/></g>`).join('')}
      <circle cx="64" cy="28" r="20" fill="#ffce6d" opacity=".28"/>
      <path d="M63 39V20M56 39H71" stroke="#553438" stroke-width="3"/>
      <path d="M57 14H70L75 27H52Z" fill="#ffe19a" stroke="#976139"/>
      <path d="M32 43H80M37 44V58M73 44V58" stroke="#613b29" stroke-width="6"/>`,
    studio: `<rect x="6" y="5" width="34" height="30" fill="#a9dee0" stroke="#fff4c8" stroke-width="3"/>
      <path d="M23 5V38M7 20H41" stroke="#fff4c8" stroke-width="3"/>
      <path d="M25 60L42 3L58 60M17 44H63" fill="none" stroke="#89502e" stroke-width="4"/>
      <rect x="22" y="9" width="38" height="32" fill="#fffbdb" stroke="#b57d45" stroke-width="2"/>
      <circle cx="47" cy="18" r="5" fill="#ffa441"/>
      <path d="M26 35L32 20L41 29L50 24L57 37Z" fill="#339a86"/>
      <ellipse cx="65" cy="50" rx="12" ry="8" fill="#ffdfaa"/><circle cx="61" cy="47" r="3" fill="#d04549"/><circle cx="68" cy="46" r="3" fill="#3991cd"/><circle cx="71" cy="52" r="3" fill="#e99814"/>`,
    star: `<rect width="80" height="51" fill="#232c59"/><circle cx="17" cy="15" r="10" fill="#fff0ad"/><circle cx="22" cy="11" r="9" fill="#232c59"/>
      <path fill="#9680cc" d="M0 44L20 33L31 39L54 28L80 39V51H0Z"/>
      <path stroke="#fef7cf" stroke-width="2" d="M42 7V13M39 10H45M61 4V8M59 6H63M25 29V32M7 26V28M69 28V31"/>
      <path d="M34 58L48 28L62 58M48 28V55" fill="none" stroke="#422938" stroke-width="4"/>
      <path d="M32 35L65 13" stroke="#edae5e" stroke-width="11"/><path d="M58 9L69 23M30 29L37 41" stroke="#ffdc8c" stroke-width="4"/>`,
    hearth: `<path fill="#b35737" d="M16 0H65V54H16Z"/><path stroke="#722b27" stroke-width="2" d="M16 9H65M16 19H65M26 0V9M50 0V9M38 9V19"/>
      <path fill="#56252a" d="M22 53V38A18 15 0 0 1 58 38V53Z"/>
      <path stroke="#663228" stroke-width="6" d="M10 19H70M10 54H70"/>
      <g class="rs-fire"><path d="M28 48Q23 41 35 35L34 43L44 25Q59 44 48 49Z" fill="#ff812b"/>
      <path d="M35 49L41 37L45 49Z" fill="#ffeb75"/></g>
      <path stroke="#ffbc6c" stroke-width="4" d="M23 49L56 53M36 54L51 46"/>`,
    kitchen: `<path fill="#ffe6ad" d="M0 0H80V40H0Z"/><path stroke="#ce8a54" stroke-width="2" d="M0 8H80M12 8V18M28 8V17M68 8V18"/>
      <g fill="#8b563d"><circle cx="12" cy="22" r="6"/><circle cx="28" cy="22" r="8"/><rect x="0" y="42" width="80" height="12"/></g>
      <path d="M2 39H78" stroke="#bc7541" stroke-width="6"/><rect x="35" y="25" width="31" height="13" rx="5" fill="#52828a"/>
      <path d="M32 27H69M47 21H55" stroke="#2a5157" stroke-width="3"/>
      <path class="rs-steam" d="M46 17Q40 14 45 10T44 3M56 16Q62 12 56 7" stroke="#fff" stroke-width="3" fill="none"/>`,
    lounge: `<rect x="29" y="3" width="22" height="19" fill="#fcce77" stroke="#94503c" stroke-width="2"/>
      <path d="M40 0V12M23 12H57M23 12V20M57 12V20" stroke="#73412e" stroke-width="2"/>
      <circle cx="23" cy="20" r="4" fill="#fff39f"/><circle cx="57" cy="20" r="4" fill="#fff39f"/>
      <rect x="11" y="28" width="58" height="27" rx="9" fill="#9f3946"/><rect x="17" y="41" width="46" height="10" rx="4" fill="#e9806c"/>
      <path d="M14 34L26 31L30 42L18 45ZM64 34L53 31L49 42L60 45Z" fill="#ffcb7b"/>
      <path d="M8 39V53H71V39" fill="none" stroke="#793543" stroke-width="7"/>`,
    tank: `<rect x="6" y="5" width="68" height="48" rx="4" fill="#167999" stroke="#623723" stroke-width="5"/>
      <path d="M9 11Q24 8 40 11T71 11V7H9Z" fill="#93fffc"/>
      <path d="M8 46Q26 39 42 44T72 41V50H8Z" fill="#ffdb96"/>
      <path d="M16 44L11 22L20 34L23 16L24 44M58 43L55 30L62 37L68 21L65 44" fill="#67c979"/>
      <g class="rs-fish"><path d="M30 24Q41 13 52 24Q41 34 30 24L23 29V19Z" fill="#ffae44"/><circle cx="46" cy="23" r="1.6" fill="#542722"/></g>
      <g stroke="#ace5eb" fill="none"><circle cx="57" cy="19" r="3"/><circle cx="61" cy="13" r="2"/></g>`,
  };
  function interior(room) {
    return `<svg class="rs-decor" viewBox="0 0 80 68" aria-hidden="true" preserveAspectRatio="none">
      <path fill="#985837" d="M0 49H80V68H0Z"/><path stroke="#dc9861" stroke-width="2" d="M0 54H80M0 62H80M13 54L9 68M67 54L71 68"/>
      ${rooms[room.theme]}</svg>`;
  }
  const pin=`<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 2H20V6H18V12L21 15V17H8V15L11 12V6H9ZM14 17L15 23L16 17" fill="currentColor" transform="rotate(33 12 12)"/></svg>`;
  function inn(v,prev,rects) {
    const {root,api,ui,st,disabled}=v;
    const guests=api.guests;
    const list=st.rooms, count=list.filter(Boolean).length;
    const marked=ui.labels ||= Array(8).fill(0);
    let chosen=null;
    const badge=id=>{
      const g=guests.find(p=>p.id===id);
      return `<span class="rs-guest" data-dm-poke="${id}" data-token="${id}" style="--paper:${g.bg};--ring:${g.ring}">${api.portrait(id)}<small>${g.name}</small></span>`;
    };
    const roomButtons=api.rooms.map(r=>{
      const id=list[r.idx];
      return `<button type="button" class="rs-room" data-dm-room="${r.idx}" ${disabled?'disabled':''}>
        <span class="rs-plate"><b>${r.num}</b>${r.name}</span>
        ${interior(r)}${id?badge(id):''}<span class="rs-tack"></span>
      </button>`;
    }).join('');
    const lobby=guests.map(g=>{
      const idx=list.indexOf(g.id);
      return `<button type="button" data-dm-tray="${g.id}" ${disabled?'disabled':''}>
        ${idx<0?badge(g.id):`<span class="rs-outline">${api.portrait(g.id)}<small>${api.rooms[idx].num}</small></span>`}
      </button>`;
    }).join('');
    root.innerHTML=`<div class="mg-top-bar">
        <strong class="mk-level">入住 ${count} / 8</strong>
        <span class="rs-safe">點名 ${tag(st.maxRetries-st.retriesUsed,st.maxRetries)}</span>${api.tutBtnHtml()}
      </div>
      <div class="rs-house">
        <div class="rs-roof"><span>長按房間</span><b>？ 暫定</b><b>${pin} 確認</b></div>
        <div class="rs-floor">${roomButtons}</div>
      </div>
      <div class="rs-lobby">
        <div class="rs-ledge"><strong>候宿大廳</strong><button class="rs-plain" id="rs-erase" type="button">清除標記</button></div>
        <div class="rs-waiting">${lobby}</div>
      </div>
      <div class="rs-note" role="status"></div>
      <div class="rs-actions">
        <button class="rs-tool" id="mg-dm-clear" ${disabled||!count?'disabled':''}>↺ 清空房間</button>
        <button class="mg-key-amber" id="mg-dm-submit"></button>
      </div>`;
    const board=all(root,'[data-dm-room]'), rack=all(root,'[data-dm-tray]');
    const erase=find(root,'#rs-erase'), submit=find(root,'#mg-dm-submit');
    function refresh() {
      board.forEach((el,i)=>{
        const mark=marked[i], note=find(el,'.rs-tack');
        note.innerHTML=mark===1?'？':mark===2?pin:'';
        note.classList.toggle('pinned',mark===2);
        el.setAttribute('aria-label',[api.rooms[i].num,api.rooms[i].name,guests.find(g=>g.id===list[i])?.name||'空房',
          ['','暫定','已自行確認'][mark]].join(' '));
        el.classList.toggle('selected',!!chosen && chosen===list[i]);
        el.classList.toggle('available',!!chosen && !list[i]);
      });
      rack.forEach(el=>el.classList.toggle('selected',chosen===el.dataset.dmTray));
      erase.disabled=disabled || !marked.some(Boolean);
    }
    function select(id) {
      chosen=id;
      refresh();
      api.playSfx('pop');
    }
    function place(id,idx) {
      if(list[idx]!==id) v.send('place',{pokeId:id,roomIdx:idx});
    }
    function label(i) {
      marked[i]=(marked[i]+1)%3;
      refresh();
      api.instrumentTone(540,900,80);
    }
    function ring(success) {
      const step=105;
      board.forEach((room,i)=>{
        later(v,()=>{
          replay(room,'knock');
          api.instrumentTone(230+i*17,98,85,0,.08,'triangle');
        },reduce()?0:i*step);
      });
      later(v,()=>{
        replay(find(root,'.rs-house'),success?'welcome':'grumble');
        if(success) [440,554,659,880].forEach((hz,i)=>api.instrumentTone(hz,hz,330,i*80));
        else {
          api.instrumentTone(238,125,350,0,.065,'triangle');
          notice(v,'房間安排有誤，還能點名一次',true);
        }
      },reduce()?0:8*step);
    }
    const update=()=>api.bindCooldownButton(v.code,submit,v.solved?'全員入住':'敲門點名',disabled || count!==8);
    update();
    refresh();
    if (v.won)ring(true);
    if (disabled)return;
    if (prev && list.some((id,i)=>prev.rooms[i]!==id)) {
      for (const guest of all(root,'.rs-guest'))jump(guest,rects.get(guest.dataset.token),300,20);
      api.instrumentTone(370,590,120,0,.055,'triangle');
    }
    for (const [i,el] of board.entries()) {
      const id=list[i];
      gesture(v,el,{
        tap:()=>{
          if (chosen && chosen===id) v.send('remove',{roomIdx:i});
          else if (chosen) place(chosen,i);
          else if (id) select(id);
          else notice(v,'先選住客，或長按房間做記號');
        },
        hold:()=>label(i),source:find(el,'.rs-guest'),
        drop:id?{selector:'[data-dm-room],.rs-lobby',place:over=>{
          if (over.dataset.dmRoom!=null)place(id,Number(over.dataset.dmRoom));
          else v.send('remove',{roomIdx:i});
        }}:null
      });
      el.onkeydown=e=>{if (e.key.toLowerCase()==='m')label(i);};
    }
    for (const el of rack) {
      const id=el.dataset.dmTray;
      gesture(v,el,{
        tap:()=>select(chosen===id?null:id),source:find(root,`[data-dm-poke="${id}"]`),
        drop:{selector:'[data-dm-room]',place:over=>place(id,Number(over.dataset.dmRoom))}
      });
    }
    erase.onclick=()=>{marked.fill(0);refresh();};
    find(root,'#mg-dm-clear').onclick=()=>v.send('clear',{});
    submit.onclick=()=>{
      submit.disabled=true;
      later(v,update,1200);
      v.send('submit',{});
    };
    v.reject=fb=>{
      update();
      if (st.retriesUsed > (prev?.retriesUsed||0) && count===8) {
        submit.disabled=true;
        ring(false);
        later(v,update,950);
      } else notice(v,fb.text,true);
    };
  }
  return {render,dispose};
})();
