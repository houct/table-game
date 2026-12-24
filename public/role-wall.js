// The public wall never groups cards by mission. A partner id exists only
// after both cards have cleared, so rejoining also restores finished pairs.
window.RoleWall = (() => {
  const id = key => document.getElementById(key);
  const grid = id('board-case-grid'), rank = id('board-leaderboard'), feed = id('board-feed');
  const tabs = id('wall-pages'), ticker = id('wall-ticker'), reveal = id('wall-reveal');
  const pages = {wall:grid,rank,feed};
  let command, page = 'wall', timer, activePair;
  function select(next) {
    if (next !== page) dismiss();
    page = next;
    for (const button of tabs.children) {
      button.setAttribute('aria-pressed', String(button.dataset.page === page));
    }
    for (const [key,node] of Object.entries(pages)) node.hidden = key !== page;
    ticker.hidden = page === 'feed';
  }
  tabs.onclick = e => {
    const button = e.target.closest('button');
    if (button) select(button.dataset.page);
  };

  function layout() {
    const n = grid.childElementCount;
    if (!grid.clientWidth || !n) return;
    const ratio = grid.clientWidth / grid.clientHeight;
    const columns = Math.min(n,Math.max(1,Math.round(Math.sqrt(n * ratio / 1.42))));
    const rows = Math.ceil(n / columns);
    grid.style.setProperty('--cols',columns);
    grid.style.setProperty('--rows',rows);
    // Two tracks per card allow even a half-column offset for the last row.
    for (let i=0; i<n; i++) {
      grid.children[i].style.gridColumnStart = i === (rows-1)*columns ? 1+rows*columns-n : '';
    }
    if (activePair) connect();
  }
  new ResizeObserver(layout).observe(grid);

  function render(state) {
    const revision = [state.roomId,state.startedAt,state.pageRevision].join('/');
    if (revision !== command) {
      command = revision;
      dismiss();
      select(state.page || 'wall');
    }
    const cards = state.overview;
    const names = new Map(cards.map(o=>[o.code,o.character]));
    id('wall-count').textContent = state.solvedCount+' / '+cards.length+' 張點亮';
    const markup = cards.map(o=>{
      const peer = names.get(o.partner);
      const detail = peer ? '搭檔 '+peer : o.solved ? o.title : o.mgFloor || o.title;
      return `<article class="role-cell${o.solved?' cleared':''}" ${LiveCast.tile(state,o)}>
        <div class="role-identity">${AtlasHand.insignia(o.character)}<b>${escapeHtml(o.character || o.code)}</b></div>
        <strong>${escapeHtml(o.ownerName)}</strong>
        ${detail ? `<small>${o.solved?'✦ ':''}${escapeHtml(detail)}</small>` : ''}
      </article>`;
    }).join('');
    // Live moves update the socket frequently. Keep the grid and focus intact.
    if (grid.markup !== markup) {
      grid.markup = markup;
      grid.innerHTML = markup;
      layout();
    }
    const players = state.leaderboard;
    const podium = players.filter(p=>p.place<=3);
    const record = p => `<div class="wall-place" data-place="${p.place || 0}">
        <em>${p.place || '–'}</em><strong>${escapeHtml(p.name)}</strong><b>${p.solvedCount}<small> 關</small></b></div>`;
    const rest = players.slice(podium.length);
    const scores = (podium.length ? `<div class="wall-podium">${podium.map(record).join('')}</div>` : '') +
      (rest.length ? `<div class="wall-scores" style="--players:${rest.length};--rows:${Math.ceil(rest.length/4)}">${rest.map(record).join('')}</div>` : '');
    if (rank.markup !== scores) {
      rank.markup = scores;
      rank.innerHTML = scores || '等待玩家加入';
    }
    const events = state.recentEvents;
    const news = events.map(e=>`<div class="${e.type==='gm'?'announcement':''}"><time>${escapeHtml(e.time)}</time>
        <span>${escapeHtml(e.text)}</span></div>`).join('');
    if (feed.markup !== news) {
      feed.markup = news;
      feed.innerHTML = news || '等待第一則動態';
      ticker.querySelector('span').textContent = events[0]?.text || '等待第一則動態';
    }
  }
  function dismiss() {
    clearTimeout(timer);
    activePair = null;
    grid.querySelectorAll('.linked').forEach(c=>c.classList.remove('linked'));
    reveal.hidden = true;
    reveal.replaceChildren();
  }
  function connect() {
    const line = reveal.querySelector('line');
    if (!line) return;
    activePair.forEach((index,i)=>{
      const cell = grid.children[index];
      cell.classList.add('linked');
      const rect = cell.getBoundingClientRect();
      line.setAttribute('x'+(i+1),rect.left+rect.width/2);
      line.setAttribute('y'+(i+1),rect.top+rect.height/2);
    });
  }
  function celebrate(prev,state) {
    if (state.status === 'lobby' || state.live || state.debrief?.active) return dismiss();
    if (prev?.status !== 'playing' || prev.roomId!==state.roomId ||
        prev.startedAt!==state.startedAt || prev.solvedCount>=state.solvedCount) return;
    const before = new Set(prev.overview.filter(o=>o.solved).map(o=>o.code));
    const pair = [];
    state.overview.forEach((o,i)=>{
      if (!o.solved || before.has(o.code)) return;
      grid.children[i]?.classList.add('new-solve');
      if (o.partner) pair.push(i);
    });
    if (pair.length !== 2) return dismiss();
    dismiss();
    activePair = pair;
    const [a,b] = pair.map(i=>state.overview[i]);
    const player = c=>`<div>${AtlasHand.insignia(c.character)}<b>${escapeHtml(c.character)}</b>
      <strong>${escapeHtml(c.ownerName)}</strong></div>`;
    const draw = page==='wall' && grid.clientWidth;
    reveal.innerHTML = (draw ? '<svg aria-hidden="true"><line pathLength="1"/></svg>' : '') +
      `<section><small>搭 檔 揭 曉</small><h2>${escapeHtml(a.title)}</h2>
       <div>${player(a)}<em>✦</em>${player(b)}</div></section>`;
    reveal.hidden = false;
    connect();
    timer = setTimeout(dismiss,3000);
  }
  return {render,celebrate};
})();
