import assert from "node:assert/strict";
import test from "node:test";
import { Report, REPORT_EXAMPLE, REPORT_FORMAT } from "../js/report.js";
import { COFFEE_REPORT } from "./helpers.mjs";

const verdict = (text) => Report.parse(`VERDICT: ${text}`).verdict;

test("parse reads a well-formed report", () => {
  assert.deepEqual(Report.parse(`${COFFEE_REPORT}\n`), {
    ok: true,
    common: "Both like long dinners.",
    doubt: "One goes out more than the other.",
    talk: ["food", "running", "dogs"],
    verdict: "coffee",
    why: "They want the same thing.",
    unknown: "How they handle conflict.",
    raw: COFFEE_REPORT,
  });
});

test("parse reads markdown-decorated and lowercase lines, with chatter around them", () => {
  const report = Report.parse("Here is the report:\n- **COMMON:** Dinners.\n**TALK**: a | b\n### verdict: **PASS**\n* **Why:** Too **different**.\nBye!");
  assert.equal(report.ok, true);
  assert.equal(report.common, "Dinners.");
  assert.deepEqual(report.talk, ["a", "b"]);
  assert.equal(report.verdict, "pass");
  assert.equal(report.why, "Too different.");
  assert.equal(report.unknown, "");
});

test("parse is not ok without a verdict line", () => {
  assert.equal(Report.parse(COFFEE_REPORT.replace(/^VERDICT.*\n/m, "")).ok, false);
  assert.equal(Report.parse("We should get a coffee.").ok, false);
});

test("parse is not ok for NO DATE or nothing", () => {
  for (const text of ["NO DATE", "", null, undefined]) {
    assert.equal(Report.parse(text).ok, false);
  }
});

test("TALK keeps three topics and skips empty ones", () => {
  assert.deepEqual(Report.parse("TALK: a | | b | c | d | e").talk, ["a", "b", "c"]);
});

test("the first of two lines with the same label wins", () => {
  assert.equal(Report.parse("VERDICT: PASS\nVERDICT: COFFEE").verdict, "pass");
});

test("verdict detection for coffee, pass and junk", () => {
  assert.equal(verdict("COFFEE"), "coffee");
  assert.equal(verdict("coffee."), "coffee");
  assert.equal(verdict("Pass"), "pass");
  for (const junk of ["", "MAYBE", "coffeehouse", "passion", "87%"]) {
    assert.equal(verdict(junk), "");
    assert.equal(Report.parse(`VERDICT: ${junk}`).ok, false);
  }
});

test("a PASS that mentions coffee is still a pass", () => {
  assert.equal(verdict("PASS, not worth a coffee"), "pass");
  assert.equal(verdict("COFFEE. Not a pass this time"), "coffee");
});

test("the unanswered format line is not a verdict", () => {
  for (const text of ["COFFEE or PASS", "**COFFEE** or **PASS**", "COFFEE / PASS", "PASS|COFFEE"]) {
    assert.equal(verdict(text), "");
    assert.equal(Report.parse(`VERDICT: ${text}`).ok, false);
  }
});

// ---------------------------------------------------------------- how small models answer

const PARTS = { common: "Long dinners.", doubt: "", talk: ["food", "running", "dogs"], verdict: "coffee", why: "Same wishes.", unknown: "Free time." };
const parts = (text) => {
  const { ok, raw, ...rest } = Report.parse(text);
  assert.equal(ok, true, text);
  return rest;
};

const SHAPES = {
  "a preamble, a sign-off, bold labels and other casing": "Sure! Here's my report:\n\n**Common:** Long dinners.\n**Talk:** food | running | dogs\n**Verdict:** Coffee\n**Why:** Same wishes.\n**Unknown:** Free time.\n\nHope that helps! Enjoy!",
  "numbered labels, a dash, an emoji and topics in bullets": "1. **COMMON** - Long dinners.\n2. **TALK:**\n   - food\n   - **running**\n   - dogs\n3. Verdict - Coffee ☕\n4. Why - Same wishes.\n5. Unknown - Free time.",
  "topics in a numbered list after a blank line": "COMMON: Long dinners.\nTALK:\n\n1. food\n2. running\n3. dogs\n\nVERDICT: COFFEE\nWHY: Same wishes.\nUNKNOWN: Free time.",
  "a lead-in before the topics": "COMMON: Long dinners.\nTALK: Three things:\n• food\n• running\n• dogs\nVERDICT: COFFEE\nWHY: Same wishes.\nUNKNOWN: Free time.",
  "headings with the value underneath": "### Common ground\nLong dinners.\n### Talk\n- food\n- running\n- dogs\n### Verdict\n**COFFEE**\n### Why\nSame wishes.\n### Unknown\nFree time.\nSee you!",
  "a JSON object": JSON.stringify({ common: "Long dinners.", talk: ["food", "running", "dogs"], verdict: "COFFEE", why: "Same wishes.", unknown: "Free time." }),
  "fenced JSON with capitals and a final comma": 'Here it is:\n```json\n{"COMMON": "Long dinners.", "TALK": "food | running | dogs", "VERDICT": "Worth a coffee", "WHY": "Same wishes.", "UNKNOWN": "Free time.",}\n```',
  "JSON wrapped once": JSON.stringify({ report: { Common: "Long dinners.", Talk: ["food", "running", "dogs"], Verdict: "coffee", Why: "Same wishes.", Unknown: "Free time." } }),
  "JSON that was cut off": '{\n  "COMMON": "Long dinners.",\n  "TALK": "food | running | dogs",\n  "VERDICT": "COFFEE",\n  "WHY": "Same wishes.",\n  "UNKNOWN": "Free time.',
  "thinking first": "<think>\nVERDICT: PASS? Maybe not.\nVERDICT: PASS\n</think>\nCOMMON: Long dinners.\nTALK: food | running | dogs\nVERDICT: COFFEE\nWHY: Same wishes.\nUNKNOWN: Free time.",
  "thinking with no opening tag": "VERDICT: PASS\n</think>COMMON: Long dinners.\nTALK: food | running | dogs\nVERDICT: COFFEE\nWHY: Same wishes.\nUNKNOWN: Free time.",
  "gpt-oss channels left in the text": "<|channel|>analysis<|message|>VERDICT: PASS<|end|><|start|>assistant<|channel|>final<|message|>COMMON: Long dinners.\nTALK: food | running | dogs\nVERDICT: COFFEE\nWHY: Same wishes.\nUNKNOWN: Free time.<|return|>",
};
for (const [name, text] of Object.entries(SHAPES)) {
  test(`parse reads ${name}`, () => assert.deepEqual(parts(text), PARTS));
}

