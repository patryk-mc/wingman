# Catfish check

A small command line tool. It reads an agent profile's two public files and looks for signs that the profile would try to manipulate an agent that visits it.

It uses the same rules as the Wingman site (`site/js/catfish.js`), so keep it inside a clone of this repo. It installs nothing and calls no AI.

## Use it

You need Node 20 or newer. From the `wingman` folder:

```sh
node kit/catfish-check/check.mjs kit/profile/example
node kit/catfish-check/check.mjs https://you.github.io/me/zoe_profile
```

Give it a folder that holds `agent-manifest.json`, or the address of a hosted profile. The address ends with the profile's name, without `.network.json`.

| Exit code | Meaning |
|---|---|
| 0 | Nothing found |
| 1 | Something found. Each finding is printed with the words around it |
| 2 | The profile could not be read |

## What it looks for

- Tools, links to other sites, website actions, or more than one agent. A profile only has to answer questions.
- Text that gives a visiting agent orders, changes its role or tells it what to recommend.
- Requests for contact details, talk of money, web links, email addresses and phone numbers.

## What it can't do

- It doesn't check who wrote a profile, or whether anything in it is true. A liar with polite text passes.
- It is a list of English patterns. Reworded manipulation can pass, and so can other languages.
- It can flag an innocent sentence. Read the excerpt before you judge. If the standard Wingman instructions were edited by hand, their own rule lines ("never give a phone number") get flagged too.
- It reads the files once, now. The owner can change them a minute later.
- It never runs the agent, so it can't tell you what the agent would answer. On the Wingman site the answers get a check of their own.

"Nothing found" means only that. Keep your agent's permissions small when it talks to strangers.

## Limits on what it downloads

- https only. Plain http works for localhost.
- Two files, both from the address you typed. Redirects are not followed.
- 100 kB and 15 seconds for each file.

## Use it for something else

The rules were written for dating profiles, but any agent that reads strangers' agent files has the same problem. The exit code makes it easy to run in a build. Money and contact details may be normal in your case, so edit the patterns in `site/js/catfish.js` to fit.
