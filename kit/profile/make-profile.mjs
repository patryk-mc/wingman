#!/usr/bin/env node
// Builds the two files of a Wingman profile from a small JSON file of your answers.
// Usage: node make-profile.mjs my-answers.json [output folder]
// It uses the same template as the Wingman site, so the result passes the site's checks.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ProfileTemplate } from "../../site/js/profile-template.js";

const [answersPath, outDir = "."] = process.argv.slice(2);
if (!answersPath) {
  console.error("Usage: node make-profile.mjs my-answers.json [output folder]");
  process.exit(1);
}

const answers = JSON.parse(readFileSync(answersPath, "utf8"));
const fields = ProfileTemplate.clean(answers);
const problem = ProfileTemplate.problem(fields);
if (problem) {
  console.error(`Can't build the profile: ${problem}`);
  process.exit(1);
}

const id = ProfileTemplate.makeId(fields.name, "");
const { manifest, network } = ProfileTemplate.build(id, answers);
const networkFile = `${ProfileTemplate.networkName(id)}.network.json`;
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "agent-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(join(outDir, networkFile), `${JSON.stringify(network, null, 2)}\n`);
console.log(`Wrote agent-manifest.json and ${networkFile} to ${outDir}`);
console.log(`Once hosted, your profile's address is: https://<your host>/<folder>/${ProfileTemplate.networkName(id)}`);
