import assert from "node:assert/strict";
import test from "node:test";
import { FACTS, ProfileTemplate, TEXT_FIELDS } from "../js/profile-template.js";
import { DEMO_PROFILES } from "../js/demo-data.js";
import { ME } from "./helpers.mjs";

test("clean strips control characters and markup and collapses whitespace", () => {
  const fields = ProfileTemplate.clean({ name: " Ma\u0000ya\n", about: "a\t\tb   c\r\nd", cares: "<b>{x}</b> `y`" });
  assert.equal(fields.name, "Ma ya");
  assert.equal(fields.about, "a b c d");
  assert.equal(fields.cares, "bx/b y");
});

test("clean enforces every maximum length", () => {
  for (const [key, spec] of Object.entries(TEXT_FIELDS)) {
    assert.equal(ProfileTemplate.clean({ [key]: "x".repeat(spec.max) })[key].length, spec.max);
    assert.equal(ProfileTemplate.clean({ [key]: "x".repeat(spec.max + 50) })[key].length, spec.max);
  }
});

test("clean drops unknown fields, unknown facts and unknown fact values", () => {
  const fields = ProfileTemplate.clean({ ...ME, phone: "123", facts: { kids: "wants", smoking: "chain", salary: "high", pets: "toString" } });
  assert.deepEqual(Object.keys(fields).sort(), ["about", "cares", "city", "facts", "fictional", "looking", "name"]);
  assert.deepEqual(fields.facts, { kids: "wants" });
});

test("clean copes with input that is not an object", () => {
  for (const input of [null, undefined, "text", 4]) {
    assert.deepEqual(ProfileTemplate.clean(input), { facts: {}, fictional: false, name: "", city: "", about: "", cares: "", looking: "" });
  }
});

test("clean sets fictional only for exactly true", () => {
  assert.equal(ProfileTemplate.clean({ fictional: true }).fictional, true);
  assert.equal(ProfileTemplate.clean({ fictional: "true" }).fictional, false);
});

test("clean drops a fact value that is a list", () => {
  assert.deepEqual(ProfileTemplate.clean({ facts: { kids: ["wants"] } }).facts, {});
});

test("clean drops a text field that is an object or a list", () => {
  assert.equal(ProfileTemplate.clean({ name: { a: 1 } }).name, "");
  assert.equal(ProfileTemplate.clean({ name: ["Maya"] }).name, "");
});

test("problem names the first missing field, and is empty for a complete profile", () => {
  assert.match(ProfileTemplate.problem(ProfileTemplate.clean({})), /first name/);
  assert.match(ProfileTemplate.problem(ProfileTemplate.clean({ ...ME, about: "" })), /what you're like/);
  assert.match(ProfileTemplate.problem(ProfileTemplate.clean({ ...ME, looking: " " })), /what you're looking for/);
  assert.equal(ProfileTemplate.problem(ProfileTemplate.clean({ ...ME, city: "", cares: "" })), "");
});

const PARSED = { name: "Maya", city: "Lisbon", about: "Warm. Sarcastic.", cares: "Dinners: long ones.", looking: "Someone kind." };

test("parseAssistantAnswer reads a clean five-line answer", () => {
  const text = "NAME: Maya\nCITY: Lisbon\nABOUT: Warm. Sarcastic.\nCARES: Dinners: long ones.\nLOOKING: Someone kind.";
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer(text), PARSED);
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer(text.replaceAll("\n", "\r\n")), PARSED);
});

test("parseAssistantAnswer reads bullets, bold labels, lowercase labels and chatter", () => {
  const text = "Sure! Here is your profile:\n\n- **NAME**: Maya\n* city: Lisbon\n**About**: Warm. Sarcastic.\n- cares: Dinners: long ones.\n> LOOKING: Someone kind.\n\nWant me to change anything?";
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer(text), PARSED);
});

test("parseAssistantAnswer reads a label whose bold includes the colon", () => {
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer("**NAME:** Maya\n- **CITY:** ask me"), { name: "Maya" });
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer("- NAME: Maya\n**CITY: Lisbon**\nABOUT: \"ask me\""), { name: "Maya", city: "Lisbon" });
});

