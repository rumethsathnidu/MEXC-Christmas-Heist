export const islands = [{ name: "Frostfall Island", x: 0, y: 0 }];
export const worldVersion = "six-houses-v1";
// A thick figure-eight ribbon: shared by terrain drawing and collision checks.
export const islandPath = Array.from({ length: 192 }, (_, i) => {
  const t = i * Math.PI * 2 / 192;
  return { x: 155 * Math.sin(t), y: 75 * Math.sin(2 * t) };
});
export const islandWidth = 65;
export function islandDistance(x, y) {
  let distance = Infinity;
  for (const p of islandPath) {
    const dx = x - p.x, dy = y - p.y;
    distance = Math.min(distance, dx * dx + dy * dy);
  }
  return Math.sqrt(distance);
}
export const houses = [
  [-125, -40], [0, -40], [125, -40],
  [-125, 65], [0, 55], [125, 65],
].map(([x, y], i) => ({
  id: i + 1, island: 0, x, y,
  door: [x, y], zone: [x, y + 21], gift: [x, y + 7],
  bounds: [x - 39, y - 41, x + 39, y + 2],
  phase: ((i + 1) * 137) % 300,
}));
export const trees = [
  [-190, 5], [190, 0], [-65, -100], [65, -100],
  [-65, 115], [65, 115],
].map(([x, y], i) => ({ x, y, large: i === 0, lit: i === 0 }));
// Include the shoreline, roof smoke, trees and decorations in the camera fit.
export const islandBounds = {
  left: Math.min(...islandPath.map(p => p.x)) - islandWidth - 16,
  right: Math.max(...islandPath.map(p => p.x)) + islandWidth + 16,
  top: Math.min(
    ...islandPath.map(p => p.y - islandWidth - 12),
    ...houses.map(h => h.y - 128),
    ...trees.map(t => t.y - (t.large ? 126 : 72)),
  ),
  bottom: Math.max(...islandPath.map(p => p.y)) + islandWidth + 32,
};
export function fitIsland(width, height, { top = 0, right = 0, bottom = 0, left = 0 } = {}) {
  const b = islandBounds;
  // A very short resized window must still leave space for the world itself.
  const horizontal = Math.min(1, width * 0.8 / Math.max(1, left + right));
  const vertical = Math.min(1, height * 0.8 / Math.max(1, top + bottom));
  left *= horizontal;
  right *= horizontal;
  top *= vertical;
  bottom *= vertical;
  const zoom = Math.min(
    Math.max(1, width - left - right) / (b.right - b.left),
    Math.max(1, height - top - bottom) / (b.bottom - b.top),
  );
  return {
    zoom,
    x: (b.left + b.right) / 2 + (right - left) / (2 * zoom),
    y: (b.top + b.bottom) / 2 + (bottom - top) / (2 * zoom),
  };
}
export function islandAt(x, y) {
  // Membership needs only one nearby sample, not the full nearest-point scan.
  const radiusSquared = islandWidth * islandWidth;
  for (const p of islandPath) {
    const dx = x - p.x, dy = y - p.y;
    if (dx * dx + dy * dy <= radiusSquared) return 0;
  }
  return -1;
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
  y: 0,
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
