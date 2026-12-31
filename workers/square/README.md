# The square

The square is where Wingman profiles live. It is a Cloudflare Worker with a D1 database.

It lists public profiles and serves each one as a tiny agent network that any site can load. It also records who said yes to whom, and holds the date preferences two people share after they match, their plan and their messages.

## Endpoints

Every answer is JSON unless noted, and can be read from any site (`Access-Control-Allow-Origin: *`). The routes under `/matches/<me>/<them>` are the exception: only our own site (`SITE_ORIGIN`) can read those. There are no cookies. An owner proves who they are with `Authorization: Bearer <ownerToken>`. Errors look like `{"error": "..."}`.

| Request | Token | Answer |
|---|---|---|
| `GET /` | no | One line of plain text |
| `GET /profiles?list=demo` | no | `{profiles: [...]}`, the fictional people. This is the default list |
| `GET /profiles?list=live` | no | `{profiles: [...]}`, published people, newest first, at most 100 |
| `GET /profiles/<id>` | no | `{profile}`, one demo or published person. 404 once it is deleted. Shared links use this |
| `GET /p/<id>`, `/p/<id>/` or `/p/<id>/<id>_profile` | no | 302 to that person's page on our site (`SITE_ORIGIN` in `wrangler.jsonc`), also when they are gone, because the page says so. For people who open an agent address in a browser |
| `GET /p/<id>/agent-manifest.json` | no | The profile's manifest |
| `GET /p/<id>/<id>_profile.network.json` | no | The profile's agent network |
| `GET /p/<id>/links.json` | no | `{"version":1,"networks":{}}` |
| `POST /profiles` with `{fields, adult: true}` | no | 201 `{id, url, ownerToken}` |
| `PUT /profiles/<id>` with `{fields}` | owner | `{ok: true}`. Changes the published text. The address stays the same |
| `DELETE /profiles/<id>` | owner | `{ok: true}` |
| `POST /yes` with `{from, to}` | `from` | `{ok: true, mutual}` |
| `GET /matches?id=<id>` | `id` | `{matches: [{id, name, url}]}`, mutual yeses only |
| `PUT /prefs` with `{from, to, prefs}` | `from` | `{ok: true}` |
| `GET /prefs?from=<id>&to=<id>` | `from` | `{mine, theirs}`, each one preferences or `null` |
| `DELETE /prefs?from=<id>&to=<id>` | `from` | `{ok: true}`. Deletes both people's preferences for the pair |
| `PUT /plan` with `{from, to, plan}` | `from` | `{ok: true}`. Replaces the pair's plan and clears both approvals |
| `GET /plan?from=<id>&to=<id>` | `from` | `{plan, approved: {mine, theirs}, reference}`. `plan` is `null` when there is none |
| `POST /plan/approve` with `{from, to, plan}` | `from` | `{ok: true}`. Records the caller's approval only |
| `POST /plan/claim` with `{from, to}` | `from` | `{ok: true}`. Needs both approvals. Holds the booking for the caller for 10 minutes |
| `PUT /plan/booking` with `{from, to, reference}` | `from` | `{ok: true}`. Needs both approvals and the caller's claim. Deletes both people's preferences for the pair |
| `DELETE /plan?from=<id>&to=<id>` | `from` | `{ok: true}`. Deletes the plan and both people's preferences for the pair |
| `GET /matches/<me>/<them>/messages?after=<id>` | `me` | `{messages: [{id, mine, text, at}]}`, oldest first, only those newer than `after` |
| `POST /matches/<me>/<them>/messages` with `{text, key}` | `me` | 201 `{message}`. `key` is a random id for this message, 8 to 40 letters, digits or dashes. Sending the same key again adds nothing |
| `DELETE /matches/<me>/<them>` | `me` | `{ok: true}`. Unmatch: deletes both yeses, the messages, and what the two planned |
| `POST /matches/<me>/<them>/block` | `me` | `{ok: true}`. The same, and `them` can't match with `me` or write to them again |

Messages need a mutual yes, which is checked on every request. A message is text of at most 500 characters. One person can send 20 a minute, and a pair keeps its last 200. When there is no mutual yes the answer is always the same 409, whether the two never matched, one of them unmatched, or one blocked the other. So nobody can find out from it that they were blocked.

