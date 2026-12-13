// A small orthographic solid renderer. Everything, including the moving
// marbles and the rims of their sockets, shares a per-pixel depth buffer.
window.CubeScene=(()=>{
  const {faces,point,center,faceOf,read}=window.CubeGeometry;
  const palette=['#637eba','#398c83','#af704e','#8563a7','#527b95','#9c526d'];
  const orbColors=['#ffad28','#49e8ff'];
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const tint=(color,factor)=>color.map(c=>c*factor);
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const ease=t=>.5-.5*Math.cos(Math.max(0,Math.min(1,t))*Math.PI);
  function spin([x,y,z],axis,a) {
    const c=Math.cos(a),s=Math.sin(a);
    return axis==='x'?[x,y*c-z*s,y*s+z*c]:[x*c+z*s,y,z*c-x*s];
  }
  function mesh(st) {
    const triangles=[];
    const quad=(a,b,c,d,color)=>{triangles.push([a,b,c,color],[a,c,d,color]);};
    const metal=rgb('#edc47f'), slate=rgb('#182535'), dark=rgb('#101724');
    faces.forEach((_,f)=>{
      const pt=(x,y,z)=>point(f,x,y,z);
      const square=(x,y,w,z)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>pt(x+w*a,y+w*b,z));
      function slab(x,y,base,h,w,bevel,color) {
        const s0=square(x,y,w,base),s1=square(x,y,w,h-bevel),s2=square(x,y,w-bevel,h);
        quad(...s2,color);
        for(let j=0;j<4;j++){
          const k=(j+1)%4;
          quad(s0[j],s0[k],s1[k],s1[j],tint(color,.6));
          quad(s1[j],s1[k],s2[k],s2[j],tint(color,[1.48,1.08,.69,1.26][j]));
        }
      }
      quad(...square(0,0,3.92,3.92),slate);
      for(let i=0;i<16;i++){
        const cell=f*16+i, x=i%4*2-3, y=Math.floor(i/4)*2-3;
        slab(x,y,3.90,4,.976,.095,tint(rgb(palette[f]),.94+(i*5%7)*.018));
        if(st.walls.includes(cell)){
          slab(x,y,4,4.54,.81,.16,dark);
          slab(x,y,4.54,4.6,.55,.05,rgb('#66677a'));
          quad(pt(x-.38,y,4.61),pt(x,y-.38,4.61),pt(x+.38,y,4.61),pt(x,y+.38,4.61),dark);
        }
        const g=st.goals.indexOf(cell);
        if(g>=0) {
          const ring=(a,r,z)=>pt(x+r*Math.cos(a),y+r*Math.sin(a),z);
          const gold=rgb(orbColors[g]);
          for(let j=0;j<32;j++) {
            const a=j*Math.PI/16,b=(j+1)*Math.PI/16;
            quad(ring(a,.92,4.02),ring(b,.92,4.02),ring(b,.85,4.12),ring(a,.85,4.12),dark);
            quad(ring(a,.85,4.12),ring(b,.85,4.12),ring(b,.61,4.12),ring(a,.61,4.12),tint(gold,1.2));
            triangles.push([pt(x,y,4.03),ring(a,.65,4.04),ring(b,.65,4.04),dark]);
          }
        }
      }
      // Gilt corner caps.
      for(const x of [-3.78,3.78]) for(const y of [-3.78,3.78]) slab(x,y,4,4.09,.18,.055,metal);
    });
    return triangles;
  }

  function create(canvas,st) {
    const ctx=canvas.getContext('2d');
    const triangles=mesh(st);
    let image,depth,dim;
    function paint(board,yaw,pitch,t=1) {
      const size=Math.min(680,Math.round(canvas.clientWidth*Math.max(1.5,window.devicePixelRatio||1)));
      if(!size) return;
      if(dim!==size) {
        dim=size; canvas.width=canvas.height=size;
        image=ctx.createImageData(size,size); depth=new Float32Array(size*size);
      }
      depth.fill(-Infinity); const pixels=image.data;
      pixels.fill(0);
      const motion=t<1?board.motion:null;
      const axes=motion?motion.from:board.axes;
      const r=motion?ease(motion.undo?(t-.38)/.62:t/.62):1;
      const slide=motion?ease(motion.undo?t/.55:(t-.45)/.55):1;
      const angle=motion?{L:-1,R:1,U:-1,D:1}[motion.dir]*Math.PI*.5*r:0;
      function orient(p) {
        let v=axes.map(a=>read(p,a));
        if(motion) v=spin(v,'LR'.includes(motion.dir)?'y':'x',angle);
        return spin(spin(v,'y',yaw),'x',pitch);
      }
      const [i,j,k]=[[1,0,0],[0,1,0],[0,0,1]].map(orient);
      const extent=Math.max(...[0,1].map(q=>Math.abs(i[q])+Math.abs(j[q])+Math.abs(k[q])));
      const scale=dim/Math.max(12.4,extent*8.9);
      function project([x,y,z]) {
        return [dim/2+(x*i[0]+y*j[0]+z*k[0])*scale,dim/2-(x*i[1]+y*j[1]+z*k[1])*scale,(x*i[2]+y*j[2]+z*k[2])*scale];
      }
      function put(idx,z,c,f,s=0){
        depth[idx]=z;
        const off=idx*4;
        pixels[off]=c[0]*f+s; pixels[off+1]=c[1]*f+s; pixels[off+2]=c[2]*f+s; pixels[off+3]=255;
      }
      for(const [a,b,c,color] of triangles) {
        const [x,y,z]=project(a),[x1,y1,z1]=project(b),[x2,y2,z2]=project(c);
        const u=x1-x,v=y1-y,w=x2-x,h=y2-y,det=u*h-v*w;
        if(Math.abs(det)<.001)continue;
        const dx=((z1-z)*h-(z2-z)*v)/det,dy=((z2-z)*u-(z1-z)*w)/det;
        const light=.68+.42*Math.max(0,(dx*.38+dy*.68+.62)/Math.hypot(dx,dy,1));
        const left=Math.max(0,Math.ceil(Math.min(x,x1,x2))),right=Math.min(dim-1,Math.max(x,x1,x2));
        const bottom=Math.min(dim-1,Math.max(y,y1,y2));
        for(let yy=Math.max(0,Math.ceil(Math.min(y,y1,y2)));yy<=bottom;yy++){
          for(let xx=left;xx<=right;xx++){
            const s=((xx-x)*h-(yy-y)*w)/det, q=((yy-y)*u-(xx-x)*v)/det;
            if(s<-.0001||q<-.0001||s+q>1.0001)continue;
            const idx=yy*dim+xx, zz=z+dx*(xx-x)+dy*(yy-y);
            if(zz>depth[idx])put(idx,zz,color,light);
          }
        }
      }
      board.cells.forEach((cell,index)=>{
        let p=center(cell,4.73);
        const path=motion?.paths[index];
        if(path && path.length>1) {
          const pos=slide*(path.length-1),n=Math.min(Math.floor(pos),path.length-2);
          const a=path[n],b=path[n+1],t=pos-n;
          p=mix(center(a,4.73),center(b,4.73),t);
          // Round the outside of the edge instead of cutting through stone.
          if(faceOf(a)!==faceOf(b)) {
            for(const id of [a,b]){
              const ax=faces[faceOf(id)][2];
              p[Math.abs(ax)-1]+=Math.sign(ax)*.78*Math.sin(Math.PI*t);
            }
          }
        }
        const [x,y,z]=project(p),radius=.73*scale,col=rgb(orbColors[index]);
        for(let row=Math.max(0,Math.floor(y-radius));row<=Math.min(dim-1,y+radius);row++){
          for(let u=Math.max(0,Math.floor(x-radius));u<=Math.min(dim-1,x+radius);u++){
            const dx=(u-x)/radius,dy=(row-y)/radius,l=1-dx*dx-dy*dy;
            if(l<0) continue;
            const dz=Math.sqrt(l),zz=z+dz*radius,idx=row*dim+u;
            if(zz<=depth[idx]) continue;
            const light=Math.max(0,-.42*dx-.58*dy+.69*dz);
            const gloss=200*Math.pow(Math.max(0,-.32*dx-.43*dy+.844*dz),27);
            put(idx,zz,col,.52+light*.71,gloss+75*(1-dz)**3);
          }
        }
      });
      ctx.putImageData(image,0,0);
    }
    return {paint};
  }
  return {create,palette};
})();
