// Shared shaft, independent brake handles. All legal load changes, weights and
// locks come from the server. Only selection and the manifest live in this view.
window.TwinLiftUI = (() => {
  const paint = {
    gold:['#ffcb49','M11 9h10l3 7-8 8-8-8z'], blue:['#72c5ff','M16 6l7 9-7 10-7-10z'],
    green:['#77df97','M9 12h4V8h6v4h4v7h-4v4h-6v-4H9z'],
    red:['#ff826a','M16 6l8 16H8z'], purple:['#ce9bfd','M16 7l8 5v9l-8 4-8-4v-9z'],
    orange:['#ff9c46','M8 8h16v16H8z'],
  };
  paint.test=paint.gold;
  paint.supply=paint.blue;
  function boxIcon(id,kg) {
    const [color,shape]=paint[id];
    return `<svg class="tl-crate" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="2" width="30" height="29" rx="4" fill="#141b20"/>
      <path d="M2 6l4-4h21l3 4v21H2z" fill="${color}"/>
      <path d="M2 6h28M5 3h21" stroke="#fff" opacity=".48" stroke-width="2"/>
      <path d="M3 27h26v3H3zM5 7v20M27 7v20" stroke="#121b22" stroke-opacity=".4" stroke-width="2"/>
      <path d="${shape}" fill="#202d36" stroke="#202d36" stroke-linejoin="round" stroke-width="3"/>
      <text x="16" y="21" text-anchor="middle" font-family="system-ui" font-size="13" font-weight="900" fill="#fff">${kg||'?'}</text>
    </svg>`;
  }
  const pulley = `<svg class="tl-wheel" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="18" fill="#132329" stroke="#674125" stroke-width="3"/>
    <g stroke="#cb9350" stroke-width="4"><path d="M20 4v32M4 20h32M9 9l22 22M9 31L31 9"/>
    <circle cx="20" cy="20" r="15" fill="none"/></g>
    <circle cx="20" cy="20" r="6" fill="#503a2e" stroke="#ffe4a1" stroke-width="2"/>
    <circle cx="20" cy="20" r="2" fill="#dca65c"/></svg>`;
  const label = s => s.length===2 ? s[0]+'-L'+s[1] : s+' 梯';
  const floors = [5,4,3,2,1];
  const instructions = [
    '檢測箱二選一，在 A-L4 自動卸下。中央各加掛一枚 1 或 2 kg 配重，離站後鎖定。',
    '自行決定是否取貨。到站自動卸貨，可在取貨站把原箱放回。底重 A 1 kg，B 2 kg。',
    '各限兩箱。L3 可送給對方，或暫存一箱。綠件固定在 A 梯。黃綠須同站交付才會放出紫、橙箱。',
  ];
  function manifest(st) {
    const p=st.position;
    const rows=Object.entries(p.boxes).map(([id,b])=>{
      const place = {locked:b.requires==='blue'?'交藍解鎖':'交黃綠解鎖',dock:'待取',P:'平台',done:'已交付',A:'A 梯',B:'B 梯'}[b.loc];
      return `<div class="tl-entry ${b.loc==='done'?'done':''}">${boxIcon(id,b.kg)}
        <strong>${b.name}<small>${b.kg||'1 或 2'} kg ${b.fixed?'· 固定':''}</small></strong>
        <span>${label(b.from)} → ${label(b.to)}</span><b>${place}</b></div>`;
    }).join('');
    return `<section class="tl-sheet" role="dialog" aria-label="本層貨單" hidden>
      <header>${st.floorTitle} · 貨單<button class="ex-btn" data-tl-close>關閉 ✕</button></header>
      <p>送齊貨物，A 到 L5，B 到 L1。每次走一站。</p>
      ${rows}
      <p>${instructions[st.floorIdx]}</p>
      <p>重梯下降，重量差限 1～2 kg。退一步需雙方同意，步數不退還。</p>
    </section>`;
  }

  return function board({st,role,other,disabled,send,changed,previous,helpers,ui,playSfx}) {
    const p=st.position, g=st.gauge, boxes=Object.entries(p.boxes), controls=st.controls[role];
    const clear=st.completed || st.stageClear;
    const event=changed && st.event?.revision===st.revision ? st.event : null;
    const moving=event && ['drive','back'].includes(event.op);
    const delivered=event?.delivered || [];
    const dir=moving ? p.stop-previous.position.stop : 0;
    const shut=!!g.reason || !!clear;
    const stop=side=>side==='A'?p.stop:6-p.stop;
    const progress=boxes.filter(([,b])=>b.loc==='done').length;
    const reset=st.resetBy, undo=st.undoBy;
    const own=st.confirmed[role], waiting=st.confirmed[other];
    const ended=st.steps>=st.limit;
    const title = g.diff>0?'A ↑  B ↓':'A ↓  B ↑';
    function meter(side) {
      const kg=side==='B' && !p.base.B && !st.floorIdx ? '—' : g[side];
      const cap=st.capacity ? '/'+st.capacity[side] : '';
      return `<div class="tl-meter tl-${side}"><strong>${side}${role===side?' · 我':' 梯'}</strong>
        <b>${kg}${cap}<small> kg</small></b><i class="${st.confirmed[side]?'lit':''}">${st.confirmed[side]?'✓':''}</i></div>`;
    }
    function cargo(id,b) {
      const canMove=!disabled && controls.some(c=>c.key===id && !c.blocked);
      const text=`${b.name} ${b.kg} kg，送至 ${label(b.to)}${b.fixed?'，固定':''}`;
      return `<button type="button" class="tl-item ${b.fixed?'fixed':''} ${event?.key===id?'loaded':''}" data-tl-box="${id}"
        title="${text}" aria-label="${text}" ${canMove?'':'disabled'}>${boxIcon(id,b.kg)}</button>`;
    }
    function dock(side,n) {
      const here=side+n;
      const waitingBox=boxes.find(([,b])=>b.from===here && ['dock','locked'].includes(b.loc));
      const delivery=boxes.filter(([,b])=>b.to===here);
      const gear=!st.floorIdx && (n===3 || here==='B5');
      const goal=here==='A5'||here==='B1';
      let content='';
      if (waitingBox) {
        const [id,b]=waitingBox;
        if (b.loc==='locked') content=`<small>${b.requires==='blue'?'交藍':'交黃綠'}<br>解鎖</small>`;
        else if (id==='test') content='<small>檢測箱<br>1／2</small>';
        else content=cargo(id,b);
      } else if (gear) {
        const kg=n===3?p.trim[side]:p.base.B;
        content=`<small>${n===3?'配重':'起步'}<br>${kg?'+'+kg:n===3?'1／2':'3／4'}</small>`;
      } else if (delivery.length) {
        content=delivery.map(([id,b])=>`<i class="tl-receive ${b.loc==='done'?'done':''}">${b.loc==='done'?'✓':boxIcon(id,b.kg)}</i>`).join('');
      } else if (goal) content='<small>終點</small>';
      return `<div class="tl-dock ${goal?'goal':''}" ${n===stop(side)&&side===role?'data-tl-zone="dock"':''}>${content}</div>`;
    }
    function lane(side) {
      const n=stop(side);
      const carried=boxes.filter(([,b])=>b.loc===side);
      const off=delivered.filter(id=>p.boxes[id].to[0]===side);
      const arrow=shut?'':(g.diff>0)===(side==='A')?'↑':'↓';
      return `<div class="tl-lane tl-${side}" style="--track:${(5-n)*20}%;--offset:${(side==='A'?dir:-dir)*100}%">
        <div class="tl-rope"></div>
        <div class="tl-car ${side===role?'mine':''}" data-tl-zone="${side}" aria-label="${side} 梯 L${n}">
          <div class="tl-cabin"><b>${side}${arrow}</b>
            ${carried.map(([id,b])=>cargo(id,b)).join('')}
            ${off.map(id=>`<i class="tl-unload">${boxIcon(id,p.boxes[id].kg)}</i>`).join('')}
            ${!carried.length?`<small class="${off.length?'after-unload':''}">${p.trim[side]?'＋'+p.trim[side]:'L'+n}</small>`:''}
          </div>
        </div>
      </div>`;
    }
    const shelf=boxes.find(([,b])=>b.loc==='P');
    const middle=floors.map(n=>n===3&&st.capacity ?
      `<div class="tl-platform" data-tl-zone="P"><small>L3 平台</small>${shelf?cargo(...shelf):'<b>空</b>'}</div>` :
      `<div class="tl-level ${[stop('A'),stop('B')].includes(n)?'active':''}"><span>L${n}</span></div>`).join('');
    function button(c) {
      const b=p.boxes[c.key];
      const icon=b?boxIcon(c.key,b.kg):c.kind==='test'?boxIcon('test',c.kg):`<i class="tl-iron">${c.kg}</i>`;
      const text=b?c.label:`${c.kg} kg`;
      return `<button class="tl-action ${c.selected?'chosen':''}" data-tl-action="${c.id}"
        title="${c.blocked||c.label}" aria-label="${b?b.name:c.label} ${text} ${c.blocked||''}"
        ${disabled||c.selected||c.blocked?'disabled':''}>${icon}<span>${text}${c.selected?' ✓':''}</span></button>`;
    }
    const work=controls.length ? controls.map(button).join('') : '';
    const hint=clear?'兩梯到站，貨物已送齊':reset?reset+' 梯提議重置本層':undo?undo+' 梯提議退一步，步數不退':
      g.reason|| (own?'已確認，等待 '+other+' 梯':waiting?other+' 梯已確認，等你出發':
        controls[0]?.kind==='trim'?'各選一枚配重，離站後鎖定':
        st.capacity && p.stop===3?'可直接交給對方，或放上平台':
        !st.floorIdx && p.stop===2?'檢測箱送往 A-L4，運輸箱送往 B-L1':
        st.floorIdx===1 && controls.length?'取貨由你決定，到站自動卸下':
        st.capacity && p.stop===4 && p.boxes.gold.loc!=='done'?'黃、綠箱須同時送到兩側':
        st.capacity && p.stop===2 && p.boxes.green.loc==='dock'?'綠色零件只能固定在 A 梯':
        title+'　雙方確認後走一站');
    const idle=clear?'✓　交貨完成':ended?'本層行程結束':g.reason && !controls.length?
      (st.canUndo?'可與隊友退回上一站':'A 梯前往 L5，B 梯前往 L1'):
      st.floorIdx===0&&p.stop===4?'檢測箱已卸下':st.capacity&&p.stop===3?'可接收隊友貨物':
      st.floorIdx===2?'每梯最多兩箱':'到站自動卸貨';
    const baseMissing=!st.floorIdx && !p.base.B;
    const brake=!!g.reason && !clear && !baseMissing && (!g.diff || Math.abs(g.diff)>2);
    const panel=`<section class="tl-machine ${moving?'moving':''} ${brake?'halted':''}" style="--spin:${dir*140}deg">
        <div class="tl-gauges">${meter('A')}<div class="tl-diff">${clear?'到站':baseMissing?'待配重':'差 '+Math.abs(g.diff)+' kg'}<small>${clear?'✓':shut?'煞車':title}</small></div>${meter('B')}</div>
        <div class="tl-beam">${pulley}${pulley}</div>
        <div class="tl-well">
          <div class="tl-docks">${floors.map(n=>dock('A',n)).join('')}</div>
          ${lane('A')}<div class="tl-spine">${middle}</div>${lane('B')}
          <div class="tl-docks">${floors.map(n=>dock('B',n)).join('')}</div>
        </div>
      </section>
      <div class="tl-feedback" role="status" aria-live="polite">${hint}</div>
      <div class="tl-bench ${controls.length>2?'packed':''}">
        ${work||`<span>${idle}</span>`}
      </div>
      ${manifest(st)}`;
    const foot=`<button class="ex-btn tl-list" data-tl-list>貨單 ${progress}/${boxes.length}</button>
       <button class="ex-btn" data-tl-undo ${!st.canUndo||ended?'disabled':disabled}>${undo===role?'撤回':undo?'同意退回':'退一步'}</button>
       <button class="ex-btn ex-primary" data-tl-go ${shut?'disabled':disabled}>${own?'撤回確認':'確認出發'} <small>${st.steps}/${st.limit} 步</small></button>`;

    function bind(root) {
      const one=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)];
      const note=one('.tl-feedback');
      const sheet=one('.tl-sheet');
      function showList(open,focus=true) {
        sheet.hidden=!open;
        ui.liftList=open?st.floorIdx:null;
        if (focus) one(open?'[data-tl-close]':'[data-tl-list]')?.focus({preventScroll:true});
      }
      if (clear || (changed && !st.event)) ui.liftList=null;
      showList(!clear && ui.liftList===st.floorIdx,false);
      one('[data-tl-list]')?.addEventListener('click',()=>showList(true));
      one('[data-tl-close]').onclick=()=>showList(false);
      sheet.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();showList(false);}};
      if (event && !clear) playSfx(moving?'scale-swing':event.op==='set'?'hanoi-wood':'pop');
      if (disabled) return;
      const go=one('[data-tl-go]');
      go.onclick=()=>send('confirm',{ready:!own});
      one('[data-tl-undo]').onclick=()=>send('undo');
      let chosen=[];
      function commit(item) {
        if (!root.isConnected || !item || item.blocked || item.selected) return;
        const control=one(`[data-tl-action="${item.id}"]`);
        control?.classList.add('pending');
        setTimeout(()=>control?.classList.remove('pending'),600);
        send('set',{id:item.id});
      }
      function select(items) {
        chosen=items;
        for (const zone of all('[data-tl-zone]')) zone.classList.toggle('target',items.some(c=>c.to===zone.dataset.tlZone));
        for (const btn of all('[data-tl-action]')) btn.classList.toggle('target',items.some(c=>c.id===btn.dataset.tlAction));
        if (items.length) note.textContent=p.boxes[items[0].key].name+'　點選亮起的目的地';
      }
      for (const zone of all('[data-tl-zone]')) zone.onclick=()=>commit(chosen.find(c=>c.to===zone.dataset.tlZone));
      for (const button of all('.tl-action:enabled,.tl-item:enabled')) {
        const id=button.dataset.tlAction;
        const items=controls.filter(c=>!c.blocked && (id?c.id===id:c.key===button.dataset.tlBox));
        const tap=()=>{
          if (!id && chosen.length && chosen[0].key!==items[0]?.key) {
            const zone=button.closest('[data-tl-zone]');
            const move=chosen.find(c=>c.to===zone?.dataset.tlZone);
            if (move) return commit(move);
          }
          if (items.length===1) commit(items[0]); else select(items);
        };
        button.onclick=e=>{e.stopPropagation();if(!e.detail)tap();};
        helpers.bindDragAndTap(button,{
          dragButton:true,dropRoot:root,dropSlop:2,
          dropSelector:items.map(c=>`[data-tl-zone="${c.to}"]`).join(','),
          onTap:tap,onDrop:zone=>commit(items.find(c=>c.to===zone.dataset.tlZone)),
        });
      }
    }
    return {body:panel,foot,bind};
  };
})();
