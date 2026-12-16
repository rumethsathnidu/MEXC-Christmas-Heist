# MEXC Christmas Heist

The game uses Cloudflare Workers Static Assets, a Worker for the API, and one D1 database for completed entries. No persistent server, Docker image or local database is deployed. Node.js is used for development tools and tests.

## Preview

Open `Christmas-Heist.html` for a standalone demo. Choose **Accept the mission**, complete the two X steps and tick each box. In demo mode you can enter without a profile. In an active campaign the game collects your display name and X username before play.

Move with WASD, arrow keys or the touch stick. Stand in the numbered circle and wait for dark windows and a green ring before pressing E or tapping Gift. Red means failure. M or Escape opens the map and pauses the game. Deliver all six gifts on one island to download the result card. Share on X opens the X composer with the result text. Download the card first and attach it in X. On devices that support file sharing, the separate Share image option sends the PNG and text to the app picker; the available apps and attachment handling depend on the device.

The six-house island fills the available space while reserving room for the HUD and touch controls. New missions use a vertical island on narrow or portrait screens and a horizontal island on wide landscape screens. Mobile Santa is larger for visibility. Each mission keeps its chosen layout when resized or rotated, so movement, house positions and replay verification remain consistent; the camera continues to fit the whole island.

## Development

Use Node 22.13 or later and npm. Run these commands from the project directory.

```sh
npm ci
npm run check
npm run db:local
npm run dev
```

The check rebuilds the standalone file, runs the tests, and performs an offline Wrangler deployment dry run. The tests use an in-memory SQLite adapter for the D1 interface. Use Wrangler to verify actual bindings locally before launch. Only `public/` is exposed as static assets. Wrangler bundles `worker.mjs`, `campaign.json` and the shared game logic separately.

## Settings

- Edit `campaign.json` and rebuild the standalone file with `npm run build`. In demo mode, Shift + E on the title screen opens a local editor. Save preview affects only the current browser. Export JSON to replace the project file.
- The public entry screen intentionally shows only the two participation steps. Publish the approved dates, terms and prizes on the linked X post. The sample values in the settings do not control campaign activation.
- The standalone file always stays in demo mode. Local development inherits `CAMPAIGN_ACTIVE` from `wrangler.jsonc`, which currently enables entry collection. Put `CAMPAIGN_ACTIVE="false"` in an ignored `.dev.vars` file for a local demo; active mode also requires a local signing secret and database migrations.
- The original artwork is preserved in the workspace. The project archive includes ready-to-use game assets. Image generation is unnecessary for deployment.

See [DEPLOY.md](DEPLOY.md) for D1 provisioning, signing keys, rollout and usage checks.
