// Two people who both said yes write to each other. Real people's messages go to the square
// and nowhere else. What the visitor asks someone's wingman is a thread of its own, which goes
// to an AI and stays in this browser. A made-up person has only that one.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { STORAGE_KEY } from "../js/app.js";
import { CHAT } from "../js/chat-rules.js";
import { LIVE, giveDate, makePage, matchWithLive, matchWithMaya } from "./helpers.mjs";

const SECRET = "Shall we meet by the river?";
const PATH = `/matches/riley_0001/${LIVE.id}`;

/** A page with a real mutual match. */
async function real() {
  const made = makePage();
  const jo = await matchWithLive(made.page, made.square);
  made.square.requests.length = 0;
  return { ...made, jo: jo, messages: made.page.messages };
}

/** A page with a made-up mutual match, whose wingman gives these answers. */
async function madeUp(...answers) {
  const made = makePage();
  const maya = await matchWithMaya(made.page);
  const asked = [];
  made.page.messages.answerFor = async (profile, earlier, text) => {
    asked.push({ id: profile.id, earlier: earlier.map((message) => message.text), text: text });
    return answers.shift() ?? { ok: true, answer: `Maya's wingman heard: ${text}` };
  };
  return { ...made, maya: maya, asked: asked, messages: made.page.messages };
}
const texts = (list) => list.map((message) => `${message.mine ? "me" : "them"}: ${message.text}`);

test("nobody can write before a mutual yes, and nothing is sent", async () => {
  const { page, square } = makePage();
  await page.refreshProfiles();
  const jo = giveDate(page, LIVE.id);
  const maya = giveDate(page, "maya");
  await page.sayYes("maya", "you");
  square.requests.length = 0;
  for (const profile of [jo, maya]) {
    assert.equal(page.messages.canWrite(profile), false);
    assert.equal((await page.messages.send(profile, "Hello")).ok, false);
  }
  assert.deepEqual([square.requests, page.messages.people()], [[], []]);
});

test("a message to a real match goes to the square with the owner's token, and only there", async () => {
  const { messages, square, storage, jo } = await real();
  assert.deepEqual(await messages.send(jo, `  ${SECRET}  `).then((result) => result.ok), true);
  assert.deepEqual(texts(messages.with(jo)), [`me: ${SECRET}`]);
  assert.deepEqual(square.requests.map((request) => [request.method, request.path, request.body.text, request.authorization]), [["POST", `${PATH}/messages`, SECRET, "Bearer owner-token-1"]]);
  assert.ok(!storage.getItem(STORAGE_KEY).includes(SECRET), "It isn't written into this browser either.");
});

test("a real match's messages reach no code that talks to an AI", async () => {
  const { page, messages, square, jo } = await real();
  messages.answerFor = () => assert.fail("Nobody's wingman answers for a real person.");
  square.down = true;
  await messages.send(jo, SECRET);
  square.down = false;
  await messages.retry(jo, messages.unsent(jo)[0].key);
  square.write("My street is Elm Lane.");
  await messages.load(jo);
  const seen = JSON.stringify([page.matchStateForAgent(), page.listForAgent(), page.profileForAgent(LIVE.id)]);
  assert.ok(!seen.includes(SECRET) && !seen.includes("Elm Lane"));
});

test("asking a real match's wingman is a thread of its own: no word crosses over, either way", async () => {
  const { page, messages, square, storage, jo } = await real();
  const asked = [];
  messages.answerFor = async (...given) => { asked.push(given); return { ok: true, answer: "Jo plays the cello." }; };
  await messages.send(jo, SECRET);
  square.write("My street is Elm Lane.");
  await messages.load(jo);
  messages.markRead(jo);
  square.requests.length = 0;
  await messages.send(jo, "What does Jo play?", true);
  await messages.send(jo, "How well?", true);
  assert.deepEqual(square.requests, [], "The square hears nothing of it.");
  assert.equal(asked.length, 2);
  assert.ok(!/river|Elm Lane/.test(JSON.stringify(asked)), "The AI gets nothing the two people wrote.");
  assert.deepEqual(asked[1][1].map((message) => message.text), ["What does Jo play?", "Jo plays the cello."]);
  assert.deepEqual(texts(messages.with(jo)), [`me: ${SECRET}`, "them: My street is Elm Lane."]);
  assert.equal(messages.with(jo, true).length, 4);
  assert.equal(messages.hasNew(jo), false, "A wingman's answer is not a message from Jo.");
  assert.equal(makePage({ storage: storage }).page.messages.with(jo, true).length, 4, "This browser keeps it.");
  assert.ok(!JSON.stringify([page.matchStateForAgent(), page.listForAgent()]).includes("cello."));
});

