// Shared protocol for two-player, three-stage missions. The room server
// supplies the card owner's role; only the GM sandbox can choose either role.
function mission({type, floors, init, action, summary, project, onResetVote}) {
  function createState(floorIdx=0,revision=0,previous) {
    return {type,floorIdx,revision,floorTitle:floors[floorIdx].title,
      completed:false,stageClear:null,resetBy:null,...init(floors[floorIdx],revision,previous)};
  }
  function handleAction(st,op,payload) {
    const {role,revision,floorIdx}=payload||{};
    if (!['A','B'].includes(role) || st.completed || floorIdx!==st.floorIdx)
      return {error:'角色或關卡已變更，請重新確認。'};
    if (st.stageClear) {
      if (op!=='readyNext') return {error:'本層已完成，請與隊友擊掌。'};
      st.stageClear['ready'+role]=true;
      if (!st.stageClear.readyA || !st.stageClear.readyB) return {solved:false,message:'等待隊友擊掌。'};
      Object.assign(st,createState(floorIdx+1,st.revision+1,st));
      return {solved:false,floorCleared:true};
    }
    if (op==='restart') {
      if (revision!==st.revision) return {error:'請重新確認目前盤面。'};
      if (st.resetBy && st.resetBy!==role) {
        Object.assign(st,createState(floorIdx,st.revision+1,st));
        return {solved:false,message:'兩人已同意重新開始本層。'};
      }
      st.resetBy=st.resetBy?null:role;
      onResetVote?.(st);
      st.revision++;
      return {solved:false};
    }
    const result=action(st,op,payload,floors[floorIdx]);
    if (result.error) return result;
    st.revision++;
    st.resetBy=null;
    if (!result.cleared) return {solved:false,message:result.message};
    if (floorIdx+1===floors.length) {
      st.completed=true;
      return {solved:true,message:result.message};
    }
    st.stageClear={readyA:false,readyB:false,nextFloorTitle:floors[floorIdx+1].title};
    return {solved:false,stageCleared:true,message:result.message};
  }
  return {TYPE:type,FLOORS:floors,createState,handleAction,
    clientState:(st,viewer)=>structuredClone(project?project(st,viewer):st),
    answerSummary:st=>summary(floors[st.floorIdx],st)};
}
module.exports=mission;
