const mission=require('./duo-mission');
const {turn,home,directions,inverse}=require('./public/cube-geometry');

const floors=[
  {title:'星石初醒', walls:[13,30,36,48,64,88], start:[9,22], goals:[12,24], solution:'RULU'},
  {title:'六面迴旋', walls:[3,15,23,16,33,43,62,61,71,66,86,87], start:[5,41], goals:[28,8], solution:'LLURUUD'},
  {title:'雙曜歸位', walls:[1,7,5,29,19,17,43,39,45,63,54,61,65,78,77,87,91,92],
    start:[10,21], goals:[16,42], solution:'ULUULURRDR'},
];

function action(st,op,{role,dir,revision}) {
  if (st.revision!==revision) return {error:'隊友已操作，請確認新朝向再翻轉。'};
  if (op==='undo') {
    const prev=st.history.at(-1);
    if (!prev || prev.role!==role) return {error:'只有上一步的操作者可以退回。'};
    st.history.pop();
    st.motion={from:st.axes,dir:inverse[prev.dir],paths:prev.paths.map(p=>p.slice().reverse()),id:st.revision+1,undo:true};
    st.axes=prev.from;
    st.cells=prev.paths.map(p=>p[0]);
    st.steps--;
    return {};
  }
  if (op!=='turn' || !(role==='A'?['L','R']:['U','D']).includes(dir)) return {error:'只能翻轉自己的軸。'};
  const {axes,cells,paths}=turn(st,dir);
  st.motion={from:st.axes,dir,paths,id:st.revision+1,role};
  st.history.push(st.motion);
  if (st.history.length>64) st.history.shift();
  st.cells=cells;
  st.axes=axes;
  st.steps++;
  if (cells.every((cell,i)=>cell===st.goals[i])) return {cleared:true,message:'日月雙星同時歸位！'};
  return {};
}

module.exports=mission({
  type:'twin-cube', floors, action,
  init:f=>({axes:home.slice(),cells:f.start.slice(),goals:f.goals.slice(),walls:f.walls.slice(),
    steps:0,par:f.solution.length,history:[],motion:null}),
  project:({history,...rest})=>({...rest,undoRole:history.at(-1)?.role||null}),
  summary:f=>[...f.solution].map(d=>directions[d]).join(' → '),
});
