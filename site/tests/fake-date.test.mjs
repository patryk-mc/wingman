// The scripted provider on a first date: DateScript's real prompts, for all the made-up people.
import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "../../scripts/fake-provider.mjs";
import { Catfish } from "../js/catfish.js";
import { DATE_LIMITS, DateScript, ROUNDS } from "../js/date-script.js";
import { DEMO_PROFILES } from "../js/demo-data.js";
import { ProfileTemplate } from "../js/profile-template.js";
import { Report } from "../js/report.js";
import { LIVE, ME } from "./helpers.mjs";

const PEOPLE = DEMO_PROFILES.filter((profile) => !profile.catfish);
const messages = (system, user) => ({ messages: [{ role: "system", content: system }, { role: "user", content: user }] });

/** A whole date by the script, as the page would run it. */
function talk(me, them) {
  const rounds = [];
  while (rounds.length < ROUNDS.length) {
    const { args } = Script.reply(messages(DateScript.ON_A_DATE, DateScript.round(me, them, rounds)), "normal");
    const { text } = Script.reply(messages(ProfileTemplate.instructions(them), args.request), "normal");
    rounds.push({ request: args.request, answer: text });
  }
  return { rounds: rounds, report: Report.parse(Script.reply(messages(DateScript.ON_A_DATE, DateScript.report(me, them, rounds)), "normal").text) };
}

const FOOD = { ...ME, name: "Bo", city: "Porto", about: "I cook for my friends and I read a lot.", cares: "I care about slow dinners.", looking: "I'm looking for someone calm.", facts: { kids: "doesnt_want", pets: "allergic" } };

test("every made-up person has a full, clean date with two different visitors", () => {
  for (const me of [ME, FOOD]) {
    for (const them of PEOPLE) {
      const { rounds, report } = talk(me, them);
      const said = rounds.flatMap(({ request, answer }) => [request, answer]);
      assert.equal(new Set(said).size, said.length, `${them.name}: nobody repeats a line`);
      for (const { request, answer } of rounds) {
        assert.ok(request.length <= DATE_LIMITS.request && answer.length <= DATE_LIMITS.answer, request);
        assert.match(request, /\?/, "Every round asks something.");
        assert.deepEqual(Catfish.scanAnswer(answer), [], answer);
        assert.doesNotMatch(request + answer, /undefined|null|\.\./);
      }
      assert.ok(report.ok && report.common && report.doubt && report.why && report.unknown, them.name);
      assert.equal(report.talk.length, 3);
    }
  }
});

test("two people never read the same, and neither do two visitors", () => {
  const all = PEOPLE.map((them) => talk(ME, them));
  assert.equal(new Set(all.flatMap(({ rounds }) => rounds.map(({ answer }) => answer))).size, PEOPLE.length * ROUNDS.length);
  assert.notDeepEqual(talk(ME, PEOPLE[0]).rounds, talk(FOOD, PEOPLE[0]).rounds);
});

test("a clash in the public facts is asked about and ends in a pass", () => {
  const maya = PEOPLE.find((them) => them.id === "maya");
  const { rounds, report } = talk(FOOD, maya);
  assert.match(rounds[3].request, /children/);
  assert.match(rounds[3].answer, /wants kids/);
  assert.equal(report.verdict, "pass");
  assert.match(report.doubt, /children/);
});

test("a real person is spoken about in their own profile's words, also one named like a made-up one", () => {
  for (const name of [LIVE.name, "Maya"]) {
    const { rounds, report } = talk(ME, { ...LIVE, name: name });
    assert.match(rounds[0].answer, /Plays the cello badly/);
    assert.match(rounds[1].answer, /Good neighbours.*isn't in the profile/);
    assert.equal(report.ok, true);
  }
});
