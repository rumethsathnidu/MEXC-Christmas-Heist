# MEXC Christmas Heist

Guide Santa around Frostfall Island and deliver six gifts without getting caught. Play a practice round in your browser or [run the campaign locally](#run-locally). In an active campaign, a Cloudflare Worker verifies each successful run and records a unique six-digit lucky number in D1.

## Play the demo

Open [Christmas-Heist.html](Christmas-Heist.html) in a browser. The game and artwork are bundled in the file. Only the X links need internet access.

**For the latest campaign link**, run `npm run build` before opening or distributing the demo. The standalone file embeds a copy of [campaign.json](campaign.json) at build time.

1. Choose **Accept the mission**. Follow [@MEXC_SouthAsia](https://x.com/MEXC_SouthAsia), like and repost the campaign post, then tick both boxes.
2. Choose **Enter game** and **Start the heist**. Visit the six houses in any order.
3. Stand in a numbered circle. Wait for **dark windows and a green ring** before delivering. You can safely wait on red, but delivering on red ends the run.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Drag the stick |
| Deliver a gift | E | Tap **Gift** |
| Pause or resume | M or Esc | Tap **Map** or **Resume** |

The map shows Santa in white and remaining deliveries in gold. Switching tabs pauses play. Rotating the screen resizes the island without moving the houses.

Demo numbers start with `DEMO-`. The demo skips player registration, saves no entry and disables **Share on X**.

## Run locally

Use **Node.js 22.19.0 or later** to meet the pinned Wrangler version's minimum. Install dependencies from the project root with `npm ci`.

### Preview the game with Wrangler

The checked-in [wrangler.jsonc](wrangler.jsonc) enables entry collection. For a local demo, add this override to the Git-ignored `.dev.vars` file in the project root.

```dotenv
CAMPAIGN_ACTIVE="false"
```

Run `npm run dev` and open the URL Wrangler prints. Visit `/healthz` there to check for `{"ok":true,"active":false}`. Demo mode needs no signing secret or migrations. Opening `public/index.html` directly skips the Worker that serves `/config`.

### Test entry collection

Generate a local test secret with `openssl rand -hex 32`. Update `.dev.vars` with the following values, replacing the placeholder with the generated output.

```dotenv
CAMPAIGN_ACTIVE="true"
RUN_SECRET="<generated value>"
```

Stop the dev server if it is running, then apply both migrations and restart it.

```sh
npm run db:local
npm run dev
```

Expect `{"ok":true,"active":true}` at `/healthz`. This checks both the `entries` and `result_shares` tables in local D1. If setup fails, check that `RUN_SECRET` has at least 32 characters and both migrations ran. Keep the test secret separate from production.

## Configure a campaign

- **Campaign post** — Set `post` in [campaign.json](campaign.json) to an HTTPS status link for `@MEXC_SouthAsia`. The game strips tracking parameters. The optional `CAMPAIGN_POST` Worker variable overrides the hosted link. Check the effective URL at `/config`.
- **Dates and prizes** — Publish the approved terms, dates and prizes on the linked post. The entry screen shows the two X tasks. The other JSON fields are for preview and do not schedule entries or draw winners.
- **Demo editor** — Press **Shift + E** on the demo title screen. **Save preview** applies changes in that browser. To update the project, use **Export JSON**, replace `campaign.json` and run `npm run build`.
- **Opening and closing** — Set `CAMPAIGN_ACTIVE` to `"true"` to accept entries or `"false"` to close them. Closing entries, changing the post or rotating `RUN_SECRET` interrupts unfinished runs. Use a separate D1 database per campaign because handle uniqueness applies across the database.

## Live entries and sharing

Players enter a display name of up to 30 characters and an X username of 1–15 letters, digits or underscores. A leading `@` is optional. Each handle can receive one entry, regardless of case. Organizers must verify account ownership and the X actions before awarding prizes.

- **Start** — `POST /start` issues a signed run and a seed for the house lights. The one-hour deadline continues while the game is paused. Reloading loses unfinished progress.
- **Finish** — After the sixth delivery, `POST /finish` replays the input log in batches. Only a completed run creates an entry. If **Entry pending** appears, choose **Retry** before leaving the page. Retrying the same run returns the same number.
- **Return** — The browser saves completed results and the private proof in the tab's session storage when available. Refreshing that tab restores the result while the same campaign is active.

### Share a result

**Share on X** uploads the winning card through `POST /share` before opening the X composer. The card **publicly displays the player's name, handle and lucky number**, even if they cancel the post. The game never publishes to X automatically.

D1 stores one immutable 1280 × 720 PNG per shared entry, up to 512 KiB. Retries reuse the same `/results/<id>` page and `/results/<id>/image.png`. These URLs remain public after entries close and can stay cached for 24 hours. The entry record is authoritative because the browser supplies the image.

To test a link preview, use a public HTTPS deployment and check that both URLs load without signing in. X controls when the preview appears. The composer receives a link, with no native photo attachment.

## Development and deployment

| Path | Purpose |
| --- | --- |
| [public/](public/) | Hosted HTML, CSS, browser game, artwork and static response headers |
| [public/game.mjs](public/game.mjs) | Canvas rendering, audio, controls, submission and sharing |
| [public/world.mjs](public/world.mjs) | Shared movement, collisions, light timing, layout and replay rules |
| [worker.mjs](worker.mjs) | Configuration, health checks, signed runs, D1 writes and public results |
| [migrations/](migrations/) | D1 schemas for entries and result images |
| [build.mjs](build.mjs) | Inlines the game, styles, campaign settings and PNGs into the standalone HTML |

Edit the source files and regenerate `Christmas-Heist.html` with `npm run build`. Bump `worldVersion` in `public/world.mjs` when a change makes old replays incompatible.

Run `npm test` to rebuild the demo and test gameplay, controls, campaign flow, replay validation and result sharing. Worker tests use in-memory SQLite. Run `npm run check` to include a Wrangler deployment dry run.

**Before deploying**, follow [DEPLOY.md](DEPLOY.md) to verify the Cloudflare account, existing database ID, bindings and production secret. `npm run deploy` rebuilds the demo, applies pending **remote** migrations with `npm run db:remote`, then deploys the Worker and `public/` assets. Running Wrangler directly bypasses those npm prerequisites.
