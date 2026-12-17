export const islands = [{ name: "Frostfall Island", x: 0, y: 0 }];
export const worldVersion = "six-houses-placement-v4";
function createWorld(layout) {
  // Keep sprites upright while rotating the terrain and placement coordinates.
  const point = (x, y) => layout === "horizontal" ? { x: y, y: -x } : { x, y };
  // Placement follows the horizontal sketch; portrait turns the positions only.
  const placement = (x, y) => layout === "horizontal" ? { x, y } : { x: -y, y: x };
  const islandPath = Array.from({ length: 192 }, (_, i) => {
    const t = i * Math.PI * 2 / 192;
    return point(110 * Math.sin(2 * t), 230 * Math.sin(t));
  });
  const islandWidth = 65;
  function islandDistance(x, y) {
    let distance = Infinity;
    for (const p of islandPath) {
      const dx = x - p.x, dy = y - p.y;
      distance = Math.min(distance, dx * dx + dy * dy);
    }
    return Math.sqrt(distance);
  }
  const houses = [
    [-145, -105], [-235, 0], [-145, 120],
    [145, -105], [235, 0], [145, 120],
  ].map(([x, y]) => placement(x, y)).map(({ x, y }, i) => ({
    id: i + 1, island: 0, x, y,
    door: [x, y], zone: [x, y + 21], gift: [x, y + 7],
    bounds: [x - 39, y - 41, x + 39, y + 2],
    phase: ((i + 1) * 137) % 300,
  }));
  const trees = [
    [0, 0], [-210, -85], [-210, 100], [210, -85], [210, 100],
  ].map(([x, y]) => placement(x, y)).map(({ x, y }, i) => ({ x, y, large: i === 0, lit: i === 0 }));
  const snowmen = [[-65, -70], [65, 85]].map(([x, y]) => placement(x, y));
  // Include the shoreline, roof smoke, trees and decorations in the camera fit.
  const islandBounds = {
    left: Math.min(...islandPath.map(p => p.x)) - islandWidth - 16,
    right: Math.max(...islandPath.map(p => p.x)) + islandWidth + 16,
    top: Math.min(
      ...islandPath.map(p => p.y - islandWidth - 12),
      ...houses.map(h => h.y - 128),
      ...trees.map(t => t.y - (t.large ? 126 : 72)),
    ),
    bottom: Math.max(
      ...islandPath.map(p => p.y + islandWidth + 32),
      ...houses.map(h => h.zone[1] + 25),
    ),
  };
  function fitIsland(width, height, { top = 0, right = 0, bottom = 0, left = 0 } = {}) {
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
  // Index circles by cell. Only shoreline cells need exact distance checks.
  const size = 16, radiusSquared = islandWidth ** 2;
  const extent = Math.ceil((islandWidth + Math.max(...islandPath.map(
    p => Math.max(Math.abs(p.x), Math.abs(p.y)),
  ))) / size) + 1;
  const stride = extent * 2, cells = new Array(stride * stride);
  const reach = Math.ceil(islandWidth / size);
  for (const p of islandPath) {
    const x = Math.floor(p.x / size), y = Math.floor(p.y / size);
    for (let j = y - reach; j <= y + reach; j++) {
      for (let i = x - reach; i <= x + reach; i++) {
        const index = (j + extent) * stride + i + extent;
        if (cells[index] === true) continue;
        const dx = Math.abs((i + 0.5) * size - p.x);
        const dy = Math.abs((j + 0.5) * size - p.y);
        // If the farthest corner is inside, the whole cell is land.
        if ((dx + size / 2) ** 2 + (dy + size / 2) ** 2 < radiusSquared - 1e-9)
          cells[index] = true;
        else if (Math.max(0, dx - size / 2) ** 2 + Math.max(0, dy - size / 2) ** 2 <= radiusSquared + 1e-9)
          (cells[index] ??= []).push(p);
      }
    }
  }
  function islandAt(x, y) {
    const i = Math.floor(x / size) + extent, j = Math.floor(y / size) + extent;
    if (i < 0 || i >= stride || j < 0 || j >= stride) return -1;
    const cell = cells[j * stride + i];
    if (cell === true) return 0;
    if (!cell) return -1;
    for (const p of cell) {
      const dx = x - p.x, dy = y - p.y;
      if (dx * dx + dy * dy <= radiusSquared) return 0;
    }
    return -1;
  }
  function land(x, y) { return islandAt(x, y) === 0; }
  function free(x, y) {
    if (!land(x, y)) return false;
    for (const { bounds: b } of houses)
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return false;
    for (const p of trees)
      if (Math.abs(x - p.x) < (p.large ? 22 : 10) && Math.abs(y - p.y) < 9) return false;
    return true;
  }
  return { layout, point, houses, trees, snowmen, islandPath, islandWidth, islandDistance, islandBounds, fitIsland, islandAt, land, free };
}
const worlds = { vertical: createWorld("vertical"), horizontal: createWorld("horizontal") };
export const getWorld = (layout = "vertical") => worlds[layout];
export const { houses, trees, islandPath, islandWidth, islandDistance, islandBounds, fitIsland, islandAt, land, free } = worlds.vertical;
export const layoutForViewport = (width, height) => width > 760 && width > height ? "horizontal" : "vertical";
export const start = (seed = 0, layout = "vertical") => ({
  seed,
  layout,
  x: 0,
  y: 32,
  t: 0,
  done: [],
  failed: false,
});
export const near = (s) =>
  getWorld(s.layout).houses.find((h) => Math.hypot(h.x - s.x, h.zone[1] - s.y) <= 17);
export function phase(s, h) {
  const offset = s.seed
    ? (Math.imul(s.seed ^ (s.seed >>> ((h.id % 16) + 1)), h.id * 2654435761) >>>
        0) %
      300
    : 0;
  return (s.t + h.phase + offset) % 300;
}
export function step(s, key) {
  const { houses, free } = getWorld(s.layout);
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
  // ZWJ and ZWNJ are needed for names in scripts such as Sinhala and Persian.
  // Continue rejecting control characters and other invisible formatting.
  const visibleName = name.replace(/[\u200c\u200d]/g, "");
  if (
    visibleName.trim() &&
    [...name].length <= 30 &&
    !/[\p{Cc}\p{Cf}]/u.test(visibleName) &&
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

// X's copy-link action includes tracking parameters; store a stable post URL.
export function campaignPost(value) {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(/^\/MEXC_SouthAsia\/status\/(\d+)\/?$/i);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(url.hostname) || !match) return;
    return "https://x.com/MEXC_SouthAsia/status/" + match[1];
  } catch {}
}
