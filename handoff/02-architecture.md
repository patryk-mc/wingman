# 2. Architecture

## The parts

| Part | Folder | What it is | Hosting |
|---|---|---|---|
| Main site | `site/` | The page visitors use. Static files, no build step | Cloudflare Pages |
| Square | `workers/square/` | Published profiles, the list, yes signals, what a matched pair shares, the pair's plan and their messages | Cloudflare Worker with a D1 database |
| AI relay | `workers/relay/` | Sends visitors' AI requests to Cloudflare Workers AI with our token, up to a daily limit | Cloudflare Worker with a Durable Object counter |
| Juniper Café | `cafe/` | A fictional café's own site, with its own agent, free tables and booking | Cloudflare Worker, static files |
| Harbour Table | `harbour/` | A fictional restaurant's own site, the same way | Cloudflare Worker, static files |
| The Kiln Room | `kiln/` | A fictional pottery studio's own site, the same way | Cloudflare Worker, static files |
| Profile kit | `kit/profile/` | Builds the two profile files so anyone can host their own | Any static host |

## Where the agents run

Every agent runs inside the visitor's browser, in the organisers' runtime (`site/runtime/`). A profile or a café on the web is only a set of files: an agent's instructions plus what it may do. The browser downloads those files and runs that agent itself. Our servers never run an agent.

There are six agents in play:

| Agent | Defined in | Can do |
|---|---|---|
| `wingman` | `site/wingman.hocon` | Read the profile list, a profile and the match state. Put up to three picks on the page with a reason each, open a person's card, fill in the visitor's own profile from the chat. Call the selected profile (the `date` link slot). Hand work to `planner` |
| `planner` | `site/wingman.hocon` | Read the match state, have the places compared, propose a plan, record a booking, send a yes. Call the three places' agents |
| A profile's wingman | The profile's own network file, built from `site/js/profile-template.js` | Answer questions from the public profile. No tools |
| `juniper_host` | `cafe/juniper_cafe.hocon` | Give café facts, list free tables, book a table |
| `harbour_host` | `harbour/harbour_table.hocon` | The same for the restaurant |
| `kiln_keeper` | `kiln/kiln_room.hocon` | The same for the studio's sessions |

`*.hocon` is the source. `*.network.json` is built from it and must be rebuilt after any change (see [03-run-and-test.md](03-run-and-test.md)).

## How a date connects two agents

1. Page code compares the visitor's dealbreakers with the profile's published facts. No AI, nothing sent.
2. The visitor presses "Send my wingman" on the person's card and the page shows its own permission card. No other agent is called before the visitor allows it. The files of a profile hosted elsewhere are read earlier, when the visitor presses "Look at this profile".
3. Page code downloads the profile's two files once and runs the catfish check on them. The runtime is then given those same checked files.
4. A fresh engine, with no memory of earlier dates, runs five rounds. Each is one message to our wingman, whose only tool is one call to the approved profile. The runtime asks for consent before every call and allows a partner one call per message, so the permission card says "up to 5 messages" and page code counts them.
5. The profile's agent answers each time. Page code runs the catfish check on the answer before the wingman reads it. The conversation so far goes into the next round's message.
6. A round without an answer ends the date. The page shows what was said until then, and no report.
7. After the fifth round the wingman writes six fixed lines. For that it also gets the other person's public profile, to check the answers against, and the differences in the public facts that page code found. The page shows a report only if the profile's agent was really called and really answered in every round.

The guard and the order are in `site/js/date.js`. The rounds, prompts and limits are in `site/js/date-script.js`.

### What one date may use

| Limit | Value |
|---|---|
| Rounds, and contacts with the other profile | 5 |
| Model calls, both wingmen together | 16. A normal date makes 11: two in each round and one for the report |
| Tokens | 40,000, estimated at four characters each. A normal date with the scripted model sends about 6,500 |
| One question, one answer | 500 and 900 characters |
| Time | 75 seconds a step, 4 minutes in all |

## How two people write to each other

It opens only after both said yes. `site/js/messages.js` holds the messages, `site/js/chat-ui.js` draws them, and `site/js/chat-rules.js` has the limits, which the square uses too: 500 characters a message, the last 200 messages of a pair, 20 messages a minute from one person.

