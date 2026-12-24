const mission = require('./duo-mission');
// A pillar can be pushed on grass only. A shadow can support the fox, never a pillar.
const floors = [
  {title:'初日浮橋', map:[
    '~~~~~~',
    '.~.~..',
    '..~...',
    '..~~..',
    '..~~..',
    '~~~~~~',
  ], start:18, exit:11, pillars:[8], heights:[1], sun:'left', solution:'把太陽移到上方，從石柱下方過橋。'},
  {title:'推石過澗', map:[
    '~~~~~~',
    '...~~.',
    '...~~.',
    '....~~',
    '....~~',
    '~~~~~~',
  ], start:12, exit:11, pillars:[13], heights:[1], sun:'up', solution:'石柱向右推一格，左側低日向右鋪橋，從下方繞上橋。'},
  {title:'雙塔接力', map:[
    '~~~~~~',
    '~.~~~~',
    '~~~.~.',
    '~~...~',
    '.~..~~',
    '.~..~~',
  ], start:30, exit:17, pillars:[7,27], heights:[2,1], sun:'right', solution:'上方低日讓高塔向下搭橋。過橋後把矮塔往上推兩格，左側陽光向右搭橋。'},
];
const {trail:action,shadows} = require('./public/field-rules');
module.exports = mission({
  type:'suntrail',floors,action,
  init(f){
    const state={map:f.map,pos:f.start,exit:f.exit,pillars:[...f.pillars],heights:f.heights,sun:f.sun,low:false};
    return {...state,shade:shadows(state)};
  },
  summary:f=>f.solution,
});
