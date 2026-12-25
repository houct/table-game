// Shared by server validation and immediate, reversible board edits. No level solutions here.
(function(){
  'use strict';
  const steps = {up:[0,-1],right:[1,0],down:[0,1],left:[-1,0]};
  const validDir = dir=>typeof dir==='string' && Object.hasOwn(steps,dir);
  const sofa=typeof module!=='undefined'?require('./sofa-geometry'):window.SofaGeometry;
  function moving(st,op,{role,revision,dir,end,turn}) {
    if(revision!==st.revision) return {error:'沙發已移動，請再試一次。'};
    let result;
    if(op==='move' && role==='A' && validDir(dir)){
      result=sofa.slide(st.map,st.seats,steps[dir]);
    }else if(op==='turn' && role==='B' && [0,1].includes(end) && [-1,1].includes(turn)){
      result=sofa.swing(st.map,st.seats,end,turn);
    }else return {error:'搬運員平移，領班選端轉向。'};
    if(result.wall)return {...result,error:op==='turn'?'轉彎擦到牆了。':'前面是牆。'};
    st.seats=result.seats;
    // A client can predict the motion, but only the server has the owner's plan.
    return {cleared:!!st.goal && sofa.fits(st.seats,st.goal)};
  }

  function offset(pos,[dx,dy],distance){
    const x=pos%6+dx*distance, y=Math.floor(pos/6)+dy*distance;
    return x>=0 && x<6 && y>=0 && y<6 ? y*6+x : -1;
  }
  function shadows({pillars,heights,sun,low}){
    const tiles = new Set();
    pillars.forEach((p,i)=>{
      for(let n=1;n<=heights[i]+Number(low);n++){
        const q=offset(p,steps[sun],-n);
        if(q<0 || pillars.includes(q)) break;
        tiles.add(q);
      }
    });
    return [...tiles];
  }
  function trail(st,op,{role,revision,dir,low}){
    if(revision!==st.revision) return {error:'光影已變化，請再試一次。'};
    const grass = p=>st.map[Math.floor(p/6)]?.[p%6]==='.';
    if(op==='walk' && role==='A' && validDir(dir)){
      const to=offset(st.pos,steps[dir],1), i=st.pillars.indexOf(to);
      if(i>=0){
        const beyond=offset(to,steps[dir],1);
        if(!grass(beyond) || st.pillars.includes(beyond) || beyond===st.exit)
          return {error:'石柱只能推到空草地。'};
        st.pillars[i]=beyond;
        st.shade=shadows(st);
      }else if(!grass(to) && !st.shade.includes(to)){
        return {error:'前方沒有影橋。'};
      }
      st.pos=to;
    }else if(op==='sun' && role==='B' && validDir(dir) && typeof low==='boolean'){
      const shade=shadows({...st,sun:dir,low});
      if(!grass(st.pos) && !shade.includes(st.pos)) return {error:'先讓小狐上岸，再移開影子。'};
      Object.assign(st,{sun:dir,low,shade});
    }else return {error:'小狐走路，日輪鷹調整陽光。'};
    return {cleared:st.pos===st.exit};
  }

  const adjacent = (i,j,cols)=>Math.abs(i%cols-j%cols)+Math.abs(Math.floor(i/cols)-Math.floor(j/cols))===1;
  function sandwich(st,op,{from,to}){
    if(op==='undo' && st.history.length){
      st.stacks=st.history.pop();
      return {};
    }
    const {cols,stacks} = st;
    const valid = i=>Number.isInteger(i) && i>=0 && i<stacks.length && stacks[i];
    if(op!=='flip' || !valid(from) || !valid(to) ||
      !adjacent(from,to,cols))
      return {error:'只能翻到上下左右相鄰的食材上。'};
    st.history.push([...stacks]);
    stacks[to]=[...stacks[from]].reverse().join('')+stacks[to];
    stacks[from]='';
    if(stacks[to].length===st.ticket.length) return {finished:true};
    if(stacks.some((v,i)=>v && !stacks.some((w,j)=>w &&
      adjacent(i,j,cols))))
      return {message:'有食材落單了，退一步再試。'};
    return {};
  }
  const api={moving,trail,shadows,sandwich,adjacent};
  if(typeof module!=='undefined') module.exports=api;
  else window.FieldRules=api;
})();
