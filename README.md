# Wingman

**Dating apps get you stuck in the chat. Wingman finds out who's worth a coffee, then books it.**

Your AI wingman meets another person's wingman, tells you whether you two should meet, and, once you both say yes, plans and books a first date.

**Try it: [wingman-date.trywingman.workers.dev](https://wingman-date.trywingman.workers.dev)**. No sign-up, no key needed.

![The Wingman landing page: "Meet someone new. Your wingman goes first."](docs/landing.png)

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) on the organisers' open [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) runtime.

## The problem

**People who want to meet someone in person get stuck in the chat.**

A dating profile says little and can't answer questions, so you have to ask each person yourself. That means days of messaging strangers, only to find out you never wanted to meet, or the chat dies before anyone suggests a time.

Finding out if someone is worth a coffee shouldn't take longer than the coffee.

Wingman is for single adults in one city who want a real date and are tired of the texting stage.

## Our answer

**Every dating profile gets an agent that can answer questions.** Yours talks to theirs and gives you a straight answer: coffee or pass, why, and what it couldn't find out. If you both say yes, a planner asks three places' own agents what is free and books the one that suits you both.

| What goes wrong today | What Wingman does |
|---|---|
| You have to question every person yourself | Your wingman does the first round. It talks to theirs for five rounds while you watch |
| You find out too late that you didn't want to meet | You get the verdict before you start chatting |
| An agent can't feel a spark, and a profile doesn't say everything | After you both say yes, you write to the person, or ask their wingman what their profile says |
| The chat dies before anyone suggests a time | The planner turns two yeses into a time, a place and a booking |
| Strangers write these profiles | Code checks each profile for tricks before your agent talks to it, and your dealbreakers stay private |

## Try it in two minutes

1. Press **Find me someone worth a coffee** and choose the free AI. Without a profile, you are introduced as Riley, a made-up person.
2. Your wingman picks up to three people and says why. Open a card, press **Send my wingman** and allow the date.
3. Watch the two agents talk, then read the verdict and say yes.
4. Share when you're free and press **Compare places for all these times**. Three separate sites answer through their own agents.
5. Press **Book it** and confirm in that place's own window.
6. To see an attack being stopped, open **People** and choose **Alex**. The page shows what the check caught and offers no date.

The demo people and the three places are fictional and labelled so. A made-up match answers by itself, so you can finish the whole flow alone. **Start the demo again**, at the bottom of the page, clears everything.

The free AI has a daily limit shared by all visitors. If it runs out, you can add your own key under **AI settings**.

## Design choices

**An agent for each side, not one matchmaker in the middle.** A single AI reading both profiles would need one company to hold them all. With two agents, each person's side is their own published file, and your wingman can meet a profile it has never seen, on a site we don't run.

**The agents narrow it down, then the people take over.** An agent can find out whether the basics fit. It can't tell you if you'll like each other. So it never says yes for you, and no AI reads the messages between two real people.

**You see the person first.** The wingman can suggest people, but only you can send it on a date, and a permission card names who it will contact.

**A straight verdict, with no score.** A compatibility percentage would look more certain than it is. You get reasons, what might not fit, what the agent couldn't know and the whole conversation.

**Code decides, the AI explains.** Models invent things, so plain code makes the decisions that matter:

- **Dealbreakers** are compared on the page. They never go into a model request.
- **A verdict** appears only if the other agent was really called and answered in every round.
- **A plan** must fit a time you both shared, the opening hours and the lower of your two budgets. Its time and price must come from the place's own agent.
- **The place** is ranked by the areas you asked for, then the earliest time, then the lower price. The page says why it won and why others were left out.

**A profile you can take with you.** It is two small JSON files. They can sit on our list, called the square, or on any static host.

## How it uses the open agentic web

```mermaid
flowchart LR
  subgraph browser["Your browser"]
    W["Your wingman"]
    P["Your planner"]
    T["Their wingman"]
    C["Page code: checks and rules"]
  end
  F["Their profile files<br/>on our square or any host"] -->|"read and checked"| C
  C --> T
  W <-->|"the date, five rounds"| T
  P -->|"what is free?"| J["Juniper Café<br/>own site, own agent"]
  P -->|"what is free?"| H["Harbour Table<br/>own site, own agent"]
  P -->|"what is free?"| K["The Kiln Room<br/>own site, own agent"]
```

