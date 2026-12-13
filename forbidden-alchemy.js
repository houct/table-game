const rounds=require('./duo-round');
const floors=[
  {"title":"初煉琉璃","raw":["火月","冰日"],"goal":["冰月","火日"],"ticks":6,"solution":["SXSTM-","S-XSTM"]},
  {"title":"水銀渡橋","raw":["火日冰","月冰火"],"goal":["月日冰","冰火火"],"ticks":8,"solution":["SXSTMSM-","S-XSMSTM"]},
  {"title":"星辰鍊成","raw":["日火冰","月風雷"],"goal":["月日風","火雷冰"],"ticks":9,"solution":["S-TMSXSXT","SXSXS-TMT"]},
];
const labels={S:'拆',X:'送',T:'收',M:'合','-':'等'};
// Both read the shelf at the START of a beat. No passing through a busy bridge.
function simulate(f,tapes){
  const bench=f.raw.map(raw=>({raw,hand:'',tray:'',product:''}));
  const frames=[structuredClone(bench)];
  const fail=reason=>({frames,message:'第 '+frames.length+' 拍，'+reason});
  for(let t=0;t<f.ticks;t++){
    const ops=tapes.map(tape=>tape[t]||'-');
    if(ops[0]==='X'&&ops[1]==='X')return fail('橋上相撞！');
    for(let i=0;i<2;i++){
      const a=bench[i],b=bench[1-i],name=i?'銀爐':'金爐';
      switch(ops[i]){
        case 'S':
          if(!a.raw||a.hand)return fail(name+'無料可拆或手中有料。');
          a.hand=a.raw[0];a.raw=a.raw.slice(1);break;
        case 'X':
          if(!a.hand||frames.at(-1)[1-i].tray)return fail(name+'手中無料或對岸盤滿。');
          b.tray=a.hand;a.hand='';break;
        case 'T':
          if(!frames.at(-1)[i].tray)return fail(name+'接料盤是空的。');
          a.product+=a.tray;a.tray='';break;
        case 'M':
          if(!a.hand)return fail(name+'手中無料。');
          a.product+=a.hand;a.hand='';break;
      }
      if(!f.goal[i].startsWith(a.product))return fail(name+'成品順序有誤。');
    }
    frames.push(structuredClone(bench));
    if(bench.every((b,i)=>b.product===f.goal[i]))return {frames,cleared:true,message:'雙爐同光，配方鍊成！'};
  }
  return {frames,message:'拍數用完，請調整兩條指令。'};
}
module.exports={...rounds({type:'forbidden-alchemy',floors,
  init:f=>({raw:f.raw,goal:f.goal,ticks:f.ticks,frames:[],run:0}),
  defaults:()=>({A:{tape:''},B:{tape:''}}),
  valid:(role,p,st)=>typeof p.tape==='string'&&!/[^SXTM-]/.test(p.tape)&&p.tape.length<=st.ticks,
  resolve(st,f){
    const {frames,...result}=simulate(f,[st.plans.A.tape,st.plans.B.tape]);
    st.frames=frames;st.run++;return result;
  },
  summary:f=>f.solution.map(t=>[...t].map(k=>labels[k]).join('')).join(' ／ '),
}),simulate};
