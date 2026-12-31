import assert from "node:assert/strict";
import test from "node:test";
import { Report } from "../js/report.js";
import { COFFEE_REPORT } from "./helpers.mjs";

const verdict = (text) => Report.parse(`VERDICT: ${text}`).verdict;

test("parse reads a well-formed report", () => {
  assert.deepEqual(Report.parse(`${COFFEE_REPORT}\n`), {
    ok: true,
    common: "Both like long dinners.",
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
