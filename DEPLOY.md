# Cloudflare deployment

Use a **Workers** project with a D1 binding. Deploy from the directory containing `wrangler.jsonc`. Uploading the standalone HTML or just the public folder cannot provide official entries.

## 1. Prepare a database

```sh
npm ci
npm run check
npx wrangler login
npx wrangler d1 create mexc-christmas-heist
```

Set `database_id` in `wrangler.jsonc` to the returned database UUID. The checked-in ID refers to an existing database; confirm it belongs to the intended account before using it. Keep the binding name `DB`. If Wrangler offers to create a second config entry, keep the existing binding and replace its ID. For an existing D1 database, use its ID and name instead of creating another one. Use a separate database per campaign or staging environment.

```sh
npm run db:local
npm run dev
```

The local database is separate from production. To exercise live-mode logic locally, put a fresh random test value in an ignored `.dev.vars` file under `RUN_SECRET` and set `CAMPAIGN_ACTIVE="true"` in that file. Restart Wrangler. Never reuse the test key in production. Remove the overrides after testing.

## 2. Stage with entry collection off

Confirm the account, database, Worker name and X post URL before running these commands. Set `CAMPAIGN_ACTIVE` to the string `"false"` in `wrangler.jsonc` for staging; the checked-in configuration currently has it enabled. These commands change remote resources.

```sh
npm run db:remote
npm run deploy
npx wrangler secret put RUN_SECRET
```

Paste a fresh secret from a password manager, or generate one locally with `openssl rand -hex 32`. Store it only as a Worker secret. Its minimum length is 32 characters. Keep `CAMPAIGN_ACTIVE` set to the string `"false"` during staging. Check the deployed URL, both X links and `/healthz`. A demo health check returns `{"ok":true,"active":false}` and does not query D1. The active health check queries both the entries and result sharing tables, and reports missing sharing migrations.

## 3. Before enabling prizes

Test a separate staging Worker with its own D1 database and secret in active mode. Check mobile touch input, retry, all six gifts, the single Share on X button, public result page and image, X link preview, duplicate handles and interrupted submissions. Monitor Worker CPU, request counts and D1 metrics with realistic traffic. A dry run cannot confirm runtime quotas or peak concurrency.

After approval, change `CAMPAIGN_ACTIVE` in `wrangler.jsonc` to `"true"`, run `npm run check`, then `npm run deploy`. Verify that `/healthz` returns `active: true`. Use the same secret across deployments while runs are active. The optional `CAMPAIGN_POST` Worker variable overrides the project URL. Changing the X post, rotating the secret or closing the campaign interrupts submissions. To close, set the variable back to `"false"` and redeploy after allowing time for players to finish.

## Data and operating limits

The six-house map changes the replay simulation. Players with an older page or unfinished eight-house run must reload and start a new mission after this update. Existing completed entries remain in D1. Future incompatible map changes must also change `worldVersion` in `public/world.mjs`.

- X actions and username ownership are self-reported. Check them before awarding prizes. No X login, automatic social verification or Turnstile is configured.
- The Worker signs a one-hour run with Web Crypto. The token contains the profile and simulation state. Treat it as private and never log it. Failed runs do not write to D1. Reloading loses unfinished mission progress. Completed results and their private proof are retained in the current tab’s session storage for sharing after a refresh, when browser storage is available.
- The Worker checks the movement log in bounded batches at the end. Each batch uses a separate request. A repeated submission returns the same number for the same run. Unique constraints protect both the normalized handle and the random six-digit number. Replay validation cannot prove human play.
- The rate-limit binding allows 120 entry API requests per minute per IP per Cloudflare location. Test shared networks before launch. If the namespace ID is already used by another rate limiter in your account, assign an unused ID.
- Only completed entries are stored. For organizer review use the D1 console query below. Limit access to the database and set a retention period.

```sql
SELECT handle, name, number, datetime(created / 1000, 'unixepoch') AS completed_utc
FROM entries ORDER BY created;
```


## Enabling result image sharing

`npm run deploy` now rebuilds the standalone artifact and applies pending remote migrations (including `0002_result_shares.sql`) before deploying the Worker and assets. Direct `npx wrangler deploy` bypasses that hook, so apply migrations separately if you use it. The existing `DB`, `RUN_SECRET`, and `ENTRY_LIMIT` bindings are reused. `/share` and `/results/*` must remain in `assets.run_worker_first`, as configured in this version.

```sh
npm run db:remote
npm run deploy
```

Complete a live mission on the public HTTPS URL. Click **Share on X** and check that the composer contains the participation message, assigned lucky number, and `/results/<opaque-id>` link. That page and its `/image.png` URL must be publicly fetchable without login or a bot challenge. Their HTML contains `twitter:card=summary_large_image` and absolute image URLs. X controls whether and when a preview is displayed; it is not a native photo attachment. Do not post unless you intend to publish the test result.

Uploads are capped at 512 KiB, limited to one image per completed run, and use the existing request rate limit. Public reads are cached at each Cloudflare edge for up to 24 hours. Budget for database storage (up to roughly 512 MiB per 1,024 images, plus database overhead); move images to R2 if participation grows. Result pixels include the player's display name, handle, and lucky number. Sharing is initiated explicitly by the player. Public result links remain accessible when entry collection closes. Deleting a shared result requires deleting its `result_shares` row first; cached copies can remain for 24 hours and X may keep its own cached preview. Set a retention period before launch.
