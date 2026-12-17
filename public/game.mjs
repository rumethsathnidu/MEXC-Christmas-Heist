import {
  getWorld,
  campaignPost,
  layoutForViewport,
  worldVersion,
  islands,
  start,
  step,
  near,
  phase,
  player,
  replayChunks,
} from "./world.mjs";
let village = getWorld();
const $ = (id) => document.getElementById(id),
  canvas = $("scene"),
  menu = $("menu"),
  hud = $("hud"),
  sound = $("sound"),
  art = {};
let ctx = canvas.getContext("2d"),
  W,
  H,
  now = 0,
  state = "loading",
  s = start(),
  camX = 0,
  camY = 0,
  dir = 1,
  moving = false,
  joy = 0,
  action = false,
  keys = new Set(),
  clock = 0,
  countdownBeat = -1,
  last = 0,
  acc = 0,
  log = [],
  submission,
  token,
  profile,
  number,
  flash = -100,
  config = { active: false },
  music,
  audio,
  masterGain,
  muted = true;
const names = [
  "santa",
  "north",
  "south",
  "moon",
  "dusk",
  "tree",
  "pine",
  "lights",
  "CHRISTMAS",
  "HEIST",
  "mexc-logo-mark-white-dark",
  "mexc-logo-horizontal-white-dark",
  ...Array.from({ length: 5 }, (_, i) => "cabin" + i),
];
const loading = $("loading");
let loadedImages = 0;
const source = (n) => globalThis.heistArt?.[n] ?? "art/" + n + ".png";
async function init() {
  const settings = globalThis.heistArt
    ? Promise.resolve({ active: false, details: globalThis.heistCampaign })
    : fetch("/config", { signal: AbortSignal.timeout(12000) }).then((r) => {
        if (!r.ok) throw Error("Configuration unavailable");
        return r.json();
      });
  const [loaded] = await Promise.all([
    settings,
    ...names.map(async (n) => {
      const img = new Image();
      img.src = source(n);
      await img.decode();
      art[n] = img;
      const progress = Math.round(++loadedImages / names.length * 100);
      loading.setAttribute("aria-valuenow", progress);
      loading.firstElementChild.style.width = progress + "%";
    }),
  ]);
  if (!loaded?.details || typeof loaded.active !== "boolean")
    throw Error("Incomplete configuration");
  config = loaded;
  ground = terrain();
  loading.hidden = true;
  previewDetails();
  if (!restoreResult()) home();
  requestAnimationFrame(frame);
}
function box(x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
function draw(
  n,
  x,
  y,
  w = art[n].width / 3,
  h = Math.round((w * art[n].height) / art[n].width),
) {
  ctx.drawImage(art[n], Math.round(x - w / 2), Math.round(y - h), w, h);
}
function oval(x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, 7);
  ctx.fill();
}
function glow(x, y, r, c) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c);
  g.addColorStop(1, "transparent");
  box(x - r, y - r, r * 2, r * 2, g);
}
function gift(x, y, c = "#2663e0") {
  box(x - 7, y - 11, 14, 11, "#182050");
  box(x - 6, y - 10, 12, 9, c);
  box(x - 7, y - 11, 14, 3, c);
  box(x - 1, y - 11, 3, 10, "#ffefab");
  box(x - 4, y - 13, 3, 2, "#ffd663");
  box(x + 2, y - 13, 3, 2, "#ffd663");
}
function lamp(x, y) {
  box(x - 3, y - 3, 7, 4, "#1d2750");
  box(x - 1, y - 30, 3, 30, "#142142");
  box(x - 5, y - 36, 11, 12, "#101532");
  box(x - 4, y - 35, 9, 9, "#ffb34b");
  box(x - 2, y - 35, 5, 8, "#fff6ac");
  box(x - 6, y - 38, 13, 3, "#c2f3ff");
  box(x - 3, y - 40, 7, 2, "white");
  glow(x, y - 30, 33, "#ffb539aa");
}
function cabin(x, y, type, on) {
  oval(x, y - 1, 48, 6, "#304e9988");
  draw("cabin" + type, x, y);
  if (on) {
    draw("lights", x, y);
    for (const [u, v] of [
      [-23, -22],
      [23, -22],
      [0, -48],
    ])
      glow(x + u, y + v, 24, "#ff932575");
    glow(x, y, 28, "#ffc44566");
  }
  // Snow-capped doorstep, stacked firewood and a tiny brass mailbox.
  box(x - 10, y - 2, 20, 5, "#526785");
  box(x - 9, y - 2, 18, 1, "#f0fbff");
  for (const [u, v] of [[-38, -3], [-32, -3], [-35, -7]]) {
    box(x + u, y + v, 5, 4, "#58364b");
    box(x + u + 1, y + v, 3, 3, "#c78b65");
    box(x + u + 2, y + v + 1, 1, 1, "#835246");
  }
  box(x - 39, y - 9, 13, 2, "#e5f8ff");
  box(x + 43, y - 10, 2, 12, "#60475c");
  box(x + 40, y - 14, 8, 6, "#315578");
  box(x + 40, y - 15, 8, 2, "#e5f8ff");
  box(x + 42, y - 11, 4, 1, "#efc57d");
  if (ctx.canvas !== backdrop) smoke(x, y);
}
function smoke(x, y) {
  for (let i = 0; i < 6; i++) {
    const t = (i * 7 + now / 130) % 42;
    box(
      x + 19 + Math.sin(t * 0.2) * 3 + t * 0.2,
      y - 78 - t,
      4 + t * 0.15,
      4,
      "rgba(210,238,255," + (0.28 - t / 155) + ")",
    );
  }
}
function santa(x, y, w, d = 1, walk = false) {
  const bounce = walk
    ? Math.abs(Math.sin(now / 95)) * 3
    : Math.sin(now / 440) * 0.8;
  oval(x, y, w * 0.48, w * 0.1, "#1d327777");
  ctx.save();
  ctx.translate(Math.round(x * 4) / 4, Math.round((y - bounce) * 4) / 4);
  ctx.scale(d < 0 ? -1 : 1, 1);
  if (walk) ctx.rotate(0.055 * Math.sin(now / 95));
  if (d === 2 || d === 0) draw(d === 2 ? "north" : "south", 0, 0, w + 2);
  else draw("santa", 0, 0, w);
  ctx.restore();
}
let backdrop;
function welcome() {
  if (
    !backdrop ||
    backdrop.width !== canvas.width ||
    backdrop.height !== canvas.height
  ) {
    backdrop = document.createElement("canvas");
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const live = ctx;
    ctx = backdrop.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.scale(canvas.width / W, canvas.height / H);
    paintVillage();
    ctx = live;
  }
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(backdrop, 0, 0);
  ctx.restore();
  for (const sign of [-1, 1])
    smoke(W / 2 + sign * Math.max(69, W * 0.32), H * 0.778);
  santa(W / 2, H * 0.776, Math.round(H * 0.171));
}
function paintVillage() {
  const width = Math.max(W, (H * 512) / 288);
  draw("dusk", W / 2, H, width, H);
  const mx = W * (W < 370 ? 0.9 : 0.85),
    my = H * (W < 225 ? 0.397 : W < 370 ? 0.23 : 0.225);
  glow(mx, my, H * 0.26, "#65cfffaa");
  draw("moon", mx, my + H * 0.07, Math.min(H * 0.15, W * 0.115));
  for (const sign of [-1, 1]) {
    const x = W / 2 + sign * Math.max(69, W * 0.32),
      y = H * 0.778;
    for (let i = 0; i < 6; i++)
      draw(
        i === 2 ? "tree" : "pine",
        x + sign * (38 + i * 27),
        y + 4,
        64 + ((i * 17) % 61),
      );
    if (W > 286) draw("pine", x - sign * 48, y - 7, 54);
    cabin(x, y, sign === 1 ? 1 : 0, true);
    draw("tree", x + sign * 59, y + 14, 78);
    if (W > 286) lamp(x - sign * 49, y + 18);
    for (let i = 0; i < 8; i++)
      draw(
        "pine",
        W / 2 + sign * (Math.max(78, W * 0.415) + i * 26),
        H + 19 + (i % 2) * 6,
        68 + (i % 3) * 21,
      );
  }
  const y = H * 0.776;
  gift(W / 2 - 35, y, "#bc3154");
  gift(W / 2 + 34, y);
  gift(W / 2 + 45, y + 3, "#dc4759");
}
let seed = 29;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const flakes = Array.from({ length: 175 }, () => [rnd(), rnd(), rnd()]);
function weather() {
  for (const [x, y, k] of flakes)
    box(
      (W * x + Math.sin(now / 1350 + x * 12) * 6 + W) % W,
      (y * H + now * 0.013 * (k + 0.55)) % H,
      k > 0.91 ? 2 : 1,
      k > 0.91 ? 2 : 1,
      k > 0.6 ? "#ffffffcb" : "#b4ddff80",
    );
}
const terrainScale = innerWidth >= 800 ? 2 : 1;
function terrain() {
  const bg = document.createElement("canvas");
  bg.width = 1500 * terrainScale;
  bg.height = 1200 * terrainScale;
  const prev = ctx;
  ctx = bg.getContext("2d");
  ctx.scale(terrainScale, terrainScale);
  ctx.translate(750, 600);
  box(-750, -600, 1500, 1200, "#0b3167");
  for (let i = 0; i < 22500; i++)
    box(
      rnd() * 1500 - 750,
      rnd() * 1200 - 600,
      rnd() * 11 + 1,
      1,
      i % 3 ? "#144379" : "#23558e",
    );
  // Rasterize the same ribbon used for movement.
  const pixels = [];
  for (let y = Math.floor(village.islandBounds.top); y <= village.islandBounds.bottom; y += 2)
    for (let x = Math.floor(village.islandBounds.left); x <= village.islandBounds.right; x += 2)
      pixels.push({ x, y, distance: village.islandDistance(x, y) });
  for (const [offset, extra, color] of [
    [18, 12, "#16375d"], [12, 10, "#32629c"], [7, 8, "#5c9aca"],
    [3, 6, "#a5e6ee"], [0, 3, "#f0ffff"], [0, 0, "#c0dff1"],
  ]) {
    for (const p of pixels)
      if (p.distance <= village.islandWidth + extra) box(p.x, p.y + offset, 2, 2, color);
  }
  for (let i = 0; i < 10000; i++) {
    const x = Math.floor(village.islandBounds.left + rnd() * (village.islandBounds.right - village.islandBounds.left));
    const y = Math.floor(village.islandBounds.top + rnd() * (village.islandBounds.bottom - village.islandBounds.top));
    if (village.islandDistance(x, y) < village.islandWidth - 4)
      box(x, y, i % 5 ? 2 : 4, 1, i % 3 ? "#d8edf7" : "#a7cde5");
  }
  // Follow the island's curved centerline.
  for (const p of pixels) {
    if (p.distance < 13) box(p.x, p.y, 2, 2, "#9bbad4");
    if (p.distance < 10) box(p.x, p.y, 2, 2, "#c5d5df");
  }
  for (const p of village.islandPath) {
    box(p.x - 3, p.y, 6, 2, "#a9bfce");
    box(p.x - 3, p.y, 5, 1, "#e9f2f4");
  }
  for (const h of village.houses) {
    for (let y = h.y + 3; y < h.zone[1] + 10; y += 4) {
      box(h.x - 10, y, 20, 4, "#c5d5df");
      box(h.x - 8, y, 6, 1, "#e9f2f4");
      box(h.x + 2, y + 2, 6, 1, "#a9bfce");
    }
  }
  for (const p of pixels) {
    if (p.distance > 62 && p.distance < 64 && rnd() > 0.92)
      box(p.x, p.y + 7, 2, 4 + Math.floor(rnd() * 5), "#c8f6ff");
  }
  ctx = prev;
  return bg;
}
let ground;
function prop(x, y, n) {
  if (n === 0) return lamp(x, y);
  if (n === 1) {
    oval(x, y, 10, 3, "#5979bc");
    oval(x, y - 8, 9, 9, "white");
    oval(x, y - 20, 7, 7, "#dfedff");
    box(x - 6, y - 31, 12, 7, "#1b2852");
    box(x - 9, y - 26, 18, 3, "#1b2852");
    box(x - 3, y - 21, 2, 2, "black");
    box(x + 3, y - 21, 2, 2, "black");
    box(x, y - 18, 6, 2, "orange");
    box(x - 7, y - 14, 14, 3, "#e54258");
  }
  if (n === 2) {
    for (let j = -20; j <= 20; j += 8) {
      box(x + j, y - 14, 5, 14, "#714356");
      box(x + j, y - 16, 5, 4, "white");
    }
    box(x - 21, y - 9, 47, 4, "#92554a");
  }
  if (n === 3) {
    box(x - 13, y - 12, 27, 10, "#7c4150");
    box(x - 14, y - 14, 28, 4, "white");
    box(x - 15, y - 5, 31, 3, "#c98350");
    for (let j of [-12, 10]) box(x + j, y - 3, 3, 4, "#342347");
  }
  if (n === 4) {
    box(x - 2, y - 20, 4, 20, "#53304c");
    box(x - 12, y - 21, 24, 11, "#94474a");
    box(x - 12, y - 23, 24, 3, "white");
    box(x - 6, y - 16, 12, 2, "white");
    box(x + 3, y - 18, 2, 6, "white");
  }
  if (n === 5) {
    oval(x, y, 8, 5, "#4d6ea9");
    oval(x, y - 3, 7, 4, "#e3faff");
  }
}
function makeObjects() {
  return [
    ...village.houses.map((h) => ({
      ...h,
      paint: () => cabin(h.x, h.y, h.id % 5, phase(s, h) < 150),
    })),
    ...village.trees.map((t) => ({
      ...t,
      paint: () => {
        draw(t.lit ? "tree" : "pine", t.x, t.y, t.large ? 76 : 48);
        if (t.lit) {
          glow(t.x, t.y - (t.large ? 100 : 62), 22, "#3f97ff");
          draw("mexc-logo-mark-white-dark", t.x, t.y - (t.large ? 94 : 58), 18);
          gift(t.x - 12, t.y + 3);
          gift(t.x + 9, t.y + 1, "#e73c55");
        }
      },
    })),
    ...village.snowmen.map(({ x, y }) => ({
      x, y,
      paint: () => prop(x, y, 1),
    })),
    ...village.houses.map(h => ({
      x: h.x + 30, y: h.y + 24,
      paint: () => prop(h.x + 30, h.y + 24, 0),
    })),
  ];
}
let objects = makeObjects();
// Reuse numbered circles across light cycles and camera movements.
const markers = new Map();
function marker(id, on) {
  const key = id * 2 + Number(on);
  if (!markers.has(key)) {
    const surface = document.createElement("canvas");
    surface.width = surface.height = 200;
    const live = ctx;
    ctx = surface.getContext("2d");
    ctx.scale(4, 4);
    const c = on ? "#d72c49" : "#007e64";
    glow(25, 25, 25, c + "77");
    oval(25, 25, 18, 11, c);
    oval(25, 25, 16, 9, "#f6ffff");
    oval(25, 25, 15, 8, c);
    ctx.font = "600 10px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "white";
    ctx.fillText(String(id).padStart(2, "0"), 25, 25);
    ctx = live;
    markers.set(key, surface);
  }
  return markers.get(key);
}
function world() {
  ctx.save();
  ctx.translate(
    Math.round((W / 2 - camX) * density) / density,
    Math.round((H / 2 - camY) * density) / density,
  );
  const gx = Math.max(0, Math.floor(750 + camX - W / 2) - 1),
    gy = Math.max(0, Math.floor(600 + camY - H / 2) - 1);
  const gw = Math.min(1500 - gx, W + 3),
    gh = Math.min(1200 - gy, H + 3);
  ctx.drawImage(
    ground,
    gx * terrainScale,
    gy * terrainScale,
    gw * terrainScale,
    gh * terrainScale,
    gx - 750,
    gy - 600,
    gw,
    gh,
  );
  for (let i = 0; i < 48; i++) {
    let x = camX - W / 2 + ((i * 373) % W),
      y = camY - H / 2 + ((i * 79) % H);
    if (Math.sin(now / 400 + i * 17) > 0.96) box(x, y, 3, 1, "white");
  }
  for (const h of village.houses) {
    const [x, y] = h.zone;
    if (Math.abs(x - camX) > W / 2 + 26 || Math.abs(y - camY) > H / 2 + 26)
      continue;
    if (s.done.includes(h.id)) continue;
    ctx.drawImage(marker(h.id, phase(s, h) < 150), x - 25, y - 25, 50, 50);
  }
  const list = objects.filter(
    (o) =>
      Math.abs(o.x - camX) < W / 2 + 55 && Math.abs(o.y - camY) < H / 2 + 110,
  );
  list.push({
    y: s.y,
    paint: () =>
      santa(
        s.x,
        s.y -
          (state === "won"
            ? Math.abs(Math.sin(now / 100)) * 11
            : state === "caught"
              ? 6
              : 0),
        (canvas.clientWidth || innerWidth) <= 760 ? 40 : 30,
        state === "won" || state === "caught" ? 1 : dir,
        moving,
      ),
  });
  for (const o of list.sort((a, b) => a.y - b.y)) o.paint();
  for (const id of s.done) {
    const [x, y] = village.houses[id - 1].gift;
    if (s.t - flash < 24 && id === s.done.at(-1)) {
      const t = (s.t - flash) / 24;
      gift(
        x + (s.x - x) * (1 - t),
        y + (s.y - y) * (1 - t) - 30 * Math.sin(t * Math.PI),
      );
    } else gift(x, y);
  }
  ctx.restore();
}
function tone(f, d = 0.35, delay = 0, v = 0.06) {
  if (muted || !audio || audio.state !== "running") return;
  const o = audio.createOscillator(),
    g = audio.createGain(),
    t = audio.currentTime + delay;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(masterGain);
  o.start(t);
  o.stop(t + d);
}
function icon() {
  sound.ariaPressed = String(!muted);
  sound.setAttribute("aria-label", muted ? "Turn sound on" :
    audio?.state === "running" ? "Turn sound off" : "Resume sound");
  const markup =
    '<svg width="24" height="24" viewBox="0 0 24 24"><path fill="white" d="M2 9h5l6-5v16l-6-5H2Z"/><path stroke="white" stroke-width="2" fill="none" d="' +
    (muted ? "M16 9l6 6m0-6-6 6" : "M16 8q4 4 0 8m3-11q7 7 0 14") +
    '"/></svg>';
  // Do not replace the tapped SVG while Safari dispatches the ensuing click.
  if (sound.innerHTML !== markup) sound.innerHTML = markup;
}
icon();
let note = 0;
function audioSession(type) {
  // Safari can route Web Audio as ambient sound, which follows Silent Mode.
  // Declare this soundtrack as media playback on browsers supporting the API.
  try {
    const session = globalThis.navigator?.audioSession;
    if (session && session.type !== type) session.type = type;
  } catch {}
}
function resumeAudio(gesture = false) {
  if (muted || !audio || document.hidden) return;
  audioSession("playback");
  if (audio.state === "running") return;
  // Call resume synchronously inside the tap/key event for mobile autoplay rules.
  try {
    audio.resume().then(icon, icon);
    if (gesture) {
      // Start a source in the gesture too; do not wait for resume's promise.
      const unlock = audio.createBufferSource();
      unlock.buffer = audio.createBuffer(1, 1, audio.sampleRate);
      unlock.connect(masterGain);
      unlock.onended = () => unlock.disconnect();
      unlock.start();
    }
  } catch {
    icon();
  }
}
function unlockAudio(e) {
  if (!e.target?.closest?.("#sound")) resumeAudio(true);
}
// Native touchend covers Safari's touch activation, including prevented clicks.
for (const event of ["pointerup", "touchend", "click"])
  addEventListener(event, unlockAudio, { capture: true, passive: true });
