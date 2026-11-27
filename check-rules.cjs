"use strict";

const assert = require("node:assert/strict");
const [tutorial, bridge, carriage] = require("./levels.js");
const {initial, evaluate, extend, xy, key, canPlace} = require("./rules.js");
const reverse = String.fromCharCode(92);

const warmup = initial(tutorial);
warmup.paths = ["A2 B2 C2 D2", "A2 B2 B3 C3", "A2 A3 B3 C3"].map(path => path.split(" "));
assert.equal(evaluate(tutorial, warmup).traces[3].error.kind, "forbidden");
warmup.mirrors = [{panel:"left", cell:"C2", diagonal:"/"}, {panel:"top", cell:"B3", diagonal:"/"}];
assert.equal(evaluate(tutorial, warmup).complete, true);
assert.equal(canPlace(tutorial, warmup, 0, "top", "B3"), false);
assert.equal(canPlace(tutorial, warmup, 0, "front", "A2"), false);
assert.deepEqual(extend(["A2"], "D2"), ["A2","B2","C2","D2"]);
assert.deepEqual(extend(["A2","B2","C2","D2"], "A2"), ["A2"]);
assert.deepEqual(extend(["A2","B2"], "C3"), ["A2","B2"]);
assert.deepEqual(extend(["A2","B2","B3","A3"], "A2"), ["A2","B2","B3","A3"]);

function* paths(path) {
  yield path;
  const [x,y] = xy(path.at(-1));
  for (const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]) {
    const next = key(x + dx, y + dy);
    if (next && !path.includes(next)) yield* paths([...path, next]);
  }
}
for (const [level, solution, route, correctMount, correctSocket, correctDiagonal] of [
  [bridge, "A3 B3 C3 D3 D2 D1", "front.A3 front.B3 front.B4 flap.B1 flap.A1 landing.D1", 0, "B3", reverse],
  [carriage, "C4 C3 C2 C1 B1 A1", "front.C4 front.C3 front.D3 flap.B1 flap.A1 landing.D1", 1, "C3", "/"],
]) {
  const state = initial(level);
  const variants = [...paths(state.paths[0])];
  assert.equal(variants.length, 1728);
  let completions = 0;
  for (const path of variants) {
    state.paths[0] = path;
    if (!evaluate(level, state).traces[1].complete) continue;
    for (const cell of [null, ...level.sockets]) for (const diagonal of ["/", reverse]) {
      state.mirrors[0] = {panel: cell ? "front" : null, cell, diagonal};
      for (const open of [false,true]) for (let mount = 0; mount < (level.mount ? 4 : 1); mount++) {
        state.open = open;
        state.mount = mount;
        if (evaluate(level,state).complete) {
          assert.deepEqual([open, mount, cell, diagonal], [true, correctMount, correctSocket, correctDiagonal]);
          completions++;
        }
      }
    }
  }
  assert.equal(completions, 8);
  state.paths[0] = solution.split(" ");
  state.mirrors[0] = {panel:"front", cell:correctSocket, diagonal:correctDiagonal};
  state.mount = correctMount;
  state.open = true;
  const result = evaluate(level,state);
  assert.equal(result.complete, true);
  assert.equal(result.traces[0].nodes.map(node => node.panel+"."+node.cell).join(" "), route);
  state.open = false;
  assert.equal(evaluate(level,state).traces[0].error.kind, "gap");
  assert.equal(evaluate(level,state).traces[1].complete, true);
  console.log(level.title + " · 1 728 маршрутов, 8 решений");
}
