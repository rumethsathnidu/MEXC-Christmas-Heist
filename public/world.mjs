export const islands = [{ name: "Frostfall Island", x: 0, y: 0 }];
export const islandRadius = { x: 340, y: 265 };
export const houses = [
  [-150, -142], [0, -166], [150, -142],
  [-220, -12], [220, -12],
  [-150, 138], [0, 164], [150, 138],
].map(([x, y], i) => ({
  id: i + 1, island: 0, x, y,
  door: [x, y], zone: [x, y + 21], gift: [x, y + 7],
  bounds: [x - 39, y - 41, x + 39, y + 2],
  phase: ((i + 1) * 137) % 300,
}));
export const trees = [
  [0, 0], [-264, -90], [264, -90], [-285, 32], [285, 32],
  [-222, 128], [222, 128], [-82, -202], [82, -202],
  [-82, 215], [82, 215], [-104, 8], [104, 8],
].map(([x, y], i) => ({ x, y, large: i === 0, lit: i === 0 }));
export function islandAt(x, y) {
  return (x / islandRadius.x) ** 2 + (y / islandRadius.y) ** 2 <= 1 ? 0 : -1;
}
export function land(x, y) { return islandAt(x, y) === 0; }
export function free(x, y) {
  if (!land(x, y)) return false;
  for (const { bounds: b } of houses)
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return false;
  for (const p of trees)
    if (Math.abs(x - p.x) < (p.large ? 22 : 10) && Math.abs(y - p.y) < 9) return false;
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
  if (s.failed || s.done.length === houses.length) return;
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
