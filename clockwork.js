const solo=require('./solo-mission');
const floors=[
  {title:'銅心初動',start:6,map:['#####','#.*T#','##..#','##.*#','#####'],exit:18,
    solution:['FFFF','',1]},
  {title:'迴轉熔爐',start:0,map:['.I.*.','####I','####*','####.','*..I*'],exit:20,
    solution:['FFFR','',3]},
  {title:'螺旋密室',start:0,map:['..*.*','.#.#.','T*..*','.#.#.','.#.##'],exit:12,
    solution:['PPRPR','FF',2]},
];
// T turns the automaton, I carries it one more square. A move through a
// conveyor consumes a single instruction but can light several cells.
function home(f){return {pos:f.start,dir:1,lit:[],pc:0,halt:false};}
function init(f){return {...home(f),map:f.map.join(''),exit:f.exit,main:'',sub:'',loop:1,path:[]};}
const compile=({main,sub,loop})=>main.replaceAll('P',sub).repeat(loop);
function act(st,op,{main,sub,loop},f){
  if(op==='write'){
    if(typeof main!=='string'||typeof sub!=='string'||main.length+sub.length>8||
        /[^FLRP]/.test(main)||/[^FLR]/.test(sub)||!Number.isInteger(loop)||loop<1||loop>4)
      return {error:'主程式與副程式共八格，不能巢狀呼叫。'};
    Object.assign(st,home(f),{main,sub,loop,path:[]});
    return {};
  }
  if(op==='rewind'){Object.assign(st,home(f),{path:[]});return {};}
  if(op!=='step'||st.halt||!st.main||(st.main.includes('P')&&!st.sub))return {error:'請先完成指令，或將守衛送回原點。'};
  const code=compile(st),cmd=code[st.pc++];
  st.path=[st.pos];
  if(cmd==='F'){
    do{
      const next=st.pos+[-5,1,5,-1][st.dir];
      if(!st.map[next]||st.map[next]==='#'||Math.abs(next%5-st.pos%5)>1){
        st.halt=true;return {message:'撞到牆了！修改程式或回起點再試。'};
      }
      st.pos=next;st.path.push(next);
      if(st.map[next]==='*'&&!st.lit.includes(next))st.lit.push(next);
      if(st.map[next]==='T')st.dir=(st.dir+1)%4;
    }while(st.map[st.pos]==='I');
  }else st.dir=(st.dir+(cmd==='R'?1:3))%4;
  if(st.pos===st.exit&&st.lit.length===st.map.split('*').length-1)
    return {cleared:true,message:'守衛點亮所有齒輪，工坊重新運轉！'};
  st.halt=st.pc===code.length;
  return {message:st.halt?'指令用完了，檢查路徑再試。':''};
}
module.exports=solo({type:'clockwork',floors,init,act,summary:f=>{
  const [main,sub,n]=f.solution;
  const label=s=>[...s].map(c=>({F:'進',L:'左',R:'右',P:'副'})[c]).join(' ');
  return '主 '+label(main)+' × '+n+(sub?'，副 '+label(sub):'');
}});
