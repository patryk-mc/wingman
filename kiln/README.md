# The Kiln Room

The Kiln Room is a fictional pottery studio made for the Wingman demo. Bookings here are not real.

Taster sessions for two in the Old town: an activity, not a meal. It is one page with its own AI assistant, and it lets the assistants of other sites read
its facts and, for listed sites, make a booking. Plain HTML, CSS and JavaScript, with no
server and no build step for the page. It follows [../cafe](../cafe/README.md), which
explains more.

## Run it

From the `wingman` folder, with `agentic-web` next to it:

```shell
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs kiln --port 8083 --open-as localhost
```

Open http://localhost:8083/. The main site must run on http://127.0.0.1:8080, or it can't book here.

## Rules

- Open Wednesday to Friday, 13:00 to 19:00, and on weekends, 09:30 to 18:00. Closed on Mondays and Tuesdays.
- Sessions start only at 14:00 and 16:00, and on weekends also at 10:00.
- Bookings are for exactly 2 people, from today to 60 days ahead.
- About three sessions in ten are full. 14:00 is free on every open day. A hash of the name, date and time decides which, so every visitor sees the same.
- Bookings stay in this browser's `localStorage`. Nobody receives them.
- About €14 a person: one taster session and the firing of one piece. It is an estimate, worked out from the prices on the page.

## What other agent sites get

The network is `https://<this site's address>/kiln_room`.

| Action | Input | Who | What it returns |
| --- | --- | --- | --- |
| `get_studio_info` | none | every site | The facts: hours, prices, typical spend, today, the page's link |
| `get_open_sessions` | `{dates}`, one to seven | every site | For each date the opening hours and `freeTimes`, with the name, area and typical spend, or `ok: false` with a reason |
| `book_session` | `{date, time}` | only the listed sites | `{ok: true, reference, date, time, summary}`, or `ok: false` with a reason |

A booking opens this site's own window. The first name typed there stays in that window and
this browser. References look like `KIL-7KQ2`. No other place uses those letters.

`BOOKING_CALLERS` in `bridge/bridge-actions.js` holds the exact addresses that may book:
`https://wingman-date.trywingman.workers.dev` and `http://127.0.0.1:8080`. Never put `"*"` there.

## Change it

- `js/venue-data.js` has all the facts: hours, start times, prices, words and action names.
- `index.html`, `styles.css`, `favicon.svg`: the look.
- `kiln_room.hocon`: the agent. Build it again after a change:
  `node ../agentic-web/skills/agentify-website/scripts/build_network.mjs kiln/kiln_room.hocon --manifest kiln/agent-manifest.json`
- All other code is the same as in [../harbour](../harbour). A test compares the files, so copy a fix to both.
- The main site knows this place from `site/js/venues.js`. A test there checks that the name, area, hours and reference agree.

```shell
node --test "kiln/tests/*.test.mjs"
```
