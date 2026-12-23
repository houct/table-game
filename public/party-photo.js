// Draw locally at print resolution. Only the public roster and the result enter the image.
window.partyPhoto = function partyPhoto(state) {
  const { cast, players, total } = state.party;
  const canvas = document.createElement('canvas');
  const W=canvas.width=1920, H=canvas.height=1080;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','通關合照，'+cast.map(c=>c.name+'・'+c.role).join('、'));
  const g=canvas.getContext('2d');
  const gold='#ffdf96', ivory='#fffae6', ink='#0a1930';
  function oval(x,y,w,h,color) {
    g.fillStyle=color;
    g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
  }
  function box(x,y,w,h,r,color,line) {
    g.beginPath();g.roundRect(x,y,w,h,r);
    if(color){g.fillStyle=color;g.fill();}
    if(line){g.strokeStyle=line;g.lineWidth=2;g.stroke();}
  }
  function label(str,x,y,size,color,width,serif=false) {
    g.fillStyle=color;
    g.font='bold '+size+'px '+(serif?'"Noto Serif TC","PMingLiU",serif':'"Microsoft JhengHei",sans-serif');
    g.textAlign='center';g.textBaseline='middle';
    g.fillText(str,x,y,width);
  }
  function star(x,y,r,color) {
    g.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4, l=i%2?r*.32:r;
      g.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);
    }
    g.fillStyle=color;g.fill();
  }
  function fade(x,y,r,c) {
    const glow=g.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,c);glow.addColorStop(1,'transparent');
    oval(x,y,r,r,glow);
  }
  const palettes=[['#50e5cb','#177d82'],['#ffbc66','#a44b35'],['#a3c4ff','#395bad'],
    ['#ff97ae','#a23865'],['#c6aeff','#7151b9'],['#ace785','#34846c']];
  // Little expedition crew with different enamel helmets, insignia and expressions.
  function badge(x,y,scale,i,member) {
    let h=i+1;
    for(const ch of member.role)h=(h*31+ch.codePointAt(0))>>>0;
    const [bright,dark]=palettes[(i*5)%palettes.length];
    g.save();g.translate(x,y);g.scale(scale,scale);
    g.lineCap='round';
    fade(0,-22,82,dark+'ae');
    oval(0,-17,57,57,bright);
    oval(0,-17,55,55,ink);
    oval(0,-17,50,50,dark);
    g.save();g.translate(0,-14);g.rotate(((h%9)-4)*.032);
    for (const side of [-1,1]) {
      oval(39*side,-2,12,18,ink);
      oval(40*side,-3,9,14,gold);
      oval(41*side,-4,6,9,dark);
    }
    const shell=g.createLinearGradient(0,-54,0,33);
    shell.addColorStop(0,'#fff5cd');shell.addColorStop(.23,bright);shell.addColorStop(1,dark);
    oval(0,-8,43,44,shell);
    oval(0,-2,37,31,ink);
    const glass=g.createLinearGradient(0,-32,0,32);
    glass.addColorStop(0,'#33597b');glass.addColorStop(.6,ink);glass.addColorStop(1,'#173557');
    oval(0,-1,34,28,glass);
    oval(-19,-17,7,3,'#ffffff55');
    for(const side of [-1,1]){
      const blink=h%5===0 || (side===1 && h%4===0);
      if(blink) {
        g.beginPath();g.arc(side*13,3,6,Math.PI*1.1,Math.PI*1.9);
        g.lineWidth=4;g.strokeStyle=ivory;g.stroke();
      } else {
        oval(side*13,-1,4.2,7.2,ivory);
        oval(side*13,1,2,3,bright);
      }
      oval(side*22,9,5,2.8,'#ff9e8d');
    }
    g.beginPath();g.arc(0,6,7,.15*Math.PI,.85*Math.PI);
    g.lineWidth=2.6;g.strokeStyle=ivory;g.stroke();
    if(h%3===1) {
      box(-37,-38,74,10,5,ink);
      box(-34,-37,68,6,3,gold);
    } else if(h%3===2) {
      for(const side of [-1,1])oval(14*side,-41,12,10,ink);
      for(const side of [-1,1])oval(14*side,-42,9,7,'#7bc9ea');
    }
    oval(0,-42,12,12,ink);
    star(0,-42,10,gold);
    g.restore();
    box(-33,15,66,13,6,ink);box(-30,16,60,8,4,bright);star(0,21,9,gold);
    box(-82,31,164,62,15,'#09182bea',dark);
    const name=member.name;
    label(name,0,49,26,ivory,151);
    label(member.role,0,78,23,bright,149);
    g.restore();
  }
  const sky=g.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#102541');sky.addColorStop(1,'#060e20');g.fillStyle=sky;g.fillRect(0,0,W,H);
  fade(W/2,0,940,'#268b8b99');
  fade(10,H,680,'#43378778');fade(W,H,680,'#17587677');
  for(let i=0;i<300;i++){
    const x=35+(i*197+i*i*71)%1850, y=32+(i*113+i*i*3)%1010;
    star(x,y,i%7===0?5:2,i%2?'#fff7b069':'#c3fff867');
  }
  for(const inset of [19,30])box(inset,inset,W-2*inset,H-2*inset,30,null,inset===19?'#deaf67':'#deaf6769');
  for(const x of [42,W-42])for(const y of [42,H-42])star(x,y,19,gold);
  label(state.deckTitle,302,91,37,gold,445,true);
  label('全 隊 通 關',960,89,80,ivory,560,true);
  for(const side of [-1,1]){
    star(960+side*297,84,24,gold);
    star(960+side*341,84,10,gold);
  }
  const time=formatDuration(state.finishedAt-state.startedAt);
  label(players+' 人   ·   '+total+' 關   ·   '+time,1610,91,34,gold,475);
  box(75,145,1770,2,1,'#ffd68c66');
  const count=cast.length;
  const cols=Math.max(1,Math.ceil(Math.sqrt(count*2.2)));
  const rows=Math.max(1,Math.ceil(count/cols));
  const dx=1810/cols, dy=870/rows;
  const scale=Math.min(dx/176,dy/194,3.8);
  cast.forEach((m,i)=>{
    const row=Math.floor(i/cols), onRow=Math.min(cols,count-row*cols);
    badge(W/2+(i%cols-(onRow-1)/2)*dx,164+(row+.5)*dy-8*scale,scale,i,m);
  });
  return canvas;
};
