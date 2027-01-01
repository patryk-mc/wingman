// The visitor's first choice of AI: no chat before it, one popup, and only the word "free" or
// "own" is kept. The page's own code never reads the key.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { AiChoice } from "../js/ai-choice.js";
import { memoryStorage } from "./helpers.mjs";

const SITE = new URL("../", import.meta.url);
const read = (name) => readFile(new URL(name, SITE), "utf8");

/** Just enough of an element for the popup: events, children and focus. */
class Part {
  constructor(id, page) {
    Object.assign(this, { id: id, page: page, hidden: false, open: false, children: [], parentElement: null, listeners: {}, dataset: {}, isConnected: true, attributes: {}, shown: 0 });
    this.classList = { add: () => {} };
  }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  click() { this.listeners.click(); }
  focus() { this.page.activeElement = this; }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(child) {
    child.parentElement?.children.splice(child.parentElement.children.indexOf(child), 1);
    child.parentElement = this;
    this.children.push(child);
  }
  showModal() { this.open = true; this.shown += 1; }
  close() { if (this.open) { this.open = false; this.listeners.close(); } }
}

/** A page as it is on load, with what an earlier visit left in this browser. */
function load(local = memoryStorage(), session = memoryStorage()) {
  const parts = new Map();
  const page = {
    activeElement: null,
    getElementById: (id) => parts.get(id) ?? parts.set(id, new Part(id, page)).get(id),
    querySelector: () => null,
  };
  page.body = page.getElementById("body");
  page.body.dataset.chat = "off";
  const get = page.getElementById;
  get("own-box").append(get("ai-settings"));
  Object.assign(globalThis, { document: page, localStorage: local, sessionStorage: session });
  Object.assign(AiChoice, { made: "", next: null, opener: null, home: null, asked: [] });
  AiChoice.onChosen = (next) => AiChoice.asked.push(next);
  AiChoice.onClosed = null;
  AiChoice.start();
  get("hero").focus();
  return { get, local, session, popup: get("ai-choice"), chat: () => page.body.dataset.chat, focus: () => page.activeElement.id };
}

test("there is no chat until an AI is chosen", async () => {
  const page = load();
  assert.equal(page.chat(), "off");
  assert.match(await read("index.html"), /<body[^>]* data-chat="off"/);
  assert.match(await read("assistant.css"), /\[data-chat="off"\] :is\(\.assistant, \.scrim\) \{ display: none; \}/);
  assert.equal(AiChoice.ready({ do: "scout" }), false);
  assert.equal(page.popup.open, true);
  assert.equal(page.chat(), "off");
});

test("the free one lets the chat in, carries on with the request, and is asked for once", () => {
  const page = load();
  AiChoice.ready({ do: "scout" });
  page.get("ai-pick-free").click();
  assert.equal(page.popup.open, false);
  assert.equal(page.chat(), "on");
  assert.deepEqual(AiChoice.asked, [{ do: "scout" }]);
  assert.equal(AiChoice.ready({ do: "talk" }), true);
  assert.equal(page.popup.shown, 1);
  const later = load(page.local);
  assert.equal(later.chat(), "off", "A later visit opens on the landing.");
  assert.equal(AiChoice.ready({ do: "scout" }), true);
  assert.equal(later.chat(), "on");
  assert.equal(later.popup.shown, 0);
});

test("closing without a choice changes nothing, gives the focus back, and it asks again", () => {
  const page = load();
  for (const leave of [() => page.get("ai-choice-close").click(), () => page.popup.close()]) {
    page.get("hero").focus();
    AiChoice.ready({ do: "scout" });
    assert.equal(page.focus(), "ai-choice-heading");
    leave();
    assert.deepEqual([page.chat(), page.focus(), AiChoice.made, page.local.getItem("wingman.ai")], ["off", "hero", "", null]);
  }
  assert.equal(page.popup.shown, 2);
  assert.deepEqual(AiChoice.asked, []);
});

