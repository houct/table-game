// Public geometry and moves. Only the room knows the later delivery plans.
(function(factory){
  if(typeof module!=='undefined')module.exports=factory();
  else window.WorkshopRules=factory();
})(()=>{
  const directions=['up','right','down','left'];
  const delta=[[0,-1],[1,0],[0,1],[-1,0]];
  const error=msg=>({error:msg});
  function step(s,id,dir){
    const n=s.map.length, [dx,dy]=delta[directions.indexOf(dir)];
    const x=id%n+dx,y=Math.floor(id/n)+dy;
    return s.map[y]?.[x]===undefined?-1:y*n+x;
  }
  const tile=(s,id)=>s.map[Math.floor(id/s.map.length)]?.[id%s.map.length];
  const loaded=(s,i)=>s.boards[i].some(id=>id===s.walker||s.boxes.includes(id));
  function placement(s,i,id,turn){
    const cells=[id,step(s,id,directions[turn])];
    if(s.elbow&&i===1)cells.push(step(s,id,directions[(turn+1)%4]));
    return cells;
  }
  function bridge(s,op,{role,dir,index,at,turn}){
    const land=id=>tile(s,id)==='.'||s.boards.some(board=>board.includes(id));
    const before={walker:s.walker,boxes:s.boxes,boards:s.boards,undoRole:s.undoRole};
    if(op==='undo'&&s.undoRole===role&&s.history?.length){
      Object.assign(s,s.history.pop());
      return {};
    }
    if(op==='place'&&role==='B'&&[0,1].includes(index)&&Number.isInteger(at)&&at>=0&&
        at<s.map.length**2&&[0,1,2,3].includes(turn)){
      if(loaded(s,index))return error('人和箱子先離開木板');
      const cells=placement(s,index,at,turn);
      if(cells.some(id=>tile(s,id)!=='~'||s.boards[1-index].includes(id)))return error('整塊木板都要在空水面');
      if(cells.every(id=>s.boards[index].includes(id)))return error('木板已在這裡');
      s.boards=s.boards.map((b,i)=>i===index?cells:b);
    }else if(op==='move'&&role==='A'&&directions.includes(dir)){
      const to=step(s,s.walker,dir);
      if(!land(to))return error('前面沒有地板');
      if(s.boxes.includes(to)){
        const dest=step(s,to,dir);
        if(!land(dest)||s.boxes.includes(dest))return error('箱子前方需要空地');
        s.boxes=s.boxes.map(id=>id===to?dest:id);
      }
      s.walker=to;
    }else return error('請讓搭檔操作');
    if(s.history){
      s.history.push(before);
      if(s.history.length>80)s.history.shift();
    }
    s.undoRole=role;
    return {cleared:s.goal?.every(id=>(s.boxes.length?s.boxes:[s.walker]).includes(id))};
  }

  // Trace between cell centres. Both vision and sound stop at stone walls.
  function line(s,from,to){
    const n=s.map.length,x=from%n,y=Math.floor(from/n),dx=to%n-x,dy=Math.floor(to/n)-y;
    const steps=2*Math.max(Math.abs(dx),Math.abs(dy));
    for(let i=1;i<steps;i++){
      if(s.map[Math.round(y+dy*i/steps)][Math.round(x+dx*i/steps)]==='#')return false;
    }
    return true;
  }
  function watches(s,dog,id){
    const n=s.map.length,dx=id%n-dog.at%n,dy=Math.floor(id/n)-Math.floor(dog.at/n);
    const [x,y]=delta[directions.indexOf(dog.dir)],depth=dx*x+dy*y;
    return depth>0&&depth<=4&&Math.abs(dx*y-dy*x)<=depth&&tile(s,id)!=='#'&&line(s,dog.at,id);
  }
  function aim(s,dir){
    let at=s.cat;
    for(let i=0;i<3;i++){
      const to=step(s,at,dir);
      if(to<0||tile(s,to)==='#'||s.dogs.some(d=>d.at===to))break;
      at=to;
    }
    const n=s.map.length;
    const dogs=s.dogs.map(d=>{
      const dx=at%n-d.at%n,dy=Math.floor(at/n)-Math.floor(d.at/n);
      if(!line(s,d.at,at)||dx*dx+dy*dy>25)return d;
      const face=Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up');
      return {...d,dir:face};
    });
    return {at,dogs};
  }
  function dogs(s,op,{role,dir}){
    if(!directions.includes(dir))return error('請選方向');
    const mouse=role==='A';
    let ball=null;
    if(op==='toss'&&!mouse){
      const shot=aim(s,dir);
      if(shot.at===s.cat)return error('這個方向撥不出去');
      s.dogs=shot.dogs;
      ball=shot.at;
    }else if(op==='move'){
      const to=step(s,mouse?s.mouse:s.cat,dir);
      if(to<0||tile(s,to)==='#'||s.dogs.some(d=>d.at===to)||(mouse&&tile(s,to)==='='))return error('這裡過不去');
      if(mouse)s.mouse=to;
      else s.cat=to;
    }else return error('讓貓來撥毛線球');
    s.ball=ball;
    s.caught=null;
    s.empty=null;
    if(s.mouse!==s.home&&s.dogs.some(d=>watches(s,d,s.mouse))){
      s.caught=s.mouse;
      s.mouse=s.home;
      s.cheese=false;
      return {message:'汪！老鼠逃回洞口'};
    }
    if(mouse&&!s.cheese&&s.cabinets.includes(s.mouse)){
      if(s.goal===undefined)return {finished:true};
      if(s.mouse===s.goal){
        s.cheese=true;
        if(s.floorIdx>0)s.dogs=s.dogs.map(d=>({...d,dir:d.rest}));
        return {message:s.floorIdx?'拿到了！狗狗轉回來了':'帶乳酪回洞口'};
      }
      s.empty=s.mouse;
      return {message:'空櫃子'};
    }
    return {cleared:s.mouse===s.home&&s.cheese};
  }

  // Three rings, four sectors each, clockwise from upper left.
  const masks=[
    {name:'上半',cells:[0,1,4,5,8,9]},
    {name:'圓心',cells:[0,1,2,3]},
    {name:'外圈',cells:[8,9,10,11]},
  ];
  const palette=['#fff1ca','#fa5e55','#31bfca','#ffba2b'];
  const colors=['清洗','莓紅','湖藍','蜜黃'];
  function paint(s,op,{role,index,turn}){
    if(role==='A'&&op==='mask'&&Number.isInteger(index)&&index>=-1&&index<=s.floorIdx){
      if(s.mask===index)return error('模板已就位');
      s.mask=index;
    }else if(role==='A'&&op==='turn'&&[1,-1].includes(turn)){
      s.ink=s.ink.map((_,i)=>s.ink[(i&~3)+(i%4+4-turn)%4]);
    }else if(role==='B'&&op==='spray'&&[0,1,2,3].includes(index)&&index<=s.floorIdx+2){
      const ink=s.ink.map((c,i)=>masks[s.mask]?.cells.includes(i)?c:index);
      if(ink.every((c,i)=>c===s.ink[i]))return error(index?'露出的部分已是這個顏色':'露出的部分已洗淨');
      s.ink=ink;
    }else return error('請確認角色和工具');
    s.effect=op;
    s.turn=op==='turn'?turn:0;
    return {cleared:s.mask===-1&&s.goal?.every((c,i)=>c===s.ink[i])};
  }
  function action(s,op,p){
    if(p.revision!==s.revision)return error('盤面已更新，請再操作一次');
    return ({'borrow-floor':bridge,'sleepy-dog':dogs,'spray-studio':paint})[s.type](s,op,p);
  }
  return {directions,step,tile,placement,loaded,watches,aim,masks,palette,colors,action};
});
