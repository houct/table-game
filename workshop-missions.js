const mission=require('./duo-mission');
const {action,colors,masks}=require('./public/workshop-rules');
const art=require('./public/workshop-art');

const coord=(map,id)=>'ABCDEFGH'[id%map.length]+(Math.floor(id/map.length)+1);
const floor=[
  {title:'潮汐棧道',map:['.~~~~~.','.~~~~~.','.~~~~~.','.~~~~~.','.~~~~~.','.~~~~~.','.~~~~~.'],
    start:21,boxes:[],targets:[[27]]},
  {title:'轉角卸貨',map:['..~~~~.','..~~~~.','..~~~~.','..~~~~.','..~~~~.','..~~~~.','..~~~~.'],
    start:21,boxes:[22],targets:[[13],[41]]},
  {title:'雙船靠岸',map:['..~~.~~.','..~~.~~.','..~~.~~.','..~~.~~.','..~~.~~.','..~~.~~.','..~~.~~.','..~~.~~.'],
    start:16,boxes:[17,41],targets:[[15,39],[31,55],[15,55],[31,39]]},
];
const kennel=[
  {title:'半夜偷吃',map:[
    '.......','=======','..#.#..','.......','.#...#.','.#.#.#.','...#...',
  ],home:21,cat:0,guards:[[17,'down']],targets:[27]},
  {title:'兩面夾擊',map:[
    '.....#.','=.===#.','=#.###.','.......','=###.#.','=##===.','.......',
  ],home:21,cat:0,guards:[[16,'down'],[32,'up']],targets:[13,41]},
  {title:'隔牆有耳',map:[
    '........','==.=#===','=#.##.##','........','=.##.#..','=##===#.','..#...#.','........',
  ],home:24,cat:0,guards:[[18,'down'],[21,'down'],[36,'up']],targets:[39,55]},
];
// A recipe creates both the private order and the teacher's reproducible example.
const studio=[
  {title:'半顆莓果',recipes:['1H2-']},
  {title:'糖心轉印',recipes:['1H2RC3-','2H3LC1-','3H1RC2-']},
  {title:'琉璃彩輪',recipes:['1H2R3O0H3-','2H1R3O0H3-','3H2L1O0H1-']},
];
const commands={H:0,C:1,O:2,'-':-1};
function recipe(code){
  const s={type:'spray-studio',revision:0,floorIdx:2,ink:Array(12).fill(0),mask:-1};
  const steps=[];
  for(const key of code){
    let op,data,label;
    if(Object.hasOwn(commands,key)){
      op='mask'; data={role:'A',index:commands[key]}; label=masks[data.index]?.name||'揭膜';
    }else if(key==='L'||key==='R'){
      op='turn'; data={role:'A',turn:key==='R'?1:-1}; label=key==='R'?'順轉':'逆轉';
    }else{
      op='spray'; data={role:'B',index:+key}; label=colors[data.index];
    }
    const result=action(s,op,{...data,revision:0});
    if(result.error)throw Error(result.error);
    steps.push(label);
  }
  return {goal:s.ink,solution:steps.join(' → ')};
}
function setup(type,floors,label,start,describe){
  for(const [i,f] of floors.entries()){
    f.options=f.recipes?f.recipes.map(recipe):f.targets.map(goal=>({goal}));
    if(!i)continue;
    for(const opt of f.options){
      const svg=art.clue(type,{...start(f,i),map:f.map,goal:opt.goal},label,i+1);
      opt.clue={forRole:i===1?'A':'B',text:`第 ${i+1} 層・${label}，請給${({'borrow-floor':'搬運工','sleepy-dog':'小老鼠','spray-studio':'模板師'})[type]}看。`,
        imageUrl:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')};
    }
  }
  return mission({
    type,floors,action,
    init(f,rev,previous){
      const idx=floors.indexOf(f);
      const plans=previous?.plans??floors.map(room=>Math.floor(Math.random()*room.options.length));
      const clues=floors.slice(1).map((room,i)=>room.options[plans[i+1]].clue);
      return {...(f.map?{map:f.map}:{}),...start(f,idx),goal:f.options[plans[idx]].goal,plans,clues};
    },
    project({plans,clues,history,goal,...board}){
      return board.floorIdx?board:{...board,goal};
    },
    summary:(f,s)=>describe(f,f.options[s.plans[s.floorIdx]],s.floorIdx),
  });
}
module.exports=[
  setup('borrow-floor',floor,'卸貨圖',(f,i)=>({
    walker:f.start,boxes:f.boxes,boards:[[],[]],elbow:i===2,undoRole:null,history:[],
  }),(f,opt,i)=>'目的地 '+opt.goal.map(id=>coord(f.map,id)).join('、')+'。'+[
    '先鋪兩塊直板，踏上第二塊後把第一塊移到前方。',
    '橫鋪兩板，推到最右端。把空板移到腳邊，繞到箱子後面再推。',
    '以中間棧道為跳板，L 板的短邊朝卸貨點反方向，推到底後繞到側邊。原路回來接另一箱。',
  ][i]),
  setup('sleepy-dog',kennel,'乳酪櫃圖',f=>({
    mouse:f.home,cat:f.cat,home:f.home,cabinets:f.targets,cheese:false,ball:null,caught:null,empty:null,
    dogs:f.guards.map(([at,dir])=>({at,dir,rest:dir})),
  }),(f,opt,i)=>'乳酪在 '+coord(f.map,opt.goal)+'。'+[
    '從左上角往右撥，狗就會看向上方。',
    '先從上方引開第一隻，再沿左側下樓，到第二隻下方撥球。拿到乳酪後再引開一次。',
    '先往右撥，沿左邊繞到底下。利用牆角擋住聲音，分段引開守住走道的狗。',
  ][i]),
  setup('spray-studio',studio,'彩蛋樣圖',()=>({
    ink:Array(12).fill(0),mask:-1,effect:null,turn:0,
  }),(f,opt)=>opt.solution),
];
