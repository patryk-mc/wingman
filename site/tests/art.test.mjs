import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_PROFILES } from "../js/demo-data.js";
import { StubDocument } from "./stub_document.mjs";

globalThis.document = new StubDocument();
const { Art } = await import("../js/art.js");

test("every made-up person has their own drawing, and the flagged one has none", () => {
  const drawings = new Set();
  for (const profile of DEMO_PROFILES) {
    const art = Art.of({ ...profile, flagged: Boolean(profile.catfish) });
    if (profile.catfish) {
      assert.equal(art.className, "mono flagged");
      continue;
    }
    assert.equal(art.className, "mono person-art", profile.id);
    assert.doesNotMatch(art.innerHTML, /undefined|NaN/, profile.id);
    drawings.add(art.innerHTML);
  }
  assert.equal(drawings.size, DEMO_PROFILES.length - 1);
});

test("a real person never gets a drawn face, whatever their id", () => {
  for (const id of ["maya", "riley", "constructor", "someone-1a2b"]) {
    const art = Art.of({ id: id, name: "Zed", fictional: false });
    assert.equal(art.className, "mono");
    assert.equal(art.textContent, "Z");
  }
});

test("no word of a profile reaches the markup", () => {
  const art = Art.of({ id: "maya", name: "<b>x", city: "<i>y", about: "<img src=x>", facts: { pets: "<u>" }, fictional: true });
  assert.equal(art.innerHTML, Art.of(DEMO_PROFILES[0]).innerHTML);
});

test("the visitor is Riley until they write their own name", () => {
  assert.equal(Art.you().className, "mono person-art");
  assert.equal(Art.you("Riley").className, "mono person-art");
  assert.equal(Art.you("Ana").textContent, "A");
  assert.equal(Art.you("Ana").className, "mono you");
});
