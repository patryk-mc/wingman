# 1. The product

## One line

Dating without the dating app: your AI wingman meets another person's wingman, tells you whether a coffee is worth it, and, once you both say yes, finds a place that suits you both and books it.

## Why it exists

A dating profile today belongs to the app. On Wingman a profile is two small JSON files that belong to the person. It can sit on our list (the "square") or on any website they control, and any wingman can talk to it. AI matchmaking products exist already (Ditto, Clawmistry, MoltMatch) but they are closed. This is the same idea on the open agentic web.

## What a visitor does

The first screen is only the headline, the buttons and the faces, with no chat. The first press that needs the wingman opens a popup, "Which AI should your wingman use?": the free one, or the visitor's own key. After that the chat appears, on the left (a bar at the bottom on a phone), and what they asked for carries on. The choice is remembered in that browser and can be changed in "AI settings".

1. **Makes a profile.** Short answers: first name, age, city, what they're like, what they care about, what they're looking for. They can type them, or paste one message into the AI assistant they already use and paste its answer back. Optional facts (smoking, kids, pets, moving city, drinking) come from fixed lists. They can also tell the wingman in the chat. A first-time visitor can press "Find me someone worth a coffee" and is introduced as Riley, a made-up sample person.
2. **Picks private dealbreakers** from a fixed list, such as "They smoke". These stay in the browser.
3. **Asks the wingman to find someone.** It reads the public profiles and puts up to three people on the page, with a reason for each. The visitor can also open anyone themselves.
4. **Sees the person first.** Every person has a card: picture, first name, age, city, a short brief and "Clears your dealbreakers" when that is so. "Not for me" hides them from the picks in that browser. Only "Send my wingman" starts a date; the chat can open a card but never start one. A permission card then names who will be contacted. The two wingmen then talk for five rounds, one question and one answer each: an opening, two follow-ups on something the other just said, one possible sticking point, and a close. The other wingman answers from the public profile only, and says so when something isn't in it.
5. **Reads the verdict.** Coffee or pass and why come first, with the yes button. Then three things to talk about, what fits, what might not, what it can't know, and the whole conversation. A separate line, worked out by code, says whether a dealbreaker was hit.
6. **Says yes.** The other person is told only if they say yes too. After that the two can write to each other, on the Plan tab, before and after booking. The chat carries the person's first name and has a switch: the person, or their wingman. With a real person, "Jo" is just the two of them, and either can unmatch or block. "Jo's wingman" is an AI that answers questions from Jo's public profile. Jo isn't told, and that chat stays in the visitor's browser. A made-up person can't write, so their wingman answers under both names. It is one chat, and the line under the title says so. With the visitor's own wingman in the side panel, that makes two AIs and one person to talk to for every real match.
7. **Shares and plans.** Each person marks the times they could go on a week grid (or presses "Weekends", "Weekday evenings" or "Any time"), and picks a budget and an area. If they have no time in common, the page lists the other person's times to pick from. One button, "Compare places for all these times", has a planner agent ask three places through their own agents (see below). Page code picks the place and time, and the plan says why, what else fits and why a place was left out. Picking another option makes a new plan that both approve again.
8. **Approves and books.** One button, "Book it", approves the plan and opens that place's own window, already filled in. The visitor presses "Confirm booking" there and it closes itself. The booking reference is saved on the plan, with an "Add to calendar" button that downloads a calendar file.

"Start the demo again", in the footer and in "AI settings", asks first, then clears the visitor's profile, dealbreakers, dates, plans and AI choice from that browser and shows the first screen again. It also deletes their published profile. An AI key they saved stays until they delete it.

## The three places

All three are made up, and every page and every mention says so.

| Place | What | Where | About | Open |
|---|---|---|---|---|
| Juniper Café | Coffee and cake | Old town | €8 each | Every day, 09:00 to 20:00 |
| Harbour Table | Sit-down dinner. Few tables, so some evenings are full | Riverside | €24 each | Tuesday to Sunday, 18:00 to 22:30 |
| The Kiln Room | Pottery taster for two, at fixed start times | Old town | €14 each | Wednesday to Friday afternoons, and weekends from 09:30 |

**How the page chooses.** First it leaves out every place that is closed, full, over the lower of the two budgets, or gave no clear answer. Of the rest, the one that meets most of the two people's area wishes wins ("No preference" counts for nobody). If that is level, the earliest time wins, then the lower price, then a fixed order. The area is a wish, not a must: when only one person's wish or nobody's is met, the page says so. Prices are estimates. When a place didn't answer, the page says how many did, and never calls the result the best one there is.

## Three kinds of profile

| Kind | How it behaves |
|---|---|
| Demo people | Twenty-five fictional people, labelled fictional, each with a drawn face. One of them, Alex, is a catfish, and the catfish check catches him. Everything about them stays in the visitor's browser. A made-up match answers by itself, and the page says so, so a judge can finish the whole flow alone |
| Real people on the square | Published through the page after ticking "I am 18 or over". First name only. Every visitor sees them under "Real people", apart from the demo people. They have no drawn face; the card shows their wingman. Each has a public link, `/#p/<id>`, to copy or share. Only the browser that published can change or delete it. Their yes, shared choices and plan go through the square |
| Profiles hosted elsewhere | Added under "Add someone who hosts their own profile". The page reads and checks the two files when the visitor presses "Look at this profile", then shows the card. Same permission card before a date. `kit/profile/` builds one |

## What "their wingman" really is

It is the other person's published profile, wrapped in our fixed instructions, run by the **visitor's own browser** on an AI model. It is not the person, and it is not a program on their computer. They are not online and are not told a date happened. The site says this. It is why a mutual yes still needs the real human.

## What the product never does

- It gives no compatibility score or percentage.
- It doesn't check anyone's identity.
- It never says a date is safe or that a match will work.
- It never exchanges surnames, phone numbers or home addresses.

Keep these true in any text you write for the site, the video or Devpost.
