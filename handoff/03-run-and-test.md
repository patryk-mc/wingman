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

[../scripts/README.md](../scripts/README.md) has the exact commands. In short, five things run at once:

| Port | What |
|---|---|
| 8080 | Main site. Open it as `http://127.0.0.1:8080/`, that exact address |
| 8081 | Café, at `http://localhost:8081/` |
| 8787 | Square |
| 8799 | AI relay |
| 8790 | Scripted stand-in for the AI model |

Three things catch people out:

- The main site is served from `.dev/site`, a generated copy. After **every** change in `site/`, run `node scripts/dev-build.mjs ../agentic-web/skills/agentify-website` and reload.
- The café shares its booking only with `http://127.0.0.1:8080`. Opening the main site as `localhost:8080` makes booking fail.
- The square sends people who open a profile's agent address to the main site, so start it with `--var SITE_ORIGIN:http://127.0.0.1:8080`. Without that, a local square points at the planned live address.

## Use the real AI model locally

The scripted stand-in gives sensible but canned answers. To use Cloudflare Workers AI instead, follow "Use the real AI model" in [../scripts/README.md](../scripts/README.md). The key goes only in `workers/relay/.dev.vars`.

## Tests

From the `wingman` folder:

```sh
node --test "site/tests/*.test.mjs" "cafe/tests/*.test.mjs"
(cd workers/relay && npm test)
(cd workers/square && npm test)
```

All must pass before a push. One test in `site/tests/agentified.test.mjs` is marked `todo` on purpose; leave it.

## Rebuild the network files

After changing `site/wingman.hocon` or `site/agent-manifest.json`:

```sh
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs site/wingman.hocon --manifest site/agent-manifest.json
```

For the café, the same with `cafe/juniper_cafe.hocon` and `cafe/agent-manifest.json`. Add `--check` to see whether the built files are up to date without writing. Two warnings on the main site are expected: one about `link_slots`, one about `peer_policy` being open.

## The organisers' checker

This is the automated check that decides whether the entry counts. Run it after any change to the page's structure, the chat, the agents or the manifest. With the local stack up, from the `agentic-web` folder:

```sh
node conformance/check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only
node conformance/check_site.mjs http://localhost:8081/ --local-site --scripted-only
```

Each takes a few minutes and must end with `Result: PASS`. Locally it can't test a real model. On the deployed site, run it without `--local-site --scripted-only`.

## Deploy

Only Patryk deploys; it needs his Cloudflare login. The order is: create the D1 database and apply `workers/square/schema.sql`, deploy the two Workers, set the relay's key with `wrangler secret put PROVIDER_API_KEY`, deploy the two Pages sites, run `scripts/set-addresses.mjs` with the real addresses (this also sets the square's `SITE_ORIGIN`), rebuild both network files, redeploy the sites and the square, then run the checker on the live address.