- **Agents from different sites meet in the browser.** Every profile and every place publishes its agent as JSON. The organisers' runtime, used unchanged, loads and runs them on the page.
- **You choose the partner while the page is running.** Most links between sites are written in advance. Our date link is empty until you pick someone, so it also works with a profile hosted elsewhere.
- **Booking crosses from one site to another.** Each place shares its free times with any site. It takes a booking only from our exact address, and only after you confirm in its own window.
- **You choose the AI.** Use the free one or bring your own key. Your key goes straight to your provider, never to our servers.

## Talking to strangers' agents

A profile is text from a stranger that your AI will read, so it can carry orders for your AI. Alex, one of our made-up people, hides one in his profile.

- **Before the date,** code reads the profile's files. Tools, links or text that tries to instruct your wingman stop it there.
- **During the date,** every answer gets the same check before your model reads it.
- **Each date starts fresh,** with no memory of earlier ones. It may contact only the profile you approved, and only five times.
- **Sending a yes always asks first.** The other person learns about it only if they say yes too.

The check looks for known patterns of manipulation. Cleverly reworded text can still get past it, which is why the other limits exist.

## Tools you can reuse

- **[Profile kit](kit/profile/README.md):** build your own profile's two files and host them anywhere.
- **[Catfish check](kit/catfish-check/README.md):** a command line tool that screens an agent's files before your agent talks to it. The rules were written for dating, but the problem applies to any agent that reads strangers' agents.

## What it doesn't do

- It doesn't check anyone's identity, and never says a date is safe or that a match will work.
- "Their wingman" is their published profile running on an AI model in your browser. It isn't the person, and it knows only what the profile says.
- The AI can still get small details wrong, so the whole conversation is there to read.
- A profile hosted elsewhere can go on a date, but a mutual yes, a plan and a booking still need a profile on our square. Opening that up is the next step.
- No real table is booked. We built the three places for this demo.

## What is stored where

| Where | What |
|---|---|
| Your browser | Your draft profile, dealbreakers, reports and plans, and your AI key if you save one |
| The square (our server) | Published profiles, which are public. Yes signals, and we can see a one-sided yes even though the other person can't. Matched people's messages, as plain text that whoever runs the server can read, until one of them unmatches, blocks the other or deletes their profile. What a matched pair shared, their plan and booking reference, until cancelled or for about seven days. A hash of each owner token and, for about two days, a publish count per hashed network address |
| The AI relay (our server) | A daily count of AI calls per hashed network address. It stores no messages |
| The AI provider | Profile text, the date's questions and answers, and your chat with the wingmen. On the free option that is Cloudflare Workers AI, or Google's Gemini once its daily allowance is used up (on a free plan, where Google may use requests to improve its products). With your own key it is your own provider. Never your dealbreakers |

## What is in this repo

| Part | Folder | What it does |
|---|---|---|
| [Wingman](https://wingman-date.trywingman.workers.dev) | `site/` | The main site. Two agents: `wingman` finds people and goes on dates, `planner` compares places, plans and books |
| [Juniper Café](https://wingman-cafe.trywingman.workers.dev) | `cafe/` | Coffee and cake in the old town, about €8, daytime |
| [Harbour Table](https://wingman-harbour.trywingman.workers.dev) | `harbour/` | Dinner by the river, about €24, evenings |
| [The Kiln Room](https://wingman-kiln.trywingman.workers.dev) | `kiln/` | Pottery tasters in the old town, about €14, fixed start times |
| Square | `workers/square/` | Cloudflare Worker and D1 database for profiles, yes signals, plans and messages |
| AI relay | `workers/relay/` | Cloudflare Worker that passes model calls to the free AI, up to a daily limit |
| Kits | `kit/` | The profile kit and the catfish check |

The pages are plain JavaScript, with no framework and no build step.

## Run it and test it

You need Node 24, `wrangler` 4 and a clone of the [organisers' repo](https://github.com/cognizant-ai-labs/agentic-web) next to this one. [scripts/README.md](scripts/README.md) has the commands for the whole stack, with a scripted stand-in for the AI so nothing costs money.

The project has more than 600 automated tests:

```sh
node --test "site/tests/*.test.mjs" "cafe/tests/*.test.mjs" "harbour/tests/*.test.mjs" "kiln/tests/*.test.mjs"
(cd workers/relay && npm test)
(cd workers/square && npm test)
```

All four live sites passed the organisers' Stage 1 check on 1 January 2027. To repeat it, run this from their repo:

```sh
node conformance/check_site.mjs https://wingman-date.trywingman.workers.dev/
```

## Who made it

Patryk McGlynn and Leo Bonet, for the Open Agentic Web Challenge, January 2027.

## Licence

[Apache-2.0](LICENSE). The browser runtime in each site's `runtime/` folder is copied unchanged from the organisers' repo, also Apache-2.0.