test("a question that got no answer waits in the wingman's thread, and tries the wingman again", async () => {
  const { messages, square, jo } = await real();
  const answers = [{ ok: false, reason: "The AI took too long." }, { ok: true, answer: "The cello." }];
  messages.answerFor = async () => answers.shift();
  await messages.send(jo, "What does Jo play?", true);
  assert.deepEqual([messages.unsent(jo), messages.unsent(jo, true).length], [[], 1]);
  await messages.retry(jo, messages.unsent(jo, true)[0].key);
  assert.deepEqual([messages.unsent(jo, true), messages.with(jo, true).length, square.requests], [[], 2, []]);
});

test("nobody's wingman can be asked before a mutual yes, and the end of a match clears that thread", async () => {
  const { page } = makePage();
  await page.refreshProfiles();
  page.messages.answerFor = () => assert.fail("Not before both said yes.");
  assert.equal((await page.messages.send(giveDate(page, LIVE.id), "Hello", true)).ok, false);
  for (const end of [(made) => made.messages.end(made.jo), (made) => made.page.unpublish(), (made) => made.page.forget()]) {
    const made = await real();
    made.messages.answerFor = async () => ({ ok: true, answer: "The cello." });
    await made.messages.send(made.jo, "What does Jo play?", true);
    await end(made);
    assert.deepEqual([made.messages.with(made.jo, true), made.page.state.chats], [[], {}]);
  }
});

test("the wingman's view has nothing from a made-up chat either", async () => {
  const { page, messages, maya } = await madeUp();
  await messages.send(maya, SECRET);
  assert.ok(!JSON.stringify([page.matchStateForAgent(), page.listForAgent()]).includes(SECRET));
});

test("messages arrive once and in order, and a mark says what is new", async () => {
  const { page, messages, square, jo } = await real();
  square.write("One");
  await messages.load(jo);
  assert.equal(messages.hasNew(jo), true);
  messages.markRead(jo);
  assert.equal(messages.hasNew(jo), false);
  // Theirs is stored before ours, but we hear about ours first.
  square.write("Two");
  await messages.send(jo, "Three");
  await messages.load(jo);
  await messages.load(jo);
  assert.deepEqual(texts(messages.with(jo)), ["them: One", "them: Two", "me: Three"]);
  assert.equal(messages.hasNew(jo), true);
  assert.equal(square.requests.at(-1).query.after, "3");
  assert.ok(page.state.read[jo.url] >= 1);
});

test("a message that didn't arrive waits, and trying again can't send it twice", async () => {
  const { messages, square, jo } = await real();
  square.down = true;
  const failed = await messages.send(jo, "Hello");
  assert.equal(failed.ok, false);
  assert.match(messages.unsent(jo)[0].failed, /could not be reached/);
  assert.equal(messages.with(jo).length, 0);
  square.down = false;
  const { key } = messages.unsent(jo)[0];
  // The square did get it the first time, and only its answer was lost.
  square.write("Hello", true, key);
  assert.equal((await messages.retry(jo, key)).ok, true);
  assert.deepEqual([texts(messages.with(jo)), messages.unsent(jo), square.messages.length], [["me: Hello"], [], 1]);
  square.down = true;
  await messages.send(jo, "Never mind");
  messages.drop(jo, messages.unsent(jo)[0].key);
  assert.deepEqual(messages.unsent(jo), []);
});

test("empty and too long messages are refused on the page", async () => {
  const { messages, square, jo } = await real();
  assert.equal((await messages.send(jo, " \n ")).ok, false);
  assert.match((await messages.send(jo, "x".repeat(CHAT.maxText + 1))).reason, /500 characters/);
  assert.deepEqual([square.requests, messages.unsent(jo)], [[], []]);
});

test("unmatching and blocking delete the messages, and blocking also stops a new yes", async () => {
  for (const block of [false, true]) {
    const { page, messages, square, jo } = await real();
    await messages.send(jo, SECRET);
    assert.equal((await messages.end(jo, block)).ok, true);
    assert.deepEqual([square.messages, messages.with(jo), messages.canWrite(jo)], [[], [], false]);
    assert.equal(page.yesState(jo).mutual, false);
    assert.equal(page.isPassed(jo), block);
    assert.deepEqual([square.requests.at(-1).method, square.requests.at(-1).path], block ? ["POST", `${PATH}/block`] : ["DELETE", PATH]);
    assert.equal((await page.sayYes(LIVE.id)).ok, !block);
  }
});

test("an end that the square didn't hear of changes nothing", async () => {
  const { messages, square, jo } = await real();
  await messages.send(jo, SECRET);
  square.down = true;
  assert.equal((await messages.end(jo, true)).ok, false);
  assert.deepEqual([messages.canWrite(jo), messages.with(jo).length], [true, 1]);
});

