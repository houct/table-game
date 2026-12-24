// Shared lobby, deck covers and short transitions. No game state lives here.
window.Hall = (() => {
  const $ = id => document.getElementById(id);
  const icons = {
    create:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2z M10 19h4 M9 10h6 M12 7v6',
    board:'M2 4h20v13H2z M12 17v4 M7 21h10 M7 13v-2m5 2V7m5 6V9',
    sync:'M5 7a8 8 0 0 1 14-1l2 3m0-6v6h-6 M19 17a8 8 0 0 1-14 1l-2-3m0 6v-6h6',
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = (id,visible) => $(id).classList.toggle('hidden', !visible);
  function signal(message='', error=false) {
    $('hall-state').textContent=message;
    $('hall-state').classList.toggle('error', error);
  }
  function busy(button, pending) {
    button.disabled = pending;
    button.setAttribute('aria-busy',String(pending));
    button.classList.toggle('pending',pending);
  }
  function submit(button, event, data, done, expired) {
    if(button.disabled) return;
    if(!socket.connected) return signal('連線尚未就緒，請稍後再試。',true);
    busy(button,true);
    signal('正在連線…');
    socket.timeout(10000).emit(event,data,(err,res)=>{
      busy(button,false);
      signal();
      if(err || !res) return signal('連線逾時，資料已保留，請再試一次。',true);
      if(res.error) {
        if (res.expired) expired?.();
        signal(res.error,true);
        SoundDesk.cue('error');
        return;
      }
      done(res);
    });
  }

  function init(host) {
    const name=$('input-name');
    const join=$('input-room-id');
    const room=$('input-gm-room-id');
    const pin=$('input-gm-pin');
    document.body.classList.toggle('host-home',host);
    show('gm-modes',host);
    show('home-subtitle',host);
    let mode='create';
    const clean=value=>value.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
    for(const input of [join,room,pin]) {
      input.addEventListener('input',()=>{
        input.value = input===pin ? input.value.replace(/\D/g,'').slice(0,4) : clean(input.value);
        signal();
        if(input===room && input.value.length===4 && mode==='sync') pin.focus();
      });
    }
    $('invited-room').querySelector('button').onclick=()=>{
      show('invited-room',false);
      join.parentElement.classList.remove('hidden');
      join.value=''; join.focus();
    };
    const invite=new URLSearchParams(location.search).get('room');
    if(!host && invite && clean(invite).length===4) {
      join.value=clean(invite);
      join.parentElement.classList.add('hidden');
      $('invited-room').querySelector('strong').textContent=join.value;
      show('invited-room',true);
      name.enterKeyHint='go';
    }
    if(host) {
      const options=document.querySelectorAll('[data-hall]');
      for(const button of options) {
        const key=button.dataset.hall;
        button.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[key]+'"/></svg>');
        button.onclick=()=>{
          mode=key;
          for(const b of options) b.setAttribute('aria-pressed',String(b===button));
          show('name-field',key==='create');
          show('gm-create-fields',key==='create');
          show('gm-connect-fields',key!=='create');
          show('btn-join-board',key==='board');
          show('gm-sync-fields',key==='sync');
          show('gm-sync-option',key!=='sync');
          show('home-subtitle',key!=='sync');
          $('gm-room-label').textContent=key==='board'?'輸入主持人手機上的四碼房號':'房間代碼';
          room.enterKeyHint=key==='sync'?'next':'go';
          signal();
          if(key==='create') selectCover($('select-deck').value);
        };
      }
      // Choose an initial tab only. A resize must not interrupt typing.
      const params=new URLSearchParams(location.search);
      const sync=clean(params.get('sync')||'');
      if(sync.length===4) {
        $('gm-sync-option').click();
        room.value=sync;
        pin.focus();
      } else if(params.has('board') || (!loadSession()?.playerToken &&
                matchMedia('(min-width: 721px) and (orientation: landscape)').matches)) {
        document.querySelector('[data-hall="board"]').click();
        if(!params.has('board')) room.focus();
      }
    }
    $('view-home').addEventListener('keydown',e=>{
      if(e.key!=='Enter'||e.isComposing||e.target.tagName!=='INPUT')return;
      e.preventDefault();
      if (!host && name===e.target && join.value.length!==4) return join.focus();
      if (host && mode==='sync' && e.target===room) return pin.focus();
      $(!host?'btn-join-room':mode==='create'?'btn-create-room':mode==='board'?'btn-join-board':'btn-sync-gm').click();
    });
    const connecting=()=>{
      if(!socket.connected) signal('正在連接遊戲，首次啟動可能需要一點時間…');
    };
    socket.on('disconnect',connecting);
    socket.on('connect',()=>{ if(!$('hall-state').classList.contains('error'))signal(); });
    setTimeout(connecting,850);
  }

  function title(d) {
    return d.title.replace(/（.*$/,'').replace('家齊童話世界：','');
  }
  function covers(decks) {
    const rail=$('cover-rail'), nav=$('cover-nav');
    rail.replaceChildren();nav.replaceChildren();
    for(const d of decks) {
      const card=document.createElement('button');
      const oz=d.deckMode==='badge';
      const label=title(d);
      card.type='button'; card.className='scene-cover '+(oz?'oz':'arena');
      card.dataset.deck=d.deckId;
      const info=document.createElement('small');
      info.textContent=oz?'童話冒險  ·  需實體道具':'機關解謎  ·  手機協作';
      const heading=document.createElement('strong');
      heading.textContent=label;
      const facts=document.createElement('span');
      facts.textContent=d.cardCount+' 張牌　'+d.missionCount+' 項任務';
      const tip=document.createElement('span');
      tip.textContent=oz?'建議 10–40 人　約 60–90 分':'建議 2–'+d.cardCount+' 人　約 30–60 分';
      card.append(info,heading,facts,tip);
      rail.append(card);
      const dot=document.createElement('button');
      dot.type='button';dot.textContent=label;dot.dataset.deck=d.deckId;
      nav.append(dot);
      card.onclick=dot.onclick=()=>selectCover(d.deckId);
    }
    let timer;
    rail.onscroll=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{
        if(!rail.clientWidth)return;
        const cards=[...rail.children];
        const closest=cards.reduce((a,b)=>Math.abs(a.offsetLeft-rail.scrollLeft)<=Math.abs(b.offsetLeft-rail.scrollLeft)?a:b);
        selectCover(closest.dataset.deck,false);
      },80);
    };
    selectCover($('select-deck').value,false);
  }
  function selectCover(id,scroll=true) {
    $('select-deck').value=id;
    updateDeckPreview();
    for(const item of document.querySelectorAll('[data-deck]')) {
      const selected=item.dataset.deck===id;
      item.setAttribute('aria-pressed',String(selected));
      if(selected && scroll && item.classList.contains('scene-cover')) {
        $('cover-rail').scrollTo({left:item.offsetLeft,behavior:reduced()?'instant':'smooth'});
      }
    }
  }

  let fade;
  function welcome(state) {
    const overlay=$('curtain');
    overlay.className='';
    overlay.replaceChildren();
    clearTimeout(fade);
    if(reduced())return;
    const stack=document.createElement('div');
    stack.className='ritual-stack';
    for(let n=-1;n<=1;n++){
      const card=document.createElement('i');
      card.style.setProperty('--n',n);stack.append(card);
    }
    const line=document.createElement('strong'),sub=document.createElement('span');
    line.textContent='已加入 '+state.roomId;sub.textContent=state.me.name;
    overlay.append(stack,line,sub);
    overlay.className='ritual join';
    fade=setTimeout(()=>{overlay.className='';overlay.replaceChildren();},710);
  }
  function idle(c,state) {
    return state.status==='playing' && !c.solved && !c.reviewAt &&
      c.type==='minigame' && c.lastActivity && Date.now()-c.lastActivity>=300000;
  }
  // Suggest a complete set without changing the host's choices as people arrive.
  function recommendation(state,n) {
    const cards=state.deckCards;
    if(state.deckMode==='badge')return cards; // The story's roles supply one another's clues.
    const chosen=new Set(Object.keys(state.manualAssignments||{}));
    const groups=new Map();
    for(const c of cards) {
      if(!c.linkedGroup)continue;
      if(!groups.has(c.linkedGroup))groups.set(c.linkedGroup,[]);
      groups.get(c.linkedGroup).push(c.code);
    }
    const pairs=[...groups.values()].filter(pair=>pair.length===2);
    const add=pair=>pair.forEach(code=>chosen.add(code));
    for(const pair of pairs)if(pair.some(code=>chosen.has(code)))add(pair);
    const target=Math.min(cards.length,Math.max(4,n+(n<=5?1:0)));
    const singles=cards.filter(c=>!c.linkedGroup && c.type!=='clue-only');
    const pairCount=n<2?0:Math.max(1,Math.round(n/4));
    let used=pairs.filter(pair=>chosen.has(pair[0])).length;
    for(const pair of pairs) {
      if(used>=pairCount||chosen.size+2>target)break;
      if(!chosen.has(pair[0])){add(pair);used++;}
    }
    for(const c of singles) {
      if(chosen.size>=target)break;
      if(target>=5 || c.clueCount<4)chosen.add(c.code);
    }
    if(n>=2)for(const pair of pairs) {
      if(chosen.size>=target)break;
      add(pair);
    }
    for(const c of cards) {
      if(chosen.size>=target)break;
      if(c.type==='clue-only')chosen.add(c.code);
    }
    return cards.filter(c=>chosen.has(c.code));
  }
  function plan(state,n) {
    if(state.isDevelopmentDeck)return;
    const cards=state.deckCards.filter(c=>c.selected);
    const single=cards.filter(c=>!c.linkedGroup&&c.type!=='clue-only').length;
    const clue=cards.filter(c=>c.type==='clue-only').length;
    const pairs=new Set(cards.filter(c=>c.linkedGroup).map(c=>c.linkedGroup));
    const incomplete=[...pairs].some(g=>cards.filter(c=>c.linkedGroup===g).length!==2);
    $('deal-summary').textContent=(state.deckMode==='badge' ? cards.length+' 張識別證' :
      '單人 '+single+' 關 · 雙人 '+pairs.size+' 組'+(clue?' · 提示 '+clue+' 張':' · 共 '+cards.length+' 張'))+
      (incomplete?'　請補齊雙卡':'');
    const suggested=recommendation(state,n);
    const matched=cards.length===suggested.length && suggested.every(c=>c.selected);
    $('use-plan').textContent=state.deckMode==='badge'?'全劇本 '+suggested.length+' 張':
      !n?'按人數配牌':matched?'已套用建議':'套用建議 '+suggested.length+' 張';
    $('use-plan').disabled=!n || matched;
    if(incomplete)$('btn-start-game').disabled=true;
  }
  function brief(state) {
    const cards=state.gmCards||[];
    const open=cards.filter(c=>!c.solved);
    const reviews=open.filter(c=>c.reviewAt);
    const offline=state.players.filter(p=>!p.isGM&&!p.online);
    const el=$('host-brief');
    let index = 0;
    for(const [text,action] of [
      ['已完成 '+state.party.solved+' / '+state.party.total+' 關',()=>filter('solved')],
      ['待驗收 '+reviews.length,()=>filter('review')],
      ['需關注 '+open.filter(c=>idle(c,state)).length,()=>filter('idle')],
      ['離線 '+offline.length,()=>document.querySelector('[data-gm-subtab="players"]').click()],
    ]) {
      let button = el.children[index++];
      if (!button) {
        button = document.createElement('button');
        el.append(button);
      }
      if (button.textContent !== text) button.textContent = text;
      button.onclick = action;
    }
    function filter(key) {
      document.querySelector('[data-gm-subtab="cases"]').click();
      $('input-gm-filter').value='';
      $('select-gm-status').value=key;
      renderGmCards(state);
    }
  }
  return {init,signal,busy,submit,covers,welcome,brief,title,plan,recommendation,idle};
})();
