import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync("public/game.mjs", "utf8");
const victory = source.slice(source.indexOf("async function victory()"), source.indexOf("function cardCanvas()"));
async function resultScreen(navigator) {
  const elements = Object.fromEntries(["save", "share", "share-image", "share-status", "back"].map(id => [id, {}]));
  const downloads = [], opened = [];
  const context = vm.createContext({
    navigator, File, Math, Error, Number, Promise,
    submission: undefined, state: "won", number: null,
    config: { active: false }, profile: null, village: { houses: Array(6) },
    log: [], token: undefined, panel() {}, source() {}, home() {},
    $: id => elements[id],
    cardCanvas: () => ({ toBlob: callback => callback(new Blob(["result"], { type: "image/png" })) }),
    downloadCard: file => downloads.push(file),
    window: { open: (...args) => opened.push(args) },
  });
  await vm.runInContext(victory + "\nvictory()", context);
  return { elements, downloads, opened };
}

test("result sharing passes a prepared PNG and tweet text to the native share sheet", async () => {
  let shared;
  const ui = await resultScreen({ canShare: ({ files }) => files[0].type === "image/png", share: async data => { shared = data; } });
  await ui.elements["share-image"].onclick();
  assert.equal(shared.files[0].name, "MEXC-Christmas-Heist.png");
  assert.match(shared.text, /6 gifts.*demo mode/);
  assert.equal(ui.opened.length, 0);
  assert.equal(ui.downloads.length, 0);
  assert.equal(ui.elements["share-image"].disabled, false);
});

test("unsupported file sharing keeps download separate from the X composer", async () => {
  const ui = await resultScreen({});
  await ui.elements.share.onclick();
  assert.equal(ui.downloads.length, 0);
  assert.equal(ui.elements["share-image"].hidden, true);
  await ui.elements.save.onclick();
  assert.equal(ui.downloads.length, 1);
  assert.match(new URL(ui.opened[0][0]).searchParams.get("text"), /#MEXCChristmasHeist/);
  assert.match(ui.elements["share-status"].textContent, /Attach/);
});

for (const name of ["AbortError", "NotAllowedError"]) {
  test(`native share ${name} does not unexpectedly open X or download`, async () => {
    const ui = await resultScreen({ canShare: () => true, share: async () => { throw Object.assign(new Error(), { name }); } });
    await ui.elements["share-image"].onclick();
    assert.equal(ui.opened.length, 0);
    assert.equal(ui.downloads.length, 0);
    assert.equal(ui.elements["share-image"].disabled, false);
    if (name === "NotAllowedError") {
      await ui.elements.share.onclick();
      assert.equal(ui.opened.length, 1);
      assert.equal(ui.downloads.length, 0);
      assert.equal(ui.elements["share-image"].hidden, true);
    }
  });
}


test("Share on X opens X directly even when native file sharing is supported", async () => {
  let nativeCalls = 0;
  const ui = await resultScreen({ canShare: () => true, share: async () => { nativeCalls++; } });
  await ui.elements.share.onclick();
  assert.equal(nativeCalls, 0);
  assert.equal(ui.downloads.length, 0);
  assert.equal(ui.opened.length, 1);
  assert.equal(new URL(ui.opened[0][0]).origin, "https://x.com");
  assert.match(new URL(ui.opened[0][0]).searchParams.get("text"), /6 gifts.*demo mode/);
});
