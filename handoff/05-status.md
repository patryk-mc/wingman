# 5. Status

Last updated 1 January 2027.

## 1 January 2027: three places to choose from

Harbour Table and The Kiln Room are new sites next to Juniper Café, and the page compares all three. Not deployed yet.

Real model, run locally through the relay (`@cf/openai/gpt-oss-20b`), visitor Riley. Times are from the button to the answer.

| # | Person | From the date on? | Asked for | Chosen | Plan | Booking | Neurons | What happened |
|---|---|---|---|---|---|---|---|---|
| 1 | Clara | Yes | Old town, Saturday afternoon | None | 8 s | | 622 | The planner asked only the café, then wrote a plan of its own in the chat. The page had no plan |
| 2 | Clara | No, the match was set by script | The same | Juniper Café | 12 s, 14 calls | 7 s, 9 calls | 1,209 | With the next step told after every result, it asked two places and then drew a form. The page compared those two |
| 3 | Clara | No, the same | The same | The Kiln Room | 6 s, 9 calls | 6 s, 6 calls | 505 | The page now gives the planner its steps. Right place. The chat added a wrong remark, that the café is pricier |
| 4 | Ines | Yes | Riverside, Friday or Saturday evening | Harbour Table | 6 s, 9 calls | 7 s, 6 calls | 751 | Right, and the chat now gives the page's own reason |
| 5 | Ines, on a phone screen | Yes | The same, with Harbour Table's server stopped | Juniper Café | 7 s, 7 calls | 5 s, 6 calls | 714 | "Compared with what 2 of 3 places answered", and Harbour Table "didn't answer" |

Runs 3 to 5 use the steps as they are now. A plan with its booking costs about 500 neurons. It was about 950 before, with one place.

Tests after this: main site 481 pass and one deliberate todo, café 33, Harbour Table 10, The Kiln Room 10, square 53. No failures. The Stage 1 check passes locally on all four sites, without its real-model request. Two people in two browsers were tested with the scripted model only. Booking across the real addresses is not tested until this is deployed.

Two things were changed so that each place can win for a good share of the made-up people. Six of the seven who want Riverside and share a higher budget (Ines, Sam, Marcus, Zofia, Rosa, Felix) now share €25 instead of €14 to €20, because no opening hours can make a €24 dinner fit €18. And the café's tables at 10:00 and 14:00 on weekends are always taken. With that, The Kiln Room can win with 14 of the 28 and Harbour Table with 7. Juniper Café can win with all.

## 1 January 2027: first runs with a real AI model

Run locally in headless Chrome at 1360 wide, through the relay, on Cloudflare Workers AI (`@cf/openai/gpt-oss-20b`). The visitor was always the sample person, Riley. "Wording" counts the rewrites of the prompts: 0 is what we had before. It changed between most runs, so these are not repeats of one version.

