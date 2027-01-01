// A person is seen first. Nothing but "Send my wingman" on their card starts a date, from
// whichever way the visitor got there. These run the page's own drawing code.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";

const HERE = "https://wingman.example/";
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), HERE);
globalThis.location = { href: HERE, hash: "", pathname: "/", search: "" };
globalThis.history = { replaceState: () => { globalThis.location.hash = ""; } };
globalThis.matchMedia = () => ({ matches: true });
document.provide("#profile-maker > .status", []);
document.provide("#date .board", []);
for (const view of ["people", "person", "date", "you"]) {
  document.provide(`[data-view-name="${view}"] h1`, []);
}
StubElement.prototype.scrollIntoView = () => {};
const { AiChoice } = await import("../js/ai-choice.js");
const { App } = await import("../js/app.js");
const { DateNight } = await import("../js/date.js");
const { PageUi } = await import("../js/ui.js");
const { ChatUi } = await import("../js/chat-ui.js");
const { LIVE, ME, giveDate, makePage, matchWithLive, matchWithMaya, venueResult, venueSays } = await import("./helpers.mjs");

const own = App.page;
const real = { goOnDate: PageUi.goOnDate, preview: DateNight.preview };

/** A fresh page, with every started date recorded instead of run. */
function open(t) {
  const made = makePage();
  App.page = made.page;
  made.page.setMyFields(ME);
  made.sent = [];
  Object.assign(PageUi, { busy: false, last: null, peek: "", shared: null, passed: "", current: "people", picked: null, goOnDate: (profile) => made.sent.push(profile.id) });
  Object.assign(ChatUi, { view: null, tab: "person" });
  AiChoice.made = "free";
  PageUi.bindWingman();
  t.after(() => {
    App.page = own;
    AiChoice.made = "";
    Object.assign(PageUi, { goOnDate: real.goOnDate });
    DateNight.preview = real.preview;
  });
  return made;
}

/** Every element inside one part of the page. */
function inside(node) {
  return typeof node === "string" ? [] : [node, ...node.children.flatMap(inside)];
}
const part = (id) => inside(document.getElementById(id));
const words = (nodes) => nodes.flatMap((node) => [node.textContent, ...node.children.filter((child) => typeof child === "string")]).join(" ");
const button = (nodes, text) => nodes.find((node) => node.tag === "button" && node.textContent === text);
const press = (nodes, text) => {
  const found = button(nodes, text);
  assert.ok(found, `There is no "${text}" button.`);
  return Promise.all(found.handlers.click.map((handler) => handler({ preventDefault: () => {} })));
};

test("a pick shows a face, a name with an age, the reason, and the two choices", (t) => {
  const { page, sent } = open(t);
  page.setDealbreakers(["smoker"]);
  page.setPicks({ picks: [{ profileId: "maya", reason: "They both like long walks." }] });
  PageUi.render();
  const card = part("picks");
  const text = words(card);
  for (const part of ["Maya, 31", "Lisbon", "Fictional", "long walks", "Clears your dealbreakers"]) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(card.some((node) => node.className === "art person-art"));
  assert.ok(button(card, "Send my wingman") && button(card, "Not for me"));
  assert.deepEqual(sent, []);
});

test("asking in the chat shows the card and starts nothing", async (t) => {
  const { page, sent, square } = open(t);
  assert.equal(page.proposeDate("maya").ok, true);
  assert.equal(PageUi.current, "person");
  assert.deepEqual([sent, square.requests], [[], []]);
  await press(part("person"), "Send my wingman");
  assert.deepEqual(sent, ["maya"]);
  assert.equal(PageUi.current, "date");
});

test("the Date tab of someone not met yet is that same choice", async (t) => {
  const { page, sent } = open(t);
  page.select("lena");
  PageUi.show("date");
  assert.ok(words(part("date")).includes("Lena"));
  assert.deepEqual(sent, []);
  await press(part("date"), "Send my wingman");
  assert.deepEqual(sent, ["lena"]);
});