- **Two real people:** the messages go through the square, with the same owner token as everything else. The square checks the mutual yes on every request. The page asks for new ones every 4 seconds while the chat is open, every 15 seconds for other matches, and once a minute while the tab is hidden. They are kept in the page's memory only, never in `localStorage`. No file that talks to an AI reads them.
- **Someone's wingman:** the switch in the chat opens it for a real person, as a second thread of its own. Someone made up has only this thread, shown under both names. It answers through the same guard as a date (`DateNight.message`). One permission card covers 20 messages in that visit, with at most 50 model calls and 60,000 estimated tokens. This chat is kept in `localStorage` and never sent to the square.
- **The end:** "Unmatch", "Block and delete", or deleting a profile removes the messages for both, and the visitor's own chat with that person's wingman from their browser. The other person only sees that the match has ended. Cancelling a plan keeps the match and the messages.

## How the wingman leads

1. The visitor asks for someone. `wingman` calls `list_profiles`, which includes the visitor's own public profile and a short, scanned line about each person.
2. It calls `shortlist_people`. Page code refuses unknown or flagged people and any reason that fails the catfish check, then shows the picks. If the model only names people in its answer, page code puts those on the page under the same rules (`picksFromAnswer`). The visitor's dealbreakers are compared by page code on each card. The AI is not told the result.
3. "Go on a date with Maya" in the chat calls `propose_date`, which only opens Maya's card on the page. The visitor presses "Send my wingman" there. The date then runs in `js/date.js` as below.
4. In the demo, a made-up match answers by itself after the visitor does: their yes on a button press, their free times and approval automatically. The page says so each time.

## Published profiles and their links

- The square gives each published profile an id. `GET /profiles/<id>` returns its public fields, or 404 once it is deleted.
- **For people:** `<main site>/#p/<id>`. The page looks the id up, opens the card, and says so plainly if the profile is gone.
- **For other sites' agents:** `<square>/p/<id>/<id>_profile`. This is a network name, not a page. If a person opens it, the square sends them on (302) to the public link. The main site's address comes from `SITE_ORIGIN` in `workers/square/wrangler.jsonc`.
- `PUT /profiles/<id>` and `DELETE /profiles/<id>` need the owner token, which only the browser that published holds.

## How planning connects two sites

1. Both people say yes and share what they choose.
2. The page sends a planning message into the chat. `wingman` hands it to `planner`.
3. `planner` calls all three places' agents at once, each once. One consent card names all three, and one answer covers them. Each place gets only dates, hours and "two people", in words the page writes itself (`venueQuestion`).
4. Each place's agent reads its free times through its own site's code (`bridge/bridge-actions.js`, shared with any site) and answers. The page keeps what that code returned, not what the agent's model wrote. The runtime says which site an action belongs to, so no place can answer for another (`DateNight.helpActions`, `hearAction`).
5. `planner` calls `compare_venues`. `VenueChoice` in `site/js/venue-choice.js` checks the answers, ranks them and puts the best plan forward. `PlanRules.check` in `site/js/plan-rules.js` has the last word on every plan. An answer counts for 15 minutes.
6. Both approve. For real people the plan goes through the square, and each browser re-checks it. The square also refuses a place it doesn't know, and a reference that is not from the plan's own place.
7. Booking asks only the plan's own place. Its agent must read the free times again in the same turn, with the same time still free at the same price. Then its own window opens (`bridge/booking-window.js`), which only the main site's exact address may do.
8. References tell the places apart: `JUN-`, `HAR-` and `KIL-`. The page records one only when that place's own booking action returned it for the plan's date and time.

**After a button, the page gives the planner its steps** (`plannerCalls` in `js/app.js`, `leadPlanner` in `js/date.js`): ask the places, compare, or book, record. The steps run in the runtime as if the model had asked for them, with the same cards, limits and trace. With the real model the planner forgot a place, or wrote a plan of its own, in both runs without this. The model still decides to call the planner, each place's agent is a model, and the model says what came of it. When someone types "plan my date" instead, the model chooses its own steps. If it stops halfway, the page compares the answers there are (`finishRound`).

The comparison is kept in memory only. The other person's browser shows the plan and whose area wish it meets, not the list of alternatives.

## The AI model

- **Free option, the default:** the browser sends requests to the relay with no key. The relay adds our Cloudflare token and forwards them to Workers AI. When the daily allowance runs out, or Cloudflare refuses, the relay answers with a normal reply asking the visitor to use their own key. It never answers with an error status, because the organisers' checker reads that as "site down".
- **Own key:** the visitor pastes a key in the first popup or in the "AI settings" tab. Both show the runtime's own form, moved from one place to the other (`js/ai-choice.js`), so there is only ever one key field and our code never reads it. The key goes from their browser straight to their provider and never reaches our servers.
- **The choice:** `localStorage` `wingman.ai` holds only `free` or `own`. The request waiting behind the popup sits in `sessionStorage`, because the runtime reloads the page after saving a key.
- Settings are in `workers/relay/wrangler.jsonc`: provider address, model name, reply length, daily limits.

