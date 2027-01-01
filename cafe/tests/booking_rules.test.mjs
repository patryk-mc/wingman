// Checks the booking rules, the page's own form and the first name in the assistant's
// confirmation dialog. Run: node --test "<site>/tests/*.test.mjs"
// Now is pinned to Wed, Nov 11, 2026 at 10:10.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CafeData } from "../js/cafe-data.js";
import { Calendar } from "../js/calendar.js";
import { NoBookings, SavedBookings } from "../js/saved-bookings.js";
import { TableBook } from "../js/table-book.js";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";

Calendar.fixedNow = {date: "2026-11-11", time: "10:10"};
const BASE = "http://localhost:8081";
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), `${BASE}/`);
const { AssistantMount } = await import("../site.js");
const { App } = await import("../js/app.js");

/**
 * Tests of the rules and of the page.
 */
class BookingRulesTest {
  static DATE = "2026-11-20";

  /**
   * Give a table book with no bookings.
   *
   * :return: The table book.
   */
  static fresh() {
    return new TableBook(new NoBookings());
  }

  /**
   * There are 22 times a day, and the menu gives a spend of about 8 per person.
   */
  static testFacts() {
    const times = TableBook.times();
    assert.equal(times.length, 22);
    assert.equal(times[0], "09:00");
    assert.equal(times.at(-1), "19:30");
    // Drinks: 16.20 / 5 = 3.24. Cakes: 13.60 / 3 = 4.53. Together 7.77.
    assert.equal(CafeData.typicalSpendPerPerson(), 8);
  }

  /**
   * The free times depend only on the date, and every bookable date has some free and
   * some taken.
   */
  static testAvailabilityIsDeterministic() {
    const days = new Set();
    for (let ahead = 1; ahead <= 60; ahead += 1) {
      const date = Calendar.addDays("2026-11-11", ahead);
      const free = BookingRulesTest.fresh().openTables(date).freeTimes;
      assert.deepEqual(BookingRulesTest.fresh().openTables(date).freeTimes, free);
      assert.ok(free.length > 0 && free.length < 22, `${date} has ${free.length} free times.`);
      days.add(free.join());
    }
    assert.ok(days.size > 50, "Most dates differ.");
  }

  /**
   * Every bookable day has a free table in the morning, the afternoon and the evening.
   */
  static testEveryPartOfTheDayHasATable() {
    for (let ahead = 1; ahead <= 60; ahead += 1) {
      const date = Calendar.addDays("2026-11-11", ahead);
      const free = BookingRulesTest.fresh().openTables(date).freeTimes;
      for (const [from, to] of [["10:00", "12:00"], ["14:00", "17:00"], ["18:00", "20:00"]]) {
        assert.ok(free.some((time) => time >= from && time < to), `${date} has nothing from ${from} to ${to}.`);
      }
    }
  }

  /**
   * At weekends the regulars have the first table of the morning and of the afternoon.
   */
  static testWeekendRegulars() {
    for (const time of CafeData.WEEKEND_REGULARS) {
      assert.equal(TableBook.takenByOthers("2026-11-21", time), true);
      assert.equal(TableBook.takenByOthers("2026-11-22", time), true);
    }
    const weekdays = [12, 13, 16, 17, 18, 19, 20].map((day) => `2026-11-${day}`);
    assert.ok(weekdays.some((date) => !TableBook.takenByOthers(date, "10:00")));
  }

  /**
   * Today and 60 days ahead are accepted. Yesterday, 61 days ahead and bad dates are not.
   */
  static testDates() {
    for (const date of ["2026-11-11", "2027-01-10"]) {
      assert.equal(TableBook.dateProblem(date), null);
    }
    for (const date of ["2026-11-10", "2027-01-11", "2026-11-31", "11/20/2026", "", undefined, 20261120]) {
      const refused = BookingRulesTest.fresh().openTables(date);
      assert.equal(refused.ok, false, `${date} was accepted.`);
      assert.ok(refused.reason);
    }
  }

  /**
   * Today lists no time that has passed.
   */
  static testTodayLeavesOutPastTimes() {
    for (const time of BookingRulesTest.fresh().openTables("2026-11-11").freeTimes) {
      assert.ok(time > "10:10", `${time} has passed.`);
    }
  }

