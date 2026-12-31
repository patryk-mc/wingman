// Messages between two people who both said yes, unmatching and blocking.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { CHAT } from "../../../site/js/chat-rules.js";
import { Square } from "../src/square.js";
import { FakeD1 } from "./fake-d1.mjs";

const ORIGIN = "https://square.example";
const SITE = "https://wingman.example";
const FIELDS = { city: "Lisbon", about: "Calm and curious.", cares: "Friends.", looking: "Someone kind." };

let env;
let clock;
let square;
let keys;

beforeEach(() => {
  env = { DB: new FakeD1(), SITE_ORIGIN: `${SITE}/` };
  clock = Date.UTC(2027, 0, 4, 12);
  square = new Square(() => clock);
  keys = 0;
});

async function call(method, path, { body, token } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await square.handle(new Request(ORIGIN + path, { method, headers, body: body && JSON.stringify(body) }), env);
  return { status: response.status, cors: response.headers.get("Access-Control-Allow-Origin"), data: response.status === 204 ? null : await response.json() };
}

let nextIp = 1;
async function publish(name) {
  const request = new Request(`${ORIGIN}/profiles`, { method: "POST", headers: { "CF-Connecting-IP": `10.0.1.${nextIp++}` }, body: JSON.stringify({ fields: { ...FIELDS, name }, adult: true }) });
  return (await square.handle(request, env)).json();
}

const yes = (from, to) => call("POST", "/yes", { body: { from: from.id, to: to.id }, token: from.ownerToken });
const pair = (from, to) => `/matches/${from.id}/${to.id}`;
const send = (from, to, text, more = {}) => call("POST", `${pair(from, to)}/messages`, { body: { text, key: `key-${String(keys++).padStart(6, "0")}`, ...more.body }, token: more.token ?? from.ownerToken });
const read = (from, to, after = 0, token = from.ownerToken) => call("GET", `${pair(from, to)}/messages?after=${after}`, { token });
const texts = async (from, to) => (await read(from, to)).data.messages.map((message) => message.text);

async function match() {
  const a = await publish("Ana");
  const b = await publish("Ben");
  await yes(a, b);
  await yes(b, a);
  return [a, b];
}

test("messages go both ways and each person sees which are their own", async () => {
  const [a, b] = await match();
  const sent = await send(a, b, "Hi Ben!");
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.data.message, { id: 1, mine: true, text: "Hi Ben!", at: clock });
  await send(b, a, "Hi Ana.\nHow was the <b>concert</b>?");
  const { data } = await read(a, b);
  assert.deepEqual(data.messages.map(({ mine, text }) => [mine, text]), [[true, "Hi Ben!"], [false, "Hi Ana.\nHow was the <b>concert</b>?"]]);
  assert.deepEqual((await read(b, a)).data.messages.map(({ mine }) => mine), [false, true]);
  assert.deepEqual((await read(b, a, 1)).data.messages.map(({ id }) => id), [2], "after gives only newer ones");
  assert.equal((await read(b, a, "x")).status, 400);
});

test("nothing can be sent or read before a mutual yes, and a one-sided yes looks like none", async () => {
  const a = await publish("Ana");
  const b = await publish("Ben");
  const none = [await send(a, b, "Hi"), await read(a, b)];
  await yes(b, a);
  const oneSided = [await send(a, b, "Hi"), await read(a, b)];
  for (const answer of [...none, ...oneSided]) {
    assert.equal(answer.status, 409);
  }
  assert.deepEqual(none.map((answer) => answer.data), oneSided.map((answer) => answer.data));
  assert.equal(env.DB.rows("messages").length, 0);
});

