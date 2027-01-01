// Makes a copy of the main site that points at local servers, for trying everything
// on one machine. The published site in site/ always holds the production addresses.
//
//   node scripts/dev-build.mjs <path to agentic-web/skills/agentify-website>
//
// It writes .dev/site, then builds its network file with the organisers' build script.
// Serve it with the skill's server:
//   node <skill>/scripts/serve_site.mjs .dev/site --port 8080 --open-as 127.0.0.1

import { execFileSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Production address → local address. */
const LOCAL = {
  "https://wingman-cafe.trywingman.workers.dev": "http://localhost:8081",
  "https://wingman-harbour.trywingman.workers.dev": "http://localhost:8082",
  "https://wingman-kiln.trywingman.workers.dev": "http://localhost:8083",
  "https://wingman-relay.trywingman.workers.dev/v1": "http://localhost:8799/v1",
};

class DevBuild {
  static run(skillDir) {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const out = join(root, ".dev", "site");
    rmSync(out, { recursive: true, force: true });
    cpSync(join(root, "site"), out, { recursive: true });
    for (const name of ["wingman.hocon", "agent-manifest.json"]) {
      let text = readFileSync(join(out, name), "utf8");
      for (const [from, to] of Object.entries(LOCAL)) {
        text = text.split(from).join(to);
      }
      writeFileSync(join(out, name), text);
    }
    execFileSync("node", [
      join(skillDir, "scripts", "build_network.mjs"),
      join(out, "wingman.hocon"),
      "--manifest", join(out, "agent-manifest.json"),
    ], { stdio: "inherit" });
    console.log(`\nLocal copy written to ${out}`);
  }
}

if (!process.argv[2]) {
  console.error("Usage: node scripts/dev-build.mjs <path to agentic-web/skills/agentify-website>");
  process.exit(2);
}
DevBuild.run(resolve(process.argv[2]));
