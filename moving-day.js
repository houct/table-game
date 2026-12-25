const mission = require('./duo-mission');
const {layout} = require('./public/sofa-geometry');
const {moving:action} = require('./public/field-rules');
const drawPlan = require('./sofa-plan');

// The origin is the elbow. The short/long return adds one/two seats.
// The last parameter rotates the entire shape clockwise in quarter turns.
const floors = [
  {title:'新家客廳', map:[
    '......',
    '......',
    '.#....',
    '...#..',
    '...#..',
    '......',
  ], start:layout(2,5,0,0), options:[
    {goal:layout(2,0,0,0), solution:'← ← ◆順 ↑ ↑ ↑ ●逆'},
  ]},
  {title:'貴妃椅進門', map:[
    '#.....',
    '....#.',
    '.....#',
    '#.....',
    '.##...',
    '#.....',
  ], start:layout(5,5,1,2), options:[
    {goal:layout(3,0,1,0), solution:'◆逆 ↑ ↑ ↑ ●順 → ↓ ↓ → ●順 ◆順 → →'},
    {goal:layout(0,1,1,0), solution:'◆逆 ↑ ↑ ↑ ●順 → ↓ ↓ → ●順 ◆順 ↓ ←'},
    {goal:layout(1,2,1,0), solution:'◆逆 ↑ ↑ ↑ ●順 → ↓ ↓ → ●順 ◆順 ↓ ↓'},
  ]},
  {title:'豪宅大搬遷', map:[
    '.......',
    '....##.',
    '.......',
    '.#.....',
    '.......',
    '.#...#.',
    '.......',
  ], start:layout(0,2,2,0), options:[
    {goal:layout(6,2,2,2), solution:'↑ ↑ ●順 → → → → ◆逆 ↑ ●逆 ↑ → ↑ ↑ ●逆 → ↑ ↑'},
    {goal:layout(2,4,2,2), solution:'↑ ↑ ●順 → → → → ◆逆 ↑ ●逆 ↑ → ↑ ↑ ●逆 ← ← ←'},
    {goal:layout(0,2,2,3), solution:'↑ ↑ ●順 → → → → ◆逆 ↑ ●逆 ↑ ↑ ↑ ← ←'},
  ]},
];

// Draw only the finite, verified set once. Both movers share one deal, and a
// restart or a high five keeps the two plans handed out at the opening.
for(const [i,f] of floors.entries()){
  if(!i)continue;
  for(const option of f.options){
    option.clue={forRole:i===1?'A':'B',text:`第 ${i+1} 層・屋主配置圖，給搬家組看。`,
      imageUrl:drawPlan(f.map,option.goal,i+1)};
  }
}

module.exports = mission({
  type:'moving-day',floors,action,
  init(f,revision,previous){
    const plans=previous?.plans ?? floors.map(room=>room.options.length===1?0:Math.floor(Math.random()*room.options.length));
    const clues=floors.slice(1).map((room,i)=>room.options[plans[i+1]].clue);
    return {map:f.map,seats:f.start,goal:f.options[plans[floors.indexOf(f)]].goal,plans,clues};
  },
  project({goal,plans,clues,...board}){
    return board.floorIdx===0?{...board,goal}:board;
  },
  summary:(f,st)=>'● 紅端，◆ 藍端。順／逆時針各轉 90°。從起點走 '+f.options[st.plans[st.floorIdx]].solution,
});
