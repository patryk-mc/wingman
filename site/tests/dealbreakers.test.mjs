import assert from "node:assert/strict";
import test from "node:test";
import { DEALBREAKERS, Dealbreakers } from "../js/dealbreakers.js";
import { FACTS } from "../js/profile-template.js";

test("clean keeps known ids once, in order", () => {
  assert.deepEqual(Dealbreakers.clean(["smoker", "nope", "has_dog", "smoker", "toString", null]), ["smoker", "has_dog"]);
  for (const input of [null, undefined, "smoker", {}]) {
    assert.deepEqual(Dealbreakers.clean(input), []);
  }
});

for (const [id, rule] of Object.entries(DEALBREAKERS)) {
  test(`${id}: hit, clear and unknown for every published value`, () => {
    assert.ok(FACTS[rule.fact], "The rule reads a real fact.");
    for (const value of rule.hit) {
      assert.ok(Object.hasOwn(FACTS[rule.fact].options, value), `${value} is a real option.`);
    }
    for (const value of Object.keys(FACTS[rule.fact].options)) {
      const hit = rule.hit.includes(value);
      assert.deepEqual(Dealbreakers.check([id], { [rule.fact]: value }), { status: hit ? "hit" : "clear", hits: hit ? [rule.label] : [], unknown: [] });
    }
    assert.deepEqual(Dealbreakers.check([id], {}), { status: "unknown", hits: [], unknown: [rule.label] });
    assert.equal(Dealbreakers.check([id], null).status, "unknown");
  });
}

test("no dealbreakers is clear", () => {
  assert.deepEqual(Dealbreakers.check([], { smoking: "yes" }), { status: "clear", hits: [], unknown: [] });
});

test("a hit wins over an unknown, and both are listed", () => {
  const result = Dealbreakers.check(["smoker", "has_dog"], { smoking: "yes" });
  assert.deepEqual(result, { status: "hit", hits: ["They smoke"], unknown: ["They have a dog"] });
});
