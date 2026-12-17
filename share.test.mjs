import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { player } from "./public/world.mjs";

const source = readFileSync("public/game.mjs", "utf8");
const victory = source.slice(source.indexOf("const resultStorageKey"), source.indexOf("function cardCanvas()"));
async function resultScreen({ active = true, upload, restore = false, storage = new Map() } = {}) {
  const elements = Object.fromEntries(["share", "share-status", "winning-screen"].map(id => [id, {}]));
  const uploaded = [], navigations = [];
  let html, finishes = 0;
  elements["winning-screen"].getContext = () => ({ drawImage() {} });
  elements["winning-screen"].toDataURL = () => "data:image/png;base64,cGljdHVyZQ==";
  const context = vm.createContext({
    Math, Error, Number, Promise, URL, player,
    sessionStorage: { getItem: key => storage.get(key), setItem: (key,value) => storage.set(key,value) },
    submission: undefined, state: "won", number: null,
    config: { active, post: "https://x.com/MEXC_SouthAsia/status/123" }, profile: active ? { name: "Winter", handle: "winter" } : null,
    village: { houses: Array(6) }, replayChunks: () => [[]],
    log: [], token: "private-proof", panel(value) { html = value; },
    $: id => elements[id], cardCanvas: () => ({}),
    api: async (path, body) => {
      if (path === "/finish") { finishes++; return { number: 456789 }; }
      assert.equal(path, "/share");
      uploaded.push(body);
      return upload ? upload(body) : { path: "/results/12345678-1234-1234-1234-123456789012" };
    },
    location: { origin: "https://game.example", assign: url => navigations.push(url) },
  });
  await vm.runInContext(victory + (restore ? "\nglobalThis.restored = restoreResult()" : "\nvictory()"), context);
  return { elements, uploaded, navigations, html, storage, finishes, restored: context.restored };
}

test("single Share on X button uploads the visible winning image before redirecting", async () => {
  const ui = await resultScreen();
  assert.equal((ui.html.match(/<button\b/g) || []).length, 1);
  assert.match(ui.html, /#456789/);
  assert.equal(ui.uploaded.length, 0, "no public upload before the player chooses to share");
  await ui.elements.share.onclick();
  assert.equal(ui.uploaded[0].token, "private-proof");
  assert.equal(ui.uploaded[0].image, "cGljdHVyZQ==");
  const url = new URL(ui.navigations[0]);
  assert.equal(url.origin, "https://x.com");
  assert.match(url.searchParams.get("text"), /successfully participated.*lucky number is #456789/);
  assert.equal(url.searchParams.get("url"), "https://game.example/results/12345678-1234-1234-1234-123456789012");
  assert.ok(!url.href.includes("private-proof"));
  await ui.elements.share.onclick();
  assert.equal(ui.uploaded.length, 1, "returning to the page reuses the saved URL");
});

test("upload failures stay on the result screen and the same button retries", async () => {
  let attempts = 0;
  const ui = await resultScreen({ upload: () => {
    if (!attempts++) throw Error("Offline. Please retry.");
    return { path: "/results/12345678-1234-1234-1234-123456789012" };
  } });
  await ui.elements.share.onclick();
  assert.equal(ui.navigations.length, 0);
  assert.match(ui.elements["share-status"].textContent, /Offline/);
  assert.equal(ui.elements.share.disabled, false);
  await ui.elements.share.onclick();
  assert.equal(ui.navigations.length, 1);
});

test("rapid double clicks do not create concurrent uploads", async () => {
  let resolve;
  const ui = await resultScreen({ upload: () => new Promise(r => { resolve = r; }) });
  const first = ui.elements.share.onclick();
  await ui.elements.share.onclick();
  assert.equal(ui.uploaded.length, 1);
  resolve({ path: "/results/12345678-1234-1234-1234-123456789012" });
  await first;
  assert.equal(ui.navigations.length, 1);
});

test("demo results do not pretend to have a public image preview", async () => {
  const ui = await resultScreen({ active: false });
  assert.equal(ui.elements.share.disabled, true);
  assert.match(ui.elements["share-status"].textContent, /demo result/);
  assert.equal(ui.uploaded.length, 0);
});


test("reload restores a completed result and its private share proof without resubmitting", async () => {
  const original = await resultScreen();
  const restored = await resultScreen({ restore: true, storage: original.storage });
  assert.equal(restored.restored, true);
  assert.equal(restored.finishes, 0);
  assert.match(restored.html, /#456789/);
  await restored.elements.share.onclick();
  assert.equal(restored.uploaded[0].token, "private-proof");
});

test("stale, malformed and demo session results are not restored", async () => {
  const ui = await resultScreen();
  const key = "mexc-heist-result-v1";
  const saved = JSON.parse(ui.storage.get(key));
  for (const value of ["bad JSON", JSON.stringify({...saved, post:"another-campaign"}), JSON.stringify({...saved, number:"123456"})]) {
    assert.equal((await resultScreen({restore:true, storage:new Map([[key,value]])})).restored, false);
  }
  assert.equal((await resultScreen({active:false, restore:true, storage:ui.storage})).restored, false);
});
