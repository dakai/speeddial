// Regenerate src/data/dashboard-icons.json from the upstream Dashboard Icons repo.
// Run: bun scripts/gen-dashboard-icons.mjs
// The picker stores the jsDelivr SVG URL for the chosen file. For a dark tile
// surface, upstream's "-light" variant is the one drawn for dark backgrounds.
import { writeFileSync } from "node:fs";

const TREE_URL =
  "https://api.github.com/repos/homarr-labs/dashboard-icons/git/trees/main?recursive=1";

const NAME_FIXES = new Map([
  ["truenas", "TrueNAS"],
  ["github", "GitHub"],
  ["youtube", "YouTube"],
  ["pi-hole", "Pi-hole"],
  ["nextcloud", "Nextcloud"],
  ["plex", "Plex"],
  ["wordpress", "WordPress"],
  ["postgresql", "PostgreSQL"],
  ["mysql", "MySQL"],
  ["mariadb", "MariaDB"],
  ["jellyfin", "Jellyfin"],
  ["kavita", "Kavita"],
  ["jackett", "Jackett"],
  ["hacker-news", "Hacker News"],
  ["ycombinator", "Hacker News"],
]);

function displayName(slug) {
  if (NAME_FIXES.has(slug)) return NAME_FIXES.get(slug);
  return slug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

const response = await fetch(TREE_URL, {
  headers: { Accept: "application/vnd.github+json", "User-Agent": "speeddial-icon-index" },
});
if (!response.ok) throw new Error(`GitHub tree request failed: ${response.status}`);
const data = await response.json();
if (data.truncated) throw new Error("GitHub tree response was truncated. Aborting.");

const byBase = new Map();
for (const entry of data.tree) {
  if (!entry.path.startsWith("svg/") || !entry.path.endsWith(".svg")) continue;
  const file = entry.path.slice("svg/".length);
  const stem = file.slice(0, -".svg".length);
  let base = stem;
  let variant = "base";
  if (stem.endsWith("-light")) {
    base = stem.slice(0, -"-light".length);
    variant = "light";
  } else if (stem.endsWith("-dark")) {
    base = stem.slice(0, -"-dark".length);
    variant = "dark";
  }
  const found = byBase.get(base) ?? {};
  found[variant] = file;
  byBase.set(base, found);
}

const index = [...byBase.entries()]
  .map(([base, variants]) => [displayName(base), variants.light ?? variants.base ?? variants.dark])
  .sort((a, b) => a[0].localeCompare(b[0]));

const out = new URL("../src/data/dashboard-icons.json", import.meta.url);
writeFileSync(out, JSON.stringify(index));
console.log(`Wrote ${index.length} Dashboard Icons entries to ${out.pathname}`);
