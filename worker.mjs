import campaign from "./campaign.json" with { type: "json" };
import {
  houses,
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
export default {
  async fetch(req, env) {
    try {
      const path = new URL(req.url).pathname;
      if (!["/healthz", "/config", "/start", "/finish"].includes(path))
        return error("Not found.", 404);
      const write = path === "/start" || path === "/finish";
      if (req.method !== (write ? "POST" : "GET"))
        return error("Method not allowed.", 405);
      const active = env.CAMPAIGN_ACTIVE === "true";
      const post = env.CAMPAIGN_POST || campaign.post;
      if (!/^https:\/\/x\.com\/MEXC_SouthAsia\/status\/\d+$/i.test(post))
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
        if (active)
          await env.DB.prepare("SELECT number FROM entries LIMIT 1").first();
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
