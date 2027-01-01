# 3. Run and test

## What you need

- Node 24.
- `wrangler` 4 (`npm i -g wrangler`). No Cloudflare login is needed for local runs.
- The organisers' repo cloned **next to** this one, so the two folders are siblings:

```sh
git clone https://github.com/patryk-mc/wingman.git
git clone https://github.com/cognizant-ai-labs/agentic-web.git
```

Never commit or push anything in `agentic-web`. It is not ours.

## Run the whole thing locally

[../scripts/README.md](../scripts/README.md) has the exact commands. In short, these run at once:

| Port | What |
|---|---|
| 8080 | Main site. Open it as `http://127.0.0.1:8080/`, that exact address |
| 8081 | Juniper Café, at `http://localhost:8081/` |
| 8082 | Harbour Table, at `http://localhost:8082/` |
| 8083 | The Kiln Room, at `http://localhost:8083/` |
| 8787 | Square |
| 8799 | AI relay |
| 8790 | Scripted stand-in for the AI model |

Three things catch people out:

- The main site is served from `.dev/site`, a generated copy. After **every** change in `site/`, run `node scripts/dev-build.mjs ../agentic-web/skills/agentify-website` and reload.
- The three places share their booking only with `http://127.0.0.1:8080`. Opening the main site as `localhost:8080` makes booking fail.
- The square sends people who open a profile's agent address to the main site, so start it with `--var SITE_ORIGIN:http://127.0.0.1:8080`. Without that, a local square points at the planned live address.

## Use the real AI model locally

The scripted stand-in gives sensible but canned answers. To use Cloudflare Workers AI instead, follow "Use the real AI model" in [../scripts/README.md](../scripts/README.md). The key goes only in `workers/relay/.dev.vars`.

## Tests

From the `wingman` folder:

```sh
node --test "site/tests/*.test.mjs" "cafe/tests/*.test.mjs" "harbour/tests/*.test.mjs" "kiln/tests/*.test.mjs"
(cd workers/relay && npm test)
(cd workers/square && npm test)
```

All must pass before a push. One test in `site/tests/agentified.test.mjs` is marked `todo` on purpose; leave it.

## Rebuild the network files

After changing `site/wingman.hocon` or `site/agent-manifest.json`:

```sh
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs site/wingman.hocon --manifest site/agent-manifest.json
```

For the places, the same with `cafe/juniper_cafe.hocon`, `harbour/harbour_table.hocon` or `kiln/kiln_room.hocon`, and the `agent-manifest.json` in that folder. Add `--check` to see whether the built files are up to date without writing. Three warnings on the main site are expected: the length of the wingman's instructions, `link_slots`, and `peer_policy` being open. Harbour Table and The Kiln Room warn that they have no `cruse` block, which is on purpose: their agents only answer in words.

## The organisers' checker

This is the automated check that decides whether the entry counts. Run it after any change to the page's structure, the chat, the agents or the manifest. With the local stack up, from the `agentic-web` folder:

```sh
node conformance/check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only
node conformance/check_site.mjs http://localhost:8081/ --local-site --scripted-only
node conformance/check_site.mjs http://localhost:8082/ --local-site --scripted-only
node conformance/check_site.mjs http://localhost:8083/ --local-site --scripted-only
```

Each takes a few minutes and must end with `Result: PASS`. Locally it can't test a real model. On the deployed site, run it without `--local-site --scripted-only`.

## Deploy

Only Patryk deploys; it needs his Cloudflare login (a Cloudflare account used for Wingman only). Everything is live since 1 Jan 2027, and the real addresses are already in the files (`scripts/addresses.json`).

To deploy a change:

```
cd workers/square && wrangler d1 execute wingman-square --remote --file=schema.sql   # only when schema.sql changed
cd deploy && wrangler deploy -c wingman-harbour.jsonc   # Harbour Table, from harbour/
cd deploy && wrangler deploy -c wingman-kiln.jsonc      # The Kiln Room, from kiln/
cd deploy && wrangler deploy -c wingman-cafe.jsonc      # Juniper Café, from cafe/
cd deploy && wrangler deploy -c wingman-date.jsonc      # the main site, from site/, after the three places
cd workers/square && wrangler deploy                    # straight after the site, every time
cd workers/relay && wrangler deploy                     # only when the relay changed
```

The four sites are static files served by Cloudflare Workers (Cloudflare has folded Pages into Workers). The `.assetsignore` in each folder keeps tests out of the upload. The relay's key is a secret on Cloudflare (`wrangler secret put PROVIDER_API_KEY`), never a file in the repo. After a deploy, run the checker on the live address without `--local-site --scripted-only`. If an address ever changes, run `scripts/set-addresses.mjs`, rebuild the network files and deploy everything again.
