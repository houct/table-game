// MG68 • Moonlight Circus
window.MoonCircusUI = (() => {
  const animals = {
    hare: {fur:'#fff1cf', suit:'#bd365f',ears:'<g fill="#fff3dc"><ellipse cx="21" cy="17" rx="9" ry="18" transform="rotate(-12 21 17)"/><ellipse cx="51" cy="17" rx="9" ry="18" transform="rotate(12 51 17)"/></g><path stroke="#f29e9f" stroke-width="5" d="M19 8l4 16M53 8l-4 16"/>'},
    cat: {fur:'#f5f7ff',suit:'#368aba',ears:'<path fill="#f5f7ff" d="M10 41L9 7L33 23H41L62 7L61 40Z"/><path fill="#ec939c" d="M14 16L24 24L15 29ZM58 16L48 24L57 29Z"/>',
      face:'<path stroke="#765453" stroke-width="1.8" d="M20 45L4 42M20 49L5 51M52 45L68 42M52 49L67 51"/><path fill="#b4b9d6" d="M27 21L31 28L34 20L39 29L43 21Z"/>'},
    fox:{fur:'#f48538',suit:'#176a62',ears:'<path fill="#ed7635" d="M12 40L2 4L36 23L70 4L60 40Z"/><path fill="#552835" d="M6 11L14 29L23 21ZM66 11L58 29L49 21Z"/>',
      face:'<path fill="#fff0ca" d="M8 39Q27 42 36 48Q45 42 64 39Q60 62 36 62Q12 62 8 39"/>'},
    monkey:{fur:'#a75a39',suit:'#8847aa',ears:'<g fill="#92452e" stroke="#ffcd85" stroke-width="4"><circle cx="11" cy="37" r="10"/><circle cx="61" cy="37" r="10"/></g><path d="M25 21Q40 -2 50 18Q43 12 41 23" fill="#c26e38"/>',
      face:'<path fill="#ffdc9e" d="M36 33C16 13 3 49 27 55Q36 61 45 55C69 49 56 13 36 33"/>'},
    bear:{fur:'#bc7345',suit:'#286183',ears:'<g fill="#653231" stroke="#ba7545" stroke-width="5"><circle cx="16" cy="22" r="10"/><circle cx="56" cy="22" r="10"/></g>',
      face:'<ellipse cx="36" cy="48" rx="13" ry="10" fill="#ffe0a4"/><path fill="#bb3752" d="M23 17H49V21H23ZM28 16L27 5H45L44 16Z"/><path stroke="#ffcc5b" stroke-width="3" d="M28 13H44"/>'},
    elephant:{fur:'#9ab2ce',suit:'#b54147',ears:'<g fill="#c98e9c" stroke="#899bbf" stroke-width="5"><ellipse cx="12" cy="38" rx="10" ry="18"/><ellipse cx="60" cy="38" rx="10" ry="18"/></g>',
      face:'<path fill="#f6c64e" d="M24 22L36 33L48 22Q36 17 24 22"/><path d="M29 43Q32 66 45 62Q55 59 48 50Q46 58 41 54L42 43" fill="#91a9c7" stroke="#50698a" stroke-width="2"/>'},
  };
  function actorSvg(actor) {
    const {fur,suit,ears,face=''}=animals[actor.id];
    return `<svg class="mc-actor" viewBox="-3 -3 78 96" aria-hidden="true">
      <ellipse cx="36" cy="87" rx="26" ry="4" fill="#1c0c2299"/>
      <path fill="${suit}" stroke="#442037" stroke-width="2" d="M19 81L21 59L11 70L6 63Q36 37 66 63L61 70L51 59L53 81Z"/>
      <path stroke="#432636" stroke-linecap="round" stroke-width="8" d="M27 81L23 85M45 81L49 85"/>
      <path fill="#f7c356" d="M14 55L36 61L58 55L48 69L36 62L24 69Z"/>
      ${ears}
      <ellipse cx="36" cy="39" rx="26" ry="21" fill="${fur}"/>
      ${face}
      <g fill="#2d1930"><ellipse cx="24" cy="38" rx="3" ry="4.4"/><ellipse cx="48" cy="38" rx="3" ry="4.4"/></g>
      <path stroke="white" stroke-width="2" d="M24 36h1M48 36h1"/>
      ${actor.id==='elephant'?'':'<path d="M32 45Q36 42 40 45L36 49Z" fill="#49232d"/><path d="M31 51Q36 55 41 51" stroke="#542937" stroke-width="1.6" fill="none"/>'}
      <path stroke="#ea7667" stroke-linecap="round" stroke-width="3.5" opacity=".6" d="M17 45H21M51 45H55"/>
      <circle cx="36" cy="73" r="11.5" fill="#fff2bd" stroke="#bd7d2c" stroke-width="2"/>
      <text x="36" y="80" text-anchor="middle" font-size="20" font-weight="900" fill="#391931">${actor.weight}</text>
    </svg>`;
  }

  function scenery() {
    const stars = Array.from({length:31},(_,i)=>{
      const x=35+(i*73)%350, y=34+(i*47)%137, r=1.2+(i%4);
      return `<path transform="translate(${x} ${y}) scale(${r/5})" fill="#fff4b5" opacity="${.32+i%5*.13}" d="M0 -7L1 -1L6 0L1 1L0 7L-1 1L-6 0L-1 -1Z"/>`;
    }).join('');
    const drape = `<path d="M0 0H117Q63 33 16 105L30 151L0 178Z" fill="#71213a"/>
      <path d="M0 0H69Q17 45 14 98L24 141L4 156Q-1 110 5 95Q12 44 0 0" fill="#c84350"/>
      <path d="M19 4L6 89Q32 13 84 0M16 104L14 152L24 146Z" fill="#481629"/>
      <path d="M4 97L20 91M0 103L19 97" stroke="#efbc65" stroke-width="4"/>
      <path d="M0 0H210Q135 81 0 19Z" fill="#85253c"/>
      <path d="M0 0Q109 45 210 0M29 2Q117 29 187 0" stroke="#c64652" stroke-width="9" fill="none"/>
      <path d="M0 20Q130 84 210 0" fill="none" stroke="#f0b85f" stroke-width="3"/>
      <path d="M99 48V64M148 42V72M65 42V77" stroke="#cba357" stroke-width="1.5"/>
      <path d="M99 59l3 6 6 1-5 4 1 6-5-3-5 3 1-6-5-4 6-1Z M148 66l3 7 7 1-5 4 1 7-6-3-6 3 1-7-5-4 7-1Z M65 72l5 8-5 9-5-9Z" fill="#f6c65b"/>`;
    return `<svg class="mc-tent" viewBox="0 0 420 332" aria-hidden="true">
      ${stars}
      <path d="M218 25A35 35 0 1 0 246 70A31 31 0 0 1 218 25" fill="#ffe9a2" class="mc-moon"/>
      <path d="M231 39L234 49L244 52L234 55L231 65L228 55L218 52L228 49Z" fill="#fff3af"/>
      <g class="mc-lights"><path fill="#ffd475" d="M34 1L87 0L355 278H131Z"/><path fill="#c3edff" d="M386 1H333L65 278H289Z"/></g>
      ${drape}<g transform="translate(420 0) scale(-1 1)">${drape}</g>
      <ellipse cx="210" cy="313" rx="186" ry="17" fill="#190e1e"/>
      <ellipse cx="210" cy="304" rx="149" ry="12" fill="#5c2944" stroke="#b17944" stroke-width="2"/>
      <path d="M210 211L173 296H247Z" fill="#ad3244" stroke="#f5cb75" stroke-width="4"/>
      <path d="M210 237L195 294H225Z" fill="#4e1b32"/>
      <path d="M161 295H259L269 307H151Z" fill="#d69745" stroke="#f6d687" stroke-width="2"/>
      <path d="M181 291L210 216L239 291" fill="none" stroke="#fce1a9" stroke-width="2"/>
    </svg>`;
  }
  const views = new WeakMap();
  function render(container,card,st,isOwner,isSolved,onAction,{playSfx,tutBtnHtml,esc,bindDragAndTap}) {
    const prev=views.get(container);
    const locked=!isOwner || isSolved || st.completed;
    const same=prev && prev.root===container.firstElementChild && prev.code===card.code && prev.state.floorIdx===st.floorIdx;
    // Socket broadcasts and the action's acknowledgement can arrive in either order.
    if (same && prev.state.revision===st.revision && prev.locked===locked &&
        prev.state.seats.every((id,i)=>id===st.seats[i])) {
      prev.onAction=onAction;
      return;
    }
    const cast=new Map(st.cast.map(a=>[a.id,a]));
    const {seats,arms,stageClear,result}=st;
    const running=st.startedAt!==null;
    const editable=!locked && !running && !stageClear;
    const count=seats.filter(Boolean).length;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seatName=i=>(arms[i]<0?'左':'右')+Math.abs(arms[i]);
    const moment=props=>seats.reduce((total,id,i)=>!id?total:total+arms[i]*(cast.get(id).weight+(props[id]||0)),0);
    const balanced=count===seats.length && moment({})===0;
    const program=['六位演員同台，保持水平三秒','第 2 秒　星兔、小猴接球','第 2 秒　紅狐、小猴接球　·　第 3 秒　星兔、灰象接球'][st.floorIdx];
    const root=document.createElement('section');
    root.className='mg-apparatus mc-game';
    const view={root,state:st,code:card.code,onAction,locked,
      angle:same?prev.angle:0, speed:same?prev.speed:0};
    views.set(container,view);
    const slots=seats.map((id,i)=>{
      const a=cast.get(id);
      const style='left:'+(50+arms[i]*14.25)+'%';
      return `<span class="mc-distance" style="${style}">${Math.abs(arms[i])}</span>
        <button data-mc-slot="${i}" data-mc-drop="${i}" style="${style}" class="mc-seat ${id?'':'vacant'}"
          aria-label="${seatName(i)}，${a?a.name+' 重量'+a.weight:'空位'}" ${editable?'':'disabled'}>
          ${a?actorSvg(a):'<i>＋</i>'}<span class="mc-ball" hidden></span>
        </button>`;
    }).join('');
    const castRow=st.cast.map(a=>{
      const pos=seats.indexOf(a.id);
      return `<button class="mc-card ${pos<0?'':'onstage'}" data-mc-actor="${a.id}" aria-label="${a.name}，重量 ${a.weight}，${pos<0?'候場':seatName(pos)}" ${editable?'':'disabled'}>
        ${actorSvg(a)}<b>${a.name}</b><span>${pos<0?'候場':seatName(pos)}</span></button>`;
    }).join('');
    const next=stageClear?'nextFloor':'perform';
    root.innerHTML=`
      <div class="mg-top-bar"><strong>第${'一二三'[st.floorIdx]}幕　${esc(st.floorTitle)}</strong>
        <button data-mc-clear class="mg-tut-pill-btn" ${editable&&count?'':'disabled'}>全退場</button>${tutBtnHtml()}</div>
      <div class="mc-program">${program}</div>
      <div class="mc-scene">
        ${scenery()}
        <div class="mc-beam">
          <div class="mc-plank"></div>${slots}
        </div>
        <div class="mc-axle">✦</div>
      </div>
      <div class="mc-reading"><span>登台 ${count}/6</span><b data-mc-tilt></b><div class="mk-level-gauge" aria-hidden="true"><i></i></div>
        <span class="mc-time"><i></i><i></i><i></i><span data-mc-seconds></span></span></div>
      <div class="mc-tray" data-mc-drop="-1">${castRow}</div>
      <div class="mc-note" role="status"></div>
      <div class="mc-actions">
        <button class="mg-key-ghost" data-mc-remove disabled>退場</button>
        <button class="mg-key-amber" data-mc-play ${!locked&&!running&&(balanced||stageClear)?'':'disabled'}>
          ${st.completed?'謝幕完成':stageClear?'下一幕 · '+esc(stageClear.nextFloorTitle):running?'演出中…':result?'再次演出':'開始演出'}</button>
      </div>`;
    container.replaceChildren(root);
    const $=sel=>root.querySelector(sel);
    const beam=$('.mc-beam'), note=$('.mc-note'), tilt=$('[data-mc-tilt]'), remove=$('[data-mc-remove]');
    const lights=[...root.querySelectorAll('.mc-time i')];
    const slotsUI=[...root.querySelectorAll('[data-mc-slot]')];
    const cards=[...root.querySelectorAll('[data-mc-actor]')];
    const active=()=>root.isConnected && views.get(container)===view;
    const sound=key=>{ if (root.getClientRects().length) playSfx(key); };
    let selected=null, pending=false;
    function send(action,payload={}) {
      if (!active() || pending || locked) return;
      pending=true;
      view.onAction(action,{...payload,floorIdx:st.floorIdx,revision:st.revision});
      setTimeout(()=>{pending=false;},1300);
    }
    function instruction() {
      if (selected) {
        const a=cast.get(selected);
        return a.name+' · 重量 '+a.weight+'　點台上位置'+(seats.includes(selected)?'交換，或按退場':'登台');
      }
      if (result) return result.message;
      if (count===0) return '胸章是重量　·　選演員 → 選站位';
      if (count<6) return '台邊數字是距離　·　越遠壓得越重';
      return balanced?'開場水平，請核對團長手記再演出。':'點兩位演員換位　·　左右各算重量 × 距離的總和';
    }
    function select(id) {
      selected=id;
      cards.forEach(b=>b.setAttribute('aria-pressed',String(id===b.dataset.mcActor)));
      slotsUI.forEach((b,i)=>b.classList.toggle('picked',!!id&&seats[i]===id));
      remove.disabled=!id || !seats.includes(id);
      note.textContent=instruction();
      sound('pop');
    }
    function move(id,seat) {
      if (!id || seats.indexOf(id)===seat) return select(null);
      send('place',{actor:id,seat});
    }
    function tapSeat(i) {
      if (selected) move(selected,i);
      else if (seats[i]) select(seats[i]);
      else note.textContent='先點選下方一位演員，再選登台的位置。';
    }
    function bindActor(button,id,tap) {
      bindDragAndTap(button,{
        dragButton:true,dropSelector:'[data-mc-drop]',dropRoot:root,dropSlop:1,
        onTap:tap,onDrop:zone=>{
          view.landing=id;
          move(id,Number(zone.dataset.mcDrop));
          view.landing=null;
        },
      });
      button.onclick=e=>{if (!e.detail) tap();};
    }
    if (editable) {
      cards.forEach(b=>{
        const id=b.dataset.mcActor;
        bindActor(b,id,()=>select(selected===id?null:id));
      });
      slotsUI.forEach((b,i)=>{
        if (seats[i]) bindActor(b,seats[i],()=>tapSeat(i));
        else b.onclick=()=>tapSeat(i);
      });
      remove.onclick=()=>move(selected,-1);
      $('[data-mc-clear]').onclick=()=>send('reset');
    }
    $('[data-mc-play]').onclick=()=>send(next);
    note.textContent=instruction();

    const start=performance.now()-(st.elapsed||0);
    let lastTime=performance.now(), shownBeat=-1, failedAt=null, target=0, frequency=17, retryAt=0;
    function showBall(btn,extra) {
      const ball=btn.querySelector('.mc-ball');
      if (!ball.hidden) return;
      ball.textContent='+'+extra;
      ball.hidden=false;
      ball.classList.toggle('heavy',extra>1);
    }
    function setLoad(props) {
      const load=moment(props);
      target=11.5*Math.tanh(load/13);
      const inertia=seats.reduce((sum,id,i)=>id?sum+(cast.get(id).weight+(props[id]||0))*arms[i]**2:sum,0);
      frequency=19/Math.sqrt(1+inertia/190);
      root.style.setProperty('--balance', (50+target*4)+'%');
      tilt.textContent=!count?'等候登台':load===0?'舞台水平':load<0?'↙ 左側下沉':'右側下沉 ↘';
      tilt.classList.toggle('level',!!count && !load);
      slotsUI.forEach((btn,i)=>{
        if (props[seats[i]]) showBall(btn,props[seats[i]]);
      });
      return load;
    }
    function setBeat(beat,elapsed) {
      const props={};
      for (const event of st.events) {
        if (event.at>elapsed) break;
        Object.assign(props,event.balls);
        if (moment(props)!==0) {failedAt=event.at; break;}
      }
      const load=setLoad(props);
      const seconds=failedAt===null?beat:failedAt/1000;
      lights.forEach((lamp,i)=>{
        lamp.classList.toggle('lit',i<seconds);
        lamp.classList.toggle('miss',failedAt!==null && i===seconds);
      });
      $('[data-mc-seconds]').textContent=seconds+'/3 秒';
      if (running) {
        note.textContent=failedAt!==null?'接球後失衡！留意下沉的一側。':beat?'接得好，保持平衡！':'聚光燈亮起，穩住舞台…';
        if (shownBeat!==-1 && failedAt===null && beat<3) sound('circus-beat');
        if (shownBeat!==-1 && load && !root.classList.contains('mc-miss')) sound('wrong');
      }
      root.classList.toggle('mc-miss',failedAt!==null);
      shownBeat=beat;
    }
    // Release the balls just before each cue. The impact and the change of
    // torque coincide. Saved results show the props already held in place.
    const drops=st.events.slice();
    function dropDue(elapsed) {
      if (reduced || failedAt!==null) return;
      while (drops.length && drops[0].at-elapsed<=260) {
        const event=drops.shift();
        const toImpact=event.at-elapsed;
        if (toImpact<=0) continue;
        for (const [id,extra] of Object.entries(event.balls)) {
          const btn=slotsUI[seats.indexOf(id)];
          showBall(btn,extra);
          btn.querySelector('.mc-ball').animate([
            {transform:'translateY(-160px)',easing:'ease-in'},
            {transform:'none',offset:toImpact/(toImpact+140)},
            {transform:'translateY(-7px)',offset:(toImpact+60)/(toImpact+140)},
            {transform:'none'},
          ],toImpact+140);
        }
      }
    }
    function draw(now) {
      if (!active()) return;
      if (running) {
        const elapsed=now-start-st.settle;
        const beat=Math.floor(Math.max(0,Math.min(elapsed,st.duration))/1000);
        if (beat!==shownBeat) setBeat(beat,elapsed);
        dropDue(elapsed);
        root.style.setProperty('--mc-progress',100*Math.max(0,Math.min(1,(failedAt??elapsed)/st.duration))+'%');
        if (elapsed>=st.duration+60 && now>=retryAt && isOwner) {
          retryAt=now+3500;
          send('finishShow');
        }
      }
      // Exact underdamped oscillator about the loaded beam's equilibrium.
      // Carry angular velocity across changes so rapid swaps stay continuous.
      const dt=Math.min(.3,Math.max(0,now-lastTime)/1000);
      lastTime=now;
      const damping=.55*frequency, w=Math.sqrt(frequency**2-damping**2);
      const error=view.angle-target, v=view.speed;
      const decay=Math.exp(-damping*dt), sin=Math.sin(w*dt), cos=Math.cos(w*dt);
      view.angle=target+decay*(error*cos+(v+damping*error)/w*sin);
      view.speed=decay*(v*cos-(damping*v+frequency**2*error)/w*sin);
      const still=reduced || (Math.abs(view.angle-target)<.015 && Math.abs(view.speed)<.18);
      if (still) { view.angle=target; view.speed=0; }
      beam.style.setProperty('--angle',view.angle+'deg');
      if (!still || running) requestAnimationFrame(draw);
    }
    if (running || result?.passed) root.classList.add('mc-on');
    if (result?.passed && same && prev.state.startedAt!==null) root.classList.add('mc-bravo');
    if (!running) {
      const elapsed=result?result.at:0;
      setBeat(elapsed/1000,elapsed);
      root.style.setProperty('--mc-progress',100*elapsed/st.duration+'%');
    }
    draw(performance.now());
    if (same && prev.state.revision+1===st.revision) {
      if (running) sound('circus-start');
      else if (result?.passed) sound('circus-bravo');
      else if (result && result.at===st.duration) sound('error');
      else if (!result && seats.some((id,i)=>id!==prev.state.seats[i])) {
        sound('step');
        if (balanced) sound('scale-settle');
        if (!reduced) {
          slotsUI.forEach((slot,i)=>{
            const id=seats[i];
            if (!id || id===prev.state.seats[i]) return;
            if (prev.landing===id) {
              slot.querySelector('svg').animate([{transform:'translateY(-7px)'},{transform:'none'}],
                {duration:130,easing:'ease-out'});
              return;
            }
            const from=prev.state.seats.indexOf(id);
            const origin=(from<0?cards.find(b=>b.dataset.mcActor===id):slotsUI[from]).getBoundingClientRect();
            const dest=slot.getBoundingClientRect();
            const dx=origin.left+origin.width/2-dest.left-dest.width/2, dy=origin.top+origin.height/2-dest.top-dest.height/2;
            slot.querySelector('svg').animate([
              {transform:'translate('+dx+'px,'+dy+'px) scale(.8)'},
              {transform:'translate('+dx/2+'px,'+(dy/2-30)+'px)'},
              {transform:'none'},
            ],{duration:260,easing:'ease-out'});
          });
        }
      }
    }
  }
  return {render,dispose:container=>views.delete(container)};
})();