test("parseAssistantAnswer leaves out \"ask me\", empty values and unknown lines", () => {
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer("NAME: Maya\nCITY: ask me\nABOUT: Ask me.\nCARES:\nJOB: nurse"), { name: "Maya" });
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer("I don't know you."), {});
  assert.deepEqual(ProfileTemplate.parseAssistantAnswer(undefined), {});
});

test("makeId is web-safe", () => {
  assert.equal(ProfileTemplate.makeId("Maya", "K3F9"), "maya_k3f9");
  assert.equal(ProfileTemplate.makeId("Zoë / <b>", "a-b"), "zob_ab");
  assert.equal(ProfileTemplate.makeId("美", "1"), "profile_1");
  assert.equal(ProfileTemplate.makeId("Maya", ""), "maya");
  assert.match(ProfileTemplate.makeId("x".repeat(90), "y".repeat(90)), /^x{16}_y{8}$/);
});

test("build returns one network with one agent that has no tools", () => {
  const { manifest, network } = ProfileTemplate.build("maya", ME);
  assert.equal(manifest.networks.length, 1);
  assert.equal(manifest.networks[0].name, "maya_profile");
  assert.equal(manifest.networks[0].hocon, "./maya_profile.network.json");
  assert.equal(network.tools.length, 1);
  assert.equal(manifest.networks[0].front_man, network.tools[0].name);
  assert.deepEqual(network.tools[0].tools, []);
  assert.deepEqual(manifest.allowed_peers, []);
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.equal(manifest.actions, undefined);
  for (const key of Object.keys(TEXT_FIELDS)) {
    assert.ok(network.tools[0].instructions.includes(ME[key]), key);
  }
  for (const line of ProfileTemplate.factLines(ME.facts)) {
    assert.ok(network.tools[0].instructions.includes(line), line);
  }
});

test("build leaves no markup from the person's fields", () => {
  const nasty = "<img src=x onerror=alert(1)>{site_name}`code`";
  const built = ProfileTemplate.build("maya", { name: nasty, city: nasty, about: nasty, cares: nasty, looking: nasty });
  const strings = [];
  const collect = (value) => {
    if (typeof value === "string") {
      strings.push(value);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(collect);
    }
  };
  collect(built);
  assert.ok(strings.some((text) => text.includes("onerror")), "The fields are in the output.");
  for (const text of strings) {
    assert.doesNotMatch(text, /[<>{}`]/);
  }
});

test("build labels a fictional person, and only them", () => {
  const made = ProfileTemplate.build("maya", { ...DEMO_PROFILES[0], fictional: true });
  assert.equal(made.manifest.brand, "Maya (fictional)'s wingman");
  assert.match(made.network.metadata.description, /\(fictional\)/);
  assert.equal(made.network.metadata.wingman_profile.fictional, true);
  assert.doesNotMatch(JSON.stringify(ProfileTemplate.build("riley", ME)), /\(fictional\)/);
});

test("factLines lists only known facts, in the fixed order", () => {
  assert.deepEqual(ProfileTemplate.factLines({ drinks: "no", smoking: "yes", kids: "bogus" }), ["Smoking: Smokes", "Drinking: Doesn't drink"]);
  assert.deepEqual(ProfileTemplate.factLines(null), []);
  assert.equal(Object.keys(FACTS).length, 5);
});

test("an age with a decimal counts as its whole years, and never passes for no age", () => {
  for (const age of [17.5, "17.9", "16,9", "0017"]) {
    assert.ok(ProfileTemplate.isMinor(age), String(age));
    assert.equal(ProfileTemplate.clean({ age }).age, undefined, String(age));
  }
  assert.equal(ProfileTemplate.isMinor("18.5"), false);
  assert.equal(ProfileTemplate.clean({ age: "18.5" }).age, 18);
  for (const age of ["", "old", null, 1000]) {
    assert.equal(ProfileTemplate.isMinor(age), false, String(age));
    assert.equal(ProfileTemplate.clean({ age }).age, undefined, String(age));
  }
});
