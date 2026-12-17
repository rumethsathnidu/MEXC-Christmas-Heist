import { deflateSync } from "node:zlib";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.mjs";
import { replayChunks, replayFrames, replayPairs, worldVersion } from "./public/world.mjs";
import { run } from "./route-helper.mjs";

const migration = readFileSync("migrations/0001_entries.sql", "utf8") + readFileSync("migrations/0002_result_shares.sql", "utf8");
function setup(t) {
  const db = new DatabaseSync(":memory:");
  db.exec(migration);
  db.exec(migration);
  t.after(() => db.close());
  const env = {
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return {
          first: async () => stmt.get(),
          bind: (...args) => ({ first: async () => stmt.get(...args.map(arg => arg instanceof ArrayBuffer ? new Uint8Array(arg) : arg)) }),
        };
      },
    },
    RUN_SECRET: crypto.randomUUID(),
    CAMPAIGN_ACTIVE: "true",
    ENTRY_LIMIT: { limit: async () => ({ success: true }) },
  };
  return { env, db };
}
async function call(env, path, body) {
  const req = new Request(
    "https://example.test" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const res = await worker.fetch(req, env);
  return { status: res.status, ...(await res.json()) };
}
const user = { name: "රුමේත්", handle: "@North", follow: true, repost: true, version: worldVersion };
test("outdated clients must reload before starting the changed village", async (t) => {
  const { env, db } = setup(t);
  for (const version of [undefined, "old-village"])
    assert.equal((await call(env, "/start", { ...user, version })).status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM entries").get().n, 0);
});
test("unsupported layouts cannot start signed missions", async (t) => {
  const { env } = setup(t);
  for (const layout of ["diagonal", {}, 1])
    assert.equal((await call(env, "/start", { ...user, layout })).status, 400);
});
test("demo and incomplete configurations cannot accept entries", async () => {
  const cfg = await call({}, "/config");
  assert.equal(cfg.active, false);
  assert.equal((await call({}, "/start", user)).status, 403);
  assert.equal(
    (await call({ CAMPAIGN_ACTIVE: "true" }, "/config")).status,
    503,
  );
  assert.equal((await call({}, "/worker.mjs")).status, 404);
});
test("live Worker health, required confirmations, limits and malformed submissions", async (t) => {
  const { env, db } = setup(t);
  assert.equal((await call(env, "/healthz")).ok, true);
  assert.equal(
    (await call(env, "/start", { ...user, follow: false })).status,
    400,
  );
  assert.equal(
    (await call(env, "/start", { ...user, handle: "abc!" })).status,
    400,
  );
  assert.equal(
    (await call(env, "/start", { name: "a".repeat(2500) })).status,
    413,
  );
  assert.equal((await call(env, "/start")).status, 405);
  env.ENTRY_LIMIT.limit = async () => ({ success: false });
  assert.equal((await call(env, "/start", user)).status, 429);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM entries").get().n, 0);
});
test("signed runs reject edits, oversize work, premature finishes and expired proofs", async (t) => {
  const { env } = setup(t);
  const { token } = await call(env, "/start", user);
  const payload = { token, log: [[0, 5]], more: false };
  assert.equal((await call(env, "/finish", payload)).status, 400);
  assert.equal(
    (await call(env, "/finish", { ...payload, token: "x" + token })).status,
    403,
  );
  assert.equal(
    (await call(env, "/finish", { ...payload, more: true, log: [[0, 5000]] }))
      .status,
    400,
  );
  const now = Date.now;
  try {
    const base = now();
    Date.now = () => base + 150000;
    assert.equal(
      (
        await call(env, "/finish", {
          ...payload,
          more: true,
          log: [[1, replayFrames + 1]],
        })
      ).status,
      400,
    );
    Date.now = () => base + 3601000;
    assert.equal((await call(env, "/finish", payload)).status, 403);
  } finally {
    Date.now = now;
  }
});
test("complete two routes, race duplicate submissions and recover the original number", async (t) => {
  const { env, db } = setup(t);
  const now = Date.now;
  try {
    let time = now();
    Date.now = () => time;
    const numbers = new Set();
    for (const [handle, layout] of [["North", "vertical"], ["South", "horizontal"]]) {
      let { token, seed } = await call(env, "/start", { ...user, handle, layout });
      const otherRun = await call(env, "/start", { ...user, handle, layout });
      assert.equal(JSON.parse(atob(token.split(".")[0])).s.layout, layout);
      const parts = [...replayChunks(run(seed, layout))];
      time += 600000;
      for (const log of parts.slice(0, -1)) {
        const next = await call(env, "/finish", { token, log, more: true });
        assert.equal(next.status, 200);
        token = next.token;
      }
      const payload = { token, log: parts.at(-1), more: false };
      const [a, b] = await Promise.all([
        call(env, "/finish", payload),
        call(env, "/finish", payload),
      ]);
      assert.equal(a.status, 200);
      assert.ok(a.number >= 100000 && a.number <= 999999);
      assert.deepEqual(a, b);
      const completedAt = time;
      time += 3600001;
      assert.deepEqual(await call(env, "/finish", payload), a,
        "a lost success response can still be recovered after the mission expires");
      assert.equal((await call(env, "/finish", { ...payload, token: otherRun.token })).status, 403,
        "an unfinished run cannot recover another run's entry");
      assert.equal((await call(env, "/finish", { ...payload, token: "x" + payload.token })).status, 403);
      time = completedAt;
      numbers.add(a.number);
      assert.equal(
        (await call(env, "/start", { ...user, handle: handle.toUpperCase() }))
          .status,
        409,
      );
    }
    assert.equal(numbers.size, 2);
    assert.equal(db.prepare("SELECT count(*) n FROM entries").get().n, 2);
  } finally {
    Date.now = now;
  }
});
test("chunking bounds work and preserves stationary waits", () => {
  const chunks = [
    ...replayChunks([
      [0, 9000],
      [1, 4200],
      ...Array.from({ length: 1200 }, () => [2, 1]),
    ]),
  ];
  let frames = 0;
  for (const batch of chunks) {
    assert.ok(batch.length <= replayPairs);
    assert.ok(batch.reduce((n, [k, c]) => n + (k ? c : 0), 0) <= replayFrames);
    for (const [, c] of batch) frames += c;
  }
  assert.equal(frames, 14400);
});


async function completedEntry(t) {
  const { env, db } = setup(t);
  const { token } = await call(env, "/start", user);
  const run = JSON.parse(atob(token.split(".")[0]));
  db.prepare("INSERT INTO entries(handle,name,number,run_id,created) VALUES(?,?,?,?,?)")
    .run(run.handle, run.name, 456789, run.id, Date.now());
  return { env, db, token };
}
// A real 1280x720 PNG generated as a compact fixture by the PNG encoder below.
function pngFixture() {
  const chunk = (type, data) => {
    const content = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of content) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const out = Buffer.alloc(content.length + 8);
    out.writeUInt32BE(data.length); content.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, out.length - 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1280); ihdr.writeUInt32BE(720, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc((1280 * 3 + 1) * 720))), chunk("IEND", Buffer.alloc(0))]);
}

