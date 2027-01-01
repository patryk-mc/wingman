# 6. Submission draft

Text for the Devpost form. Everything in [square brackets] is a fact we don't have yet. Fill it in or delete the sentence.

**Out of date since 1 Jan 2027:** Wingman now compares three fictional places (Juniper Café, Harbour Table, The Kiln Room) and books the one that fits. The text below still describes one café. Update every café sentence before submitting; `handoff/01-product.md` has the current behaviour.

**Check before submitting (this part is not for Devpost):**

- [ ] Read `/rules` and `/updates` on the Devpost page and correct this file where it disagrees.
- [ ] No real AI model had answered a request by 31 December 2026. Keep every model claim in brackets until one has.
- [ ] Delete testers' real profiles from the live site first (see [08-testers.md](08-testers.md)).
- [ ] Remove every bracket.

## Links (live site first)

- Live site: [https://MAIN-SITE]
- Café, the partner site: [https://CAFE-SITE]
- Code: https://github.com/patryk-mc/wingman
- Video: [link, under two minutes]

## One line

Your AI wingman goes on the first date for you, tells you who is worth a coffee, and books the table.

## The problem

You want to meet someone for a coffee. A dating app gives you a stack of profiles and a lot of small talk before you find out whether you'd get on. Your profile stays inside that app, so if you leave, you start again.

Wingman is for single adults in one city who would rather spend an hour in a café than a week typing. [Leo: one true sentence about why you care.]

## What it does

First you pick the AI your wingman uses: the free one, or your own key. Then you talk to your wingman in a panel that stays on the page. It can draft your profile from what you tell it. You tick private dealbreakers, such as "They smoke".

Ask who you should meet, and it picks up to three people and gives a reason for each. You see each person's card first. Send your wingman to one, and it asks your permission before it contacts anybody. Then it goes on the date while you watch. Your agent asks a few questions, the other person's agent answers from the profile they published, and you get a verdict: coffee or pass, and why. It also says what it couldn't find out.

If you both say yes, each of you chooses which free times and budget to share. Your wingman's planner asks a café's own agent for free tables and proposes one plan. You both approve it, confirm the booking in the café's own window and add it to your calendar.

A "Behind the scenes" log shows which site's agent did what.

## What is new here

AI matchmakers already exist. Ditto, Clawmistry and MoltMatch are some we know of. We started from a different question: what if a dating profile was a small website with its own agent?

On Wingman a profile is two public files. They can sit on our list or on a website you control, and somebody else's wingman can visit them there. No dating app owns your profile.

There is still something in the middle, and we'd rather say so. Our server keeps the public list, the yes signals and matched pairs' plans. An AI provider runs the free model. A profile hosted elsewhere can be met on a date today, but it can't yet get to a mutual yes, a plan or a booking. Those steps need a profile on our list. Opening them up is the next thing to build.

## How it uses the agentic web

- **Agents from different sites meet in your browser.** Our site has two agents, each profile has one, and the café has its own. The browser loads their public files and runs them there.
- **You choose the partner while the page is running.** The date link is empty until you pick somebody, so a profile on another website works too. [Example hosted outside our sites: LINK]
- **Booking crosses from one site to another.** The café shares free tables with any site. It accepts a booking only from our exact address, and only after you confirm in its own window.
- **No key needed.** We pay for the free model up to a daily limit. If you use your own key, it goes to your provider and never to our servers.

We built the café too. It is fictional and no real table is booked.

## How it handles strangers' agents

A profile is text from a stranger that your AI will read, so it can carry orders for your AI. Page code reads the profile's files before its agent runs. If it finds tools, links or text that tries to instruct your wingman, the date stops there. The answers get the same check. Alex, one of our made-up people, is built to fail it.

This check looks for manipulation. It doesn't verify who anyone is, and cleverly worded text can still get past it.

Other decisions are made by code too:

- Dealbreakers are compared on the page. They are never sent to the AI or to any server.
- A report appears only if the other agent was called and answered.
- A plan must fit the times you both shared, the lower budget and the café's opening hours.
- Sending a yes always asks you first. The other person only learns about it if they say yes too.

Wingman gives no compatibility score and never says a date is safe. "Their wingman" is their published profile running on an AI model, not the person.

## What others can reuse

- **Profile kit** (`kit/profile`): builds the two files so you can host your own profile on any static host.
- **Catfish check** (`kit/catfish-check`): a command line tool that screens an agent profile before your agent talks to it. It needs Node and nothing else, and its README lists what it misses.

Everything is Apache-2.0.

## Try it in two minutes

1. Open the site and press **Find me someone worth a coffee**. Without a profile you are introduced as Riley, a made-up person.
2. Look at the three cards. Press **Send my wingman** on one, allow the date and watch the two agents talk.
3. Read the verdict and say yes. Then see if your match says yes.
4. Tick when you're free, choose a time and allow your wingman to ask the café.
5. Press **Book it** and confirm in the café's window.
6. Open **People** and press Alex to see what the catfish check caught.

The people in the demo are made up, so the demo answers for them and says so. To run it again, press **Start the demo again** at the bottom of the page.

## Does it work?

[If we ran a pilot: "N single adults in CITY tried it between DATE and DATE. N finished a date without help. N read the report and said they would meet the person." Add one quote only if its author agreed to it.]

[Real model: "With MODEL NAME, N of N dates we ran ended in a report." Count the failures too.]

[Automated tests: "N tests pass", from a run on the day we submit.]

[If there was no pilot, say so: "Nobody outside our team has tested it yet."]

## Built with

The organisers' agentic-web browser runtime (unchanged), plain JavaScript, Cloudflare Pages, Workers and D1. [Model name actually used on the live site.]

## Screenshots to take (not for the form)

Made-up people only. Use one window size for all of them.

1. The wingman panel with three picks and a reason for each. Use this as the cover.
2. One person's card, then the permission card naming who will be contacted.
3. The date, with both agents' words on screen.
4. The verdict, with the dealbreaker line.
5. Alex stopped by the catfish check.
6. The plan with both approvals.
7. The café's booking window.
8. "Behind the scenes", showing agents from two sites.

The video script is in [07-video-script.md](07-video-script.md).
