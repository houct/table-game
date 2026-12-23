window.PartyStage = (() => {
  const byId = id => document.getElementById(id);
  const intro = byId('party-intro');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const session = s => s.roomId + '/' + s.startedAt;
  const make = (tag,text,cls) => {
    const node=document.createElement(tag);
    if (text) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  };
  let introTimer, introKey;
  intro.oncancel = e => e.preventDefault();
  function stop() {
    clearTimeout(introTimer);
    if (intro.open) intro.close();
    introKey = null;
  }
  function opening(state) {
    const ms=state.party?.opensIn;
    if (!ms) return stop();
    if (introKey===session(state)) return;
    stop();
    introKey=session(state);
    const end=performance.now()+ms;
    const count=intro.querySelector('b'), title=intro.querySelector('h2'), sub=intro.querySelector('p');
    const player=state.me && !state.me.isGM;
    const cards=state.myCards||[];
    const names=cards.slice(0,2).map(c=>c.character||c.title).join('、');
    const size=state.selectedCardCount+' 張牌　·　'+state.party.total+' 關';
    intro.querySelector('.party-deck').textContent=state.deckTitle;
    intro.showModal();
    let prior;
    function draw() {
      const left=end-performance.now();
      if (left<=0) return stop();
      const n=Math.ceil((left-700)/1000);
      if(n!==prior) {
        prior=n;
        count.textContent=n||'✦';
        intro.classList.toggle('dealt', n===0);
        title.textContent=n?'準備出發':player ? names||'應援團就位' : '挑戰開始';
        sub.textContent=!n && player ? (cards.length?'收到 '+cards.length+' 張牌':'為隊友加油！') : size;
        if (!still()) count.animate([{opacity:0,transform:'scale(.74)'},{opacity:1,transform:'scale(1)'}],
          {duration:260,easing:'ease-out'});
        SoundDesk.countdown(n);
      }
      introTimer=setTimeout(draw,Math.max(10,left-(n?700+(n-1)*1000:0)));
    }
    draw();
  }

  function album(root,state) {
    const key=session(state);
    if(root.dataset.session===key)return;
    root.dataset.session=key;
    const image=partyPhoto(state);
    const photo=make('div','','party-picture');
    const zoom=make('button','','party-zoom');
    zoom.type='button';zoom.title='放大或縮小合照';
    zoom.setAttribute('aria-label','放大或縮小合照');
    zoom.setAttribute('aria-pressed','false');
    zoom.onclick=()=>{
      const expanded=photo.classList.toggle('expanded');
      zoom.setAttribute('aria-pressed',String(expanded));
      if (!expanded) photo.scrollTo(0,0);
    };
    zoom.append(image);photo.append(zoom);
    const panel=make('div','','party-ribbons');
    panel.append(make('h3',state.party.awards.length?'本局榮耀':'全隊紀念照'));
    for (const [index,award] of state.party.awards.entries()) {
      const ribbon=make('article');
      ribbon.style.setProperty('--index',index);
      ribbon.append(make('b',award.label),make('strong',award.names.join(' × ')),make('span',award.detail));
      panel.append(ribbon);
    }
    const save=make('button','下載全隊合照','btn btn-primary');
    save.type='button';
    save.onclick=()=>{
      const link=make('a');
      link.download='全隊合照-'+state.roomId+'.png';
      link.href=image.toDataURL('image/png');
      link.click();
    };
    panel.append(save);
    root.replaceChildren(photo,panel);
  }
  function clearAlbum(root) {
    if(root.dataset.session) {
      root.replaceChildren();
      delete root.dataset.session;
    }
  }
  function result(state) {
    const root=byId('party-mobile');
    const clear=state.party.clear;
    byId('victory-title').textContent=clear?'恭喜全隊通關！':'本局結束';
    byId('victory-subtitle').textContent='《'+state.deckTitle+'》完成 '+state.party.solved+' / '+state.party.total+' 關';
    byId('modal-victory').querySelector('.victory-trophy').textContent=clear?'🏆':'🏁';
    if(clear) album(root,state);
    else clearAlbum(root);
  }

  const encore=byId('party-encore'), toggle=byId('btn-board-encore'), last=byId('party-last');
  const phases=['全隊進度','25% · 漸入佳境','50% · 完成一半','75% · 勝利在望'];
  let wallKey='';
  function board(state,debrief) {
    const p=state.party;
    const show=p.clear && !debrief && wallKey!==session(state);
    toggle.classList.toggle('hidden',!p.clear||debrief);
    encore.classList.toggle('hidden',!show);
    toggle.textContent=show?'進度牆':'全隊合照';
    toggle.onclick=()=>{
      wallKey=show ? session(state) : '';
      board(state,debrief);
    };
    if(show) album(encore,state);
    if(!p.clear) {clearAlbum(encore);wallKey='';}
    byId('board-playing-stage').classList.toggle('hidden',show||debrief||state.status==='lobby');
    byId('party-phase').textContent=p.clear?'全隊通關':state.status==='finished'?'本局結束':
      p.last?.length?'最後衝刺':phases[p.quarter];
    byId('view-board').classList.toggle('party-sprint',!!p.last?.length);
    last.classList.toggle('hidden',!p.last?.length);
    if (!p.last?.length) { last.replaceChildren(); delete last.dataset.list; return; }
    const remaining=p.last.map(group=>{
      const holders=state.overview.filter(o=>group.codes.includes(o.code));
      return {title:group.title, code:group.codes[0], owners:holders.map(o=>o.ownerName).join(' × ')};
    });
    const signature=JSON.stringify([state.director,remaining]);
    if(last.dataset.list===signature)return;
    last.dataset.list=signature;
    last.replaceChildren(make('strong',remaining.length===1?'最後一關':'還有 '+remaining.length+' 關'));
    for (const entry of remaining) {
      const link=make('button');
      link.type='button';
      link.append(make('b',entry.title),make('span',entry.owners));
      if (state.director) link.onclick=()=>LiveCast.start(entry.code);
      else link.disabled=true;
      last.append(link);
    }
  }

  return {opening,stop,result,board,still,resetResult:()=>clearAlbum(byId('party-mobile'))};
})();
