// The relay's request logic. It uses only web-standard APIs, so the tests run it in Node.

const DEFAULTS = {
  UPSTREAM_URL: "https://openrouter.ai/api/v1",
  ALLOWED_MODELS: "alibaba/qwen3.8-flash",
  MAX_TOKENS: 700,
  MAX_BODY_BYTES: 120000,
  DAILY_REQUEST_CAP: 4000,
  PER_VISITOR_DAILY_CAP: 150,
  ALLOWANCE_MESSAGE:
    "Today's free allowance on this site is used up. To keep going, add your own key in AI model settings below.",
};

const FORWARDED_FIELDS = ["messages", "tools", "tool_choice", "temperature", "top_p", "stop", "stream_options"];
const HEADERS_TIMEOUT_MS = 25_000;
// The runtime sends at most 24 messages of history, plus its steps in one turn.
const MAX_MESSAGES = 100;
const CORS = { "Access-Control-Allow-Origin": "*" };

/** A request the relay refuses. Its message is shown to the visitor. */
class BadRequest extends Error {}

/**
 * Answer one request.
 *
 * counter needs one method: take(day, visitor, totalCap, visitorCap), which counts the
 * call and returns "ok", or "total" / "visitor" when that cap is already reached.
 */
export async function handleRequest(request, env, counter, { timeoutMs = HEADERS_TIMEOUT_MS } = {}) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...CORS,
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  const config = readConfig(env);
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  switch (`${request.method} ${path}`) {
    case "GET ":
      return text("Wingman AI relay: OpenAI-style chat completions at POST /v1/chat/completions.");
    case "GET /v1/models":
      return Response.json(
        { object: "list", data: config.models.map((id) => ({ id, object: "model", created: 0, owned_by: "wingman" })) },
        { headers: CORS },
      );
    case "POST /v1/chat/completions":
      return chat(request, env, config, counter, timeoutMs);
    default:
      return text("Not found.", 404);
  }
}

/** Check, count and forward one chat call. Only a bad request gets an error status. */
async function chat(request, env, config, counter, timeoutMs) {
  let body;
  try {
    body = await readBody(request, config);
  } catch (error) {
    return text(error instanceof BadRequest ? error.message : "The request could not be read.", 400);
  }
  try {
    if (!env.PROVIDER_API_KEY) throw new Error("PROVIDER_API_KEY is not set");
    const day = new Date().toISOString().slice(0, 10);
    const visitor = await visitorKey(request, day);
    const verdict = await counter.take(day, visitor, config.dailyCap, config.visitorCap);
    if (verdict !== "ok") throw new Error(`daily cap reached: ${verdict}`);
    const upstream = await callUpstream(body, env.PROVIDER_API_KEY, config, timeoutMs);
    return new Response(upstream.body, { headers: streamHeaders() });
  } catch (error) {
    console.warn(`allowance reply: ${error.message}`);
    return allowanceReply(config.allowanceMessage);
  }
}

/** Read the vars, with a default for each one that is missing or not a number. */
function readConfig(env) {
  const string = (name) => env[name] || DEFAULTS[name];
  const number = (name) => {
    const value = Number.parseInt(env[name], 10);
    return Number.isNaN(value) ? DEFAULTS[name] : value;
  };
  return {
    upstreamUrl: string("UPSTREAM_URL").replace(/\/+$/, ""),
    models: string("ALLOWED_MODELS").split(",").map((name) => name.trim()).filter(Boolean),
    upstreamModel: env.UPSTREAM_MODEL,
    reasoningEffort: env.REASONING_EFFORT,
    maxTokens: number("MAX_TOKENS"),
    maxBodyBytes: number("MAX_BODY_BYTES"),
    dailyCap: number("DAILY_REQUEST_CAP"),
    visitorCap: number("PER_VISITOR_DAILY_CAP"),
    allowanceMessage: string("ALLOWANCE_MESSAGE"),
  };
}

