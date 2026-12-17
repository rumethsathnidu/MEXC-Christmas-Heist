import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { campaignPost } from "./public/world.mjs";
const read = (p) => readFileSync("public/" + p, "utf8");
const campaign = JSON.parse(readFileSync("campaign.json", "utf8"));
campaign.post = campaignPost(campaign.post);
if (!campaign.post) throw Error("Invalid campaign post URL");
const images = Object.fromEntries(
  readdirSync("public/art")
    .filter((n) => n.endsWith(".png"))
    .map((n) => [
      n.slice(0, -4),
      "data:image/png;base64," +
        readFileSync("public/art/" + n).toString("base64"),
    ]),
);
const script =
  "globalThis.heistCampaign=" +
  JSON.stringify(campaign).replaceAll("<", "\\u003c") +
  ";\n" +
  "globalThis.heistArt=" +
  JSON.stringify(images) +
  ";\n" +
  read("world.mjs").replaceAll("export ", "") +
  "\n" +
  read("game.mjs").replace(/^import [^;]+?from ["']\.\/world.mjs["'];?/, "");
const html = read("index.html")
  .replaceAll("art/santa.png", images.santa)
  .replaceAll(
    "art/mexc-logo-horizontal-white-dark.png",
    images["mexc-logo-horizontal-white-dark"],
  )
  .replace(
    '<link rel="stylesheet" href="style.css">',
    () => "<style>" + read("style.css") + "</style>",
  )
  .replace(
    '<script type="module" src="game.mjs"></script>',
    () => '<script type="module">' + script + "</script>",
  );
if (
  !html.includes('<script type="module">') ||
  html.includes('src="art/') ||
  html.includes('href="art/') ||
  html.includes("import {")
)
  throw Error("Standalone build has unresolved imports");
writeFileSync("Christmas-Heist.html", html);
