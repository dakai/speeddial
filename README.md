# Speed Dial

Self-hosted homepage with a Speed Dial 2 style UI. GitHub Actions builds the image, and TrueNAS runs the container.

## Features

- Collections in a sidebar. Each collection is one page of links.
- Sections in a responsive grid. Each section holds rectangular link tiles.
- Section settings rename a section and switch its layout: Tile (grid of cards) or Stack (compact one-column rows).
- Add, edit, and delete collections, sections, and links from the UI.
- Drag a link tile to reorder it in its section, move it to another section, or append it to the end of a section.
- Drag a section header to reorder sections within the collection.
- Link tiles use one translucent surface with 6px corners. A tile shows an emoji, an image URL, an uploaded icon, or an uploaded thumbnail.
- The Edit link dialog can search 3,000+ Dashboard Icons (homarr-labs/dashboard-icons, Apache-2.0) and apply a service logo as the icon. Icons load from the jsDelivr CDN. Regenerate the search index with `bun scripts/gen-dashboard-icons.mjs`.
- The Edit link dialog can capture a page screenshot as the icon. The server uses local headless Chromium when it is installed, otherwise it uses Microlink for public URLs. Local network URLs need local Chromium or the Upload button.
- Bing daily background image. The server fetches and caches it in the data volume.
- SQLite storage at `${DATA_DIR}/speeddial.db` and uploaded images at `${DATA_DIR}/uploads/`.
- First start seeds a Home collection with the NAS services.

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
