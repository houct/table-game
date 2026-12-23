/* The board is rendered from solid meshes. A depth buffer lets the shaft
 * show through an annulus and lets its near wall cover the shaft below it. */
(function () {
  const radii = [.39, .52, .66, .80, .94];
  const colors = ['#d97691', '#dc9e46', '#51b29b', '#648fce', '#9c80d3'];
  const centers = [-2.04, 0, 2.04];
  const discHeight = .29;
  const pegHeight = 2.03;
  const pegRadius = .125;
  const holeRadius = pegRadius + .055;
  const raisedHeight = pegHeight - discHeight - .1;
  const travelHeight = pegHeight + .12;
  const yaw = .115;
  const pitch = .56;
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const queueSpeeds = [1, 1.35, 1.75, 2.2];

  function surface(faces, a, b, c, d, color) {
    const u = b.map((value, i) => value - a[i]);
    const v = c.map((value, i) => value - a[i]);
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...normal);
    if (!size) return;
    const diffuse = Math.max(0, (-.49 * normal[0] + .8 * normal[1] + .34 * normal[2]) / size);
    const sheen = Math.pow(Math.max(0,(-.35*normal[0]+.12*normal[1]+.929*normal[2])/size),32);
    const brightness = .49 + .67 * diffuse;
    const rgb = [1, 3, 5].map(index => Math.min(255, Math.round(parseInt(color.slice(index, index + 2), 16) * brightness + sheen*83)));
    faces.push([a, b, c, rgb], [a, c, d, rgb]);
  }

  function lathe(profile, color, segments = 48) {
    const faces = [];
    const sections = Array.from({ length: segments }, (_, i) => {
      const angle = i * Math.PI * 2 / segments;
      return profile.map(([r, y]) => [r * Math.cos(angle), y, r * Math.sin(angle)]);
    });
    sections.forEach((section, i) => {
      const next = sections[(i + 1) % segments];
      section.forEach((point, j) => {
        const k = (j + 1) % section.length;
        // Pass the non-degenerate edge first on the caps of the solid pegs.
        const finish = profile[j][2] || color;
        if (profile[k][0] === 0) surface(faces, next[j], point, section[k], next[k], finish);
        else surface(faces, point, section[k], next[k], next[j], finish);
      });
    });
    return faces;
  }

  function makeBase() {
    const faces = [];
    const contour = (x, y, z) => [
      [-x + .18, y, z], [x - .18, y, z], [x, y, z - .18], [x, y, -z + .18],
      [x - .18, y, -z], [-x + .18, y, -z], [-x, y, -z + .18], [-x, y, z - .18],
    ];
    const layers = [contour(3.02,-.38,.98),contour(3.09,-.31,1.03),contour(3.09,-.26,1.03),
      contour(3.04,-.22,1),contour(3.04,-.1,1),contour(3.09,-.05,1.03),contour(3.02,0,.96)];
    const bands = ['#172532','#d8a257','#75522b','#284248','#ae7839','#ffda85'];
    layers.slice(1).forEach((top, i) => {
      const bottom = layers[i];
      top.forEach((point, j) => {
        const k = (j + 1) % top.length;
        surface(faces, bottom[j], bottom[k], top[k], point, bands[i]);
      });
    });
    const top = layers.at(-1);
    top.forEach((point, i) => {
      surface(faces, [0, 0, 0], point, top[(i + 1) % top.length], top[(i + 1) % top.length], '#436163');
    });
    return faces;
  }

  const baseMesh = makeBase();
  const collarMesh = lathe([[0,0],[.28,0],[.28,.02],[.21,.042],[0,.042]], '#b17a3b');
  const inlay = [.39,.72,.9].flatMap(r => lathe([[r,0],[r+.025,0],[r+.025,.008],[r,.008]], '#edbf70'));
  const pegMesh = lathe([
    [0,0], [pegRadius,0], [pegRadius,pegHeight-.29,'#ffe7a3'],
    [pegRadius,pegHeight-.24,'#784622'],[pegRadius,pegHeight-.21,'#e2a549'],
    [.144,pegHeight-.19,'#ffdc83'],[.144,pegHeight-.11,'#ffedac'],
    [.105,pegHeight-.065,'#38c5c7'],[0,pegHeight],
  ], '#c49551');
  const discMeshes = radii.map((r,i) => lathe([
    [holeRadius,0], [r-.035,0,'#443244'], [r,.032], [r,discHeight-.05,'#ffe1a6'],
    [r-.012,discHeight-.03],[r-.035,discHeight],[holeRadius+.025,discHeight,'#513842'], [holeRadius,discHeight-.031],
  ], colors[i]));

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: true });
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let targets = [];
    let positions = [];
    let afterLanding;
    let playbackSpeed = 1;
    let frame = 0;
    let lastTime = 0, finishTime = null;
    let image, depth, boardPixels, boardDepth;

    function projection(width, height) {
      const scale = Math.min(width / 6.39, height / 4.22);
      return {
        scale,
        point(x, y, z) {
          const rear = x * sinYaw + z * cosYaw;
          return [
            width * .5 + scale * (x * cosYaw - z * sinYaw),
            height * .715 + scale * (rear * sinPitch - y * cosPitch),
            rear * cosPitch + y * sinPitch,
          ];
        },
      };
    }

    function paint() {
      const density = Math.max(1.6, Math.min(window.devicePixelRatio || 1, 2));
      const width = Math.min(720, Math.round(canvas.clientWidth * density));
      const height = Math.round(canvas.clientHeight * width / (canvas.clientWidth || 1));
      if (!width || !height) return;
      const resized = !image || width !== image.width || height !== image.height;
      if (resized) {
        canvas.width = width;
        canvas.height = height;
        image = ctx.createImageData(width, height);
        depth = new Float32Array(width * height);
      }
      const { scale, point } = projection(width, height);
      const draw = (faces, x = 0, y = 0, glow = 0) => {
        for (const [a, b, c, rgb] of faces) {
          const p = point(a[0] + x, a[1] + y, a[2]);
          const q = point(b[0] + x, b[1] + y, b[2]);
          const r = point(c[0] + x, c[1] + y, c[2]);
          const x1 = q[0] - p[0], y1 = q[1] - p[1], x2 = r[0] - p[0], y2 = r[1] - p[1];
          const area = x1 * y2 - x2 * y1;
          if (area >= -1e-5) continue; // Camera sees the front of counterclockwise world faces.
          const left = Math.max(0, Math.floor(Math.min(p[0], q[0], r[0])));
          const right = Math.min(width - 1, Math.ceil(Math.max(p[0], q[0], r[0])));
          const top = Math.max(0, Math.floor(Math.min(p[1], q[1], r[1])));
          const bottom = Math.min(height - 1, Math.ceil(Math.max(p[1], q[1], r[1])));
          for (let py = top; py <= bottom; py++) {
            const dy = py + .5 - p[1];
            for (let px = left; px <= right; px++) {
              const dx = px + .5 - p[0];
              const u = (dx * y2 - dy * x2) / area;
              const v = (dy * x1 - dx * y1) / area;
              if (u < 0 || v < 0 || u + v > 1) continue;
              const z = p[2] + u * (q[2] - p[2]) + v * (r[2] - p[2]);
              const pixel = py * width + px;
              if (z <= depth[pixel]) continue;
              depth[pixel] = z;
              const offset = pixel * 4;
              image.data[offset] = rgb[0] + glow;
              image.data[offset + 1] = rgb[1] + glow*.88;
              image.data[offset + 2] = rgb[2] + glow*.55;
              image.data[offset + 3] = 255;
            }
          }
        }
      };
      if (resized) {
        depth.fill(-Infinity);
        draw(baseMesh);
        centers.forEach(x => { draw(inlay, x); draw(collarMesh, x); draw(pegMesh, x); });
        boardPixels = image.data.slice();
        boardDepth = depth.slice();
      } else {
        image.data.set(boardPixels);
        depth.set(boardDepth);
      }
      const elapsed = finishTime == null ? -1 : performance.now() - finishTime;
      positions.forEach(({ x, y }, i) => {
        const phase = elapsed - (4-i)*125;
        const glow = phase < 0 ? 0 : Math.max(0, 158 - Math.abs(phase-120)*.34);
        draw(discMeshes[i], x, y, glow);
      });
      ctx.putImageData(image, 0, 0);
      ctx.font = `700 ${Math.max(10, .209 * scale)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#261a17';
      ctx.fillStyle = '#fff7e7';
      positions.forEach(({ x, y }, i) => {
        const radius = radii[i];
        const [px, py, z] = point(x + radius * sinYaw, y + discHeight * .48, radius * cosYaw);
        if (depth[Math.floor(py) * width + Math.floor(px)] > z + .04) return;
        ctx.strokeText(i + 1, px, py);
        ctx.fillText(i + 1, px, py);
      });
    }

    const approach = (value, goal, step) => Math.abs(goal - value) <= step ? goal : value + Math.sign(goal - value) * step;
    const settled = ({ x, y }, target) => x === target.x && y === target.y;
    function animate(time) {
      frame = 0;
      if (!canvas.isConnected) return;
      const delta = lastTime ? Math.min(.045, (time - lastTime) / 1000) : 1 / 60;
      lastTime = time;
      positions.forEach((pose, i) => {
        const target = targets[i];
        const lift = (target.follow ? 14 : 11 * playbackSpeed) * delta;
        // A disc has to clear the tallest part of the peg before travelling sideways.
        if (pose.x !== target.x && pose.y < travelHeight) pose.y = approach(pose.y, travelHeight, lift);
        else if (pose.x !== target.x) pose.x = target.follow ? target.x : approach(pose.x, target.x, 16 * playbackSpeed * delta);
        else pose.y = approach(pose.y, target.y, lift);
      });
      paint();
      if (finishTime != null && time - finishTime < 1100) schedule();
      if (positions.some((pose, i) => !settled(pose, targets[i]))) schedule();
      else {
        lastTime = 0;
        const landed = afterLanding;
        afterLanding = null;
        landed?.();
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(animate);
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas);
    return {
      set(next, { snap = false, landed, queuedMoves = 0 } = {}) {
        targets = next;
        playbackSpeed = queueSpeeds[queuedMoves] ?? 1;
        if (landed) afterLanding = landed;
        if (snap || reducedMotion.matches || !positions.length) {
          positions = targets.map(pose => ({ ...pose }));
          if (snap) { afterLanding = null; finishTime = null; }
        }
        schedule();
      },
      celebrate() {
        if (!reducedMotion.matches) { finishTime = performance.now(); schedule(); }
      },
      dragDistance(screenDelta) {
        const { scale } = projection(canvas.clientWidth, canvas.clientHeight);
        return screenDelta / (scale * cosYaw || 1);
      },
      hitsRing(size, clientX, clientY) {
        const pose = positions[size - 1];
        if (!pose) return false;
        const rect = canvas.getBoundingClientRect();
        const { scale, point } = projection(rect.width, rect.height);
        const [x, y] = point(pose.x, pose.y + discHeight * .5, 0);
        return Math.abs(clientX - rect.left - x) <= Math.max(15, radii[size - 1] * scale) &&
          Math.abs(clientY - rect.top - y) <= Math.max(14, (radii[size - 1] * sinPitch + discHeight) * scale);
      },
      dispose() { resize.disconnect(); cancelAnimationFrame(frame); },
    };
  }

  window.HanoiScene = { create, centers, stackHeight: discHeight - .005, raisedHeight, travelHeight };
})();
