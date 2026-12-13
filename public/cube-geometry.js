// The same signed axes drive server moves, landing previews and the 3D camera.
// Each cell is a face number times 16 plus its row-major offset.
(function () {
  const faces = [
    [ 1,-2, 3], [-3,-2, 1], [1, 3, 2],
    [-1,-2,-3], [ 3,-2,-1], [1,-3,-2],
  ]; // local right, down, outward
  const home = [1,2,3]; // axes currently pointing right, up and toward the viewer
  const directions = { L:'左翻', R:'右翻', U:'上翻', D:'下翻' };
  const inverse = {L:'R',R:'L',U:'D',D:'U'};
  const faceOf = cell => Math.floor(cell/16);
  const faceIndex = normal => faces.findIndex(f=>f[2]===normal);
  const read = (v,axis) => Math.sign(axis)*v[Math.abs(axis)-1];
  function point(face,x,y,z) {
    const out = [0,0,0];
    faces[face].forEach((axis,i)=>{out[Math.abs(axis)-1]=Math.sign(axis)*[x,y,z][i];});
    return out;
  }
  function center(cell,height=4) {
    return point(faceOf(cell),cell%4*2-3,Math.floor(cell%16/4)*2-3,height);
  }
  function rotate([right,up,front],dir) {
    switch (dir) {
      case 'L': return [-front,up,right];
      case 'R': return [front,up,-right];
      case 'U': return [right,front,-up];
      case 'D': return [right,-front,up];
    }
  }

  // Crossing a seam preserves the common coordinate and places the pawn on
  // the first row of the new face. It stops on a face parallel to the screen.
  function neighbor(cell,pull) {
    const face=faceOf(cell), [right,down,normal]=faces[face];
    if (Math.abs(normal)===Math.abs(pull)) return cell;
    const pos=center(cell);
    if (read(pos,pull)<3) {
      if (Math.abs(right)===Math.abs(pull)) return cell+(right===pull?1:-1);
      return cell+(down===pull?4:-4);
    }
    const next=faceIndex(pull);
    pos[Math.abs(normal)-1]=3*Math.sign(normal);
    return next*16 + (read(pos,faces[next][0])+3)/2 + 2*(read(pos,faces[next][1])+3);
  }

  function turn(board, dir) {
    const axes=rotate(board.axes,dir);
    const cells=board.cells.slice(), paths=cells.map(c=>[c]);
    for (let step=0;step<4;step++) {
      const dest=cells.map(cell=>{
        const next=neighbor(cell,axes[2]);
        return board.walls.includes(next)?cell:next;
      });
      // A corner can be approached from two sides at once. Neither gets priority.
      if (dest[0]===dest[1] || dest.every((n,i)=>n===cells[i])) break;
      dest.forEach((n,i)=>{cells[i]=n;paths[i].push(n);});
    }
    return {axes,cells,paths};
  }

  const geometry={faces,home,directions,inverse,faceOf,faceIndex,read,point,center,rotate,neighbor,turn};
  if (typeof module!=='undefined' && module.exports) module.exports=geometry;
  else window.CubeGeometry=geometry;
})();
