const solo=require('./solo-mission');
const floors=[
  {"title":"紫晶脈","radius":2,"digits":[3,8,9,14,15,17,18],"mines":[0,1,6,7,10],"rows":[2,1,2,0,0],"cols":[1,0,1,2,1]},
  {"title":"琥珀窟","radius":2,"digits":[5,12,13,17,18],"mines":[1,2,3,4,9,15,16],"rows":[2,2,1,1,1],"cols":[1,1,2,2,1]},
  {"title":"北極光洞","radius":3,"digits":[1,2,3,6,7,10,13,14,17,18,19,25,29],"mines":[4,8,11,15,23,24,26,30,31,33,35],"rows":[0,2,1,1,3,2,2],"cols":[2,1,4,2,1,0,1]},
];
function init({radius,digits,mines}){
  const cells=[];
  for(let r=-radius;r<=radius;r++)for(let q=-radius;q<=radius;q++){
    if(Math.abs(q+r)<=radius)cells.push({q:q+radius,r:r+radius});
  }
  for(const [i,c] of cells.entries()){
    if(!digits.includes(i))continue;
    c.neighbors=cells.flatMap(({q,r},j)=>
      Math.max(Math.abs(q-c.q),Math.abs(r-c.r),Math.abs(q-c.q+r-c.r))===1?[j]:[]);
    c.value=c.neighbors.filter(n=>mines.includes(n)).length;
  }
  return {radius,cells,marks:cells.map(()=>0),total:mines.length};
}
function act(st,op,{index,mark},f){
  if(op==='mark'&&Number.isInteger(index)&&st.cells[index]&&
      st.cells[index].value===undefined&&[0,1,2].includes(mark)){
    st.marks[index]=mark;return {};
  }
  if(op!=='extract'||st.marks.filter(v=>v===1).length!==st.total)return {error:'請標滿所需的水晶數量。'};
  if(!f.mines.every(i=>st.marks[i]===1))return {message:'礦脈震動！請核對鄰格、橫排與斜列。'};
  return {cleared:true,message:'成功開採整條礦脈！'};
}
module.exports=solo({type:'crystal-mine',floors,init,act,summary:f=>{
  const {cells}=init(f);
  return '水晶 '+f.mines.map(i=>String.fromCharCode(65+cells[i].r)+(cells[i].q+1)).join('、');
}});
