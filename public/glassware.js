// One transparent canvas per bench. Layout and hit testing stay with the
// actual buttons. Only the drawing moves, so a second tap can interrupt a pour.
window.Glassware = (() => {
  const min = Math.min, max = Math.max, sin = Math.sin, cos = Math.cos;
  const clamp = t => max(0, min(t, 1));
  const mix = (a,b,t) => a + (b-a)*t;
  const ease = t => clamp(t)**2 * (3 - 2*clamp(t));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The surface is horizontal in world space. For a tilted rectangular
  // vessel the wetted area is first a triangle, then a trapezoid.
  function plane(r, h, angle, amount) {
    const a = Math.abs(r*sin(angle)), b = Math.abs(h*cos(angle)/2);
    const l = max(a,b), s = min(a,b), f = min(amount,1-amount);
    const depth = f*l < s/2 ? Math.sqrt(8*l*s*f) : 2*l*f+s;
    return (amount < .5 ? 1 : -1) * (l+s-depth);
  }
  function pourTilt(v, fill) {
    if (v.kind === 'bottle') return 1.48 + (1-fill)*.68;
    if (v.kind === 'flask') return 1.7;
    const slope = fill > .5 ? (1-fill)*v.h/v.r : v.h/(4*v.r*max(.001,fill));
    return Math.atan(slope);
  }

  function mount(root, items, tone) {
    const canvas = root.querySelector('canvas');
    const c = canvas.getContext('2d');
    let width, height, selected, drag, motion, raf, last;
    const vessels = new Map();
    const ellipse = (x,y,rx,ry,fill,stroke,line = 1) => {
      c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
    };
    const gradient = (x,y,x2,y2,stops) => {
      const g = c.createLinearGradient(x,y,x2,y2);
      for (const [p, color] of stops) g.addColorStop(p, color);
      return g;
    };
    function measure() {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      width = box.width;
      height = box.height;
      const pixel = min(2.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * pixel);
      canvas.height = Math.round(height * pixel);
      c.setTransform(pixel,0,0,pixel,0,0);
      c.lineCap = c.lineJoin = 'round';
      for (const node of root.querySelectorAll('[data-glass]')) {
        const id = node.dataset.glass, v = items[id], rect = node.getBoundingClientRect();
        const bottle = v.kind === 'bottle', flask = v.kind === 'flask';
        const h = rect.height * (bottle ? .72 : .87) * (v.size || 1);
        const r = min(rect.width * (bottle ? .33 : .395), h*(flask ? .46 : bottle ? .35 : .32));
        const neck = r * (bottle ? .47 : flask ? .33 : 1);
        const y = rect.bottom-box.top-h/2-6;
        vessels.set(id, { ...v, x:rect.left-box.left+rect.width/2, y, r, h, neck });
      }
      paint(performance.now());
    }

    function glass(v, t) {
      const {x,y,h,r,neck:n,fill,color,kind,angle=0,scale=1,slosh=0} = v;
      const bottle = kind==='bottle', flask = kind==='flask', top = -h/2, bottom = h/2;
      const rim = max(2, n*.108), collar = bottle || flask;
      const shell = new Path2D();
      shell.moveTo(-n,top);
      if (collar) {
        shell.lineTo(-n,top+h*.22);
        shell.bezierCurveTo(-n,top+h*.28,-r,top+h*(flask ? .74:.32),-r,top+h*(flask ? .85:.47));
      }
      shell.lineTo(-r,bottom-7);
      shell.quadraticCurveTo(-r,bottom,-r+7,bottom);
      shell.lineTo(r-7,bottom);
      shell.quadraticCurveTo(r,bottom,r,bottom-7);
      if (collar) {
        shell.lineTo(r,top+h*(flask ? .85:.47));
        shell.bezierCurveTo(r,top+h*(flask ? .74:.32),n,top+h*.28,n,top+h*.22);
      }
      shell.lineTo(n,top);
      c.save();
      c.translate(x,y);
      c.scale(scale,scale);
      c.rotate(angle);
      c.fillStyle = '#0d2a3cad';
      c.fill(shell);
      if (fill > .001) {
        c.save();
        c.clip(shell);
        c.rotate(-angle+slosh);
        const span = h+r;
        const water = v.spilling ? (n*Math.abs(sin(angle))+top*cos(angle)) : plane(r,h,angle-slosh,fill);
        const wave = v.wave || 0;
        c.beginPath();
        c.moveTo(-span,span);
        for (let i=-span; i<=span+2; i+=2) c.lineTo(i, water + wave*sin(i*.105+t*.024));
        c.lineTo(span,span); c.closePath();
        c.fillStyle = gradient(0,water,0,max(water+1,bottom),[[0,color],[1,color+'97']]);
        c.fill();
        c.clip();
        c.fillStyle = gradient(0,water,0,water+max(6,h*.65),[[0,'#ffffff55'],[.22,'#ffffff00'],[1,'#030a3638']]);
        c.fillRect(-span,-span,span*2,span*2);
        ellipse(0,water,r*1.4, max(2,r*.14),'#eaffff65','#d3faffbb');
        if (v.cloudy) {
          for(let i=0;i<20;i++) ellipse(sin(i*4)*r*.94, bottom-1-(i%4)*1.6-(v.settle||0)*(i%9)*3, 1.6,1.1,'#dbd8c499');
        } else {
          const count = v.fizz ? 13 : 4;
          for(let i=0;i<count;i++) {
            const phase=(i*.347+(v.fizz?t*.001:0))%1;
            ellipse(r*.71*sin(i*4+.2),mix(bottom,water,phase),.6+(i%3)*.42,.7+(i%3)*.42,'#baf3ff40','#eeffff99',.7);
          }
        }
        c.restore();
      }
      // Thick glass, edge reflections, engraved graduations and lip.
      c.fillStyle = gradient(-r,0,r,0,[[0,'#79c9ed65'],[.06,'#d7faff7d'],[.12,'#95c9ff1a'],[.19,'#fbffff61'],
        [.28,'#cbfcff17'],[.65,'#cffaff09'],[.85,'#020e243e'],[.94,'#d8ffff5e'],[1,'#65bee954']]);
      c.fill(shell);
      c.lineWidth=1.55; c.strokeStyle='#baeafbcf'; c.stroke(shell);
      c.save(); c.clip(shell);
      c.lineWidth=4; c.strokeStyle='#ceefff49'; c.stroke(shell);
      c.lineWidth=1.5; c.strokeStyle='#fff9';
      c.beginPath();
      c.moveTo(-r*.68,bottom-7);
      c.lineTo(-r*.68,flask?bottom-h*.26:bottle?top+h*.49:top+9);
      c.stroke();
      if (!bottle) {
        for (let i=1;i<v.capacity;i++) {
          const ty=bottom-h*.91*i/v.capacity;
          const tx=(flask? max(.36,1-(bottom-ty)/h*.9) : 1)*r-3;
          c.beginPath(); c.moveTo(tx,ty); c.lineTo(tx-r*(i%2 ? .24:.39),ty);
          c.strokeStyle='#edffffcc'; c.lineWidth=i%2?1:1.5; c.stroke();
        }
      }
      c.restore();
      ellipse(0,bottom-2,r-3,2.5,'#bdeaff36','#d7fdff66');
      const gold = gradient(-n,0,n,0,[[0,'#a76a29'],[.24,'#fff0a9'],[.68,'#bd7c36'],[1,'#ffe6a3']]);
      ellipse(0,top,n+1,rim,'#061a32ab',v.ready?'#81ffed':gold,v.ready?3:2);
      if (bottle && !v.open) {
        c.fillStyle=gradient(-n,0,n,0,[[0,'#805032'],[.28,'#e8b97d'],[1,'#88512d']]);
        c.fillRect(-n+1,top-7,2*n-2,8);
        ellipse(0,top-7,n,2,'#e1b278','#ffda99',.9);
        c.fillStyle='#5a2d1366';
        for(let i=0;i<5;i++)c.fillRect(-n*.65+i*n*.31,top-5+(i*3)%5,1.5,1.2);
        c.fillStyle=gold; c.fillRect(-n-1,top+2,2*n+2,3);
      }
      if (bottle && v.label) {
        ellipse(0,h*.17,r*.72,r*.72,'#fcdfaa','#925625',1.4);
        c.fillStyle='#492716'; c.font=`bold ${r*.9}px serif`; c.textAlign='center'; c.textBaseline='middle';
        c.fillText(v.label,0,h*.18);
      }
      c.restore();
    }

    function stream(a,b,size,color,phase,t) {
      const dx=b.x-a.x, dy=b.y-a.y;
      c.save(); c.translate(a.x,a.y);
      const curve=new Path2D();
      curve.moveTo(0,0);
      curve.quadraticCurveTo(dx*.65,dy*.12,dx,dy);
      c.strokeStyle=color; c.lineWidth=size; c.stroke(curve);
      c.strokeStyle='#e4ffffc9'; c.lineWidth=size*.25; c.stroke(curve);
      for(let i=0;i<7;i++){
        const f=(t*.004+i*.337)%1;
        const spread=(i%2?1:-1)*(6+i*1.7);
        ellipse(dx+spread*f,dy-(9+i*2)*4*f*(1-f),1.45,1.8,color);
      }
      ellipse(dx,dy,6+sin(phase*20)*3,1.9,null,'#edffffb0',1.6);
      c.restore();
    }
    function steam(v,phase) {
      c.save();
      const x=v.x,y=v.y-v.h/2;
      c.globalAlpha = 1-phase;
      for(let i=0;i<12;i++) {
        const f=phase*(.7+(i%5)*.15);
        ellipse(x+sin(i*6.9+phase)*f*40,y-60*f,4+12*f,4+16*f,i%3?'#ccd3e870':'#ffad7f99');
      }
      c.restore();
    }
    function paint(t) {
      cancelAnimationFrame(raf);
      if (!width || !canvas.isConnected) return;
      c.clearRect(0,0,width,height);
      const scene=new Map();
      for(const [id, v] of vessels) {
        const ready = root.querySelector(`[data-glass="${id}"]`).closest('.ready');
        scene.set(id,{ ...v, ready:!!ready });
        ellipse(v.x,v.y+v.h/2+3,v.r*1.08,3.6,'#03041188');
      }
      let front = drag?.id || selected;
      if (motion && !reduced()) {
        const {from,to,before,drop,failed,duration,start} = motion;
        const elapsed=motion.waiting ? min(t-start,170) : t-start;
        const phase=clamp((elapsed-170)/duration);
        const lift=ease(elapsed/170)*(1-ease((elapsed-170-duration)/190));
        const a=scene.get(from), b=scene.get(to);
        if (elapsed < duration+360 && a) {
          front=from;
          const source=before[from], dest=before[to];
          const begin=drop || a;
          const full=source.kind==='bottle' ? .28 : a.fill;
          const amount=mix(source.fill,full,phase);
          const dir=b ? Math.sign(b.x-a.x) || (a.x>width/2?-1:1) : (a.x>width/2?-1:1);
          const angle=dir*pourTilt(a,amount)*lift;
          const scale=mix(1, min(1,(width*.46)/a.h),lift);
          const lipX=scale*(dir*a.neck*cos(angle)+a.h*.5*sin(angle));
          const lipY=scale*(dir*a.neck*sin(angle)-a.h*.5*cos(angle));
          const mouthX=b ? b.x-dir*min(8,b.neck*.45) : a.x+dir*a.r;
          const mouthY=b ? b.y-b.h/2-21 : a.y+a.h*.22;
          const edgeX=scale*(a.r*Math.abs(cos(angle))+a.h*.5*Math.abs(sin(angle)));
          const edgeY=scale*(a.h*.5*Math.abs(cos(angle))+a.r*Math.abs(sin(angle)));
          const fromX=elapsed<170 ? begin.x : a.x;
          const fromY=elapsed<170 ? begin.y : a.y;
          a.x=mix(fromX,max(edgeX+3,min(width-edgeX-3,mouthX-lipX)),lift);
          a.y=mix(fromY,max(edgeY+8,mouthY-lipY),lift);
          a.angle=angle; a.scale=scale;
          a.open=lift>.25;
          a.fill=phase===1 && a.kind==='bottle' ? mix(a.fill,full,lift) : amount;
          a.spilling=phase>0 && phase<1;
          a.color=source.color;
          if (b) {
            b.fill=mix(dest.fill,failed ? .68 : b.fill,phase);
            if(phase<.35 && dest.fill) b.color=dest.color;
            if (failed) { b.color='#88939e'; b.cloudy=true; b.fill*=1-ease((phase-.72)/.28); }
            b.fizz=phase>0;
            b.settle=1-phase;
            b.wave=phase>0?2.1*lift:0;
          }
          if (phase>0 && phase<1) {
            const end = b ? {x:b.x,y:b.y+b.h*(.5-b.fill)} : {x:mouthX,y:a.y+a.h*.78};
            stream({x:a.x+lipX,y:a.y+lipY},end,(3+min(5,motion.units*.7))*Math.pow(sin(phase*Math.PI),.25),a.color,phase,t);
          }
        }
        if (b && phase===1) b.wave=2.5*max(0,1-(elapsed-170-duration)/350);
        if (elapsed>=duration+520) motion=null;
      }
      if (selected && scene.has(selected)) {
        const picked=scene.get(selected);
        const dt=t-last;
        picked.y-=6;
        if(!reduced()) {
          picked.slosh=.14*sin(dt*.023)*Math.exp(-dt/290);
          picked.wave=1.5*Math.exp(-dt/300);
        }
      }
      if (drag && scene.has(drag.id)) {
        const v=scene.get(drag.id), dt=t-drag.time;
        v.x=max(v.r+5,min(width-v.r-5,drag.x));
        v.y=max(v.h/2+10,min(height-v.h/2-6,drag.y));
        if(!reduced()) {
          v.angle=drag.tilt*Math.exp(-dt/145);
          v.slosh=drag.tilt*.8*cos(dt*.022)*Math.exp(-dt/270);
          v.wave=1.6*Math.exp(-dt/310);
        }
      }
      for(const [id, v] of scene) if(id!==front) glass(v,t);
      if (front && scene.has(front)) glass(scene.get(front),t);
      if (motion?.failed) {
        const f=(t-motion.start-210)/530;
        if(f>0 && f<1) steam(scene.get(motion.to),f);
      }
      if (motion?.waiting && t-motion.start>=170) return;
      if(!reduced() && (motion || (selected && t-last<1050) || (drag && t-drag.time<850))) raf=requestAnimationFrame(paint);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(root);
    measure();
    return {
      select(id, pointer) {
        motion=null;
        last=performance.now();
        selected=id;
        drag=pointer;
        paint(last);
      },
      prepare(action) {
        if (reduced() || !vessels.has(action.from)) return;
        motion={...action,waiting:true,before:items,units:1,duration:1,start:action.liftedAt};
        paint(motion.start);
      },
      animate(action) {
        if (!action || !vessels.has(action.from)) return;
        const duration = 195 + min(215,action.units*32);
        const now=performance.now();
        if (!reduced()) motion={...action,duration,start:max(now-170,action.liftedAt ?? now)};
        const size=action.units;
        tone(1120,760,72,0,.04,'triangle');
        for(let i=0;i<duration/50;i++) {
          const hz=(310+70*sin(i*2.2))*(1+i*.05)/(1+size*.08);
          tone(hz,hz*1.66,105,160+i*49,.038+min(size,6)*.004);
        }
        tone(1350,1100,125,duration+306,.04);
        if (motion) paint(now);
      },
      dispose() { observer.disconnect(); cancelAnimationFrame(raf); },
    };
  }
  return {mount};
})();
