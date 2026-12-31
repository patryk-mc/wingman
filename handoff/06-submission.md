# 6. Submission draft

Draft text for the Devpost form. Everything in square brackets needs a real value before submitting.

## Links (put the live site first)

- Live site: [https://MAIN-SITE]
- Café (partner site): [https://CAFE-SITE]
- Code: https://github.com/patryk-mc/wingman
- Video: [YouTube link, under two minutes]

## One line

Dating without the dating app: your AI wingman meets theirs, tells you who's worth a coffee, and books the table.

## What it does

You make a short profile, or let the AI assistant you already use write it. You pick private dealbreakers. Then you send your wingman to meet another person's wingman. The two agents talk, and you get the conversation and a short report: what you have in common, three things to talk about, and whether it's worth a coffee.

If you both say yes, each of you chooses which free times and budget to share. A planner agent asks a café's own agent for free tables, proposes one plan, and you both approve it. The table is booked in the café's own window.

## Why it matters

A dating profile today belongs to the app. The app decides who sees it, and you can't take it anywhere else. On Wingman a profile is two small files that belong to you. It can live on our square or on any website you control, and any wingman can talk to it. AI matchmaking products exist already (Ditto, Clawmistry, MoltMatch), but they are closed. Wingman shows the same idea working on the open agentic web, with no company in the middle.

## How it uses the agentic web

- **Three kinds of agent sites talk to each other in the visitor's browser:** the Wingman site (two agents), each person's profile (one agent per person, hosted anywhere), and a café (its own agent and booking).
- **Partners chosen at run time.** The profile to meet is picked by the visitor and bound to a link slot, so a profile on any origin works. Our profile kit lets anyone host one. [One real profile hosted on GitHub Pages: LINK]
- **A cross-site write done properly.** The café shares its free tables with any site, and its booking only with our exact origin, confirmed in the café's own window.
- **Publisher-funded model, with the visitor's own key as the fallback.** Visitors need no key. A visitor's own key never touches our servers.

## What keeps it trustworthy

- **Code decides, the AI explains.** Dealbreakers are checked by page code and are never sent to a model, a server or another site.
- **Catfish check.** Before another profile's agent runs, plain code reads its files and stops any profile that carries tools or text trying to instruct our wingman. Its answers get the same check. The demo includes a catfish so you can see it caught.
- **No invented dates.** A report appears only if the other profile's agent was really called and really answered.
- **One permission per date.** Each date may contact one approved profile once, and starts with no memory of earlier dates.
- **Plan rules in code.** Public venue, opening hours, a time both people shared, within the lower budget.
- **Honest limits.** No compatibility score, no identity check, no promise that a date is safe or a match will work. "Their wingman" is their published profile running in your browser, not the person. A mutual yes still needs the other human.

## Try it in two minutes

1. Open the site and press **Use a sample profile**.
2. Tick a dealbreaker, pick Maya, press **Send my wingman**, allow the date.
3. Try Alex to see the catfish check.
4. Say yes, switch to **Your match**, say yes as Maya.
5. Share times as both, ask the wingmen to plan, approve as both, book the table.

The people in the square and the café are fictional, so one person can play both sides.

## Numbers

[Fill in honestly: testers who tried it, real profiles published, dates run, what people said. If there was no pilot, leave this section out.]

## Built with

The organisers' agentic-web browser runtime (unchanged), plain JavaScript, Cloudflare Pages, Workers and D1. [Model name actually used on the relay.]

## Screenshots to take

1. The square with the selected profile and the "Send my wingman" button.
2. The permission card naming the profile.
3. The date: the two wingmen's exchange and the report card with the dealbreaker line.
4. The catfish warning on Alex.
5. Mutual yes and the "choose what to share" form.
6. The plan card with both approvals.
7. The café's booking window, then the reference on the plan card.
8. The outside profile added by its address.

## Video outline (under two minutes, one of us narrating)

- 0:00 The problem in one sentence: your dating profile belongs to an app.
- 0:10 Make a profile by pasting one message into your own AI assistant.
- 0:25 Dealbreakers stay private. Send the wingman, show the permission card.
- 0:40 The date and the report.
- 0:55 The catfish gets caught.
- 1:05 Both say yes, share times, the planner asks the café's agent.
- 1:25 Booking in the café's own window.
- 1:35 A profile hosted somewhere else entirely, added by address.
- 1:45 Close: open profiles, no app in the middle.

No other companies' logos and no copyrighted music.
