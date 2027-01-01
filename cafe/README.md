# Juniper Café

Juniper Café is a fictional café made for the Wingman demo. Bookings here are not real.

It is one page with opening hours, a menu, free tables for two and a booking form. It
also has its own AI assistant, and it lets the assistants of other sites read its facts
and, for listed sites, book a table. It is plain HTML, CSS and JavaScript with no server
and no build step for the page.

It was made with the organisers' `agentify-website` skill, from the `agentic-web`
repository.

## Run it

The commands assume that the `agentic-web` repository sits next to the `wingman` folder,
and that you run them from the `wingman` folder. You need Node.js 22 or newer.

```shell
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs cafe --port 8081 --open-as localhost
```

Open http://localhost:8081/. Port 8081 and the name `localhost` let it run beside the main
Wingman site on http://127.0.0.1:8080. Keep the two host names different: on one host
name, the saved AI key would reach both sites.

## Try it

1. Choose a date, then a free time. Crossed-out times are taken.
2. Type a first name and select **Book this table**. You get a reference such as
   `JUN-7KQ2`.
3. To use the assistant, add your own AI provider key in **⚙ AI model settings**. Use a
   key with a low spending limit. Afterwards, select **Delete setup** under **Advanced
   settings (optional)** and close the tab, because the tab keeps the key until then.

The assistant sends your messages, and the café facts and free times it reads, to the AI
provider you choose. It never gets your first name: you type that in the page's own
dialog. Do not type it in the chat.

## Rules

- Tables are for exactly 2 people, every 30 minutes from 09:00. The last is at 19:30.
- You can book from today to 60 days ahead, and not a time that has passed.
- A first name has 1 to 30 letters. The café asks for nothing else.
- A hash of the date and time decides which tables are taken, so every visitor sees the
  same ones. Your own bookings are taken too, in your browser. At 10:00 and 14:00 on weekends
  a regular always has the table.
- Bookings stay in this browser's `localStorage`. Nobody receives them. They cannot be
  changed or cancelled on the page.
- "Today" is the date on the visitor's own clock.

## What other agent sites get

The network URL is the folder that holds `agent-manifest.json`, then the network name:

- on this machine: `http://localhost:8081/juniper_cafe`
- hosted: `https://<the café's address>/juniper_cafe`

A calling site runs this network in its own visitor's browser, on that visitor's key, after
the visitor agrees. The network can use:

| Action | Input | Who | What it returns |
| --- | --- | --- | --- |
| `get_cafe_info` | none | every site | The café's facts: hours, menu, typical spend, today, the page's link |
| `get_open_tables` | `{dates}`, one to seven | every site | For each date the opening hours and `freeTimes` for two, with the name, area and typical spend, or `ok: false` with a reason |
| `book_table` | `{date, time}` | only the listed sites | `{ok: true, reference, date, time, summary}`, or `ok: false` with a reason |

A booking opens the café's own window. The visitor checks the table there and selects
**Confirm booking** or **Don't book**. The first name is already filled in, with the one
from this browser's last booking or else "Guest", and can be changed. The name stays in that window and
this browser. The calling site's assistant never gets it.

`get_open_tables` does not count the visitor's own bookings when another site calls it,
since any site may call it. The booking window does: for a table this browser booked before,
it offers that booking and its reference again, and makes no second one.

### When the main site's address changes

Change `BOOKING_CALLERS` at the top of `bridge/bridge-actions.js`. It holds the exact
origins that may book: `https://wingman-date.trywingman.workers.dev`, the main Wingman site, and
`http://127.0.0.1:8080`, that site on this machine. Never put `"*"` there. Update the list
in `tests/bridge_actions.test.mjs` too.

## Build and test

After a change to `juniper_cafe.hocon` or `agent-manifest.json`, build again. Then check:

```shell
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs cafe/juniper_cafe.hocon --manifest cafe/agent-manifest.json
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs cafe/juniper_cafe.hocon --manifest cafe/agent-manifest.json --check
node --test "cafe/tests/*.test.mjs"
```

With the café served on port 8081:

```shell
node ../agentic-web/skills/agentify-website/scripts/check_partner.mjs http://localhost:8081/juniper_cafe
node ../agentic-web/skills/agentify-website/scripts/check_partner.mjs http://localhost:8081/juniper_cafe --origin http://127.0.0.1:8080
```

And the Stage 1 check, from the `agentic-web` folder:

```shell
node conformance/check_site.mjs http://localhost:8081/ --local-site --scripted-only
```

The tests use a scripted model and call no AI provider.

## Hosting

Any static host with HTTPS works. `_headers` sets the headers that other sites need, in
the format Cloudflare Pages and Netlify read. Put this folder at the root of its own
address: the paths in `_headers` start there. Do not block framing for `bridge/`. Publish
the hidden `.well-known/` folder too.

## Files

- `index.html`, `styles.css`, `favicon.svg`: the page. The assistant's styles are at the
  end of `styles.css`.
- `js/app.js`: starts the page and keeps it in `App.page`.
- `js/cafe-page.js`: shows the page and runs its form. The assistant uses the same
  operations.
- `js/cafe-data.js`: the name, hours, limits and menu.
- `js/cafe-info.js`: the café's facts, as assistants read them.
- `js/table-book.js`: the booking rules and the free times.
- `js/saved-bookings.js`: the bookings in `localStorage`.
- `js/calendar.js`: dates, and the one place that reads the clock.
- `site.js`: starts the assistant and shows its confirmation dialog.
- `site-actions.js`: the page's actions for its own assistant.
- `juniper_cafe.hocon`: the agent network's source. It has one agent, `juniper_host`.
- `juniper_cafe.network.json`: built from the `.hocon`. Do not edit it.
- `agent-manifest.json`, `links.json`: the public files other agent sites read.
- `agent-mcp.json`, `.well-known/`: discovery files, built from the manifest.
- `bridge/bridge-actions.js`: what other sites get, and `BOOKING_CALLERS`.
- `bridge/booking-window.js`: the booking window.
- `bridge/action-bridge.html`, `bridge/agent-manifest.json`: written by the build. Do not
  edit them.
- `_headers`: response headers for the host.
- `runtime/`: the browser runtime, copied unchanged from the skill.
- `tests/`: Node tests.
