// Shared SVG artwork keeps the clue diagrams and the live apparatus in register.
(function(factory){
  if(typeof module!=='undefined')module.exports=factory(require('./workshop-rules'));
  else window.WorkshopArt=factory(window.WorkshopRules);
})(R=>{
  const group=(x,y,body,attr='')=>`<g transform="translate(${x} ${y})" ${attr}>${body}</g>`;
  const circle=(r,fill,cx=0,cy=0)=>`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
  const eyes=`<g fill="#201627">${circle(4,'#201627',-10,0)}${circle(4,'#201627',10,0)}${circle(1.4,'white',-11,-1)}${circle(1.4,'white',9,-1)}</g>`;
  function face(kind){
    const dog=kind==='dog',cat=kind==='cat',wood=kind==='worker';
    const color=dog?'#dc934c':cat?'#ef8a47':wood?'#b97445':'#bdbde0';
    const ear=cat?'<path fill="#ed873c" d="M-27 -8L-25 -30 -6 -17H6L25 -30 27 -8Z"/>':
      dog?'<path fill="#804129" d="M-13 -21Q-36 -19 -32 9Q-30 20 -18 8M13 -21Q36 -19 32 9Q30 20 18 8"/>':
      [-19,19].map(x=>circle(13,color,x,-16)+circle(8,'#ff9eaa',x,-16)).join('');
    return `<g stroke="#21172b" stroke-width="3" stroke-linejoin="round">${ear}
      <rect x="-24" y="-23" width="48" height="46" rx="20" fill="${color}"/>
      <g stroke="none"><ellipse rx="16" ry="10" cy="11" fill="#ffebcb"/>${eyes}${circle(4,'#412235',0,7)}
      ${cat?'<path d="M-9 -21l3 10 5 -10 5 10 5 -10" fill="#ad462d"/>':''}
      ${wood?'<path d="M-24 -11A24 19 0 0 1 24 -11" fill="#ffac15"/><rect x="-29" y="-15" width="58" height="8" rx="4" fill="#ffda61"/>':''}</g>
      <path d="M-7 13Q0 20 7 13" fill="none" stroke-width="2"/></g>`;
  }
  const cheese='<path d="M-20 11V-5L6 -18Q21 -15 21 -6V12Z" fill="#ffb72c" stroke="#5b321f" stroke-width="3"/><path d="M-19 -5L6 -17Q19 -14 20 -6Z" fill="#ffed83"/>'+circle(4,'#cf711c',-9,4)+circle(3,'#cf711c',9,1);
  const crate='<rect x="-24" y="-25" width="48" height="48" rx="5" fill="#bd5931" stroke="#482430" stroke-width="4"/><path d="M-18 -18L18 17 M-18 17L18 -18 M-18 -18H18V18H-18Z" stroke="#ffb966" stroke-width="6" fill="none"/>'+circle(5,'#ffde8a');
  const yarn=circle(15,'#ae2851')+'<path d="M-14 0Q0 -14 10 -9 M-13 6Q2 -7 14 -4M-6 13L6 -6M1 14L11 -5" stroke="#ff94aa" stroke-width="3" fill="none"/>';
  const pin='<path d="M0 -24L22 0 0 24 -22 0Z" fill="#ffcf4b" stroke="#fff7c2" stroke-width="4"/>'+circle(8,'#6c441d');
  const wall='<rect x="-31" y="-31" width="62" height="62" rx="7" fill="#262137"/><rect x="-30" y="-31" width="60" height="53" rx="6" fill="#655675"/><path d="M-23 -25H21M-29 -6H29M9 -25V-6M-11 -6V19" stroke="#9985a1" stroke-width="3" opacity=".65"/>';
  function grid(s,plan=false){
    const bridge=!!s.boards,n=s.map.length;
    const at=(id,content,cls='')=>group(32+id%n*64,32+Math.floor(id/n)*64,cls?'<g>'+content+'</g>':content,cls);
    let base='',top='',actors='';
    for(let id=0;id<n*n;id++){
      const x=id%n,y=Math.floor(id/n),t=R.tile(s,id);
      const floor=bridge?['#c08e64','#af7856']:['#54415a','#4b3954'];
      const ground=t==='~'?`<path fill="none" stroke="#72ebef" opacity=".28" stroke-width="3" stroke-linecap="round" d="M-22 -7q5 5 12 0t12 0M3 14q7 4 15 0"/>`:
        t==='#'?wall:`<rect x="-31" y="-31" width="62" height="62" rx="5" fill="${floor[(x+y)%2]}"/>
        ${bridge?'<path d="M-29 -11H30M-29 11H30" stroke="#764a36" stroke-width="2"/>'+circle(2,'#ffe39c',-22,-21)+circle(2,'#69412e',22,21):circle(3,'#79617d')}`;
      base+=at(id,ground+(t==='='?'<path d="M-21 -13V15M0 -13V15M21 -13V15M-30 -6H30M-30 8H30" stroke="#b9988b" stroke-width="6" stroke-linecap="round"/>':''));
      if(bridge){
        const i=s.boards.findIndex(c=>c.includes(id));
        if(i!==-1)top+=at(id,`<rect x="-31" y="-31" width="62" height="62" rx="5" fill="${i?'#4fb7b4':'#f7bb56'}" stroke="#36251b" stroke-width="2"/>
          <path d="M-31 -18H31M-31 18H31" stroke="#18323a" stroke-opacity=".32" stroke-width="3"/>
          ${s.boards[i][0]===id?circle(7,'#352b31')+circle(4,'#ffebad'):''}`);
        if(s.goal?.includes(id))top+=at(id,pin);
        if(!plan&&s.boxes.includes(id))actors+=at(id,crate,`data-box="${s.boxes.indexOf(id)}"`);
      }else{
        if(s.cabinets.includes(id))top+=at(id,`<rect x="-24" y="-25" width="48" height="50" rx="4" fill="#a75b36" stroke="#ffcc84" stroke-width="4"/>
          <path d="M-22 -2H22M-22 12H22" stroke="#592e32" stroke-width="4"/>
          ${s.goal===id?cheese:'<text y="11" font-size="34" font-weight="bold" text-anchor="middle" fill="white">?</text>'}`);
        if(s.home===id)top+=at(id,'<path d="M-22 22V-4a22 22 0 0 1 44 0V22Z" stroke="#f2cd98" stroke-width="5" fill="#170f1f"/>');
        if(!plan&&id!==s.home){
          const count=s.dogs.filter(d=>R.watches(s,d,id)).length;
          if(count)base+=at(id,`<rect x="-32" y="-32" width="64" height="64" fill="#ff5541" opacity="${count>1?.73:.46}"/><path d="M-20 0Q0 -21 20 0Q0 21 -20 0Z" stroke="#ffb493" stroke-width="2" fill="none"/>${circle(6,'#ffb493')}`);
        }
      }
    }
    if(bridge){
      for(const [i,board] of s.boards.entries())for(const id of board.slice(1)){
        const offset=id-board[0];
        top+=at(board[0],`<path d="M0 0L${Math.abs(offset)===1?offset*64:0} ${Math.abs(offset)===n?offset*64/n:0}" stroke="${i?'#206665':'#99511d'}" stroke-width="12" stroke-linecap="round"/>${circle(6,'#fef3bf')}`);
      }
      if(!plan)actors+=at(s.walker,face('worker'),'data-piece="walker"');
    }else{
      for(const d of s.dogs)actors+=at(d.at,face('dog')+`<path d="M-13 -26L0 -38 13 -26Z" fill="#ffbd75" stroke="#56213a" stroke-width="2" transform="rotate(${R.directions.indexOf(d.dir)*90})"/>`);
      if(!plan){
        if(s.ball!=null)actors+=at(s.ball,yarn,'data-piece="ball"');
        for(const [kind,sign] of [['cat',1],['mouse',-1]]){
          const body=face(kind)+(kind==='mouse'&&s.cheese?group(14,18,cheese,''):'');
          actors+=at(s[kind],s.cat===s.mouse?`<g transform="translate(${sign*14} ${-sign*12}) scale(.68)">${body}</g>`:body,`data-piece="${kind}"`);
        }
      }
    }
    return `<rect width="${n*64}" height="${n*64}" fill="${bridge?'#14657a':'#261e39'}"/>${base}${top}${actors}`;
  }
  function egg(ink,mask=-1){
    let film='';
    const cells=ink.map((c,i)=>{
      const ring=Math.floor(i/4),a=[0,49,90][ring],b=[49,90,132][ring];
      const covered=R.masks[mask]?.cells.includes(i);
      const path=`M-${b} 0 A${b} ${b} 0 0 1 0 -${b} L0 -${a} ${a?'A'+a+' '+a+' 0 0 0 -'+a+' 0':'Z'}Z`;
      const symbol=['','●','◆','▲'][c],p=-(a+b)*.354;
      if(covered)film+=`<g transform="rotate(${i%4*90})"><path d="${path}" fill="#2e3349" fill-opacity=".85" stroke="#fff4b6" stroke-dasharray="6 3" stroke-width="2"/><path d="M${p-6} ${p+6}l12 -12" stroke="#f7df9c" stroke-width="4"/></g>`;
      return `<g transform="rotate(${i%4*90})"><path data-ink="${i}" d="${path}" fill="${R.palette[c]}" stroke="#624159" stroke-opacity=".35" stroke-width="1.5"/>
        <text x="${p}" y="${p+4}" font-size="12" fill="#2d1529" opacity=".5" text-anchor="middle">${symbol}</text></g>`;
    }).join('');
    return `<g transform="translate(160 165) scale(.91 1.06)">${circle(141,'#8b543a')}${circle(138,'#f8da92')}<g class="ws-shell">${cells}</g><g class="ws-film">${film}</g>
      <ellipse cx="-48" cy="-87" rx="36" ry="12" fill="#fff" opacity=".21" transform="rotate(-26 -48 -87)"/>
      <path d="M-10 -146L0 -135 10 -146Z" fill="#ffffbf"/></g>`;
  }
  function clue(type,s,label,level){
    const n=s.map?.length;
    const picture=n?grid(s,true):egg(s.goal);
    const size=n?n*64:320;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 592" width="520" height="592">
    <rect width="520" height="592" fill="#152035" rx="22"/>
    <text x="260" y="55" font-size="30" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#ffdc98">第 ${level} 層 · ${label}</text>
    <svg x="22" y="88" width="476" height="476" viewBox="0 0 ${size} ${size}">${picture}</svg></svg>`;
  }
  return {face,yarn,cheese,crate,grid,egg,clue};
});
