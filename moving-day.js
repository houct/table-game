// Keep the two armrests labelled even after a turn. Either end can face the exit.
const mission = require('./duo-mission');
const floors = [
  {title:'新家客廳', map:[
    '....##',
    '......',
    '......',
    '......',
    '......',
    '##...#',
  ], start:[19,21], goal:[10,22]},
  {title:'窄廊會車', map:[
    '...###',
    '...###',
    '......',
    '##....',
    '###...',
    '###...',
  ], start:[0,12], goal:[21,33]},
  {title:'樓梯轉角', map:[
    '..#...',
    '.###..',
    '...#..',
    '......',
    '......',
    '..#...',
  ], start:[0,12], goal:[5,17]},
];

const {moving:action} = require('./public/field-rules');
module.exports = mission({
  type:'moving-day',floors,action,
  init:f=>({map:f.map,ends:f.start,goal:f.goal}),
  summary:f=>'沙發兩端對準 '+f.goal.map(p=>'ABCDEF'[p%6]+(Math.floor(p/6)+1)).join(' 和 ')+'，兩端可對調。',
});
