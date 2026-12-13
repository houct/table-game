// Shared simultaneous planning. A partner's edits never invalidate my plan.
// Each player's version also advances on resolution and on a joint restart.
const mission=require('./duo-mission');
module.exports=function rounds({type,floors,init,defaults,valid,resolve,undo,summary}){
  function fresh(revision,floor,state){
    return {plans:defaults(floor,state),confirmed:{A:false,B:false},versions:{A:revision,B:revision}};
  }
  function action(st,op,{role,version,plan},floor){
    if(version!==st.versions[role])return {error:'這個回合已更新。'};
    if(op==='undo'&&undo&&st.day>0){
      if(st.undoBy&&st.undoBy!==role){
        Object.assign(st,fresh(st.revision+1,floor),{notice:'已回到前一天。',undoBy:null});
        undo(st);
      }else{
        st.undoBy=st.undoBy?null:role;
        st.versions[role]=st.revision+1;
      }
      return {};
    }
    if(op==='plan'){
      if(st.confirmed[role])return {error:'請先撤回確認。'};
      if(!plan||typeof plan!=='object'||!valid(role,plan,st))return {error:'設定超出可用範圍。'};
      st.undoBy=null;
      st.plans[role]=Object.fromEntries(Object.keys(defaults(floor)[role]).map(k=>[k,plan[k]]));
      st.versions[role]=st.revision+1;
      st.notice='';
      return {};
    }
    if(op!=='confirm')return {error:'未知操作。'};
    st.undoBy=null;
    st.confirmed[role]=!st.confirmed[role];
    st.versions[role]=st.revision+1;
    if(!st.confirmed.A||!st.confirmed.B)return {};
    const result=resolve(st,floor);
    // An incompatible pair can be revised by both players without losing a turn.
    const plans=st.plans;
    Object.assign(st,fresh(st.revision+1,floor,st));
    if(!result.next)st.plans=plans;
    st.notice=result.message;
    return result;
  }
  return mission({type,floors,init:(f,rev)=>({...init(f),...fresh(rev,f),notice:'',undoBy:null}),action,summary});
};
