import campaign from "./campaign.json" with { type: "json" };
import {
  houses,
  campaignPost,
  worldVersion,
  player,
  start,
  step,
  replayFrames,
  replayPairs,
} from "./public/world.mjs";

const ttl = 3600000;
const encoder = new TextEncoder();
const response = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
const error = (message, status) => response({ error: message }, status);
const duplicate = () => error("This handle already has an entry.", 409);
const invalid = () => error("Could not validate this run.", 400);

async function signingKey(env) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(env.RUN_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
function decode(data) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
async function sign(key, run) {
  const bytes = encoder.encode(JSON.stringify(run));
  return (
    encode(bytes) + "." + encode(await crypto.subtle.sign("HMAC", key, bytes))
  );
}
async function verify(key, token) {
  if (typeof token !== "string" || token.length > 2048) return;
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return;
    const bytes = decode(parts[0]);
    if (await crypto.subtle.verify("HMAC", key, decode(parts[1]), bytes))
      return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return;
  }
}
function randomBelow(limit) {
  const n = new Uint32Array(1),
    max = Math.floor(4294967296 / limit) * limit;
  do crypto.getRandomValues(n);
  while (n[0] >= max);
  return n[0] % limit;
}
async function begin(env, data, post) {
  if (data.version !== worldVersion)
    return error("The village has changed. Reload the game to start a new mission.", 403);
  const layout = data.layout ?? "vertical";
  if (layout !== "vertical" && layout !== "horizontal")
    return error("Invalid village layout.", 400);
  const p = player(data.name, data.handle);
  if (!p || data.follow !== true || data.repost !== true)
    return error("Check your details.", 400);
  if (
    await env.DB.prepare("SELECT 1 FROM entries WHERE handle=?")
      .bind(p.handle)
      .first()
  )
    return duplicate();
  const seed = 1 + randomBelow(2147483646);
  const run = {
    ...p,
    version: worldVersion,
    post,
    id: crypto.randomUUID(),
    time: Date.now(),
    s: start(seed, layout),
  };
  return response({ token: await sign(await signingKey(env), run), seed });
}

// Check each bounded chunk against the previous signed simulation state.
// Only a complete run writes to D1. A unique run ID makes retries idempotent.
async function finish(env, data, post) {
  const key = await signingKey(env);
  const run = await verify(key, data.token);
  if (!run || run.post !== post)
    return error("Invalid session. Please restart.", 403);
  // A saved entry survives a lost response, expiry or a later map update.
  // Only a verified proof for this exact run can recover its existing number.
  if (data.more === false) {
    const completed = await env.DB.prepare(
      "SELECT number FROM entries WHERE run_id=? AND handle=?",
    ).bind(run.id, run.handle).first();
    if (completed) return response(completed);
  }
  if (run.version !== worldVersion)
    return error("The village has changed. Reload the game to start a new mission.", 403);
  const { log, more } = data;
  if (
    !Array.isArray(log) ||
    !log.length ||
    log.length > replayPairs ||
    typeof more !== "boolean"
  )
    return invalid();
  const now = Date.now(),
    elapsed = now - run.time;
  if (elapsed < 0 || elapsed > ttl)
    return error("Mission expired. Please restart.", 403);
  const { s } = run;
  let work = 0;
  for (const pair of log) {
    if (!Array.isArray(pair) || pair.length !== 2) return invalid();
    const [k, n] = pair;
    if (
      !Number.isInteger(k) ||
      k < 0 ||
      k > 31 ||
      !Number.isInteger(n) ||
      n < 1 ||
      s.t + n > 180000 ||
      (s.t + n) * 20 > elapsed + 100 ||
      s.done.length === houses.length
    )
      return invalid();
    if (k === 0) {
      s.t += n;
      continue;
    }
    work += n;
    if (work > replayFrames) return invalid();
    for (let i = 0; i < n; i++) {
      if (s.done.length === houses.length) return invalid();
      step(s, k);
      if (s.failed) return invalid();
    }
  }
  if (more) {
    if (s.done.length === houses.length) return invalid();
    return response({ token: await sign(key, run) });
  }
  if (s.done.length !== houses.length) return invalid();
  for (let attempt = 0; attempt < 5; attempt++) {
    const number = 100000 + randomBelow(900000);
    const row = await env.DB.prepare(
      "INSERT INTO entries(handle,name,number,run_id,created) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING number",
    )
      .bind(run.handle, run.name, number, run.id, now)
      .first();
    if (row) return response(row);
    const prior = await env.DB.prepare(
      "SELECT number,run_id FROM entries WHERE handle=?",
    )
      .bind(run.handle)
      .first();
    if (prior)
      return prior.run_id === run.id
        ? response({ number: prior.number })
        : duplicate();
  }
  return error("Please retry your submission.", 503);
}
async function readBody(req, max) {
  if (Number(req.headers.get("content-length")) > max) return;
  const reader = req.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0,
    text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}
