// The shared board is drawn from the last accepted or locally projected move.
// Keep camera positions and selected handles out of the room state.
window.FieldGames=(()=>{
  const xy=p=>[p%6*100+50,Math.floor(p/6)*100+50];
  const at=p=>'translate('+xy(p).join(' ')+')';
  const arrow={up:'↑',right:'→',down:'↓',left:'←'};
  const direction={up:'上',right:'右',down:'下',left:'左'};
  const motion=(el,frames,duration=260)=>{
    if(el&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate(frames,{duration,easing:'cubic-bezier(.2,.72,.32,1)'});
  };
  function movePiece(el,from,to){
    if(from===to)return;
    const [x,y]=xy(from), [u,v]=xy(to);
    motion(el,[{transform:`translate(${x-u}px,${y-v}px)`},{transform:'none'}],185);
  }
  function tiles(st,paint){
    return st.map.join('').split('').map((c,p)=>`<g transform="${at(p)}">${paint(c,p)}</g>`).join('');
  }
  const star='<path d="M0 -19 Q3 -3 16 0 Q3 3 0 19 Q-3 3 -16 0 Q-3 -3 0 -19" fill="#fff4bf"/>';
  const sun=`<g fill="#ffdb74" stroke="#ffef99" stroke-width="3">
    <circle r="16"/><path d="M0-32V-22M0 22V32M-32 0H-22M22 0H32M-23-23L-16-16M16 16L23 23M23-23L16-16M-16 16L-23 23" stroke-width="5" stroke-linecap="round"/></g>`;
  function sofa(st){
    const [a,b]=st.ends;
    const angle=b-a===2?0:b-a===-2?180:b>a?90:-90;
    const vertical=Math.abs(st.goal[1]-st.goal[0])===12;
    return `<defs>
      <pattern id="oak" width="200" height="100" patternUnits="userSpaceOnUse">
       <rect width="200" height="100" fill="#b77c50"/><path d="M0 25H140M80 75H200" stroke="#efc08b" stroke-width="47" opacity=".22"/>
       <path d="M0 1H200M0 50H200M140 0V50M80 50V100" stroke="#6a392d" fill="none" opacity=".5" stroke-width="3"/>
       <path d="M5 15Q28 11 106 17M66 34L125 36M93 64Q140 69 191 61M4 79H65M110 88L174 86" fill="none" stroke="#804028" opacity=".35" stroke-width="2"/>
      </pattern>
      <linearGradient id="velvet" x2="0" y2="1"><stop stop-color="#94eee0"/><stop offset=".2" stop-color="#47bfae"/><stop offset=".8" stop-color="#188579"/><stop offset="1" stop-color="#075a53"/></linearGradient>
      <linearGradient id="crate" x2="0" y2="1"><stop stop-color="#80523d"/><stop offset="1" stop-color="#492c29"/></linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#oak)"/>
    ${tiles(st,(c,p)=>c==='.'?`<rect x="-49" y="-49" width="98" height="98" rx="6" fill="${p%2?'#ffeab012':'#57290c09'}" stroke="#6b38264d" stroke-width="2"/><circle r="3" fill="#ffdda3"/>`:
      `<rect x="-50" y="-50" width="100" height="100" fill="#382326"/>
      <rect x="-46" y="-48" width="92" height="86" rx="7" fill="url(#crate)" stroke="#9b6951" stroke-width="4"/>
      <path d="M-38-40L38 30M-38 30L38-40" stroke="#402223" stroke-width="19"/><path d="M-38-42L38 28M-38 28L38-42" stroke="#a7744b" stroke-width="13"/>
      ${[-36,36].map(x=>[-39,28].map(y=>`<circle cx="${x}" cy="${y}" r="4" fill="#e3b679"/>`).join('')).join('')}`)}
    <g transform="${at((st.goal[0]+st.goal[1])/2)} rotate(${vertical?90:0})">
      <rect x="-147" y="-47" width="294" height="94" fill="#663810b8" rx="18"/>
      <rect x="-142" y="-42" width="284" height="84" fill="#ffd82c45" stroke="#fff093" stroke-width="6" stroke-dasharray="14 8" rx="15"/>
      ${[-100,0,100].map(x=>`<g transform="translate(${x} 0)">${star}</g>`).join('')}
    </g>
    <g class="fg-sofa"><g transform="${at((a+b)/2)} rotate(${angle})">
      <rect x="-147" y="-39" width="294" height="91" rx="23" fill="#38211f" opacity=".68"/>
      <rect x="-145" y="-44" width="290" height="88" rx="20" fill="#074d4c" stroke="#062f32" stroke-width="5"/>
      ${[-78,0,78].map(x=>`<g transform="translate(${x} 4)">
        <rect x="-38" y="-34" width="76" height="68" rx="12" fill="url(#velvet)" stroke="#0e605e" stroke-width="2"/>
        <path d="M-30 21Q-35 29-20 29H20Q34 29 31 18" fill="none" stroke="#6ed9c8" stroke-dasharray="4 3" stroke-width="2"/>
        <path d="M-18-14L18 14M18-14L-18 14" stroke="#207565" stroke-width="3" opacity=".55"/>
        <circle r="6" fill="#116961"/><circle r="3" cy="2" fill="#7ad2b7"/>
      </g>`).join('')}
      <rect x="-133" y="-44" width="266" height="23" rx="11" fill="url(#velvet)" stroke="#115048" stroke-width="2"/>
      ${[-128,128].map(x=>`<rect x="${x-16}" y="-42" width="32" height="80" rx="13" fill="url(#velvet)" stroke="#104a4a" stroke-width="3"/>`).join('')}
      ${[-100,100].map((x,i)=>`<g transform="translate(${x} 0)" data-handle="${i}">
        <circle r="35" class="fg-ring" stroke="#fff19b" stroke-width="6" fill="none"/>
        <rect x="-23" y="-23" width="46" height="46" rx="11" transform="rotate(${i?10:-10})" fill="${i?'#3266b8':'#c84340'}" stroke="#ffebc2" stroke-width="3"/>
        ${i?'<path d="M0-16L14 0 0 16-14 0Z" fill="#ecf5ff"/>':'<circle r="12" fill="#fff1d2"/>'}
      </g>`).join('')}
    </g></g>`;
  }

  const fox=`<ellipse cy="31" rx="39" ry="12" fill="#15233877"/>
    <path d="M5 22 Q45 33 43-11 Q20-6 5 22" fill="#ef8027" stroke="#522a31" stroke-width="4"/>
    <path d="M41-7L37 11 28 0" fill="#fff3d0"/>
    <ellipse cy="21" rx="22" ry="18" fill="#eb7933" stroke="#522a31" stroke-width="4"/>
    <path d="M-31-8L-33-42-11-27Q0-31 11-27L32-42 30-8 37 4Q0 42-37 4Z" fill="#ff943d" stroke="#562d33" stroke-linejoin="round" stroke-width="4"/>
    <path d="M-27-32L-26-17-17-24M27-32L26-17 17-24" fill="#813c40"/>
    <path d="M-33 3Q-16-4 0 10Q16-4 33 3Q0 38-33 3" fill="#fff5d8"/>
    <path d="M-18-8V-2M18-8V-2M-3 8H3" stroke="#301929" stroke-width="7" stroke-linecap="round"/>
    <path d="M-20 19L-3 25 19 18 16 27-3 32-18 28Z" fill="#e94746"/>`;
  function trail(st){
    const rim={up:[300,0],down:[300,600],left:[0,300],right:[600,300]}[st.sun];
    return `<defs>
      <radialGradient id="chasm"><stop stop-color="#374977"/><stop offset="1" stop-color="#0f1c39"/></radialGradient>
      <linearGradient id="meadow" x2=".28" y2="1"><stop stop-color="#b2da7f"/><stop offset="1" stop-color="#529d75"/></linearGradient>
      <linearGradient id="pillar"><stop stop-color="#778394"/><stop offset=".33" stop-color="#e8e3cc"/><stop offset=".64" stop-color="#a3aeb0"/><stop offset="1" stop-color="#455276"/></linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#chasm)"/>
    ${tiles(st,(c,p)=>c==='~'?`<g opacity=".45"><circle cx="${p*19%80-40}" cy="${p*13%70-35}" r="2.6" fill="#bdefff"/><path d="M-21 14H2M-7 22H18" stroke="#89b4e5" stroke-linecap="round" stroke-width="4" opacity=".5"/></g>`:
      `<rect x="-49" y="-44" width="98" height="101" rx="14" fill="#143e4b"/>
      <rect x="-49" y="-49" width="98" height="94" rx="14" fill="url(#meadow)" stroke="#417967" stroke-width="3"/>
      <path d="M-39-22Q-40-40-22-40H22" stroke="#ddf7a5" fill="none" stroke-width="4"/>
      <path d="M18 21L26 30 30 17M26 30L38 24" stroke="#32705c" stroke-width="4" fill="none"/>
      ${p%3===0?'<circle cx="-30" cy="23" r="5" fill="#ffea93"/><circle cx="-18" cy="17" r="3" fill="#fff7cb"/>':''}`)}
    ${st.shade.map(p=>`<g data-shade="${p}" transform="${at(p)}"><rect x="-47" y="-47" width="94" height="94" rx="13" fill="#292050" fill-opacity=".84" stroke="#ae9fff" stroke-width="5"/>
      <path d="M0-37L37 0 0 37-37 0Z" stroke="#a696ff" stroke-width="3" fill="#694fb1"/><g transform="scale(.76)">${star}</g></g>`).join('')}
    <g transform="${at(st.exit)}"><path d="M-32 32V-4a32 32 0 0 1 64 0V32Z" stroke="#805031" fill="#4d3d59" stroke-width="14"/>
     <path d="M-32 32V-4a32 32 0 0 1 64 0V32Z" stroke="#ffe284" stroke-width="7" fill="none"/>${star}
     <path d="M-38 34H38" stroke="#f7d490" stroke-width="9"/></g>
    ${st.pillars.map((p,i)=>`<g data-pillar="${i}"><g transform="${at(p)}">
      <ellipse cy="31" rx="40" ry="14" fill="#19374c95"/>
      ${Array.from({length:st.heights[i]},(_,j)=>`<g transform="translate(0 ${6-j*32})">
        <path d="M-31-18V19L-15 30H15L31 19V-18Z" fill="url(#pillar)" stroke="#2e4058" stroke-width="4"/>
        <path d="M-26 10L-14 17H14L26 10" stroke="#74653c" stroke-width="8" fill="none"/>
        <path d="M-26 10L-14 17H14L26 10" stroke="#ffe183" stroke-width="4" fill="none"/>
        <path d="M-31-18L-16-31H16L31-18 14-7H-14Z" fill="#fff4d0" stroke="#394365" stroke-width="4"/>
      </g>`).join('')}
    </g></g>`).join('')}
    <g class="fg-fox"><g transform="${at(st.pos)}">${fox}</g></g>
    <g transform="translate(${rim.join(' ')}) scale(.7)" class="fg-sun">
      <circle r="36" fill="#283555" stroke="#ffd189" stroke-width="3"/>${sun}</g>`;
  }

  function animateMove(root,st,prev){
    if(st.type==='moving-day'){
      const el=root.querySelector('.fg-sofa');
      const pivot=st.ends.findIndex((p,i)=>prev.ends[i]===p);
      if(pivot===-1) movePiece(el,prev.ends[0],st.ends[0]);
      else {
        const [x,y]=xy(st.ends[pivot]),[u,v]=xy(prev.ends[1-pivot]),[s,t]=xy(st.ends[1-pivot]);
        const sign=Math.sign((u-x)*(t-y)-(v-y)*(s-x));
        if(!sign)return;
        el.style.transformOrigin=`${x}px ${y}px`;
        motion(el,[{transform:`rotate(${-sign*90}deg)`},{transform:'rotate(0deg)'}],350);
      }
    }else{
      movePiece(root.querySelector('.fg-fox'),prev.pos,st.pos);
      st.pillars.forEach((p,i)=>movePiece(root.querySelector(`[data-pillar="${i}"]`),prev.pillars[i],p));
      root.querySelectorAll('[data-shade]').forEach(el=>{
        if(!prev.shade.includes(+el.dataset.shade))motion(el,[{opacity:0},{opacity:1}],350);
      });
    }
  }
  function duo({st,a,role,disabled,send,changed,playSfx,previous,helpers,ui}){
    const room=st.type==='moving-day', pivot=room&&!a;
    const core=room?'✥':a?`<svg viewBox="-50 -50 100 100">${fox}</svg>`:`<svg viewBox="-38 -38 76 76">${sun}</svg>`;
    if(ui.pivotFloor!==st.floorIdx){ui.end=0;ui.pivotFloor=st.floorIdx;}
    const pad=()=>CoopBoards.pad(core,(k,svg)=>`<button class="ex-btn ${!a&&st.sun===k?'on':''}" data-dir="${k}" aria-label="${a?'往':'太陽在'}${direction[k]}" ${disabled}>${svg}</button>`);
    const grips=()=>st.ends.map((p,i)=>{
      const [x,y]=xy(p);
      return `<button class="fg-grip" style="left:${x/6}%;top:${y/6}%" data-end="${i}" aria-label="${i?'菱形':'圓點'}端" ${disabled}></button>`;
    }).join('');
    const icon=room?'▭':'✦';
    const help=room?'移進金框':'踩影子進光門';
    const buttons=pivot?`<div class="fg-controls">
      <span>① 選支點</span><span>② 轉向</span>
      <div><button data-end="0" class="ex-btn" ${disabled}>● 圓</button><button data-end="1" class="ex-btn" ${disabled}>◆ 菱</button></div>
      <div><button data-turn="-1" class="ex-btn" aria-label="逆時針" ${disabled}>↶</button><button data-turn="1" class="ex-btn" aria-label="順時針" ${disabled}>↷</button></div>
      <small>轉彎要空出 3 × 3 格</small></div>`:
      pad()+(a?`<div class="fg-caption"><b>${icon} ${help}</b><span>${room?'滑動平移':'滑動走路'}</span><span>${room?'請領班轉彎':'頂住石柱推'}</span></div>`:
      `<div class="fg-altitude"><b>太陽方位 ${arrow[st.sun]}</b>${['高日','低日'].map((l,i)=>
        `<button class="ex-btn" data-low="${i}" aria-pressed="${st.low===!!i}" ${disabled}>${l}<i>${i?'▰▰':'▰'}</i></button>`).join('')}</div>`);
    return {
      body:`<div class="fg-field">
        <svg class="fg-map" viewBox="0 0 600 600" role="img" aria-label="${help}">${room?sofa(st):trail(st)}</svg>
        ${pivot?grips():''}<span class="fg-hint" role="status"></span></div>`,
      foot:buttons,
      bind(root){
        const field=root.querySelector('.fg-field');
        if(changed && !previous.resetBy && !st.resetBy){
          animateMove(root,st,previous);
          if(!st.stageClear&&!st.completed)playSfx(a||room?'step':'pop');
        }
        const select=end=>{
          ui.end=end;
          for(const el of root.querySelectorAll('[data-end]'))el.setAttribute('aria-pressed',+el.dataset.end===end);
          for(const el of root.querySelectorAll('[data-handle]'))el.classList.toggle('is-pivot',+el.dataset.handle===end);
        };
        if(pivot)select(ui.end);
        if(disabled)return;
        let timer;
        function propose(op,data){
          const check=room?FieldRules.moving:FieldRules.trail;
          const result=check(structuredClone(st),op,{role,revision:st.revision,...data});
          if(!result.error)return send(op,data);
          playSfx('cb-stop');
          const hint=field.querySelector('.fg-hint');
          hint.textContent=result.error;
          clearTimeout(timer);
          timer=setTimeout(()=>hint.textContent='',1700);
          const piece=field.querySelector(room?'.fg-sofa':'.fg-fox');
          motion(piece,[0,-8,6,-3,0].map(d=>({transform:`translateX(${d}px)`})),330);
        }
        if(pivot){
          root.querySelectorAll('[data-end]').forEach(el=>el.onclick=()=>{select(+el.dataset.end);playSfx('pop');});
          const turn=dir=>propose('turn',{end:ui.end,turn:dir});
          root.querySelectorAll('[data-turn]').forEach(el=>el.onclick=()=>turn(+el.dataset.turn));
          helpers.bindKeys(root,e=>{
          if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
            e.preventDefault();
            if(e.key==='ArrowLeft'||e.key==='ArrowRight')turn(e.key==='ArrowLeft'?-1:1);
            else select(1-ui.end);
          });
          return;
        }
        function move(dir){
          if(a)return propose(room?'move':'walk',{dir});
          if(dir!==st.sun)propose('sun',{dir,low:st.low});
        }
        root.querySelectorAll('[data-dir]').forEach(el=>el.onclick=()=>move(el.dataset.dir));
        root.querySelectorAll('[data-low]').forEach(el=>el.onclick=()=>{
          const low=el.dataset.low==='1';
          if(st.low!==low)propose('sun',{dir:st.sun,low});
        });
        CoopBoards.bindSwipe(field,move);
        field.onclick=e=>{
          if(!a||e.target.closest('button'))return;
          const r=field.getBoundingClientRect();
          const x=(e.clientX-r.left)*600/r.width,y=(e.clientY-r.top)*600/r.height;
          const [px,py]=xy(room?(st.ends[0]+st.ends[1])/2:st.pos);
          if(Math.hypot(x-px,y-py)<32)return;
          move(Math.abs(x-px)>Math.abs(y-py)?x<px?'left':'right':y<py?'up':'down');
        };
        helpers.bindKeys(root,e=>{
          const dir=e.key.startsWith('Arrow')&&e.key.slice(5).toLowerCase();
          if(Object.hasOwn(direction,dir)){e.preventDefault();move(dir);}
        });
      }
    };
  }

  // Each ingredient has its own profile, so an order can be read without colour.
  const foods={
    b:['吐司',`<path d="M6 19Q0 8 14 6Q57-3 108 6Q120 9 114 19L106 25H14Z" fill="#de873c" stroke="#824021" stroke-width="3"/>
      <path d="M9 13Q21 2 98 6Q129 13 99 17H21Q9 17 9 13" fill="#ffe8ad"/>
      <path d="M23 10l6 1M42 8l3 1M66 12l5-1M86 10l7-1" stroke="#e2aa5e" stroke-width="3" stroke-linecap="round"/>`],
    l:['生菜',`<path d="M4 12Q6 3 18 7Q26-1 40 6Q54-3 68 6Q82-3 94 6Q109 0 116 12Q118 24 100 19Q88 29 75 19Q60 27 50 20Q33 29 22 19Q2 22 4 12" fill="#77be38" stroke="#306129" stroke-width="3"/>
      <path d="M12 11Q20 16 32 10T58 11T85 11T107 10" fill="none" stroke="#d8f275" stroke-width="4"/>`],
    t:['番茄',`<rect x="10" y="4" width="100" height="20" rx="9" fill="#d52d21" stroke="#882518" stroke-width="3"/>
      <ellipse cx="60" cy="10" rx="46" ry="7" fill="#ff6541"/>
      <path d="M26 10H40M50 8H55M78 10H92" stroke="#ffd07b" stroke-width="3" stroke-linecap="round"/>`],
    c:['起司',`<path d="M3 11L25 3H90L117 10 102 17H53L33 26 21 17Z" fill="#ffcd2f" stroke="#b66218" stroke-width="3"/>
      <path d="M16 10L88 7" stroke="#fff296" stroke-width="4"/><circle cx="39" cy="15" r="4" fill="#ed9515"/>`],
    m:['肉排',`<rect x="9" y="3" width="102" height="22" rx="11" fill="#85422b" stroke="#4b221b" stroke-width="3"/>
      <path d="M17 10Q43 2 104 10" stroke="#bb6531" fill="none" stroke-width="5"/>
      <path d="M30 5l10 13M50 5l10 13M70 5l10 13M90 5l10 13" stroke="#56271f" stroke-width="4"/>`],
    e:['煎蛋',`<path d="M4 14Q10 4 31 9Q44 4 65 9Q106 4 115 14Q112 23 84 21Q69 28 49 22Q24 28 4 14" fill="#fff9df" stroke="#b3844f" stroke-width="3"/>
      <path d="M42 14A18 12 0 0 1 78 14Q60 23 42 14" fill="#ffb21c" stroke="#e27c12" stroke-width="2"/>`],
    o:['洋蔥',`<g stroke="#793664" stroke-width="3" fill="#efade9"><ellipse cx="40" cy="11" rx="32" ry="8"/><ellipse cx="81" cy="16" rx="30" ry="8"/></g>
      <path d="M19 11H60M63 16H100" stroke="#fff3da" stroke-width="4"/>`],
    '?':['問號',`<rect x="8" y="2" width="104" height="24" rx="10" stroke="#814a25" stroke-dasharray="6 4" stroke-width="2" fill="#c99c6b44"/>
      <text x="60" y="23" text-anchor="middle" fill="#5c321f" font-size="25" font-weight="bold">?</text>`],
  };
  const list=s=>[...s].map(k=>foods[k][0]).join('、');
  function stack(s,order=false){
    const gap=order?29:21;
    const layers=[...s].map((k,i)=>{
      const label=order&&k!=='?'?`<text x="129" y="23" fill="#54331d" font-size="25" font-weight="bold">${foods[k][0]}</text>`:'';
      return `<g transform="translate(0 ${i*gap})">${foods[k][1]}${label}</g>`;
    });
    return `<svg class="fg-stack" viewBox="0 0 ${order?186:120} ${28+(s.length-1)*gap}" aria-hidden="true">${layers.reverse().join('')}</svg>`;
  }
  function sandwich({st,locked,disabled,send,helpers,button,prev,changed}){
    const {cols,stacks,ticket,history}=st;
    const help=st.stageClear||st.completed?'訂單完成！':ticket.includes('?')?'？夾層請問隊友':'整疊翻面，蓋到隔壁食材上';
    const trays=stacks.map((s,i)=>`<button class="fg-plate" data-plate="${i}" aria-label="第 ${i+1} 盤，${s?list(s):'空盤'}" ${s?disabled:'disabled'}>${s?stack(s):''}</button>`).join('');
    return {
      help,title:button('↺ 重來',()=>send('reset'),{block:!history.length}),
      body:`<div class="fg-kitchen">
          <div class="fg-ticket" aria-label="訂單，由上到下，${list(ticket)}"><b>訂單</b>${stack(ticket,true)}</div>
          <div class="fg-lesson"><b>翻一次</b><div>${stack('tl')}<span>↷</span>${stack('lt')}</div>
            <small>整疊上下顛倒</small></div>
        </div>
        <div class="fg-tray ${stacks.length/cols===2?'fg-short':''}" style="--cols:${cols};--rows:${stacks.length/cols}">${trays}</div>`,
      foot:`<span>拖曳或點兩盤</span>${button('↶ 退一步',()=>send('undo'),{block:!history.length})}`,
      bind(root){
        const all=[...root.querySelectorAll('[data-plate]')],note=root.querySelector('.ex-note');
        const near=(i,j)=>FieldRules.adjacent(i,j,cols);
        if(changed&&prev.history.length+1===history.length){
          const from=stacks.findIndex((s,i)=>!s&&prev.stacks[i]);
          const to=stacks.findIndex((s,i)=>s&&prev.stacks[i]!==s);
          if(from>=0&&to>=0){
            const a=all[from].getBoundingClientRect(), b=all[to].getBoundingClientRect();
            const going=stack(prev.stacks[from]);
            const base=all[to].innerHTML;
            all[to].innerHTML=stack(prev.stacks[to])+going;
            const piece=all[to].lastElementChild;
            piece.style.position='absolute';
            const axis=from%cols===to%cols?'X':'Y';
            motion(piece,[{transform:`translate(${a.left-b.left}px,${a.top-b.top}px)`},
              {transform:`translate(${(a.left-b.left)/2}px,${(a.top-b.top)/2-18}px) rotate${axis}(88deg)`},
              {transform:'translateY(-8px)'}],225);
            if(matchMedia('(prefers-reduced-motion: reduce)').matches)all[to].innerHTML=base;
            else setTimeout(()=>all[to].innerHTML=base,225);
          }
        }
        if(locked)return;
        let picked=-1;
        function select(i){
          picked=i;
          all.forEach((b,j)=>{
            b.setAttribute('aria-pressed',i===j);
            b.classList.toggle('is-near',i>=0&&!!stacks[j]&&near(i,j));
          });
          note.textContent=i<0?st.notice||help:'上 → 下　'+list(stacks[i]);
        }
        function flip(from,to){
          if(!stacks[to]||!near(from,to)){
            helpers.playSfx('cb-stop');
            note.textContent='只能翻到上下左右有食材的盤子。';
            return;
          }
          send('flip',{from,to});
        }
        all.forEach((b,i)=>{
          if(!stacks[i])return;
          const tap=()=>{
            if(picked>=0&&near(picked,i))return flip(picked,i);
            helpers.playSfx('pop');
            select(picked===i?-1:i);
          };
          helpers.bindDragAndTap(b,{dragButton:true,dropRoot:root,dropSelector:'[data-plate]',dropSlop:2,
            onTap:tap,onDrop:el=>flip(i,+el.dataset.plate)});
          b.onclick=e=>{if(!e.detail)tap();};
        });
      }
    };
  }
  return {duo,sandwich};
})();