test("only the pair's own tokens work, each for its own side", async () => {
  const [a, b] = await match();
  const c = await publish("Cleo");
  await send(a, b, "For Ben only.");
  for (const token of [undefined, "0".repeat(64), b.ownerToken, c.ownerToken]) {
    assert.equal((await call("GET", `${pair(a, b)}/messages`, { token })).status, 403);
    assert.equal((await call("POST", `${pair(a, b)}/messages`, { token, body: { text: "x", key: "key-abcdef" } })).status, 403);
    assert.equal((await call("POST", `${pair(a, b)}/block`, { token })).status, 403);
    assert.equal((await call("DELETE", pair(a, b), { token })).status, 403);
  }
  // Cleo as herself has no match with either of them.
  assert.equal((await read(c, a)).status, 409);
  assert.equal((await send(c, b, "Hi")).status, 409);
  // Someone matched with Ana still can't see what Ana and Ben wrote.
  await yes(a, c);
  await yes(c, a);
  assert.deepEqual(await texts(c, a), []);
  assert.deepEqual(await texts(a, b), ["For Ben only."]);
});

test("a message is plain text of 1 to 500 characters", async () => {
  const [a, b] = await match();
  for (const text of ["", "  \n ", "x".repeat(501), 5, null, ["x"], { a: 1 }]) {
    assert.equal((await send(a, b, text)).status, 400, JSON.stringify(text)?.slice(0, 20));
  }
  assert.equal((await send(a, b, "x", { body: { key: "short" } })).status, 400);
  assert.equal((await send(a, b, "x".repeat(500))).status, 201);
  assert.equal((await send(a, b, "one\u0000two\u202ethree")).data.message.text, "one twothree");
});

test("sending the same message again after a lost answer adds nothing", async () => {
  const [a, b] = await match();
  const first = await send(a, b, "Hi", { body: { key: "same-key-1" } });
  const again = await send(a, b, "Hi", { body: { key: "same-key-1" } });
  assert.equal(again.status, 201);
  assert.deepEqual(again.data, first.data);
  assert.equal(env.DB.rows("messages").length, 1);
});

test("one person can send twenty messages a minute, over all their matches", async () => {
  const [a, b] = await match();
  const c = await publish("Cleo");
  await yes(a, c);
  await yes(c, a);
  const answers = await Promise.all(Array.from({ length: 30 }, (_, index) => send(a, index % 2 ? b : c, `m${index}`)));
  assert.equal(answers.filter(({ status }) => status === 201).length, CHAT.perMinute);
  assert.equal(answers.filter(({ status }) => status === 429).length, 30 - CHAT.perMinute);
  assert.equal((await send(b, a, "I still can.")).status, 201);
  clock += 60_001;
  assert.equal((await send(a, b, "Me too, now.")).status, 201);
});

test("a pair keeps its newest messages, and other pairs keep theirs", async () => {
  const [a, b] = await match();
  const c = await publish("Cleo");
  await yes(b, c);
  await yes(c, b);
  await send(c, b, "From Cleo");
  for (let index = 0; index < CHAT.kept + 3; index += 1) {
    clock += 4000;
    assert.equal((await send(a, b, `m${index}`)).status, 201);
  }
  const kept = await texts(a, b);
  assert.equal(kept.length, CHAT.kept);
  assert.equal(kept[0], "m3");
  assert.deepEqual(await texts(b, c), ["From Cleo"]);
});

test("unmatching deletes everything the pair had, and nothing of others", async () => {
  const [a, b] = await match();
  const c = await publish("Cleo");
  await yes(a, c);
  await yes(c, a);
  await send(a, b, "Hi");
  await send(a, c, "Hi Cleo");
  await call("PUT", "/prefs", { body: { from: a.id, to: b.id, prefs: { times: ["sat_morning"], budget: 10, area: "Old town" } }, token: a.ownerToken });
  await call("PUT", "/plan", { body: { from: a.id, to: b.id, plan: { slot: "sat_morning", date: "2027-01-09", time: "10:00", venue: "juniper", pricePerPerson: 8 } }, token: a.ownerToken });
  assert.equal((await call("DELETE", pair(b, a), { token: b.ownerToken })).status, 200);
  assert.deepEqual(env.DB.rows("messages").map((row) => row.body), ["Hi Cleo"]);
  assert.equal(env.DB.rows("prefs").length + env.DB.rows("plans").length, 0);
  assert.equal(env.DB.rows("yeses").length, 2);
  for (const answer of [await read(a, b), await send(b, a, "Still there?"), await call("DELETE", pair(a, b), { token: a.ownerToken })]) {
    assert.equal(answer.status, 409);
  }
  // Both can change their mind.
  await yes(a, b);
  assert.equal((await yes(b, a)).data.mutual, true);
  assert.deepEqual(await texts(a, b), []);
});

