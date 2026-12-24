// Live movement boards and the shared bridge on the submersible.
// All effects are inferred from consecutive authoritative states. A GM
// camera change or reconnect only draws the current position.
window.CoopBoards=(()=>{
  const vectors={left:[-1,0],up:[0,-1],down:[0,1],right:[1,0]};
  const arrows={left:'←',up:'↑',down:'↓',right:'→'};
  const angles={up:0,right:90,down:180,left:270};
  const equal=(a,b)=>a[0]===b[0]&&a[1]===b[1];
  const has=(points,p)=>points.some(q=>equal(q,p));
  const coord=([x,y])=>'ABCDEF'[x]+(y+1);
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

  const dirName={left:'左',up:'上',down:'下',right:'右'};
  function pad(core,button){
    const keys=Object.keys(vectors).map(k=>button(k,`<svg viewBox="0 0 30 30" aria-hidden="true" style="transform:rotate(${angles[k]}deg)"><path d="M15 6 27 21H3Z" fill="currentColor" stroke="currentColor" stroke-linejoin="round" stroke-width="2"/></svg>`));
    return `<div class="cb-pad">${keys.join('')}<span aria-hidden="true">${core}</span></div>`;
  }
  function gauge(name,n,max,kind){
    return `<span class="cb-meter ${kind} ${n<=1&&kind!=='battery'?'low':''}" aria-label="${name} ${n} / ${max}">
      ${name}<span aria-hidden="true">${Array.from({length:max},(_,i)=>`<i class="${i<n?'on':''}"></i>`).join('')}</span><b>${n}/${max}</b></span>`;
  }
  function feedback(ctx,message){
    if(!message)return '';
    return `<div role="status" class="cb-flash">${ctx.helpers.esc(message)}</div>`;
  }
  // Feedback floats over the rim so controls stay put.
  function signal(st,failed){
    if(st.completed||st.stageClear)return '';
    if(st.resetBy)return '重置本層？雙方同意才生效';
    if(!failed)return '';
    const reason=st.lastEvent.reason||'';
    if(/隊友的|出口格/.test(reason))return '對室出口受阻';
    if(/兩個方塊/.test(reason))return '一次只能推一箱';
    if(/門下/.test(reason))return '隊友還在門下';
    if(st.lastEvent.op==='pulse'){
      if(!st.pulsesLeft)return '脈衝用盡';
      if(/同一行/.test(reason))return '請先橫向或直向對齊';
      if(/緊鄰/.test(reason))return '已經相鄰';
      if(/磁力線/.test(reason))return '磁路受阻';
      return '沒有安全落點';
    }
    return /方塊/.test(reason)?'箱子受阻':'此路不通';
  }

  function grid(n,cell,player,disabled){
    const cells=[];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const p=[x,y],entry=cell(p);
      const step=Object.keys(vectors).find(k=>player[0]+vectors[k][0]===x&&player[1]+vectors[k][1]===y);
      const target=step&&!disabled?`data-move="${step}"`:'disabled';
      cells.push(`<button class="cb-tile ${entry.style}" data-tile="${coord(p)}" ${target} aria-label="${coord(p)} ${entry.label}">${entry.body}</button>`);
    }
    const axis=(s)=>[...s.slice(0,n)].map(c=>`<span>${c}</span>`).join('');
    return `<div class="cb-rim" style="--size:${n}">
      <div class="cb-cols">${axis('ABCDEF')}</div><div class="cb-rows">${axis('123456')}</div>
      <div class="cb-grid">${cells.join('')}</div></div>`;
  }

  function bindSwipe(el,move){
    let start,draggedAt=-Infinity;
    el.addEventListener('click',e=>{
      if(e.detail&&performance.now()-draggedAt<120)e.stopImmediatePropagation();
    },true);
    el.addEventListener('pointerdown',e=>{
      if(e.isPrimary&&e.button===0)start={id:e.pointerId,x:e.clientX,y:e.clientY};
    });
    el.addEventListener('pointercancel',()=>{start=null;});
    el.addEventListener('pointerup',e=>{
      if(!start||start.id!==e.pointerId)return;
      const x=e.clientX-start.x,y=e.clientY-start.y;
      start=null;
      if(Math.max(Math.abs(x),Math.abs(y))<20)return;
      // A drag that ends on an adjacent tile must not also tap the tile.
      draggedAt=performance.now();
      move(Math.abs(x)>Math.abs(y)?(x>0?'right':'left'):(y>0?'down':'up'));
    });
  }

  function motion(el,frames,duration=350){
    if(el&&!reduced())el.animate(frames,{duration,easing:'ease-in-out'});
  }
  function delta(root,from,to){
    const tile=p=>root.querySelector('[data-tile="'+coord(p)+'"]').getBoundingClientRect();
    const a=tile(from),b=tile(to);
    return [a.left-b.left,a.top-b.top];
  }
  function slide(el,root,from,to,jump){
    if(!el||equal(from,to))return;
    const [x,y]=delta(root,from,to);
    el.style.zIndex='9';
    const key=[{transform:`translate(${x}px,${y}px)`}];
    if(jump)key.push({transform:`translate(${x*.56}px,${y*.56-19}px) scale(1.23)`,offset:.53,filter:'brightness(1.5)'});
    key.push({transform:'none'});
    motion(el,key,jump?590:175);
  }
  function burst(root,p,color){
    if(reduced())return;
    const ring=document.createElement('i');
    ring.className='cb-burst';ring.style.color=color;
    root.querySelector('[data-tile="'+coord(p)+'"]').appendChild(ring);
    const fx=ring.animate([{transform:'scale(.28)',opacity:1},{transform:'scale(1.65)',opacity:0}],620);
    fx.onfinish=()=>ring.remove();
  }
  function conduit(root,from,to,color){
    if(reduced())return;
    const [x,y]=delta(root,from,to);
    const beam=document.createElement('i');
    beam.className='cb-spark';
    beam.style.color=color;
    root.querySelector('[data-tile="'+coord(to)+'"]').append(beam);
    const fx=beam.animate([{transform:`translate(${x}px,${y}px)`},{transform:`translate(${x}px,0)`},{transform:'none'}],390);
    fx.onfinish=()=>{
      beam.remove();
      if(root.isConnected)burst(root,to,color);
    };
  }
  function live(ctx,view){
    const {role,disabled,st,changed,previous,send,playSfx,helpers}=ctx;
    const event=st.lastEvent;
    const failed=event?.blocked&&event.role===role;
    const keypad=pad(view.icon,(k,svg)=>`<button class="ex-btn" data-move="${k}" aria-label="${dirName[k]}移一格" ${disabled}>${svg}</button>`);
    const skill=`<div class="cb-action">
      <button class="cb-skill" data-skill ${disabled}>${view.emblem}<b>${view.skill}</b></button>
      ${view.meter||''}</div>`;
    return {
      body:`<div class="cb-playfield">${view.grid}${feedback(ctx,signal(st,changed&&failed))}</div>`,
      foot:keypad+skill,
      bind(root){
        const board=root.querySelector('.cb-grid');
        if(changed&&event){
          if(failed){
            playSfx('cb-stop');
            if(event.op==='pulse'&&view.barrier){
              conduit(root,st.posA,view.barrier,'#ff8571');
              burst(root,view.barrier,'#ff785a');
            }else{
              const token=root.querySelector('[data-pawn="'+role+'"]');
              motion(token,[0,-5,5,-3,0].map(x=>({transform:'translateX('+x+'px)'})),320);
              burst(root,st['pos'+role],'#ff9f79');
            }
          }else if(!event.blocked&&event.op!=='reset'&&event.op!=='readyNext'){
            for(const r of ['A','B']){
              slide(root.querySelector('[data-pawn="'+r+'"]'),root,previous['pos'+r],st['pos'+r],event.op==='pulse');
            }
            view.effect(root,event);
          }
        }
        if(disabled)return;
        const move=dir=>send('move',{dir});
        root.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>move(b.dataset.move));
        root.querySelector('[data-skill]').onclick=()=>send(view.op);
        bindSwipe(board,move);
        helpers.bindKeys(root,e=>{
          const dir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];
          const skill=e.code==='Space'||(view.op==='rotate'&&e.key.toLowerCase()==='r');
          if(!dir&&!skill)return;
          e.preventDefault();
          if(dir)move(dir);else if(!e.repeat)send(view.op);
        });
      }
    };
  }

  function pawn(role,me,icon,polarity=''){
    return `<span data-pawn="${role}" class="cb-pawn ${role===me?'mine':''}">${icon}${polarity?`<b class="pole-${polarity}">${polarity}</b>`:''}</span>`;
  }

  function magnet(ctx){
    const {st,role,a,disabled,helpers:{art},previous,playSfx}=ctx;
    const icons=[art.plus(),art.minus()];
    const red=equal(st.posA,st.redPlate),blue=equal(st.posB,st.bluePlate);
    const [x,y]=st.posA,[u,v]=st.posB;
    const along=x===u||y===v,link=[];
    // Only show line of sight. Neither the landing nor the puzzle solution is previewed.
    if(along){
      const dx=Math.sign(u-x),dy=Math.sign(v-y);
      for(let i=1;i<Math.abs(u-x)+Math.abs(v-y);i++)link.push([x+i*dx,y+i*dy]);
    }
    // A moving pawn releases its plate before the pulse crosses the gate.
    const pull=st.polarityB==='S';
    const barrier=link.find(p=>has(st.walls,p)||((pull||!red)&&equal(p,st.redGate))||((!pull||!blue)&&equal(p,st.blueGate)));
    const field=grid(6,p=>{
      let body='',style='',label='石板';
      if(has(st.chasms,p)){style='gap';label='深淵';}
      if(has(st.walls,p)){style='wall';body=art.wall();label='石牆';}
      for(const [r,color,open] of [['A','red',red],['B','blue',blue]]){
        const key=color==='red'?'紅':'藍';
        if(equal(p,st[color+'Gate'])){
          style='gate '+color+(open?' open':'');body=art.gate(color);label=key+'門'+(open?'已開':'已關');
        }
        if(equal(p,st[color+'Plate'])){style='plate '+color+(open?' pressed':'');body=art.plate(color,open);label=key+'踏板';}
        if(equal(p,st['goal'+r])){
          body=(st.floorIdx===2?art.flag:art.stairs)(r);label=key+'終點';
          if(equal(p,st['pos'+r]))style='reached';
        }
      }
      if(along&&!barrier&&(has(link,p)||equal(p,st.posA)||equal(p,st.posB))){
        const start=x===u?Math.min(y,v):Math.min(x,u),end=x===u?Math.max(y,v):Math.max(x,u);
        const t=x===u?p[1]:p[0];
        body+=`<i class="cb-field ${x===u?'vertical':''} ${t===start?'first':t===end?'last':''}"></i>`;
      }
      // Finish both colors of terrain before placing either pawn on top.
      for(const r of ['A','B']){
        if(!equal(p,st['pos'+r]))continue;
        const pol=r==='A'?'N':st.polarityB;
        body+=pawn(r,role,icons[r==='A'?0:1],pol);
        label+=' '+(r===role?'自己':'隊友')+pol+'極';
      }
      return {style,body,label};
    },st['pos'+role],disabled);
    const op=a?'pulse':'togglePolarity';
    return live(ctx,{
      icon:icons[+!a],grid:field,barrier,op,
      meter:gauge('脈衝',st.pulsesLeft,st.maxPulses,'pulse'),
      emblem:a?instrument('magnet'):`<span class="cb-change">${st.polarityB} ⇄ ${pull?'N':'S'}</span>`,
      skill:a?'發射磁力':'切換極性',
      effect(root,event){
        if(event.op==='pulse'){
          playSfx(pull?'mag-pull':'mag-push');
          burst(root,pull?st.posA:previous.posB,pull?'#7fdeff':'#ff977c');
        }else if(event.op==='togglePolarity'){
          playSfx('cb-flip');
          motion(root.querySelector('[data-pawn=B] b'),[{transform:'rotateY(180deg) scale(1.5)'},{transform:'rotateY(0)'}]);
          burst(root,st.posB,st.polarityB==='S'?'#7fdeff':'#ff977c');
        }else playSfx('step');
        for(const [r,k] of [['A','red'],['B','blue']]){
          const down=s=>equal(s['pos'+r],s[k+'Plate']);
          if(down(previous)!==down(st)){
            const color=k==='red'?'#ff9085':'#7fdeff';
            playSfx('gate-click');
            burst(root,st[k+'Plate'],color);
            conduit(root,st[k+'Plate'],st[k+'Gate'],color);
          }
        }
      }
    });
  }

  function portalGlyph(dir){
    return `<span class="cb-vortex"><i></i><svg viewBox="0 0 48 48" style="transform:rotate(${angles[dir]}deg)">
      <path d="M24 6 36 22H29V34H19V22H12Z" fill="#f5fffe" stroke="#17314b" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M19 38H29" stroke="#fff" stroke-width="3"/></svg></span>`;
  }
  function crate(box){
    return `<span data-box="${box.id}" class="cb-box ${box.charged?'charged':''}"><svg viewBox="0 0 50 50">
      <path d="M4 11 12 4H40L46 10V39L39 46H10L4 40Z" fill="#162330" stroke="currentColor" stroke-width="2"/>
      <path d="M6 10 12 5H39L44 10M7 13V37L12 43V14ZM43 13V38L38 43V14Z" fill="currentColor" opacity=".7"/>
      <rect x="10" y="10" width="30" height="30" rx="5" fill="currentColor"/>
      <rect x="13" y="13" width="24" height="24" rx="4" fill="#12253d" opacity=".9"/>
      <text x="25" y="32" text-anchor="middle" font-size="21" font-weight="bold" fill="#fff">${box.id}</text>
      ${box.charged?'<path d="M38 0 29 15H36L34 23 46 9H39L43 0" fill="#fff9b3" stroke="#8b4a0a"/>':''}
    </svg></span>`;
  }

  function portal(ctx){
    const {st,role,a,disabled,previous,playSfx,helpers:{art}}=ctx;
    const n=st.gridSize||5;
    function exit(r){
      const [dx,dy]=vectors[st['dir'+r]],pos=st['portal'+r];
      const pt=[pos[0]+dx,pos[1]+dy];
      let reason='';
      if(pt.some(v=>v<0||v>=n)||has(st['walls'+r],pt))reason='牆壁';
      else if(!st['gate'+r+'Open']&&has(st['gates'+r],pt))reason='閘門';
      else if(equal(st['pos'+r],pt))reason='有人';
      else if(st.boxes.some(b=>b.room===r&&equal([b.x,b.y],pt)))reason='有箱';
      return {pt,reason};
    }
    const here=exit(role),nodes=st.boxes.filter(b=>b.room===role);
    const icons=[art.blue(),art.orange()];
    const ready=b=>b&&(!st.needCharge||b.charged);
    const seated=b=>ready(b)&&has(st['goals'+role],[b.x,b.y]);
    const portal=st['portal'+role],dir=st['dir'+role];
    const tiles=grid(n,p=>{
      const box=nodes.find(b=>equal([b.x,b.y],p));
      let body='',style='',label='地板';
      if(has(st['walls'+role],p)){body=art.wall();style='wall';label='石牆';}
      if(has(st['gates'+role],p)){
        const open=st['gate'+role+'Open'];
        style='gate '+(a?'gold':'blue')+(open?' open':'');
        body=art.gate(a?'gold':'blue');label=open?'閘門已開':'閘門關閉';
      }
      if(has(st['switches'+role],p)){
        style='plate '+(a?'blue':'gold')+(box?' pressed':'');
        body=art.plate(a?'blue':'gold',!!box);label='壓板';
      }
      if(has(st['chargers'+role],p)){body=art.charger();style='charger';label='充能墊';}
      if(has(st['goals'+role],p)){
        style=ready(box)?'reached':'goal';body=art.socket(ready(box),st.needCharge);label='核心槽';
      }
      if(equal(p,portal)){
        style='portal';body=portalGlyph(dir)+`<i class="cb-stream ${here.reason?'jam':''}" style="--flow:${angles[dir]}deg"></i>`;label='傳送門 '+arrows[dir];
      }
      if(equal(p,here.pt)){
        style+=' landing'+(here.reason?' occupied':'');
        label+=' 出口'+here.reason;
        body+=`<span class="cb-out">${here.reason?'×':'出口'}</span>`;
      }
      if(box){
        if(seated(box))style+=' seated';
        body+=crate(box);label+=' '+box.id+'號箱'+(box.charged?' 已充能':'');
      }
      if(equal(p,st['pos'+role])){
        body+=pawn(role,role,icons[+!a]);label+=' 自己';
      }
      return {body,label,style};
    },st['pos'+role],disabled);
    const packet=st.lastTeleport;
    const transit=packet&&st.lastEvent?.op==='move'&&previous?.lastTeleport?.at!==packet.at;
    const charged=nodes.some(b=>b.charged&&!previous?.boxes?.find(old=>old.id===b.id)?.charged);
    return live(ctx,{
      icon:icons[+!a],grid:tiles,op:'rotate',emblem:instrument('rotate'),
      skill:'旋轉'+(a?'藍':'橘')+'門',
      effect(root,event){
        if(event.op==='rotate'){
          if(event.role!==role)return;
          playSfx('gear-tick');
          motion(root.querySelector('.cb-vortex svg'),[
            {transform:'rotate('+(angles[dir]-90)+'deg)'},{transform:'rotate('+angles[dir]+'deg)'}],330);
          return;
        }
        for(const b of nodes){
          const old=previous.boxes.find(q=>q.id===b.id);
          if(!old||old.room!==role)continue;
          const el=root.querySelector('[data-box="'+b.id+'"]');
          slide(el,root,[old.x,old.y],[b.x,b.y]);
        }
        if(transit){
          const entering=packet.fromRoom===role;
          const box=(entering?previous:st).boxes.find(b=>b.id===packet.boxId);
          const at=[box.x,box.y];
          const [x,y]=delta(root,portal,at);
          const source=root.querySelector('[data-tile="'+coord(at)+'"]');
          if(entering)source.insertAdjacentHTML('beforeend',crate(box));
          const el=source.querySelector('[data-box]');
          el.style.zIndex='10';
          const frames=[{transform:'none',opacity:1},{transform:`translate(${x*.72}px,${y*.72}px) scale(.85) rotate(25deg)`,opacity:1},
            {transform:`translate(${x}px,${y}px) scale(.05) rotate(125deg)`,opacity:0}];
          if(!reduced()){
            const fx=el.animate(entering?frames:frames.reverse(),{duration:490,delay:entering?0:230,fill:'backwards',easing:'ease-in-out'});
            if(entering)fx.onfinish=()=>el.remove();
          }else if(entering)el.remove();
          burst(root,portal,a?'#56dafa':'#ffad62');playSfx(entering?'cb-send':'cb-receive');
        }else if(event.role===role)playSfx('step');
        if(charged)playSfx('key');
        for(const b of nodes.filter(seated)){
          if(previous.boxes.some(old=>old.id===b.id&&old.room===role&&seated(old)))continue;
          const el=root.querySelector('[data-box="'+b.id+'"]');
          if(!reduced())el.animate([{scale:'1.1'},{scale:'.72'},{scale:'1'}],{delay:transit?720:170,duration:285});
          burst(root,[b.x,b.y],'#73ffe1');
          playSfx('cb-lock');
        }
        if(st['gate'+role+'Open']!==previous['gate'+role+'Open']){
          for(const p of st['gates'+role])burst(root,p,'#fff0af');
          playSfx('gate-click');
        }
      }
    });
  }

  const device={
    pilot:'<circle cx="12" cy="12" r="7"/><path d="M12 1v22M1 12h22M4 4l16 16M20 4 4 20"/><circle cx="12" cy="12" r="2"/>',
    rotate:'<path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7"/><path d="M9 12h3V9"/>',
    magnet:'<path d="M4 3h5v10a3 3 0 1 0 6 0V3h5v10a8 8 0 0 1-16 0ZM4 7h5m6 0h5"/>',
    light:'<path d="M9 17C9 12 5 13 5 8a7 7 0 0 1 14 0c0 5-4 4-4 9ZM9 21h6M12 16v-6"/>',
    boost:'<path d="m5 5 7 7-7 7m8-14 7 7-7 7"/>',
    sonar:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 6-7"/>',
    float:'<path d="M3 12q4-3 9 0t9 0M12 1v7m-4-3 4-4 4 4M12 23v-7m-4 3 4 4 4-4"/>',
  };
  function instrument(k){
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${device[k]}</svg>`;
  }
  function submarine(p,b,deep){
    const course={U:-90,D:90,L:180,R:0}[p.dir];
    return `<div class="dv-craft ${deep?'deep':''}" style="--course:${course}deg" aria-label="潛艇">
      ${b.sonar?'<i class="dv-ping"></i>':''}
      <div class="dv-hull">
        ${b.light?'<i class="dv-cone"></i>':''}
        <i class="dv-wake ${b.boost?'fast':''}"></i>
        <i class="dv-rotor ${b.boost?'fast':''}"></i>
        <svg viewBox="0 0 76 52" aria-hidden="true">
          <path d="M27 16V6h10" fill="none" stroke="#ffd886" stroke-width="5"/>
          <path fill="#ea8b42" stroke="#412b30" stroke-width="2" d="M19 23 7 16 4 17v25l14-6 15 1Z"/>
          <rect x="11" y="12" width="61" height="33" rx="16" fill="#ce662a" stroke="#191e29" stroke-width="2"/>
          <rect x="13" y="13" width="57" height="25" rx="13" fill="#ffc94e"/>
          <path d="M23 17h25" stroke="#fff5bc" stroke-linecap="round" stroke-width="4"/>
          <circle cx="53" cy="26" r="12" fill="#283544" stroke="#ffe49b" stroke-width="2"/>
          <circle cx="53" cy="26" r="8" fill="#248caa"/>
          <path d="M46 28q0-11 13-8" stroke="#abfffe" stroke-width="3" fill="none"/>
          <path d="M21 25h14m-14 5h14" stroke="#95431d" stroke-width="3"/>
        </svg>
      </div></div>`;
  }

  const heading={left:'L',up:'U',down:'D',right:'R'};
  const systems=[['boost','加速',2],['sonar','聲納',2],['light','照明',1],['float','浮力',1]];
  function divePanel(st,role,control){
    const {A:p,B:b}=st.plans;
    const mine=st.confirmed[role],other=st.confirmed[role==='A'?'B':'A'];
    const status=mine?'等待隊友':other?'隊友已確認':'';
    if(role==='A'){
      const keys=pad(instrument('pilot'),(dir,arrow)=>
        control(arrow,{dir:heading[dir]},p.dir===heading[dir],false,'航向'+dirName[dir]));
      const depth=control('↑ 淺航',{deep:false},!p.deep,false,'淺航')+
        control('↓ 深潛',{deep:true},p.deep,false,'深潛');
      return confirm=>keys+`<div class="dv-lever">
        <div>${depth}</div><small role="status">${status}</small>${confirm}</div>`;
    }
    const used=systems.reduce((n,[k,,v])=>b[k]?n+v:n,1);
    const switches=systems.map(([k,name,cost])=>{
      const label=instrument(k)+`<b>${name}</b><span class="dv-toggle"></span><small>⚡ ${cost}</small>`;
      return control(label,{[k]:!b[k]},b[k],!b[k]&&used+cost>5,name+'，耗能 '+cost+' 點');
    }).join('');
    return confirm=>`<div class="dv-power">
      <div class="dv-switches">${switches}</div>
      <div class="dv-line">${gauge('能源',used,5,'battery')}<small role="status">${status||'推進 1'}</small>${confirm}</div>
    </div>`;
  }
  function dive(ctx,planner){
    const {st,a,role,changed,previous,playSfx}=ctx;
    const {control,finish}=planner;
    const {A:p,B:b}=st.plans;
    const air=st.air-st.turn;
    const moved=changed&&previous.turn+1===st.turn;
    // Resolving a plan advances both versions. Withdrawing only changes one.
    const failed=changed&&st.notice&&previous.turn===st.turn&&
      st.versions.A!==previous.versions.A&&st.versions.B!==previous.versions.B;
    const items={'*':'✦',E:'港',D:'深',S:'淺',X:'◈','>':'→','<':'←','^':'↑','v':'↓'};
    const coords=i=>[i%5,Math.floor(i/5)];
    const sailing=moved&&!reduced()?previous.plans:st.plans;
    const tiles=[...st.map].map((c,i)=>{
      const title=c==='*'&&st.found.includes(i)?'✓':items[c]||'';
      const kind=({'#':'rock','*':'beacon','X':'reef','E':'dock',D:'depth',S:'depth'})[c]||'';
      const flow={'>':90,'<':270,'^':0,'v':180}[c];
      const label=({'*':'信標',E:'港口',D:'深溝',S:'淺灘',X:'暗礁','#':'岩壁'})[c]||(flow!==undefined?'海流'+title:'海水');
      return `<div class="dv-cell ${kind} ${i===st.pos?'here':''} ${st.found.includes(i)?'collected':''}" data-tile="${coord(coords(i))}" aria-label="${coord(coords(i))} ${label}">
        ${flow!==undefined?`<i class="dv-flow" style="--flow:${flow}deg"></i>`:''}
        <span>${title}</span>${i===st.pos?submarine(sailing.A,sailing.B,st.deep):''}</div>`;
    }).join('');
    const count=st.map.split('*').length-1;
    const lamps=Array.from({length:count},(_,i)=>`<i class="${i<st.found.length?'found':''}">✦</i>`).join('');
    const fault=failed?st.notice.replace(/。.*$/,''):'';
    const advice=st.resetBy?'重置本層？雙方同意才生效':st.stageClear||st.completed?'':!air?'氧氣用盡，請重置':fault;
    const panel=divePanel(st,role,control);
    return finish(`<div class="dv-line dv-tank">${gauge('氧氣',air,st.air,'air')}
        <b>${st.deep?'深層':'淺層'}</b>
        <span class="dv-lamps" aria-label="信標 ${st.found.length} / ${count}">${lamps}</span></div>
      <div class="cb-playfield">
        <div class="dv-sea ${st.deep?'deep':''} ${sailing.B.sonar?'sonar':''}"><div class="dv-chart">${tiles}</div></div>
        ${feedback(ctx,advice)}
      </div>`,{
      panel,stop:!air,after(root){
        if(a&&!st.confirmed.A&&!ctx.disabled){
          const choose=dir=>root.querySelectorAll('.cb-pad [data-setting]')[Object.keys(heading).indexOf(dir)]?.click();
          bindSwipe(root.querySelector('.dv-chart'),choose);
          ctx.helpers.bindKeys(root,e=>{
            if(e.key.startsWith('Arrow')){e.preventDefault();if(!e.repeat)choose(e.key.slice(5).toLowerCase());}
          });
        }
        if(!changed)return;
        const boat=root.querySelector('.dv-craft');
        if(failed){
          playSfx('cb-stop');
          motion(boat,[0,-6,6,-3,0].map(x=>({transform:'translateX('+x+'px)'})),470);
        }else if(moved){
          playSfx('cb-dive');
          const newlyFound=st.found.filter(n=>!previous.found.includes(n));
          const ms=st.trail.length*210;
          if(!reduced()){
            const steps=st.trail.map((n,i)=>{
              const [dx,dy]=delta(root,coords(n),coords(st.pos));
              const shrink=(i===0?previous.deep:st.deep) ? .8 : 1;
              return {transform:`translate(${dx}px,${dy}px) scale(${shrink})`};
            });
            motion(boat,steps,ms);
            setTimeout(()=>{
              if(!boat.isConnected)return;
              boat.outerHTML=submarine(p,b,st.deep);
              root.querySelector('.dv-sea').classList.remove('sonar');
            },ms);
          }
          for(const n of newlyFound)setTimeout(()=>{
            if(root.isConnected){
              const tile=root.querySelector('[data-tile="'+coord(coords(n))+'"]');
              if(!reduced()){
                const star=document.createElement('b');
                star.textContent='✦';star.className='dv-catch';tile.append(star);
                const [x,y]=delta(root,coords(st.pos),coords(n));
                const fx=star.animate([{transform:'scale(1.55)'},{transform:`translate(${x}px,${y}px) scale(.2)`,opacity:0}],330);
                fx.onfinish=()=>star.remove();
              }
              burst(root,coords(n),'#ffeab3');playSfx('key');
            }
          },reduced()?0:ms*st.trail.indexOf(n)/(st.trail.length-1));
        }else if(b.sonar&&!previous.plans.B.sonar)playSfx('cb-sonar');
        else if(b.float&&!previous.plans.B.float)motion(boat,[{transform:'translateY(0)'},{transform:'translateY(-12%)'},{transform:'none'}],510);
        else if(p.dir!==previous.plans.A.dir){
          const old=angles[Object.keys(heading).find(k=>heading[k]===previous.plans.A.dir)];
          const next=angles[Object.keys(heading).find(k=>heading[k]===p.dir)];
          motion(boat,[{transform:`rotate(${(old-next+540)%360-180}deg)`},{transform:'none'}],210);
        }
      }
    });
  }
  // Reuse the actual controls and tile artwork in the quick guide.
  function diagram(type){
    let examples;
    if(type==='magnet-twins')examples=[[instrument('magnet'),'橫直對齊'],['<span class="cb-poles">N⇄S</span>','切換極性']];
    if(type==='portal-box')examples=[[crate({id:1}),'推箱入門'],[instrument('rotate'),'旋轉出口']];
    if(type==='deep-dive')examples=[['✦','開燈回收'],['◈','聲納通過'],['⇅','浮力換層'],['➜','隨流一格']];
    if(!examples)return '';
    return `<div class="cb-examples">${examples.map(([icon,caption])=>`<div><b aria-hidden="true">${icon}</b>${caption}</div>`).join('')}</div>`;
  }
  return {magnet,portal,dive,diagram,bindSwipe,pad};
})();
