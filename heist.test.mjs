import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignPost, houses, start, step, near, phase, player, islands, land, free, islandDistance, islandWidth, islandBounds, fitIsland, getWorld, layoutForViewport } from "./public/world.mjs";

test("responsive layouts enlarge the island while keeping houses and controls in view", () => {
  for (const [width, height, padding, oldPadding, layout] of [
    [390, 740, [98, 24, 172, 24], [106, 24, 212, 24], "vertical"],
    [440, 800, [98, 24, 172, 24], [106, 24, 212, 24], "vertical"],
    [1440, 900, [72, 48, 80, 48], [72, 48, 80, 48], "horizontal"],
    [1024, 768, [72, 39, 172, 39], [72, 39, 212, 39], "horizontal"],
  ]) {
    assert.equal(layoutForViewport(width, height), layout);
    const w = getWorld(layout), b = w.islandBounds;
    const [top, right, bottom, left] = padding;
    const view = w.fitIsland(width, height, { top, right, bottom, left });
    const [ot, or, ob, ol] = oldPadding;
    const before = fitIsland(width, height, { top: ot, right: or, bottom: ob, left: ol });
    assert.ok(view.zoom > before.zoom * 1.08, "island is at least 8% larger");
    assert.ok(width / 2 + (b.left - view.x) * view.zoom >= left - 1e-8);
    assert.ok(width / 2 + (b.right - view.x) * view.zoom <= width - right + 1e-8);
    assert.ok(height / 2 + (b.top - view.y) * view.zoom >= top - 1e-8);
    assert.ok(height / 2 + (b.bottom - view.y) * view.zoom <= height - bottom + 1e-8);
    for (const h of w.houses) {
      assert.ok(w.free(...h.zone), `Entrance ${h.id} is walkable in ${layout}`);
      for (const x of [h.bounds[0], h.bounds[2]])
        for (const y of [h.bounds[1], h.bounds[3]]) assert.ok(w.land(x, y));
      assert.ok(h.y - 128 >= b.top && h.zone[1] + 25 <= b.bottom);
    }
  }
  const horizontal = getWorld("horizontal");
  assert.ok(horizontal.islandBounds.right - horizontal.islandBounds.left > horizontal.islandBounds.bottom - horizontal.islandBounds.top);
  // The horizontal shoreline is an exact quarter-turn of the vertical shoreline.
  for (let y = -320; y <= 320; y += 4)
    for (let x = -200; x <= 200; x += 4)
      assert.equal(horizontal.land(y, -x), land(x, y));
  for (const x of [-140, 140]) assert.equal(horizontal.free(x, 0), false);
  assert.ok(horizontal.free(start().x, start().y));
});

test("placement follows the sketch with a central logo tree and three houses per loop", () => {
  const horizontal = getWorld("horizontal");
  for (const sign of [-1, 1]) {
    const loop = horizontal.houses.filter(h => Math.sign(h.x) === sign);
    assert.equal(loop.length, 3);
    assert.ok(loop.some(h => h.y < -80), "house at the top of each loop");
    assert.ok(loop.some(h => h.y > 80), "house at the bottom of each loop");
    assert.ok(loop.some(h => h.y === 0 && Math.abs(h.x) > 220), "house at each outer end");
  }
  assert.ok(horizontal.snowmen.some(p => p.x < 0 && p.y < 0));
  assert.ok(horizontal.snowmen.some(p => p.x > 0 && p.y > 0));
  for (const layout of ["vertical", "horizontal"]) {
    const w = getWorld(layout);
    const main = w.trees.filter(t => t.large && t.lit);
    assert.equal(main.length, 1);
    assert.equal(Math.hypot(main[0].x, main[0].y), 0);
    assert.equal(w.free(0, 0), false, "the central trunk has collision");
    const small = w.trees.filter(t => !t.large && !t.lit);
    assert.equal(small.length, 4);
    assert.equal(new Set(small.map(t => `${Math.sign(t.x)},${Math.sign(t.y)}`)).size, 4);
    assert.equal(w.snowmen.length, 2);
    for (const p of [...w.trees, ...w.snowmen]) assert.ok(w.land(p.x, p.y));
    const spawn = start(1, layout);
    assert.ok(w.free(spawn.x, spawn.y));
  }
});

test("whole island fits inside the HUD and control safe areas across screen sizes", () => {
  const b = islandBounds;
  assert.ok(b.right - b.left < 500, "smaller island including decorations");
  for (const [width, height, top, right, bottom, left] of [
    [320, 568, 106, 24, 212, 24],
    [390, 740, 106, 24, 212, 24],
    [440, 800, 149, 24, 230, 24],
    [740, 390, 72, 104, 72, 120],
    [844, 390, 72, 147, 77, 163],
    [320, 480, 128, 24, 128, 24],
    [1024, 768, 72, 39, 212, 39],
    [1440, 900, 72, 48, 80, 48],
  ]) {
    const view = fitIsland(width, height, { top, right, bottom, left });
    const screenX = x => width / 2 + (x - view.x) * view.zoom;
    const screenY = y => height / 2 + (y - view.y) * view.zoom;
    assert.ok(screenX(b.left) >= left - 1e-8);
    assert.ok(screenX(b.right) <= width - right + 1e-8);
    assert.ok(screenY(b.top) >= top - 1e-8);
    assert.ok(screenY(b.bottom) <= height - bottom + 1e-8);
    for (const h of houses) {
      assert.ok(h.x - 50 >= b.left && h.x + 50 <= b.right);
      assert.ok(h.y - 128 >= b.top && h.zone[1] + 25 <= b.bottom);
    }
  }
  const tiny = fitIsland(320, 240, { top: 128, right: 24, bottom: 128, left: 24 });
  assert.ok((b.bottom - b.top) * tiny.zoom >= 48, "short windows retain the reserved world area");
  assert.ok(120 + (b.top - tiny.y) * tiny.zoom >= 0);
  assert.ok(120 + (b.bottom - tiny.y) * tiny.zoom <= 240);
});