test("the doubt is read with other labels, and may be missing", () => {
  for (const label of ["DOUBT:", "**Doubts:**", "2. What might not fit -", "### Concerns\n"]) {
    assert.equal(Report.parse(`COMMON: Dinners.\n${label} Kids.\nVERDICT: PASS`).doubt, "Kids.", label);
  }
  assert.equal(Report.parse('{"doubt": "Kids.", "verdict": "PASS"}').doubt, "Kids.");
  assert.equal(Report.parse("COMMON: Dinners.\nVERDICT: PASS").doubt, "");
});

test("a sentence with a score or a perfect match is left out, the rest stays", () => {
  const report = Report.parse("COMMON: Both cook. They are 92% compatible. Both run.\nDOUBT: I'd give it 8/10.\nVERDICT: COFFEE\nWHY: A perfect match!\nUNKNOWN: Pets.");
  assert.deepEqual([report.common, report.doubt, report.verdict, report.why, report.unknown], ["Both cook. Both run.", "", "coffee", "", "Pets."]);
});

test("a refusal, an empty answer or half a report is no report", () => {
  for (const text of ["I'm sorry, but I can't help with that.", "", "COMMON: Both cook.\nDOUBT: Kids.", "{\"common\": \"Both"]) {
    assert.equal(Report.parse(text).ok, false);
  }
});

test("topics can be separated by semicolons, commas or numbers", () => {
  for (const line of ["food; running; dogs", "food, running, and dogs", "1) food 2) running 3) dogs", "1. food 2. running 3. dogs"]) {
    assert.deepEqual(Report.parse(`TALK: ${line}`).talk, PARTS.talk, line);
  }
  assert.deepEqual(Report.parse("TALK: cooking, badly").talk, ["cooking, badly"]);
});

test("a verdict in other words is read only when it is clear", () => {
  for (const text of ["Worth a coffee", "Yes", "yes, definitely!", "☕ COFFEE", "I'd say COFFEE", "COFFEE. No red flags."]) {
    assert.equal(verdict(text), "coffee", text);
  }
  for (const text of ["No", "No.", "Not worth it", "Not worth a coffee", "It isn't worth a coffee", "PASS, no shared interests", "🙅 pass"]) {
    assert.equal(verdict(text), "pass", text);
  }
  for (const text of ["Yes and no", "Yes, but not worth a coffee", "Coffee? No", "Coffee, maybe", "Maybe coffee", "skip the coffee", "COFFEE & PASS", "They are lovely", "Not really worth a coffee", "8/10", "true"]) {
    assert.equal(verdict(text), "", text);
  }
});

test("prose with no labels has no verdict, whatever it says", () => {
  assert.equal(Report.parse("They'd get on well and I think a coffee is a lovely idea. Yes, go!").ok, false);
});

test("thinking that never ends, or JSON with no verdict, is not a report", () => {
  assert.equal(Report.parse("<think>VERDICT: COFFEE").ok, false);
  assert.equal(Report.parse('{"common": "Dinners", "verdict": true}').ok, false);
  assert.equal(Report.parse('{"verdict": "COFFEE or PASS"}').ok, false);
});

test("repeating the prompt's format or example is not a report, and an answer after it is", () => {
  assert.equal(Report.parse(REPORT_FORMAT).ok, false);
  assert.equal(Report.parse(REPORT_EXAMPLE).ok, false);
  assert.equal(Report.parse(`${REPORT_EXAMPLE}\n${COFFEE_REPORT}`).verdict, "coffee");
  assert.equal(Report.parse(`${REPORT_EXAMPLE}\n${COFFEE_REPORT}`).common, "Both like long dinners.");
});
