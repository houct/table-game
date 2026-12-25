window.SoloUI=(()=>{
  const views=new WeakMap();
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  function render(container,card,st,isOwner,isSolved,onAction,helpers){
    const {tutBtnHtml,playSfx}=helpers;
    const previous=views.get(container);
    const same=previous?.state.type===st.type&&previous.state.floorIdx===st.floorIdx&&previous.root.isConnected;
    const changed=same&&previous.state.revision+1===st.revision;
    const ui=same?previous.ui:{};
    const locked=!isOwner||isSolved||st.completed||!!st.stageClear;
    const disabled=locked?'disabled':'';
    const send=(op,args={})=>onAction(op,{...args,floorIdx:st.floorIdx,revision:st.revision});
    const actions=[];
    function button(name,fn,{on,block,primary}={}){
      const index=actions.push(fn)-1;
      return `<button class="ex-btn ${on?'on':''} ${primary?'ex-primary':''}" data-act="${index}" ${locked||block?'disabled':''}>${name}</button>`;
    }
    const view={'clockwork':workshop,'crystal-mine':mine,'lost-gallery':gallery,'sandwich-flip':window.FieldGames?.sandwich}[st.type](
      {st,ui,send,helpers,locked,disabled,button,changed,prev:previous?.state});
    container.innerHTML=`<section class="mg-apparatus expedition ${st.type}">
      <div class="mg-top-bar"><strong>${st.floorIdx+1}/3　${st.floorTitle}</strong>${view.title}${tutBtnHtml()}</div>
      ${view.body}
      <div class="ex-note" role="status">${st.notice||view.help}</div>
      <div class="ex-line ex-foot">${st.stageClear?`<button data-next class="ex-btn ex-primary" ${isOwner?'':'disabled'}>前往 ${st.stageClear.nextFloorTitle} →</button>`:view.foot}</div>
    </section>`;
    const root=container.querySelector('.expedition');
    views.set(container,{state:st,root,ui});
    for(const b of root.querySelectorAll('[data-act]'))b.onclick=actions[b.dataset.act];
    const next=root.querySelector('[data-next]');
    if(next)next.onclick=()=>send('nextFloor');
    view.bind(root);
    if(changed){
      if(st.stageClear||st.completed)playSfx('floor-up');
      else if(st.notice)playSfx('wrong');
      else playSfx('step');
    }
  }
  function workshop({st,ui,helpers,locked,send,button,changed,prev}){
    const {main,sub,loop}=st;
    const length=main.length+sub.length;
    const program=main.replaceAll('P',sub).repeat(loop);
    const symbols={F:'↑',L:'↶',R:'↷',P:'副'};
    if(locked||st.halt)ui.run=false;
    const part=ui.part||'main';
    function edit(patch){
      ui.run=false;
      send('write',{main,sub,loop,...patch});
    }
    const addresses=[...main].flatMap((cmd,i)=>cmd==='P'?
      [...sub].map((_,j)=>({main:i,sub:j})):[{main:i}]);
    const current=addresses[(st.pc-1)%addresses.length];
    const row=(k,name)=>`<button type="button" class="cw-track ${part===k?'selected':''}" data-track="${k}" aria-pressed="${part===k}" ${locked?'disabled':''}>
      <b>${name}</b>${Array.from({length:st[k].length+8-length},(_,i)=>{
        const c=st[k][i];
        return `<i class="${c?current?.[k]===i?'active':'':'free'}">${symbols[c]|| (i===st[k].length&&part===k?'＋':'')}</i>`;
      }).join('')}</button>`;
    const tiles=[...st.map].map((c,i)=>`<div data-surface="${c}" class="${c==='#'?'wall':''} ${st.lit.includes(i)?'lit':''}">${c==='*'?'⚙':c==='T'?'↻':c==='I'?'⇈':''}${st.exit===i?'<small>出口</small>':''}</div>`).join('');
    const guard=`<svg viewBox="0 0 52 52" style="left:${20*(st.pos%5)}%;top:${20*Math.floor(st.pos/5)}%;--dir:${st.dir*90}deg">
      <g stroke="#251818" stroke-width="2"><path fill="#f6ba5a" d="M8 26H3v14h5m36-14h5v14h-5M15 33h22v13H15Z"/>
      <rect x="8" y="9" width="36" height="27" rx="9" fill="#ffe0a0"/><rect x="11" y="16" width="30" height="13" rx="6" fill="#38251c"/></g>
      <path d="M20 22h1m10 0h1" stroke="#9ffff9" stroke-width="6" stroke-linecap="round"/>
      <path d="M26 0 18 8H34Z" fill="#97fff6"/></svg>`;
    const blocked=!main||main.includes('P')&&!sub||st.halt;
    const keys=Object.entries(symbols).map(([c,s])=>button(s+({F:'進',R:'右',L:'左',P:'程'})[c],
      ()=>edit({[part]:st[part]+c}),{block:length>=8||part==='sub'&&c==='P'})).join('');
    return {title:`<b>齒輪 ${st.lit.length}/${st.map.split('*').length-1}</b>`,
      body:`<div class="cw-grid">${tiles}${guard}</div>
        <div class="ex-line"><span>指令 ${length}/8</span><span>進度 ${st.pc}/${program.length}</span>
        ${button('迴圈 ×'+loop,()=>edit({loop:loop%4+1}))}</div>
        <div class="cw-list">${row('main','主') }${row('sub','副')}</div>
        <div class="ex-line ex-keys">${keys}${button('退格',()=>edit({[part]:st[part].slice(0,-1)}),{block:!st[part]})}</div>`,
      help:'主、副共用 8 格　·　⚙ 全亮 → 出口',
      foot:button('清空',()=>edit({main:'',sub:'',loop:1}))+button('回起點',()=>{ui.run=false;send('rewind');})+
        button('單步',()=>{ui.run=false;send('step');},{block:blocked})+
        button(ui.run?'暫停':'執行',e=>{
          ui.run=!ui.run;
          if(ui.run)send('step');else e.currentTarget.textContent='執行';
        },{block:blocked,primary:true}),
      bind(root){
        root.querySelectorAll('[data-track]').forEach(el=>{
          if(!locked)el.onclick=()=>{ui.part=el.dataset.track;helpers.playSfx('pop');helpers.refresh();};
        });
        if(changed&&!reduced()&&st.pc>prev.pc){
          const bot=root.querySelector('.cw-grid svg');
          const from=(prev.dir-st.dir+6)%4-2;
          bot.animate([{transform:`translate(${(prev.pos%5-st.pos%5)*100}%,${(Math.floor(prev.pos/5)-Math.floor(st.pos/5))*100}%) rotate(${(st.dir+from)*90}deg)`},
            {transform:`rotate(${st.dir*90}deg)`}],{duration:300,easing:'ease-out'});
        }
        if(ui.run&&!blocked&&!locked)setTimeout(()=>{if(root.isConnected&&ui.run)send('step');},390);
      }};
  }
  function mine({st,ui,helpers,locked,send,button,changed,prev}){
    const d=st.radius*2+1,count=st.marks.filter(m=>m===1).length;
    const id=c=>String.fromCharCode(c.r+65)+(c.q+1);
    const marked=ns=>ns.filter(i=>st.marks[i]===1).length;
    const crystal=`<svg viewBox="0 0 40 46"><path fill="#ba98ff" d="M20 1 35 13 31 34 20 45 7 33 4 13Z"/>
      <path fill="#feeaff" d="M20 1 16 14 4 13Z"/><path fill="#7ddaff" d="M20 1 35 13 23 15Z"/>
      <path fill="#674ef5" d="M4 13 16 14 20 45 7 33ZM23 15 35 13 31 34 20 45Z"/>
      <path fill="#c9fffe" d="M16 14 23 15 20 45Z"/></svg>`;
    const hex=st.cells.map((c,i)=>{
      const k=c.neighbors?marked(c.neighbors):null,m=st.marks[i];
      const style=`left:${(c.q+(c.r-st.radius)/2)*100/d}%;top:${c.r*100/(d+.33)}%;`;
      return `<button data-hex="${i}" style="${style}" class="mi-hex ${c.neighbors?'digit':m?'mark'+m:''} ${k>c.value?'over':k===c.value?'done':''}" aria-label="${id(c)} ${c.neighbors?'周邊 '+k+' / '+c.value:['未知','水晶','排除'][m]}">
        <span>${id(c)}</span>${c.neighbors?c.value:m===1?crystal:m===2?'×':''}</button>`;
    }).join('');
    return {title:`<b>水晶 ${count} / ${st.total}</b>`,
      body:`<div class="mi-cave" style="--d:${d}">${hex}</div>
        <div class="ex-line mi-tools"><button class="ex-btn" data-mode="1">◆ 水晶</button><button class="ex-btn" data-mode="2">× 排除</button></div>`,
      help:'點數字看鄰格　·　橫排看字母，斜列看數字',
      foot:button('清空標記',()=>send('reset'))+button('開採水晶',()=>send('extract'),{primary:true,block:count!==st.total}),
      bind(root){
        ui.mode??=1;
        const tools=root.querySelectorAll('[data-mode]');
        const choose=n=>{ui.mode=n;tools.forEach(t=>t.classList.toggle('on',+t.dataset.mode===n));};
        tools.forEach(t=>t.onclick=()=>choose(+t.dataset.mode));choose(ui.mode);
        const cells=root.querySelectorAll('[data-hex]');
      const note=root.querySelector('.ex-note'), hint=note.textContent;
      function focusRing(){
        const center=st.cells[ui.focus];
        cells.forEach((cell,j)=>{
          cell.classList.toggle('focus',!!center?.neighbors?.includes(j));
          if(st.cells[j].neighbors)cell.setAttribute('aria-pressed',String(ui.focus===j));
        });
        if(!st.notice)note.textContent=center?.neighbors?`${id(center)} 周圍　◆ ${marked(center.neighbors)} / ${center.value}`:hint;
      }
        cells.forEach((el,i)=>{
          const c=st.cells[i];
          if(changed&&prev.marks[i]!==st.marks[i]&&!reduced())el.animate([{transform:'scale(.7)'},{transform:'scale(1)'}],320);
          el.onclick=()=>{
            if(c.neighbors){
              ui.focus=ui.focus===i?null:i;
              helpers.playSfx('pop');focusRing();
            }else if(!locked)send('mark',{index:i,mark:ui.mode===st.marks[i]?0:ui.mode});
          };
        });
        focusRing();
      }};
  }

  function gallery({st,ui,locked,send,button,helpers,changed,prev}){
    const {bindDragAndTap}=helpers;
    const name=i=>String.fromCharCode(i+65);
    // Each painting carries its current outgoing object, including the near view.
    const motifs={
      水:'<path d="M0-14Q-17 5-6 11Q0 15 6 11Q17 5 0-14" fill="#72e4ff"/><path d="M-5 1q-4 6 3 8" stroke="white" fill="none"/>',
      雨:'<path d="M-13-2Q-16-9-8-9Q-3-19 5-10Q14-11 13-2Z" fill="#edeeff"/><path d="M-7 1l-4 8m12-8-4 11M9 1 5 9" stroke="#a2efff" stroke-width="3"/>',
      葉:'<path d="M-10 10Q-12-9 12-12Q11 9-10 10" fill="#aeef98"/><path d="M-13 13 7-7" stroke="#458769" stroke-width="2"/>',
      芽:'<path d="M0 13V0Q-12 2-12-9Q-2-9 0 0Q1-12 13-12Q12 1 0 0" fill="#bcffa2" stroke="#b6e771" stroke-width="2"/>',
      花:Array.from({length:6},(_,i)=>`<ellipse fill="#ffa6bc" cy="-7" ry="7" rx="4" transform="rotate(${i*60})"/>`).join('')+'<circle r="5" fill="#ffc963"/>',
      火:'<path d="M0-15Q13-2 9 7Q3 16-7 10Q-13 7-9-6L-6 1Q0-5 0-15" fill="#fa8746"/><path d="M0-3Q-8 9 0 11Q9 9 0-3" fill="#ffe983"/>',
      風:'<path d="M-13-6H3q8 0 4-6M-14 0H8q8 0 5-5M-9 6H2q8 0 4 6" stroke="#c4fff3" stroke-width="3" fill="none"/>',
      潮:'<path d="M-15 8Q-6 3-5-3Q-2-15 13-7Q2-5 7 1L15 8Z" fill="#79cfea" stroke="#d5f9ff" stroke-width="2"/>',
      日:'<circle r="10" fill="#fff287"/><circle r="14" fill="none" stroke="#ffb84e" stroke-width="2" stroke-dasharray="3 3"/>',
      月:'<path d="M5-13A13 13 0 1 0 12 5Q-9 6 5-13" fill="#fff0ad"/>',
      雷:'<path d="M1-14-10 2H-2L-6 15 11-4H3L9-14Z" fill="#ffe678"/>',
      匙:'<circle cx="5" cy="-5" r="6" stroke="#ffe29c" stroke-width="4" fill="none"/><path d="M1-1-11 11m4-4 5 5" stroke="#ffe29c" stroke-width="4"/>',
      金:'<path d="M-14 7-9-5H7L14 7Z" fill="#f59b3d"/><path d="M-9-5 0-10H12L7-5Z" fill="#ffe298"/>',
      門:'<path d="M-10 13V-4A10 10 0 1 1 10-4V13Z" fill="#39213f" stroke="#ffe09c" stroke-width="3"/><circle cx="5" cy="3" r="2" fill="#ffd86f"/>',
    };
    function painting(i){
      const [input,output]=st.tiles[i][st.zoom[i]];
      const ink=['#d28e63','#788c88','#78768b','#518092','#b87979','#64897e'][i];
      const x=34+i*7;
      return `<div class="ga-paint" data-tile="${i}"><svg viewBox="0 0 100 74" preserveAspectRatio="xMidYMid slice">
        <g style="transform-origin:${x}% 40%;transform:scale(${st.zoom[i]?1.65:1})">
        <rect width="100" height="74" fill="${ink}"/>
        <circle cx="${x}" cy="32" r="18" fill="#261838" opacity=".22"/>
        <path d="M0 55L${90-x/2} 12 100 55V74H0Z" fill="#344458" opacity=".58"/>
        <path d="M0 43Q22 30 53 52T100 42V74H0Z" fill="#142c3a"/>
        <path d="M16 51L24 23 32 51H11L24 32 36 55H16Z" fill="#0e2231"/>
        <path d="M0 57H100M0 62H80M40 67H90" stroke="#ffdf9a" opacity=".65"/>
        <g transform="translate(${x} 32) scale(.88)" style="filter:drop-shadow(0 1px 2px #161624)">${motifs[output]}</g></g></svg><small>${name(i)} ${st.zoom[i]?'近':'遠'}</small><b>${input} → ${output}</b></div>`;
    }
    const slots=st.order.map((i,j)=>`<div class="ga-slot ${i===null?'vacant':''}" data-slot="${j}">${i===null?j+1:painting(i)}</div>`).join('');
    const tray=st.tiles.map((_,i)=>st.order.includes(i)?`<div>${name(i)}</div>`:painting(i)).join('');
    function place(tile,slot){
      if(tile==null||locked)return;
      ui.selected=null;
      send('place',{tile,slot});
    }
    const selected=ui.selected;
    const progress=st.order.filter(n=>n!==null).length;
    return {title:`<b>${st.start} → ${st.goal}</b>`,
      body:`<div class="ga-wall">${slots}${st.n===4?'<div class="ga-guide">① → ② → ③<br>④ ↵</div>':''}</div>
      <div class="ex-line"><span>${selected==null?'已掛 '+progress+' / '+st.n:'選取 '+name(selected)}</span>
      ${button(selected!=null && st.zoom[selected]?'－ 拉遠':'＋ 拉近',()=>send('zoom',{tile:selected}),{block:selected==null})}
      ${button('取下',()=>place(selected,-1),{block:selected==null||!st.order.includes(selected)})}</div>
      <div class="ga-tray" data-slot="-1">${tray}</div>`,
      help:'依序接光　·　選畫後可拉近或拉遠',
      foot:button('復原畫架',()=>{ui.selected=null;send('reset');})+button('投射光線',()=>send('shine'),{block:st.order.includes(null),primary:true}),
      bind(root){
        root.querySelectorAll('.ga-slot').forEach((el,j)=>{
          if(!el.children.length)el.onclick=()=>place(selected,j);
          if(j===st.reach)el.classList.add('blocked');
          if(j<st.reach){
            if(changed&&!reduced())el.style.animationDelay=j*170+'ms';
            el.classList.add('lit');
            if(changed&&!reduced())setTimeout(()=>{
              if(root.isConnected)helpers.playSfx('chime-'+(j%5)+'-1');
            },j*170);
          }
        });
        root.querySelectorAll('[data-tile]').forEach(el=>{
          const i=+el.dataset.tile;
          el.classList.toggle('selected',selected===i);
          if(changed&&prev.zoom[i]!==st.zoom[i]&&!reduced())el.querySelector('svg g').animate([
            {transform:st.zoom[i]?'scale(1)':'scale(1.65)'},{transform:st.zoom[i]?'scale(1.65)':'scale(1)'}],440);
          bindDragAndTap(el,{disabled:locked,dropRoot:root,dropSelector:'[data-slot]',dropSlop:0,
            onTap:()=>{
              if(selected!=null&&i!==selected&&st.order.includes(i))place(selected,st.order.indexOf(i));
              else{ui.selected=i===selected?null:i;helpers.refresh();}
            },onDrop:target=>place(i,+target.dataset.slot)});
        });
      }};
  }
  return {render,dispose:container=>views.delete(container)};
})();