test("Not for me takes a person off the picks, can be undone, and sending takes it back", async (t) => {
  const { page, sent } = open(t);
  page.setPicks({ picks: ["maya", "tomas"].map((id) => ({ profileId: id, reason: "Alike." })) });
  PageUi.render();
  await press(part("picks"), "Not for me");
  assert.deepEqual(page.picks.map((pick) => pick.profileId), ["tomas"]);
  assert.ok(words(part("picks")).includes("won't suggest Maya again"));
  await press(part("picks"), "Undo");
  assert.equal(page.isPassed(page.findProfile("maya")), false);
  page.pass("maya");
  PageUi.openPerson("maya");
  await press(part("person"), "Send my wingman");
  assert.deepEqual([sent, page.state.passed], [["maya"], []]);
});

test("a flagged person has no way to be met, and their words stay hidden", (t) => {
  open(t);
  PageUi.openPerson("alex");
  const card = part("person");
  assert.equal(button(card, "Send my wingman"), undefined);
  assert.ok(!words(card).includes("Easygoing and successful"));
});

test("a public link opened cold shows the person, with their words as text and no invented face", async (t) => {
  const { square } = open(t);
  square.live = [{ ...LIVE, age: 34, about: "I like &lt;b&gt; and dinners." }];
  await PageUi.openLink(LIVE.id);
  const card = part("person");
  const text = words(card);
  assert.equal(PageUi.current, "person");
  assert.equal(document.getElementById("person-heading").textContent, "Meet Jo");
  for (const part of ["Jo, 34", "and dinners.", LIVE.cares, LIVE.looking, "No photo here"]) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(!card.some((node) => node.className === "art person-art"));
  assert.ok(card.every((node) => !node.innerHTML || node.className.startsWith("art ")), "Only drawings are markup.");
});

test("a shared link asks for the AI first, and remembers whom the visitor wanted to meet", async (t) => {
  const { sent } = open(t);
  AiChoice.made = "";
  const asked = [];
  const ready = AiChoice.ready;
  AiChoice.ready = (next) => { asked.push(next); return Boolean(AiChoice.made); };
  t.after(() => { AiChoice.ready = ready; });
  await PageUi.openLink(LIVE.id);
  await press(part("person"), "Send my wingman");
  assert.deepEqual([asked, sent], [[{ do: "meet", id: LIVE.id }], []]);
  AiChoice.made = "own";
  // "Save and start" loads the page again, so the person has to be found again.
  const again = makePage();
  App.page = again.page;
  await PageUi.carryOn(asked[0]);
  assert.deepEqual(sent, [LIVE.id]);
});

test("a deleted person's link says so, and an unreachable square offers another try", async (t) => {
  const { square } = open(t);
  square.live = [];
  await PageUi.openLink(LIVE.id);
  assert.match(words(part("person")), /no longer here/);
  assert.equal(button(part("person"), "Send my wingman"), undefined);
  await PageUi.openLink("");
  assert.match(words(part("person")), /no longer here/, "A damaged link is told the same.");
  square.down = true;
  await PageUi.openLink(LIVE.id);
  assert.match(words(part("person")), /could not be reached/);
  square.down = false;
  square.live = [{ ...LIVE }];
  await press(part("person"), "Try again");
  assert.equal(document.getElementById("person-heading").textContent, "Meet Jo");
});

test("what was said while booking is gone once the table is booked", async (t) => {
  const { page, square } = open(t);
  const jo = await matchWithLive(page, square);
  page.select(jo.id);
  const plan = { venue: "juniper", venueName: "Juniper Café", area: "Old town", date: "2026-11-14", time: "15:00", pricePerPerson: 8, approved: { you: true, match: true } };
  const times = { times: ["sat_afternoon"], budget: 15, area: "No preference" };
  page.state.shared[jo.url] = { you: times, match: times };
  page.state.plans[jo.url] = { ...plan, status: "proposed", reference: "" };
  PageUi.render();
  PageUi.say("plan", "Your match is booking the table right now.");
  assert.match(words(part("plan")), /booking the table right now/);
  page.state.plans[jo.url] = { ...plan, status: "booked", reference: "JUN-7KQ2" };
  PageUi.render();
  assert.match(words(part("plan")), /JUN-7KQ2/);
  assert.doesNotMatch(words(part("plan")), /booking the table right now/);
});