test("the runtime's own form moves into the popup and back to its tab", () => {
  const page = load();
  const form = page.get("ai-settings");
  AiChoice.ready({ do: "scout" });
  for (const leave of ["ai-choice-back", "ai-choice-close"]) {
    page.get("ai-pick-own").click();
    assert.deepEqual([form.parentElement.id, form.open, AiChoice.holdsForm()], ["ai-form-spot", true, true]);
    page.get(leave).click();
    assert.deepEqual([form.parentElement.id, form.open, AiChoice.holdsForm()], ["own-box", false, false]);
    assert.equal(page.session.getItem("wingman.ai.next"), "", "Nothing is left to carry on with.");
  }
});

test("after Save and start the page loads again with the key, and carries on once", () => {
  const before = load();
  AiChoice.ready({ do: "meet", id: "maya" });
  before.get("ai-pick-own").click();
  const after = load(before.local, before.session);
  assert.equal(after.chat(), "off", "Only a key that is really there counts.");
  AiChoice.settle("own");
  assert.equal(after.chat(), "on");
  assert.deepEqual(AiChoice.asked, [{ do: "meet", id: "maya" }]);
  load(before.local, before.session);
  AiChoice.settle("own");
  assert.deepEqual(AiChoice.asked, []);
});

test("a reload without a key asks again, and a deleted key goes back to the free one", () => {
  const before = load();
  AiChoice.ready({ do: "scout" });
  before.get("ai-pick-own").click();
  const after = load(before.local, before.session);
  AiChoice.settle("free");
  assert.deepEqual([after.chat(), AiChoice.asked], ["off", []]);
  AiChoice.settle("own");
  AiChoice.settle("");
  assert.equal(after.local.getItem("wingman.ai"), "own");
  AiChoice.settle("free");
  assert.equal(after.local.getItem("wingman.ai"), "free");
});

test("only the words free and own are ever stored or believed", () => {
  const page = load(memoryStorage({ "wingman.ai": "sk-something" }));
  assert.equal(page.chat(), "off");
  for (const value of ["sk-something", "", null, undefined, "FREE", { own: 1 }]) {
    AiChoice.keep(value);
    assert.deepEqual([AiChoice.made, page.local.getItem("wingman.ai")], ["", "sk-something"]);
  }
  for (const value of ["free", "own"]) {
    AiChoice.keep(value);
    assert.equal(page.local.getItem("wingman.ai"), value);
  }
});

test("our own code never touches the key field or the runtime's saved key", async () => {
  const names = (await readdir(SITE, { recursive: true })).map((name) => name.replaceAll("\\", "/")).filter((name) => /\.(js|html)$/.test(name) && !/^(runtime|tests)\//.test(name));
  assert.ok(names.includes("js/ai-choice.js") && names.includes("site.js") && names.includes("index.html"));
  // The runtime's engine holds the key in use. Only these two lines may name it: one asks
  // whether there is one, the other gives a date's engine the same setup as the chat's.
  const allowed = ['&& (!engine.byokKey || engine.byokKey === "demo");', 'byokKey: chat?.byokKey || "",'];
  for (const name of names) {
    const text = await read(name);
    assert.doesNotMatch(text, /ns-key|ns-apply|nsweb[-_]byok|byok\.js|type=\\?["']?password|document\.cookie/i, name);
    for (const line of text.split("\n").filter((one) => /byokKey/i.test(one))) {
      assert.ok(allowed.includes(line.trim()), `${name}: ${line}`);
    }
  }
  assert.doesNotMatch(await read("js/ai-choice.js"), /\.value\b|FormData|fetch\(|console\./);
});

test("the chat keeps a button that names it", async () => {
  const html = await read("index.html");
  assert.match(html, /<button id="ask-wingman"[^>]* aria-controls="assistant"/);
  assert.match(html, /<button id="ai-pick-free"[^>]* aria-controls="assistant"/);
});