test("when the other person ends it, the page finds out and forgets the messages", async () => {
  const waysToHear = [
    (made) => made.messages.load(made.jo),
    (made) => made.messages.send(made.jo, "Still there?"),
    (made) => made.page.refreshMatch(LIVE.id, true),
  ];
  for (const hear of waysToHear) {
    const made = await real();
    await made.messages.send(made.jo, SECRET);
    made.square.end();
    await hear(made);
    assert.equal(made.messages.hasEnded(made.jo), true);
    assert.deepEqual([made.messages.with(made.jo), made.messages.unsent(made.jo), made.messages.canWrite(made.jo)], [[], [], false]);
  }
});

test("a booked table outlives the match, and a new yes opens the chat again", async () => {
  const { page, messages, square, jo } = await real();
  page.state.plans[jo.url] = { venue: "juniper", status: "booked", reference: "JUN-7KQ2", approved: { you: true, match: true } };
  await messages.end(jo);
  assert.equal(page.planWith(jo).reference, "JUN-7KQ2");
  assert.equal(messages.canWrite(jo), false);
  square.theySaidYes = true;
  assert.equal((await page.sayYes(LIVE.id)).mutual, true);
  assert.equal(messages.canWrite(jo), true);
});

test("deleting the visitor's own profile forgets the messages here too", async () => {
  const { page, messages, jo } = await real();
  await messages.send(jo, SECRET);
  await page.unpublish();
  assert.deepEqual([messages.with(jo), messages.canWrite(jo)], [[], false]);
});

test("a made-up person's wingman answers, with no request to the square", async () => {
  const { messages, square, storage, maya, asked } = await madeUp();
  square.requests.length = 0;
  await messages.send(maya, "Do you bake?");
  await messages.send(maya, "What bread?");
  assert.deepEqual(texts(messages.with(maya)), ["me: Do you bake?", "them: Maya's wingman heard: Do you bake?", "me: What bread?", "them: Maya's wingman heard: What bread?"]);
  assert.deepEqual(asked[1].earlier, ["Do you bake?", "Maya's wingman heard: Do you bake?"]);
  assert.deepEqual(square.requests, []);
  const again = makePage({ storage: storage }).page;
  assert.equal(again.messages.with(maya).length, 4, "This browser keeps it.");
});

test("a wingman that gave no answer leaves the message unsent, and adds no line", async () => {
  const { messages, maya } = await madeUp({ ok: false, reason: "The free AI could not answer." });
  await messages.send(maya, "Hello");
  assert.deepEqual([messages.with(maya), messages.unsent(maya)[0].failed], [[], "The free AI could not answer."]);
  await messages.retry(maya, messages.unsent(maya)[0].key);
  assert.equal(messages.with(maya).length, 2);
});

test("starting the demo again clears every chat", async () => {
  const { page, messages, storage, maya } = await madeUp();
  await messages.send(maya, "Hello");
  await page.forget();
  assert.deepEqual([messages.with(maya), storage.getItem(STORAGE_KEY)], [[], null]);
});

test("a chat stays short, and a damaged one is dropped", async () => {
  const { page, messages, storage, maya } = await madeUp();
  page.state.chats[maya.url] = Array.from({ length: CHAT.kept }, (_, index) => ({ id: index + 1, mine: true, text: "x", at: 0 }));
  await messages.send(maya, "Newest");
  assert.equal(messages.with(maya).length, CHAT.kept);
  assert.equal(messages.with(maya).at(-2).text, "Newest");
  const state = JSON.parse(storage.getItem(STORAGE_KEY));
  Object.assign(state, { chats: { [maya.url]: [{ id: "1", text: 5 }] }, read: { [maya.url]: "x" }, ended: "all" });
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
  const loaded = makePage({ storage: storage }).page.state;
  assert.deepEqual([loaded.chats, loaded.read, loaded.ended], [{}, {}, []]);
});

test("the page looks for new messages by itself, slower while hidden, and never for someone made up", async () => {
  const { page, messages, square, jo } = await real();
  await matchWithMaya(page);
  square.requests.length = 0;
  const tab = { hidden: false };
  messages.open(jo);
  messages.startPolling({ every: { open: 5, other: 5, hidden: 10_000 }, page: tab });
  square.write("Hello from Jo");
  const until = async (check) => { while (!check()) await new Promise((resolve) => setTimeout(resolve, 5)); };
  await until(() => messages.with(jo).length === 1);
  tab.hidden = true;
  await new Promise((resolve) => setTimeout(resolve, 30));
  const before = square.requests.length;
  await new Promise((resolve) => setTimeout(resolve, 60));
  messages.stopPolling();
  assert.equal(square.requests.length, before);
  assert.ok(square.requests.every((request) => request.path === `${PATH}/messages`));
});

test("the page draws what people wrote as text only", async () => {
  for (const file of ["chat-ui.js", "messages.js", "el.js"]) {
    const source = await readFile(new URL(`../js/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/, file);
  }
});