A plan is `{slot, date, time, venue, pricePerPerson}`. Other fields are dropped, and a field with the wrong shape is a 400. The square doesn't know what a venue is or check the plan against the preferences: each person's page does that before it offers the plan for approval.

An approval carries the plan the person saw. If the plan was replaced in the meantime, the answer is 409 and nothing is approved. A booked plan can't be replaced, approved or deleted: that is a 409 too.

Only one of the two may book. Before the venue's window opens, the page claims the booking. While one person holds the claim, the other gets a 409, "Your match is booking the table right now." The holder may claim again. After 10 minutes the other person can take it over; until they do, the holder can still record a reference. A new, cancelled or booked plan ends the claim.

A listed profile is `{id, url, list, fictional, name, age, city, about, cares, looking, facts, flagged}`. `flagged` is true when the catfish check finds a manipulation attempt in the text. Flagged profiles are still served, so the visitor's own wingman can refuse them.

| Status | Meaning |
|---|---|
| 400 | Something in the request is missing or wrong |
| 403 | The owner token is missing or wrong |
| 404 | No such profile or path |
| 409 | The two people have not both said yes, the caller blocked the other person, or the plan was changed, is already booked, lacks an approval or is being booked by the other person |
| 413 | The body is over 20 KB |
| 429 | More than 20 profiles published from one address today, or more than 20 messages from one person in a minute |

The demo list comes from `site/js/demo-data.js`, not from the database. Nobody can add to it.

## What it stores

- **Public profile text**, after cleaning. Markup and unknown fields are dropped before saving.
- **Yes signals.** The server can see a one-sided yes. The other person can't: no endpoint reveals it until both have said yes. A yes to a fictional person is not stored.
- **Date preferences people chose to share** (times, budget, area). They are deleted when planning ends. After 7 days they are no longer served, and a daily job deletes them.
- **The plan of a matched pair**, who approved it and the booking reference. A cancelled plan is deleted at once. Otherwise it goes the same way as preferences, 7 days after it was proposed or booked.
- **The messages of a matched pair**, as plain text, so whoever runs this server can read them. They go when either person unmatches, blocks the other or deletes their profile. They are never sent to an AI.
- **Who blocked whom**, until one of the two profiles is deleted.
- **Who of a matched pair is booking right now**, and since when. It goes when the plan is booked, changed or cancelled, or with the daily job after 7 days.
- **A SHA-256 hash of each owner token.**
- **A publish count per hashed IP address and day**, for the rate limit. The daily job deletes counts older than two days.

## What it does not store

- Private dealbreakers. They never reach the square.
- Raw IP addresses.
- Raw owner tokens. A lost token can't be recovered.
- Anything about a deleted profile. Deleting it also deletes its yeses, shared preferences, plans, messages and blocks. Copies of its public files can stay in caches for up to a minute.

The IP hash hides the address from a casual look, but it is not strong anonymity. Someone with the database could guess addresses and compare hashes. That is one reason the counts are deleted.

## Why D1 and not KV

A yes must be visible to the other person at once. D1 is strongly consistent here: a read after a write sees that write. KV can serve old values for a minute or more, so two people could both say yes and neither would see the match.

## Run it locally

You need Node 24 and wrangler 4. You don't need a Cloudflare account.

```sh
cd workers/square
npm test
wrangler d1 execute wingman-square --local --file=schema.sql
wrangler dev --port 8787
```

Then try it:

```sh
curl "http://localhost:8787/profiles?list=demo"
curl "http://localhost:8787/p/maya/agent-manifest.json"
```

To run the daily job by hand, start wrangler with `wrangler dev --port 8787 --test-scheduled` and open `http://localhost:8787/__scheduled`.

## Deploy it

```sh
cd workers/square
wrangler login
wrangler d1 create wingman-square
```

Paste the `database_id` it prints into `wrangler.jsonc`. If wrangler offers to edit the config for you, say no, so the binding stays named `DB`. Then:

```sh
wrangler d1 execute wingman-square --remote --file=schema.sql   # again after any change to schema.sql
wrangler deploy
```

The Worker imports shared files from `site/js/`, so deploy from a full copy of the repo. There are no secrets to set.

## Files

- `src/index.js`: the Worker entry point and the daily job.
- `src/square.js`: the endpoints and their checks.
- `src/store.js`: every database query.
- `src/security.js`: tokens, hashes and id checks.
- `schema.sql`: the tables.
- `test/`: the tests. They run in plain Node with an in-memory SQLite database.
