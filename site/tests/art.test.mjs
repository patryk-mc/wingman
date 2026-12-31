import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { DEMO_PROFILES } from "../js/demo-data.js";
import { StubDocument } from "./stub_document.mjs";

globalThis.document = new StubDocument();
const { Art, MY_LOOKS } = await import("../js/art.js");

const store = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  },
});

const PEOPLE = DEMO_PROFILES.filter((profile) => !profile.catfish);
const REAL = { id: "someone-1a2b", name: "Zed", fictional: false };
/** The colour of a bubble's body, its first shape. */
const colour = (art) => art.innerHTML.match(/fill="(#[0-9a-f]{6})"/)[1];

beforeEach(() => {
  store.clear();
  Art.picked = "";
});

test("every made-up person has their own drawing, and the flagged one is a stranger", () => {
  const drawings = new Set();
  for (const profile of PEOPLE) {
    const art = Art.of(profile);
    assert.equal(art.className, "art person-art", profile.id);
    assert.doesNotMatch(art.innerHTML, /undefined|NaN/, profile.id);
    drawings.add(art.innerHTML);
  }
  assert.equal(drawings.size, DEMO_PROFILES.length - 1);
  const catfish = DEMO_PROFILES.find((profile) => profile.catfish);
  assert.equal(Art.of({ ...catfish, flagged: true }).innerHTML, Art.stranger().innerHTML);
});

test("a real person never gets a drawn face, whatever their id", () => {
  for (const id of ["maya", "riley", "constructor", REAL.id]) {
    assert.equal(Art.of({ ...REAL, id: id }).className, "art buddy", id);
  }
  assert.equal(Art.of({ id: "maya", name: "Maya" }).className, "art buddy", "a profile that doesn't say it is made up");
});

test("a wingman has its person's colour, and only the visitor's has the accent", () => {
  const mine = colour(Art.mine());
  assert.equal(mine, "#7a1f2e");
  for (const profile of [...PEOPLE, REAL, { ...REAL, id: "maya" }]) {
    const theirs = colour(Art.buddy(profile));
    assert.notEqual(theirs, mine, profile.id);
    assert.equal(theirs, colour(Art.buddy(profile)), "the same every time");
  }
  // Ines wears plum.
  assert.equal(colour(Art.buddy(DEMO_PROFILES.find((profile) => profile.id === "ines"))), "#6a5368");
  assert.ok(new Set(PEOPLE.map((profile) => colour(Art.buddy(profile)))).size >= 8);
});

test("no word of a profile reaches the markup", () => {
  const words = { name: "<b>x", city: "<i>y", about: "<img src=x>", facts: { pets: "<u>" } };
  assert.equal(Art.of({ ...words, id: "maya", fictional: true }).innerHTML, Art.of({ id: "maya", fictional: true }).innerHTML);
  for (const art of [Art.of, Art.buddy]) {
    assert.doesNotMatch(art({ ...words, id: "<script>", fictional: true }).innerHTML, /script|<b>|<i>|<img|<u>/);
  }
  // A name in the picture of the date is set as text.
  const scene = Art.scene(Art.you(), { ...REAL, ...words }, words.name);
  assert.equal(scene.children[1].children[1].textContent, "<b>x");
  assert.equal(scene.children[1].children[1].children.length, 0);
});

test("the date has two people and two wingmen, ours first", () => {
  const scene = Art.scene(Art.you(), PEOPLE[0], "Maya");
  assert.deepEqual([...scene.children].map((part) => part.className), ["side left", "side right", "helper ours", "helper theirs"]);
  assert.equal(scene.children[2].children[0].innerHTML, Art.mine().innerHTML);
  assert.equal(scene.children[3].children[0].innerHTML, Art.buddy(PEOPLE[0]).innerHTML);
});

test("the visitor is Riley until they write their own name", () => {
  const riley = Art.person("riley").innerHTML;
  assert.equal(Art.you().innerHTML, riley);
  assert.equal(Art.you("Riley").innerHTML, riley);
  assert.notEqual(Art.you("Ana").innerHTML, riley);
  assert.doesNotMatch(Art.you("Ana").innerHTML, /class="eyes"/, "an outline without a face");
});

test("the look the visitor picks is kept, and an unknown one is ignored", () => {
  for (const look of MY_LOOKS) {
    Art.setMyLook(look);
    assert.equal(store.get("wingman.look"), look);
    assert.equal(Art.you("Ana").innerHTML, Art.person(look).innerHTML, look);
  }
  Art.setMyLook("");
  assert.equal(Art.myLook(), "");
  store.set("wingman.look", "constructor");
  assert.equal(Art.myLook(), "");
});
