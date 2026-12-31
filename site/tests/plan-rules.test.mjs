import assert from "node:assert/strict";
import test from "node:test";
import { PlanRules, TIME_SLOTS } from "../js/plan-rules.js";
import { NOW } from "./helpers.mjs";

const MINE = { times: ["sat_afternoon", "wed_evening"], budget: 12, area: "Riverside" };
const THEIRS = { times: ["sat_afternoon", "sun_morning"], budget: 15, area: "Old town" };
const VENUE = { name: "Juniper Café", public: true, area: "Old town", opens: "09:00", closes: "20:00" };
const PLAN = { slot: "sat_afternoon", date: "2026-11-14", time: "15:00", venue: "juniper", pricePerPerson: 9 };
const check = (change = {}, venue = VENUE, mine = MINE, theirs = THEIRS) => PlanRules.check({ ...PLAN, ...change }, mine, theirs, venue, NOW());
const refused = (result, pattern) => {
  assert.equal(result.ok, false);
  assert.match(result.reason, pattern);
};

test("cleanShared keeps known times once, a whole budget and a known area", () => {
  assert.deepEqual(PlanRules.cleanShared({ times: ["sat_morning", "never", "sat_morning"], budget: "12.6", area: "Riverside", phone: "1" }), { times: ["sat_morning"], budget: 13, area: "Riverside" });
  assert.deepEqual(PlanRules.cleanShared({ times: "sat_morning", budget: -5, area: "My house" }), { times: [], budget: 0, area: "No preference" });
  assert.equal(PlanRules.cleanShared({ budget: 9999 }).budget, 200);
  assert.deepEqual(PlanRules.cleanShared(null), { times: [], budget: 0, area: "No preference" });
});

test("cleanShared drops a time that is not a string", () => {
  assert.deepEqual(PlanRules.cleanShared({ times: [["sat_morning"]] }).times, []);
  assert.deepEqual(PlanRules.cleanShared({ budget: [12], area: ["Riverside"] }), { times: [], budget: 0, area: "No preference" });
});

test("overlap gives the shared slots in the fixed order", () => {
  assert.deepEqual(PlanRules.overlap({ times: ["fri_evening", "sun_morning", "sat_morning"] }, { times: ["sat_morning", "fri_evening"] }), ["sat_morning", "fri_evening"]);
  assert.deepEqual(PlanRules.overlap({ times: ["sat_morning"] }, { times: ["sun_morning"] }), []);
});

test("nextDate is the right weekday, 1 to 7 days ahead, from any day", () => {
  // Two weeks over a year end, early and late in the day.
  for (let day = 25; day < 39; day += 1) {
    for (const hour of [0, 12, 23]) {
      const today = new Date(2026, 11, day, hour, 30);
      const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
      for (const [id, slot] of Object.entries(TIME_SLOTS)) {
        const text = PlanRules.nextDate(id, today);
        assert.match(text, /^\d{4}-\d\d-\d\d$/);
        const date = new Date(`${text}T00:00:00Z`);
        const ahead = (date.getTime() - start) / 86_400_000;
        assert.equal(date.getUTCDay(), slot.day, `${id} from ${today}`);
        assert.ok(ahead >= 1 && ahead <= 7, `${id} from ${today} is ${ahead} days ahead`);
      }
    }
  }
});

test("check accepts a good plan, at each limit", () => {
  assert.deepEqual(check(), { ok: true });
  assert.deepEqual(check({ time: "14:00", pricePerPerson: 12 }), { ok: true });
  assert.deepEqual(check({ time: "16:59", pricePerPerson: 0 }), { ok: true });
});

test("check refuses an unknown slot or no plan", () => {
  refused(check({ slot: "mon_morning" }), /time slots/);
  refused(PlanRules.check(null, MINE, THEIRS, VENUE), /time slots/);
});

