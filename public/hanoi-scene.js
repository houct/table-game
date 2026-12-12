/* The board is rendered from solid meshes. A depth buffer lets the shaft
 * show through an annulus and lets its near wall cover the shaft below it. */
(function () {
  const radii = [.39, .52, .66, .80, .94];
  const colors = ['#d97691', '#dc9e46', '#51b29b', '#648fce', '#9c80d3'];
  const centers = [-2.04, 0, 2.04];
  const discHeight = .23;
  const pegHeight = 1.58;
  const pegRadius = .125;
  const holeRadius = pegRadius + .055;
  const raisedHeight = pegHeight - discHeight - .1;
  const travelHeight = pegHeight + .12;
  const yaw = .17;
  const pitch = .51;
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
    const brightness = .45 + .66 * diffuse;
    const rgb = [1, 3, 5].map(index => Math.min(255, Math.round(parseInt(color.slice(index, index + 2), 16) * brightness)));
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
        if (profile[k][0] === 0) surface(faces, next[j], point, section[k], next[k], color);
        else surface(faces, point, section[k], next[k], next[j], color);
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
    const layers = [contour(3.06, -.27, 1), contour(3.09, -.09, 1.03), contour(3.02, 0, .96)];
    layers.slice(1).forEach((top, i) => {
      const bottom = layers[i];
      top.forEach((point, j) => {
        const k = (j + 1) % top.length;
        surface(faces, bottom[j], bottom[k], top[k], point, i === 0 ? '#7f4c2a' : '#b17743');
      });
    });
    const top = layers.at(-1);
    top.forEach((point, i) => {
      surface(faces, [0, 0, 0], point, top[(i + 1) % top.length], top[(i + 1) % top.length], '#a16b3c');
    });
    return faces;
  }

  const baseMesh = makeBase();
  const collarMesh = lathe([[0, 0], [.25, 0], [.25, .02], [.21, .045], [0, .045]], '#7e4e24');
  const pegMesh = lathe([
    [0, 0], [pegRadius, 0], [pegRadius, pegHeight - .05],
    [pegRadius - .022, pegHeight - .014], [pegRadius - .051, pegHeight], [0, pegHeight],
  ], '#ddb26c');
  const discMeshes = radii.map((r, i) => lathe([
    [holeRadius, 0], [r - .035, 0], [r, .032], [r, discHeight - .038],
    [r - .035, discHeight], [holeRadius + .025, discHeight], [holeRadius, discHeight - .031],
  ], colors[i]));

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: true });
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let targets = [];
    let positions = [];
    let afterLanding;
    let playbackSpeed = 1;
    let frame = 0;
    let lastTime = 0;
    let image, depth, boardPixels, boardDepth;

    function projection(width, height) {
      const scale = Math.min(width / 6.48, height / 3.08);
      return {
        scale,
        point(x, y, z) {
          const rear = x * sinYaw + z * cosYaw;
          return [
            width * .5 + scale * (x * cosYaw - z * sinYaw),
            height * .67 + scale * (rear * sinPitch - y * cosPitch),
            rear * cosPitch + y * sinPitch,
          ];
        },
      };
    }

    function paint() {
      const density = Math.max(1.25, Math.min(window.devicePixelRatio || 1, 1.6));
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
      const draw = (faces, x = 0, y = 0) => {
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
              image.data[offset] = rgb[0];
              image.data[offset + 1] = rgb[1];
              image.data[offset + 2] = rgb[2];
              image.data[offset + 3] = 255;
            }
          }
        }
      };
      if (resized) {
        depth.fill(-Infinity);
        draw(baseMesh);
        centers.forEach(x => { draw(collarMesh, x); draw(pegMesh, x); });
        boardPixels = image.data.slice();
        boardDepth = depth.slice();
      } else {
        image.data.set(boardPixels);
        depth.set(boardDepth);
      }
      positions.forEach(({ x, y }, i) => draw(discMeshes[i], x, y));
      ctx.putImageData(image, 0, 0);
      ctx.font = `700 ${Math.max(9, .18 * scale)}px system-ui`;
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
        const lift = (target.follow ? 11 : 8.5 * playbackSpeed) * delta;
        // A disc has to clear the tallest part of the peg before travelling sideways.
        if (pose.x !== target.x && pose.y < travelHeight) pose.y = approach(pose.y, travelHeight, lift);
        else if (pose.x !== target.x) pose.x = target.follow ? target.x : approach(pose.x, target.x, 16 * playbackSpeed * delta);
        else pose.y = approach(pose.y, target.y, lift);
      });
      paint();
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
          if (snap) afterLanding = null;
        }
        schedule();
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