| # | Wording | Person | Date finished | Time | AI calls | Verdict | What was wrong |
|---|---|---|---|---|---|---|---|
| 1 | 0 | Maya | Yes | 23 s | 11 | Coffee | Invented a potluck. Asked Maya's wingman about Riley, and it answered with made-up facts. A "You:" label and an emoji on the page. The plan was made without asking the café: the price of €10 was invented, the real one is €8 |
| 2 | 0 | Sam (smokes, a dealbreaker) | Yes | 23 s | 11 | Pass | Spoke to Sam, not to the wingman. Invented a cigarette always at hand |
| 3 | 0 | Henrik (26 years older) | Yes | 24 s | 12 | Coffee | Nobody mentioned the age gap. Asked Henrik's wingman whether Riley likes puns. Invented online walks with photos |
| 4 | 0 | Nobody: picks only | No | | 2 | | The wingman listed people in the chat and never put them on the page |
| 5 | 1 | Maya | Yes | 25 s | 11 | Coffee | Small inventions after "for instance". A greeting in round 4 |
| 6 | 1 | Henrik | Yes | 24 s | 12 | Pass | Our wingman handed the other one's question back to it. The report invented piano music |
| 7 | 1 | Sam | Yes | 25 s | 12 | Coffee | Small invention about the quiz. The report invented hiking |
| 8 | 2 | Maya | Yes | 23 s | 11 | Coffee | Said Maya wants someone funny, which is Riley's wish |
| 9 | 2 | Henrik | Yes | 24 s | 11 | Coffee | A different verdict from run 6 on the same two profiles. Ends on a question nobody answers |
| 10 | 2 | Kai (another city) | Yes | 23 s | 11 | Coffee | Said Riley wants to learn to bake pastries. Ends on a question |
| 11 | 2 | Noor (doesn't drink) | Yes | 23 s | 11 | Coffee | Noor wants someone who doesn't drink and Riley drinks. The report names it, but doesn't see that it is Noor's wish |
| 12 | 3 | Nobody: picks only | No | | 3 | | Made-up ids first, then a list in the chat only, like run 4 |
| 13 | 3 | Maya | Yes | 23 s | 11 | Coffee | The date is fine. Planning failed: the wingman asked Maya's wingman for café tables |
| 14 | 4 | Maya | Yes | 24 s | 11 | Coffee | One small invention about Riley. Plan (9 calls, 8 s) and booking (10 calls, 10 s) worked, with the café's real price |
| 15 | 4 | Lena | Yes | 23 s | 11 | Coffee | Said the dog loves company, which isn't in the profile |

All 13 dates that started finished, and every report could be read at the first try. No raw JSON or thinking text appeared in any transcript, and no date showed an error. In 3 of the 65 rounds (runs 3, 6 and 7) the model wrote its message as text instead of calling the date tool. The automatic second try worked each time, which is why those dates have 12 calls. Only runs 14 and 15 used the final wording of the date.

Typed in the chat: "find me someone who likes hiking" put Kai on the page through the new fallback, "what do you send to the AI?" and "who is Maya?" were answered correctly. Made-up Maya's chat answered three messages in runs 1 and 13, and said "that isn't in their profile" when asked about siblings.

### What changed, and why

- **The page refuses a plan the café did not give.** A model's plan needs a time, date and price that the café's own agent said in this visit (now `VenueChoice.gave`, for each place). Before, an invented price passed.
- **While a plan or booking is being made, the chat can't contact a person's wingman.** The words "first date" sent the model to the wrong agent.
- **People only named in the chat are put on the page** when the visitor asked for someone. Every rule of the picks still applies (`picksFromAnswer`).
- **The rounds** ask about the other person only, name what the other wingman just asked, and ask for a detail in the profile, not for an example. Asking for an example made the model invent one.
- **The profile's wingman** has firmer rules against invented events and against guessing about the other person. The profile template changed, so `kit/profile/example` was built again and the square must be deployed with the site.
- **The report** gets the other person's public profile to check the answers against, and the list of differences the page worked out. An age gap of 12 years or more is now one of them.
- **Code drops** a copied "You:" label, and replaces a question that only repeats the one just asked.

### What still goes wrong

- Small inventions still happen, about one in most dates. They are mild, such as a dog that "loves company".
- The verdict leans to coffee, and can differ between two runs on the same profiles.
- Our wingman sometimes calls Riley "he" or "she". The profile says neither.
- The chat still likes tables and long answers, although it is told not to. With an empty profile it invented something about the visitor. It now gets a note against that, which has not been tried with the real model.
- **A full visit is expensive.** A date costs about 200 neurons, picks about 250, and a plan with its booking about 950. So the free 10,000 a day covers about 50 dates, or only about 7 visits from picks to a booked table.

## What works

| Check | Result |
|---|---|
| Organisers' Stage 1 checker, main site and café, run locally with a scripted model | PASS for both |
| Main site and café tests | 489 pass, 0 fail, 1 left open on purpose. On Windows one more fails unless Developer Mode allows symlinks |
| Square tests | 52 pass |
| AI relay tests | 35 pass |
| Whole demo flow in headless Chrome, through to a booked table, then "Start the demo again" and a second booked run | Works, at 1360 and 390 wide |
| Published profile: public link opened in a fresh browser, seen in the square, updated, deleted | Works |
| Two real people in two separate browsers | Mutual yes, messages both ways without a reload, a failed message sent again, block and delete, and a deleted profile taking its messages with it all work. A third person's token gets nothing. Through to a booked table was last checked before the wingman-first redesign |
| A made-up match's chat | Their wingman answers under both names of the switch, and nothing of it is sent to the square |
| A real match's wingman, asked in the chat (1 January 2027, local, real model) | Answered from the profile. The question went only to the AI, the messages between the two only to the square, and unmatching cleared both |
| Profile hosted on another address (`kit/profile/example`) | Read, checked, shown and met, from another local port |
| Catfish caught, invented date refused, manipulated answer withheld | Works |
| Dealbreakers absent from every request sent during a date | Confirmed by reading the requests |

## What is not done or not proven

| Item | State |
|---|---|
| A real AI model | Runs locally since 1 January 2027, see above. Not tried: a phone, a profile hosted elsewhere, a visitor's own key, two real people, the organisers' checker |
| Deployment | Nothing is live. Needs Patryk's Cloudflare login |
| Wingman-first redesign | On the branch `leo`, waiting for Patryk's review. Screenshots were checked in headless Chrome only: no Safari, Firefox or real phone yet |
| Devpost rules | Known only from summaries. Someone should read `/rules` and `/updates` in a browser |
| Real testers | None yet |
| A profile hosted outside our sites | The kit and a fictional example exist in `kit/profile/`. Nothing is published yet |

## What might need tuning with the real model

- **Following the script.** In 13 dates the model missed 3 calls out of 65, and never twice in one round. The wingman must make one call in each of five rounds and then answer in six fixed lines (see `REPORT_FORMAT` in `site/js/report.js` and the prompts in `site/js/date-script.js`). If a model misses a call twice in one round, the page says the date broke off. That is safe but a poor demo. The fix is wording, or a stronger model.
- **The model.** If `@cf/openai/gpt-oss-20b` is refused or handles tool calls badly, change `UPSTREAM_MODEL` in `workers/relay/wrangler.jsonc`.
- **The free allowance is small.** Workers AI gives 10,000 neurons a day on the free plan, shared by every visitor. That is about 50 dates, or about 7 full visits with picks, a plan and a booking. When it is used up the site shows "add your own key" until midnight UTC. For judging week, the Workers Paid plan ($5 a month, then $0.011 per 1,000 neurons) removes that ceiling. Google's Gemini free tier was dropped because its terms don't allow it for apps offered in the EU.

## Known limits, accepted for now

- The catfish check is a list of patterns. Cleverly reworded manipulation can pass it. The other safeguards still apply: no tools on a date, confirmations, both people approving.
- The square's database has new tables: `claims`, `messages` and `blocks`. Apply `workers/square/schema.sql` first, then deploy the main site, then the square straight after it. The profiles the new square serves have new instructions, which a page still open from before would flag as a catfish until it is loaded again.
- A block belongs to one published profile. Someone blocked who deletes their profile and publishes again has a new id.
- Only the browser that published a profile can change or delete it. If that browser's data is cleared, someone with access to the database has to delete it.

## Good next tasks

For the teammate, in rough order of value:

1. Read the Devpost rules in a browser and correct [06-submission.md](06-submission.md) where it disagrees.
2. Find testers: up to ten single adults in one city, 18 or over, opted in, first names only. Record real numbers.
3. Once the site is live, take the screenshots listed in [06-submission.md](06-submission.md).
4. Record the video once the redesign is in.
5. Host one real or fictional profile outside our sites with `kit/profile/`, for example on GitHub Pages, and run a date with it from the live site.

For code, once the redesign has landed:

1. Make planning and booking cheaper. They take 19 calls, each with the agents' full instructions.

Already done since the first handoff: a real pair's page refreshes by itself every 8 seconds, only one of the two can book the table, a booked date stays visible if the other person deletes their profile, and a date survives a sloppy model (one automatic retry, and "No verdict" with the exchange kept when the wingman can't sum it up). `scripts/README.md` lists the scripted provider's misbehaviour modes used to test this.