test("check refuses a slot only one person has", () => {
  refused(check({ slot: "wed_evening", date: "2026-11-18", time: "18:30" }), /doesn't suit both/);
  refused(check({ slot: "sun_morning", date: "2026-11-15", time: "10:30" }), /doesn't suit both/);
});

test("check refuses the wrong weekday or a date that is not one", () => {
  for (const date of ["2026-11-15", "14 November", "2026-13-45", undefined]) {
    refused(check({ date: date }), /must be a Saturday/);
  }
});

test("check refuses a date that has passed or is over 14 days ahead", () => {
  // NOW is Wednesday 11 November 2026.
  refused(check({ date: "2026-11-07" }), /has passed/);
  refused(check({ date: "2026-11-28" }), /next 14 days/);
  const wednesday = { times: ["wed_evening"], budget: 12, area: "Old town" };
  const on = (date) => check({ slot: "wed_evening", time: "18:30", date: date }, VENUE, wednesday, wednesday);
  assert.deepEqual(on("2026-11-11"), { ok: true });
  assert.deepEqual(on("2026-11-25"), { ok: true });
  refused(on("2026-12-02"), /next 14 days/);
});

test("check counts from the real date when none is given", () => {
  const date = PlanRules.nextDate("sat_afternoon");
  assert.deepEqual(PlanRules.check({ ...PLAN, date: date }, MINE, THEIRS, VENUE), { ok: true });
  refused(PlanRules.check({ ...PLAN, date: "2020-01-04" }, MINE, THEIRS, VENUE), /has passed/);
});

test("check refuses a time outside the slot", () => {
  for (const time of ["13:59", "17:00", "3pm", undefined]) {
    refused(check({ time: time }), /between 14:00 and 17:00/);
  }
});

test("check refuses a time that does not exist", () => {
  refused(check({ time: "15:75" }), /time/i);
  assert.equal(PlanRules.timeWithin("24:30", "18:00", "26:00"), false);
});

test("check refuses a venue that is not public, or none", () => {
  refused(check({}, { ...VENUE, public: false }), /public place/);
  refused(check({}, { ...VENUE, public: "true" }), /public place/);
  refused(check({}, null), /public place/);
});

test("check refuses a time outside opening hours", () => {
  refused(check({}, { ...VENUE, opens: "16:00" }), /not open/);
  refused(check({}, { ...VENUE, closes: "15:00" }), /not open/);
});

test("check refuses a missing or negative price", () => {
  for (const price of [undefined, "cheap", NaN, -1]) {
    refused(check({ pricePerPerson: price }), /price per person is missing/);
  }
});

test("check refuses an empty price", () => {
  for (const price of [null, "", " ", true, [9]]) {
    refused(check({ pricePerPerson: price }), /price per person is missing/);
  }
});

test("check refuses a price over the lower budget, whoever has it", () => {
  refused(check({ pricePerPerson: 12.5 }), /lower of the two budgets \(12\)/);
  refused(check({ pricePerPerson: 13 }, VENUE, { ...MINE, budget: 50 }, { ...THEIRS, budget: 12 }), /\(12\)/);
});

// ---------------------------------------------------------------- what a small model wrote

const VENUES = { juniper: { ...VENUE, id: "juniper", page: "https://cafe.example/" } };

test("readTime reads the usual ways to write one time, and nothing else", () => {
  const good = { "15:00": "15:00", "15:00:00": "15:00", "9:30": "09:30", "3pm": "15:00", "3:15 PM": "15:15", "12 am": "00:00", "12:30 p.m.": "12:30", " 15:00 ": "15:00" };
  for (const [given, time] of Object.entries(good)) {
    assert.equal(PlanRules.readTime(given), time, given);
  }
  for (const bad of ["", "3", "afternoon", "25:00", "15:60", "13pm", "15:00-16:00", "15:00 or 16:00", 15, null, undefined]) {
    assert.equal(PlanRules.readTime(bad), "", String(bad));
  }
});

test("readPrice reads one amount in euros, and never picks from a range or another currency", () => {
  for (const [given, price] of [[8, 8], ["8", 8], ["€8", 8], ["8 EUR", 8], ["8,50 €", 8.5], ["8 euros per person", 8], [0, 0], [-3, -3]]) {
    assert.equal(PlanRules.readPrice(given), price, String(given));
  }
  for (const bad of ["", "8-12", "$8", "about 8", "free", "-3", NaN, Infinity, null, undefined, [8]]) {
    assert.equal(PlanRules.readPrice(bad), null, String(bad));
  }
});

test("readVenue finds a venue by id, name or its own site only", () => {
  for (const given of ["juniper", " Juniper ", "Juniper Café", "juniper cafe", "Juniper Café (fictional)", "https://cafe.example/juniper_cafe"]) {
    assert.equal(PlanRules.readVenue(given, VENUES), VENUES.juniper, given);
  }
  for (const bad of ["", "my flat", "juniper's flat", "https://cafe.example.evil.example/", "http://cafe.example/", "constructor", null, { id: "juniper" }]) {
    assert.equal(PlanRules.readVenue(bad, VENUES), null, String(bad));
  }
});

test("readSlot takes an id or a label, and fills a missing one only from the shared slots", () => {
  const both = ["sat_afternoon"];
  assert.equal(PlanRules.readSlot("sat_afternoon", both, PLAN.date, PLAN.time), "sat_afternoon");
  assert.equal(PlanRules.readSlot(TIME_SLOTS.sat_afternoon.label, both, PLAN.date, PLAN.time), "sat_afternoon");
  assert.equal(PlanRules.readSlot(undefined, both, PLAN.date, PLAN.time), "sat_afternoon");
  assert.equal(PlanRules.readSlot(undefined, ["sun_morning"], PLAN.date, PLAN.time), "", "Not a slot both chose.");
  assert.equal(PlanRules.readSlot(undefined, both, PLAN.date, "09:00"), "", "Outside the slot.");
  assert.equal(PlanRules.readSlot("whenever", both, PLAN.date, PLAN.time), "");
});