sound.onclick = (event) => {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) {
    sound.hidden = true;
    return;
  }
  if (!audio) {
    audio = new Audio();
    audio.onstatechange = icon;
    masterGain = audio.createGain();
    masterGain.connect(audio.destination);
  }
  if (!muted && audio.state !== "running") {
    resumeAudio(Boolean(event));
    return;
  }
  muted = !muted;
  masterGain.gain.setValueAtTime(muted ? 0 : 1, audio.currentTime);
  if (!muted) resumeAudio(Boolean(event));
  else audioSession("auto");
  icon();
  clearInterval(music);
  if (!muted) {
    tone(880);
    music = setInterval(() => {
      if (muted || document.hidden || audio.state !== "running") return;
      const n = [
        0, 7, 12, 14, 16, 12, 7, 4, -3, 4, 9, 12, 14, 9, 4, 0, -5, 2, 7, 11, 12,
        7, 2, -1, -7, 0, 5, 9, 7, 5, 4, 2,
      ][note++ % 32];
      tone(261.63 * 2 ** (n / 12), 1.25, 0, 0.025);
      if (note % 4 === 1) tone(130.81 * 2 ** (n / 12), 2, 0, 0.035);
    }, 385);
  }
};
function panel(html) {
  menu.hidden = false;
  hud.hidden = true;
  document.querySelector("header img").hidden = false;
  menu.innerHTML = '<section class="panel">' + html + "</section>";
}
function home() {
  clear();
  log = [];
  token = undefined;
  submission = undefined;
  confirmed = [false, false];
  profile = null;
  state = "home";
  hud.hidden = true;
  menu.hidden = false;
  document.querySelector("header img").hidden = false;
  menu.innerHTML =
    '<div class="home" aria-label="MEXC Christmas Heist"><img src="' +
    source("CHRISTMAS") +
    '" alt="Christmas"><img class="gold" src="' +
    source("HEIST") +
    '" alt="Heist"><p>' + village.houses.length + ' houses. One island. ' + village.houses.length + ' gifts.<span>Don’t get caught.</span></p></div><button class="primary" id="accept">Accept the mission</button>';
  $("accept").onclick = () => campaign();
}
const fields = {
  title: "Campaign name",
  prize: "Prize pool",
  split: "Prize breakdown",
  dates: "Campaign dates",
  deadline: "Entry deadline and time zone",
  draw: "Winner announcement",
  rules: "Eligibility and draw rules",
  post: "X post URL",
};
const storageKey = "mexc-heist-preview-v1";
let originalDetails, details;
function validPost(url) {
  return !!campaignPost(url);
}
function previewDetails() {
  originalDetails = config.details;
  details = { ...originalDetails };
  if (!config.active) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.base === JSON.stringify(originalDetails)) {
        for (const key of Object.keys(fields))
          if (typeof saved.values[key] === "string")
            details[key] = saved.values[key];
      }
    } catch {}
  }
}
let confirmed = [false, false];
function campaign(message = "") {
  state = "campaign";
  const post = config.active ? config.post : details.post;
  const arrow =
    '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 16 16 4M5 4h11v11"/></svg>';
  panel(`<h1>Join the heist</h1>
 <p class="gateNote">Complete both steps on X, then tick each box to confirm.</p>
 <form id="gate">
 <div class="task"><a id="accountLink" target="_blank" rel="noopener noreferrer" href="https://x.com/MEXC_SouthAsia"><span>01</span><strong>Follow<small>@MEXC_SouthAsia</small></strong>${arrow}</a><label><input type="checkbox" id="follow" aria-label="I follow MEXC South Asia on X" required></label></div>
 <div class="task"><a id="postLink" target="_blank" rel="noopener noreferrer"><span>02</span><strong>Like and repost<small>Campaign post</small></strong>${arrow}</a><label><input type="checkbox" id="repost" aria-label="I liked and reposted the campaign post" required></label></div>
 <button class="primary" id="next" disabled>${config.active ? "Continue" : "Enter game"}</button>
 </form>
 ${config.active ? "<small>Organizers verify eligibility before the draw.</small>" : ""}
 <small id="notice" role="status" hidden></small><button id="back">Back</button>`);
  if (validPost(post)) $("postLink").href = campaignPost(post);
  else {
    $("postLink").textContent = "Campaign post unavailable";
    $("repost").disabled = true;
    confirmed[1] = false;
  }
  if (message) {
    $("notice").hidden = false;
    $("notice").textContent = message;
  }
  $("follow").checked = confirmed[0];
  $("repost").checked = confirmed[1];
  function update() {
    confirmed = [$("follow").checked, $("repost").checked && validPost(post)];
    $("next").disabled = !confirmed.every(Boolean);
  }
  update();
  $("gate").onchange = update;
  $("gate").onsubmit = (e) => {
    e.preventDefault();
    update();
    if ($("next").disabled) return;
    tone(660);
    if (config.active) register();
    else {
      profile = null;
      guide();
    }
  };
  $("back").onclick = home;
}
function editCampaign() {
  if (config.active) return;
  state = "editor";
  panel(`<h1>Edit demo details</h1><small>Changes apply to this browser only. Export the settings to update the project. These controls cannot open the official campaign.</small>
 <form id="settings">${Object.entries(fields)
   .map(
     ([key, label]) =>
       `<label>${label}${key === "rules" ? '<textarea rows="4" required maxlength="750" id="field-' + key + '"></textarea>' : '<input id="field-' + key + '" maxlength="180" ' + (key === "post" ? 'type="url" required' : "required") + ">"}</label>`,
   )
   .join("")}
 <p id="problem" role="status" class="error"></p>
 <button class="primary">Save preview</button>
 <div class="actions"><button type="button" id="export">Export JSON</button><button type="button" id="reset">Reset fields</button></div></form>
 <button id="back">Cancel</button>`);
  const populate = (data) => {
    for (const k of Object.keys(fields)) $("field-" + k).value = data[k] || "";
  };
  populate(details);
  function readFields() {
    const next = {};
    for (const [k, label] of Object.entries(fields)) {
      const input = $("field-" + k);
      next[k] = k === "post" ? (campaignPost(input.value) || "") : input.value.trim();
      if (k === "post" ? !validPost(next[k]) : !next[k]) {
        $("problem").textContent =
          k === "post"
            ? "Use a post from https://x.com/MEXC_SouthAsia/status/ followed by its numeric ID."
            : "Enter " + label.toLowerCase() + ".";
        input.focus();
        return;
      }
    }
    return next;
  }
  $("settings").onsubmit = (e) => {
    e.preventDefault();
    const next = readFields();
    if (!next) return;
    if (details.post !== next.post) confirmed[1] = false;
    details = next;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          base: JSON.stringify(originalDetails),
          values: details,
        }),
      );
    } catch {
      campaign(
        "Saved for this session only. Export JSON to keep your changes.",
      );
      return;
    }
    campaign("Preview saved in this browser.");
  };
  $("export").onclick = () => {
    const next = readFields();
    if (!next) return;
    const a = document.createElement("a");
    a.download = "campaign.json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(next, null, 2)], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  $("reset").onclick = () => populate(originalDetails);
  $("back").onclick = () => campaign();
}
function register() {
  if (!config.active || !confirmed.every(Boolean)) return campaign();
  state = "register";
  panel(`<h1>Player details</h1><form id="entry">
 <label>Display name<input id="name" placeholder="Your name" autocomplete="off" required></label>
 <label>X username<input id="handle" placeholder="@username" maxlength="16" autocapitalize="none" required></label>
 <small>Your run expires after one hour. Completed entries save your name and X handle for organizer review.</small>
 <p id="validation" class="error"></p><button class="primary" disabled id="next">Enter game</button></form>
 <button id="back">Back</button>`);
  $("back").onclick = () => campaign();
  $("name").value = profile?.name || "";
  $("handle").value = profile ? "@" + profile.handle : "";
  const valid = () => {
    const p = player($("name").value, $("handle").value);
    $("next").disabled = !p;
    $("validation").textContent =
      !p && ($("name").value || $("handle").value)
        ? "Enter a name up to 30 characters and an X handle of 1–15 letters, numbers or underscores."
        : "";
    return p;
  };
  valid();
  $("entry").oninput = valid;
  $("entry").onsubmit = (e) => {
    e.preventDefault();
    const p = valid();
    if (p) {
      profile = p;
      guide();
    }
  };
}
function guide() {
  state = "guide";
  panel(`<h1>Your secret mission</h1><p>Explore one snowy island and leave a gift at each of its ${village.houses.length} houses.</p>
 <canvas class="demo" id="example" width="768" height="366"></canvas>
 <p>Stand in the numbered circle. Wait for dark windows and a green ring, then press E or tap GIFT.</p>
 <p>Deliver on red and you’ll start over.</p>
 <small>Move with WASD, arrow keys or the touch stick. Open MAP to find remaining houses.</small>
 <p>${config.active ? "Complete the mission to unlock your lucky number." : "Demo run · Earn a sample lucky number."}</p>
 <div class="error" id="error"></div><button id="start" class="primary">Start the heist</button><br><button id="back">Back</button>`);
  $("start").onclick = begin;
  $("back").onclick = profile ? register : () => campaign();
}
function demo() {
  const prev = ctx;
  ctx = $("example").getContext("2d");
  ctx.setTransform(3, 0, 0, 3, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 256, 122);
  for (let i = 0; i < 2; i++) {
    const x = 64 + i * 128,
      t = (now % 3000) / 3000;
    cabin(x, 81, i, !i);
    oval(x, 97, 20, 8, i ? "#00ab83" : "#ec3550");
    santa(x - 36 * Math.max(0, 1 - 2 * t), 98, 19, 1, t < 0.5);
    if (t > 0.55) {
      if (i) gift(x, 86);
      else {
        ctx.fillStyle = "red";
        ctx.font = "bold 24px monospace";
        ctx.fillText("!", x + 12, 81);
      }
    }
    ctx.textAlign = "center";
    ctx.fillStyle = i ? "#78ffd6" : "#ff8680";
    ctx.font = "bold 11px monospace";
    ctx.fillText(i ? "OFF · DELIVER" : "ON · CAUGHT", x, 119);
  }
  ctx = prev;
}
async function api(path, body) {
  let res, obj;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    obj = await res.json();
  } catch {
    throw Error("Connection interrupted. Please retry.");
  }
  if (!res.ok)
    throw Object.assign(Error(obj.error || "Could not verify this run."), {
      status: res.status,
    });
  return obj;
}
function clear() {
  keys.clear();
  joy = 0;
  action = false;
  moving = false;
  if (stickPointer !== null && pad.hasPointerCapture(stickPointer))
    pad.releasePointerCapture(stickPointer);
  stickPointer = null;
  $("pad").firstElementChild.style.transform = "";
}
function playUI() {
  menu.hidden = true;
  hud.hidden = false;
  document.querySelector("header img").hidden = true;
}
async function begin() {
  const button = $("start");
  if (button.disabled) return;
  button.disabled = true;
  try {
    let seed = 0;
    const layout = layoutForViewport(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
    if (config.active) {
      const run = await api("/start", {
        ...profile,
        version: worldVersion,
        layout,
        follow: confirmed[0],
        repost: confirmed[1],
      });
      if (!button.isConnected) return;
      if (!run.token || !Number.isInteger(run.seed))
        throw Error("Please reload the game and try again.");
      token = run.token;
      seed = run.seed;
    }
    if (!button.isConnected) return;
    log = [];
    submission = undefined;
    clear();
    s = start(seed, layout);
    if (village.layout !== layout) {
      village = getWorld(layout);
      ground = terrain();
      objects = makeObjects();
    }
    fittedView = undefined;
    dir = 1;
    flash = -100;
    camX = 0;
    camY = s.y;
    clock = performance.now();
    countdownBeat = -1;
    state = "count";
    playUI();
    // A start request can finish after the player switches away from the tab.
    if (document.hidden) mapView();
  } catch (e) {
    if (button.isConnected) {
      $("error").textContent = e.message;
      button.disabled = false;
    }
  }
}
let resumeState = "play", pausedCountdown = 0;
function mapView() {
  if (state === "map") {
    clear();
    acc = 0;
    last = performance.now();
    state = resumeState;
    if (state === "count") clock = last - pausedCountdown;
    playUI();
    return;
  }
  if (state !== "play" && state !== "count") return;
  resumeState = state;
  pausedCountdown = Math.max(0, performance.now() - clock);
  state = "map";
  clear();
  panel(
    '<h2>Village map</h2><canvas class="demo" id="atlas" width="1050" height="840"></canvas><p>Gold dots mark remaining gifts. You’re the white dot.</p><button id="resume">Resume</button>',
  );
  const c = $("atlas").getContext("2d");
  c.scale(3, 3);
  c.imageSmoothingEnabled = false;
  const b = village.islandBounds, mapFit = village.fitIsland(350, 280, { top: 8, right: 8, bottom: 8, left: 8 });
  const mapX = x => 175 + (x - mapFit.x) * mapFit.zoom;
  const mapY = y => 140 + (y - mapFit.y) * mapFit.zoom;
  c.drawImage(ground, (750 + b.left) * terrainScale, (600 + b.top) * terrainScale,
    (b.right - b.left) * terrainScale, (b.bottom - b.top) * terrainScale,
    mapX(b.left), mapY(b.top), (b.right - b.left) * mapFit.zoom, (b.bottom - b.top) * mapFit.zoom);
  for (const p of [...village.houses, s]) {
    c.fillStyle =
      p === s ? "white" : s.done.includes(p.id) ? "#007458" : "#ffc532";
    c.beginPath();
    c.arc(mapX(p.x), mapY(p.y), p === s ? 6 : 4, 0, 7);
    c.fill();
    c.stroke();
  }
  $("resume").onclick = mapView;
}
$("map").onclick = mapView;
function tick() {
  const hit = (a, b) => keys.has(a) || keys.has(b);
  let k =
    joy |
    Number(hit("d", "arrowright")) |
    (2 * hit("a", "arrowleft")) |
    (4 * hit("s", "arrowdown")) |
    (8 * hit("w", "arrowup")) |
    (16 * action);
  action = false;
  if (k & 1) dir = 1;
  else if (k & 2) dir = -1;
  else if (k & 8) dir = 2;
  else if (k & 4) dir = 0;
  moving = !!(k & 15);
  if (config.active) {
    if (log.at(-1)?.[0] === k) log.at(-1)[1]++;
    else log.push([k, 1]);
  }
  const count = s.done.length;
  step(s, k);
  if (s.failed) {
    tone(330);
    tone(196, 0.7, 0.18);
    state = "caught";
    clock = now;
    clear();
  }
  if (count !== s.done.length) {
    flash = s.t;
    tone(784);
    tone(1175, 0.4, 0.12);
  }
  if (s.done.length === village.houses.length) {
    state = "won";
    clock = now;
    clear();
    [523, 659, 784, 1047].forEach((n, i) => tone(n, 0.65, i * 0.17));
  }
}
function fail() {
  state = "fail";
  panel(
    '<h1>Caught</h1><img width="76" src="' +
      source("santa") +
      '" alt="Santa"><p>The lights were on at house ' +
      s.caughtAt +
      ".</p><p>" +
      s.done.length +
      ' / ' + village.houses.length + ' gifts delivered</p><div id="error" class="error"></div><button class="primary" id="start">Try again</button><br><button id="back">Main menu</button>',
  );
  $("start").onclick = begin;
  $("back").onclick = home;
}
const resultStorageKey = "mexc-heist-result-v1";
function restoreResult() {
  if (!config.active) return false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(resultStorageKey));
    const p = player(saved?.profile?.name, saved?.profile?.handle);
    if (!saved || !p || saved.post !== config.post ||
        !Number.isInteger(saved.number) || saved.number < 100000 || saved.number > 999999 ||
        typeof saved.proof !== "string" || !saved.proof || saved.proof.length > 2048) return false;
    profile = p;
    number = saved.number;
    state = "result";
    showResult(saved.proof);
    return true;
  } catch { return false; }
}
async function victory() {
  if (submission?.pending) return;
  state = "result";
  number = null;
  let resultProof;
  if (!config.active)
    number = "DEMO-" + (100000 + Math.floor(Math.random() * 900000));
  if (profile && config.active) {
    panel("<h2>Checking your mission…</h2>");
    try {
      submission ??= { chunks: [...replayChunks(log)], index: 0, proof: token };
      submission.pending = true;
      const { chunks } = submission;
      while (submission.index < chunks.length) {
        const i = submission.index;
        const more = i + 1 < chunks.length;
        const result = await api("/finish", {
          token: submission.proof,
          log: chunks[i],
          more,
        });
        if (more) {
          if (!result.token)
            throw Error("Could not confirm progress. Please retry.");
          submission.proof = result.token;
          submission.index++;
        } else {
          number = result.number;
          resultProof = submission.proof;
          break;
        }
      }
      if (!Number.isInteger(number) || number < 100000 || number > 999999)
        throw Error("No number received. Retry to recover your entry.");
    } catch (e) {
      if ([400, 403, 409, 413].includes(e.status)) {
        panel(
          '<h2>Entry unavailable</h2><p id="message"></p><button id="back">Main menu</button>',
        );
        $("message").textContent = e.message;
        $("back").onclick = home;
        return;
      }
      panel(
        '<h2>Entry pending</h2><p id="message"></p><button id="retry">Retry</button> <button id="back">Menu</button>',
      );
      $("message").textContent = e.message;
      $("retry").onclick = victory;
      $("back").onclick = home;
      return;
    } finally {
      submission.pending = false;
    }
  }
  log = [];
  token = undefined;
  submission = undefined;
  if (config.active && resultProof) {
    try {
      sessionStorage.setItem(resultStorageKey, JSON.stringify({
        number, proof: resultProof, profile, post: config.post,
      }));
    } catch { /* Sharing still works when browser storage is unavailable. */ }
  }
  showResult(resultProof);
}
function showResult(resultProof) {
  panel(`<div class="result-summary">
    <h1>Heist complete</h1>
    <small>${config.active ? "Your lucky number" : "Sample lucky number"}</small>
    <strong>#${number}</strong>
    <p>${village.houses.length} gifts delivered. Nobody saw a thing.</p>
  </div><canvas id="winning-screen" width="1280" height="720" role="img"
    aria-label="Heist complete. ${village.houses.length} gifts delivered. ${config.active ? "Lucky number" : "Demo number"} #${number}."></canvas>
  <button class="primary" id="share">Share on X</button>
  <small id="share-status" role="status">Share your winning image and lucky number on X.</small>`);
  const winningScreen = $("winning-screen");
  winningScreen.getContext("2d").drawImage(cardCanvas(), 0, 0);
  const share = $("share"), hint = $("share-status");
  if (!config.active || !resultProof) {
    share.disabled = true;
    hint.textContent = "Image previews are available after completing a live mission on the hosted game. This is a demo result.";
    return;
  }
  const text = "I have successfully participated in MEXC Christmas Heist! 🎄 My lucky number is #" + number +
    ". @MEXC_SouthAsia #MEXCChristmasHeist";
  let resultURL;
  share.onclick = async () => {
    if (share.disabled) return;
    share.disabled = true;
    hint.textContent = "Preparing your post…";
    try {
      if (!resultURL) {
        const image = winningScreen.toDataURL("image/png").split(",")[1];
        const saved = await api("/share", { token: resultProof, image });
        if (typeof saved.path !== "string" || !/^\/results\/[a-f0-9-]{36}$/.test(saved.path))
          throw Error("Could not prepare the result link. Please retry.");
        resultURL = new URL(saved.path, location.origin).href;
      }
      const composer = new URL("https://x.com/intent/tweet");
      composer.searchParams.set("text", text);
      composer.searchParams.set("url", resultURL);
      // Navigate this tab after the upload; asynchronous popups can be blocked.
      location.assign(composer.href);
      hint.textContent = "Opening X…";
    } catch (e) {
      hint.textContent = e.message || "Could not prepare your post. Please retry.";
    } finally {
      share.disabled = false;
    }
  };
}

