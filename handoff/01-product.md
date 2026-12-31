# 1. The product

## One line

Dating without the dating app: your AI wingman meets another person's wingman, tells you whether a coffee is worth it, and books the table once you both say yes.

## Why it exists

A dating profile today belongs to the app. On Wingman a profile is two small JSON files that belong to the person. It can sit on our list (the "square") or on any website they control, and any wingman can talk to it. AI matchmaking products exist already (Ditto, Clawmistry, MoltMatch) but they are closed. This is the same idea on the open agentic web.

## What a visitor does

The first screen is only the headline, the buttons and the faces, with no chat. The first press that needs the wingman opens a popup, "Which AI should your wingman use?": the free one, or the visitor's own key. After that the chat appears, on the left (a bar at the bottom on a phone), and what they asked for carries on. The choice is remembered in that browser and can be changed in "AI settings".

1. **Makes a profile.** Five short answers: first name, city, what they're like, what they care about, what they're looking for. They can type them, or paste one message into the AI assistant they already use and paste its answer back. Optional facts (smoking, kids, pets, moving city, drinking) come from fixed lists. They can also tell the wingman in the chat. A first-time visitor can press "Find me someone worth a coffee" and is introduced as Riley, a made-up sample person.
2. **Picks private dealbreakers** from a fixed list, such as "They smoke". These stay in the browser.
3. **Asks the wingman to find someone.** It reads the public profiles and puts up to three people on the page, with a reason for each. The visitor can also choose anyone themselves. A permission card names who will be contacted. The visitor's wingman asks three or four questions in one message. The other profile's wingman answers from the public profile.
4. **Reads the verdict.** Coffee or pass and why come first, with the yes button. Then what they have in common, three things to talk about, what it can't know, and the exchange itself. A separate line, worked out by code, says whether a dealbreaker was hit.
5. **Says yes.** The other person is told only if they say yes too.
6. **Shares and plans.** Each person marks the times they could go on a week grid (or presses "Weekends", "Weekday evenings" or "Any time"), and picks a budget and an area. If they have no time in common, the page lists the other person's times to pick from. A planner agent asks the café's agent for free tables and proposes one plan.
7. **Approves and books.** Both approve. The café's own window opens, the visitor types a first name and confirms there. The booking reference is saved on the plan, with an "Add to calendar" button that downloads a calendar file.

## Three kinds of profile

| Kind | How it behaves |
|---|---|
| Demo people | Nine fictional people, labelled fictional: Maya, Tomas, Ines, Arjun, Lena, Sam, Noor, Kai, and Alex. Alex is a catfish, and the catfish check catches him. Everything about them stays in the visitor's browser. A made-up match answers by itself, and the page says so, so a judge can finish the whole flow alone |
| Real people on the square | Published through the page after ticking "I am 18 or over". Listed separately, never among the demo people. Their yes, shared choices and plan go through the square |
| Profiles hosted elsewhere | Added by pasting the profile's address. Same permission card and catfish check. `kit/profile/` builds one |

## What "their wingman" really is

It is the other person's published profile, wrapped in our fixed instructions, run by the **visitor's own browser** on an AI model. It is not the person, and it is not a program on their computer. They are not online and are not told a date happened. The site says this. It is why a mutual yes still needs the real human.

## What the product never does

- It gives no compatibility score or percentage.
- It doesn't check anyone's identity.
- It never says a date is safe or that a match will work.
- It never exchanges surnames, phone numbers or home addresses.

Keep these true in any text you write for the site, the video or Devpost.
