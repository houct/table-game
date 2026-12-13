const mission=require('./duo-mission');
// Each click advances an instrument and nudges its linked instrument in
// the other room by one notch. Negative links run backwards.
const floors=[
  {title:'脈衝啟動',links:[[1,2,3],[2,3,1]],solution:[1,3,2,-1]},
  {title:'反相線圈',links:[[-2,1,3],[3,-1,2]],solution:[1,1,3,1,-2,-2]},
  {title:'雙星共振',links:[[-3,1,-2],[3,-2,1]],solution:[1,1,1,1,2,1,-3,-1]},
];
const empty=()=>[[0,0,0],[0,0,0]];
function tune(dials,links,r,n){
  const index=Math.abs(n)-1,other=links[r][index],delta=Math.sign(n);
  dials[r][index]=(dials[r][index]+4+delta)%4;
  dials[1-r][Math.abs(other)-1]=(dials[1-r][Math.abs(other)-1]+4+Math.sign(other)*delta)%4;
}
for(const f of floors){
  f.goal=empty();
  f.solution.forEach((n,i)=>tune(f.goal,f.links,i%2,n));
}
function action(st,op,{role,revision,n},f){
  if(revision!==st.revision)return {error:'儀表已更新。'};
  const i=role==='A'?0:1;
  if(op==='undo'&&st.turn!==role&&st.history.length){
    tune(st.dials,f.links,i,-st.history.pop());st.steps--;
  }else{
    if(op!=='tune'||role!==st.turn||![-3,-2,-1,1,2,3].includes(n))return {error:'請依序輪流校準。'};
    tune(st.dials,f.links,i,n);
    st.steps++;st.history.push(n);
    if(st.history.length>64)st.history.shift();
  }
  st.turn=st.turn==='A'?'B':'A';
  if(st.dials.every((row,r)=>row.every((d,j)=>d===f.goal[r][j])))
    return {cleared:true,message:'兩室波形重合，核心穩定！'};
  return {};
}
const label=n=>['頻','波','印'][Math.abs(n)-1]+(n>0?'＋':'－');
module.exports={...mission({type:'energy-cores',floors,action,
  init:f=>({dials:empty(),turn:'A',links:f.links,steps:0,history:[]}),
  project:({history,...st},viewer)=>{
    const goal=floors[st.floorIdx].goal;
    const manuals={};
    if(!viewer||viewer==='A')manuals.A=goal[1];
    if(!viewer||viewer==='B')manuals.B=goal[0];
    return {...st,manuals,canUndo:!!history.length};
  },
  summary:f=>f.solution.map((n,i)=>(i%2?'乙':'甲')+label(n)).join(' → '),
}),tune};
