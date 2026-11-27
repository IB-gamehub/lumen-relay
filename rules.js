"use strict";

const SygnisRules = (() => {
  const cells = Array.from({length: 16}, (_, i) => "ABCD"[i % 4] + (1 + Math.floor(i / 4)));
  const xy = cell => ["ABCD".indexOf(cell[0]), Number(cell[1]) - 1];
  const key = (x, y) => x >= 0 && x < 4 && y >= 0 && y < 4 ? cells[y * 4 + x] : null;
  const delta = (a, b) => [b[0] - a[0], b[1] - a[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const flip = (direction, diagonal) => diagonal === "/" ? [-direction[1], -direction[0]] : [direction[1], direction[0]];
  const negate = ([x, y]) => [-x, -y];
  const rotate = (direction, turns) => {
    const [x, y] = direction;
    return [[x, y], [-y, x], [-x, -y], [y, -x]][(turns + 4) % 4];
  };
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const mounts = [
    {edge: "bottom", cell: "B4", out: [0, 1], turns: 0},
    {edge: "right", cell: "D3", out: [1, 0], turns: 1},
    {edge: "top", cell: "C1", out: [0, -1], turns: 2},
    {edge: "left", cell: "A2", out: [-1, 0], turns: 3},
  ];
  const initial = level => ({
    paths: level.pairs.map(([start]) => [level.panels[start].source]),
    mirrors: Array.from({length: level.mirrors}, () => ({panel: null, cell: null, diagonal: "/"})),
    mount: 0, open: false, won: false,
  });
  const clone = state => ({
    ...state,
    paths: state.paths.map(path => [...path]),
    mirrors: state.mirrors.map(mirror => ({...mirror})),
  });

  function extend(path, target) {
    const current = path.at(-1);
    if (!cells.includes(target) || current === target) return path;
    const start = xy(current);
    const [dx, dy] = delta(start, xy(target));
    if (dx && dy) return path;
    const direction = [Math.sign(dx), Math.sign(dy)];
    const next = [...path];
    let position = start;
    for (let step = 0; step < Math.abs(dx || dy); step++) {
      position = add(position, direction);
      const cell = key(...position);
      if (cell === next.at(-2)) {
        next.pop();
        continue;
      }
      if (next.includes(cell)) break;
      next.push(cell);
    }
    return next;
  }

  function canPlace(level, state, slot, panel, cell) {
    if (!state.mirrors[slot] || !cells.includes(cell) || !level.panels[panel]) return false;
    if (level.panels[panel].source === cell) return false;
    if (state.mirrors.some((m, i) => i !== slot && m.panel === panel && m.cell === cell)) return false;
    if (level.sockets) return panel === "front" && level.sockets.includes(cell);
    return level.pairs.some(pair => pair.includes(panel));
  }

  function contacts(level, state) {
    if (!level.hinge) return [];
    const mount = mounts[state.mount];
    const joints = [
      {from: "front", cell: mount.cell, out: mount.out, to: "flap", end: "B1", turns: mount.turns, open: true},
      {from: "flap", cell: "A1", out: [-1, 0], to: "landing", end: "D1", turns: 0,
        open: state.open && (!level.mount || state.mount === 1)},
    ];
    return joints.flatMap(joint => [joint, {
      from: joint.to, cell: joint.end, out: negate(rotate(joint.out, joint.turns)),
      to: joint.from, end: joint.cell, turns: -joint.turns, open: joint.open,
    }]);
  }

  function displayRune(path, source, reflected) {
    const points = [xy(source)];
    for (let i = 1; i < path.length; i++) {
      const [x, y] = delta(xy(path[i - 1]), xy(path[i]));
      points.push(add(points.at(-1), [reflected ? -x : x, y]));
    }
    return points;
  }

  function trace(level, state, path, sourcePanel, reflected, joints) {
    const source = level.panels[sourcePanel].source;
    const rune = displayRune(path, source, reflected);
    const nodes = [{panel: sourcePanel, cell: source}];
    const mirrors = [];
    let error = null;
    const targetPanel = level.hinge && !reflected ? "landing" : sourcePanel;
    for (let i = 1; i < rune.length; i++) {
      let direction = delta(rune[i - 1], rune[i]);
      for (const transform of mirrors) direction = transform(direction);
      const last = nodes.at(-1);
      const joint = joints.find(j => j.from === last.panel && j.cell === last.cell && same(j.out, direction));
      let panel = last.panel;
      let cell = key(...add(xy(last.cell), direction));
      if (joint) {
        if (!joint.open) {
          error = {kind: "gap", ...last, direction};
          break;
        }
        panel = joint.to;
        cell = joint.end;
        mirrors.push(step => rotate(step, joint.turns));
      }
      if (!cell) {
        error = {kind: "edge", ...last, direction};
        break;
      }
      if (nodes.some(node => node.cell === cell && node.panel === panel)) {
        error = {kind: "loop", ...last, direction};
        break;
      }
      nodes.push({cell, panel});
      if (level.panels[panel].forbidden.includes(cell)) {
        error = {kind: "forbidden", cell, panel};
        break;
      }
      const mirror = state.mirrors.find(m => m.panel === panel && m.cell === cell);
      if (mirror) mirrors.push(step => flip(step, mirror.diagonal));
    }

    const remaining = level.panels[sourcePanel].seals.filter(cell =>
      !nodes.some(node => node.cell === cell && node.panel === sourcePanel));
    const last = nodes.at(-1);
    const atExit = last.panel === targetPanel && last.cell === level.panels[targetPanel].exit;
    return {start: sourcePanel, nodes, rune, reflected, error, remaining, atExit,
      complete: !error && remaining.length === 0 && atExit};
  }

  function evaluate(level, state) {
    const joints = contacts(level, state);
    const traces = level.pairs.flatMap((pair, i) =>
      pair.map((sourcePanel, side) => trace(level, state, state.paths[i], sourcePanel, side === 1, joints)));
    return {traces, joints, complete: traces.every(value => value.complete)};
  }

  return {cells, xy, key, mounts, initial, clone, extend, canPlace, evaluate};
})();

if (typeof module !== "undefined") module.exports = SygnisRules;
