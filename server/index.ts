import { resolve } from "node:path";
import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 8787);
const dataDir = process.env.DATA_DIR ?? resolve(import.meta.dir, "..", "data");
const distDir = process.env.DIST_DIR ?? resolve(import.meta.dir, "..", "dist");
const bingMarket = process.env.BING_MARKET ?? "en-US";

const app = createApp({ dataDir, distDir, bingMarket });

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  maxRequestBodySize: 8 * 1024 * 1024,
  fetch: app.fetch,
  error(error) {
    console.error("[speeddial] server error", error);
    return Response.json({ error: "Internal server error." }, { status: 500 });
  },
});

console.log(`[speeddial] listening on http://0.0.0.0:${server.port} (data: ${dataDir})`);

const shutdown = () => {
  server.stop(true);
  app.close();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
