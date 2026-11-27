"use strict";

const SygnisRender = (() => {
  const {xy, key, cells} = SygnisRules;
  const {Application, Graphics} = PIXI;
  const fov = .85521133;
  const pitch = .74;
  const span = 3.04;
  const offset = 1.54;
  const route = [0.40, 0.96, 0.87];
  const copy = [0.66, 0.78, 1];
  const mirror = [0.94, 0.76, 0.33];
  const error = [1, .30, .32];
  const backing = [.04, .07, .08];
  const shell = [.035, .045, .05];
  const plain = [.07, .12, .15];
  const above = [.16, .27, .31];
  const tileTypes = {
    source: [.08, .25, .23], seal: [.25, .21, .10], exit: [.10, .17, .30],
    forbidden: [.28, .10, .13], socket: [.30, .24, .12],
  };
  const rgba = color => color.map(value => Math.round(Math.max(0, Math.min(1, value)) * 255));
  const colorInt = color => {
    const [r, g, b] = rgba(color);
    return r * 65536 + g * 256 + b;
  };
  const add = (a, b) => a.map((n, i) => n + b[i]);
  const sub = (a, b) => a.map((n, i) => n - b[i]);
  const mul = (a, n) => a.map(x => x * n);
  const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
  const length = a => Math.hypot(...a);
  const unit = a => mul(a, 1 / length(a));
  const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
  const smooth = t => t * t * (3 - 2 * t);
  const identity = [0, 0, 0, 1];
  const axisAngle = (axis, angle) => [...mul(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
  const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
  function compose(a, b) {
    return [...add(add(mul(a.slice(0, 3), b[3]), mul(b.slice(0, 3), a[3])),
      cross(a, b)), a[3] * b[3] - dot(a.slice(0, 3), b.slice(0, 3))];
  }
  function spin(q, vector) {
    const twice = mul(cross(q, vector), 2);
    return add(vector, add(mul(twice, q[3]), cross(q, twice)));
  }
  function align(a, b) {
    const d = dot(a, b);
    if (d < -.99999) {
      const arbitrary = Math.abs(a[0]) > .8 ? [0, 1, 0] : [1, 0, 0];
      return axisAngle(unit(cross(a, arbitrary)), Math.PI);
    }
    return unit([...cross(a, b), 1 + d]);
  }
  function blend(a, b, t) {
    const cosine = dot(a, b);
    const target = cosine < 0 ? mul(b, -1) : b;
    if (Math.abs(cosine) > .9995) return unit(lerp(a, target, t));
    const angle = Math.acos(Math.abs(cosine));
    return add(mul(a, Math.sin((1 - t) * angle) / Math.sin(angle)), mul(target, Math.sin(t * angle) / Math.sin(angle)));
  }
  const initial = () => compose(axisAngle([0, 1, 0], .5), axisAngle([1, 0, 0], -.35));

  function followGrab(current, target, dt) {
    const next = blend(current, target, 1 - Math.pow(.5, dt / .025));
    const delta = compose(target, inverse(next));
    return Math.hypot(delta[0], delta[1], delta[2]) < .0004363323 ? target : next;
  }

  function capturedSpin(previous, current, dt) {
    if (!(dt > 0)) return null;
    const delta = compose(current, inverse(previous));
    const axis = delta.slice(0, 3);
    const magnitude = length(axis);
    if (magnitude < .0001) return null;
    const angle = 2 * Math.atan2(magnitude, Math.abs(delta[3]));
    const speed = Math.min(2.4, angle / dt * .42);
    return mul(axis, Math.sign(delta[3] || 1) * speed / magnitude);
  }

  function advanceSpin(orientation, velocity, dt) {
    const speed = length(velocity);
    if (speed < .04) return {orientation, velocity:null};
    const rate = Math.LN2 / .21;
    const time = Math.min(dt, Math.log(speed / .04) / rate);
    const attenuation = Math.exp(-rate * time);
    const rotation = axisAngle(mul(velocity, 1 / speed), speed * (1 - attenuation) / rate);
    return {orientation:unit(compose(rotation, orientation)), velocity:time < dt ? null : mul(velocity, attenuation)};
  }

  function grabRadial(eye, direction, radius) {
    const towardCenter = mul(unit(eye), -1);
    const sinLimit = Math.min(1, radius / length(eye));
    const cosLimit = Math.sqrt(Math.max(0, 1 - sinLimit * sinLimit));
    const alignment = dot(direction, towardCenter);
    const limited = alignment < cosLimit;
    if (limited) {
      let sideways = sub(direction, mul(towardCenter, alignment));
      if (length(sideways) < .000001) {
        const axis = Math.abs(towardCenter[1]) < .8 ? [0,1,0] : [1,0,0];
        sideways = cross(towardCenter, axis);
      }
      direction = add(mul(towardCenter, cosLimit), mul(unit(sideways), sinLimit));
    }
    const distance = -dot(eye,direction);
    const perpendicular = add(eye,mul(direction,distance));
    const depth = limited ? 0 : Math.sqrt(Math.max(0, radius * radius - dot(perpendicular,perpendicular)));
    return unit(add(eye,mul(direction,distance - depth)));
  }

  function targetGrab(grab, frame, x, y) {
    const radial = grabRadial(frame.worldEye, frame.screenRay(x,y), grab.radius);
    return unit(compose(align(grab.radial,radial),grab.orientation));
  }


  function face(center, u, v) {
    return {center, u, v, n: cross(u, v)};
  }
  const faces = {
    front: face([0, 0, -offset], [1, 0, 0], [0, -1, 0]),
    back: face([0, 0, offset], [-1, 0, 0], [0, -1, 0]),
    right: face([offset, 0, 0], [0, 0, 1], [0, -1, 0]),
    left: face([-offset, 0, 0], [0, 0, -1], [0, -1, 0]),
    top: face([0, offset, 0], [1, 0, 0], [0, 0, -1]),
    bottom: face([0, -offset, 0], [1, 0, 0], [0, 0, 1]),
  };
  const sideRotation = (side, point) => spin(axisAngle([0, 0, 1], side * Math.PI / 2), point);
  const tilePosition = cell => xy(cell).map(value => (value - 1.5) * pitch);
  const world = (pose, x, y, depth = 0) => add(pose.center,
    add(add(mul(pose.u, x), mul(pose.v, y)), mul(pose.n, depth)));

  function railPoint(side, extent, depth) {
    const edge = Math.floor(side);
    const progress = side - edge;
    const corner = [extent,-extent,depth];
    const point = progress < .5
      ? lerp([0,-extent,depth],corner,progress * 2)
      : lerp(corner,[extent,0,depth],progress * 2 - 1);
    return sideRotation(edge,point);
  }

  function flap(side, open) {
    const angle = (1 - open) * Math.PI / 2;
    const u = sideRotation(side, [1, 0, 0]);
    const v = sideRotation(side, [0, -Math.cos(angle), -Math.sin(angle)]);
    const hinge = railPoint(side, span / 2, -offset);
    return face(add(hinge, mul(v, span / 2)), u, v);
  }

  function poses(level, mount, open) {
    if (!level.hinge) return faces;
    const side = level.mount ? 1 : 0;
    return {...faces, flap: flap(mount, open),
      landing: face([side ? span : -span, -span, -offset], sideRotation(side, [1, 0, 0]), sideRotation(side, [0, -1, 0]))};
  }

  function panelColor(level, result, name, cell, hover = false) {
    const panel = level.panels[name];
    const trace = result.traces.find(item => item.start === name) ??
      (name === "flap" || name === "landing" ? result.traces[0] : null);
    const position = xy(cell);
    let color = name === "flap" || name === "landing"
      ? (position[0] + position[1]) % 2 ? [.09, .19, .21] : [.06, .14, .16]
      : plain;
    if (cell === panel.source) color = tileTypes.source;
    else if (panel.seals.includes(cell)) color = tileTypes.seal;
    else if (cell === panel.exit) color = tileTypes.exit;
    else if (panel.forbidden.includes(cell)) color = tileTypes.forbidden;
    if (name === "front" && level.sockets?.includes(cell)) color = tileTypes.socket;
    if (trace?.complete) color = add(color, [.02, .06, .03]);
    if (hover) color = add(color, above);
    return color;
  }

  function view(level, width, height, ui, orientation, zoom) {
    const focal = height / (2 * Math.tan(fov / 2));
    const radius = level.mount ? 6.6 : level.hinge ? 5.1 : 2.85;
    const fraction = Math.min(width - 32 * ui, height - 174 * ui) / height;
    const distance = radius / Math.sin(Math.atan(Math.tan(fov / 2) * fraction) * 1.08);
    const distanceAtZoom = Math.max(distance / zoom, radius + .2);
    const center = level.mount ? [0, 0, -.75] : level.hinge ? [-1.52, -1.52, -.75] : [0, 0, 0];
    const eye = add(spin(orientation, center), [0, -21 * ui * distanceAtZoom / focal, -distanceAtZoom]);
    const reverse = inverse(orientation);
    const localEye = spin(reverse, eye);
    function project(point) {
      const [x, y, z] = sub(spin(orientation, point), eye);
      return [width / 2 + x * focal / z, height / 2 - y * focal / z, z];
    }
    const screenRay = (x,y) => unit([(x - width / 2) / focal, (height / 2 - y) / focal, 1]);
    const ray = (x,y) => spin(reverse,screenRay(x,y));
    return {project, ray, screenRay, worldEye:eye, eye:localEye, maxZoom:Math.min(2.5, distance / (radius + .2))};
  }

  function poly(g, frame, vertices, color, alpha = 1) {
    const points = vertices.flatMap(p => frame.project(p).slice(0, 2));
    g.poly(points).fill({color: colorInt(color), alpha});
  }

  function box(g, frame, pose, x, y, depth, width, height, thick, color) {
    const local = (xx, yy, zz) => world(pose, x + xx * width / 2, y + yy * height / 2, depth + zz * thick / 2);
    const plane = (vertices, normal) => {
      const points = vertices.map(p => local(...p));
      if (dot(normal, sub(frame.eye, points[0])) > 0) poly(g, frame, points, color);
    };
    plane([[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]], pose.u);
    plane([[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]], mul(pose.u,-1));
    plane([[-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]], pose.v);
    plane([[-1,-1,1],[-1,-1,-1],[1,-1,-1],[1,-1,1]], mul(pose.v,-1));
    plane([[-1,-1,-1],[-1,1,-1],[1,1,-1],[1,-1,-1]], mul(pose.n,-1));
    plane([[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]], pose.n);
  }

  function bar(g, frame, pose, a, b, width, color, depth = .105) {
    const d = sub(b, a);
    if (length(d) < .00001) return;
    const perp = mul(unit([-d[1], d[0]]), width / 2);
    poly(g, frame, [add(a, perp), add(b, perp), sub(b, perp), sub(a, perp)]
      .map(p => world(pose, ...p, depth)), color);
  }

  function ring(g, frame, pose, center, radius, sides, width, color, depth = .11) {
    for (let i = 0; i < sides; i++) {
      const point = step => add(center, mul([Math.cos(step * 2 * Math.PI / sides), Math.sin(step * 2 * Math.PI / sides)], radius));
      bar(g, frame, pose, point(i), point(i + 1), width, color, depth);
    }
  }

  function marker(g, frame, pose, cell, kind) {
    const pos = add(tilePosition(cell), [-.17, -.17]);
    const line = (a, b, width, color) => bar(g, frame, pose, add(pos, a), add(pos, b), width, color, .11);
    if (kind === "source") {
      ring(g, frame, pose, pos, .105, 8, .025, route);
      box(g, frame, pose, ...pos, .11, .06, .06, .025, route);
    } else if (kind === "seal") {
      ring(g, frame, pose, pos, .12, 4, .03, mirror);
    } else if (kind === "exit") {
      line([-.10, 0], [.10,0], .035, copy);
      line([.02,-.08], [.10,0], .035, copy);
      line([.02,.08], [.10,0], .035, copy);
    } else if (kind === "forbidden") {
      line([-.09,-.09], [.09,.09], .04, error);
      line([-.09,.09], [.09,-.09], .04, error);
    }
  }

  function edge(cell, direction) {
    const local = tilePosition(cell);
    return local.map((value, i) => direction[i] ? direction[i] * span / 2 : value);
  }

  function drawRoutes(g, frame, pose, name, result, state, level, animating, light) {
    function beam(a, b, value, dashed, amount) {
      if (amount <= 0) return;
      if (!dashed) {
        bar(g, frame, pose, a, lerp(a, b, amount), .055, value);
        return;
      }
      for (let i = 0; i < 3; i++) {
        const begin = i / 3;
        const end = Math.min(amount, begin + .23);
        if (end > begin) bar(g, frame, pose, lerp(a, b, begin), lerp(a, b, end), .055, value);
      }
    }
    for (const trace of result.traces) {
      const value = trace.error ? error : trace.reflected ? copy : route;
      const dash = trace.reflected;
      const group = level.pairs.findIndex(pair => pair.includes(trace.start));
      const extent = group === light?.pair ? light.extent : 16;
      for (let i = 1; i < trace.nodes.length; i++) {
        const a = trace.nodes[i - 1], b = trace.nodes[i];
        if (animating && ([a.panel,b.panel].includes("flap") || [a.panel,b.panel].includes("landing"))) continue;
        const amount = Math.max(0, Math.min(1, extent - (i - 1)));
        if (a.panel === name && b.panel === name) {
          beam(tilePosition(a.cell), tilePosition(b.cell), value, dash, amount);
        } else {
          const transition = (from, to) => result.joints.find(j =>
            j.from === from.panel && j.cell === from.cell && j.to === to.panel && j.end === to.cell);
          if (a.panel === name) {
            const joint = transition(a, b);
            if (joint) beam(tilePosition(a.cell), edge(a.cell, joint.out), value, dash, Math.min(1, amount * 2));
          } else if (b.panel === name) {
            const joint = transition(b, a);
            if (joint) beam(edge(b.cell, joint.out), tilePosition(b.cell), value, dash, Math.max(0, amount * 2 - 1));
          }
        }
      }
      if (trace.error?.panel === name && trace.error.direction) {
        const {cell, direction, kind} = trace.error;
        const last = tilePosition(cell);
        const b = kind === "loop" ? add(last, mul(direction, pitch)) : edge(cell, direction);
        beam(last, b, error, dash, Math.max(0, Math.min(1, extent - trace.nodes.length + 1)));
      }
      if (trace.start === name && !trace.reflected) {
        const marks = state.paths[group];
        const different = trace.nodes.length !== marks.length ||
          trace.nodes.some((node, i) => node.cell !== marks[i] || node.panel !== name);
        if (different) for (let i = 1; i < marks.length; i++) {
          const a = tilePosition(marks[i - 1]), b = tilePosition(marks[i]);
          const amount = Math.max(0, Math.min(1, extent - (i - 1)));
          bar(g, frame, pose, a, lerp(a, b, amount), .018, [.48, .49, .50], .09);
        }
        if (!state.won) {
          const i = Math.floor(Math.min(extent, marks.length - 1));
          const from = tilePosition(marks[i]), to = tilePosition(marks[i + 1] ?? marks[i]);
          ring(g, frame, pose, lerp(from, to, Math.min(1, extent - i)), .09, 8, .025, [1,1,1], .125);
        }
      }
    }
  }

  function hingePose(side, moving) {
    const position = moving ? railPoint(side,1.28,-1.79) : [.8, -1.28, -1.79];
    return face(position, sideRotation(side, [1,0,0]), sideRotation(side, [0,-1,0]));
  }

  function basisRotation(pose) {
    const front = align([0,0,1],pose.n);
    const right = spin(front,[1,0,0]);
    const angle = Math.atan2(dot(cross(right,pose.u),pose.n),dot(right,pose.u));
    return compose(axisAngle(pose.n,angle),front);
  }

  function mirrorPosition(pose, cell, held, diagonal) {
    const center = world(pose,...tilePosition(cell),.16 + (held ? pitch * .20 : 0));
    const angle = diagonal === "/" ? -Math.PI / 4 : Math.PI / 4;
    return {center, rotation:compose(basisRotation(pose),axisAngle([0,0,1],angle)), scale:1};
  }

  function outsideShell(point, rotation) {
    const axes = [[1,0,0],[0,1,0],[0,0,1]];
    const radii = [.31,.07,.04];
    const support = axes.reduce((v, axis, i) =>
      add(v,mul(spin(rotation,axis).map(Math.abs),radii[i])), [0,0,0]);
    const bounds = add(support,[1.6125,1.6125,1.6125]);
    const outside = Math.max(...point.map((value,i) => Math.abs(value) / bounds[i]));
    return outside > .000001 && outside < 1 ? mul(point,1 / outside) : point;
  }

  function transitionMirror(item, target, now, reduced) {
    const visible = Boolean(target);
    const to = visible ? target : {...item.value, scale:0};
    const wasVisible = item.value.scale > .00001;
    const from = !wasVisible && visible ? {...target, scale:0} : item.value;
    let control = lerp(from.center,to.center,.5);
    // Opposite faces use a route around the cube so a canceled drag can fly back.
    if (visible && wasVisible && dot(unit(from.center),unit(to.center)) < -.8) {
      const side = Math.abs(unit(to.center)[1]) < .8 ? [0,1,0] : [1,0,0];
      control = add(control,mul(side,(offset + .62) * 2));
    }
    const lifting = item.target?.panel === target?.panel && item.target?.cell === target?.cell
      && item.target?.held !== target?.held;
    item.target = target;
    item.value = reduced ? to : from;
    item.animation = reduced ? null : {from,to,control, start:now, move:lifting ? 100 : 120};
  }

  function updateMirror(item, now, reduced) {
    if (!item.animation) return false;
    const {from,to,control,start,move} = item.animation;
    const elapsed = Math.max(0, now - start);
    if (elapsed >= 120 || reduced) {
      item.value = to;
      item.animation = null;
      return false;
    }
    const t = smooth(Math.min(1,elapsed / move));
    const remaining = 1 - t;
    const position = add(add(mul(from.center,remaining ** 2),mul(control,2 * remaining * t)),mul(to.center,t ** 2));
    const rotation = blend(from.rotation,to.rotation,smooth(elapsed / 120));
    const fade = smooth(Math.min(1,elapsed / 80));
    const scale = from.scale + (to.scale - from.scale) * fade;
    item.value = {center:outsideShell(position,rotation), rotation, scale};
    return true;
  }

  function behindCube(eye, point) {
    // Check whether the line of sight crosses the cube core before it reaches the mirror.
    const delta = sub(point,eye);
    let enter = 0;
    let exit = 1;
    const half = span / 2;
    for (let i=0;i<3;i++) {
      if (Math.abs(delta[i]) < .000001) {
        if (Math.abs(eye[i]) > half) return false;
        continue;
      }
      const a = (-half - eye[i]) / delta[i], b = (half - eye[i]) / delta[i];
      enter = Math.max(enter,Math.min(a,b));
      exit = Math.min(exit,Math.max(a,b));
      if (enter > exit) return false;
    }
    return enter < .99999;
  }

  function drawHandle(g, frame, pose, preview) {
    box(g, frame, pose, 0,0,0, .5,.20,.20, preview ? preview.valid ? route : error : mirror);
    ring(g, frame, pose, [0,0], .043, 8, .012, [1,1,1], .105);
  }

  function drawMount(g, frame, amount, current, preview, railSettle) {
    const rail = face([0,0,-1.79], [1,0,0], [0,-1,0]);
    const extent = 1.28;
    const corners = [[-extent,-extent],[extent,-extent],[extent,extent],[-extent,extent]];
    corners.forEach((point, i) => bar(g, frame, rail, point, corners[(i+1)%4], .025, mirror, 0));
    for (const pt of [[extent,0],[0,extent],[-extent,0],[0,-extent]]) {
      ring(g, frame, rail, pt, .075, 8, .025, mirror, 0);
    }
    if (preview?.valid) {
      const ghost = flap(preview.side, amount);
      const half = span / 2;
      const bounds = [[-half,-half],[half,-half],[half,half],[-half,half]];
      bounds.forEach((point, i) => bar(g, frame, ghost, point, bounds[(i + 1) % 4], .025, route, .12));
      ring(g, frame, ghost, tilePosition("A1"), .09, 8, .022, route, .12);
      ring(g, frame, ghost, tilePosition("B1"), .06, 8, .022, mirror, .12);
    }
    const grip = hingePose(preview?.side ?? current, true);
    if (preview?.point) grip.center = preview.point;
    else if (railSettle) grip.center = lerp(railSettle.from,grip.center,railSettle.fraction);
    drawHandle(g, frame, grip, preview);
  }

  const sectionName = name => faces[name] ? name : "front";
  const opposite = {front:"back",back:"front",right:"left",left:"right",top:"bottom",bottom:"top"};
  function lookAt(name) {
    const pose = faces[name];
    const forward = align(pose.n, [0,0,-1]);
    const [x,y] = spin(forward, pose.u);
    return compose(axisAngle([0,0,1], -Math.atan2(y,x)), forward);
  }

  async function create(host) {
    const app = new Application();
    await app.init({width: host.clientWidth, height: host.clientHeight, alpha: 1, backgroundColor: colorInt([.035,.055,.065]),
      resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, antialias: true, preference: "webgl", autoStart: false, sharedTicker: false});
    host.appendChild(app.canvas);
    const g = new Graphics();
    app.stage.addChild(g);
    let last = null;
    let mirrorVisuals = [];

    function resetMirrors() {
      mirrorVisuals = [];
    }

    function draw(level, state, result, options) {
      const {ui, orientation, zoom, hover, amount, mountPosition, mechanismMoving, mountPreview,
        railSettle, dragging, selectedMirror, light, now, reduced} = options;
      const width = host.clientWidth, height = host.clientHeight;
      if (app.screen.width !== width || app.screen.height !== height) app.renderer.resize(width, height);
      const frame = view(level, width, height, ui, orientation, zoom);
      const panels = poses(level, mountPosition, amount);
      const facing = pose => dot(pose.n,sub(frame.eye,pose.center)) > 0;
      const visible = Object.entries(panels).filter(([name,pose]) => name === "flap" || facing(pose));
      const facesToDraw = visible.map(([name,pose]) => [name,pose,frame.project(pose.center)[2]])
        .sort((a,b) => b[2] - a[2]);
      g.clear();
      for (const [name,pose] of facesToDraw) {
        const cubeFace = !!faces[name];
        if (cubeFace) {
          const core = {...pose, center: mul(pose.center, span / (2 * offset))};
          const half = span / 2;
          poly(g, frame, [[-half,-half],[half,-half],[half,half],[-half,half]].map(p => world(core,...p)), shell);
        }
        if (level.hinge && !["front","back","flap","landing"].includes(name)) {
          box(g, frame, pose, 0,0,-.025,span,span,.055,backing);
          continue;
        }
        if (name === "landing") box(g, frame, pose, 0,0,-.025,span,span,.055,backing);
        const panel = level.panels[name];
        for (const cell of cells) {
          box(g, frame, pose, ...tilePosition(cell), .04, .68, .68, .055,
            panelColor(level, result, name, cell, hover?.panel === name && hover.cell === cell));
        }
        if (!facing(pose)) continue;
        for (const cell of cells) {
          if (cell === panel.source) marker(g, frame, pose, cell, "source");
          if (panel.seals.includes(cell)) marker(g, frame, pose, cell, "seal");
          if (cell === panel.exit) marker(g, frame, pose, cell, "exit");
          if (panel.forbidden.includes(cell)) marker(g, frame, pose, cell, "forbidden");
          if (name === "front" && level.sockets?.includes(cell)) {
            ring(g, frame, pose, tilePosition(cell), .24, 8, .025, mirror, .1);
          }
        }
        drawRoutes(g, frame, pose, name, result, state, level, mechanismMoving, light);
        for (const joint of result.joints) {
          if (joint.from !== name || (mechanismMoving && (name === "flap" || name === "front"))) continue;
          const [dx] = joint.out;
          box(g, frame, pose, ...edge(joint.cell, joint.out), .105, dx ? .07 : .22, dx ? .22 : .07,
            .04, joint.open && !mechanismMoving ? route : error);
        }
      }
      let moving = false;
      const visibleMirrors = [];
      for (let slot = 0; slot < state.mirrors.length; slot++) {
        const item = state.mirrors[slot];
        const held = dragging?.slot === slot && dragging.moved;
        const location = held ? dragging.target : item;
        const diagonal = held ? dragging.diagonal : item.diagonal;
        const target = location?.panel ? {panel:location.panel, cell:location.cell, held, diagonal,
          ...mirrorPosition(panels[location.panel],location.cell,held,diagonal)} : null;
        const hidden = {center:[0,0,0], rotation:identity, scale:0};
        const visual = mirrorVisuals[slot] ??= {target:null,value:hidden,animation:null};
        const same = target?.panel === visual.target?.panel && target?.cell === visual.target?.cell
          && target?.diagonal === visual.target?.diagonal && target?.held === visual.target?.held;
        if (!same) {
          updateMirror(visual,now,reduced);
          transitionMirror(visual,target,now,reduced);
        }
        moving = updateMirror(visual,now,reduced) || moving;
        const {center,rotation,scale} = visual.value;
        if (scale < .00001 || behindCube(frame.eye,center)) continue;
        const pose = face(center,spin(rotation,[1,0,0]),spin(rotation,[0,1,0]));
        const valid = target && SygnisRules.canPlace(level,state,slot,target.panel,target.cell);
        const color = held ? target ? valid ? route : error : mirror : selectedMirror === slot ? [.98,.84,.48] : mirror;
        visibleMirrors.push({pose,scale,color,depth:frame.project(center)[2]});
      }
      for (const {pose,scale,color} of visibleMirrors.sort((a,b) => b.depth - a.depth)) {
        box(g, frame, pose, 0,0,0, .62 * scale,.14 * scale,.08 * scale,color);
      }
      if (level.hinge && visible.some(([name]) => name === "front")) {
        if (level.mount) drawMount(g, frame, amount, railSettle ? state.mount : mountPosition, mountPreview, railSettle);
        else drawHandle(g, frame, hingePose(0,false), null);
      }
      last = {frame, panels, level, state, ui};
      app.render();
      return moving;
    }

    function beginGrab(x,y,orientation,hit) {
      const {frame} = last;
      const point = add(frame.eye,mul(frame.ray(x,y),hit.depth));
      const radius = length(point);
      const radial = grabRadial(frame.worldEye,frame.screenRay(x,y),radius);
      return {orientation,radial,radius};
    }

    function rebaseGrab(grab,x,y,orientation,zoom) {
      const {frame,level,ui} = last;
      const next = view(level,host.clientWidth,host.clientHeight,ui,orientation,zoom);
      return {...grab, orientation:targetGrab(grab,frame,x,y),
        radial:grabRadial(next.worldEye,next.screenRay(x,y),grab.radius)};
    }

    function hit(x, y) {
      if (!last) return null;
      const {frame, panels} = last;
      const direction = frame.ray(x,y);
      let nearest = null;
      for (const [panel, pose] of Object.entries(panels)) {
        const denominator = dot(direction, pose.n);
        if (denominator > -.00001) continue;
        const depth = dot(sub(world(pose,0,0,.0675), frame.eye), pose.n) / denominator;
        if (depth <= 0 || nearest && depth >= nearest.depth) continue;
        const point = sub(add(frame.eye,mul(direction,depth)),pose.center);
        const px = dot(pose.u,point), py = dot(pose.v,point);
        const bound = faces[panel] ? offset + .0675 : span / 2;
        if (Math.abs(px) > bound || Math.abs(py) > bound) continue;
        const index = value => Math.max(0,Math.min(3,Math.floor(value / pitch + 2)));
        const cell = key(index(px),index(py));
        const [cx,cy] = tilePosition(cell);
        nearest = {panel,cell,depth,local:[px - cx,py - cy]};
      }
      return nearest;
    }

    function hingeHit(x, y) {
      if (!last?.level.hinge) return false;
      const {frame, state, level} = last;
      if (dot(faces.front.n, sub(frame.eye, faces.front.center)) <= 0) return false;
      const pose = hingePose(state.mount, level.mount);
      const [cx,cy] = frame.project(world(pose,0,0,.105));
      const corners = [[-.25,-.10],[.25,.10]].map(p => frame.project(world(pose,...p,.105)));
      const [a,b] = corners;
      return Math.abs(x - cx) <= Math.max(12, Math.abs(a[0]-b[0])/2 + 5)
        && Math.abs(y - cy) <= Math.max(11, Math.abs(a[1]-b[1])/2 + 5);
    }

    function mountAt(x, y, previous) {
      if (!last) return null;
      const {frame} = last;
      const direction = frame.ray(x,y);
      if (direction[2] < .00001) return null;
      const [px,py] = add(frame.eye, mul(direction, (-1.79 - frame.eye[2]) / direction[2]));
      let best = null;
      for (let step = 0; step < 4; step++) {
        const side = (previous + step) % 4;
        const local = sideRotation(-side, [px,py,0]);
        const point = [Math.max(-1.28,Math.min(1.28,local[0])), -1.28,-1.79];
        const distance = Math.hypot(point[0]-local[0],point[1]-local[1]);
        if (!best || distance < best.distance - .000001) {
          best = {side, distance, point: sideRotation(side,point), valid: distance <= .37};
        }
      }
      return best;
    }

    function mostVisible() {
      if (!last) return "front";
      const {frame} = last;
      return Object.keys(faces).sort((a,b) => dot(faces[b].n,frame.eye) - dot(faces[a].n,frame.eye))[0];
    }

    return {draw, hit, hingeHit, mountAt, mostVisible, resetMirrors, beginGrab, rebaseGrab,
      grabTarget:(grab,x,y) => targetGrab(grab,last.frame,x,y), maxZoom:() => last?.frame.maxZoom ?? 1.5};
  }

  return {create, initial, identity, axisAngle, compose, blend, lookAt, sectionName, opposite, rgba, panelColor,
    colors:{route,copy,error}, smooth, followGrab, capturedSpin, advanceSpin};
})();
