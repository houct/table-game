const solo=require('./solo-mission');
// Each room has six canvases. The near and far perspective offer different
// transfers. The painter's diary disambiguates the routes through the rooms.
const floors=[
  {title:'晨光庭院',start:'日',goal:'花',solution:[2,0,4,1],near:[0],
    tiles:[['雨葉','水芽'],['葉花','芽月'],['日水','風雨'],['月葉','雨花'],['芽葉','葉水'],['水風','花月']]},
  {title:'潮汐燈塔',start:'月',goal:'日',solution:[4,1,3,2,0],near:[4,2],
    tiles:[['火日','雨風'],['潮風','風潮'],['雨日','雷火'],['風雷','火雷'],['月雨','月潮'],['雨火','風雨']]},
  {title:'畫中之門',start:'星',goal:'門',solution:[1,5,3,0,4,2],near:[5,0,2],
    tiles:[['火月','火金'],['星雨','星火'],['月門','匙門'],['雷火','雨月'],['金匙','月金'],['雨金','雨雷']]},
];
function init(f){
  return {tiles:f.tiles,start:f.start,goal:f.goal,n:f.solution.length,
    order:Array(f.solution.length).fill(null),zoom:f.tiles.map(()=>0),reach:null};
}
function act(st,op,{tile,slot},f){
  if(op==='shine'){
    if(st.order.includes(null))return {error:'畫框還沒填滿。'};
    let light=st.start;st.reach=0;
    for(const id of st.order){
      const [input,output]=st.tiles[id][st.zoom[id]];
      if(light!==input)return {message:'光停在第 '+(st.reach+1)+' 幅前，請核對入口。'};
      light=output;st.reach++;
    }
    if(light!==st.goal)return {message:'光已穿過所有畫作，終點物件不符。'};
    if(st.order.some((id,i)=>!!st.zoom[id]!==f.near.includes(f.solution[i])))
      return {message:'光路相通，但畫家日記的構圖仍未復原。'};
    return {cleared:true,message:'畫框連成一景，第七幅畫顯影了！'};
  }
  if(!Number.isInteger(tile)||!st.tiles[tile])return {error:'無此畫作。'};
  if(op==='zoom')st.zoom[tile]=1-st.zoom[tile];
  else if(op==='place'&&Number.isInteger(slot)&&slot>=-1&&slot<st.n){
    const prev=st.order.indexOf(tile);
    if(prev>=0)st.order[prev]=slot>=0?st.order[slot]:null;
    if(slot>=0)st.order[slot]=tile;
  }else return {error:'請選擇一個畫框。'};
  st.reach=null;
  return {};
}
module.exports=solo({type:'lost-gallery',floors,init,act,summary:f=>f.solution.map(i=>
  String.fromCharCode(65+i)+(f.near.includes(i)?'近':'遠')).join(' → ')});