test("unmatching before a mutual yes tells nothing and deletes nobody's yes", async () => {
  const a = await publish("Ana");
  const b = await publish("Ben");
  await yes(b, a);
  assert.equal((await call("DELETE", pair(a, b), { token: a.ownerToken })).status, 409);
  assert.equal(env.DB.rows("yeses").length, 1);
});

test("a block deletes the messages, holds for good and is never told to the other person", async () => {
  const [a, b] = await match();
  await send(b, a, "Give me your address.");
  assert.equal((await call("POST", `${pair(a, b)}/block`, { token: a.ownerToken })).status, 200);
  assert.equal(env.DB.rows("messages").length, 0);
  assert.equal(env.DB.rows("blocks").length, 1);
  const refused = await send(b, a, "Hello?");
  assert.equal(refused.status, 409);
  assert.doesNotMatch(refused.data.error, /block/i);
  // A new yes from the blocked person goes nowhere, and looks like any one-sided yes.
  assert.deepEqual((await yes(b, a)).data, { ok: true, mutual: false });
  assert.equal((await yes(a, b)).status, 409, "The one who blocked can't say yes by mistake.");
  assert.equal((await send(b, a, "Hello?")).status, 409);
  assert.deepEqual((await call("GET", `/matches?id=${b.id}`, { token: b.ownerToken })).data.matches, []);
  // Even if both yeses were there, the block would hold.
  env.DB.sqlite.prepare("INSERT INTO yeses VALUES (?, ?, 1)").run(a.id, b.id);
  assert.equal((await send(b, a, "Hello?")).status, 409);
  assert.deepEqual((await call("GET", `/matches?id=${b.id}`, { token: b.ownerToken })).data.matches, []);
  assert.equal((await call("POST", `${pair(a, { id: "nobody_1" })}/block`, { token: a.ownerToken })).status, 404);
});

test("deleting a profile deletes its messages and blocks", async () => {
  const [a, b] = await match();
  const c = await publish("Cleo");
  await call("POST", `${pair(b, c)}/block`, { token: b.ownerToken });
  await send(a, b, "Hi");
  await send(b, a, "Hi back");
  assert.equal((await call("DELETE", `/profiles/${b.id}`, { token: b.ownerToken })).status, 200);
  assert.equal(env.DB.rows("messages").length + env.DB.rows("blocks").length, 0);
  assert.equal((await read(a, b)).status, 409);
});

test("only our own site may read these answers, errors and preflights too", async () => {
  const [a, b] = await match();
  const answers = [await read(a, b), await read(a, b, 0, "bad"), await send(a, b, ""), await call("OPTIONS", `${pair(a, b)}/messages`), await call("OPTIONS", pair(a, b))];
  assert.deepEqual(answers.map(({ cors }) => cors), answers.map(() => SITE));
  assert.equal((await call("GET", "/profiles")).cors, "*");
});

test("an unknown path under a match is a 404", async () => {
  const [a, b] = await match();
  assert.equal((await call("GET", pair(a, b), { token: a.ownerToken })).status, 404);
  assert.equal((await call("PUT", `${pair(a, b)}/messages`, { token: a.ownerToken })).status, 404);
});
