const mission = require('./duo-mission');
const {layout} = require('./public/sofa-geometry');
const {moving:action} = require('./public/field-rules');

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
  ], start:layout(2,5,0,0), goal:layout(2,0,0,0),
    solution:'← ← ◆順 ↑ ↑ ↑ ●逆'},
  {title:'貴妃椅進門', map:[
    '#.....',
    '....#.',
    '.....#',
    '#.....',
    '.##...',
    '#.....',
  ], start:layout(5,5,1,2), goal:layout(2,0,1,0),
    solution:'◆逆 ↑ ↑ ↑ ●順 → ↓ ↓ → ●順 ◆順 →'},
  {title:'豪宅大搬遷', map:[
    '..#....',
    '#......',
    '.....#.',
    '.......',
    '.......',
    '.#.#...',
    '.......',
  ], start:layout(3,1,2,0), goal:layout(6,3,2,2),
    solution:'← ← ◆逆 ← ← ↓ ◆逆 ↓ ← ●逆 ↓ ↓ ↓ ◆順 ↑ ↑ ↑'},
];

module.exports = mission({
  type:'moving-day',floors,action,
  init:f=>({map:f.map,seats:f.start,goal:f.goal}),
  summary:f=>'● 紅端，◆ 藍端。順／逆時針各轉 90°。從起點走 '+f.solution,
});
