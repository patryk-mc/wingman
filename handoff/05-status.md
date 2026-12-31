# 5. Status

Last updated 31 December 2026.

## What works

| Check | Result |
|---|---|
| Organisers' Stage 1 checker, main site and café, run locally with a scripted model | PASS for both |
| Main site and café tests | 261 pass, 0 fail, 1 left open on purpose |
| Square tests | 30 pass |
| AI relay tests | 26 pass |
| Whole demo flow in a real browser, through to a booked table | Works |
| Two real people in two separate browsers, through to a booked table | Works |
| Catfish caught, invented date refused, manipulated answer withheld | Works |
| Dealbreakers absent from every request sent during a date | Confirmed by reading the requests |

## What is not done or not proven

| Item | State |
|---|---|
| A real AI model | Never run. Every test used the scripted stand-in. The relay is set up for Gemini (`gemini-3.5-flash-lite`), but no key has been used yet |
| Deployment | Nothing is live. Needs Patryk's Cloudflare login |
| Visual redesign | In progress on Patryk's machine, not yet in the repo. Until it lands, avoid restyling `site/index.html`, `site/styles.css`, `site/assistant.css`, `site/js/ui.js`, `site/site.js` and the café's page and styles, or the two sets of changes will clash |
| Devpost rules | Known only from summaries. Someone should read `/rules` and `/updates` in a browser |
| Real testers | None yet |
| A profile hosted outside our sites | The kit and a fictional example exist in `kit/profile/`. Nothing is published yet |

## What might need tuning once a real model runs

- **Following the script.** The wingman must call the date exactly once and answer in five fixed lines (see `REPORT_FORMAT` in `site/js/report.js` and the prompt in `site/js/date.js`). If a model doesn't, the page says the date didn't happen. That is safe but a poor demo. The fix is wording, or a stronger model.
- **The model's name.** If Gemini refuses `gemini-3.5-flash-lite`, change `UPSTREAM_MODEL` in `workers/relay/wrangler.jsonc`.
- **Free-tier limits.** Gemini's free tier has limits per minute and per day, shared by every visitor. When they are hit the site shows "add your own key". For judging week, a paid key with a low spending cap is safer.

## Known limits, accepted for now

- The catfish check is a list of patterns. Cleverly reworded manipulation can pass it. The other safeguards still apply: no tools on a date, confirmations, both people approving.
- Nothing updates by itself. A real pair presses "Check again" to see the other person's yes or approval.
- If both people press "Book the table" at the same moment, the café could hold two tables.
- If someone deletes their profile after booking, the other person can no longer open that date's card.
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
2. Make the match state refresh by itself every few seconds for a real pair.
3. Stop the double booking: have the square accept only the first booking for a plan before the café window opens.
