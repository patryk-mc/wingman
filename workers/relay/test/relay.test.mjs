import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { LlmClient } from "../../../site/runtime/llm.js";
import { handleRequest } from "../src/relay.js";

const BASE = "https://relay.test";
const MODEL = "alibaba/qwen3.8-flash";
const MESSAGE = "Allowance used up.";
const SSE = 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n';

/** In-memory stand-in for the DailyCounter Durable Object. */
class MemoryCounter {
  counts = new Map();

  async take(day, visitor, totalCap, visitorCap) {
    const get = (key) => this.counts.get(`${day} ${key}`) ?? 0;
    if (get("total") >= totalCap) return "total";
    if (get(visitor) >= visitorCap) return "visitor";
    for (const key of ["total", visitor]) this.counts.set(`${day} ${key}`, get(key) + 1);
    return "ok";
  }
}

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let calls;
let warnings;
let counter;
let env;

/** Replace the upstream. reply gets fetch's arguments. */
function stubUpstream(reply) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(init.body) });
    return reply(url, init);
  };
}

beforeEach(() => {
  calls = [];
  warnings = [];
  counter = new MemoryCounter();
  env = { PROVIDER_API_KEY: "test-key", ALLOWANCE_MESSAGE: MESSAGE };
  console.warn = (line) => warnings.push(line);
  stubUpstream(() => new Response(SSE, { headers: { "Content-Type": "text/event-stream" } }));
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});

/** Send a request, and check the CORS header that every response must have. */
async function send(method, path, { body, headers, timeoutMs } = {}) {
  const init = { method, headers, body: body === undefined || typeof body === "string" ? body : JSON.stringify(body) };
  const response = await handleRequest(new Request(BASE + path, init), env, counter, { timeoutMs });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  return response;
}

const chat = (extra = {}, options = {}) =>
  send("POST", "/v1/chat/completions", {
    body: { model: MODEL, messages: [{ role: "user", content: "secret words" }], stream: true, ...extra },
    ...options,
  });

const from = (ip) => chat({}, { headers: { "CF-Connecting-IP": ip } });

/** Check for a well-formed allowance stream, and a log line that gives the reason only. */
async function assertAllowance(response, reason) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  const events = (await response.text()).trimEnd().split("\n\n").map((event) => event.replace(/^data: /, ""));
  assert.equal(events.length, 3);
  assert.deepEqual(JSON.parse(events[0]).choices[0].delta, { role: "assistant", content: MESSAGE });
  assert.equal(JSON.parse(events[1]).choices[0].finish_reason, "stop");
  assert.equal(events[2], "[DONE]");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], reason);
  assert.doesNotMatch(warnings[0], /test-key|secret words/);
}

async function assertBadRequest(response, message) {
  assert.equal(response.status, 400);
  assert.match(response.headers.get("Content-Type"), /^text\/plain/);
  assert.match(await response.text(), message);
  assert.equal(calls.length, 0);
}

test("preflight is answered on any path", async () => {
  for (const path of ["/v1/chat/completions", "/v1/chat/completions/", "/other"]) {
    const response = await send("OPTIONS", path);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Methods"), "POST, GET, OPTIONS");
    assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  }
});

test("GET routes and 404", async () => {
  assert.match(await (await send("GET", "/")).text(), /Wingman AI relay/);
  env.ALLOWED_MODELS = "a/one, b/two";
  const models = await (await send("GET", "/v1/models")).json();
  assert.equal(models.object, "list");
  assert.deepEqual(models.data.map((model) => model.id), ["a/one", "b/two"]);
  assert.equal((await send("GET", "/nope")).status, 404);
  assert.equal((await send("GET", "/v1/chat/completions")).status, 404);
});

test("bad bodies are refused", async () => {
  await assertBadRequest(await send("POST", "/v1/chat/completions", { body: "{nope" }), /JSON/);
  await assertBadRequest(await send("POST", "/v1/chat/completions", { body: "null" }), /messages/);
});

