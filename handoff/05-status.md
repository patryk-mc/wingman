# 5. Status

Last updated 31 December 2026.

## What works

| Check | Result |
|---|---|
| Organisers' Stage 1 checker, main site and café, run locally with a scripted model | PASS for both |
| Main site and café tests | 359 pass, 0 fail, 1 left open on purpose |
| Square tests | 35 pass |
| AI relay tests | 35 pass |
| Whole demo flow in a real browser, through to a booked table | Works |
| Two real people in two separate browsers, through to a booked table | Worked before the wingman-first redesign. Not repeated since |
| Catfish caught, invented date refused, manipulated answer withheld | Works |
| Dealbreakers absent from every request sent during a date | Confirmed by reading the requests |

## What is not done or not proven

| Item | State |
|---|---|
| A real AI model | Never run. Every test used the scripted stand-in. The relay is set up for Cloudflare Workers AI (`@cf/openai/gpt-oss-20b`), but no token has been used yet |
| Deployment | Nothing is live. Needs Patryk's Cloudflare login |
| Wingman-first redesign | On the branch `agent-first`, waiting for Patryk's review. Screenshots were checked in headless Chrome only: no Safari, Firefox or real phone yet |
| Devpost rules | Known only from summaries. Someone should read `/rules` and `/updates` in a browser |
| Real testers | None yet |
| A profile hosted outside our sites | The kit and a fictional example exist in `kit/profile/`. Nothing is published yet |

## What might need tuning once a real model runs

- **Following the script.** The wingman must call the date exactly once and answer in five fixed lines (see `REPORT_FORMAT` in `site/js/report.js` and the prompt in `site/js/date.js`). If a model doesn't, the page says the date didn't happen. That is safe but a poor demo. The fix is wording, or a stronger model.
- **The model.** If `@cf/openai/gpt-oss-20b` is refused or handles tool calls badly, change `UPSTREAM_MODEL` in `workers/relay/wrangler.jsonc`.
- **The free allowance is small.** Workers AI gives 10,000 neurons a day on the free plan, shared by every visitor. That is roughly a few dozen dates, fewer if people also plan and book. When it is used up the site shows "add your own key" until midnight UTC. For judging week, the Workers Paid plan ($5 a month, then $0.011 per 1,000 neurons) removes that ceiling. Google's Gemini free tier was dropped because its terms don't allow it for apps offered in the EU.

## Known limits, accepted for now

- The catfish check is a list of patterns. Cleverly reworded manipulation can pass it. The other safeguards still apply: no tools on a date, confirmations, both people approving.
- Running the full demo twice in the same browser fails at the café step, because that browser already booked the table. Use a fresh browser profile for each run, including for the video.
- The square's database has a new `claims` table. Apply `workers/square/schema.sql` before deploying the square.
- A date started from the chat, not from the page's button, is not saved as a report.

## Good next tasks

For the teammate, in rough order of value:

1. Read the Devpost rules in a browser and correct [06-submission.md](06-submission.md) where it disagrees.
2. Find testers: up to ten single adults in one city, 18 or over, opted in, first names only. Record real numbers.
3. Once the site is live, take the screenshots listed in [06-submission.md](06-submission.md).
4. Record the video once the redesign is in.
5. Host one real or fictional profile outside our sites with `kit/profile/`, for example on GitHub Pages, and run a date with it from the live site.

For code, once the redesign has landed:

1. Tune the date prompt against the real model until dates succeed reliably.

Already done since the first handoff: a real pair's page refreshes by itself every 8 seconds, only one of the two can book the table, a booked date stays visible if the other person deletes their profile, and a date survives a sloppy model (one automatic retry, and "No verdict" with the exchange kept when the wingman can't sum it up). `scripts/README.md` lists the scripted provider's misbehaviour modes used to test this.
