const rounds=require('./duo-round');
const floors=[
  {title:'藍灣校航',start:20,solution:[['R',0,'bl'],['U',1,'blf'],['U',0,'fs'],['U',0,'']],air:4,map:['##E##','..X.#','.#*.#','.#D..','..*.#']},
  {title:'逆流海溝',start:20,solution:[['U',0,''],['U',1,'blf'],['D',1,'b'],['R',1,'bs'],['R',0,'lf'],['U',0,'b'],['R',0,'']],air:7,map:['*..SE','D##.#','..X*.','^#.#.','..>..']},
  {title:'無光之淵',start:24,solution:[['L',0,'b'],['L',0,'bl'],['U',1,'bf'],['R',0,'blf'],['U',0,'b'],['R',0,'bl'],['L',0,'b'],['L',0,'b']],air:8,map:['E.S.*','X#.#D','.<*..','D##X#','*...<']},
];
const directions={U:-5,D:5,L:-1,R:1};
const arrows={'^':'U','v':'D','<':'L','>':'R'};
const systems={boost:2,sonar:2,light:1,float:1};
const cost=p=>1+Object.entries(systems).reduce((n,[key,value])=>n+(p[key]?value:0),0);
function init(f){
  return {map:f.map.join(''),pos:f.start,deep:false,found:[],turn:0,air:f.air,trail:[]};
}
function resolve(st){
  const {A:a,B:b}=st.plans;
  if(st.turn>=st.air)return {message:'氧氣用完，請兩人同意重置。'};
  if(a.deep!==st.deep&&!b.float)return {message:'切換深度需要浮力。'};
  const trail=[st.pos],found=st.found.slice();
  function step(dir){
    const pos=trail.at(-1),next=pos+directions[dir],tile=st.map[next];
    if(!tile||tile==='#'||Math.abs(next%5-pos%5)>1)return '航道受阻，請改變航向或關閉加速。';
    if(tile==='D'&&!a.deep)return '深溝需要深潛。';
    if((tile==='S'||tile==='E')&&a.deep)return '淺灘和港口需在淺層通過。';
    if(tile==='X'&&!b.sonar)return '暗礁需要聲納引導。';
    if(tile==='*'&&b.light&&!found.includes(next))found.push(next);
    trail.push(next);
  }
  for(let i=0;i<(b.boost?2:1);i++){
    const error=step(a.dir);
    if(error)return {message:error};
  }
  // A current acts once at the end of the powered segment.
  const drift=arrows[st.map[trail.at(-1)]];
  if(drift){
    const error=step(drift);
    if(error)return {message:'海流偏移！'+error};
  }
  const pos=trail.at(-1);
  Object.assign(st,{pos,found,trail,deep:a.deep,turn:st.turn+1});
  const cleared=st.map[pos]==='E'&&found.length===st.map.split('*').length-1;
  return {next:true,cleared,message:cleared?'信標全部回收，平安返港！':
    st.turn===st.air?'氧氣用完，請兩人同意重置。':
    st.map[pos]==='*'&&!found.includes(pos)?'開燈經過信標才能回收。':drift?'海流將潛艇推進一格。':'航行完成，請設定下一段。'};
}
const defaults=(_floor,st)=>({A:{dir:st?.plans.A.dir||'U',deep:st?.deep||false},B:{boost:false,sonar:false,light:false,float:false}});
const game=rounds({type:'deep-dive',floors,init,defaults,resolve,
  valid:(r,p)=>r==='A'?Object.keys(directions).includes(p.dir)&&typeof p.deep==='boolean':
    Object.keys(systems).every(k=>typeof p[k]==='boolean')&&cost(p)<=5,
  summary:f=>f.solution.map(([dir,deep,keys])=>({U:'上',D:'下',L:'左',R:'右'})[dir]+(deep?'深':'淺')+
    [...keys].map(k=>({b:'加速',s:'聲納',l:'燈',f:'浮力'})[k]).join('')).join(' → ')});
module.exports={...game,resolve,cost};