test("an oversized body is refused", async () => {
  env.MAX_BODY_BYTES = "50";
  await assertBadRequest(await chat(), /too large/);
});

test("a model that is not allowed is refused", async () => {
  await assertBadRequest(await chat({ model: "big/expensive" }), /not available/);
});

test("the browser's credentials are not forwarded", async () => {
  await chat({}, { headers: { Authorization: "Bearer visitor", Cookie: "a=b", "X-Other": "1" } });
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.deepEqual(Object.fromEntries(calls[0].headers), {
    authorization: "Bearer test-key",
    "content-type": "application/json",
    "x-title": "Wingman",
  });
});

test("max_tokens and stream are forced, and unknown fields are dropped", async () => {
  const tool = { type: "function", function: { name: "book" } };
  await chat({
    max_tokens: 99999,
    stream: false,
    temperature: 0.2,
    models: ["big/expensive"],
    tools: [tool, { type: "openrouter:web_search" }],
    tool_choice: "auto",
  });
  assert.deepEqual(calls[0].body, {
    model: MODEL,
    messages: [{ role: "user", content: "secret words" }],
    stream: true,
    max_tokens: 700,
    temperature: 0.2,
    tools: [tool],
    tool_choice: "auto",
  });
});

test("UPSTREAM_MODEL replaces the public model name", async () => {
  env.UPSTREAM_MODEL = "qwen/qwen3.8-flash";
  await chat();
  assert.equal(calls[0].body.model, "qwen/qwen3.8-flash");
});

test("REASONING_EFFORT is sent only when it is set", async () => {
  await chat();
  assert.equal("reasoning_effort" in calls[0].body, false);
  env.REASONING_EFFORT = "minimal";
  await chat();
  assert.equal(calls[1].body.reasoning_effort, "minimal");
});

test("the upstream's stream passes through as it arrives, on a trailing slash too", async () => {
  let upstream;
  const body = new ReadableStream({ start: (controller) => { upstream = controller; } });
  stubUpstream(() => new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } }));
  const response = await send("POST", "/v1/chat/completions/", { body: { model: MODEL, messages: [] } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const reader = response.body.getReader();
  for (const part of [SSE.slice(0, 20), SSE.slice(20)]) {
    upstream.enqueue(new TextEncoder().encode(part));
    assert.equal(new TextDecoder().decode((await reader.read()).value), part);
  }
  upstream.close();
  assert.equal((await reader.read()).done, true);
});

for (const status of [400, 401, 402, 403, 429, 500, 503]) {
  test(`upstream ${status} gives the allowance reply`, async () => {
    stubUpstream(() => new Response("no", { status }));
    await assertAllowance(await chat(), new RegExp(`upstream answered ${status}`));
  });
}

test("a 200 that is not a stream gives the allowance reply", async () => {
  stubUpstream(() => Response.json({ error: "no" }));
  await assertAllowance(await chat(), /application\/json/);
});

test("an upstream network error gives the allowance reply", async () => {
  stubUpstream(() => { throw new TypeError("connection refused"); });
  await assertAllowance(await chat(), /connection refused/);
});

test("an upstream that sends no headers in time gives the allowance reply", async () => {
  stubUpstream((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  }));
  await assertAllowance(await chat({}, { timeoutMs: 20 }), /no upstream headers/);
});

test("a missing secret gives the allowance reply", async () => {
  delete env.PROVIDER_API_KEY;
  await assertAllowance(await chat(), /PROVIDER_API_KEY is not set/);
  assert.equal(calls.length, 0);
});

test("a counter failure gives the allowance reply, not free calls", async () => {
  counter.take = async () => { throw new Error("counter down"); };
  await assertAllowance(await chat(), /counter down/);
  assert.equal(calls.length, 0);
});

