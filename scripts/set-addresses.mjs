#!/usr/bin/env node
// Replaces the placeholder web addresses with the real ones, in every file that names them.
// Run it once, after the Cloudflare projects exist and you know their addresses:
//
//   node scripts/set-addresses.mjs \
//     --main https://<site worker>.<account>.workers.dev \
//     --cafe https://<cafe worker>.<account>.workers.dev \
//     --harbour https://<restaurant worker>.<account>.workers.dev \
//     --kiln https://<studio worker>.<account>.workers.dev \
//     --relay https://<worker>.<account>.workers.dev \
//     --square https://<worker>.<account>.workers.dev
//
// Leave an option out to keep that address as it is. Then rebuild the network files
// (see the README) and run the tests.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE = join(ROOT, "scripts", "addresses.json");

/** The files that name an address. Built files are rewritten too, then rebuilt. */
const FILES = [
  "site/agent-manifest.json",
  "site/wingman.hocon",
  "site/wingman.network.json",
  "site/js/config.js",
  "cafe/bridge/bridge-actions.js",
  "cafe/tests/bridge_actions.test.mjs",
  "harbour/bridge/bridge-actions.js",
  "harbour/tests/venue.test.mjs",
  "harbour/README.md",
  "kiln/bridge/bridge-actions.js",
  "kiln/tests/venue.test.mjs",
  "kiln/README.md",
  "site/tests/date.test.mjs",
  "site/tests/agentified.test.mjs",
  "cafe/README.md",
  "scripts/dev-build.mjs",
  "workers/square/wrangler.jsonc",
  "site/tests/hostile.test.mjs",
];

const current = JSON.parse(readFileSync(STATE, "utf8"));
const wanted = { ...current };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].replace(/^--/, "");
  const value = (args[i + 1] ?? "").replace(/\/+$/, "");
  if (!Object.hasOwn(current, key) || !/^https:\/\/[a-z0-9.-]+$/.test(value)) {
    console.error(`Bad option: ${args[i]} ${args[i + 1] ?? ""}. Use --main, --cafe, --harbour, --kiln, --relay or --square with an https origin.`);
    process.exit(1);
  }
  wanted[key] = value;
}

let changed = 0;
for (const file of FILES) {
  const path = join(ROOT, file);
  const before = readFileSync(path, "utf8");
  let after = before;
  for (const key of Object.keys(current)) {
    after = after.split(current[key]).join(wanted[key]);
  }
  if (after !== before) {
    writeFileSync(path, after);
    changed += 1;
    console.log(`updated ${file}`);
  }
}
writeFileSync(STATE, `${JSON.stringify(wanted, null, 2)}\n`);
console.log(changed ? "Done. Now rebuild the network files and run the tests." : "Nothing to change.");
