// The server owns every board transition, including GM preview actions.
module.exports=function solo({type,floors,init,act,summary}){
  function createState(floorIdx=0,revision=0){
    const floor=floors[floorIdx];
    return {type,floorIdx,revision,floorTitle:floor.title,completed:false,stageClear:null,
      notice:'',...init(floor)};
  }
  function handleAction(st,op,payload={}){
    if(st.completed||payload?.revision!==st.revision||payload?.floorIdx!==st.floorIdx)
      return {error:'盤面已更新。'};
    const floor=floors[st.floorIdx];
    if(st.stageClear){
      if(op!=='nextFloor')return {error:'這一層已完成。'};
      Object.assign(st,createState(st.floorIdx+1,st.revision+1));
      return {solved:false,floorCleared:true};
    }
    if(op==='reset'){
      Object.assign(st,createState(st.floorIdx,st.revision+1));
      return {solved:false};
    }
    const result=act(st,op,payload,floor);
    if(result.error)return result;
    st.notice=result.message||'';
    st.revision++;
    if(!result.cleared)return {solved:false,message:st.notice};
    if(st.floorIdx+1===floors.length){
      st.completed=true;
      return {solved:true,message:st.notice};
    }
    st.stageClear={nextFloorTitle:floors[st.floorIdx+1].title};
    return {solved:false,stageCleared:true,message:st.notice};
  }
  return {TYPE:type,FLOORS:floors,createState,handleAction,clientState:st=>structuredClone(st),
    answerSummary:st=>summary(floors[st.floorIdx])};
};