  /**
   * Each rule of a booking refuses, and stores nothing.
   */
  static testRefusals() {
    const bookings = new SavedBookings();
    const book = new TableBook(bookings);
    const free = book.openTables(BookingRulesTest.DATE).freeTimes[0];
    const good = {date: BookingRulesTest.DATE, time: free, partySize: 2, firstName: "Ada"};
    const cases = [
      ["partySize", {partySize: 1}],
      ["partySize", {partySize: 3}],
      ["partySize", {partySize: "2"}],
      ["time", {time: "08:30"}],
      ["time", {time: "20:00"}],
      ["time", {time: "10:15"}],
      ["date", {date: "2026-11-10"}],
      ["firstName", {firstName: "   "}],
      ["firstName", {firstName: "a".repeat(31)}],
      ["firstName", {firstName: "Ada Lovelace"}],
      ["firstName", {firstName: "ada@example.com"}],
      ["firstName", {firstName: "5550100"}],
    ];
    for (const [field, change] of cases) {
      const result = book.book({...good, ...change});
      assert.equal(result.ok, false, JSON.stringify(change));
      assert.equal(result.field, field, JSON.stringify(change));
    }
    assert.deepEqual(bookings.all(), []);
    // The longest name and an accented one with spaces around it are fine.
    assert.equal(TableBook.nameProblem("a".repeat(30)), null);
    const booked = book.book({...good, firstName: "  Zoe\u0308 "});
    assert.equal(booked.booking.firstName, "Zo\u00eb");
    // The same table is then taken.
    assert.equal(book.book(good).field, "time");
  }

  /**
   * The page's form shows a refusal next to its field and clears it once it books.
   */
  static testPageForm() {
    const page = App.page;
    page.dateInput.value = "2026-11-10";
    page.dateInput.dispatch("change");
    assert.equal(page.errors.date.textContent, "That date is in the past.");
    page.dateInput.value = BookingRulesTest.DATE;
    page.dateInput.dispatch("change");
    assert.equal(page.errors.date.textContent, "");
    page.form.dispatch("submit");
    assert.equal(page.errors.time.textContent, "Choose a free time first.");
    const button = page.timeList.children.find((each) => !each.disabled);
    button.dispatch("click");
    assert.equal(button.getAttribute("aria-pressed"), "true");
    page.form.dispatch("submit");
    assert.match(page.errors.firstName.textContent, /1 to 30 letters/);
    assert.equal(page.bookings.all().length, 0);
    page.nameInput.value = "Ada";
    page.form.dispatch("submit");
    assert.equal(page.errors.firstName.textContent, "");
    assert.equal(page.bookings.all().length, 1);
    assert.match(page.confirmation.textContent, /JUN-[A-Z2-9]{4}/);
    assert.ok(!page.openTables(BookingRulesTest.DATE).freeTimes.includes(button.textContent));
  }

  /**
   * The assistant's dialog asks for the first name. A bad one keeps it open, declining
   * leaves the page's field alone, and a good one goes to the page's field.
   */
  static async testDialogAsksForTheName() {
    const page = App.page;
    page.nameInput.value = "";
    document.provide("#ns-input", [new StubElement("textarea")]);
    const item = {
      action: "book_table",
      origin: BASE,
      effect: "irreversible",
      arguments: {date: BookingRulesTest.DATE, time: page.openTables(BookingRulesTest.DATE).freeTimes[0]},
    };
    let answer = AssistantMount.review([item]);
    let dialog = document.body.children.at(-1);
    let [confirm, decline] = dialog.querySelectorAll("button");
    let name = dialog.querySelector("input");
    confirm.dispatch("click");
    assert.equal(dialog.open, true, "An empty name closed the dialog.");
    name.value = "Grace";
    decline.dispatch("click");
    assert.equal(await answer, false);
    assert.equal(page.nameInput.value, "");
    answer = AssistantMount.review([item]);
    dialog = document.body.children.at(-1);
    [confirm] = dialog.querySelectorAll("button");
    dialog.querySelector("input").value = "Grace";
    confirm.dispatch("click");
    assert.equal(await answer, true);
    assert.equal(page.nameInput.value, "Grace");
  }
}

test("the day has 22 times and the spend comes from the menu", BookingRulesTest.testFacts);
test("free times depend only on the date", BookingRulesTest.testAvailabilityIsDeterministic);
test("every part of every day has a free table", BookingRulesTest.testEveryPartOfTheDayHasATable);
test("at weekends the regulars have the first tables", BookingRulesTest.testWeekendRegulars);
test("dates from today to 60 days ahead are accepted", BookingRulesTest.testDates);
test("today leaves out past times", BookingRulesTest.testTodayLeavesOutPastTimes);
test("each booking rule refuses and stores nothing", BookingRulesTest.testRefusals);
test("the page's form shows refusals and books", BookingRulesTest.testPageForm);
test("the assistant's dialog asks for the first name", BookingRulesTest.testDialogAsksForTheName);
