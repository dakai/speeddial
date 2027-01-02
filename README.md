# Bujo Mark

Self-hosted productive homepage: link collections, a bullet journal with tasks, notes, and events, and a daily Bing background. GitHub Actions builds the image, and TrueNAS runs the container.

## Features

- Collections in a sidebar. Each collection is one page of links.
- Sections in a responsive grid. Each section holds rectangular link tiles.
- Section settings rename a section and switch its layout: Tile (grid of cards) or Stack (compact one-column rows).
- Add, edit, and delete collections, sections, and links from the UI.
- Drag a link tile to reorder it in its section, move it to another section, or append it to the end of a section.
- Drag a section header to reorder sections within the collection.
- Link tiles use one translucent surface with 6px corners. A tile shows an emoji, an image URL, an uploaded icon, or an uploaded thumbnail.
- Tile layout shows a link's screenshot (captured or uploaded thumbnail) when present; Stack layout always shows the icon.
- Background settings: choose Bing daily, Wikimedia Commons Picture of the Day, Lorem Picsum daily, Wallhaven top wallpaper, or a custom uploaded/http(s) image. Settings persist in SQLite (`/api/background/settings`). Remote images are cached under `${DATA_DIR}/backgrounds/<source>/`.
- The Edit link dialog can search 3,000+ Dashboard Icons (homarr-labs/dashboard-icons, Apache-2.0) and apply a service logo as the icon. Icons load from the jsDelivr CDN. Regenerate the search index with `bun scripts/gen-dashboard-icons.mjs`.
- The Edit link dialog can capture a page screenshot as the tile thumbnail. The server uses local headless Chromium when it is installed (the container image includes Chromium), otherwise it uses Microlink for public URLs. Local network URLs need local Chromium or the Upload button.
- Bing daily is the default background source. The server fetches and caches the daily image in the data volume; other selected sources fall back to Bing when unavailable.
- The accent color (date label, task bullets, calendar dots, focus rings, highlights, brand mark, background glow) is derived from the current background image in the browser: the image is downscaled to 64×64, pixels are weighted by saturation and mid-lightness, binned by hue, and the strongest hue band wins. The result is clamped to a vivid range and lightened until it has at least 4.5:1 contrast on the dark panel. The computed theme is cached per background image URL in `localStorage`; a grayscale image or load failure falls back to the default blue `#7f9cff`.
- Persistent right-side bullet journal panel: calendar, todo list (tasks), notes, and events. Add, edit, complete, and delete entries. Undone tasks from earlier days auto-migrate to today (`>` on the old day, a carried task with a "from" label on today). Done tasks stay on their day. Events and notes stay on their day.
- SQLite storage at `${DATA_DIR}/speeddial.db` and uploaded images at `${DATA_DIR}/uploads/`.
- First start seeds a Home collection with the NAS services.

## Bullet journal API

The todo API is available for agents and scripts. All dates are `YYYY-MM-DD` in the server timezone (`TZ`, set to `Asia/Hong_Kong` on the NAS). A task is `kind: "task"` with `status`: `open`, `done`, `migrated`, or `dropped`. `event` and `note` entries always have `status: "open"`.

- `GET /api/todo?day=YYYY-MM-DD&month=YYYY-MM` — entries for `day` (default today), plus a `calendar` map of `{ "YYYY-MM-DD": entryCount }` for `month` (default the day's month). This call runs auto-migration: every open task with `day < today` becomes `migrated` and a copy is added to today with `migratedFrom` set to the old day.
- `POST /api/todo` — body `{ kind?, text, day?, status? }`. `kind` defaults to `task`; `day` defaults to today. Returns `{ entry }` with status 201.
- `PATCH /api/todo/:id` — body with any of `text`, `kind`, `status`, `day`. Returns `{ entry }`.
- `DELETE /api/todo/:id` — deletes the entry. Returns `{ ok: true }`.
- `POST /api/todo/migrate` — runs auto-migration now. Returns `{ today, migrated, entries }`.

Background endpoints:

- `GET /api/background` — current background `{ date, title, copyright, copyrightLink, imageUrl, source }`.
- `GET /api/background/settings` — `{ source, customUrl }`.
- `PUT /api/background/settings` — body `{ source, customUrl? }`; `source` is `bing`, `wikimedia`, `picsum`, `wallhaven`, or `custom`. Custom needs an uploaded `/uploads/...` path or an http(s) image URL.
- `POST /api/screenshot` — body `{ url }`; captures the page with local Chromium (installed in the container) or Microlink for public URLs, returns `{ url }`.

Example:

```sh
curl -s http://192.168.10.207:8095/api/todo
curl -s -X POST http://192.168.10.207:8095/api/todo \
  -H 'Content-Type: application/json' -d '{"text":"Renew passport","kind":"task"}'
curl -s -X PATCH http://192.168.10.207:8095/api/todo/<id> \
  -H 'Content-Type: application/json' -d '{"status":"done"}'
```

## Local test

```sh
bun install
bun run build
DATA_DIR=./data PORT=8787 bun run start
```

Open `http://localhost:8787`.

For frontend development, run the API and Vite in two terminals:

```sh
DATA_DIR=./data PORT=8787 bun run dev:server
bun run dev:web
```

Open `http://localhost:5173`. Vite proxies `/api` and `/uploads` to port 8787.

Checks:

```sh
bun test
bun run typecheck
bun run build
```

## Container

```sh
docker compose up --build -d
```

The container listens on port 8080 and stores all state in `/data`.

## GitHub image

The workflow `.github/workflows/image.yml` runs on each push to `main`. It builds `linux/amd64` and pushes these tags to `registry.answer42.xyz/speeddial`:

- `latest`
- `sha-<short>`
- `sha-<full>`

The workflow needs repository secrets `REGISTRY_USERNAME` and `REGISTRY_PASSWORD` for `registry.answer42.xyz`.

## TrueNAS deployment

Use `deploy/truenas-compose.yaml` as the base for a custom app. Before the first start, create the data directory and give it to the container user (uid 1000):

```sh
mkdir -p /mnt/nashdd/appdata/speeddial/data
chown -R 1000:1000 /mnt/nashdd/appdata/speeddial/data
```

Add a TrueNAS app registry credential for `https://registry.answer42.xyz` before the first pull. The deployed app uses:

- App name: `speeddial`
- Container: `ix-speeddial-speeddial-1`
- Image: `registry.answer42.xyz/speeddial:sha-<full commit>`
- Port: `8095` on the NAS
- Data volume: `/mnt/nashdd/appdata/speeddial/data:/data`

Open `http://192.168.10.207:8095`.

To deploy a new build, change the image tag to the new full `sha-<commit>` tag and update the app. To re-pull a floating `:latest` tag, run `midclt call app.pull_images speeddial` on the NAS.

## Notes

- This is a standalone web app, not a browser extension. Set it as the browser start page or homepage.
- The app has no login. Run it on the LAN or a trusted tailnet only.
- The server contacts only `www.bing.com` for the daily background. It does not fetch favicons or thumbnails for links.
