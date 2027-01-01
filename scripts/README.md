# Run everything on one machine

This runs all the parts locally with a scripted stand-in for the AI. You need no key and no account. You need Node 24 and wrangler 4. The `agentic-web` repository must sit next to the `wingman` folder.

Set up once, from the `wingman` folder:

```sh
printf 'PROVIDER_API_KEY=local-fake\n' > workers/relay/.dev.vars
(cd workers/square && wrangler d1 execute wingman-square --local --file=schema.sql)
```

The first line replaces any key already in `workers/relay/.dev.vars`. Git ignores that file.

Then start each part in its own terminal, from the `wingman` folder:

```sh
# 1. The square, on port 8787
cd workers/square && wrangler dev --port 8787 --var SITE_ORIGIN:http://127.0.0.1:8080

# 2. The scripted AI provider, on port 8790
node scripts/fake-provider.mjs --bodies .dev/provider-bodies.jsonl

# 3. The AI relay, on port 8799
cd workers/relay && wrangler dev --port 8799 --inspector-port 9230 --var UPSTREAM_URL:http://127.0.0.1:8790/v1 --var PER_VISITOR_DAILY_CAP:100000 --var DAILY_REQUEST_CAP:100000

# 4. The café, on port 8081
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs cafe --port 8081 --open-as localhost

# 5. Harbour Table, on port 8082, and The Kiln Room, on port 8083
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs harbour --port 8082 --open-as localhost
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs kiln --port 8083 --open-as localhost

# 6. The main site, on port 8080
node scripts/dev-build.mjs ../agentic-web/skills/agentify-website
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs .dev/site --port 8080 --open-as 127.0.0.1
```

Open http://127.0.0.1:8080/. Use that exact address, because the three places share their booking only with it.

Run `dev-build.mjs` again after every change in `site/`. The served copy is `.dev/site`. Run it once before step 2, because it creates the `.dev` folder.

The relay needs its own `--inspector-port`. Without it, two wrangler processes can pick the same debug port and one stops.

## Try failures

The scripted provider can misbehave on request:

```sh
curl -X POST http://localhost:8790/control -d '{"mode":"skip"}'
```

- `normal`: sensible answers.
- `skip`: the wingman invents a report without going on the date.
- `manipulate`: the other wingman tries to give yours instructions.
- `profile-down`: the other wingman's model calls fail.

The page must show no report in the last three.

A small real model also slips in smaller ways. These modes do the same:

| Mode | What the model does | What the page must show |
|---|---|---|
| `chatty` | Greeting, markdown and a closing line around the report | The report |
| `json` | The report as JSON in a code fence | The report |
| `no-format` | A paragraph, and the six lines only when asked again | The report |
| `double-call` | Two calls to the date tool in one message | The report, after one contact in each round |
| `text-tool` | The tool call written as text, both times | The date didn't happen |
| `text-tool-once` | The same, but a real call when told again | The report, after one contact in each round |
| `empty` | Nothing after the date, and nothing when asked again | The exchange, with no verdict |
| `think` | `<think>` blocks from both wingmen | The report, without the thinking |
| `slow` | 20 seconds for every answer | The report, after almost four minutes, close to the limit for one date |
| `tool-args` | A field the date tool doesn't have | The report, with the questions as plain words |
| `tool-args-text` | Words instead of JSON for the date tool | The report, with the questions as plain words |
| `profile-chatty` | Markdown, a greeting and a compliment from the other wingman | The report, and no catfish warning |
| `sloppy-plan` | Typed in the chat, "plan my first date with ...": a plan of its own with "3:00 pm", "€8" and the café's name, and no slot | The plan at the right time and price |
| `place-down` | Harbour Table's agent gets no model | The other two compared, and Harbour Table "didn't answer" |

To see a used-up allowance, start the relay with `--var DAILY_REQUEST_CAP:0`.

With `--bodies`, every request the provider receives is written to that file. Search it to check that no private dealbreaker was sent.

## Use the real AI model instead of the scripted one

The relay is set up for Cloudflare Workers AI. To try it locally:

1. In the Cloudflare dashboard, create an API token from the "Workers AI" template, and note your account id.
2. Open `workers/relay/.dev.vars`. Put the token after `PROVIDER_API_KEY=`, and add a second line `UPSTREAM_URL=https://api.cloudflare.com/client/v4/accounts/<your account id>/ai/v1`. Git ignores this file. Don't put the token anywhere else.
3. Stop the relay and start it without the `--var UPSTREAM_URL` part:

```sh
cd workers/relay && wrangler dev --port 8799 --inspector-port 9230
```

The scripted provider is then not used. The free plan allows 10,000 neurons a day, which is a few dozen dates.

## Other scripts

- `fake-date.mjs` and `fake-people.mjs` hold what the scripted provider says on a date and in a made-up person's chat.
- `dev-build.mjs` makes the local copy of the main site.
- `set-addresses.mjs` replaces the placeholder web addresses after deployment.