function cardCanvas() {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const prev = ctx;
  try {
    ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    draw("dusk", 640, 720, 1280);
    draw("mexc-logo-horizontal-white-dark", 640, 64, 180);
    draw("CHRISTMAS", 640, 150, 440);
    draw("HEIST", 640, 226, 280);
    ctx.font = "bold 44px monospace";
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.fillText("HEIST COMPLETE", 640, 296);
    ctx.font = "bold 26px monospace";
    ctx.fillText(village.houses.length + " / " + village.houses.length + " GIFTS DELIVERED", 640, 337);
    ctx.fillStyle = "#ffdf77";
    ctx.font = "bold 30px monospace";
    ctx.fillText(config.active ? "YOUR LUCKY NUMBER" : "SAMPLE LUCKY NUMBER", 640, 393);
    ctx.font = config.active ? "bold 96px monospace" : "bold 64px monospace";
    ctx.fillText("#" + number, 640, 490, 1100);
    ctx.fillStyle = "white";
    ctx.font = "28px monospace";
    ctx.fillText(profile ? profile.name + " · @" + profile.handle : "DEMO RUN", 640, 536, 1100);
    ctx.font = "22px monospace";
    if (!config.active)
      ctx.fillText("Demo only · No official entry or prize", 640, 574);
    for (const x of [125, 1155]) draw("tree", x, 655, 213);
    santa(640, 700, 80);
    gift(552, 673);
  } finally {
    ctx = prev;
  }
  return c;
}

