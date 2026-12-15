import assert from "node:assert/strict";
import {
  islands,
  start,
  step,
  near,
  phase,
  getWorld,
} from "./public/world.mjs";
// Search a coarse movement grid using four simulation steps per edge.
export function run(seed, layout = "vertical") {
  const { houses, free } = getWorld(layout);
  let s = start(seed, layout),
    log = [];
  function move(k) {
    step(s, k);
    if (log.at(-1)?.[0] === k) log.at(-1)[1]++;
    else log.push([k, 1]);
  }
  for (const island of islands)
    assert.equal(houses.filter((h) => islands[h.island] === island).length, 6);
  for (const h of houses) {
    const q = [{ x: s.x, y: s.y }],
      seen = new Set();
    let end;
    for (const p of q) {
      if (Math.hypot(p.x - h.x, p.y - h.zone[1]) < 12) {
        end = p;
        break;
      }
      for (const [key, u, v] of [
        [1, 1, 0],
        [2, -1, 0],
        [4, 0, 1],
        [8, 0, -1],
      ]) {
        let x = p.x,
          y = p.y;
        const id =
          Math.round((x + 8.8 * u) * 10) + "," + Math.round((y + 8.8 * v) * 10);
        if (seen.has(id)) continue;
        let ok = true;
        for (let j = 0; j < 4; j++) {
          x += u * 2.2;
          y += v * 2.2;
          if (!free(x, y)) {
            ok = false;
            break;
          }
        }
        if (ok) {
          seen.add(id);
          q.push({ x, y, key, parent: p });
        }
      }
    }
    assert.ok(end, "Reach house " + h.id);
    const path = [];
    while (end.parent) {
      path.unshift(end.key);
      end = end.parent;
    }
    for (const key of path) for (let i = 0; i < 4; i++) move(key);
    assert.equal(near(s), h);
    while (phase(s, h) < 150) move(0);
    move(16);
  }
  assert.equal(s.done.length, houses.length);
  return log;
}