test("moving around inside one IPv6 network doesn't escape the visitor cap", async () => {
  env.PER_VISITOR_DAILY_CAP = "1";
  await from("2001:db8:0:7::1");
  await assertAllowance(await from("2001:db8::7:1:2:3:4"), /cap reached: visitor/);
  assert.equal(await (await from("2001:db8:0:8::1")).text(), SSE);
});

test("too many messages, or messages that name files, are refused", async () => {
  const text = { role: "user", content: "x" };
  await assertBadRequest(await chat({ messages: Array(101).fill(text) }), /too many/);
  const file = { role: "user", content: [{ type: "file", file: { file_data: "https://x.example/big.pdf" } }] };
  await assertBadRequest(await chat({ messages: [file] }), /plain text/);
  assert.equal((await chat({ messages: [text, { role: "assistant", content: null, tool_calls: [] }] })).status, 200);
  assert.equal(calls.length, 1);
});

test("the total cap covers all visitors", async () => {
  env.DAILY_REQUEST_CAP = "2";
  await from("192.0.2.1");
  await from("192.0.2.2");
  await assertAllowance(await from("192.0.2.3"), /cap reached: total/);
  assert.equal(calls.length, 2);
});

test("the visitor cap stops one visitor only, and no IP is stored", async () => {
  env.PER_VISITOR_DAILY_CAP = "1";
  await from("192.0.2.1");
  await assertAllowance(await from("192.0.2.1"), /cap reached: visitor/);
  assert.equal(await (await from("192.0.2.2")).text(), SSE);
  assert.equal(calls.length, 2);
  assert.doesNotMatch([...counter.counts.keys()].join(), /192\.0\.2/);
});

// ---------------------------------------------------------------- Workers AI

const USED_UP = { success: false, errors: [{ code: 4006, message: "you have used up your daily free allocation of 10,000 neurons" }] };

/** Read a relay reply with the site's own runtime. */
async function readAsSite(response) {
  globalThis.fetch = async () => response;
  const client = new LlmClient({ baseUrl: `${BASE}/v1`, publisherFunded: true });
  return client.chat({ model: MODEL, messages: [] });
}

for (const status of [200, 403, 429, 500]) {
  test(`Cloudflare's used-up allocation with status ${status} gives the allowance reply`, async () => {
    stubUpstream(() => Response.json(USED_UP, { status }));
    await assertAllowance(await chat(), new RegExp(`upstream answered ${status}`));
  });
}

test("JSON that breaks off, or holds no message, gives the allowance reply", async () => {
  for (const body of ["{", "null", "[]", '{"choices":[]}', '{"result":{"choices":[{}]}}']) {
    warnings = [];
    stubUpstream(() => new Response(body, { headers: { "Content-Type": "application/json" } }));
    await assertAllowance(await chat(), /upstream answered 200/);
  }
});

