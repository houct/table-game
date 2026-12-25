// The drawing is carried as a private picture clue. There is no public URL
// that encodes a room's selected destination, and no separate map to maintain.
const {outline,grip}=require('./public/sofa-geometry');

module.exports=function drawPlan(map,goal,floor){
  const n=map.length,span=n*64,w=span+100,h=span+190;
  const col=x=>String.fromCharCode(65+x);
  const cell=([x,y])=>col(x)+(y+1);
  const at=i=>i*64+32;
  const border=outline(goal).map(([x,y])=>[at(x),at(y)].join(' ')).join(' ');
  const walls=map.flatMap((line,y)=>[...line].map((v,x)=>v==='#'?
    `<use href="#wall" x="${x*64}" y="${y*64}"/>`:'')).join('');
  const seats=goal.map(([x,y])=>`<use href="#seat" x="${x*64}" y="${y*64}"/>`).join('');
  const marks=[0,1].map(i=>{
    const [x,y]=grip(goal,i);
    return `<use href="#pin${i}" x="${at(x)}" y="${at(y)}"/>`;
  }).join('');
  const labels=map.map((_,i)=>`<text x="${at(i)}" y="-11">${col(i)}</text>
    <text x="-19" y="${at(i)+8}">${i+1}</text>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"
    font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fbe6b1">
    <title>第 ${floor} 層屋主配置圖，紅點 ${cell(goal[0])}，藍菱 ${cell(goal.at(-1))}</title>
    <defs>
      <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">
        <path d="M0 64V0H64" stroke="#74a6b5" fill="none" stroke-width="2.5"/>
        <circle cx="32" cy="32" r="2.6" fill="#709cb3"/>
      </pattern>
      <g id="wall"><rect x="2" y="2" width="60" height="60" fill="#5d7181" stroke="#c6dfdf" stroke-width="2"/>
        <path d="M2 33H62M32 2V33M17 33V62M47 33V62" stroke="#162d46" stroke-width="4"/></g>
      <g id="seat"><rect x="6" y="6" width="52" height="52" rx="13" fill="${floor===2?'#4796c5':'#9460bb'}" stroke="#fff4cd" stroke-width="2"/>
        <path d="M24 24L40 40M24 40L40 24" stroke="#fff" opacity=".6" stroke-width="3"/></g>
      <g id="pin0"><circle r="19" fill="#b42a32" stroke="#fff2cc" stroke-width="2"/><circle r="10" fill="white"/></g>
      <g id="pin1"><circle r="19" fill="#214395" stroke="#fff2cc" stroke-width="2"/><path d="M0-13L12 0 0 13-12 0Z" fill="white"/></g>
    </defs>
    <rect width="100%" height="100%" fill="#153752"/>
    <rect x="9" y="9" width="${w-18}" height="${h-18}" rx="9" fill="none" stroke="#d3b176" stroke-width="2"/>
    <text x="${w/2}" y="53" font-size="30" letter-spacing="3">${floor}F　屋主配置圖</text>
    <g transform="translate(62 108)">
      <g font-size="24" fill="#d6eaf0">${labels}</g>
      <rect width="${span}" height="${span}" fill="url(#grid)" stroke="#d6eaf0" stroke-width="3"/>
      ${walls}<polygon points="${border}" fill="#372940" stroke="#ffd782" stroke-width="4" stroke-linejoin="round"/>
      ${seats}${marks}
    </g>
    <g transform="translate(${w/2} ${h-42})" font-size="29">
      <use href="#pin0" x="-106"/><text x="-52" y="10">${cell(goal[0])}</text>
      <use href="#pin1" x="50"/><text x="104" y="10">${cell(goal.at(-1))}</text>
    </g>
  </svg>`;
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
};