function setLabel(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}
function status() {
  const nearest = islands.reduce((a, b) =>
    Math.hypot(a.x - s.x, a.y - s.y) < Math.hypot(b.x - s.x, b.y - s.y) ? a : b,
  );
  const h = near(s),
    on = h && phase(s, h) < 150;
  setLabel("place", nearest.name);
  setLabel("score", String(s.done.length).padStart(2, "0") + " / " + village.houses.length);
  setLabel(
    "hint",
    state === "count"
      ? "Get ready…"
      : h
        ? s.done.includes(h.id)
          ? "Gift delivered"
          : (on ? "ON · WAIT " : "OFF · E / GIFT ") +
            (Math.ceil((150 - (phase(s, h) % 150)) / 5) / 10).toFixed(1) +
            "s"
        : s.t < 145
          ? village.houses.length + " houses. Stay unseen."
          : "",
  );
  $("hint").style.color =
    h && !s.done.includes(h.id) ? (on ? "#ff8989" : "#74ffce") : "#ffdf80";
}
let lastPanelPaint = -Infinity;
let lastMapWidth = null,
  lastMapHeight = 0,
  lastWindowWidth = 0;
let density = 1,
  slowFrames = 0,
  fastFrames = 0,
  quality = 1;
let fittedView, fitWidth, fitHeight;
function gameView(width, height) {
  if (!fittedView || width !== fitWidth || height !== fitHeight) {
    const style = getComputedStyle(hud);
    fittedView = village.fitIsland(width, height, {
      top: parseFloat(style.paddingTop), right: parseFloat(style.paddingRight),
      bottom: parseFloat(style.paddingBottom), left: parseFloat(style.paddingLeft),
    });
    fitWidth = width;
    fitHeight = height;
  }
  return fittedView;
}
addEventListener("resize", () => { fittedView = undefined; });
function frame(time) {
  now = time;
  // Match the CSS dynamic viewport when mobile browser bars expand or collapse.
  const viewportWidth = canvas.clientWidth || innerWidth,
    viewportHeight = canvas.clientHeight || innerHeight;
  const dt = Math.max(0, Math.min(100, time - last));
  last = time;
  const inGame = ["count", "play", "map", "caught", "won"].includes(state);
  if (!inGame && time - lastPanelPaint < 33) {
    requestAnimationFrame(frame);
    return;
  }
  if (!inGame) lastPanelPaint = time;
  // The map covers a paused scene. Skip paint work until resize or resume.
  if (
    state === "map" &&
    W === lastMapWidth &&
    viewportHeight === lastMapHeight &&
    viewportWidth === lastWindowWidth
  ) {
    requestAnimationFrame(frame);
    return;
  }
  lastMapWidth = state === "map" ? W : null;
  lastMapHeight = viewportHeight;
  lastWindowWidth = viewportWidth;
  if (!viewportWidth || !viewportHeight) {
    requestAnimationFrame(frame);
    return;
  }
  const view = inGame ? gameView(viewportWidth, viewportHeight) : null;
  const z = view ? view.zoom : viewportHeight / 288;
  W = viewportWidth / z;
  H = viewportHeight / z;
  // Adjust only the backing store. The world and the simulation stay fixed.
  if (inGame && dt > 22 && dt < 90) {
    slowFrames++;
    fastFrames = 0;
  } else if (dt < 18.5) {
    slowFrames = Math.max(0, slowFrames - 1);
    fastFrames++;
  }
  if (slowFrames >= 16) {
    quality = Math.max(0.5, quality - 0.25);
    slowFrames = 0;
  }
  if (fastFrames >= 300) {
    quality = Math.min(1, quality + 0.25);
    fastFrames = 0;
  }
  const target = Math.min(
    4,
    z * Math.min(2, globalThis.devicePixelRatio || 1),
    Math.sqrt(2400000 / (W * H)),
  );
  density = Math.max(0.25, Math.round(target * quality * 4) / 4);
  const rw = Math.round(W * density),
    rh = Math.round(H * density);
  if (canvas.width !== rw || canvas.height !== rh) {
    canvas.width = rw;
    canvas.height = rh;
    ctx.imageSmoothingEnabled = false;
    backdrop = null;
  }
  ctx.setTransform(rw / W, 0, 0, rh / H, 0, 0);
  if (!inGame) {
    welcome();
    weather();
    if (state === "guide") demo();
  } else {
    const elapsed = time - clock;
    // Sound follows the displayed countdown, including after a pause.
    if (state === "count" && elapsed < 3600) {
      const beat = Math.floor(elapsed / 1000);
      if (beat !== countdownBeat) {
        countdownBeat = beat;
        tone(beat === 3 ? 880 : 440, beat === 3 ? 0.5 : 0.3);
      }
    }
    if (state === "count" && elapsed >= 3600) {
      state = "play";
      acc = 0;
    }
    if (state === "play") {
      acc += dt;
      while (acc >= 20 && state === "play") {
        tick();
        acc -= 20;
      }
    }
    camX = view.x;
    camY = view.y;
    if (W >= 1500 || H >= 1200) box(0, 0, W, H, "#0b3167");
    world();
    weather();
    status();
    if (["count", "caught", "won"].includes(state)) {
      const t = now - clock;
      box(0, 0, W, H, "#03153755");
      ctx.font = "bold " + Math.min(28, Math.floor(W / 12)) + "px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "white";
      ctx.fillText(
        state === "count"
          ? t < 3000
            ? 3 - Math.floor(t / 1000)
            : "The heist begins"
          : state === "caught"
            ? "Caught"
            : village.houses.length + " / " + village.houses.length,
        W / 2,
        H / 2 - 39,
      );
      if (state === "caught" && t > 850) fail();
      if (state === "won" && t > 1200) victory();
    }
  }
  requestAnimationFrame(frame);
}
addEventListener("keydown", (e) => {
  unlockAudio(e);
  const k = e.key.toLowerCase();
  if (
    state === "home" &&
    !config.active &&
    e.shiftKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    k === "e"
  ) {
    editCampaign();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if ((k === "m" || k === "escape") && !e.repeat) mapView();
  if (state !== "play") return;
  if (k === "e" && !e.repeat) action = true;
  keys.add(k);
  if (k.startsWith("arrow")) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", clear);
addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clear();
    if (state === "play" || state === "count") mapView();
    audio?.suspend().catch(() => {});
    audioSession("auto");
  } else {
    last = performance.now();
    resumeAudio();
  }
});
const pad = $("pad");
let stickPointer = null;
function stick(e) {
  const r = pad.getBoundingClientRect(),
    x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2,
    distance = Math.hypot(x, y),
    radius = r.width * 0.28,
    l = Math.max(1, distance / radius),
    scale = (pad.clientWidth || r.width) / r.width;
  // A circular dead zone and eight equal direction sectors work at every size.
  const threshold = distance * Math.sin(Math.PI / 8);
  joy = distance < r.width * 0.07 ? 0 :
    (x > threshold ? 1 : x < -threshold ? 2 : 0) |
    (y > threshold ? 4 : y < -threshold ? 8 : 0);
  pad.firstElementChild.style.transform =
    "translate(" + x / l * scale + "px," + y / l * scale + "px)";
}
pad.onpointerdown = (e) => {
  e.preventDefault();
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (state !== "play" || stickPointer !== null) return;
  stickPointer = e.pointerId;
  pad.setPointerCapture(e.pointerId);
  stick(e);
};
pad.onpointermove = (e) => {
  e.preventDefault();
  if (state === "play" && e.pointerId === stickPointer) stick(e);
};
function releaseStick(e) {
  if (e.pointerId !== stickPointer) return;
  stickPointer = null;
  joy = 0;
  pad.firstElementChild.style.transform = "";
  if (pad.hasPointerCapture(e.pointerId)) pad.releasePointerCapture(e.pointerId);
}
pad.onpointerup = releaseStick;
pad.onpointercancel = releaseStick;
pad.onlostpointercapture = releaseStick;
hud.oncontextmenu = (e) => e.preventDefault();
hud.onselectstart = (e) => e.preventDefault();
const give = $("give");
give.onpointerdown = (e) => {
  e.preventDefault();
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (state === "play") action = true;
};
give.onclick = (e) => {
  // Keyboard and assistive activation; pointer presses already delivered above.
  if (e.detail === 0 && state === "play") action = true;
};
// Request music immediately; blocked autoplay resumes on the first tap or key.
// Run once before loading so later user mute choices are never overwritten.
try {
  sound.onclick();
} catch {
  // Audio support must not prevent the village from loading.
  icon();
}
init().catch((e) => {
  menu.innerHTML =
    '<p>Unable to load the village.</p><button id="reload">Retry</button>';
  $("reload").onclick = () => location.reload();
  console.error(e);
});
