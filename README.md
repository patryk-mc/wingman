# Wingman

Dating without the dating app. Your AI wingman meets another person's wingman, reports back on whether you two should meet, and on a mutual yes asks three places' own agents what is free and plans a first date at the one that suits you both.

**Try it: [wingman-date.trywingman.workers.dev](https://wingman-date.trywingman.workers.dev)**. No sign-up and no key needed.

![The Wingman landing page: "Meet someone new. Your wingman goes first."](docs/landing.png)

Built for the Open Agentic Web Challenge on the organisers' open [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) runtime. Everything runs in the visitor's browser. There is no app, no account and no matching algorithm on a server.

## Why it is different

Dating apps own your profile and decide who you see. Here a profile is two small JSON files that belong to the person. It can live on our square or on any static host, and any wingman can talk to it. AI dating products already exist (Ditto, Clawmistry, MoltMatch); they are closed. This one is open.

## What a visitor does

1. **Make a profile.** Type five short answers, or paste the message we give you into the AI assistant you already use and paste its answer back.
2. **Pick private dealbreakers** from a fixed list. They stay in your browser.
3. **See who they are, then send your wingman.** Each person has a card. "Send my wingman" is the only thing that starts a date. One permission card names who will be contacted. The two wingmen talk for five rounds, the other one answering from its person's public profile, and you get the conversation plus a short report.
4. **Say yes.** The other person is told only if they say yes too. Then you can write to each other. No AI gets the messages of two real people. You can also switch to the other person's wingman, an AI that answers from their public profile. A made-up person's wingman answers for them, and the page says so.
5. **Plan.** Each of you chooses which free times, budget and area to share. The planner asks three places, each through its own agent: a café, a dinner restaurant and a pottery studio. Code compares their answers, puts one plan forward, says why, and shows what else fits. You both approve, and it is booked in that place's own window.

A published profile gets a public link to share. Whoever opens it sees that person's card and can send their own wingman.

The demo people and the three places are fictional and labelled so. A made-up match answers by itself, and the page says so.

## How it is built

| Part | Folder | What it does |
|---|---|---|
| Main site | `site/` | Static page. Network `wingman` with two agents: `wingman` (reads only) and `planner` (plans, books, sends a yes) |
| Square | `workers/square/` | Cloudflare Worker with a D1 database. Hosts profiles, the list, yes signals, what a matched pair chose to share, their plan and their messages |
| AI relay | `workers/relay/` | Cloudflare Worker that passes visitors' model calls to Cloudflare Workers AI, and to Google's Gemini when that allowance is used up, up to a daily limit. A visitor can use their own key instead |
| Juniper Café | `cafe/` | An agentified site of its own. Old town, coffee and cake, about €8, daytime. Shares its free tables with any site and its booking only with the main site |
| Harbour Table | `harbour/` | The same, for a restaurant. Riverside, dinner, about €24, evenings, closed on Mondays |
| The Kiln Room | `kiln/` | The same, for a pottery studio. Old town, taster sessions at fixed times, about €14, closed on Mondays and Tuesdays |
| Profile kit | `kit/profile/` | Build and host your own profile anywhere |

Live addresses:

| Site | Address |
|---|---|
| Wingman | https://wingman-date.trywingman.workers.dev |
| Juniper Café | https://wingman-cafe.trywingman.workers.dev |
| Harbour Table | https://wingman-harbour.trywingman.workers.dev |
| The Kiln Room | https://wingman-kiln.trywingman.workers.dev |

Plain JavaScript with no framework and no build step for the pages. The organisers' browser runtime is used unchanged.

### Code decides, the AI explains

- **Dealbreakers** are compared with a profile's published facts by page code. They are never put into a model request or a tool result.
- **Catfish check.** Before another profile's agent runs, plain code reads its files. A profile with tools, links, actions or text that tries to instruct our wingman is stopped with a warning. The answer is checked the same way before our model reads it.
- **Proof the date happened.** A report is shown only if the chosen profile's agent was really called and really answered in every round. Otherwise the page says the date didn't happen, or where it broke off.
- **One date, one permission.** Each date runs on a fresh engine with no memory of earlier dates. It may contact the one approved profile five times, as the card says, and nothing else.
- **Choosing the place.** Page code ranks what the places' own agents answered: the areas you two asked for, then the earliest time, then the lower price. A place that is closed, full, over either budget, silent or unclear is left out, and the page says why.
- **Plan rules.** A plan must fall in a time both people shared, at a public venue, inside opening hours and within the lower budget, or it is refused.
- **Only one action can't be undone:** sending a yes. It always asks first.

### What is stored where

- In your browser: your draft profile, dealbreakers, reports and plans.
- On the square: published profiles (public), yes signals, and what a matched pair chose to share until the date is booked or cancelled, or for about seven days (a daily job deletes them). A real pair's plan, both approvals and the booking reference are kept there too, until it is cancelled or for about seven days. We can see a one-sided yes; the other person can't. Also a hash of each owner token, and for about two days a publish count per hashed network address.
- On the relay: a daily count of AI calls per hashed network address. It does not store messages.
- At Cloudflare, on the free option: AI requests go through the relay to Cloudflare Workers AI, which runs an open model. When its daily allowance is used up, they go to Google's Gemini on a free plan instead, where Google may use them to improve its products. They contain profile text (the visitor's own and the other person's), the date's questions and answers, and chat messages with where matches and plans stand. Never dealbreakers.
- A visitor who uses their own AI key sends those requests to their own provider instead. The key goes only to that provider, never to our servers.

### What it does not do

It gives no compatibility score, verifies nobody's identity and never says a date is safe or that a match will work. "Their wingman" is their published instructions running in your browser on a model, not the person. A mutual yes still needs the other human.

## Run it locally

You need Node 22 or newer, `wrangler`, and a clone of the organisers' repo next to this one (`../agentic-web`). [scripts/README.md](scripts/README.md) has the commands for the whole stack, including a scripted stand-in for the AI model so nothing costs money.

Tests:

```
node --test "site/tests/*.test.mjs" "cafe/tests/*.test.mjs" "harbour/tests/*.test.mjs" "kiln/tests/*.test.mjs"
(cd workers/relay && npm test)
(cd workers/square && npm test)
```

Stage 1 check, from the organisers' repo:

```
node conformance/check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only
```

## Host your own profile

See [kit/profile/README.md](kit/profile/README.md).

## Who made it

Patryk McGlynn and Leo, for the Open Agentic Web Challenge (January 2027).

## Licence

[Apache-2.0](LICENSE). The browser runtime in each site's `runtime/` folder is copied unchanged from the organisers' repo, also Apache-2.0.
