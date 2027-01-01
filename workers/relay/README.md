# Wingman AI relay

A small Cloudflare Worker that pays for the visitors' model calls. The site's agents run in
the browser and call this relay with no key. The relay checks the request, adds the site's
provider key, forwards the call, and streams the reply back unchanged.

| Route | Reply |
|---|---|
| `POST /v1/chat/completions` | OpenAI-style streamed chat reply |
| `GET /v1/models` | The allowed model names |
| `GET /` | One line of text |
| `OPTIONS` on any path | CORS preflight |

Anything else is a 404. Every response allows any origin.

In the site's `agent-manifest.json`, set `llm_router.base_url` to the Worker's address plus
`/v1`, with no trailing slash, and `publisher_funded` to `true`.

## Config

These are `vars` in `wrangler.jsonc`.

| Name | Default | Meaning |
|---|---|---|
| `UPSTREAM_URL` | `https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/v1` | OpenAI-compatible provider. Set to Cloudflare Workers AI, with your account id in place of `ACCOUNT_ID`; any other provider with the same format works |
| `ALLOWED_MODELS` | `alibaba/qwen3.8-flash` | Model names the browser may send, separated by commas. This is the name in the site's network file |
| `UPSTREAM_MODEL` | `@cf/openai/gpt-oss-20b` | If set, every call is sent with this model name, whatever name the browser sent. Clear it to send the browser's name |
| `FALLBACK_URL`, `FALLBACK_MODEL` | Google's Gemini | A second OpenAI-compatible provider, asked only when the first refuses or fails. `FALLBACK_MODEL` may list several models, separated by commas; a refused call goes to the next one. Used with the secret `FALLBACK_API_KEY`. Without that secret there is no second provider |
| `REASONING_EFFORT` | `low` | If set, sent as `reasoning_effort`, so a model that thinks first spends few tokens on it |
| `MAX_TOKENS` | `2000` | `max_tokens` on every call |
| `MAX_BODY_BYTES` | `120000` | Largest request body |
| `DAILY_REQUEST_CAP` | `4000` | Calls per UTC day, all visitors together |
| `PER_VISITOR_DAILY_CAP` | `600` | Calls per UTC day for one IP address. A full visit is about 40, and judges in one office share an address |
| `ALLOWANCE_MESSAGE` | "Today's free allowance on this site is used up. ..." | Text shown when the relay cannot answer |

The provider key is the secret `PROVIDER_API_KEY`. Never put it in `wrangler.jsonc`.

## Test and run locally

```sh
npm test
cp .dev.vars.example .dev.vars   # then add the key; the file is gitignored
npm run dev                      # http://localhost:8799
```

Without a key, the relay still runs and gives the allowance reply.

## Deploy

```sh
wrangler login
wrangler deploy
wrangler secret put PROVIDER_API_KEY
```

Then check that a real model answers:

```sh
curl -N https://<worker address>/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"alibaba/qwen3.8-flash","messages":[{"role":"user","content":"Say hi"}]}'
```

If the reply has `"model":"wingman-relay"`, it is the allowance reply, not a model. Run
`wrangler tail` and send the call again to see the reason.

## Limits

- A Durable Object counts the calls. It handles one call at a time, so parallel calls cannot
  slip past a cap. It works on the Workers Free plan.
- One chat message can use several calls, because each agent and each tool step makes its own.
- A call counts even if the provider then fails. Refused calls do not count.
- Visitors are counted by a SHA-256 hash of IP address and date. The address itself is not
  stored. Old counts are deleted on the first call of the next day.
- People who share an IP address share the visitor cap. An IPv6 visitor is counted by /64, the
  block one connection gets.
- A request may have at most 100 messages, all plain text.
- The relay drops body fields it does not know, and tools that are not the caller's own
  functions, because providers charge extra for tools such as web search.
- Anyone can call the relay, since its address is public. Set a spending limit on the
  provider key too. That is the only hard limit on cost.

## Why failures return status 200

The relay replies with status 200 and a normal chat stream that says `ALLOWANCE_MESSAGE` when:

- a daily cap is reached
- the secret is missing, or the counter fails
- the provider refuses, fails, or sends no headers within 25 seconds
- the provider answers 200 with an error in JSON, as Cloudflare can when the day's free
  allocation is used up

A provider that ignores `stream: true` and sends one whole JSON reply is fine: the relay turns
it into a stream, tool calls included.

The hackathon's automatic checker counts 402, 408, 429 and 5xx from the model router as "site
down". With this reply, the chat shows the message and the site stays usable.

The catch is that an outage looks like a used-up allowance. The real reason is only in the
Worker's log. Message contents and keys are never logged.

Bad requests still get a 400 with a short text: a body that is not JSON, has no messages or
is too large, has too many messages or non-text ones, or a model that is not allowed. An
error the provider sends inside a stream that has already started is passed through unchanged.