// Check PNG chunk boundaries before permanently saving the only image for a run.
function completePNG(image) {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  let offset = 33, hasPixels = false;
  while (offset + 12 <= image.length) {
    const length = view.getUint32(offset);
    const end = offset + length + 12;
    if (end > image.length) return false;
    const type = String.fromCharCode(...image.subarray(offset + 4, offset + 8));
    if (type === "IHDR") return false;
    if (type === "IDAT" && length > 0) hasPixels = true;
    if (type === "IEND") return length === 0 && end === image.length && hasPixels;
    offset = end;
  }
  return false;
}
// Uploads require the private proof of a completed run. A retry reuses the
// immutable image and opaque URL; the lucky number never grants upload access.
async function shareResult(req, env) {
  if (req.method !== "POST") return error("Method not allowed.", 405);
  if (!env.DB || !env.RUN_SECRET || !env.ENTRY_LIMIT)
    return error("Result sharing is not configured.", 503);
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || ""))
    return error("Expected JSON.", 415);
  if (!(await env.ENTRY_LIMIT.limit({ key: req.headers.get("CF-Connecting-IP") || "local" })).success)
    return error("Please wait a minute and retry.", 429);
  const data = await readBody(req, 704000);
  if (data === undefined) return error("Result image is too large.", 413);
  if (!data || typeof data !== "object") return error("Malformed request.", 400);
  const run = await verify(await signingKey(env), data.token);
  if (!run) return error("Invalid result proof.", 403);
  const entry = await env.DB.prepare("SELECT number FROM entries WHERE run_id=? AND handle=?")
    .bind(run.id, run.handle).first();
  if (!entry) return error("Complete the mission before sharing.", 403);
  const existing = await env.DB.prepare("SELECT id FROM result_shares WHERE run_id=?").bind(run.id).first();
  if (existing) return response({ path: "/results/" + existing.id });
  if (typeof data.image !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(data.image))
    return error("Expected a PNG result image.", 400);
  let image;
  try { image = decode(data.image); } catch { return error("Invalid image.", 400); }
  if (image.length > 524288) return error("Result image is too large.", 413);
  // Accept only the fixed-size PNG produced by the winning screen.
  const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
  if (image.length < 45 || !signature.every((byte, i) => image[i] === byte))
    return error("Expected a PNG result image.", 400);
  const view = new DataView(image.buffer);
  if (view.getUint32(16) !== 1280 || view.getUint32(20) !== 720)
    return error("Invalid result image dimensions.", 400);
  if (!completePNG(image)) return error("Incomplete PNG image. Please retry.", 400);
  await env.DB.prepare("INSERT INTO result_shares(id,run_id,image,created) VALUES(?,?,?,?) ON CONFLICT(run_id) DO NOTHING RETURNING id")
    .bind(crypto.randomUUID(), run.id, image.buffer, Date.now()).first();
  const saved = await env.DB.prepare("SELECT id FROM result_shares WHERE run_id=?").bind(run.id).first();
  return response({ path: "/results/" + saved.id });
}

