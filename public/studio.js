// Only mount the real hand / puzzle renderer inside the authenticated studio.
window.TeacherStudio = (() => {
  const el=id=>document.getElementById(id);
  const visible=(id,on)=>el(id).classList.toggle('hidden',!on);
  const root=el('play-shell'), select=el('library-deck'), search=el('library-search');
  const studioStorage=(key,store=sessionStorage)=>{
    try { return JSON.parse(store.getItem(key)); } catch { return null; }
  };
  const stars=new Set(studioStorage('studio-stars',localStorage)||[]);
  let screen='library', filter='all', generation=0, deck, draft, launch, frame, timeout;
  const bookmark=()=>studioStorage('gm-preview-v1');
  function close(message) {
    clearTimeout(timeout);
    frame?.remove();
    frame=launch=null;
    if(root.open)root.close();
    if(typeof message==='string')showErr('global-err',message);
    visible('continue-hand',screen==='library' && !!bookmark());
    if(el('game-health').open)refreshLog();
  }
  function lock() {
    generation++;
    StudioTrials.close();
    close();
    const last=bookmark();
    if(last?.seed)api('/api/gm/preview-minigame',{method:'POST',body:JSON.stringify({mode:'release',sessionKey:last.seed})}).catch(()=>{});
    sessionStorage.removeItem('gm-preview-v1');
    sessionStorage.removeItem('studio-room');
    deck=draft=null;
    select.replaceChildren();
    el('catalog-cards').replaceChildren();
    el('game-health').querySelector('pre').textContent='';
    search.value='';
    showErr('global-err','');
  }
  function refreshLog() {
    const events=studioStorage('game-events-v1')||[];
    el('game-health').querySelector('pre').textContent=events.join('\n')||'目前沒有紀錄';
  }
  el('game-health').ontoggle=refreshLog;
  el('game-health').querySelector('button').onclick=()=>{sessionStorage.removeItem('game-events-v1');refreshLog();};
  function open(data,cards,selected,resume=false) {
    if(frame||!data||!cards.length)return;
    launch={deck:{...data,cards},selected,playNow:screen==='practice' && !!selected && !resume,onlyMissions:resume?bookmark()?.onlyMissions:screen!=='library',resume};
    visible('play-loading',true);
    visible('close-studio-game',true);
    root.showModal();
    frame=document.createElement('iframe');
    frame.title='測試牌面';
    frame.src='/sim/play';
    root.append(frame);
    timeout=setTimeout(()=>close('牌面載入逾時，請再試一次。'),45000);
  }
  function ready() {
    clearTimeout(timeout);
    visible('play-loading',false);
    visible('close-studio-game',false);
    frame?.focus();
  }
  root.oncancel=e=>{ e.preventDefault();close(); };
  el('close-studio-game').onclick=()=>close();
  const groups=data=>{
    const list=new Map();
    for(const card of data.cards){
      const key=card.linkedGroup||card.code;
      if(!list.has(key))list.set(key,[]);
      list.get(key).push(card);
    }
    return [...list.values()];
  };
  const clue=c=>deck.deckMode==='badge'?!c.mission:c.type==='clue-only';
  const label=c=>c.fixedCharacter||c.fixedRole||c.character||c.title||c.code;
  const name=c=>c.mission?.title||c.title||c.character||c.code;
  const code=c=>c.cardNumber||c.mission?.code||c.code;
  const esc=value=>escapeHtml(String(value||''));
  function draw(){
    if(!deck)return;
    const zone=el('catalog-cards'), phrase=search.value.trim().toLowerCase();
    const frag=document.createDocumentFragment();
    // Snapshot the visible groups in reading order. A matched pair keeps both roles.
    const results=[];
    let count=0;
    const showClues=screen==='library' && deck.cards.some(clue);
    if(filter==='clue'&&!showClues)filter='all';
    document.querySelectorAll('[data-filter]').forEach(btn=>{
      btn.setAttribute('aria-pressed',String(filter===btn.dataset.filter));
      const singleType = screen==='practice' || screen==='pair';
      btn.classList.toggle('hidden', (btn.dataset.filter==='clue'&&!showClues) ||
        (singleType && ['solo','pair'].includes(btn.dataset.filter)));
    });
    for(const cards of groups(deck)){
      const c=cards[0],type=clue(c)?'clue':cards.length>1?'pair':'solo';
      const key=deck.deckId+'/'+(c.linkedGroup||c.code);
      if(screen==='pair' && type!=='pair')continue;
      if(screen==='practice' && type!=='solo')continue;
      if(screen!=='library' && type==='clue')continue;
      if(filter==='favorite'?!stars.has(key):filter!=='all'&&filter!==type)continue;
      if(!cards.some(x=>[x.code,code(x),label(x),name(x),x.mission?.code].join(' ').toLowerCase().includes(phrase)))continue;
      results.push(...cards);
      count++;
      const tile=document.createElement('article');
      tile.className='folio '+type;
      const tag={solo:'單人',pair:'雙人',clue:'提示'}[type];
      const title=type==='pair' ? name(c).split('・')[0] : name(c);
      tile.innerHTML=`<div class="folio-number">${cards.map(x=>esc(code(x))).join(' / ')}</div>
        <button class="star" aria-label="收藏${esc(title)}" aria-pressed="${stars.has(key)}">${stars.has(key)?'★':'☆'}</button>
        <div class="folio-emblem" aria-hidden="true">${type==='pair'?'◈':type==='solo'?'✧':'✎'}</div>
        <small>${tag}${c.verifyType==='gm-approve'||c.mission?.verifyType==='gm-approve'?' · 實體驗收':''}</small>
        <h3>${esc(title)}</h3><div class="roles"></div>`;
      tile.querySelector('.star').onclick=()=>{
        if(stars.has(key))stars.delete(key);else stars.add(key);
        try{localStorage.setItem('studio-stars',JSON.stringify([...stars]));}catch{}
        draw();
      };
      if(type==='pair'){
        const play=document.createElement('button');
        play.className='play-pair';
        play.textContent='左右並排試玩';
        play.onclick=()=>StudioTrials.pair(groups(deck).filter(group=>group.length===2),c.linkedGroup);
        tile.querySelector('.roles').append(play);
      }
      if(screen==='pair'){
        const actors=document.createElement('p');
        actors.textContent=cards.map(label).join(' × ');
        tile.querySelector('.roles').prepend(actors);
      }else for(const [idx,card] of cards.entries()){
        const b=document.createElement('button');
        b.textContent=cards.length>1 ? (card.twinRole||'AB'[idx])+' · '+label(card) :
          label(card)===title ? (type==='clue'?'查看提示卡':'查看任務')+' →' : label(card)+' →';
        b.onclick=()=>open(deck,screen==='library'?results:cards,card.code);
        tile.querySelector('.roles').append(b);
      }
      frag.append(tile);
    }
    el('catalog-count').textContent=count+' 組';
    zone.replaceChildren(frag);
    if(!count)zone.textContent=filter==='favorite'?'按卡角的星號加入收藏':'沒有符合的卡片';
  }
  function problem(error) {
    if(error.status===401)exitMain('請重新登入教師工作室');
    else showErr('global-err','讀取牌庫失敗，請重新選擇劇本。');
  }
  const readDeck=id=>api('/api/gm/deck/'+encodeURIComponent(id)+(id===draft?'?all=1':''));
  async function load(){
    const id=screen==='pair' ? (el('pair-source').value==='draft' ? draft : 'minigame-lab') :
      screen==='draft'?draft:select.value;
    const ticket=++generation;
    deck=null;
    el('catalog-cards').textContent='正在整理牌庫…';
    el('browse-hand').disabled=true;
    try{
      const data=await readDeck(id);
      if(ticket!==generation)return;
      deck=data;
      draw();
      el('browse-hand').disabled=false;
    }catch(e){if(ticket===generation)problem(e);}
  }
  function page(key){
    generation++;
    screen=key;
    filter='all'; search.value='';
    showErr('global-err','');
    document.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===key)));
    visible('library-deck',key==='library'||key==='practice');
    visible('pair-source',key==='pair' && !!draft);
    visible('browse-hand',key==='library'||key==='draft');
    visible('continue-hand',key==='library' && !!bookmark());
    visible('catalog',key!=='simulation');
    visible('simulation',key==='simulation');
    if(key==='simulation'){
      if(deck && !deck.isDevelopmentDeck && el('deck-select').querySelector('option'))el('deck-select').value=deck.deckId;
      refreshStatus();
    }else load();
  }
  async function enter(){
    const ticket=++generation;
    try{
      const [items,development]=await Promise.all([api('/api/decks'),api('/api/gm/development-cards')]);
      if(ticket!==generation)return;
      draft=development.enabled?development.deckId:null;
      const size=items.find(item=>item.deckId==='minigame-lab')?.cardCount;
      el('host-description').textContent='自動建立獨立測試房，安排 '+size+' 位虛擬學生各持一張正式卡。返回工作室即停止，最長 20 分鐘。';
      document.querySelector('[data-page=draft]').classList.toggle('hidden',!draft);
      select.replaceChildren(...items.map(d=>new Option(d.title.replace(/（.*$/,''),d.deckId)));
      if(items.some(d=>d.deckId==='minigame-lab'))select.value='minigame-lab';
      page('library');
    }catch(e){if(ticket===generation)problem(e);}
  }
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;draw();});
  search.oninput=draw;
  select.onchange=load;
  el('pair-source').onchange=load;
  el('browse-hand').onclick=()=>open(deck,deck.cards);
  el('continue-hand').onclick=async()=>{
    const last=bookmark();
    if(!last)return;
    const ticket=generation;
    try{
      const data=await readDeck(last.deckId);
      if(ticket!==generation)return;
      const subset=last.focus?.length ? data.cards.filter(c=>last.focus.includes(c.code)) : data.cards;
      if(!subset.length)return showErr('global-err','上次試玩的卡片已移出此牌庫。');
      open(data,subset,last.selected,true);
    }catch(e){if(ticket===generation)problem(e);}
  };
  return { enter,lock,current:()=>launch,close,ready };
})();
