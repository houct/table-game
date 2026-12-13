const rounds=require('./duo-round');
const floors=[
  {title:'發條序曲',pitch:'0120',beat:'0011',keyA:'◆○△',keyB:'◇＋'},
  {title:'晚星圓舞',pitch:'023102',beat:'100201',keyA:'☽✦◇△',keyB:'○∥□'},
  {title:'黎明終章',pitch:'02431240',beat:'01021002',keyA:'♧△○✦♢',keyB:'♤◇☽'},
];
const initial=n=>'0'.repeat(n);
const game=rounds({type:'silent-symphony',floors,
  init:f=>({n:f.pitch.length,run:0,performance:null}),
  defaults:f=>({A:{line:initial(f.pitch.length)},B:{line:initial(f.pitch.length)}}),
  valid:(role,p,st)=>typeof p.line==='string'&&p.line.length===st.n&&
    [...p.line].every(c=>/[0-4]/.test(c)&&Number(c)<floors[st.floorIdx]['key'+role].length),
  resolve(st,f){
    st.run++;
    st.performance=[st.plans.A.line,st.plans.B.line];
    const pitch=st.plans.A.line===f.pitch,beat=st.plans.B.line===f.beat;
    return {cleared:pitch&&beat,message:pitch&&beat?'音樂盒再次唱響！':(pitch?'節奏':beat?'音高':'音高與節奏')+'仍需調整。'};
  },
  summary:f=>[...f.pitch].map((p,i)=>['Do','Re','Mi','Sol','La'][p]+(1+Number(f.beat[i]))+'拍').join(' · '),
});
module.exports={...game,clientState(st,role){
  const f=floors[st.floorIdx],manuals={};
  for(const r of ['A','B']){
    if(role&&role!==r)continue;
    const a=r==='A',line=a?f.beat:f.pitch,key=a?f.keyB:f.keyA;
    manuals[r]={key:f['key'+r],code:[...line].map(c=>key[c]).join('')};
  }
  return {...structuredClone(st),manuals,counts:[f.keyA.length,f.keyB.length]};
}};