const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function publicResult(req, env, match) {
  if (!["GET", "HEAD"].includes(req.method)) return error("Method not allowed.", 405);
  const imageRequest = !!match[2];
  const row = await env.DB.prepare(imageRequest
    ? "SELECT image FROM result_shares WHERE id=?"
    : "SELECT entries.number FROM result_shares JOIN entries ON entries.run_id=result_shares.run_id WHERE result_shares.id=?")
    .bind(match[1]).first();
  if (!row) return error("Result not found.", 404);
  const headers = {
    "cache-control": "public, max-age=86400",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };
  if (imageRequest) {
    headers["content-type"] = "image/png";
    return new Response(req.method === "HEAD" ? null : new Uint8Array(row.image), { headers });
  }
  const url = escapeHTML(new URL("/results/" + match[1], req.url).href);
  const title = "MEXC Christmas Heist · Lucky number #" + row.number;
  const description = "I have successfully participated in MEXC Christmas Heist! My lucky number is #" + row.number + ".";
  headers["content-type"] = "text/html; charset=utf-8";
  headers["content-security-policy"] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="canonical" href="${url}">
<meta name="robots" content="noindex"><meta name="description" content="${description}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@MEXC_SouthAsia">
<meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${url}/image.png"><meta name="twitter:image:alt" content="Winning screen. Lucky number #${row.number}.">
<meta property="og:type" content="website"><meta property="og:url" content="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:image" content="${url}/image.png"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="720">
<style>body{margin:0;background:#061528;color:#fff;font:18px system-ui;text-align:center}main{max-width:960px;margin:40px auto;padding:20px}img{width:100%;height:auto;border-radius:16px}a{display:inline-block;margin:24px;padding:14px 24px;background:#ffdf77;color:#061528;border-radius:8px}small{display:block;color:#b9c6d7}</style>
</head><body><main><h1>Heist complete</h1><p>${description}</p><img src="${url}/image.png" width="1280" height="720" alt="Winning screen. Lucky number #${row.number}."><small>Subject to organizer verification.</small><a href="/">Play MEXC Christmas Heist</a></main></body></html>`;
  return new Response(req.method === "HEAD" ? null : html, { headers });
}

export default {
  async fetch(req, env, context) {
    try {
      const path = new URL(req.url).pathname;
      if (path === "/share") return await shareResult(req, env);
      const result = path.match(/^\/results\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(\/image\.png)?$/);
      if (result) {
        const cache = globalThis.caches?.default;
        const cacheKey = new Request(new URL(path, req.url));
        if (req.method === "GET" && cache) {
          const hit = await cache.match(cacheKey);
          if (hit) return hit;
        }
        const res = await publicResult(req, env, result);
        if (req.method === "GET" && res.ok && cache && context)
          context.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      }
      if (!["/healthz", "/config", "/start", "/finish"].includes(path))
        return error("Not found.", 404);
      const write = path === "/start" || path === "/finish";
      if (req.method !== (write ? "POST" : "GET"))
        return error("Method not allowed.", 405);
      const active = env.CAMPAIGN_ACTIVE === "true";
      const post = campaignPost(env.CAMPAIGN_POST || campaign.post);
      if (!post)
        return error("Campaign link unavailable.", 503);
      if (
        active &&
        (!env.DB ||
          !env.ENTRY_LIMIT ||
          !env.RUN_SECRET ||
          env.RUN_SECRET.length < 32)
      )
        return error("Campaign setup incomplete.", 503);
      if (path === "/healthz") {
        if (active) {
          await env.DB.prepare("SELECT number FROM entries LIMIT 1").first();
          try {
            await env.DB.prepare("SELECT id FROM result_shares LIMIT 1").first();
          } catch {
            return error("Image sharing database unavailable. Check database migrations.", 503);
          }
        }
        return response({ ok: true, active });
      }
      if (path === "/config")
        return response({
          active,
          post,
          details: active ? { post } : { ...campaign, post },
        });
      if (!active) return error("Campaign closed.", 403);
      if (
        !/^application\/json(?:;|$)/i.test(
          req.headers.get("content-type") || "",
        )
      )
        return error("Expected JSON.", 415);
      const ip = req.headers.get("CF-Connecting-IP") || "local";
      if (!(await env.ENTRY_LIMIT.limit({ key: ip })).success)
        return error("Please wait a minute and retry.", 429);
      const data = await readBody(req, path === "/start" ? 2048 : 20480);
      if (data === undefined) return error("Request too large.", 413);
      if (!data || typeof data !== "object")
        return error("Malformed request.", 400);
      return await (path === "/start"
        ? begin(env, data, post)
        : finish(env, data, post));
    } catch {
      return error("Service unavailable. Please retry.", 503);
    }
  },
};
