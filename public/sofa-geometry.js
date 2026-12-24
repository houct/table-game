// Grid coordinates are seat centres. Both SVG and collision use these same
// bevelled outlines, with the red grip first and the blue grip last.
(function(){
  'use strict';
  const minus=([x,y],[u,v])=>[x-u,y-v];
  const plus=([x,y],[u,v])=>[x+u,y+v];
  const rotate=([x,y],turn)=>[-y*turn,x*turn];
  const grip=(seats,end)=>end?seats.at(-1):seats[0];

  function layout(x,y,arm,turns){
    const seats=[];
    for(let j=arm;j>=0;j--)seats.push([0,j]);
    seats.push([1,0],[2,0]);
    return seats.map(p=>{
      for(let i=0;i<turns;i++)p=rotate(p,1);
      return plus([x,y],p);
    });
  }

  function outline(seats){
    // A continuous border around both runs, including the inside elbow.
    const elbow=seats.at(-3);
    const [dx,dy]=minus(seats.at(-1),seats.at(-2));
    const arm=seats.length-3, r=.45, tip=.20;
    const vertices=[
      [-tip,-r],[2+tip,-r],[2+r,-tip],[2+r,tip],[2+tip,r],
      ...(arm ? [[r,r],[r,arm+tip],[tip,arm+r],[-tip,arm+r],[-r,arm+tip]]
              : [[-tip,r],[-r,tip]]),
      [-r,-tip],
    ];
    return vertices.map(([x,y])=>plus(elbow,[x*dx-y*dy,x*dy+y*dx]));
  }

  // For two initially disjoint polygons, first contact is a vertex meeting
  // an edge. Intersect each vertex's circular path with each finite edge.
  // Swapping the two polygons reverses rotation and covers wall corners too.
  function firstContact(vertices,edges,turn){
    let first=Infinity;
    for(const [x,y] of vertices){
      for(let i=0;i<edges.length;i++){
        const [a,b]=edges[i];
        const [u,v]=minus(edges[(i+1)%edges.length],edges[i]);
        const len=u*u+v*v, dot=a*u+b*v;
        const disc=dot*dot-len*(a*a+b*b-x*x-y*y);
        if(disc<0)continue;
        const root=Math.sqrt(disc);
        for(const t of [(-dot-root)/len,(-dot+root)/len]){
          if(t< -1e-9||t>1+1e-9)continue;
          const px=a+t*u, py=b+t*v;
          const angle=Math.atan2(turn*(x*py-y*px),x*px+y*py);
          if(angle>0&&angle<=Math.PI/2+1e-9)first=Math.min(first,angle);
        }
      }
    }
    return first;
  }

  // Relative contact order depends only on shape, orientation, grip and
  // turn. Cache it across rooms, independent of the location of the walls.
  const sweeps=new Map();
  function sweep(seats,end,turn){
    const pivot=grip(seats,end);
    const key=[seats.length,...minus(seats.at(-1),seats.at(-2)),end,turn].join();
    if(sweeps.has(key))return sweeps.get(key);
    const body=outline(seats).map(p=>minus(p,pivot));
    const radius=Math.ceil(Math.max(...body.map(([x,y])=>Math.hypot(x,y))));
    const hits=[];
    for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
      const box=[[x-.5,y-.5],[x+.5,y-.5],[x+.5,y+.5],[x-.5,y+.5]];
      const angle=Math.min(firstContact(body,box,turn),firstContact(box,body,-turn));
      if(Number.isFinite(angle))hits.push({offset:[x,y],angle});
    }
    hits.sort((a,b)=>a.angle-b.angle);
    sweeps.set(key,hits);
    return hits;
  }

  const blocked=(map,[x,y])=>map[y]?.[x]!=='.';
  function swing(map,seats,end,turn){
    const pivot=grip(seats,end);
    for(const {offset,angle} of sweep(seats,end,turn)){
      const wall=plus(pivot,offset);
      if(blocked(map,wall))return {wall,angle:turn*angle};
    }
    return {seats:seats.map(p=>plus(pivot,rotate(minus(p,pivot),turn)))};
  }
  function slide(map,seats,delta){
    const next=seats.map(p=>plus(p,delta));
    const wall=next.find(p=>blocked(map,p));
    return wall?{wall,delta}:{seats:next};
  }
  function fits(seats,goal){
    return seats.every(([x,y])=>goal.some(([u,v])=>x===u&&y===v));
  }
  const api={layout,outline,grip,swing,slide,fits};
  if(typeof module!=='undefined')module.exports=api;
  else window.SofaGeometry=api;
})();
