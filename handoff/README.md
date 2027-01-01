# Wingman handoff: start here

This folder tells a new person, or their AI agent, everything needed to understand and edit Wingman. Read the files in order. Each is short.

| File | What it covers |
|---|---|
| [01-product.md](01-product.md) | What Wingman is and what a visitor does, step by step |
| [02-architecture.md](02-architecture.md) | The five parts, how the agents connect, and a map of every file |
| [03-run-and-test.md](03-run-and-test.md) | Run it on your machine, run the tests, run the organisers' checker |
| [04-rules.md](04-rules.md) | What must never be broken, and why |
| [05-status.md](05-status.md) | What works, what is untested, what is still open |
| [06-submission.md](06-submission.md) | Draft Devpost text, screenshot list, video outline |
| [07-video-script.md](07-video-script.md) | What to say and show, with timings |
| [08-testers.md](08-testers.md) | How to find testers, what to ask, a results table |
| [Wingman-How-It-Works.pdf](Wingman-How-It-Works.pdf) | The same story in eight pages with diagrams. Written before the wingman-first redesign and the person cards, so its screens and steps are out of date |

## Links

| What | Where |
|---|---|
| This repo | https://github.com/patryk-mc/wingman |
| Organisers' repo (runtime, checker, skill, spec) | https://github.com/cognizant-ai-labs/agentic-web |
| The spec we follow | `docs/` in the organisers' repo |
| The Stage 1 checker judges run | `conformance/check_site.mjs` in the organisers' repo |
| The skill every site here was built with | `skills/agentify-website/` in the organisers' repo |
| Live main site | `https://wingman-date.trywingman.workers.dev` (deployed 1 Jan 2027) |
| Live Juniper Café (coffee, Old town) | `https://wingman-cafe.trywingman.workers.dev` (deployed 1 Jan 2027) |
| Live Harbour Table (dinner, Riverside) | `https://wingman-harbour.trywingman.workers.dev` (deployed 1 Jan 2027) |
| Live Kiln Room (pottery, Old town) | `https://wingman-kiln.trywingman.workers.dev` (deployed 1 Jan 2027) |
| Live AI relay | `https://wingman-relay.trywingman.workers.dev` |
| Live square | `https://wingman-square.trywingman.workers.dev` |
| The free AI | Cloudflare Workers AI, on Patryk's Cloudflare account. Its free allowance is 10,000 "neurons" a day |
| Hackathon page | Open Agentic Web Challenge on Devpost. Read `/rules` and `/updates` there in a browser |

All six addresses are live. `scripts/addresses.json` holds the current values, and `scripts/set-addresses.mjs` changes them everywhere at once.

## Dates

- Submit on Sunday 10 January 2027. The deadline is Monday 11 January, 8:00 am Pacific.
- The site must stay up until about 19 January, while judges look at it.

## Who does what

- Patryk owns the code, the Cloudflare account and the GitHub repo.
- The teammate owns the story, the video, the screenshots, the Devpost text and any real testers.
- Either may edit the code. See "How to work in this repo" in [04-rules.md](04-rules.md).

## The three things to know before editing

1. **The organisers' checker must keep passing.** It is automated and decides whether the entry counts. [04-rules.md](04-rules.md) says what it looks at.
2. **Never edit `site/runtime/` or `cafe/runtime/`.** They are the organisers' code and must stay identical to their copy.
3. **No secrets in the repo.** The only secret is the AI provider key. It lives in `workers/relay/.dev.vars` locally and in `wrangler secret put` when deployed. Git ignores `.dev.vars`.
