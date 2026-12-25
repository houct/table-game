// Shared meadow coordinates. The two roles operate different edges of the board.
window.DuckHomeUI = (() => {
  function duckArtwork(){
    const svg = content => `<svg viewBox="0 0 64 64" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
    function duck(color, mom=false) {
      const blue = color === 'B';
      const fill = mom ? '#fff8d9' : blue ? '#59b9ff' : '#ffdc50';
      const edge = blue ? '#184971' : '#864517';
      return svg(`<ellipse cx="31" cy="55" rx="21" ry="5" fill="#23341a" opacity=".27"/>
        <g stroke="${edge}" stroke-width="2.7" fill="${fill}">
          <path d="M24 32Q12 35 5 27C3 40 9 56 29 56S52 46 49 32Z"/>
          <path d="M24 32C16 17 25 10 33 9L30 4Q38 4 40 9C54 10 58 31 48 36"/>
          <path d="M34 40Q27 33 14 39C14 49 30 52 35 44" fill="${blue?'#a2e1ff':'#fff194'}" stroke-width="1.9"/>
        </g>
        <path d="M49 25Q53 24 60 28Q58 34 48 32Z" fill="#ff902e" stroke="#92471d" stroke-width="2"/>
        <ellipse cx="41" cy="22" rx="3.5" ry="4.2" fill="#272321"/>
        <circle cx="42" cy="20.5" r="1.2" fill="white"/>
        <ellipse cx="35" cy="28" rx="4.2" ry="2.5" fill="#f68463"/>
        <path d="M26 18q1-4 6-5" stroke="#fff" stroke-width="3" opacity=".7" fill="none"/>
        ${blue?'<path d="M26 42l-4-5-4 5 4 5Z" fill="#12538c"/>':''}
        ${mom?'<path d="M24 32L47 37 36 43 25 40 14 46 17 35Z" fill="#eb6040" stroke="#8f3628" stroke-width="2"/>':''}`);
    }
    const dog = svg(`<path fill="#bc6b39" stroke="#47251e" stroke-width="3" d="M14 29Q12 5 5 5Q18 1 27 14H37Q46 1 59 5Q52 6 50 29Q60 51 32 56Q4 51 14 29Z"/>
      <path fill="#633927" d="M12 10L19 22 23 16ZM52 10L45 22 41 16Z"/>
      <path fill="#fff3d1" d="M31 13L36 14Q33 30 46 32Q57 48 32 56Q7 48 18 32Q31 30 31 13"/>
      <g fill="#291e1a"><circle cx="22" cy="28" r="3.5"/><circle cx="42" cy="28" r="3.5"/>
      <path d="M25 36Q32 31 39 36Q32 46 25 36"/></g>
      <path fill="#e77f7e" stroke="#5f2e24" stroke-width="2" d="M27 43Q27 58 32 58Q37 58 37 43Z"/>
      <path d="M22 40q5 7 10 1 5 6 10-1" fill="none" stroke="#4c3121" stroke-width="2.5"/>`);
    const fence = svg(`<path d="M0 20H64M0 48H64" stroke="#56391e" stroke-width="12"/>
      <path d="M0 18H64M0 46H64" stroke="#ac733b" stroke-width="6"/>
      ${[5,36].map(x=>`<g transform="translate(${x} 1)">
        <path d="M0 59V12L11 2 22 12V59Z" fill="#ba7841" stroke="#704322" stroke-width="2.5"/>
        <path d="M3 54V13L11 6" stroke="#ffcf82" stroke-width="3" fill="none"/>
        <path d="M16 54L15 30M9 39L10 29" stroke="#92502a" stroke-width="2"/>
        <circle cx="11" cy="18" r="3" fill="#674b3b"/><circle cx="11" cy="47" r="3" fill="#674b3b"/>
      </g>`).join('')}`);
    function pond(blue) {
      return svg(`<path d="M3 32Q2 6 23 7Q48 1 58 18Q68 49 43 56Q8 66 3 32" fill="#2d818b" stroke="#355e42" stroke-width="4"/>
        <path d="M5 34Q4 9 23 11Q57 5 58 33Q57 55 26 55Q6 53 5 34" fill="#79dbd9"/>
        <path d="M7 32Q6 9 29 10Q57 8 57 34Q56 54 30 53Q8 53 7 32Z" stroke="${blue?'#235ea4':'#ffe059'}" stroke-width="5" fill="none"/>
        <path d="M17 41q7-3 13 0t14 0M13 26l4-4M43 17l4 3" stroke="#eefdf8" stroke-width="3.2" fill="none"/>
        <path d="M22 28l10-9 10 9v10H22Z" stroke="${blue?'#17426a':'#794515'}" stroke-width="2.6" fill="${blue?'#489aff':'#ffdc44'}"/>
        ${blue?'<path fill="#fff" d="M32 25l4 5-4 5-4-5Z"/>':'<circle cx="32" cy="31" r="3.5" fill="#fff7ce"/>'}`);
    }
    function gate(open) {
      return svg(`<path d="M2 8H62M2 56H62" stroke="#513625" stroke-width="11"/>
        <path d="M2 6H62M2 54H62" stroke="#f8c966" stroke-width="5"/>
        ${open?'<path d="M18 31l10 9 19-20" stroke="#157152" stroke-width="7" fill="none"/>':
        '<path d="M12 12V50M32 12V50M52 12V50" stroke="#534039" stroke-width="9"/><rect x="1" y="22" width="62" height="19" rx="3" fill="#aa4436"/><path d="M22 31H42" stroke="white" stroke-width="5"/>'}`);
    }
    return {duck, dog, fence, pond, gate};
  }

  const art = duckArtwork();

  function renderDuckHome({st, a, role, disabled, changed, previous, send, helpers, ui, playSfx}) {
    const {size:n, cells, ducks, terrain, steps, limit, vote} = st;
    const done = st.completed || st.stageClear;
    const event = changed && st.event?.revision === st.revision ? st.event : null;
    const left = limit - steps;
    const waiting = vote?.role === role;
    const home = cells.filter(i => i < 0).length;
    const coord = i => 'abcdefg'[i%n] + (Math.floor(i/n)+1);
    const color = t => t === 'B' ? '藍' : '黃';
    const gate = st.latched ? '閘門常開' : st.open ? '閘門暫開' : '閘門關閉';
    const plates = cells.filter(i => ['X','Z'].includes(terrain[i])).length;
    const actionHint = a ? '點左右箭頭，整排朝媽媽走一格' : '點上下箭頭，整欄遠離牧羊犬一格';
    const note = done ? '小鴨全都回家了！' :
      st.resetBy ? (st.resetBy === role ? '等隊友同意重置本層' : '隊友想重置本層') :
      vote ? (waiting ? '等隊友同意' : '隊友提議') + (vote.op === 'undo' ? '退一步，補回一步' : '救援受困小鴨，花一步') :
      !left ? '步數用完，可退一步或重置本層' : actionHint;
    const locked = disabled || !left ? 'disabled' : '';
    const voteButton = (op, label, off) => {
      const active = vote?.op === op;
      return `<button type="button" class="ex-btn ${active?'on':''}" data-dh-vote="${op}"
        ${disabled || off?'disabled':''}>${active?(waiting?'撤回':'同意'):''}${label}</button>`;
    };
    function border(i, j) {
      const x = i-1, y = j-1;
      const endX = x<0 || x>=n, endY = y<0 || y>=n;
      if (endX && endY) return '<i class="dh-pin"></i>';
      const line = endX ? y : x;
      const label = endX ? y+1 : 'abcdefg'[x];
      const arrow = endX ? (x<0?'←':'→') : (y<0?'↓':'↑');
      const command = label + arrow;
      const caller = event?.command === command ?
        `<i class="dh-caller">${endX ? art.duck('Y',true) : art.dog}</i>` : '';
      if (endX !== a) return `<span class="dh-axis">${label}${caller}</span>`;
      const title = a ? `第 ${label} 排向${x<0?'左':'右'}走` : `${label} 欄向${y<0?'下':'上'}走`;
      return `<button type="button" data-dh-move="${command}" data-line="${line}" aria-label="${title}" ${locked}>
        <span>${arrow}</span><small>${label}</small>${caller}</button>`;
    }
    function tile(i) {
      const t = terrain[i], duck = cells.indexOf(i);
      let label = '', picture = '', type = '';
      if (t === '#') {
        label = '柵欄'; picture = art.fence; type = 'fence';
      } else if (t === 'Y' || t === 'B') {
        label = color(t)+'池'; picture = art.pond(t === 'B'); type = 'pond';
      } else if (t === 'G') {
        label = gate; picture = art.gate(st.open); type = 'gate';
      } else if (t === 'X' || t === 'Z') {
        label = duck >= 0 ? '踏板已踩住' : '空踏板';
        type = 'plate'+(duck >= 0 ? ' pressed' : '');
      }
      const trapped = st.stuck && duck === st.trapped;
      if (duck >= 0) {
        label += (trapped?'受困':'') + color(ducks[duck]) + '鴨';
        picture += `<div class="dh-duck ${trapped?'stuck':''}" data-duck="${duck}">${art.duck(ducks[duck])}</div>`;
      }
      return `<div class="dh-cell ${type}" data-cell="${i}" aria-label="${coord(i)} ${label||'草地'}">${picture}</div>`;
    }
    const matrix = Array.from({length:(n+2)**2}, (_,k)=>{
      const x = k%(n+2), y = Math.floor(k/(n+2));
      return x && y && x<=n && y<=n ? tile((y-1)*n+x-1) : border(x,y);
    }).join('');
    const stamp = a ? art.duck('Y',true) : art.dog;
    const body = `<div class="dh-meter">
        <b>${stamp}${a?'鴨媽媽':'牧羊犬'}</b><span>到家 <strong>${home}/${cells.length}</strong></span>
        <span>剩餘 <strong data-dh-left>${left}</strong> 步</span>
      </div>
      <div class="dh-map" style="--n:${n+2}" data-layer="${st.floorIdx}" aria-label="小鴨回家 ${n} 乘 ${n} 棋盤">${matrix}</div>
      <div class="dh-note" role="status">${note}</div>`;
    const foot = `${st.floorIdx === 2 ? `<span class="dh-gate-info ${st.open?'open':''}">踏板 ${plates}/2<br>${gate}</span>
        ${voteButton('rescue',st.stuck?'救援':'已救援',!st.stuck || !left)}` :
        `<span class="dh-goal">${art.pond(false)}${st.floorIdx?art.pond(true):''}走進同色池</span>`}
      ${voteButton('undo','退一步',!steps)}`;

    function bind(root) {
      const map = root.querySelector('.dh-map'), info = root.querySelector('.dh-note');
      const cell = i => map.querySelector(`[data-cell="${i}"]`);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const motion = (el, frames, duration) => {
        if (!reduced) el?.animate(frames, {duration, easing:'ease-in-out'});
      };
      const bounce = el => motion(el,[{scale:'1'},{scale:'1.19'},{scale:'.91'},{scale:'1'}],820);
      function jiggle(el) {
        motion(el,[{translate:'0'},{translate:'-12%'},{translate:'9%'},{translate:'-5%'},{translate:'0'}],480);
      }
      if (event) {
        const shift = event.command?.[1];
        const from = previous.cells;
        const arrival = cells.some((i,k)=>i<0 && from[k]>=0);
        if (!done) {
          if (event.op === 'undo') playSfx('pop');
          else if (event.op === 'rescue' || arrival) playSfx('key');
          else if (previous.open !== st.open || previous.latched !== st.latched) playSfx('gate-click');
          else playSfx(event.role === 'A' ? 'duck-whistle' : 'duck-bark');
        }
        if (previous.open !== st.open || previous.latched !== st.latched) bounce(map.querySelector('.dh-cell.gate'));
        if (event.op === 'rescue') bounce(map.querySelector(`[data-duck="${st.trapped}"]`));
        cells.forEach((now,k)=>{
          const old = from[k];
          if (now === old) {
            if (now >= 0 && shift && (event.role === 'A' ? coord(now)[1] : coord(now)[0]) === event.command[0]) {
              jiggle(map.querySelector(`[data-duck="${k}"]`));
            }
            return;
          }
          const pool = terrain.indexOf(ducks[k]);
          const start = old < 0 ? pool : old, end = now < 0 ? pool : now;
          const dx = start%n - end%n, dy = Math.floor(start/n) - Math.floor(end/n);
          let pawn = map.querySelector(`[data-duck="${k}"]`);
          if (now < 0) {
            bounce(cell(pool).firstElementChild);
            if (reduced) return;
            pawn = document.createElement('div');
            pawn.className = 'dh-duck dh-arrival';
            pawn.innerHTML = art.duck(ducks[k]);
            cell(pool).append(pawn);
          }
          motion(pawn, [
            {transform:`translate(${dx*100}%,${dy*100}%)`},
            {transform:`translate(${dx*36}%,${dy*36-10}%) rotate(7deg)`},
            {transform:'translate(0,0)'},
          ],340);
        });
      }
      if (disabled) return;
      const lineAt = i => a ? Math.floor(i/n) : i%n;
      const moves = [...map.querySelectorAll('[data-dh-move]')];
      let busy = false, start = null;
      const focusKey = 'duckLine'+role;
      if (previous?.floorIdx !== st.floorIdx || !st.revision || (!steps && !st.vote && !st.resetBy)) {
        delete ui[focusKey];
      }
      function select(line) {
        ui[focusKey] = line;
        for (const el of map.querySelectorAll('[data-cell]')) {
          el.classList.toggle('selected',lineAt(Number(el.dataset.cell)) === line);
        }
        for (const el of moves) el.classList.toggle('selected',Number(el.dataset.line) === line);
      }
      if (ui[focusKey] != null && left) select(ui[focusKey]);
      function execute(op, command) {
        if (busy || !root.isConnected || (!left && op !== 'undo')) return;
        busy = true;
        const btn = command && moves.find(el=>el.dataset.dhMove === command);
        if (btn) {
          select(Number(btn.dataset.line));
          btn.classList.add('pending');
        }
        send(op, command ? {command} : {}, response=>{
          if (!root.isConnected) return;
          busy = false;
          btn?.classList.remove('pending');
          if (!response || response.error) {
            info.textContent = response?.error || '同步失敗，請再試一次';
            playSfx('cb-stop');
            jiggle(btn || info);
            map.querySelectorAll('.selected .dh-duck').forEach(jiggle);
          }
        });
      }
      for (const btn of moves) btn.onclick = () => execute('move',btn.dataset.dhMove);
      for (const btn of root.querySelectorAll('[data-dh-vote]')) btn.onclick = () => execute(btn.dataset.dhVote);
      if (!left) return;
      function drive(line, positive) {
        execute('move',a ? (line+1)+(positive?'→':'←') : 'abcdefg'[line]+(positive?'↓':'↑'));
      }
      map.onpointerdown = e=>{
        const el = e.target.closest('[data-cell]');
        if (!el || busy || !e.isPrimary || e.button !== 0) return;
        const line = lineAt(Number(el.dataset.cell));
        start = {x:e.clientX, y:e.clientY, id:e.pointerId, line};
        map.setPointerCapture(e.pointerId);
        select(line);
      };
      map.onpointercancel = () => { start = null; };
      map.onpointerup = e=>{
        if (!start || e.pointerId !== start.id) return;
        const {x,y,line} = start;
        start = null;
        const dx = e.clientX-x, dy = e.clientY-y;
        const along = a ? dx : dy, across = a ? dy : dx;
        if (Math.abs(along) > Math.max(12,Math.abs(across))) drive(line,along>0);
        else info.textContent = a ? `第 ${line+1} 排　點左右箭頭或橫滑` : `${'abcdefg'[line]} 欄　點上下箭頭或直滑`;
      };
      helpers.bindKeys(root, e=>{
        const dir = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(e.key);
        if (dir < 0) return;
        e.preventDefault();
        if (busy || e.repeat) return;
        const line = ui[focusKey] ?? 0;
        const forward = dir%2 === 1;
        if ((dir < 2) === a) drive(line,forward);
        else select((line+(forward?1:-1)+n)%n);
      });
    }
    return {body,foot,bind};
  }

  return renderDuckHome;
})();