## File map

### `site/`

| File | What it holds |
|---|---|
| `index.html`, `styles.css`, `assistant.css`, `activity.css` | The page and its styles: the wingman's panel on the left (a sheet on a phone), one part of the page at a time on the right |
| `fonts/` | Bricolage Grotesque and Figtree, served from our own site, with their open font licences |
| `site.js` | Starts the runtime, the greeting, the "say yes" dialog words |
| `site-actions.js` | The ten actions agents can call: `list_profiles`, `read_profile`, `get_match_state` (read), `shortlist_people`, `propose_date`, `draft_profile`, `compare_venues`, `propose_plan`, `record_booking` (write, on this page only), `send_yes` (can't be undone, always asks) |
| `wingman.hocon` | The two agents' instructions. Source of `wingman.network.json` |
| `agent-manifest.json` | What the site publishes about itself: networks, AI route, allowed partners, actions |
| `js/app.js` | The page object `WingmanPage`: all state and rules, no DOM. Saved in `localStorage` under `wingman.v1` |
| `js/drawer.js`, `js/art.js` | The panel on a phone; the illustrated people and the wingmen. Only the made-up people have a drawn face. A real person is shown as their wingman, because we don't know what they look like |
| `js/ai-choice.js` | The first popup, the remembered choice, and whether the chat is on the page |
| `js/activity.js` | "Behind the scenes": the runtime's real events in plain words. Never shows another agent's words, because it hears them before the catfish check |
| `js/ui.js` | Draws the page from that state. Profile text is always set as text, never as HTML |
| `js/date.js` | One date: permission, catfish check, the calls, proof, the report. Also passes on what the visitor asks another person's wingman in the chat |
| `js/date-script.js` | The five rounds, every message our wingman's model gets on a date, and the limits |
| `js/messages.js`, `js/chat-ui.js`, `js/chat-rules.js` | Two people writing to each other, and the visitor asking the other's wingman: the messages, the drawing, the limits |
| `js/el.js` | Makes an element, with text as text |
| `js/catfish.js` | The catfish check: patterns for manipulation, and structure rules for profile files |
| `js/dealbreakers.js` | The fixed dealbreaker list and the check against published facts |
| `js/plan-rules.js` | Time slots, areas and the plan rules |
| `js/venues.js` | The three places as the page and the square know them: name, area, week and how their references look. Not what is free or what it costs |
| `js/venue-choice.js` | Reads the places' answers, ranks them and words the reason |
| `js/calendar-file.js` | The calendar file for a booked date, made in the browser |
| `js/report.js` | The six-line report format and its parser |
| `js/profile-template.js` | The fixed template every profile is built from. Also used by the square and the kit |
| `js/demo-data.js` | The twenty-five fictional people |
| `js/config.js` | The square's address and each place's own address |
| `runtime/` | The organisers' runtime. Never edit |
| `tests/` | Unit tests, hostile-input tests, and the organisers' template tests filled in for this site |
| `_headers`, `404.html` | Cloudflare Pages settings |

### `workers/square/`

`src/index.js` (entry), `src/square.js` (routes), `src/store.js` (database queries), `src/security.js` (tokens, hashing), `schema.sql` (tables), `test/`. Its README lists every route.

### `workers/relay/`

`src/index.js` (entry and the daily counter), `src/relay.js` (all the logic), `wrangler.jsonc` (settings), `test/`. Its README explains each setting.

### `cafe/`

Same shape as `site/`: `index.html`, `site.js`, `site-actions.js`, `juniper_cafe.hocon`, `agent-manifest.json`, `js/`, `runtime/`, `tests/`. Plus `bridge/`, which is what other sites may call.

### `harbour/` and `kiln/`

The same shape again. Everything that makes them different is in `js/venue-data.js`, `index.html`, `styles.css` and the `.hocon`. All other code is the same in both, and a test compares the files. So fix a bug in one and copy the file to the other.

### `scripts/`

| File | What it does |
|---|---|
| `README.md` | How to run everything locally |
| `dev-build.mjs` | Makes `.dev/site`, a copy of the main site that points at local addresses |
| `fake-provider.mjs` | A scripted stand-in for the AI model, for local runs with no key |
| `fake-date.mjs`, `fake-people.mjs` | What it says on a date and in a made-up person's chat, for each fictional person |
| `set-addresses.mjs`, `addresses.json` | Change the web addresses in every file that names them |
