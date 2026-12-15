export const islands = [
  "Frostfall Village",
  "Snowpine Island",
  "Crystal Creek",
  "Silentwood Village",
  "Northern Star Island",
].map((name, i) => ({
  name,
  x: [0, -460, 460, -460, 460][i],
  y: [0, 360, 360, -360, -360][i],
}));
export const houses = islands.flatMap(({ x, y }, i) =>
  [
    [-108, -62],
    [108, -62],
    [-108, 76],
    [108, 76],
  ].map(([dx, dy], j) => {
    const id = i * 4 + j + 1,
      X = x + dx,
      Y = y + dy;
    return {
      id,
      island: i,
      x: X,
      y: Y,
      door: [X, Y],
      zone: [X, Y + 21],
      gift: [X, Y + 7],
      bounds: [X - 39, Y - 41, X + 39, Y + 2],
      phase: (id * 137) % 300,
    };
  }),
);
export const bridges = islands
  .slice(1)
  .map(({ x, y }) => [Math.sign(x), Math.sign(y)]);
export const trees = islands.flatMap(({ x, y }, i) =>
  [
    [0, 0],
    [-176, -45],
    [176, -45],
    [-182, 9],
    [182, 9],
    [-56, -115],
    [58, -117],
    [-56, 126],
    [56, 126],
  ].map(([u, v], j) => ({ x: x + u, y: y + v, large: !i && !j, lit: !j })),
);
// Island bounding boxes never overlap. Only check objects on the current island.
export function islandAt(x, y) {
  const i = Math.abs(x) <= 211 ? 0 : (y < 0 ? 3 : 1) + (x > 0 ? 1 : 0);
  const p = islands[i],
    u = (x - p.x) / 211,
    v = (y - p.y) / 154;
  return u * u + v * v <= 1 ? i : -1;
}
function onBridge(x, y) {
  const u = Math.abs(x);
  return (
    u >= 125 && u <= 335 && Math.abs(Math.abs(y) - 180 - (u - 230) * 0.65) < 27
  );
}
export function land(x, y) {
  return islandAt(x, y) >= 0 || onBridge(x, y);
}
const perIsland = trees.length / islands.length;
export function free(x, y) {
  const i = islandAt(x, y);
  if (i < 0) return onBridge(x, y);
  for (let j = i * 4; j < i * 4 + 4; j++) {
    const b = houses[j].bounds;
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return false;
  }
  for (let j = i * perIsland; j < (i + 1) * perIsland; j++) {
    const p = trees[j];
    if (Math.abs(x - p.x) < (p.large ? 22 : 10) && Math.abs(y - p.y) < 9)
      return false;
  }
  return true;
}
export const start = (seed = 0) => ({
  seed,
  x: 0,
  y: 51,
  t: 0,
  done: [],
  failed: false,
});
export const near = (s) =>
  houses.find((h) => Math.hypot(h.x - s.x, h.zone[1] - s.y) <= 17);
export function phase(s, h) {
  const offset = s.seed
    ? (Math.imul(s.seed ^ (s.seed >>> ((h.id % 16) + 1)), h.id * 2654435761) >>>
        0) %
      300
    : 0;
  return (s.t + h.phase + offset) % 300;
}
export function step(s, key) {
  if (s.failed || s.done.length === 20) return;
  if (key & 16) {
    const h = near(s);
    if (h && !s.done.includes(h.id)) {
      if (phase(s, h) < 150) {
        s.failed = true;
        s.caughtAt = h.id;
        s.t++;
        return;
      } else s.done.push(h.id);
    }
  }
  let dx = (key & 1) - ((key >> 1) & 1),
    dy = ((key >> 2) & 1) - ((key >> 3) & 1),
    v = dx && dy ? 1.55 : 2.2;
  if (dx && free(s.x + dx * v, s.y)) s.x += dx * v;
  if (dy && free(s.x, s.y + dy * v)) s.y += dy * v;
  s.t++;
}
export function player(name, handle) {
  if (typeof name != "string" || typeof handle != "string") return;
  name = name.trim();
  handle = handle.trim().replace(/^@/, "");
  if (
    name &&
    [...name].length <= 30 &&
    !/[\p{Cc}\p{Cf}]/u.test(name) &&
    /^[a-zA-Z0-9_]{1,15}$/.test(handle)
  )
    return { name, handle: handle.toLowerCase() };
}

// Limit replay work per Worker invocation while allowing long stationary waits.
export const replayFrames = 2000,
  replayPairs = 1024;
export function* replayChunks(log) {
  let batch = [],
    work = 0;
  for (const [key, total] of log) {
    let left = total;
    while (left > 0) {
      const n = key ? Math.min(left, replayFrames - work) : left;
      batch.push([key, n]);
      left -= n;
      if (key) work += n;
      if (work === replayFrames || batch.length === replayPairs) {
        yield batch;
        batch = [];
        work = 0;
      }
    }
  }
  if (batch.length) yield batch;
}
