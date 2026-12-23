/* 重力星盤。座標以一格為單位，Z 軸向上。板面各高度用正交投影，
 * 柱體依深度繪製，球心和球面裝飾跟著傾角、實際滾動距離投影。 */
window.AstrolabeScene = (() => {
  const TAU = 2 * Math.PI;
  const R = .408;
  const vectors = {up:[0,-1], down:[0,1], left:[-1,0], right:[1,0]};
  const palettes = [
    ['#ffe0b5','#ff6952','#dd2334','#680f31','#ff9185'],
    ['#d4fcff','#4fdcff','#1673ed','#132678','#87f1ff']
  ];
  const clamp = t => Math.min(1, Math.max(0, t));
  const ease = t => t*t*(3-2*t);
  const distance = (a,b) => Math.hypot(b[0]-a[0], b[1]-a[1]);

  function create(canvas, sound) {
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let unit, center, sinX, cosX, sinY, cosY;
    let state, turn, lastTime, frame, progress = 0;
    const queue = [];
    // 共用正交相機，水平面、垂直切面及球體採用同一組投影。
    function project(x,y,z) {
      const h = cosY*z - sinY*x;
      return [cosY*x + sinY*z, cosX*y - sinX*h, sinX*y + cosX*h];
    }
    function screen() {
      ctx.setTransform(unit,0,0,unit,center,center);
    }
    function plane(z) {
      ctx.setTransform(unit*cosY, unit*sinX*sinY, 0, unit*cosX,
        center + unit*sinY*z, center - unit*sinX*cosY*z);
    }
    function gradient(g, colors) {
      colors.forEach((c,i) => g.addColorStop(i/(colors.length-1),c));
      return g;
    }
    const linear = (x,y,u,v,...colors) => gradient(ctx.createLinearGradient(x,y,u,v),colors);
    const radial = (x,y,r,...colors) => gradient(ctx.createRadialGradient(x,y,0,x,y,r),colors);
    function path(points,fill) {
      ctx.beginPath();
      points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function box(x,y,r,corner,fill) {
      ctx.beginPath();
      ctx.roundRect(x-r,y-r,2*r,2*r,corner);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function circle(x,y,r,fill,stroke,width) {
      ctx.beginPath();
      ctx.arc(x,y,r,0,TAU);
      if (fill) { ctx.fillStyle=fill; ctx.fill(); }
      if (stroke) { ctx.lineWidth=width; ctx.strokeStyle=stroke; ctx.stroke(); }
    }
    function plate() {
      // 厚底、雙層黃銅框、內緣背光與嵌入式鉚釘。
      const shine = sinY*3 + sinX*2;
      for (let i=0; i<=9; i++) {
        plane(-.32+i*.047);
        box(0,0,2.775,.25,i===1?'#ac713c':i===7?'#1b1318':
          linear(-2.8,0,2.8,0,'#48271a','#9e683c','#643c24','#b58852','#492514'));
      }
      plane(.12);
      box(0,0,2.77,.25,linear(-3+shine,-3,2+shine,3,'#9a642b','#ffeab1','#a26a34','#fce2a3','#a46327'));
      box(0,0,2.72,.215,linear(-3,-2,3,3,'#32251d','#906238','#36231b','#92683f'));
      box(0,0,2.585,.12,'#f6c378');
      box(0,0,2.545,.08,'#07111f');
      for (const x of [-2.645,2.645]) for (const y of [-2.645,2.645]) {
        circle(x,y,.084,linear(x,y-.075,x,y+.075,'#fff2cf','#dbac69','#7b471e'),'#40210c',.018);
        ctx.fillStyle='#583516';
        ctx.fillRect(x-.049,y-.014,.098,.028);
      }
      plane(0);
      const tile = linear(-2.6+shine,-3,2,3,'#51657a','#22394f','#15283e','#324760');
      for(let x=-2;x<=2;x++) for(let y=-2;y<=2;y++) {
        box(x,y,.492,.064,'#667687');
        box(x,y+.012,.488,.06,tile);
        ctx.fillStyle='#09132577';
        ctx.fillRect(x-.44,y+.455,.88,.024);
      }
      // 銅製星軌，用來讀出傾斜中的盤心。
      circle(0,0,1.98,null,'#ebc48636',.018);
      circle(0,0,1.91,null,'#ebc48629',.012);
      for(let i=0;i<32;i++) {
        const a=i*TAU/32;
        circle(1.945*Math.cos(a),1.945*Math.sin(a),i%4 ? .02:.043,'#fada9888');
      }
      for(let i=0;i<8;i++) {
        const a=i*TAU/8, x=Math.cos(a), y=Math.sin(a);
        const r=i%2 ? .47:.84;
        path([[.11*y,-.11*x],[r*x,r*y],[0,0]],'#efca8852');
        path([[-.11*y,.11*x],[r*x,r*y],[0,0]],'#efca8821');
      }
      for(let x=-1.5;x<=1.5;x++) for(let y=-1.5;y<=1.5;y++) circle(x,y,.035,'#c2a372');
    }
    function socket(pos,id,lit) {
      const x=pos[0]-2, y=pos[1]-2, c=palettes[id];
      plane(0);
      circle(x,y,.51,radial(x,y,.51,'#070b15',c[2],c[2]+'00'));
      circle(x,y,.463,linear(x,y-.4,x,y+.4,'#050917','#050917',c[2]),lit?'#ffedb7':c[1],.051);
      // 孔底相對孔口有實際深度，傾盤時內壁隨視角顯露。
      ctx.save();
      ctx.clip();
      plane(-.25);
      circle(x,y,.405,radial(x,y,.42,'#15202f','#02040d'),c[3],.028);
      path([[x,y-.18],[x+.046,y-.05],[x+.18,y],[x+.046,y+.05],[x,y+.18],
        [x-.046,y+.05],[x-.18,y],[x-.046,y-.05]],c[1]);
      ctx.restore();
    }
    function pillar(x,y) {
      const ring = (r,z) => {
        const k = r*.73;
        return [[-k,-r],[k,-r],[r,-k],[r,k],[k,r],[-k,r],[-r,k],[-r,-k]]
          .map(([a,b])=>project(x+a,y+b,z));
      };
      const bands=[ring(.466,0),ring(.46,.34),ring(.37,.445)];
      const shade=['#728498','#465063','#384357','#566075','#465263','#88909b','#a3adba','#b3bcc7'];
      screen();
      for (let j=0;j<2;j++) for (let i=0;i<8;i++) {
        const k=(i+1)%8, a=bands[j][i], b=bands[j][k], d=bands[j+1][i];
        if ((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0])<=0) continue;
        path([a,b,bands[j+1][k],d], j ? shade[i] : i===6?'#424d60':'#1e2635');
      }
      plane(.445);
      box(x,y,.37,.09,linear(x-.3,y-.38,x+.25,y+.35,'#d7dfea','#7b8796','#536071'));
      box(x,y,.274,.055,'#3a4554');
      box(x,y+.018,.259,.05,linear(x,y-.28,x,y+.28,'#68788d','#acb6c3'));
      path([[x,y-.144],[x+.144,y],[x,y+.144],[x-.144,y]],'#414f61');
      path([[x,y-.105],[x+.105,y],[x,y+.105],[x-.105,y]],'#a2abba');
    }
    function marble(ball, sink) {
      const {x,y,id,pole}=ball, c=palettes[id];
      const z=R-.62*sink;
      ctx.save();
      if(sink>0) {
        plane(0);
        ctx.beginPath();
        ctx.arc(x,y,.432,0,TAU);
        ctx.clip();
      }
      screen();
      const [u,v]=project(x,y,z);
      circle(u,v,R,gradient(ctx.createRadialGradient(u-.13,v-.2,.008,u,v,R),
        [c[0],c[1],c[2],c[3],c[4]]),'#ffffff88',.012);
      // 球面赤道是一條立體圓環，只畫向著相機的半圈。
      const [a,b,h]=project(...pole);
      const length=Math.hypot(a,b);
      ctx.save();
      ctx.translate(u,v);
      ctx.rotate(Math.atan2(b,a));
      ctx.beginPath();
      for(let j=0;j<=26;j++) {
        const t=Math.PI*j/26;
        const px=-R*h*Math.sin(t), py=R*Math.cos(t);
        if(j)ctx.lineTo(px,py);else ctx.moveTo(px,py);
      }
      ctx.lineWidth=.048; ctx.strokeStyle='#15092380'; ctx.stroke();
      ctx.lineWidth=.022; ctx.strokeStyle='#ffe8a8cd'; ctx.stroke();
      if(Math.abs(h)>.24) {
        ctx.beginPath();
        ctx.ellipse(R*length*Math.sign(h),0,.074*Math.abs(h),.074,0,0,TAU);
        ctx.fillStyle='#fff0b4'; ctx.fill();
      }
      ctx.restore();
      circle(u-.123,v-.19,.069,'#ffffffec');
      circle(u-.033,v-.25,.027,'#fff');
      if(sink) circle(u,v,R,'rgba(2,6,20,'+.42*sink+')');
      ctx.restore();
    }
    // 繞與位移垂直的軸旋轉，角度 = 滾動距離 / 半徑。
    function roll([a,b,h],dx,dy,d) {
      const c=Math.cos(d/R),s=Math.sin(d/R),along=a*dx+b*dy;
      const delta=along*(c-1)+h*s;
      return [a+dx*delta,b+dy*delta,h*c-along*s];
    }
    function paint() {
      const t=turn, s=t?.to || state;
      if(!s || !unit) return;
      const ms=progress;
      const dx=t?.dx||0, dy=t?.dy||0;
      const landing=t ? (ms-t.hit)/225 : 1;
      const angle=t ? .25*ease(clamp(ms/130))*(1-ease(clamp(landing*1.4))-.095*Math.sin(Math.PI*clamp(landing*2-1))) : 0;
      const pitch=.31+dy*angle, bank=dx*angle;
      sinX=Math.sin(pitch);cosX=Math.cos(pitch);
      sinY=Math.sin(bank);cosY=Math.cos(bank);
      ctx.resetTransform();
      ctx.clearRect(0,0,canvas.width,canvas.height);
      plate();
      const sink=s.won ? ease(clamp((landing-.35)/.95)) : 0;
      for(let i=0;i<2;i++) {
        if(i===s.role || (s.won && landing>=0)) socket(s.goals[i],i,!distance(s.pos[i],s.goals[i]) && landing>=0);
      }
      const objects=s.rocks.map(([x,y])=>({x:x-2,y:y-2}));
      s.pos.forEach(([x,y],id)=>{
        let pole=s.poles[id], rem=0;
        if(t && t.dist[id]) {
          const d=t.dist[id], hit=55+Math.sqrt(d)*172;
          const contact=t.contact[id] ? 1-2*R : .5-R;
          // 等加速度下的行程。撞擊後短暫離開接觸面，再收斂到格心。
          const after=clamp((ms-hit)/155);
          rem=ms<hit ? d-(d+contact)*clamp((ms-55)/(hit-55))**2
            : -contact*(1-after)**2*Math.cos(after*TAU);
          pole=roll(pole,dx,dy,-rem);
        }
        objects.push({x:x-2-rem*dx,y:y-2-rem*dy,id,pole});
      });
      plane(0);
      for(const {x,y} of objects) {
        circle(x+.035,y+.084,.64,radial(x+.035,y+.084,.64,'#000e','#020510a8','#0000'));
      }
      const depth=o=>project(o.x,o.y,0)[2];
      objects.sort((a,b)=>depth(a)-depth(b));
      for(const obj of objects) {
        if(obj.pole) marble(obj,sink);
        else pillar(obj.x,obj.y);
      }
      if(t && landing>=0 && landing<.54) {
        const f=landing/.54;
        screen();
        objects.filter(o=>o.pole&&t.dist[o.id]===t.max).forEach(o=>{
          const [x,y]=project(o.x+dx*R,o.y+dy*R,R);
          circle(x,y,.09+.24*f,null,'rgba(255,225,162,'+(1-f)+')',.044*(1-f));
        });
      }
    }
    function next() {
      turn=queue.shift();
      progress=0;
      if(!turn)return;
      const {to,max,contact}=turn;
      const docked=!distance(to.pos[to.role],to.goals[to.role]);
      sound(max,contact.some(Boolean),docked);
    }
    function tick(now) {
      // 快速連傾時壓縮中間動作，保留最後一次碰撞與雙球入洞。
      const speed=state.won && queue.length ? 5 : 1+Math.min(queue.length,3)*.86;
      progress+=(now-lastTime)*speed;
      lastTime=now;
      if(progress>=turn.hit+(turn.to.won ? 315:225)) next();
      paint();
      frame=turn ? requestAnimationFrame(tick) : 0;
    }
    function update(st,role) {
      const pos=[st.posA.slice(),st.posB.slice()], goals=[st.goalA,st.goalB];
      const won=pos.every((p,i)=>!distance(p,goals[i]));
      const from=state;
      if(from && st.steps===from.steps && !pos.some((p,i)=>distance(p,from.pos[i]))) {
        // GM 切換視角時，讓正在滾動的球走完原來的路徑。
        if(from.role!==role) {
          from.role=role;
          if(turn)turn.to.role=role;
          queue.forEach(item=>item.to.role=role);
          paint();
        }
        return;
      }
      state={pos,role,goals,won,rocks:st.rocks,steps:st.steps,poles:[[.36,.8,.48],[.8,-.48,.36]]};
      const vector=vectors[st.lastDir];
      if(!from || !vector || st.steps!==from.steps+1) {
        cancelAnimationFrame(frame);
        frame=turn=null;
        queue.length=0;
        paint();
        return;
      }
      const [dx,dy]=vector;
      const dist=pos.map((p,i)=>distance(p,from.pos[i])), max=Math.max(...dist);
      const contact=pos.map(([x,y],i)=>x+dx===pos[1-i][0] && y+dy===pos[1-i][1]);
      state.poles=dist.map((d,i)=>roll(from.poles[i],dx,dy,d));
      if(reduced.matches) {
        sound(max,contact.some(Boolean),!distance(pos[role],goals[role]));
        paint();
        return;
      }
      queue.push({to:state,dx,dy,dist,max,contact,hit:55+Math.sqrt(max)*172});
      if(!frame) {
        next();
        lastTime=performance.now();
        frame=requestAnimationFrame(tick);
      }
    }
    function resize() {
      const width=Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio||1));
      if(!width)return;
      canvas.width=canvas.height=width;
      center=width/2;
      unit=width/5.92;
      paint();
    }
    const observer=new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return {update,dispose(){ observer.disconnect(); cancelAnimationFrame(frame); }};
  }
  return {create};
})();
