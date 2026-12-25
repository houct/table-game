window.WorkshopUI=(()=>{
  const R=window.WorkshopRules,Art=window.WorkshopArt;
  const arrows=['↑','→','↓','←'];
  const coord=(id,n)=>'ABCDEFGH'[id%n]+(Math.floor(id/n)+1);
  const svg=(size,art,cls='')=>`<svg viewBox="0 0 ${size} ${size}" class="${cls}" aria-hidden="true">${art}</svg>`;
  function board({st:s,a,role,ui,helpers,changed,previous,send,disabled,playSfx}){
    const bridge=s.type==='borrow-floor',dog=s.type==='sleepy-dog',egg=!dog&&!bridge;
    const carpenter=bridge&&!a,cat=dog&&!a,walk=!egg&&!carpenter;
    const n=s.map?.length,focus=bridge?s.walker:a?s.mouse:s.cat;
    const frozen=!!disabled;
    if(ui.wsFloor!==s.floorIdx){
      Object.assign(ui,{wsFloor:s.floorIdx,plank:0,angles:[1,1],toss:false,color:1});
    }
    const button=(attrs,label,off=false)=>`<button class="ex-btn" ${attrs} ${off?'disabled':disabled}>${label}</button>`;
    const note=(text)=>`<small role="status" data-ws-note>${text}</small>`;
    const info=['看卸貨圖','看乳酪櫃圖','看彩蛋樣圖'][bridge?0:dog?1:2];
    const help=s.floorIdx?'✉ 找隊友'+info:bridge?'走到金鑽':dog?'取乳酪回洞':'照樣圖上色';
    const stepIcon=bridge?'worker':a?'mouse':'cat';
    const pad=walk?CoopBoards.pad(svg(68,'<g transform="translate(34 34)">'+Art.face(stepIcon)+'</g>'),
      (dir,icon)=>button(`data-dir="${dir}" aria-label="${cat&&ui.toss?'撥球':'走'}${arrows[R.directions.indexOf(dir)]}"`,icon)):'';
    const undo=()=>button('data-undo','↶ 退一步',s.undoRole!==role);
    function carpenterTools(){
      const tools=s.boards.map((cells,i)=>{
        const angle=ui.angles[i],loaded=R.loaded(s,i);
        const shape=`<g transform="rotate(${angle*90-90} 40 40)" fill="${i?'#62d9cd':'#fcc765'}"><rect x="25" y="25" width="50" height="27" rx="5"/>
          ${s.elbow&&i?'<rect x="25" y="25" width="27" height="50" rx="5"/>':''}
          <circle cx="39" cy="39" r="6" fill="#3f302b"/></g>`;
        return button(`data-board="${i}" aria-pressed="${i===ui.plank}"`,svg(80,shape)+(loaded?'承重':cells.length?'移板':'鋪板'),loaded);
      }).join('');
      return `<div class="ws-tools"><div>${tools}${button('data-rotate','↻ 轉向')}</div>
        <div>${undo()}${note('點水面放圓點，或拖木板')}</div></div>`;
    }
    function paintTools(){
      if(a){
        const tools=R.masks.slice(0,s.floorIdx+1).map(({name},i)=>button(
          `data-mask="${i}" aria-pressed="${s.mask===i}"`,
          svg(40,`<circle cx="20" cy="20" r="18" fill="#ffdd9e"/>${[
            '<path d="M2 20a18 18 0 0 1 36 0" fill="#565872"/>',
            '<circle cx="20" cy="20" r="8" fill="#565872"/>',
            '<circle cx="20" cy="20" r="14" fill="none" stroke="#565872" stroke-width="8"/>'][i]}`)+name)).join('');
        return `<div class="ws-tools"><div>${tools}${button('data-mask="-1"','揭膜',s.mask<0)}</div>
          <div>${button('data-spin="-1"','↶ 左轉')}${button('data-spin="1"','右轉 ↷')}</div>${note('模板固定，彩蛋轉動')}</div>`;
      }
      const paints=R.colors.slice(0,s.floorIdx+3).map((c,i)=>button(
        `data-color="${i}" aria-pressed="${i===ui.color}" style="--paint:${R.palette[i]}"`,
        `<b>${['◌','●','◆','▲'][i]}</b>${c}`)).join('');
      return `<div class="ws-tools"><div>${paints}</div>
        <div>${button(`data-spray style="--paint:${R.palette[ui.color]}"`,ui.color?'噴上'+R.colors[ui.color]:'洗掉露出的顏色')}</div>${note('虛線區有模板保護')}</div>`;
    }
    const caption=`<div class="ws-side"><strong>${bridge?'搬運工':a?'小老鼠':'搗蛋貓'}</strong>
      ${cat?button(`data-toss aria-pressed="${ui.toss}"`,ui.toss?'取消撥球':'撥毛線球'):bridge?undo():''}
      ${note(bridge?(s.floorIdx?'走向箱子推動':'滑動或按方向'):cat?(ui.toss?'選撥球方向':'走位再撥球'):s.cheese?'回到鼠洞':s.empty!==null?'空櫃子':'避開紅色視線')}</div>`;
    const foot=carpenter?carpenterTools():egg?paintTools():pad+caption;
    const cells=egg?'':Array.from({length:n*n},(_,id)=>{
      const piece=carpenter?s.boards.findIndex(c=>c.includes(id)):-1;
      const aim=cat&&ui.toss&&R.directions.find(d=>R.aim(s,d).at===id&&id!==s.cat);
      const active=carpenter&&piece>=0&&ui.plank===piece;
      return `<button class="ws-cell${active?' selected':''}" data-site="${id}" ${piece<0?'':'data-plank="'+piece+'"'}
        aria-label="${coord(id,n)}" ${disabled}>${aim?'<span>'+arrows[R.directions.indexOf(aim)]+'</span>':''}</button>`;
    }).join('');
    const diagram=egg?svg(320,Art.egg(s.ink,s.mask),'ws-egg')+
        (s.goal?`<aside>樣圖${svg(320,Art.egg(s.goal))}</aside>`:''):
      svg(n*64,Art.grid(s),'ws-map')+`<div class="ws-grid" style="--n:${n}">${cells}</div>`;
    const status=dog&&s.cheese?'乳酪到手，回洞口':help;
    const body=`<div class="ws-field">${diagram}<div class="ws-alert" hidden></div></div>
      <div class="ws-status">${status}${egg&&s.mask>=0?'　◈ 遮住'+R.masks[s.mask].name:''}</div>`;
    function bind(root){
      const find=q=>root.querySelector(q);
      const field=find('.ws-field');
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      let timer;
      function flash(text){
        const box=find('.ws-alert');
        box.textContent=text;
        box.hidden=false;
        clearTimeout(timer);
        timer=setTimeout(()=>box.hidden=true,1350);
      }
      function propose(op,data={}){
        if(op!=='undo'){
          const result=R.action(structuredClone(s),op,{...data,role,revision:s.revision});
          if(result.error){playSfx('cb-stop');flash(result.error);return;}
        }
        send(op,data);
      }
      if(changed&&!s.resetBy&&!previous.resetBy){
        if(!reduced){
          const slide=(el,start,end,ms=125)=>{
            if(!el||start==null||end==null||start===end)return;
            const frames=[{transform:`translate(${(start%n-end%n)*64}px,${(Math.floor(start/n)-Math.floor(end/n))*64}px)`},{transform:'translate(0,0)'}];
            el.firstElementChild?.animate(frames,{duration:ms,easing:'ease-out'});
          };
          for(const key of ['walker','cat','mouse','ball']){
            const piece=find(`[data-piece="${key}"]`);
            slide(piece,key==='ball'?s.cat:s.caught!=null&&key==='mouse'?s.caught:previous[key],s[key],key==='ball'||s.caught!=null?330:125);
          }
          s.boxes?.forEach((id,i)=>slide(find(`[data-box="${i}"]`),previous.boxes[i],id));
          if(egg&&s.effect==='turn')find('.ws-shell').animate([{transform:`rotate(${-s.turn*90}deg)`},{transform:'none'}],220);
          if(egg&&s.effect==='spray')root.querySelectorAll('[data-ink]').forEach(el=>{
            const i=+el.dataset.ink;
            if(s.ink[i]!==previous.ink[i])el.animate([{fill:R.palette[previous.ink[i]]},{fill:R.palette[s.ink[i]]}],340);
          });
          if(egg&&s.effect==='mask'){
            const film=find('.ws-film');
            if(s.mask<0&&previous.mask>=0){
              const old=document.createElementNS('http://www.w3.org/2000/svg','svg');
              old.innerHTML=Art.egg(s.ink,previous.mask);
              film.replaceChildren(...old.querySelector('.ws-film').children);
              const peel=film.animate([{opacity:1},{transform:'translateY(-82px)',opacity:0}],280);
              peel.onfinish=()=>film.replaceChildren();
            }else film.animate([{opacity:.1},{opacity:1}],180);
          }
        }
        if(dog&&s.caught!=null)flash('汪！逃回洞口');
        if(dog&&s.cheese&&!previous.cheese)flash(s.floorIdx?'狗狗轉頭了！':'拿到乳酪！');
        playSfx(dog&&s.caught!=null?'wrong':egg||s.ball!=null?'pop':'step');
      }
      if(frozen)return;
      const local=()=>{playSfx('pop');helpers.refresh();};
      const each=(selector,f)=>root.querySelectorAll(selector).forEach(el=>el.onclick=()=>f(el.dataset));
      each('[data-undo]',()=>propose('undo'));
      if(egg){
        each('[data-mask]',d=>propose('mask',{index:s.mask===+d.mask?-1:+d.mask}));
        each('[data-spin]',d=>propose('turn',{turn:+d.spin}));
        each('[data-color]',d=>{ui.color=+d.color;local();});
        each('[data-spray]',()=>propose('spray',{index:ui.color}));
      }else if(carpenter){
        const select=index=>{ui.plank=index;local();};
        const place=(index,at)=>{
          const turn=ui.angles[index],data={index,at,turn};
          if(!R.action(structuredClone(s),'place',{...data,role,revision:s.revision}).error){
            ui.plank=R.loaded(s,1-index)?index:1-index;
          }
          propose('place',data);
        };
        each('[data-rotate]',()=>{ui.angles[ui.plank]=(ui.angles[ui.plank]+1)%4;local();});
        for(const el of root.querySelectorAll('[data-board],[data-plank]')){
          const i=+(el.dataset.board??el.dataset.plank);
          const tap=()=>R.loaded(s,i)?flash('這塊木板正在承重'):select(i);
          helpers.bindDragAndTap(el,{dragButton:true,dropRoot:field,dropSelector:'[data-site]',dropSlop:0,
            preferTouchTarget:()=>true,onTap:tap,onDrop:hit=>place(i,+hit.dataset.site),
            onHover:hit=>{
              field.querySelectorAll('.preview').forEach(c=>c.classList.remove('preview'));
              if(hit)for(const id of R.placement(s,i,+hit.dataset.site,ui.angles[i])){
                find(`[data-site="${id}"]`)?.classList.add('preview');
              }
            }});
          el.onclick=e=>{if(!e.detail)tap();};
        }
        each('[data-site]:not([data-plank])',d=>place(ui.plank,+d.site));
      }else{
        function move(dir){
          const shot=cat&&ui.toss;
          if(shot&&R.aim(s,dir).at!==s.cat)ui.toss=false;
          propose(shot?'toss':'move',{dir});
        }
        each('[data-toss]',()=>{ui.toss=!ui.toss;local();});
        each('[data-dir]',d=>move(d.dir));
        each('[data-site]',d=>{
          const dir=R.directions.find(k=>R.step(s,focus,k)===+d.site||cat&&ui.toss&&R.aim(s,k).at===+d.site);
          if(dir)move(dir);
        });
        CoopBoards.bindSwipe(field,move);
        helpers.bindKeys(root,e=>{
          const i=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(e.key);
          if(i>=0){e.preventDefault();move(R.directions[i]);}
        });
      }
    }
    return {body,foot,bind};
  }
  return board;
})();
