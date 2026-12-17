# MEXC Christmas Heist

The game uses Cloudflare Workers Static Assets, a Worker for the API, and one D1 database for completed entries. No persistent server, Docker image or local database is deployed. Node.js is used for development tools and tests.

## Preview

Open `Christmas-Heist.html` for a standalone demo. Choose **Accept the mission**, complete the two X steps and tick each box. In demo mode you can enter without a profile. In an active campaign the game collects your display name and X username before play.

Move with WASD, arrow keys or the touch stick. Stand in the numbered circle and wait for dark windows and a green ring before pressing E or tapping Gift. Red means failure. M or Escape opens the map and pauses the game. Deliver all six gifts on one island to see your winning image and a single **Share on X** button. In a live mission, the button uploads that image once, then redirects to X with the participation message, lucky number and a public result link. The link includes large-image preview metadata; X controls preview fetching and display. The standalone demo does not upload images and its share button explains that a hosted live mission is required.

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


## Result image previews

The browser draws the winning screen at 1280×720 and uploads its PNG only when the player chooses **Share on X**. The Worker accepts uploads only with a completed run's signed proof, limits images to 512 KiB and stores one immutable image per entry in the existing D1 database. Repeated requests return the same opaque result URL. Public HTML and PNG responses are cached at the edge for a day; the private run proof is never included in the public URL or metadata.

`npm run deploy` rebuilds the standalone file and applies pending remote database migrations before publishing. For local development, apply migrations with `npm run db:local`. Direct `wrangler deploy` bypasses these npm prerequisites. No new service binding or X API credentials are required. Images consume D1 storage and reads/writes; this is suited to a small trial, and larger campaigns should move image bytes to object storage. The uploaded pixels are player-supplied and are not independent proof of winning; the entry record is authoritative.

A local or standalone URL cannot be fetched by X. To test the actual preview, finish a mission on the public HTTPS deployment, share it, and inspect the result link and its `/image.png` endpoint. The preview may not appear immediately in the composer. This flow does not attach a photo or publish a post automatically.

Completed live results are saved in the current tab's session storage so refreshing or returning from X restores the lucky number and share button. This retains the private run proof only in that browser session, never in the public result URL. Unfinished missions still restart on reload. Browsers that block session storage cannot restore completed results after a reload.