test("a published profile gives its owner a link to copy", async (t) => {
  const { page } = open(t);
  await page.publish(true);
  PageUi.render();
  const link = part("profile-maker").find((node) => node.attributes.id === "my-link");
  assert.equal(link.value, `${HERE}#p/riley_0001`);
  assert.ok(button(part("profile-maker"), "Copy my link"));
  // The agent address opens nothing for a person, so it is folded away and says what it is.
  const shown = part("profile-maker").filter((node) => words([node]).includes("_profile"));
  assert.deepEqual(shown.map((node) => node.tag), ["code"]);
  const fold = part("profile-maker").find((node) => node.tag === "details" && inside(node).includes(shown[0]));
  assert.match(words(inside(fold)), /For other sites' agents.*not people/s);
});

test("a profile hosted elsewhere is read, checked and shown, and only then can be met", async (t) => {
  const { sent } = open(t);
  PageUi.render();
  const read = [];
  DateNight.preview = async (url) => { read.push(url); return { ok: true, fields: { ...ME, name: "Zoe", age: 30, fictional: false } }; };
  await PageUi.addOutside("https://zoe.example/zoe_profile");
  assert.deepEqual([read, sent], [["https://zoe.example/zoe_profile"], []]);
  const text = words(part("person"));
  assert.ok(text.includes("Zoe, 30") && text.includes("Hosted at zoe.example"), text);
  await press(part("person"), "Send my wingman");
  assert.equal(sent.length, 1);
});

test("a square address pasted by hand opens the person in the square, not a stranger's site", async (t) => {
  const { page } = open(t);
  PageUi.render();
  DateNight.preview = async () => assert.fail("Our own square is not another website.");
  await PageUi.addOutside(LIVE.url);
  assert.equal(PageUi.current, "person");
  assert.equal(page.findProfile(LIVE.id).list, "live");
  assert.ok(!page.profiles.some((profile) => profile.list === "outside"));
});

test("after a no on the permission card the choice is still there", (t) => {
  const { page } = open(t);
  const maya = page.findProfile("maya");
  page.select("maya");
  PageUi.last = { url: maya.url, outcome: { status: "declined" } };
  PageUi.show("date");
  assert.match(words(part("date")), /nobody was contacted/);
  assert.ok(button(part("date"), "Send my wingman"));
  giveDate(page, "maya");
  PageUi.last = null;
  PageUi.openPerson("maya");
  assert.ok(button(part("person"), "Read the verdict"));
});

test("the chat opens after both said yes, says who can read it, and the tab shows what is new", async (t) => {
  const { page, square } = open(t);
  const jo = await matchWithLive(page, square);
  page.select(LIVE.id);
  PageUi.sharing = { key: jo.url, form: document.createElement("form") }; // drawn in a browser test
  PageUi.show("date");
  assert.ok(button(part("date"), "Say hello to Jo"));
  square.write("<b>Hi</b> from Jo");
  await page.messages.load(jo);
  PageUi.render();
  assert.ok(part("steps").some((node) => node.attributes["aria-label"] === "Plan, new message"));
  PageUi.show("plan");
  const chat = part("message-room");
  const text = words(chat);
  for (const said of ["our server can read them", "No AI gets them", "Don't share your address or send money", "<b>Hi</b> from Jo", "Block and delete", "Message Jo"]) {
    assert.ok(text.includes(said), said);
  }
  assert.ok(chat.every((node) => !node.innerHTML || node.className.startsWith("art ")), "Only drawings are markup.");
  assert.ok(!part("steps").some((node) => node.attributes["aria-label"]), "Seen, so the mark is gone.");
  square.end();
  await page.messages.load(jo);
  PageUi.render();
  assert.match(words(part("plan")), /This match has ended/);
  assert.deepEqual(document.getElementById("message-room").children, []);
});

/** The switch of the chat on screen, as [label, selected] for each side. */
const tabs = () => part("message-room").filter((node) => node.attributes.role === "tab");
const sides = () => tabs().map((node) => [node.attributes["aria-label"] ?? node.children[0], node.attributes["aria-selected"]]);
const click = (node) => node.handlers.click.forEach((handler) => handler({}));
const panels = () => part("message-room").filter((node) => node.attributes.role === "tabpanel");
const openPanel = () => inside(panels().find((node) => !node.hidden));

test("a real match's chat switches between the person and their wingman, and each side keeps to itself", async (t) => {
  const { page, square } = open(t);
  const jo = await matchWithLive(page, square);
  const asked = [];
  page.messages.answerFor = async (profile, earlier, text) => { asked.push([...earlier.map((message) => message.text), text]); return { ok: true, answer: "<i>Jo</i> plays the cello." }; };
  page.select(LIVE.id);
  PageUi.sharing = { key: jo.url, form: document.createElement("form") };
  PageUi.show("plan");
  assert.equal(part("message-room").find((node) => node.attributes.id === "chat-heading").textContent, "Jo");
  assert.deepEqual(sides(), [["Jo", "true"], ["Jo's wingman", "false"]]);
  assert.equal(panels().length, 2);
  const write = async (text) => {
    openPanel().find((node) => node.tag === "textarea").value = text;
    openPanel().find((node) => node.tag === "form").handlers.submit.forEach((handler) => handler({ preventDefault: () => {} }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    PageUi.render();
  };
  await write("Only for Jo.");
  assert.deepEqual([asked, square.messages.map((message) => message.text)], [[], ["Only for Jo."]]);
  assert.ok(!words(openPanel()).includes("goes to the AI"));

  click(tabs()[1]);
  assert.deepEqual(sides(), [["Jo", "false"], ["Jo's wingman", "true"]]);
  assert.match(words(openPanel()), /is an AI\..*this browser only\. What you write here goes to the AI.*Ask Jo's wingman.*Message Jo's wingman/s);
  await write("What does Jo play?");
  assert.deepEqual([asked, square.messages.length], [[["What does Jo play?"]], 1]);
  assert.deepEqual(openPanel().filter((node) => node.className === "who").map((node) => node.textContent), ["You", "Jo's wingman"]);
  assert.ok(words(openPanel()).includes("<i>Jo</i> plays") && !words(openPanel()).includes("Only for Jo."));

  // Jo writes meanwhile. It counts as read only once the visitor is back on that side.
  square.write("Hi, it's me.");
  await page.messages.load(jo);
  PageUi.render();
  assert.equal(page.messages.hasNew(jo), true);
  assert.equal(sides()[0][0], "Jo, new message");
  tabs()[1].handlers.keydown.forEach((handler) => handler({ key: "ArrowLeft", preventDefault: () => {} }));
  assert.deepEqual([page.messages.hasNew(jo), sides()], [false, [["Jo", "true"], ["Jo's wingman", "false"]]]);
});

test("the switch goes back to the person when the match changes", async (t) => {
  const { page, square } = open(t);
  await matchWithLive(page, square);
  await matchWithMaya(page);
  page.select("maya");
  PageUi.show("plan");
  click(tabs()[1]);
  PageUi.show("people");
  PageUi.show("plan");
  assert.equal(sides()[1][1], "true", "Looking elsewhere on the page keeps it.");
  page.select(LIVE.id);
  PageUi.render();
  assert.deepEqual(sides(), [["Jo", "true"], ["Jo's wingman", "false"]]);
  ChatUi.open(page.findProfile("maya"), true);
  assert.equal(ChatUi.tab, "wingman", "After choosing an AI the visitor is back where they wrote.");
  ChatUi.open(page.findProfile("maya"));
  assert.equal(ChatUi.tab, "person");
});

test("someone made up is never passed off as a person who writes", async (t) => {
  const { page, square } = open(t);
  const maya = await matchWithMaya(page);
  page.messages.answerFor = async () => ({ ok: true, answer: "She bakes on Sundays." });
  page.select("maya");
  PageUi.show("plan");
  square.requests.length = 0;
  await page.messages.send(maya, "Do you bake?");
  PageUi.render();
  const chat = part("message-room");
  const line = "Maya is made up, so their wingman answers for them.";
  assert.deepEqual(chat.filter((node) => node.className === "made-up").map((node) => [node.textContent, node.hidden]), [[line, false]]);
  assert.deepEqual(sides(), [["Maya", "true"], ["Maya's wingman", "false"]]);
  const before = openPanel();
  click(tabs()[1]);
  assert.equal(openPanel()[0], before[0], "Both sides show the one thread.");
  assert.match(words(part("message-room")), /same chat as under Maya, who is made up/);
  click(tabs()[0]);
  assert.ok(words(part("message-room")).includes(line));
  assert.deepEqual(chat.filter((node) => node.className === "who").map((node) => node.textContent), ["You", "Maya's wingman"]);
  assert.deepEqual([square.requests, button(chat, "Block and delete")], [[], undefined]);
  assert.equal(ChatUi.person(), maya);
});

test("the plan shows why its place was picked, what else fits and what was left out", async (t) => {
  const { page } = open(t);
  await matchWithMaya(page);
  page.select("maya");
  PageUi.show("plan");
  assert.ok(button(part("plan"), "Compare places for all these times"));
  await page.share("maya", { times: ["sat_afternoon"], budget: 15, area: "Old town" });
  page.beginRound("maya", "plan", ["sat_afternoon"]);
  venueSays(page, "juniper", venueResult("juniper", { "2026-11-14": ["14:30"] }, 8));
  venueSays(page, "kiln", venueResult("kiln", { "2026-11-14": ["14:00"] }, 14));
  venueSays(page, "harbour");
  assert.equal((await page.compareVenues("maya")).plan.venue, "kiln");
  page.endRound();
  PageUi.render();
  const text = words(part("plan"));
  for (const shown of ["The Kiln Room, Old town", "fictional for this demo", "An estimate", "Why this place", "It has room sooner than Juniper Café.", "Compared with what 2 of 3 places answered.", "Juniper Café, Old town", "about €8 each", "Harbour Table", "it didn't answer"]) {
    assert.ok(text.includes(shown), `The plan does not show: ${shown}`);
  }
  await page.approvePlan("maya");
  const option = part("plan").find((node) => node.tag === "button" && words(inside(node)).includes("Juniper Café, Old town"));
  await Promise.all(option.handlers.click.map((handler) => handler({ preventDefault: () => {} })));
  PageUi.render();
  const plan = page.planWith(page.findProfile("maya"));
  assert.deepEqual([plan.venue, plan.time, plan.approved], ["juniper", "14:30", { you: false, match: false }]);
  assert.ok(!words(part("plan")).includes("It has room sooner"), "The reason was for the other place.");
});

test("when no place fits, the page gives each place's reason", async (t) => {
  const { page } = open(t);
  await matchWithMaya(page);
  page.select("maya");
  PageUi.show("plan");
  page.beginRound("maya", "plan", ["sat_afternoon"]);
  venueSays(page, "juniper", venueResult("juniper", { "2026-11-14": [] }, 8));
  venueSays(page, "harbour", venueResult("harbour", { "2026-11-14": ["18:00"] }, 24));
  venueSays(page, "kiln", venueResult("kiln", { "2026-11-14": [] }, 14));
  assert.equal((await page.compareVenues("maya")).ok, false);
  page.endRound();
  PageUi.render();
  const text = words(part("plan"));
  assert.ok(text.includes("fully booked when you're both free") && text.includes("about €24 each is over"), text);
  assert.ok(button(part("plan"), "Compare places for all these times"), "Another time can be tried.");
});
