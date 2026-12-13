const rounds=require('./duo-round');
// Forecast pairs are rainfall at the dam and city demand downstream.
const floors=[
  {title:'春汛',solution:[[2,1,0,0],[2,3,0,0],[2,0,3,0]],lake:5,forecast:[[2,2],[3,3],[2,2]],power:4,farm:3,recycle:0},
  {title:'旱季',solution:[[2,1,0,0],[2,3,0,0],[0,3,0,0],[3,1,3,1]],lake:7,forecast:[[3,2],[0,3],[4,2],[2,3]],power:8,farm:3,recycle:1},
  {title:'暴雨鋒面',solution:[[2,1,0,0],[1,3,0,0],[1,3,0,0],[1,3,1,0],[3,1,3,2]],lake:6,forecast:[[4,2],[4,2],[0,4],[4,2],[1,2]],power:11,farm:4,recycle:2},
];
function init(f){
  return {forecast:f.forecast,day:0,lake:f.lake,pond:0,inbound:0,power:0,farm:0,
    recycle:0,targetRecycle:f.recycle,targetPower:f.power,targetFarm:f.farm,log:[]};
}
function resolve(st){
  const {A:{gate,turbine},B:{fields,returnFlow}}=st.plans;
  const [rain,city]=st.forecast[st.day];
  const lake=st.lake+rain-gate-turbine+returnFlow;
  const pond=st.pond+st.inbound+gate-city-fields-returnFlow;
  if(st.lake+rain<gate+turbine)return {message:'回收水明早才可用，請減少上游出水。'};
  if(lake>7)return {message:'水庫將溢出，請增加放水或減少回收。'};
  if(pond<0)return {message:'下游缺水，請增加直放或減少分流。'};
  if(pond>2)return {message:'下游池將溢出，請多灌溉或回收。'};
  const recycle=st.recycle+returnFlow,power=st.power+turbine,farm=st.farm+fields;
  const last=st.day+1===st.forecast.length;
  if(last&&(recycle<st.targetRecycle||lake<2||power<st.targetPower||farm<st.targetFarm))
    return {message:'季末需保留庫水 2 並完成發電、灌溉和回收，可退回前一天。'};
  st.log.push({lake:st.lake,pond:st.pond,inbound:st.inbound,power:st.power,farm:st.farm,recycle:st.recycle,plans:st.plans});
  Object.assign(st,{day:st.day+1,lake,pond,inbound:turbine,recycle,power,farm});
  return {next:true,cleared:last,message:last?'兩城平安度過本季！':'調度完成，請核對今日的雨量與用水。'};
}
const valid=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
module.exports={...rounds({type:'twin-water',floors,init,resolve,
  undo:st=>Object.assign(st,st.log.pop(),{day:st.day-1}),
  defaults:()=>({A:{gate:0,turbine:0},B:{fields:0,returnFlow:0}}),
  valid:(r,p)=>r==='A'?valid(p.gate,3)&&valid(p.turbine,3):valid(p.fields,3)&&valid(p.returnFlow,2),
  summary:f=>'每日依序為直放、發電、灌溉、回收　'+f.solution.map(r=>r.join('·')).join(' → '),
}),resolve};
