# 4. Rules that must not be broken

## The organisers' checker

It opens the submitted address in a real browser, with no human, and must end in PASS. What that means for edits:

- **The chat must be on the root page and reachable by the checker.** The chat is hidden until an AI is chosen. The checker opens hidden parts only through visible buttons whose `aria-controls` names them, so `#ask-wingman` and `#ai-pick-free` must keep `aria-controls="assistant"`. It presses the first, then "Use the free one", and the chat is there. It finds the chat by the runtime's element ids (`#ns-input`, `#ns-send`, `#ns-key`, `#ns-apply`, `#ns-msgs`) and types into it. Don't rename, remove or hide these in a way that stops typing and clicking.
- **"AI model settings" must stay reachable.** The checker types a key there. They have their own tab, "AI settings", and stay inside `#wingman-app`, where the runtime looks for them.
- **The "say yes" dialog must really open.** `send_yes` is marked as an action that can't be undone, and the checker confirms a real dialog appears and that answering "no" sends nothing.
- **The consent card must appear before a partner site is contacted**, and declining must contact nothing.
- **The published files must stay readable by other sites:** `agent-manifest.json`, `links.json`, the network file, with the CORS headers in `_headers`.
- **A model request must contain the agents' instructions as written in the hocon.** Don't rewrite instructions at run time.
- **The relay must never answer with an error status** for a valid request. It answers with the "add your own key" reply instead.

Run the checker after any change that touches these (see [03-run-and-test.md](03-run-and-test.md)).

## The organisers' runtime

`runtime/` in `site/`, `cafe/`, `harbour/` and `kiln/` must stay byte-identical to `agentic-web/skills/agentify-website/runtime/`. Check with:

```sh
diff -r site/runtime ../agentic-web/skills/agentify-website/runtime
```

To change how something from the runtime looks, use CSS, or wrap it from `site.js`. Never edit the runtime's files.

## The promises the product makes

Each of these is true in the code and covered by tests. Keep them true.

1. **Dealbreakers never leave the browser.** They are in no AI request, no tool result, no request to the square, a place or a profile's host, and not in the "share with a friend" text.
2. **A visitor's own AI key goes only to their provider.** Never to our relay, square or the three places.
3. **Other people's text is untrusted.** Profile text and other agents' answers are always put on the page as text (`textContent`), never as HTML. They must never be able to make our agents call a tool.
4. **Nothing is fetched from an outside profile's address before the visitor presses "Look at this profile"**, plain code checks the files before anything from them is shown, and its agent runs only after the permission card.
5. **A report appears only if the date really happened**, in every round, and only "Send my wingman" starts a date. The chat can't.
6. **Only a profile's owner can change it, delete it or say yes from it.** A one-sided yes is never revealed to the other person.
7. **Nobody can write to anyone before both said yes.** The square checks it on every request, not only the page.
8. **Messages between two real people never go to any AI**, ours or the visitor's. Before the first one the page says that our server stores them and can read them. Unmatching, blocking or deleting a profile deletes them, and a block stays on the server. The visitor can ask a real match's wingman, which is an AI. That is a separate thread, kept in this browser only, and the page says that what is written there goes to the AI. Nothing from the thread between the two people is ever added to it.
9. **A made-up person's answers are never shown as a human's.** The chat has the person's name, so the line right under it, "<Name> is made up, so their wingman answers for them.", must always be visible there, and each answer is signed "<Name>'s wingman". The same signature goes on a real person's wingman's answers.
10. **The page loads nothing from other servers.** No CDN scripts, web fonts or remote images. This is our own rule: a visitor's browser should contact only the addresses the page names.
11. **Plain, true wording.** No "safe", "verified", "perfect match" or scores. Fictional people and the three places are labelled fictional, everywhere they are named. The text about what the server stores must match what `workers/square` actually stores.
12. **A place speaks only for itself.** Free times, prices and references count only when that place's own action returned them in this visit. What an agent's model writes is never read as a fact, and one place's answer or reference never counts for another.
13. **Page code picks the place**, by the fixed order in [01-product.md](01-product.md), and the reason on the page is written by that code. Never say "best", and never say both asked for an area when only one did.
14. **A place gets dates, hours and "two people", and nothing about the two.** The first name is typed in the place's own window.

`site/tests/hostile.test.mjs` holds the tests that attack these. If a change breaks one, the change is wrong, not the test.

## Code decides, the AI explains

Any decision that matters is made by ordinary code: the dealbreaker check, the catfish check, whether a date happened, which place wins, whether a plan is allowed. The AI writes and proposes. Don't move a decision into a prompt.

## Secrets

- The only secret is the AI provider key.
- Locally it goes in `workers/relay/.dev.vars`, which git ignores. Deployed, it is set with `wrangler secret put PROVIDER_API_KEY`.
- Never put a key in the repo, a page script, the manifest, a test or a commit message.

## How to work in this repo

- **Work on a branch and open a pull request.** Don't push to `main` directly. The repo is public, so pushing needs an invitation from Patryk as a collaborator.
- **Before pushing:** all three test suites pass, and the checker passes if you touched the page, the chat, the agents or the manifest.
- **Keep changes small and in the existing style:** plain JavaScript modules, no build step, no new dependencies, small classes with static methods, short doc comments.
- **Changing an address?** Use `scripts/set-addresses.mjs`, never find-and-replace by hand, then rebuild the network files.
- **Changing agent instructions?** Edit the `.hocon`, rebuild, run the tests and the checker. Instruction text is also checked for size: each agent's call must stay under 16,000 characters.
- **Real people's profiles** are never shown in the judges' demo, and nobody is filmed or quoted without agreeing. Everyone publishing is 18 or over and uses a first name only.
