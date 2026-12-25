// Shared frame for cooperative boards. GM role switches stay local.
window.DuoUI=(()=>{
  const names={'magnet-twins':['正電','負電'],'portal-box':['藍室','橘室'],'twin-cube':['橫軸師','縱軸師'],'deep-dive':['航行員','工程員'],'twin-water':['上游局','下游局'],
    'forbidden-alchemy':['金爐','銀爐'],'energy-cores':['甲室','乙室'],'silent-symphony':['音高師','節奏師'],
    'twin-lift':['A 梯','B 梯'],
    'twin-screw':['A 正面','B 背面'],
    'duck-home':['鴨媽媽','牧羊犬'],
    'borrow-floor':['搬運工','木匠'],'sleepy-dog':['小老鼠','搗蛋貓'],'spray-studio':['模板師','噴漆師'],
    'moving-day':['搬運員','領班'],'suntrail':['探路員','引光員']};
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const views=new WeakMap();
  const observers=new WeakMap();
  function dispose(container){
    observers.get(container)?.disconnect();
    observers.delete(container);
    views.delete(container);
  }
  function render(container,card,st,isOwner,isSolved,onAction,preview,helpers){
    const {playSfx,tutBtnHtml,renderCoopHighFiveBar,getUiState,refresh}=helpers;
    const ui=getUiState(card.code,()=>({}));
    const role=(preview && ui.previewRole)||card.twinRole||'A';
    const a=role==='A', other=a?'B':'A', title=names[st.type];
    const locked=!isOwner||isSolved||st.completed||!!st.stageClear;
    const disabled=locked?'disabled':'';
    const send=(op,data={},settled)=>onAction(op,{...data,role,floorIdx:st.floorIdx,revision:st.revision},settled);
    const previous=views.get(container);
    dispose(container);
    const changed=previous?.type===st.type && previous.floorIdx===st.floorIdx && previous.revision+1===st.revision;
    views.set(container,st);
    const sample=['magnet-twins','portal-box','deep-dive','borrow-floor','sleepy-dog','spray-studio','moving-day','suntrail','twin-lift','twin-screw','duck-home'].includes(st.type);
    const floorTitle=st.floorTitle.replace(/^\d+F[・\s]*/,'');
    const board={'magnet-twins':CoopBoards.magnet,'portal-box':CoopBoards.portal,
      'twin-lift':window.TwinLiftUI,
      'twin-screw':window.TwinScrewUI,
      'duck-home':window.DuckHomeUI,
      'borrow-floor':window.WorkshopUI,'sleepy-dog':window.WorkshopUI,'spray-studio':window.WorkshopUI,
      'moving-day':window.FieldGames?.duo,'suntrail':window.FieldGames?.duo,
      'twin-cube':cube,'deep-dive':ctx=>CoopBoards.dive(ctx,planning(ctx)),'twin-water':water,'forbidden-alchemy':alchemy,'energy-cores':cores,'silent-symphony':symphony}[st.type]({st,a,role,other,disabled,send,changed,playSfx,previous,helpers,ui});
    const reset=st.resetBy===role?'撤回重置':st.resetBy?'同意重置':'提議重置';
    const resetBtn=`<button class="ex-btn" data-duo-reset aria-label="${reset}" ${disabled}>
      ${!st.resetBy?'↺ 重置':reset}</button>`;
    const swap=preview?`<button class="ex-btn" data-duo-swap aria-label="切換操作角色">${title[+!a]} ⇄</button>`:'';
    const ready=st.stageClear?renderCoopHighFiveBar(st.stageClear,role,false,!isOwner,'duo-ready'):'';
    container.innerHTML=`<section class="mg-apparatus expedition ${st.type} ${sample?'cb-station':''}" data-role="${role}">
      <div class="mg-top-bar"><strong>${st.floorIdx+1}/3　${floorTitle}</strong>
      ${swap}${!st.stageClear?resetBtn:''}${tutBtnHtml()}</div>
      ${board.body}
      ${sample?`<div class="cb-console">${ready||board.foot}</div>`:
        ready||`<div class="ex-line ex-foot">${board.foot}</div>`}
    </section>`;
    const root=container.querySelector('.expedition');
    root.querySelector('[data-duo-swap]')?.addEventListener('click',()=>{ui.previewRole=other;playSfx('pop');refresh();});
    root.querySelector('#duo-ready')?.addEventListener('click',()=>send('readyNext'));
    root.querySelector('[data-duo-reset]')?.addEventListener('click',()=>send('restart'));
    board.bind(root, container);
    // A hidden goal may be confirmed at the same revision as the predicted move.
    const confirmed=['moving-day','borrow-floor','sleepy-dog','spray-studio'].includes(st.type)&&previous?.type===st.type&&previous.floorIdx===st.floorIdx&&previous.revision===st.revision;
    if((changed||confirmed)&&(st.stageClear||st.completed)&&!previous.stageClear&&!previous.completed){
      if(sample)root.classList.add('cb-solved');
      playSfx('floor-up');
    }
  }

  function cube({st,a,role,disabled,send,changed,playSfx}){
    const {faceIndex,faceOf,faces,directions,rotate}=window.CubeGeometry;
    const front=faceIndex(st.axes[2]);
    const label=`正面 ${front+1}　·　拖曳環視`;
    const maps=faces.map((_,f)=>`<button class="cb-map ${front===f?'front':''}" data-face="${f}" style="--face:${CubeScene.palette[f]}" aria-label="查看第 ${f+1} 面">
      <span>${f+1}</span><div>${Array.from({length:16},(_,i)=>{
        const c=f*16+i;
        return `<i class="orb${st.cells.indexOf(c)} goal${st.goals.indexOf(c)} ${st.walls.includes(c)?'stone':''}"></i>`;
      }).join('')}</div></button>`).join('');
    const turn=d=>`<button class="ex-btn ex-primary" data-turn="${d}" ${disabled}>${({L:'←',R:'→',U:'↑',D:'↓'})[d]} ${directions[d]} <small>面 ${faceIndex(rotate(st.axes,d)[2])+1}</small></button>`;
    const dirs=a?'LR':'UD';
    return {
      body:`<div class="ex-line cb-track">${['日珠','月珠'].map((name,i)=>`<b>${name}　${faceOf(st.cells[i])+1} → ${faceOf(st.goals[i])+1} 面 ${st.cells[i]===st.goals[i]?'✓':''}</b>`).join('')}</div>
        <div class="cb-sky"><canvas aria-label="日月雙珠立方體"></canvas></div>
        <div class="ex-note" data-view>${label}</div>
        <div class="cb-maps">${maps}</div>
        <div class="mk-cube-axes ${a?'horizontal':'vertical'}">
          ${turn(dirs[0])}<b>${a?'↔':'↕'}　${a?'橫軸':'縱軸'}</b>${turn(dirs[1])}</div>`,
      foot:`<span>${st.steps} 步　／　挑戰 ${st.par}</span><button class="ex-btn" data-undo ${st.undoRole===role?disabled:'disabled'}>退一步</button>`,
      bind(root, container){
        const canvas=root.querySelector('canvas'),scene=CubeScene.create(canvas,st);
        const note=root.querySelector('[data-view]');
        const moving=changed && st.motion?.id===st.revision;
        let drag=null, inspect=null, anim=moving&&!reduced(),start=performance.now();
        function paint(){
          if(inspect!==null){
            const [x,y,z]=faces[inspect];
            scene.paint({...st,axes:[x,-y,z]},0,0);
          }else scene.paint(st,-.40+(drag?.dx||0),.34+(drag?.dy||0),anim?Math.min(1,(performance.now()-start)/710):1);
        }
        function draw(){
          if(!canvas.isConnected)return;
          if(performance.now()-start>=710)anim=false;
          paint();
          if(anim)requestAnimationFrame(draw);
        }
        if(moving)playSfx('scale-swing');
        draw();
        const observer=new ResizeObserver((entries,observer)=>{
          if(!canvas.isConnected)observer.disconnect();else paint();
        });
        observers.set(container,observer);
        observer.observe(canvas);
        root.querySelectorAll('[data-turn]').forEach(b=>b.onclick=()=>send('turn',{dir:b.dataset.turn}));
        const undo=root.querySelector('[data-undo]');
        if(undo)undo.onclick=()=>send('undo');
        function look(f){
          anim=false;inspect=f;
          note.textContent=f===null?label:`查看第 ${f+1} 面・輕點立方體返回，正面仍為 ${front+1}`;
          root.querySelectorAll('[data-face]').forEach(b=>b.classList.toggle('peek',Number(b.dataset.face)===f));
          paint();
        }
        root.querySelectorAll('[data-face]').forEach(b=>b.onclick=()=>look(inspect===+b.dataset.face?null:+b.dataset.face));
        canvas.onpointerdown=e=>{
          if(drag)return;
          canvas.setPointerCapture(e.pointerId);
          drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0};
          look(null);
        };
        canvas.onpointermove=e=>{
          if(drag?.id!==e.pointerId)return;
          drag.dx=(e.clientX-drag.x)*.024;drag.dy=(e.clientY-drag.y)*.024;
          paint();
        };
        canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;paint();}};
      }
    };
  }

  // Both selectors can change at the same time. Each client only edits its half.
  function planning(ctx){
    const {st,role,other,disabled,send,playSfx,changed}=ctx;
    const mine=st.plans[role], frozen=disabled||st.confirmed[role];
    const controls=[];
    const control=(label,patch,active=false,blocked=false,aria='')=> {
      const id=controls.push(patch)-1;
      return `<button class="ex-btn ${active?'on':''}" data-setting="${id}" ${aria?`aria-label="${aria}" aria-pressed="${active}"`:''} ${frozen||blocked?'disabled':''}>${label}</button>`;
    };
    function finish(body,opts={}){
      const status=st.confirmed[role]?'等候確認…':st.confirmed[other]?'另一方已確認':'';
      const confirmBtn=`<button class="ex-btn ex-primary" data-confirm ${disabled||opts.stop?'disabled':''}>${st.confirmed[role]?'撤回確認':'確認'}</button>`;
      return {
        body,foot:opts.panel?opts.panel(confirmBtn):`${opts.extra||''}<span>${status}</span>${confirmBtn}`,
        bind(root){
          const act=(op,args)=>send(op,{version:st.versions[role],...args});
          for(const b of root.querySelectorAll('[data-setting]'))b.onclick=()=>{
            playSfx('step');
            act('plan',{plan:{...mine,...controls[+b.dataset.setting]}});
          };
          const confirm=root.querySelector('[data-confirm]');
          if(confirm)confirm.onclick=()=>act('confirm');
          const undo=root.querySelector('[data-day-undo]');
          if(undo)undo.onclick=()=>act('undo');
          if(changed&&st.notice&&st.type!=='deep-dive')playSfx(st.confirmed.A||st.confirmed.B?'pop':'key');
          opts.after?.(root);
        }
      };
    }
    return {control,finish,mine};
  }

  function water(ctx){
    const {st,a,disabled,role}=ctx,{control,finish,mine}=planning(ctx);
    const {A:{gate,turbine},B:{fields,returnFlow}}=st.plans;
    function levels(state) {
      const {A:{gate,turbine},B:{fields,returnFlow}}=state.plans;
      const [rain,city]=state.forecast[state.day]||[0,0];
      return [state.lake+rain-gate-turbine+returnFlow,
              state.pond+state.inbound+gate-city-fields-returnFlow];
    }
    const [lake,pond]=levels(st);
    const fill=(amount,max)=>100*Math.max(0,Math.min(1,amount/max))+'%';
    const settings=a?[['gate','直放',3],['turbine','發電',3]]:[['fields','灌溉',3],['returnFlow','回收',2]];
    const adjust=settings.map(([k,name,max])=>`<div class="ex-line"><b>${name}</b>${Array.from({length:max+1},(_,n)=>control(n,{[k]:n},mine[k]===n)).join('')}</div>`).join('');
    const tank=(name,start,end,max)=>`<div class="wa-tank ${end<0||end>max?'mk-alarm':''}"><div style="height:${fill(end,max)}"></div><b>${name}<br>${start} → <em class="${end<0||end>max?'overflow':''}">${end}</em> / ${max}</b></div>`;
    const goals=[['電力',st.power,turbine,st.targetPower],['農田',st.farm,fields,st.targetFarm],['回收',st.recycle,returnFlow,st.targetRecycle]];
    const extra=st.day?`<button class="ex-btn" data-day-undo ${disabled}>${st.undoBy===role?'撤回':st.undoBy?'同意':'退一天'}</button>`:'';
    return finish(`<div class="wa-days"><div>日期<br>雨量<br>用水</div>${st.forecast.map(([r,c],i)=>`<div class="${i===st.day?'today':''}">${i+1} 日<br>${r}<br>${c}</div>`).join('')}</div>
      <div class="wa-scape">
        <svg viewBox="0 0 320 130" preserveAspectRatio="none"><circle cx="240" cy="28" r="18" fill="#ffdfa6"/>
        <path fill="#508694" d="M0 66 53 9 112 67 187 25 250 71 320 10V130H0Z"/>
        <path fill="#2b5c68" d="M0 80 36 43 109 88 185 53 258 81 320 55V130H0Z"/>
        <path fill="#154353" d="M0 75Q170 132 320 69V130H0Z"/>
        <path fill="none" stroke="#6ddadc" stroke-width="3" stroke-dasharray="9 6" d="M68 62Q160 120 254 62"/></svg>
        ${tank('水庫',st.lake,lake,7)}
        <div class="wa-flow">
          <span class="${gate?'flowing':''}">直放 ${gate} →</span>
          <span class="${st.inbound?'flowing':''}">昨電 ${st.inbound} →</span>
          <span class="${returnFlow?'flowing':''}">← 回收 ${returnFlow}</span>
        </div>
        ${tank('下游池',st.pond,pond,2)}
      </div>
      <div class="ex-line wa-goals">${goals.filter(([, , ,goal])=>goal>0).map(([name,n,add,goal])=>`<b class="${n+add>=goal?'met':''}">${name} ${n}+${add}/${goal}<progress max="${goal}" value="${n+add}"></progress></b>`).join('')}</div>
      <div class="ex-note">季末庫水 ≥ 2　·　城市優先用水</div>
      <div class="wa-adjust">${adjust}</div>
      <div class="ex-note">${st.notice||'直放 → 今天　　發電 → 明天'}</div>`,{extra,after(root){
      if(!ctx.changed||reduced())return;
      const from=levels(ctx.previous);
      root.querySelectorAll('.wa-tank>div').forEach((el,i)=>{
        const height=fill(from[i],i===0?7:2);
        if(height!==el.style.height)el.animate([{height},{height:el.style.height}],{duration:360,easing:'ease-out'});
      });
    }});
  }

  function alchemy(ctx){
    const {st,changed,previous,playSfx,a}=ctx,{control,finish,mine}=planning(ctx);
    const labels={S:'拆',X:'送',T:'收',M:'合','-':'等'};
    const tape=(role,name)=>`<div class="al-tape ${ctx.role===role?'my':''}"><b>${name}</b>${Array.from({length:st.ticks},(_,i)=>
      `<i data-beat="${i}" class="${i===st.plans[role].tape.length?'mk-next':''}">${labels[st.plans[role].tape[i]]||'·'}</i>`).join('')}</div>`;
    const stones=s=>[...s].map(c=>`<i class="al-${c}">${c}</i>`).join('')||'—';
    const initial=st.raw.map(raw=>({raw,hand:'',tray:'',product:''}));
    const bench=(b,i)=>`<div class="al-bench ${i===+!a?'mk-own':''}"><b>${i?'銀爐':'金爐'}・原料</b><div>${stones(b.raw)}</div>
      <div>手 ${stones(b.hand)}　盤 ${stones(b.tray)}</div>
      <div class="al-furnace">${stones(b.product)}</div><div>目標 ${stones(st.goal[i])}</div></div>`;
    const scene=frame=>frame.map(bench).join('');
    const keys=Object.entries(labels).map(([key,name])=>control(`<b aria-hidden="true">${({S:'⇣',X:a?'→':'←',T:'↑',M:'◆','-':'Ⅱ'})[key]}</b>${name}`,{tape:mine.tape+key},false,mine.tape.length>=st.ticks)).join('');
    const help='拆到手、送到對岸　·　收盤中、合手中';
    return finish(`<div class="al-hall">${scene(initial)}</div>
      <div class="al-both">${tape('A','金')}${tape('B','銀')}</div>
      <div class="ex-line ex-keys">${keys}${control('退格',{tape:mine.tape.slice(0,-1)},false,!mine.tape)}</div>
      <div class="ex-line"><button class="ex-btn" data-replay ${!st.frames.length?'disabled':''}>重播</button>
      <span class="ex-note">${st.notice||help}</span></div>`,{
      after(root){
        const hall=root.querySelector('.al-hall'),note=root.querySelector('.ex-note');
        let run=0;
        function replay(){
          const id=++run;
          function frame(k){
            if(id!==run||!root.isConnected)return;
            hall.innerHTML=scene(st.frames[k]);
            root.querySelectorAll('[data-beat]').forEach(el=>el.classList.toggle('active',+el.dataset.beat===k-1));
            const last=k===st.frames.length-1;
            note.textContent=last?(st.notice||'上次運轉結束'):'第 '+(k+1)+' 拍';
            if(k)playSfx('step');
            if(!last)setTimeout(()=>frame(k+1),reduced()?150:430);
          }
          frame(0);
        }
        root.querySelector('[data-replay]').onclick=replay;
        if(changed&&previous.run!==st.run&&st.frames.length)replay();
        else if(st.notice&&st.frames.length)hall.innerHTML=scene(st.frames.at(-1));
      }
    });
  }

  function cores({st,a,role,disabled,send,changed,playSfx,previous}){
    const j=+!a,active=st.turn===role,labels=['頻率','波形','符印'];
    const val=(k,n)=>[n+1,['∿','∧','⊓','⋀⋀'][n],['○','△','◇','✦'][n]][k];
    const row=(name,d)=>`<div class="ex-line"><b>${name}</b>${labels.map((l,i)=>`<span>${l}　<strong>${d?val(i,d[i]):'?'}</strong></span>`).join('')}</div>`;
    const wave=(r,color)=>{
      const [freq,shape,stamp]=st.dials[r];
      const points=Array.from({length:241},(_,n)=>{
        const u=(n/240*(1+freq)+stamp/4)%1;
        const y=[Math.sin(u*6.283),1-4*Math.abs(u-.5),u<.5?-1:1,2*u-1][shape];
        return n*1.3+','+(45-y*(r?23:32));
      });
      return `<polyline fill="none" stroke="${color}" stroke-width="2.4" points="${points.join(' ')}"/>`;
    };
    const dials=st.links[j].map((link,k)=>{
      const v=st.dials[j][k];
      const key=n=>`<button class="ex-btn" data-tune="${n*(k+1)}" ${disabled||!active?'disabled':''}>${n>0?'＋':'－'}</button>`;
      return `<div><b>${labels[k]}</b><div class="en-dial" style="--deg:${v*90}deg">${val(k,v)}</div>
      <div class="ex-line">${key(-1)}${key(1)}</div>
      <small>${MissionKit.icon('chain')}${labels[Math.abs(link)-1]} ${link>0?'同向':'反向'}</small></div>`;
    }).join('');
    return {
      body:`<div class="en-manual">${row('對室目標',st.manuals[role])}</div>
        <svg class="en-wave" viewBox="0 0 312 90">${wave(1-j,'#ffc571')}${wave(j,'#5dfff2')}</svg>
        <div class="ex-line"><span class="mk-wave-key">━━ 本室　<b>━━ 對室</b></span><b>${st.steps} 次校準</b></div>
        <div class="en-set ${active?'mk-turn':''}">${dials}</div>`,
      foot:`<span>${active?'輪到你校準':'等隊友校準'}</span><button class="ex-btn" data-undo ${disabled||active||!st.canUndo?'disabled':''}>退一步</button>`,
      bind(root){
        for(const b of root.querySelectorAll('[data-tune]'))b.onclick=()=>send('tune',{n:+b.dataset.tune});
        const undo=root.querySelector('[data-undo]');
        if(undo)undo.onclick=()=>send('undo');
        if(changed&&previous.steps!==st.steps){
          playSfx('key');
          if(!reduced())root.querySelectorAll('.en-dial').forEach((el,i)=>{
            const delta=previous.dials[j][i]-st.dials[j][i];
            if(delta)el.animate([{transform:'rotate('+(delta===3?-1:delta===-3?1:delta)*90+'deg)'},{transform:'none'}],360);
          });
        }
      }
    };
  }

  function symphony(ctx){
    const {st,a,role,changed,previous,playSfx}=ctx,{control,finish,mine}=planning(ctx);
    const manual=st.manuals[role];
    const pitches=['Do','Re','Mi','Sol','La'];
    const caption=n=>a?pitches[n]:(n+1)+'拍';
    const legend=Array.from({length:st.counts[+!a]},(_,i)=>`<b>${manual?.key[i]||'?'} ${caption(i)}</b>`).join('');
    const notes=[...st.plans.A.line].map((p,i)=>{
      const duration=+st.plans.B.line[i]+1;
      const bars=Array.from({length:duration},()=>'<i></i>').join('');
      return `<div><span style="bottom:${12+14*p}%">♪</span><b>${pitches[p]}</b><em>${bars}</em></div>`;
    }).join('');
    const edit=[...mine.line].map((c,i)=>{
      const n=(+c+1)%st.counts[+!a];
      return control(`<b aria-hidden="true">${a?'♪':'━'.repeat(+c+1)}</b>${caption(+c)}`,{line:mine.line.slice(0,i)+n+mine.line.slice(i+1)});
    }).join('');
    return finish(`<div class="sy-scroll"><div>${a?'節奏':'音高'}譜 → 隊友</div>
      <strong>${[...(manual?.code||'？')].map(c=>`<i>${c}</i>`).join('')}</strong></div>
      <div class="sy-staff">${notes}<svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><polyline/></svg></div>
      <div class="ex-line"><span>我的譯表</span>${legend}</div>
      <div class="ex-line sy-keys">${edit}</div>
      <div class="ex-line"><button class="ex-btn" data-play>▶ 試聽</button><span class="ex-note">${st.notice||'輕點 ↻ '+(a?'換音高':'換拍長')}</span></div>`,{
      after(root){
        let run=0;
        function play(){
          const id=++run,beats=root.querySelectorAll('.sy-staff>div');
          function note(i){
            if(!root.isConnected||id!==run)return;
            beats.forEach((el,j)=>el.classList.toggle('active',i===j));
          root.querySelectorAll('.sy-scroll i,.sy-keys button').forEach((el,j)=>el.classList.toggle('playing',j%st.n===i));
            const wave=root.querySelector('.sy-staff polyline');
            if(i>=st.n){wave.removeAttribute('points');return;}
            const duration=1+Number(st.plans.B.line[i]);
            const hz=+st.plans.A.line[i]+3;
            wave.setAttribute('points',Array.from({length:301},(_,n)=>n+','+(30+Math.sin(hz*n*Math.PI/150)*Math.sin(n*Math.PI/300)*24)).join(' '));
            if(!reduced())wave.animate([{opacity:1},{opacity:.2}],300*duration);
            playSfx('chime-'+st.plans.A.line[i]+'-'+duration);
            setTimeout(()=>note(i+1),300*duration);
          }
          note(0);
        }
        root.querySelector('[data-play]').onclick=play;
        if(changed&&previous.run!==st.run&&st.run)play();
        else if(changed&&a){
          const i=[...mine.line].findIndex((c,i)=>previous.plans.A.line[i]!==c);
          if(i>=0)playSfx('chime-'+mine.line[i]+'-1');
        }
      }
    });
  }
  return {render,names,dispose};
})();