test("fast land checks match terrain distances across the island and shoreline", () => {
  for (let y = islandBounds.top; y <= islandBounds.bottom; y += 3)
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
  for (const name of ["ශ්‍රියා", "علی‌رضا"])
    assert.deepEqual(player(name, "South"), { name, handle: "south" });
  for (const name of ["\u200d", " \u200c ", "A\u202eB", "A\u200bB", "A\nB"])
    assert.equal(player(name, "South"), undefined);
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


test("one island contains exactly six accessible house entrances", () => {
  assert.equal(islands.length, 1);
  assert.equal(houses.length, 6);
  assert.deepEqual(houses.map(h => h.id), [1, 2, 3, 4, 5, 6]);
  for (const h of houses) {
    assert.ok(free(...h.zone), `Entrance ${h.id} is walkable`);
    assert.equal(free(h.x, h.y - 20), false);
    const [left, top, right, bottom] = h.bounds;
    for (const x of [left, right])
      for (const y of [top, bottom])
        assert.ok(land(x, y), `House ${h.id} foundation stays on land`);
  }
  assert.equal(land(385, 0), false);
  assert.equal(land(0, 296), false);
  const s = { ...start(), done: houses.map(h => h.id) };
  const before = structuredClone(s);
  step(s, 1);
  assert.deepEqual(s, before);
});


test("vertical island has a walkable central spawn and two enclosed water holes", () => {
  assert.equal(land(-221, 0), false);
  assert.equal(land(221, 0), false);
  assert.equal(land(0, 0), true);
  assert.ok(free(start().x, start().y));
  for (const y of [-230, 230]) assert.equal(land(0, y), true);
  assert.ok(islandBounds.bottom - islandBounds.top > islandBounds.right - islandBounds.left);
  for (const y of [-140, 140]) {
    assert.equal(free(0, y), false, "players cannot walk into either hole");
    assert.ok(islandDistance(0, y) > islandWidth + 12, "shoreline layers leave visible water");
  }
  // Flood-fill water: the ocean plus exactly two enclosed components.
  const water = new Set();
  for (let y = -340; y <= 340; y += 4)
    for (let x = -220; x <= 220; x += 4)
      if (!land(x, y)) water.add(`${x},${y}`);
  const holes = [];
  while (water.size) {
    const first = water.values().next().value;
    const queue = [first.split(",").map(Number)];
    water.delete(first);
    let ocean = false;
    for (const [x, y] of queue) {
      if (Math.abs(x) === 220 || Math.abs(y) === 340) ocean = true;
      for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
        const key = `${x + dx},${y + dy}`;
        if (water.delete(key)) queue.push([x + dx, y + dy]);
      }
    }
    if (!ocean) holes.push(queue);
  }
  assert.equal(holes.length, 2);
  assert.ok(holes.some(points => points.every(([, y]) => y < 0)));
  assert.ok(holes.some(points => points.every(([, y]) => y > 0)));
});


test("campaign copy links accept tracking parameters but reject unrelated hosts and accounts", () => {
  for (const url of ["https://x.com/MEXC_SouthAsia/status/123?s=46&t=abc", " https://twitter.com/mexc_southasia/status/123/ "])
    assert.equal(campaignPost(url), "https://x.com/MEXC_SouthAsia/status/123");
  for (const url of [null, {}, "https://x.com.evil.test/MEXC_SouthAsia/status/123", "https://x.com/Other/status/123", "javascript:alert(1)", "https://user@x.com/MEXC_SouthAsia/status/123"])
    assert.equal(campaignPost(url), undefined);
});

test("indexed land matches original circles at fractional shoreline and cell boundaries", () => {
  for (const layout of ["vertical", "horizontal"]) {
    const w = getWorld(layout);
    function check(x, y) {
      const expected = w.islandPath.some(p => {
        const dx = x - p.x, dy = y - p.y;
        return dx * dx + dy * dy <= w.islandWidth ** 2;
      });
      assert.equal(w.land(x, y), expected, layout + " at " + x + "," + y);
    }
    for (const p of w.islandPath)
      for (const r of [w.islandWidth - 1e-8, w.islandWidth, w.islandWidth + 1e-8])
        for (let i = 0; i < 16; i++) {
          const angle = i * Math.PI / 8;
          check(p.x + r * Math.cos(angle), p.y + r * Math.sin(angle));
        }
    for (let x = -320; x <= 320; x += 16)
      for (let y = -320; y <= 320; y += 16) check(x, y);
  }
});
