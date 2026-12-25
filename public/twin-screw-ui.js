// All positions stay in physical front coordinates until this view projects
// them. The enlarged controls and the drawing address the same fasteners.
window.TwinScrewUI=(()=>{
  const tags=[
    {A1:[4,2.15],A2:[8.5,5.3],B1:[4.3,5.4],B2:[9,2.08]},
    {A2:[11.5,3],B1:[18,4.1]},
    {A2:[10,7.6],A3:[10,13],B2:[21.5,5.2],B3:[10.7,11.5]},
  ];
  const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shape=side=>side==='A'?'十字':'六角';
  const head=side=>`<i class="ts-metal ts-${side}"><svg viewBox="0 0 32 32" aria-hidden="true">
    <path d="${side==='A'?'M13 5h6v8h8v6h-8v8h-6v-8H5v-6h8Z':'M6 16l5-9h10l5 9-5 9H11Z'}"
      fill="#12212b" stroke="#ffffff66" stroke-width="1.1" stroke-linejoin="round"/></svg></i>`;
  function machine({st,role,a,disabled,changed,previous,helpers,playSfx,send}){
    const b=st.board,level=st.floorIdx,done=st.completed||st.stageClear,spent=st.steps>=st.limit;
    const event=changed&&st.event?.revision===st.revision ? st.event : null;
    const motion=event?.role===role&&!reduce()?event:null;
    const side=a?'正面':'背面',dir=a?1:-1;
    const w=(b.width+2)*20,h=(b.height+2)*20;
    const X=x=>20*((a?x:b.width+1-x)+.5),Y=y=>20*(y+.5);
    const at=({x,y})=>`left:${100*X(x)/w}%;top:${100*Y(y)/h}%`;
    const own=b.sources.filter(src=>src.side===role);
    const targets=[...b.slots.filter(s=>s.side.includes(role)&&!s.owner&&s.open),
      ...b.eyes.filter(e=>e.side===role)];
    const locked=disabled||spent?'disabled':'';
    const id='ts'+role;
    const url=key=>`url(#${id}-${key})`;
    const text=(x,y,label,cls='')=>`<text class="${cls}" x="${X(x)}" y="${Y(y)}">${label}</text>`;
    const defs=`<defs>
      <linearGradient id="${id}-steel" x1="0" x2=".23" y1="0" y2="1">
        <stop stop-color="#acbbc2"/><stop offset=".09" stop-color="#758794"/>
        <stop offset=".49" stop-color="#526675"/><stop offset="1" stop-color="#304351"/>
      </linearGradient>
      <linearGradient id="${id}-brass" x1="0" x2=".15" y1="0" y2="1">
        <stop stop-color="#ffe5a7"/><stop offset=".24" stop-color="#dfa958"/>
        <stop offset=".78" stop-color="#996036"/><stop offset="1" stop-color="#f3c983"/>
      </linearGradient>
      <pattern id="${id}-grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M0 10H20M10 0V20" stroke="#7aaca9" stroke-opacity=".085"/>
        <circle cx="10" cy="10" r="1.35" fill="#577174" opacity=".65"/>
      </pattern>
      <pattern id="${id}-grain" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 1H4" stroke="#d2efff" stroke-opacity=".1"/>
      </pattern>
    </defs>`;
    function plate(p){
      const [l,t,r,v]=p.rect;
      const x=Math.min(X(l),X(r))-9,y=Y(t)-9,ww=20*(r-l)+18,hh=20*(v-t)+18;
      const edge=`x="${x}" y="${y}" width="${ww}" height="${hh}" rx="7"`;
      const [tx,ty]=tags[level][p.id];
      const vents=hh>=95&&ww>=115?[-1,0,1].map(i=>{
        const y0=y+hh*.72+i*7;
        return `<path d="M${x+ww*.32} ${y0+1.3}h${ww*.36}" stroke="#adc4cd" stroke-width="4" stroke-linecap="round"/>
          <path d="M${x+ww*.32} ${y0}h${ww*.36}" stroke="#1c303b" stroke-width="4" stroke-linecap="round"/>`;
      }).join(''):'';
      return `<rect ${edge} transform="translate(0 3)" fill="#08141e" stroke="#01090e" stroke-width="2"/>
        <rect ${edge} fill="${url('steel')}" stroke="#a7b1ae" stroke-width="1.4"/>
        <rect ${edge} fill="${url('grain')}"/>
        <rect x="${x+4}" y="${y+4}" width="${ww-8}" height="${hh-8}" rx="4" fill="none" stroke="#131e26" stroke-opacity=".6"/>
        <path d="M${x+8} ${y+3}h${ww-16}" stroke="#e7fcff" stroke-opacity=".6"/>
        ${p.pins.map(([xx,yy])=>`<circle cx="${X(xx)}" cy="${Y(yy)}" r="7" fill="#0b161c" stroke="#c8dbdd88" stroke-width="2"/>`).join('')}
        ${vents}${text(tx,ty,p.id,'ts-stamp')}`;
    }
    function arm(p){
      const [x,y]=p.P,[u,v]=p.Q,flat=y===v;
      const swinging=motion?.plate===p.id&&motion.angle;
      const pivot=motion?.pivot;
      const rotate=swinging?`<animateTransform attributeName="transform" type="rotate"
        values="${-motion.angle*dir} ${X(pivot.x)} ${Y(pivot.y)};${dir*3} ${X(pivot.x)} ${Y(pivot.y)};0 ${X(pivot.x)} ${Y(pivot.y)}"
        keyTimes="0;.87;1" calcMode="spline" keySplines=".45 0 .64 1;.3 0 .4 1" dur=".73s" repeatCount="1"/>`:'';
      const line=`M${X(x)} ${Y(y)}L${X(u)} ${Y(v)}`;
      const ends=[[x,y,'P'],[u,v,'Q']].map(([xx,yy,key])=>
        `<circle cx="${X(xx)}" cy="${Y(yy)}" r="8" fill="#192227" stroke="#fff1bc"/>
         ${text(flat?xx:xx-1.05,flat?yy-1.1:yy,key,'ts-letter')}`).join('');
      const eyes=level===2?[3,4,5].map(d=>{
        const ex=x+(u-x)*d/p.L,ey=y+(v-y)*d/p.L;
        return `<circle cx="${X(ex)}" cy="${Y(ey)}" r="5" fill="#222a2a" stroke="#ffd997"/>`;
      }).join(''):'';
      return `<g>${rotate}<path d="${line}" stroke-linecap="round" stroke="#17140e" stroke-width="25"/>
        <rect x="${Math.min(X(x),X(u))-10.5}" y="${Math.min(Y(y),Y(v))-10.5}"
          width="${Math.abs(X(x)-X(u))+21}" height="${Math.abs(Y(y)-Y(v))+21}" rx="10.5" fill="${url('brass')}" stroke="#f4d39c"/>
        <path d="${line}" stroke="#654324" stroke-opacity=".42" stroke-width="6"/>
        ${ends}${eyes}${text(flat?(x+u)/2:x-1.6,flat?y-1.1:(y+v)/2,p.id,'ts-letter')}</g>`;
    }
    function parts(p) {return p.rect?plate(p):arm(p);}
    const layers=b.plates.filter(p=>p.id[0]===role).reverse().map(parts).join('');
    const falling=motion?.kind==='drop'&&previous.board.plates.find(p=>p.id===motion.plate);
    const ruler=level===2?Array.from({length:13},(_,i)=>{
      const row=i+3;
      return `<path d="M${X(.8)} ${Y(row)}h${dir*7}" stroke="#f9d290" stroke-width="2"/>
        ${text(.1,row,row,'ts-scale')}`;
    }).join(''):'';
    const pedals=b.pedals.filter(p=>p.id[0]===role).map(p=>{
      const lit=b.hits.includes(p.id);
      const label=p.key;
      const color=lit?'#79ffca':'#ffe092';
      return `<g class="ts-pedal ${lit?'on':''}">
        <path d="M${X(p.x+.52)} ${Y(p.y)}h${dir*25}" stroke="${color}" stroke-width="2" stroke-dasharray="4 2"/>
        <path d="M${X(p.x)} ${Y(p.y)-10}l10 10-10 10-10-10Z" stroke="${color}" fill="none" stroke-width="2"/>
        ${text(p.x+2.6,p.y,label+(lit?'✓':'◇'),'ts-letter')}</g>`;
    }).join('');
    const seats=b.slots.filter(s=>s.side.includes(role)&&!s.open).map(s=>
      `<g transform="translate(${X(s.x)} ${Y(s.y)})"><circle r="8" fill="#10181c" stroke="#687a79" stroke-width="2"/>
       <path d="M-5 5l10-10" stroke="#84918b" stroke-width="2"/></g>`).join('');
    const tails=b.slots.filter(s=>s.owner&&s.owner!==role).map(s=>
      `<g data-ts-tail="${s.id}" transform="translate(${X(s.x)} ${Y(s.y)})"><circle r="8" fill="#18212a" stroke="${a?'#ffa761':'#8ad7ff'}" stroke-width="2"/>
        <path d="M-4-3h8m-9 3H5m-9 3h8" stroke="#b0b8b6" stroke-width="1.8"/></g>`).join('');
    const face=`<svg class="ts-layout" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${defs}
      <rect width="${w}" height="${h}" fill="${url('grid')}"/>
      ${seats}${layers}${ruler}${pedals}${tails}
      ${falling?`<g class="ts-falling">${parts(falling)}</g>`:''}
    </svg>`;
    const label=pin=>pin.plate?pin.id.replace('#','·'):pin.id;
    function control(p,isSource,rack){
      const axis=!isSource&&p.plate;
      const adjacent=[...own,...targets].some(o=>o!==p&&Math.hypot(o.x-p.x,o.y-p.y)<=1);
      const title=isSource?`取下 ${label(p)} ${shape(role)}螺絲`:
        axis?'回鎖副軸 '+p.id:p.id==='S'?'共用孔 S':'停放孔 '+p.id;
      const key=isSource?'from':'to';
      const tag=axis?'軸 '+p.id.split('@')[1]:p.id==='S'?'共用 S':label(p);
      const icon=isSource?head(role):`<i class="ts-recess">${axis?p.id.split('@')[1]:p.id}</i>`;
      const lit=event?.to===p.id&&isSource?' seated':'';
      return `<button class="ts-key ts-${role} ${rack?'ts-large':'ts-spot'} ${axis?'axis':''} ${adjacent?'dense':''}${lit}" type="button"
        data-ts-${key}="${p.id}" ${isSource?'aria-pressed="false"':''} aria-label="${title}"
        ${rack?'':`style="${at(p)}" tabindex="-1"`} ${locked}>${icon}${rack?`<small>${tag}</small>`:''}</button>`;
    }
    const drawControls=rack=>[own.map(p=>control(p,true,rack)).join(''),targets.map(p=>control(p,false,rack)).join('')];
    const [pins,holes]=drawControls(false),[pick,place]=drawControls(true);
    const count=b.slots.filter(s=>s.owner).length;
    const vote=st.undoBy,reset=st.resetBy;
    const hit=event&&b.hits.find(key=>!previous.board.hits.includes(key));
    const note=done?'全部板件已卸下':spent?'步數已用完，請共同重置本層':reset?reset+' 提議重置本層':
      vote?vote+' 提議退一步，步數不退還':event?.kind==='undo'?'已退一步，步數不退還':
      hit?`${hit.slice(0,2)} 觸發 ${hit.endsWith('↓')?'Q':'P'} 踏板 · ${level===2&&['B1↓','A1★'].includes(hit)?'副軸座解鎖':'停放孔解鎖'}`:
      event?.kind==='brace'?'副軸已固定，拆掉其中一端即可鬆開':
      level===0?'點取或拖曳螺絲到空孔，兩面共用 S':
      level===1?'留一端作軸，避開對面凸出的螺絲':
      '取回停放的螺絲鎖副軸，拆原軸翻半圈';
    const body=`<div class="ts-meter"><b>${role} ${side} · ${shape(role)}</b>
        <span>歸位 <strong>${count}/${b.slots.length}</strong></span><span>剩餘 <strong>${st.limit-st.steps}</strong> 步</span></div>
      <div class="ts-bed ${level===0?'short':''}" style="--grid:${w/20};aspect-ratio:${w}/${h}">${face}${pins}${holes}</div>
      <div class="ts-note" role="status">${note}</div>
      <div class="ts-bank">
        <div class="ts-groove"><span>取下</span>${pick||'<small>沒有露出的螺絲</small>'}</div>
        <div class="ts-groove"><span>放入</span>${place||'<small>目前沒有空孔</small>'}</div>
      </div>`;
    const foot=`<span class="ts-legend">${level===0?'S 共用孔　⊘ 封閉':'◇ 踏板　◉ 對側螺尾'}</span>
      <button type="button" class="ex-btn" data-ts-undo ${!st.canUndo?'disabled':locked}>${vote===role?'撤回提議':vote?'同意退回':'退一步'}</button>`;

    function bind(root){
      const one=q=>root.querySelector(q),all=q=>[...root.querySelectorAll(q)];
      const feedback=one('.ts-note');
      const undo=one('[data-ts-undo]');
      if (event&&!done) playSfx(hit?'key':event.angle?'scale-swing':event.kind==='drop'?'scale-settle':'coin');
      if (locked) return;
      let selected=null,busy=false;
      const canPlace=(p,dst)=>!dst.plate||!p.plate;
      function show(pin){
        selected=pin;
        for (const tail of all('.jammed')) tail.classList.remove('jammed');
        for (const btn of all('[data-ts-from]')) btn.setAttribute('aria-pressed',String(btn.dataset.tsFrom===pin?.id));
        for (const btn of all('[data-ts-to]')) btn.classList.toggle('target',!!pin&&canPlace(pin,targets.find(h=>h.id===btn.dataset.tsTo)));
        feedback.textContent=pin?`已選 ${label(pin)}　點選空孔，或再點一次取消`:note;
      }
      function reject(message){
        feedback.textContent=message;
        playSfx('wrong');
        const bed=one('.ts-bed');
        for (const tail of all('[data-ts-tail]')) {
          tail.classList.toggle('jammed',message.includes('撞到 '+tail.dataset.tsTail+' 孔'));
        }
        if (!reduce()) bed.animate([{transform:'translateX(0)'},{transform:'translateX(-5px)'},{transform:'translateX(4px)'},{transform:'translateX(-2px)'},{transform:'translateX(0)'}],490);
      }
      function placePin(pin,dest){
        if (!root.isConnected||busy||!dest) return;
        if (!pin) return reject('請先選取一顆螺絲。');
        if (!canPlace(pin,dest)) return reject('請從停放孔取螺絲回鎖。');
        busy=true;
        show(pin);
        feedback.textContent=`${label(pin)} → ${dest.id}　鎖入中`;
        for (const to of all('[data-ts-to]')) if (to.dataset.tsTo===dest.id) to.classList.add('pending');
        send('move',{from:pin.id,to:dest.id},res=>{
          if (!root.isConnected) return;
          busy=false;
          if (!res||res.error) {
            for (const to of all('.pending')) to.classList.remove('pending');
            reject(res?.error||'未能同步，請重試。');
          }
        });
      }
      undo.onclick=()=>{if(!busy)send('undo');};
      for (const btn of all('[data-ts-to]')) btn.onclick=()=>placePin(selected,targets.find(h=>h.id===btn.dataset.tsTo));
      for (const btn of all('[data-ts-from]')) {
        const pin=own.find(p=>p.id===btn.dataset.tsFrom);
        const tap=()=>{
          if (busy||!root.isConnected) return;
          show(selected===pin?null:pin);
          playSfx('scale-lift');
        };
        btn.onclick=e=>{if(!e.detail)tap();};
        helpers.bindDragAndTap(btn,{
          dragButton:true,dropRoot:root,dropSlop:0,dropSelector:'[data-ts-to]',
          preferTouchTarget:()=>true,onTap:tap,
          onDrop:zone=>placePin(pin,targets.find(h=>h.id===zone.dataset.tsTo)),
        });
      }
    }
    return {body,foot,bind};
  }
  return machine;
})();
