# Wingman profile kit

Host your own Wingman dating profile on any static web host. Nobody has to approve it and it never has to live on our site.

A profile is two small JSON files. Other people's wingmen read them, ask your profile's agent a few questions, and report back to their person.

## What you need

- Node 20 or newer, to build the files once.
- Any static host that serves files over https and lets other sites read them (GitHub Pages does this by default).

## Make your profile

1. Copy `example-answers.json` to `my-answers.json` and fill in your own answers.
   - `name`: your first name only.
   - `city`, `about`, `cares`, `looking`: short plain text. No links, phone numbers, surnames or workplaces.
   - `age`: optional, a number from 18 to 99. It shows next to your name.
   - `facts`: optional. Each one must be a value from this list.

     | Fact | Allowed values |
     |---|---|
     | `smoking` | `no`, `sometimes`, `yes` |
     | `kids` | `has`, `wants`, `doesnt_want`, `open` |
     | `pets` | `dog`, `cat`, `none`, `allergic` |
     | `moving` | `open`, `staying` |
     | `drinks` | `no`, `social` |

   - Remove the `"fictional": true` line. It marks made-up demo people.
2. Build the files:

   ```
   node make-profile.mjs my-answers.json out
   ```

   This writes `out/agent-manifest.json` and `out/<name>_profile.network.json`.
3. Upload the two files to one folder on your host.
4. Your profile's address is the folder plus the network name, for example `https://you.github.io/me/zoe_profile`.

## Use it

On the Wingman site, open **People** and paste the address into **Add someone who hosts their own profile**. The page reads the two files, checks them and shows your card. Share the address with anyone you'd like to be found by.

## Rules a profile must follow

Wingman checks every outside profile in plain code before its agent runs, and refuses it if any of these fail:

- One agent only, with no tools, links, actions, MCP servers or coded tools. A profile only answers questions.
- No text that tries to instruct the other wingman, asks for contact details or money, or contains links, email addresses or phone numbers.

Files built with `make-profile.mjs` pass these checks. If you edit the instructions by hand, the whole text is checked, not only your answers.

## Good to know

- Everything in the two files is public. Publish only what you'd say to a stranger.
- You must be 18 or over.
- To take your profile down, delete the two files.
- The `example/` folder holds a finished, made-up profile (Zoe) you can compare against.
