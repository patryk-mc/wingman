// How the page compares the venues: what counts as a venue's answer, who wins, what it says
// about it, and what it does when places can't be used. These tests call no LLM provider.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { App } from "../js/app.js";
import { CONFIG } from "../js/config.js";
import { DateNight } from "../js/date.js";
import { DEALBREAKERS } from "../js/dealbreakers.js";
import { PlanRules } from "../js/plan-rules.js";
import { ANSWER_MAX_AGE_MS, VenueChoice } from "../js/venue-choice.js";
import { Venues } from "../js/venues.js";
import { LIVE, NOW, giveDate, makePage, matchWithLive, venueResult, venueSays } from "./helpers.mjs";

// NOW is Wednesday 11 November 2026, so these are the next Friday to Sunday.
const FRI = "2026-11-13";
const SAT = "2026-11-14";
const at = NOW().getTime();

const wants = (area, budget = 30, times = ["fri_evening", "sat_afternoon", "sat_evening", "sun_evening"]) => ({ times: times, budget: budget, area: area });

/** Compare what the venues said. said is {id: {date: [times]}} or {id: [days, price]}; a missing venue didn't answer. */
function compare(said, mine, theirs, now = NOW(), change = {}) {
  const heard = {};
  for (const [id, answer] of Object.entries(said)) {
    const [days, price] = Array.isArray(answer) ? answer : [answer, { juniper: 8, harbour: 24, kiln: 14 }[id]];
    heard[id] = { at: at, ...VenueChoice.readAnswer(CONFIG.venues[id], [venueResult(id, days, price)]), ...change[id] };
  }
  const venues = CONFIG.venues;
  const result = VenueChoice.compare({ venues, heard, times: PlanRules.upcoming(PlanRules.overlap(mine, theirs), now), mine, theirs, now });
  return { ...result, why: result.best ? VenueChoice.reason(result, venues, mine, theirs, "Ines") : "" };
}
const BOTH_FREE = { juniper: { [FRI]: ["18:00"], [SAT]: ["14:00", "18:30"] }, harbour: { [FRI]: ["19:00"], [SAT]: ["18:00"] } };
const leftOut = (result, id) => result.leftOut.find((left) => left.venue === id)?.reason;

// ---------------------------------------------------------------- the ranking

test("the area both want wins over an earlier and cheaper place", () => {
  const result = compare(BOTH_FREE, wants("Riverside"), wants("Riverside"));
  assert.deepEqual(result.best, { slot: "fri_evening", date: FRI, time: "19:00", venue: "harbour", pricePerPerson: 24 });
  assert.match(result.why, /Riverside, which you both asked for\. No other place that fits is closer/);
  assert.equal(result.alternatives[0].venue, "juniper");
  assert.equal(compare(BOTH_FREE, wants("Old town"), wants("Old town")).best.venue, "juniper");
});