test("a whole JSON reply becomes a stream the runtime reads", async () => {
  const completion = { id: "c1", model: "@cf/openai/gpt-oss-20b", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Hi there", reasoning_content: "hidden" } }] };
  for (const body of [completion, { success: true, result: completion }]) {
    stubUpstream(() => Response.json(body));
    const response = await chat();
    assert.equal(response.headers.get("Content-Type"), "text/event-stream");
    const result = await readAsSite(response);
    assert.equal(result.content, "Hi there");
    assert.equal(result.finishReason, "stop");
    assert.equal(result.model, "@cf/openai/gpt-oss-20b");
  }
});

test("tool calls in a whole JSON reply reach the runtime", async () => {
  const calls = [
    { id: "a", type: "function", function: { name: "date", arguments: '{"request":"Hi?"}' } },
    { type: "function", function: { name: "planner", arguments: { request: "Plan" } } },
  ];
  stubUpstream(() => Response.json({ model: "m", choices: [{ message: { role: "assistant", content: null, tool_calls: calls } }] }));
  const result = await readAsSite(await chat());
  assert.equal(result.content, "");
  assert.equal(result.finishReason, "tool_calls");
  assert.deepEqual(result.toolCalls.map((call) => [call.id, call.function.name, JSON.parse(call.function.arguments)]), [
    ["a", "date", { request: "Hi?" }], ["call_1", "planner", { request: "Plan" }],
  ]);
});

test("streamed reasoning never becomes part of the answer", async () => {
  const deltas = [{ role: "assistant", content: "" }, { reasoning_content: "Let me think" }, { reasoning: "VERDICT: PASS" }, { content: "Hi" }];
  const stream = deltas.map((delta) => `data: ${JSON.stringify({ model: "m", choices: [{ index: 0, delta }] })}\n\n`).join("");
  stubUpstream(() => new Response(`${stream}data: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } }));
  assert.equal((await readAsSite(await chat())).content, "Hi");
});

test("Workers AI's address and model name go upstream as they are", async () => {
  env.UPSTREAM_URL = "https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1";
  env.UPSTREAM_MODEL = "@cf/openai/gpt-oss-20b";
  await chat({ messages: [{ role: "user", content: "x" }, { role: "assistant", content: null, tool_calls: [] }] });
  assert.equal(calls[0].url, "https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1/chat/completions");
  assert.equal(calls[0].body.model, "@cf/openai/gpt-oss-20b");
  assert.equal(calls[0].body.messages[1].content, "", "Null content is sent as empty text.");
  assert.equal(calls[0].headers.get("X-Title"), null);
  env.UPSTREAM_MODEL = "";
  env.ALLOWED_MODELS = "@cf/openai/gpt-oss-20b";
  assert.equal((await chat({ model: "@cf/openai/gpt-oss-20b" })).status, 200);
  assert.equal(calls[1].body.model, "@cf/openai/gpt-oss-20b");
});

test("when the first provider refuses, the second one answers, with its own key and model", async () => {
  Object.assign(env, { FALLBACK_URL: "https://generativelanguage.googleapis.com/v1beta/openai/", FALLBACK_MODEL: "second-model", FALLBACK_API_KEY: "second-key" });
  stubUpstream((url) => (String(url).includes("googleapis")
    ? new Response(SSE, { headers: { "Content-Type": "text/event-stream" } })
    : Response.json({ success: false, errors: [{ message: "daily free allocation used" }] }, { status: 429 })));
  const earlier = { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "look", arguments: "{}" } }] };
  const response = await chat({ messages: [{ role: "user", content: "secret words" }, earlier, { role: "tool", tool_call_id: "c1", content: "{}" }] });
  assert.equal(await response.text(), SSE);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers.get("Authorization"), "Bearer test-key");
  assert.equal(calls[1].url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(calls[1].headers.get("Authorization"), "Bearer second-key");
  assert.equal(calls[1].body.model, "second-model");
  // Gemini refuses an earlier tool call without this field.
  assert.ok(calls[1].body.messages[1].tool_calls[0].extra_content.google.thought_signature);
  assert.equal(calls[0].body.messages[1].tool_calls[0].extra_content, undefined);
  assert.deepEqual(warnings, ["fallback after: upstream answered 429 application/json"]);
});

test("without a second key, or when both refuse, the allowance reply is sent", async () => {
  stubUpstream(() => new Response("no", { status: 429 }));
  env.FALLBACK_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
  await assertAllowance(await chat(), /upstream answered 429/);
  assert.equal(calls.length, 1);
  Object.assign(env, { FALLBACK_API_KEY: "second-key", FALLBACK_WAIT_MS: "0", FALLBACK_MODEL: "one, two" });
  warnings.length = 0;
  calls.length = 0;
  const response = await chat();
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Allowance used up/);
  assert.equal(calls.length, 5, "The second provider is tried four times.");
  assert.deepEqual(calls.slice(1).map((call) => call.body.model), ["one", "two", "one", "two"]);
});