test("verified results publish an immutable image and crawler-readable preview page", async t => {
  const { env, db, token } = await completedEntry(t);
  const image = pngFixture();
  const body = { token, image: image.toString("base64") };
  const [saved, retry] = await Promise.all([call(env, "/share", body), call(env, "/share", body)]);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved, retry);
  assert.equal(db.prepare("SELECT count(*) n FROM result_shares").get().n, 1);
  assert.deepEqual(await call(env, "/share", { token }), saved, "lost response is recoverable without re-uploading");
  const page = await worker.fetch(new Request("https://game.example" + saved.path), env);
  const html = await page.text();
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.ok(html.includes('content="https://game.example' + saved.path + '/image.png"'));
  assert.match(html, /lucky number is #456789/);
  assert.ok(!html.includes(token));
  assert.ok(!html.includes("North"), "private profile fields are not exposed as page metadata");
  assert.match(page.headers.get("cache-control"), /public/);
  const img = await worker.fetch(new Request("https://game.example" + saved.path + "/image.png"), env);
  assert.equal(img.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), image);
  const head = await worker.fetch(new Request("https://game.example" + saved.path, { method: "HEAD" }), env);
  assert.equal(head.status, 200); assert.equal(await head.text(), "");
  env.CAMPAIGN_ACTIVE = "false";
  assert.equal((await worker.fetch(new Request("https://game.example" + saved.path), env)).status, 200);
});

test("result uploads reject unfinished runs, forged proofs, invalid images and oversized bodies", async t => {
  const { env, token } = await completedEntry(t);
  const unfinished = await call(env, "/start", { ...user, handle: "Another" });
  assert.equal((await call(env, "/share", { token: unfinished.token })).status, 403);
  assert.equal((await call(env, "/share", { token: "bad" })).status, 403);
  assert.equal((await call(env, "/share", { token, image: btoa("not a PNG") })).status, 400);
  const image = pngFixture(); image.writeUInt32BE(99999, 16);
  assert.equal((await call(env, "/share", { token, image: image.toString("base64") })).status, 400);
  assert.equal((await call(env, "/share", { token, image: "A".repeat(704001) })).status, 413);
  assert.equal((await call(env, "/share")).status, 405);
  assert.equal((await worker.fetch(new Request("https://game.example/results/12345678-1234-1234-1234-123456789012"), env)).status, 404);
  env.ENTRY_LIMIT.limit = async () => ({ success: false });
  assert.equal((await call(env, "/share", { token })).status, 429);
});


test("health detects an unapplied result sharing migration", async t => {
  const { env, db } = setup(t);
  db.exec("DROP TABLE result_shares");
  const result = await call(env, "/healthz");
  assert.equal(result.status, 503);
  assert.match(result.error, /sharing database/);
});

test("copied campaign links are normalized in configuration and signed runs", async t => {
  const { env } = setup(t);
  env.CAMPAIGN_POST = "https://x.com/MEXC_SouthAsia/status/12345?s=46&t=tracking";
  const config = await call(env, "/config");
  assert.equal(config.status, 200);
  assert.equal(config.post, "https://x.com/MEXC_SouthAsia/status/12345");
  const run = await call(env, "/start", user);
  assert.equal(run.status, 200);
  assert.equal(JSON.parse(atob(run.token.split(".")[0])).post, config.post);
});


test("truncated uploads cannot permanently occupy an entry's result image", async t => {
  const { env, db, token } = await completedEntry(t);
  const image = pngFixture();
  for (const truncated of [image.subarray(0, 45), image.subarray(0, -12)])
    assert.equal((await call(env, "/share", {token, image:truncated.toString("base64")})).status, 400);
  assert.equal(db.prepare("SELECT count(*) n FROM result_shares").get().n, 0);
  assert.equal((await call(env, "/share", {token, image:image.toString("base64")})).status, 200);
});