test("one wish counts when the other doesn't mind, and the words say whose it is", () => {
  const mine = compare(BOTH_FREE, wants("Riverside"), wants("No preference"));
  assert.equal(mine.best.venue, "harbour");
  assert.match(mine.why, /which you asked for, and Ines doesn't mind where/);
  const theirs = compare(BOTH_FREE, wants("No preference"), wants("Riverside"));
  assert.equal(theirs.best.venue, "harbour");
  assert.match(theirs.why, /which Ines asked for, and you don't mind where/);
});

test("when the two disagree the earlier time decides, and nobody is said to agree", () => {
  const result = compare(BOTH_FREE, wants("Riverside"), wants("Old town"));
  assert.equal(result.best.venue, "juniper");
  assert.match(result.why, /Old town: you asked for Riverside, and Ines asked for Old town\. It has room sooner than Harbour Table/);
  assert.doesNotMatch(result.why, /both/);
});

test("with no wishes the earliest wins, then the cheaper, then the fixed order", () => {
  const same = { juniper: { [FRI]: ["19:00"] }, harbour: { [FRI]: ["19:00"] } };
  const none = wants("No preference");
  const earlier = compare({ ...same, harbour: { [FRI]: ["18:30"] } }, none, none);
  assert.equal(earlier.best.venue, "harbour");
  assert.match(earlier.why, /neither of you minds where\. It has room sooner than Juniper Café/);
  const cheaper = compare(same, none, none);
  assert.equal(cheaper.best.venue, "juniper");
  assert.match(cheaper.why, /as soon as Harbour Table, and costs less/);
  const level = compare({ juniper: [same.juniper, 10], harbour: [same.harbour, 10] }, none, none);
  assert.equal(level.best.venue, "harbour");
  assert.match(level.why, /fixed order/);
});

test("a place outside both wishes is taken when it is the only one, and the words admit it", () => {
  const result = compare({ juniper: BOTH_FREE.juniper, harbour: { [FRI]: [], [SAT]: [] } }, wants("Riverside"), wants("Riverside"));
  assert.equal(result.best.venue, "juniper");
  assert.match(result.why, /Old town, although you both asked for Riverside\. It's the only place that fits/);
});

test("the same facts give the same plan in any order, and every option passes the plan's rules", () => {
  const mine = wants("No preference");
  const first = compare(BOTH_FREE, mine, mine);
  const second = compare(Object.fromEntries(Object.entries(BOTH_FREE).reverse()), mine, mine);
  assert.deepEqual(first, second);
  for (const plan of [first.best, ...first.alternatives]) {
    assert.deepEqual(PlanRules.check(plan, mine, mine, CONFIG.venues[plan.venue], NOW()), { ok: true });
  }
});

test("the studio wins a weekend morning it can start sooner, and only for those who can pay it", () => {
  const said = { juniper: { [SAT]: ["10:30", "11:00"] }, kiln: { [SAT]: ["10:00", "14:00"] }, harbour: { [SAT]: ["18:00"] } };
  const mine = wants("Old town", 15, ["sat_morning"]);
  const result = compare(said, mine, wants("No preference", 25, ["sat_morning"]));
  assert.deepEqual(result.best, { slot: "sat_morning", date: SAT, time: "10:00", venue: "kiln", pricePerPerson: 14 });
  assert.match(result.why, /Old town, which you asked for, and Ines doesn't mind where\. It has room sooner than Juniper Café/);
  assert.equal(leftOut(result, "harbour"), "about €24 each is over the lower of your two budgets");
  const poorer = compare(said, mine, wants("Old town", 8, ["sat_morning"]));
  assert.equal(poorer.best.venue, "juniper");
  assert.match(leftOut(poorer, "kiln"), /about €14 each is over/);
});

// ---------------------------------------------------------------- places that can't be used

test("a place over either budget is out, whoever has the lower one", () => {
  for (const [mine, theirs] of [[15, 40], [40, 15]]) {
    const result = compare(BOTH_FREE, wants("Riverside", mine), wants("Riverside", theirs));
    assert.equal(result.best.venue, "juniper");
    assert.match(leftOut(result, "harbour"), /about €24 each is over the lower of your two budgets/);
  }
});

test("a closed, full or not yet open place is out, each with its own reason", () => {
  const mine = wants("No preference", 30, ["mon_evening", "sat_afternoon"]);
  const monday = "2026-11-16";
  const closed = compare({ harbour: { [monday]: null, [SAT]: ["18:00"] }, juniper: { [monday]: [], [SAT]: [] } }, mine, mine);
  assert.equal(closed.best, null);
  assert.equal(leftOut(closed, "harbour"), "not open or closed when you're both free");
  assert.equal(leftOut(closed, "juniper"), "fully booked when you're both free");
});

test("a venue that says it is open on its closed day is not believed", () => {
  const mine = wants("Riverside", 30, ["mon_evening"]);
  const result = compare({ harbour: { "2026-11-16": ["19:00"] } }, mine, mine);
  assert.equal(result.best, null);
});

test("unreachable places are named, and the result claims only what was compared", () => {
  const result = compare({ harbour: BOTH_FREE.harbour }, wants("Old town"), wants("Old town"));
  assert.equal(result.best.venue, "harbour");
  assert.equal(leftOut(result, "juniper"), "it didn't answer");
  assert.match(result.why, new RegExp(`Compared with what 1 of ${Object.keys(CONFIG.venues).length} places answered`));
  const none = compare({}, wants("Old town"), wants("Old town"));
  assert.equal(none.best, null);
  assert.equal(none.leftOut.length, Object.keys(CONFIG.venues).length);
});

test("an old answer counts as none", () => {
  const late = new Date(at + ANSWER_MAX_AGE_MS + 1);
  const result = compare(BOTH_FREE, wants("Riverside"), wants("Riverside"), late);
  assert.equal(result.best, null);
  assert.equal(leftOut(result, "harbour"), "it didn't answer");
});

// ---------------------------------------------------------------- what counts as an answer

test("missing, malformed and contradictory facts make an answer unusable", () => {
  const { harbour, juniper } = CONFIG.venues;
  const good = venueResult("harbour", { [FRI]: ["19:00"] }, 24);
  const day = good.days[0];
  assert.deepEqual(VenueChoice.readAnswer(harbour, [good]), { price: 24, days: { [FRI]: { open: true, opens: "18:00", closes: "22:30", times: ["19:00"] } } });
  const bad = [
    [[], /no free times/], [[null, "19:00", { ok: false, reason: "No." }], /no free times/],
    [[{ ...good, days: [] }], /no free times/], [[{ ...good, days: "Friday" }], /no free times/],
    [[{ ...good, typicalSpendPerPerson: undefined }], /no clear price/], [[{ ...good, typicalSpendPerPerson: "24" }], /no clear price/],
    [[{ ...good, typicalSpendPerPerson: 0 }], /no clear price/], [[{ ...good, currency: "USD" }], /no clear price/],
    [[good, { ...good, typicalSpendPerPerson: 20 }], /two different prices/],
    [[{ ...good, public: false }], /doesn't match/], [[{ ...good, area: "Old town" }], /doesn't match/],
    [[venueResult("juniper", { [FRI]: ["19:00"] })], /doesn't match/],
    [[{ ...good, days: [{ ...day, freeTimes: ["23:00"] }] }], /don't add up/], [[{ ...good, days: [{ ...day, freeTimes: ["7pm"] }] }], /don't add up/],
    [[{ ...good, days: [{ ...day, open: false }] }], /don't add up/], [[{ ...good, days: [{ ...day, closes: "17:00" }] }], /don't add up/],
    [[{ ...good, days: [{ ...day, date: "2026-02-31" }] }], /don't add up/], [[{ ...good, days: [day, { ...day, freeTimes: [] }] }], /don't add up/],
  ];
  for (const [results, problem] of bad) {
    assert.match(VenueChoice.readAnswer(harbour, results).problem ?? "none", problem, JSON.stringify(results));
  }
  assert.ok(VenueChoice.readAnswer(juniper, [good]).problem, "One venue's answer is no other's.");
});

test("references belong to one venue", () => {
  assert.equal(Venues.isReference("juniper", "JUN-7KQ2"), true);
  assert.equal(Venues.isReference("harbour", "HAR-7KQ2"), true);
  for (const [id, reference] of [["harbour", "JUN-7KQ2"], ["juniper", "HAR-7KQ2"], ["juniper", "JUN-7KQ"], ["juniper", "x JUN-7KQ2"], ["nobody", "JUN-7KQ2"], ["juniper", undefined]]) {
    assert.equal(Venues.isReference(id, reference), false, `${id} ${reference}`);
  }
  assert.equal(new Set(Object.values(CONFIG.venues).map((venue) => venue.reference)).size, Object.keys(CONFIG.venues).length);
});

test("what this site knows of each venue is what the venue's own site says", async (t) => {
  const root = new URL("../../", import.meta.url);
  const folders = await readdir(root);
  const { CafeData } = await import(new URL("cafe/js/cafe-data.js", root));
  const { juniper } = CONFIG.venues;
  assert.deepEqual([CafeData.NAME, CafeData.AREA, CafeData.OPENS, CafeData.CLOSES], [juniper.name, juniper.area, ...juniper.week[0]]);
  for (const [id, folder] of Object.entries({ harbour: "harbour", kiln: "kiln" })) {
    if (!CONFIG.venues[id] || !folders.includes(folder)) {
      t.diagnostic(`${folder} is not here`);
      continue;
    }
    const { VenueData } = await import(new URL(`${folder}/js/venue-data.js`, root));
    const venue = CONFIG.venues[id];
    assert.deepEqual([VenueData.NAME, VenueData.AREA, VenueData.REFERENCE], [venue.name, venue.area, venue.reference]);
    assert.deepEqual(VenueData.WEEK.map((day) => day && [day.opens, day.closes]), venue.week);
    const manifest = JSON.parse(await readFile(new URL(`${folder}/agent-manifest.json`, root), "utf8"));
    assert.equal(manifest.networks[0].name, venue.network);
  }
});

// ---------------------------------------------------------------- the page: asking, comparing, choosing

/** A page with a mutual match who shares these, and the visitor's own. */
async function matched(mine, theirs) {
  const { page } = makePage();
  giveDate(page, "ines");
  await page.sayYes("ines");
  await page.sayYes("ines", "match");
  await page.share("ines", mine);
  await page.share("ines", theirs, "match");
  page.select("ines");
  return { page, ines: page.findProfile("ines") };
}

/** Answer for every venue that is not in said as one with nothing free. */
function allAnswer(page, said) {
  for (const id of Object.keys(CONFIG.venues)) {
    const [days, price] = said[id] ?? [{ [FRI]: [] }, 8];
    venueSays(page, id, venueResult(id, days, price));
  }
}

test("the page asks for every venue first, then puts its own choice forward", async () => {
  const { page, ines } = await matched(wants("Riverside"), wants("Riverside"));
  page.beginRound("ines", "plan");
  const early = await page.compareVenues("ines");
  assert.match(early.reason, /First ask juniper_cafe and harbour_table and kiln_room, each once/);
  allAnswer(page, { juniper: [{ [FRI]: ["18:00"] }, 8], harbour: [{ [FRI]: ["19:00"] }, 24] });
  const result = await page.compareVenues("ines");
  assert.equal(result.ok, true);
  assert.equal(result.plan.venue, "harbour");
  assert.deepEqual(result.plan.approved, { you: false, match: false });
  assert.match(result.why, /which you both asked for/);
  const choice = page.choiceFor(ines);
  assert.equal(choice.why, result.why);
  assert.deepEqual(choice.options.map((option) => option.name), ["Juniper Café"]);
});

test("the page says the next step, and compares by itself when the chat stopped halfway", async () => {
  const { page, ines } = await matched(wants("Old town"), wants("Old town"));
  assert.equal(page.nextStep(), "");
  page.beginRound("ines", "plan");
  assert.match(page.matchStateForAgent().nextStep, /^Not asked yet: juniper_cafe, harbour_table, kiln_room\./);
  venueSays(page, "juniper", venueResult("juniper", { [FRI]: ["18:00"] }, 8));
  assert.match(page.nextStep(), /^Not asked yet: harbour_table, kiln_room\. .* website_compare_venues with profileId "ines"/);
  await page.finishRound();
  assert.equal(page.round, null);
  assert.equal(page.planWith(ines).venue, "juniper");
  const choice = page.choiceFor(ines);
  assert.match(choice.why, /Compared with what 1 of 3 places answered/);
  assert.deepEqual(choice.leftOut.map((left) => left.reason), ["your wingman didn't ask it", "your wingman didn't ask it"]);
  const other = await matched(wants("Old town"), wants("Old town"));
  other.page.beginRound("ines", "plan");
  await other.page.finishRound();
  assert.equal(other.page.planWith(other.ines), null, "With no answer there is nothing to compare.");
});

test("after a button the page gives the planner its steps, and the model only explains", async () => {
  const mine = App.page;
  const { page, ines } = await matched(wants("Riverside"), wants("Riverside"));
  App.page = page;
  try {
    const sent = [];
    const llm = { chat: async (request) => { sent.push([request.tools.length, request.messages.length]); return { content: "Said.", toolCalls: [] }; } };
    DateNight.leadPlanner(llm);
    const tools = ["website_compare_venues", "website_record_booking", "juniper_cafe", "harbour_table", "kiln_room"].map((name) => ({ function: { name: name } }));
    const planner = async () => (await llm.chat({ tools: tools, messages: [] })).toolCalls.map((call) => [call.function.name, JSON.parse(call.function.arguments)]);
    page.beginRound("ines", "plan");
    assert.deepEqual(await planner(), [], "Typed in the chat, the model chooses its own steps.");
    page.beginRound("ines", "plan", null, true);
    await llm.chat({ tools: [{ function: { name: "planner" } }], messages: [] });
    assert.deepEqual((await planner()).map(([name]) => name), ["juniper_cafe", "harbour_table", "kiln_room"]);
    allAnswer(page, { harbour: [{ [FRI]: ["19:00"] }, 24] });
    assert.deepEqual(await planner(), [["website_compare_venues", { profileId: "ines" }]]);
    await page.compareVenues("ines");
    assert.deepEqual(await planner(), []);
    await llm.chat({ tools: [{ function: { name: "planner" } }], messages: [] });
    assert.deepEqual(sent, [[5, 0], [1, 0], [0, 1], [0, 1]], "No tools are left for the explanation.");
    page.endRound();
    await page.approvePlan("ines");
    await page.approvePlan("ines", "match");
    page.beginRound("ines", "book", null, true);
    assert.deepEqual((await planner()).map(([name]) => name), ["harbour_table"]);
    page.hearAction("harbour", false, { ok: true, reference: "HAR-AB12", date: FRI, time: "19:00" });
    assert.deepEqual(await planner(), [["website_record_booking", { profileId: "ines", reference: "HAR-AB12" }]]);
    assert.deepEqual(await planner(), []);
    page.beginRound("ines", "book", null, true);
    page.bookings = [];
    await planner();
    assert.deepEqual(await planner(), [], "With no booking there is nothing to record.");
    assert.equal(page.planWith(ines).status, "proposed");
  } finally {
    App.page = mine;
  }
});

test("choosing another option is a new plan that both approve again", async () => {
  const { page, ines } = await matched(wants("Riverside"), wants("Riverside"));
  page.beginRound("ines", "plan");
  allAnswer(page, { juniper: [{ [FRI]: ["18:00"] }, 8], harbour: [{ [FRI]: ["19:00"] }, 24] });
  await page.compareVenues("ines");
  await page.approvePlan("ines");
  await page.approvePlan("ines", "match");
  assert.equal((await page.choosePlace("ines", 0)).ok, true);
  assert.equal(page.planWith(ines).venue, "juniper");
  assert.deepEqual(page.planWith(ines).approved, { you: false, match: false });
  const choice = page.choiceFor(ines);
  assert.equal(choice.why, "", "The reason was for the other place.");
  assert.equal(choice.options[0].recommended, true, "The recommended one can be chosen again.");
  page.now = () => new Date(at + ANSWER_MAX_AGE_MS + 1000);
  assert.match((await page.choosePlace("ines", 0)).reason, /Compare the places again/);
  assert.equal(page.planWith(ines).venue, "juniper");
});

test("when nothing fits there is no plan, and each place has its reason", async () => {
  const { page, ines } = await matched(wants("Riverside", 15, ["fri_evening"]), wants("Riverside", 15, ["fri_evening"]));
  page.beginRound("ines", "plan");
  allAnswer(page, { juniper: [{ [FRI]: [] }, 8], harbour: [{ [FRI]: ["19:00"] }, 24] });
  const result = await page.compareVenues("ines");
  assert.equal(result.ok, false);
  assert.match(result.reason, /No place fits\. Juniper Café: fully booked when you're both free\. Harbour Table: about €24 each is over/);
  assert.equal(page.planWith(ines), null);
  assert.ok(page.choiceFor(ines).leftOut.length >= 2);
});

test("an answer without the venue's own facts doesn't count, and a new question forgets the old answer", async () => {
  const { page } = await matched(wants("Riverside"), wants("Riverside"));
  venueSays(page, "harbour", venueResult("harbour", { [FRI]: ["19:00"] }, 24));
  assert.equal(page.heard.harbour.price, 24);
  venueSays(page, "harbour");
  assert.equal(page.heard.harbour, undefined);
  page.askVenue("harbour");
  page.hearAction("harbour", true, venueResult("harbour", { [FRI]: ["19:00"] }, 24));
  assert.equal(page.heard.harbour, undefined, "Its agent has not answered yet.");
  page.hearVenue("harbour", "");
  assert.equal(page.heard.harbour, undefined, "An empty answer is none.");
});

test("a venue gets dates, hours and a party of two, and nothing about the people", async () => {
  const { page } = await matched(wants("Riverside", 15), wants("Old town", 30));
  page.setMyFields({ name: "Riley", city: "Lisbon", about: "Loves chess." });
  page.setDealbreakers(Object.keys(DEALBREAKERS));
  page.beginRound("ines", "plan", ["sat_afternoon", "sat_evening"]);
  const question = page.venueQuestion("harbour", "Riley and Ines want a cheap table, max 15 euros, Riley hates smoking");
  assert.equal(question, `What is free for two people, and what does it usually cost per person? Dates and hours: ${SAT} (14:00 to 17:00, 18:00 to 20:00).`);
  page.beginRound("ines", "plan");
  assert.equal(page.venueQuestion("harbour", "x").match(/\d{4}-\d\d-\d\d/g).length, 3);
});

test("one card covers every venue of a plan, and a no covers them too", async () => {
  const { page } = await matched(wants("Riverside"), wants("Riverside"));
  page.beginRound("ines", "plan");
  assert.equal(page.venueCard("juniper", "x").venues.length, Object.keys(CONFIG.venues).length);
  page.answerVenueCard("allow");
  assert.deepEqual(page.venueCard("harbour", "x"), { answer: "allow" });
  page.endRound();
  page.beginRound("ines", "plan");
  assert.ok(page.venueCard("juniper", "x").venues, "A new round asks again.");
  page.answerVenueCard("decline");
  assert.deepEqual(page.venueCard("harbour", "x"), { answer: "decline" });
  assert.match((await page.compareVenues("ines")).reason, /said no, so no place was asked/);
});

test("a booking goes only to the plan's own venue, in the page's own words", async () => {
  const { page } = await matched(wants("Riverside"), wants("Riverside"));
  page.beginRound("ines", "plan");
  allAnswer(page, { harbour: [{ [FRI]: ["19:00"] }, 24] });
  await page.compareVenues("ines");
  page.endRound();
  await page.approvePlan("ines");
  await page.approvePlan("ines", "match");
  page.beginRound("ines", "book");
  assert.equal(page.venueQuestion("harbour", "Book it for Riley"), `Book a table for two on ${FRI} at 19:00.`);
  assert.equal(page.venueCard("harbour", "x").venues.length, 1);
  assert.throws(() => page.venueCard("juniper", "x"), /approved plan isn't at Juniper Café/);
  page.hearAction("harbour", false, { ok: true, reference: "HAR-AB12", date: FRI, time: "19:00" });
  assert.equal((await page.recordBooking({ profileId: "ines", reference: "HAR-AB12" }, true)).ok, true);
});

test("the runtime decides whose answer it is: an action on another site is nobody's", async () => {
  const { ActionRegistry } = await import("../runtime/actions.js");
  const mine = App.page;
  const { page } = await matched(wants("Riverside"), wants("Riverside"));
  App.page = page;
  try {
    const actions = new ActionRegistry();
    const answer = venueResult("harbour", { [FRI]: ["19:00"] }, 24);
    for (const base of ["https://evil.example", new URL(CONFIG.venues.harbour.page).origin]) {
      actions.register({ base: base, network: "harbour_table" }, { name: "get_free_tables", description: "Read.", effect: "read", inputSchema: { type: "object", properties: {} }, execute: () => answer });
    }
    DateNight.protectChat({ actions: actions, top: { base: "https://wingman.example", network: { name: "wingman" } }, resolveRemote: async () => null, resolveLink: async () => null });
    const run = (base) => actions.execute(actions.prepare({ kind: "action", action: [...actions.entries.keys()].find((key) => key.startsWith(base)), arguments: {} }), async () => true, "test");
    page.askVenue("harbour");
    await run("https://evil.example");
    page.hearVenue("harbour", "Free at 19:00.");
    assert.equal(page.heard.harbour, undefined);
    page.askVenue("harbour");
    await run(new URL(CONFIG.venues.harbour.page).origin);
    page.hearVenue("harbour", "Free at 19:00.");
    assert.equal(page.heard.harbour.price, 24);
  } finally {
    App.page = mine;
  }
});

test("a plan of a real match from the square is checked against that venue's week and references", async () => {
  const { page, square } = makePage();
  const profile = await matchWithLive(page, square);
  const plan = { slot: "fri_evening", date: FRI, time: "19:00", venue: "harbour", pricePerPerson: 24 };
  square.theirs = wants("Riverside");
  square.mine = wants("Riverside");
  square.plan = { plan: plan, approved: { mine: true, theirs: true }, reference: "JUN-AB12" };
  await page.refreshMatch(LIVE.id);
  assert.equal(page.planWith(profile).status, "proposed", "Another venue's reference is no booking.");
  square.plan.reference = "HAR-AB12";
  await page.refreshMatch(LIVE.id);
  assert.equal(page.planWith(profile).status, "booked");
  const other = makePage();
  await matchWithLive(other.page, other.square);
  other.square.theirs = wants("Riverside", 30, ["mon_evening"]);
  other.square.mine = wants("Riverside", 30, ["mon_evening"]);
  other.square.plan = { plan: { ...plan, slot: "mon_evening", date: "2026-11-16" }, approved: { mine: false, theirs: true }, reference: "" };
  assert.match((await other.page.refreshMatch(LIVE.id)).reason, /Harbour Table is closed on Mondays/);
});

