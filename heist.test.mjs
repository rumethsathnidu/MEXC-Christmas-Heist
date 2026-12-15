import { test } from "node:test";
import assert from "node:assert/strict";
import { houses, start, step, near, phase, player, islands, land, free, islandDistance, islandWidth } from "./public/world.mjs";

test("fast land checks match terrain distances across the island and shoreline", () => {
  for (let y = -230; y <= 230; y += 3)
    for (let x = -400; x <= 400; x += 3)
      assert.equal(land(x, y), islandDistance(x, y) <= islandWidth);
});

test("Unicode names, normalization and invalid handles", () => {
  assert.deepEqual(player(" රුමේත් ", "@Max_01"), {
    name: "රුමේත්",
    handle: "max_01",
  });
  for (const h of ["", "@@abc", "a b", "😀", "a".repeat(16)])
    assert.equal(player("Me", h), undefined);
});
test("lights stay on for exactly 150 simulation frames, failure and reset", () => {
  for (const h of houses) {
    let s = start();
    [s.x, s.y] = h.zone;
    assert.equal(near(s), h);
    s.t = 300 - h.phase;
    for (let i = 0; i < 150; i++) {
      assert.ok(phase(s, h) < 150);
      step(s, 0);
    }

    const bad = { ...s, t: s.t - 1 };
    step(bad, 16);
    assert.ok(bad.failed);
    step(s, 16);
    assert.deepEqual(s.done, [h.id]);
    step(s, 16);
    assert.equal(s.done.length, 1);
    assert.equal(start().done.length, 0);
  }
});

test("failed delivery keeps the house even when moving out of range", () => {
  for (const h of houses) {
    const s = start();
    s.x = h.x + 16.9;
    s.y = h.zone[1];
    s.t = 300 - h.phase;
    step(s, 17);
    assert.equal(s.caughtAt, h.id);
    assert.equal(near(s), h);
    assert.equal(s.failed, true);
  }
});


test("one island contains exactly eight accessible house entrances", () => {
  assert.equal(islands.length, 1);
  assert.equal(houses.length, 8);
  assert.deepEqual(houses.map(h => h.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const h of houses) {
    assert.ok(free(...h.zone), `Entrance ${h.id} is walkable`);
    assert.equal(free(h.x, h.y - 20), false);
    const [left, top, right, bottom] = h.bounds;
    for (const x of [left, right])
      for (const y of [top, bottom])
        assert.ok(land(x, y), `House ${h.id} foundation stays on land`);
  }
  assert.equal(land(385, 0), false);
  assert.equal(land(0, 266), false);
  const s = { ...start(), done: houses.map(h => h.id) };
  const before = structuredClone(s);
  step(s, 1);
  assert.deepEqual(s, before);
});


test("infinity island has two water loops and a walkable center crossing", () => {
  assert.equal(land(-220, 0), false);
  assert.equal(land(220, 0), false);
  assert.equal(land(0, 0), true);
  assert.ok(free(start().x, start().y));
  for (const x of [-320, 320]) assert.equal(land(x, 0), true);
});
