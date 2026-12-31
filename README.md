# Speed Dial

Self-hosted homepage with a Speed Dial 2 style UI. GitHub Actions builds the image, and TrueNAS runs the container.

## Features

- Collections in a sidebar. Each collection is one page of links.
- Sections in a responsive grid. Each section holds rectangular link tiles.
- Add, edit, and delete collections, sections, and links from the UI.
- Link tiles use an emoji, an image URL, an uploaded icon, or an uploaded thumbnail. An accent color fills tiles without a thumbnail.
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

The workflow `.github/workflows/image.yml` runs on each push to `main`. It builds `linux/amd64` and pushes these tags to GHCR:

- `ghcr.io/dakai/speeddial:latest`
- `ghcr.io/dakai/speeddial:sha-<short>`
- `ghcr.io/dakai/speeddial:sha-<full>`

## TrueNAS deployment

Use `deploy/truenas-compose.yaml` as the base for a custom app. Before the first start, create the data directory and give it to the container user (uid 1000):

```sh
mkdir -p /mnt/nashdd/appdata/speeddial/data
chown -R 1000:1000 /mnt/nashdd/appdata/speeddial/data
```

The app publishes port 8095 on the NAS. Open `http://192.168.10.207:8095`.

To pin a release, replace `:latest` with the full `sha-<commit>` tag from the workflow run.

## Notes

- This is a standalone web app, not a browser extension. Set it as the browser start page or homepage.
- The app has no login. Run it on the LAN or a trusted tailnet only.
- The server contacts only `www.bing.com` for the daily background. It does not fetch favicons or thumbnails for links.
