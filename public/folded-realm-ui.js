// Double-sided illustrated paper. Coordinates are 100 units per square.
window.FoldedRealmUI = (() => {
  const edges = { L:['左','→'], R:['右','←'], T:['上','↓'], B:['下','↑'] };
  const landmarks = {
    flag: '<ellipse cx="47" cy="81" rx="31" ry="7" fill="#855637" opacity=".35"/><path d="M32 81V13" stroke="#432e25" stroke-width="7"/><path d="M33 17Q53 6 82 19L70 33L83 47Q57 36 33 51Z" fill="#ba3727" stroke="#832a1d" stroke-width="3"/><circle cx="32" cy="13" r="5" fill="#f5bd4c"/>',
    gate: '<path d="M29 85L33 27M71 85L67 27M12 26Q50 32 88 26M16 47H84M50 30V47" stroke="#ae3425" stroke-width="10" fill="none"/><path d="M6 16Q50 25 94 16M20 85H37M63 85H80" fill="none" stroke="#362b2d" stroke-width="9"/><rect x="44" y="30" width="12" height="14" fill="#ffcc6b"/>',
    seal: '<g transform="rotate(-9 50 50)" fill="none" stroke="#b43124"><rect x="18" y="18" width="64" height="64" rx="5" stroke-width="6"/><path d="M28 29H42V50H30V70H43M52 27V73M59 30H71V44H60V55H71V71H61" stroke-width="6"/></g>',
    bridge: '<path d="M6 69Q29 62 48 71T94 69M9 81Q26 73 47 82T92 81" fill="none" stroke="#34889a" stroke-width="5"/><path d="M7 66Q50 2 93 66M8 45Q50 -13 92 45M16 53V35M34 36V19M50 32V15M66 36V19M84 53V35" fill="none" stroke="#70432d" stroke-width="6"/><path d="M7 61Q50 0 93 61" fill="none" stroke="#bd4b2c" stroke-width="9"/>',
    moon: '<circle cx="50" cy="50" r="36" fill="#24517a" stroke="#e0ac5b" stroke-width="4"/><path d="M57 22A28 28 0 1 0 77 61A25 25 0 0 1 57 22" fill="#fff4cb"/><path d="M65 27L68 35L76 38L68 41L65 50L62 41L54 38L62 35Z" fill="#ffe5a3"/>',
    sun: '<circle cx="50" cy="50" r="35" stroke="#a95921" fill="#fff0be" stroke-width="4"/><circle cx="50" cy="50" r="21" fill="#df691d"/><path d="M50 3V24M50 76V97M3 50H24M76 50H97M17 17L32 32M68 68L83 83M17 83L32 68M68 32L83 17" stroke="#cc7b26" stroke-width="6"/>',
  };
  const scenery = [
    '<path d="M6 74L30 35L48 61L65 22L96 74Z" fill="#729279"/><path d="M43 72L65 22L81 74Z" fill="#4c7768"/><path d="M52 46L65 22L79 45L69 40L64 48L60 41Z" fill="#fff6d9"/><path d="M17 79H86" stroke="#476859" stroke-width="2"/>',
    '<path d="M33 78V46M68 75V36" stroke="#66442a" stroke-width="5"/><path d="M10 67L25 50H17L33 24L51 51H42L55 67Z" fill="#457263"/><path d="M45 62L58 42H52L68 14L84 42H78L93 62Z" fill="#568976"/>',
    '<path d="M12 48Q23 38 34 48T56 48T78 48M21 61Q32 51 43 61T65 61T87 61M36 35Q47 25 58 35" stroke="#568e95" stroke-width="4" fill="none" stroke-linecap="round"/>',
    '<path d="M14 57Q40 62 56 48H86M25 43H45Q54 26 69 32" fill="none" stroke="#a78c62" stroke-width="4" stroke-linecap="round"/>',
  ];
  const ports = [[50,0],[100,50],[50,100],[0,50]];
  function roadPath(mask) {
    const ends = ports.filter((_,i)=>mask & (1<<i));
    if (!ends.length) return '';
    return 'M'+ends[0]+(ends.length===1?' L50 50':' Q50 50 '+ends[1]);
  }

  function tile({road,mark,back},x,y) {
    const seed = (x*7+y*11+x*y)%13;
    const curve = roadPath(road);
    let ink = '';
    if (curve) {
      ink = `<path d="${curve}" stroke="#623b2c" stroke-width="18"/>
        <path d="${curve}" stroke="#c48445" stroke-width="10"/>
        <path d="${curve}" stroke="#ffe4a0" stroke-width="3" stroke-dasharray="6 6"/>`;
    } else if (!mark) {
      ink = `<g opacity="${seed%3===0 ? .48 : .74}">${scenery[seed%4]}</g>`;
    }
    return `<g transform="translate(${100*x} ${100*y})">
      <rect width="100" height="100" fill="${back?'#bedcd0':'#f0d49a'}"/>
      <rect width="100" height="100" fill="#fff2cc" opacity="${.08+seed*.023}"/>
      <g fill="none">${ink}</g>
      ${mark ? '<circle cx="50" cy="50" r="37" fill="'+(back?'#deead5':'#ffe9b3')+'"/>'+landmarks[mark] : ''}
      <path d="M100 0H0V100" fill="none" stroke="#745331" stroke-opacity=".24" stroke-width="1.8" stroke-dasharray="5 4"/>
    </g>`;
  }

  function sheet(grid,side='top',rect) {
    const [left,top,w,h] = rect || [0,0,grid[0].length,grid.length];
    const parts = [];
    for (let y=top;y<top+h;y++) for (let x=left;x<left+w;x++) {
      parts.push(tile(grid[y][x][side],x,y));
    }
    return `<svg aria-hidden="true" preserveAspectRatio="none" viewBox="${100*left} ${100*top} ${100*w} ${100*h}">${parts.join('')}</svg>`;
  }

  function mapBox(grid) {
    const w = grid[0].length, h = grid.length;
    const unit = 100/Math.max(w,h);
    return [(100-w*unit)/2,(100-h*unit)/2,w*unit,h*unit];
  }
  function position(el,[x,y,w,h]) {
    Object.assign(el.style, { left:x+'%',top:y+'%',width:w+'%',height:h+'%' });
  }

  // Keep the hinge on the crease. The reverse is drawn in registration, so
  // the half-turn itself mirrors both the printing and the order of squares.
  function flap(el,grid,edge,depth) {
    const horizontal = 'LR'.includes(edge);
    const near = 'LT'.includes(edge);
    const w = grid[0].length, h = grid.length;
    const cols = horizontal?depth:w, rows = horizontal?h:depth;
    const rect = [near?0:w-cols,near?0:h-rows,cols,rows];
    const clip = ['T','R','B','L'].map(e=>e===edge?100*depth/(horizontal?w:h)+'%':'0').join(' ');
    const base = el.querySelector('.fm-base');
    base.style.clipPath = 'inset('+clip+')';
    const piece = document.createElement('div');
    piece.className = 'fm-leaf';
    position(piece,rect.map((v,i)=>v*100/(i%2?h:w)));
    piece.style.transformOrigin = {L:'right',R:'left',T:'bottom',B:'top'}[edge];
    piece.innerHTML = sheet(grid,'top',rect)+sheet(grid,'bottom',rect);
    el.appendChild(piece);
    const sign = edge==='L' || edge==='B' ? 1 : -1;
    return {
      draw(t) {
        piece.style.transform = 'perspective(950px) rotate'+(horizontal?'Y':'X')+'('+(t*sign*180)+'deg)';
        piece.firstChild.style.display = t<.5?'block':'none';
        piece.lastChild.style.display = t<.5?'none':'block';
        piece.style.filter = 'brightness('+(1-.25*Math.sin(Math.PI*t))+')';
      },
      remove() { base.style.clipPath=''; piece.remove(); },
    };
  }
  function tween(el,ms,draw,finish) {
    const start = performance.now();
    function frame(now) {
      if (!el.isConnected) return;
      const t = Math.min(1,Math.max(0,(now-start)/ms));
      draw((1-Math.cos(t*Math.PI))/2);
      if (t<1) requestAnimationFrame(frame);
      else finish();
    }
    frame(start);
  }
  function animateFold(area,large,small,code,undo,start,finish) {
    const [edge,n] = code, depth = Number(n);
    const from = mapBox(large), to = mapBox(small);
    const unit = to[2]/small[0].length;
    const aligned = [
      to[0]-(edge==='L'?depth*unit:0), to[1]-(edge==='T'?depth*unit:0),
      large[0].length*unit, large.length*unit,
    ];
    const layer = document.createElement('div');
    layer.className = 'fm-paper fm-motion';
    layer.innerHTML = '<div class="fm-base">'+sheet(large)+'</div>';
    area.appendChild(layer);
    const hinge = flap(layer,large,edge,depth);
    area.classList.add('folding');
    tween(layer,460-start*210,t=>{
      const p = undo ? 1-t : start+(1-start)*t;
      const move = Math.max(0,(p-.45)/.55);
      position(layer,from.map((v,i)=>v+(aligned[i]-v)*move));
      hinge.draw(p);
    },()=>{
      layer.remove();
      area.classList.remove('folding');
      finish();
    });
  }

  function trace(grid,result) {
    if (!result?.path.length) return '';
    const w = grid[0].length, h = grid.length;
    const pts = result.path.map(p=>[100*(p%w)+50,100*Math.floor(p/w)+50]);
    let d = 'M'+pts[0];
    for (let j=1;j<pts.length;j++) {
      const mid = pts[j].map((v,k)=>(v+pts[j-1][k])/2);
      d += (j===1?' L':' Q'+pts[j-1]+' ')+mid;
    }
    const [x,y] = pts.at(-1);
    d += ' L'+x+' '+y;
    return `<svg class="fm-trace ${result.passed?'success':''}" viewBox="0 0 ${w*100} ${h*100}" preserveAspectRatio="none">
      <path d="${d}" fill="none" pathLength="1"/>
      <circle cx="${x}" cy="${y}" r="31" fill="none" stroke-width="7"/>
    </svg>`;
  }

  const views = new WeakMap();
  function render(container,card,st,isOwner,isSolved,onAction,tools) {
    const { playSfx,esc,tutBtnHtml } = tools;
    const locked = !isOwner || isSolved || st.completed;
    const prev = views.get(container);
    const same = prev?.root === container.firstElementChild && prev?.code === card.code && prev.state.floorIdx === st.floorIdx;
    // A teammate sending a clue can refresh the room mid-drag.
    if (same && prev.state.revision===st.revision && prev.locked===locked) {
      prev.onAction=onAction;
      return;
    }
    const {grid,folds,limit,result,stageClear} = st;
    const width = grid[0].length, height = grid.length;
    const maxDepth = Math.max(width,height)-3;
    const foldable = !locked && !stageClear && folds.length<limit && maxDepth>0;
    const view = {code:card.code,state:st,locked,onAction,depth:1,peek:false};
    const changed = same && prev.state.revision+1===st.revision;
    const undo = changed && prev.state.folds.length===folds.length+1;
    const folded = changed && prev.state.folds.length+1===folds.length;
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const history = folds.map(([e,n])=>edges[e][0]+n).join(' → ');
    const buttons = Object.entries(edges).map(([e,[side,arrow]])=>
      `<button data-fm-edge="${e}" class="fm-edge edge-${e}" aria-label="從${side}邊向內摺">${arrow}</button>`).join('');
    const home = '選格數 → 從紙邊向內摺';
    const tip = result?.message || (maxDepth===0 ? '紙面已縮至最小，按探路或退一摺。' :
      folds.length>=limit ? '摺數已滿，按探路或退一摺。' : home);
    container.innerHTML = `<section class="mg-apparatus fm-game">
      <div class="mg-top-bar"><strong>${st.floorIdx+1}/3　${esc(st.floorTitle)}</strong>
        <button class="mg-tut-pill-btn" data-fm-action="reset" ${locked||stageClear||!folds.length?'disabled':''}>全攤開</button>${tutBtnHtml()}</div>
      <div class="fm-row fm-settings">
        <div class="fm-depth" aria-label="向內摺幾格">${[1,2,3].map(n=>`<button data-depth="${n}" ${!foldable||n>maxDepth?'disabled':''}>${n} 格</button>`).join('')}</div>
        <button data-fm-peek ${locked||stageClear?'disabled':''}>透光看背面</button>
      </div>
      <div class="fm-stage">
        <div class="fm-area">
          <div class="fm-paper fm-board">
            <div class="fm-base">${sheet(grid)}${trace(grid,result)}</div>
            <div class="fm-under" hidden>${sheet(grid,'bottom')}</div>
            <div class="fm-crease"></div>
            ${buttons}
          </div>
        </div>
      </div>
      <div class="fm-row fm-log"><b class="mk-folds" aria-label="已摺 ${folds.length} / ${limit}">${Array.from({length:limit},(_,i)=>`<i class="${i<folds.length?'used':''}">${MissionKit.icon('fold')}</i>`).join('')}</b>
        <span>${history||'小旗 → 鳥居'}</span></div>
      <div class="fm-status" role="status">${esc(tip)}</div>
      <div class="fm-actions">
        <button data-fm-action="undo" ${locked||stageClear||!folds.length?'disabled':''}>↶ 退一摺</button>
        <button class="fm-go" data-fm-action="${stageClear?'nextFloor':'explore'}" ${locked?'disabled':''}>${stageClear?'展開下一卷 →':st.completed?'秘境已開啟':'探路'}</button>
      </div>
    </section>`;
    const root = container.firstElementChild;
    view.root = root;
    views.set(container,view);
    const area = root.querySelector('.fm-area');
    const board = root.querySelector('.fm-board');
    const note = root.querySelector('.fm-status');
    const light = root.querySelector('[data-fm-peek]');
    const across = e => e==='L'||e==='R';
    const valid = e => foldable && (across(e)?width:height)-view.depth>=3;
    position(board,mapBox(grid));

    let busy = false, drag = null;
    function send(action,data={}) {
      if (locked || busy || !root.isConnected) return;
      busy = true;
      view.onAction(action,{floorIdx:st.floorIdx,revision:st.revision,...data});
      // An unsuccessful socket request can leave this view mounted.
      setTimeout(()=>{ busy=false; },1600);
    }
    function refresh() {
      root.querySelectorAll('[data-depth]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.depth===view.depth)));
      root.querySelectorAll('[data-fm-edge]').forEach(b=>{
        b.disabled = view.peek || !valid(b.dataset.fmEdge);
        b.setAttribute('aria-label','從'+edges[b.dataset.fmEdge][0]+'邊向內摺 '+view.depth+' 格');
      });
      board.querySelector('.fm-under').hidden = !view.peek;
      board.style.setProperty('--fm-x',100*view.depth/width+'%');
      board.style.setProperty('--fm-y',100*view.depth/height+'%');
      light.setAttribute('aria-pressed',String(view.peek));
      light.textContent = view.peek?'回到正面':'透光看背面';
      if (!locked && !stageClear) root.querySelector('.fm-go').disabled = view.peek;
      note.textContent = view.peek?'透光中，位置與紙面對齊。摺下時圖案會翻轉。':tip;
    }
    refresh();
    root.querySelectorAll('[data-depth]').forEach(b=>b.onclick=()=>{
      if (busy || drag) return;
      view.depth=Number(b.dataset.depth);
      view.peek=false;
      refresh();
      playSfx('pop');
    });
    root.querySelectorAll('[data-fm-action]').forEach(b=>b.onclick=()=>{
      if (!drag) send(b.dataset.fmAction);
    });
    light.onclick=()=>{
      if (busy || drag) return;
      view.peek=!view.peek;
      refresh();
      playSfx('pop');
    };

    function commit(edge,progress=0) {
      if (busy || view.peek || !valid(edge)) return;
      view.progress=progress;
      send('fold',{edge,depth:view.depth});
    }
    board.onclick = e=>{
      const b=e.target.closest('[data-fm-edge]');
      if (b && !drag && (e.detail===0 || !view.moved)) commit(b.dataset.fmEdge);
    };
    board.onpointerdown = e=>{
      if (!foldable || view.peek || busy || drag || !e.isPrimary || e.button!==0) return;
      view.moved=false;
      const rect=board.getBoundingClientRect();
      const distances={L:e.clientX-rect.left,R:rect.right-e.clientX,T:e.clientY-rect.top,B:rect.bottom-e.clientY};
      const handle=e.target.closest('[data-fm-edge]');
      const edge=handle?.dataset.fmEdge || Object.keys(edges).sort((a,b)=>distances[a]-distances[b])[0];
      if (!valid(edge) || (!handle && distances[edge]>rect.width/width*.8)) return;
      const axis=across(edge)?'clientX':'clientY';
      drag={edge,axis,id:e.pointerId,start:e[axis],extent:2*view.depth*rect.width/width,progress:0};
      (handle||board).setPointerCapture(e.pointerId);
    };
    board.onpointermove = e=>{
      if (!drag || drag.id!==e.pointerId) return;
      const {edge,axis,start,extent}=drag;
      const dist=(e[axis]-start)*('LT'.includes(edge)?1:-1);
      if (!drag.hinge && Math.abs(dist)<8) return;
      if (!drag.hinge) {
        view.moved=true;
        drag.hinge=flap(board,grid,edge,view.depth);
        board.classList.add('dragging');
        note.textContent=edges[edge][0]+'邊向內摺 '+view.depth+' 格，拉回原位可取消。';
      }
      drag.progress=Math.max(0,Math.min(1,dist/extent));
      drag.hinge.draw(animate?drag.progress:0);
    };
    function release(e) {
      if (!drag || drag.id!==e.pointerId) return;
      const {hinge,progress,edge}=drag;
      drag=null;
      if (!hinge) return;
      const finish=()=>{
        hinge.remove();
        board.classList.remove('dragging');
        note.textContent=tip;
        busy=false;
      };
      if (progress>=.34 && e.type==='pointerup') {
        commit(edge,progress);
        setTimeout(finish,1500);
      } else if (animate && progress>0) {
        busy=true;
        tween(board,170,t=>hinge.draw(progress*(1-t)),finish);
      } else finish();
    }
    board.onpointerup=board.onpointercancel=board.onlostpointercapture=release;
    if (folded || undo) {
      const before = prev.state;
      const code = undo?before.folds.at(-1):folds.at(-1);
      if (root.getClientRects().length) playSfx(undo?'map-unfold':'map-fold');
      if (animate) {
        busy=true;
        animateFold(area,undo?grid:before.grid,undo?before.grid:grid,code,undo,prev.progress||0,()=>{busy=false;});
      }
    } else if (changed && result) {
      if (root.getClientRects().length) playSfx(result.passed?'map-route':'error');
      root.classList.add('fm-exploring');
      if (animate && !result.path.length) board.animate([{translate:'0'}, {translate:'-6px'}, {translate:'6px'}, {translate:'0'}],450);
    }
  }
  return {render,dispose:container=>views.delete(container)};
})();
