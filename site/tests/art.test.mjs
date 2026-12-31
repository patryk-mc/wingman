// The drawings: a face for every made-up person, never one for a real person.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_PROFILES } from "../js/demo-data.js";
import { StubDocument } from "./stub_document.mjs";

globalThis.document = new StubDocument();
const { Art, MY_LOOKS } = await import("../js/art.js");

const PEOPLE = DEMO_PROFILES.filter((profile) => !profile.catfish);
const REAL = { id: "someone_1a2b", name: "Zed", fictional: false };

test("every made-up person has their own drawing, and the flagged one is a stranger", () => {
  const drawings = new Set();
  for (const profile of PEOPLE) {
    const art = Art.of(profile);
    assert.equal(art.className, "art person-art", profile.id);
    assert.doesNotMatch(art.innerHTML, /undefined|NaN/, profile.id);
    drawings.add(art.innerHTML);
  }
  assert.equal(drawings.size, 24);
  const catfish = DEMO_PROFILES.find((profile) => profile.catfish);
  assert.equal(Art.of({ ...catfish, flagged: true }).innerHTML, Art.stranger().innerHTML);
});

test("a real person never gets a drawn face, whatever their id", () => {
  for (const id of ["maya", "riley", "constructor", REAL.id]) {
    assert.equal(Art.hasFace({ ...REAL, id: id }), false, id);
    assert.equal(Art.of({ ...REAL, id: id }).className, "art buddy", id);
  }
});

test("no word of a profile reaches the markup", () => {
  const words = { name: "<b>x", city: "<i>y", about: "<img src=x>", facts: { pets: "<u>" } };
  assert.equal(Art.of({ ...words, id: "maya", fictional: true }).innerHTML, Art.of({ id: "maya", fictional: true }).innerHTML);
  for (const art of [Art.of, Art.buddy]) {
    assert.doesNotMatch(art({ ...words, id: "<script>", fictional: true }).innerHTML, /script|<b>|<i>|<img|<u>/);
  }
});

test("each look the visitor can pick is drawn", () => {
  assert.equal(new Set(MY_LOOKS.map((look) => Art.you(look).innerHTML)).size, MY_LOOKS.length);
});
