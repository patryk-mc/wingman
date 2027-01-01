import assert from "node:assert/strict";
import test from "node:test";
import { CalendarFile } from "../js/calendar-file.js";

const MADE = new Date("2026-11-11T12:00:00Z");
const BOOKING = { reference: "JUN-7KQ2", name: "Maya", date: "2026-11-14", time: "15:00", venue: "Juniper Café", area: "Old town" };
const build = (change = {}) => CalendarFile.build({ ...BOOKING, ...change }, MADE);
/** The lines as a calendar reads them: unfolded. */
const linesOf = (text) => text.replaceAll("\r\n ", "").split("\r\n").slice(0, -1);

test("a booking becomes one event with the right fields", () => {
  assert.deepEqual(linesOf(build()), [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Wingman//First date//EN",
    "BEGIN:VEVENT",
    "UID:JUN-7KQ2@wingman",
    "DTSTAMP:20261111T120000Z",
    "DTSTART:20261114T150000",
    "DTEND:20261114T160000",
    "SUMMARY:First date with Maya",
    "LOCATION:Juniper Café\\, Old town",
    "DESCRIPTION:Booking reference: JUN-7KQ2\\nBooked with Wingman. The place is fictional\\, made for the demo.",
    "END:VEVENT",
    "END:VCALENDAR",
  ]);
});

test("a late date ends on the next day, also at the end of a year", () => {
  assert.match(build({ date: "2026-12-31", time: "23:30" }), /DTSTART:20261231T233000\r\nDTEND:20270101T003000\r\n/);
});

test("backslashes, commas, semicolons and line breaks are escaped", () => {
  assert.equal(CalendarFile.escape("a\\b,c;d\ne\r\nf\rg"), "a\\\\b\\,c\\;d\\ne\\nf\\ng");
  assert.equal(CalendarFile.escape("tab\tnull\u0000bell\u0007"), "tabnullbell");
});

test("every line ends with CRLF and none is longer than 75 bytes", () => {
  const text = build({ venue: "Café Ünïcode ☕😀 ".repeat(20) });
  assert.ok(text.endsWith("END:VCALENDAR\r\n"));
  assert.doesNotMatch(text.replaceAll("\r\n", ""), /[\r\n]/);
  for (const line of text.split("\r\n")) {
    assert.ok(new TextEncoder().encode(line).length <= 75, line);
  }
  // Folding splits no letter: unfolded, the words are whole again.
  assert.ok(linesOf(text).includes(`LOCATION:${"Café Ünïcode ☕😀 ".repeat(20)}\\, Old town`));
  assert.equal(CalendarFile.fold("x".repeat(75)), "x".repeat(75));
  assert.equal(CalendarFile.fold("x".repeat(76)), `${"x".repeat(75)}\r\n x`);
});

test("no name can add a line or a property", () => {
  const names = linesOf(build()).map((line) => line.split(":")[0]);
  for (const bad of ["Maya\r\nATTENDEE:mailto:x@evil.example", "Maya\nEND:VEVENT\nBEGIN:VALARM", "Maya\rURL:https://evil.example", "Maya\u2028X-A:1", "Maya\u0085X-A:1", "<img src=x onerror=alert(1)>", "\\", "\\n;,"]) {
    for (const field of ["name", "venue", "area", "reference"]) {
      const lines = linesOf(build({ [field]: bad }));
      assert.deepEqual(lines.map((line) => line.split(":")[0]), names, `${field}: ${bad}`);
    }
  }
  assert.ok(linesOf(build({ name: "<b>Maya</b>" })).includes("SUMMARY:First date with <b>Maya</b>"), "Markup is only text here.");
});
