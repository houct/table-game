const solo = require('./solo-mission');

// Stacks read from the top down. Only the unmasked order ticket travels to players.
const floors = [
  {title:'田園吐司', cols:2, tray:'tlbb', order:'btlb', ticket:'btlb'},
  {title:'雙色牛堡', cols:3, tray:'ctbmlb', order:'blctmb', ticket:'bl??mb'},
  {title:'招牌總匯', cols:3, tray:'mteolcbb-', order:'blemtocb', ticket:'bl??tocb'},
];
const names={b:'吐司',t:'番茄',l:'生菜',c:'起司',m:'肉排',e:'煎蛋',o:'洋蔥'};
const {sandwich} = require('./public/field-rules');
function act(st,op,payload,floor){
  const result=sandwich(st,op,payload);
  if(!result.finished) return result;
  return st.stacks[payload.to]===floor.order ? {cleared:true} : {message:'夾層順序不對，退一步再試。'};
}
module.exports = solo({
  type:'sandwich-flip',floors,act,
  init:f=>({cols:f.cols,stacks:[...f.tray].map(v=>v==='-'?'':v),ticket:f.ticket,history:[]}),
  summary:f=>'由上到下：'+[...f.order].map(k=>names[k]).join('、'),
});