/** Parse and check the browser's body. Returns the body to send upstream. */
async function readBody(request, config) {
  const tooLarge = () => new BadRequest("This request is too large for the site's free AI.");
  if (Number(request.headers.get("Content-Length")) > config.maxBodyBytes) throw tooLarge();
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > config.maxBodyBytes) throw tooLarge();

  let input;
  try {
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BadRequest("The request body must be JSON.");
  }
  if (!Array.isArray(input?.messages)) throw new BadRequest("The request body must have a messages list.");
  if (input.messages.length > MAX_MESSAGES) throw new BadRequest("This request has too many messages.");
  // A list of parts can name files and images, which providers fetch and charge extra for.
  // The site's agents send only text.
  if (!input.messages.every((message) => typeof (message?.content ?? "") === "string")) {
    throw new BadRequest("Messages must be plain text.");
  }
  if (!config.models.includes(input.model)) throw new BadRequest("This model is not available on this site.");

  const body = { model: config.upstreamModel || input.model, stream: true, max_tokens: config.maxTokens };
  // Models that think before answering spend reply tokens on it. Keep that short.
  if (config.reasoningEffort) body.reasoning_effort = config.reasoningEffort;
  for (const field of FORWARDED_FIELDS) {
    if (input[field] !== undefined) body[field] = input[field];
  }
  // Providers also run paid tools of their own, such as web search. Allow only the
  // caller's functions.
  if (body.tools !== undefined) {
    body.tools = Array.isArray(body.tools) ? body.tools.filter((tool) => tool?.type === "function") : [];
  }
  if (!body.tools?.length) {
    delete body.tools;
    delete body.tool_choice;
  }
  return body;
}

/**
 * The part of an IP address that stands for one connection. One home or phone gets a whole
 * IPv6 /64, so counting full IPv6 addresses would limit nobody.
 */
function ipKey(ip) {
  if (!ip.includes(":") || ip.includes(".")) {
    return ip;
  }
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const middle = tail === undefined ? [] : Array(Math.max(0, 8 - left.length - right.length)).fill("0");
  const groups = [...left, ...middle, ...right].slice(0, 4);
  return `${groups.map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
}

/** A visitor's key for one day: a hash, so the IP address is never stored. */
async function visitorKey(request, day) {
  const ip = ipKey(request.headers.get("CF-Connecting-IP") || "unknown");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${day}`));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Call the provider. Throws unless it starts an event stream within timeoutMs. */
async function callUpstream(body, key, config, timeoutMs) {
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  if (new URL(config.upstreamUrl).hostname === "openrouter.ai") headers["X-Title"] = "Wingman";

  const abort = new AbortController();
  // The timer covers the wait for headers only, so a long reply is not cut off.
  const timer = setTimeout(() => abort.abort(new Error(`no upstream headers in ${timeoutMs} ms`)), timeoutMs);
  try {
    const response = await fetch(`${config.upstreamUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      redirect: "manual",
      signal: abort.signal,
    });
    const type = response.headers.get("Content-Type") || "";
    if (!response.ok || !response.body || !type.includes("text/event-stream")) {
      response.body?.cancel().catch(() => {});
      throw new Error(`upstream answered ${response.status} ${type}`);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/** A complete OpenAI-style stream that says message, sent with status 200. See README.md. */
function allowanceReply(message) {
  const chunk = (delta, finishReason) => {
    const data = {
      id: "chatcmpl-allowance",
      object: "chat.completion.chunk",
      created: Math.floor(Date.now() / 1000),
      // Not a provider's model name, because no model wrote this reply.
      model: "wingman-relay",
      choices: [{ index: 0, delta, finish_reason: finishReason }],
    };
    return `data: ${JSON.stringify(data)}\n\n`;
  };
  const stream = chunk({ role: "assistant", content: message }, null) + chunk({}, "stop") + "data: [DONE]\n\n";
  return new Response(stream, { headers: streamHeaders() });
}

/** Headers for a streamed reply. */
function streamHeaders() {
  return { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-store" };
}

/** A plain-text response. */
function text(message, status = 200) {
  return new Response(message, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
}
