// Checks what this café shares with other agent sites through its action bridge
// (bridge/): two reads for every site, and a booking for the listed origins that keeps
// the visitor's first name in the café's own window.
// Now is pinned to Wed, Nov 11, 2026 at 10:10. These tests call no LLM provider.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { Calendar } from "../js/calendar.js";
import { TableBook } from "../js/table-book.js";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";

Calendar.fixedNow = {date: "2026-11-11", time: "10:10"};
const MANIFEST = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const PAGE_HTML = await readFile(new URL("../index.html", import.meta.url), "utf8");
// The bridge must load with no page, so import it before there is a document.
const bridge = await import("../bridge/bridge-actions.js");
const { BookingWindow } = await import("../bridge/booking-window.js");
globalThis.document = StubDocument.fromHtml(PAGE_HTML, "http://localhost:8081/");
const site = await import("../site-actions.js");

/**
 * A localStorage stand-in, so each booking window sees what an earlier one saved.
 */
class StubStorage {
  /**
   * Start empty.
   */
  constructor() {
    this.items = new Map();
  }

  /**
   * Read an item.
   *
   * :param key: The key.
   * :return: The value, or null.
   */
  getItem(key) {
    return this.items.has(key) ? this.items.get(key) : null;
  }

  /**
   * Store an item.
   *
   * :param key: The key.
   * :param value: The value.
   */
  setItem(key, value) {
    this.items.set(key, String(value));
  }
}

/**
 * Tests of the shared actions.
 */
class BridgeActionsTest {
  static DATE = "2026-11-20";
  static CALLER = {callerOrigin: "https://wingman-date.trywingman.workers.dev"};

  /**
   * Register a module's actions with the runtime's own registry, which checks them.
   *
   * :param module: The module with registerActions.
   * :return: A map of name to registry entry.
   */
  static entries(module) {
    const registry = new ActionRegistry();
    module.registerActions({
      register: registry.register.bind(registry, {base: "http://localhost:8081", network: "juniper_cafe"}),
    });
    const byName = new Map();
    for (const entry of registry.entries.values()) {
      byName.set(entry.name, entry);
    }
    return byName;
  }

  /**
   * Give the page a new, empty booking window.
   */
  static newWindow() {
    globalThis.document = new StubDocument();
    document.head = new StubElement("head");
    globalThis.localStorage ??= new StubStorage();
  }

  /**
   * Find the window's button with this label.
   *
   * :param label: The label.
   * :return: The button.
   */
  static button(label) {
    return document.body.querySelectorAll("button").find((each) => each.textContent === label);
  }

  /**
   * Collect all text in the window.
   *
   * :param element: The element to read.
   * :return: The text.
   */
  static text(element) {
    const parts = [element.textContent];
    for (const child of element.children) {
      parts.push(BridgeActionsTest.text(child));
    }
    return parts.join(" ");
  }

  /**
   * The bridge shares these three actions, agents may call each, and each takes the input
   * of the page's action of the same name.
   */
  static testNamesAndInputs() {
    const shared = BridgeActionsTest.entries(bridge);
    const page = BridgeActionsTest.entries(site);
    assert.deepEqual([...shared.keys()], ["get_cafe_info", "get_open_tables", "book_table"]);
    assert.deepEqual(MANIFEST.actions.agentTools, [...shared.keys()]);
    for (const [name, entry] of shared) {
      assert.equal(entry.availability, "bridge");
      assert.deepEqual(entry.inputSchema, page.get(name).inputSchema, `${name} takes other input than the page's.`);
    }
  }

  /**
   * The reads are for every site. The booking is for the exact origins only.
   */
  static testCallers() {
    const shared = BridgeActionsTest.entries(bridge);
    for (const name of ["get_cafe_info", "get_open_tables"]) {
      assert.equal(shared.get(name).effect, "read");
      assert.deepEqual(shared.get(name).callerOrigins, ["*"]);
    }
    const booking = shared.get("book_table");
    assert.equal(booking.effect, "irreversible");
    assert.equal(booking.confirmsInWindow, true);
    assert.deepEqual(booking.callerOrigins, ["https://wingman-date.trywingman.workers.dev", "http://127.0.0.1:8080"]);
    assert.ok(booking.description.includes("never ask for a name"));
  }

  /**
   * The café's facts match the page's action and hold what callers rely on.
   */
  static async testCafeInfo() {
    const info = await BridgeActionsTest.entries(bridge).get("get_cafe_info").execute({});
    assert.deepEqual(info, await BridgeActionsTest.entries(site).get("get_cafe_info").execute({}));
    assert.equal(info.name, "Juniper Café");
    assert.equal(info.fictional, true);
    assert.equal(info.area, "Old town");
    assert.equal(info.public, true);
    assert.equal(info.opens, "09:00");
    assert.equal(info.closes, "20:00");
    assert.equal(info.typicalSpendPerPerson, 8);
    assert.equal(info.currency, "EUR");
    assert.deepEqual(info.menu[0], {name: "Espresso", kind: "drink", price: 2.4, priceText: "€2.40"});
    assert.deepEqual(info.today, {date: "2026-11-11", day: "Wed, Nov 11, 2026"});
    assert.deepEqual(info.lastBookableDate, {date: "2027-01-10", day: "Sun, Jan 10, 2027"});
    assert.ok(info.url.endsWith("/cafe/"));
  }

  /**
   * The free times match the page's, and a bad date gets a reason.
   */
  static async testOpenTables() {
    const read = BridgeActionsTest.entries(bridge).get("get_open_tables");
    const dates = [BridgeActionsTest.DATE, "2026-11-21"];
    const open = await read.execute({dates: dates});
    assert.deepEqual(Object.keys(open), ["ok", "name", "fictional", "public", "area", "partySize", "typicalSpendPerPerson", "currency", "days"]);
    assert.deepEqual(open.days.map((day) => day.date), dates);
    assert.deepEqual(Object.keys(open.days[0]), ["date", "day", "open", "opens", "closes", "freeTimes"]);
    assert.deepEqual(open, await BridgeActionsTest.entries(site).get("get_open_tables").execute({dates: dates}));
    for (const bad of [["tomorrow"], ["2026-11-10"], [BridgeActionsTest.DATE, "2027-01-11"], [], undefined, Array.from({length: 8}, (_, day) => `2026-11-1${day + 2}`)]) {
      const refused = await read.execute({dates: bad});
      assert.equal(refused.ok, false);
      assert.ok(refused.reason);
    }
  }

  /**
   * A table the café would refuse gets its reason at once, with no form.
   */
  static testRefusesBeforeAForm() {
    BridgeActionsTest.newWindow();
    const taken = TableBook.times().find((time) => TableBook.takenByOthers(BridgeActionsTest.DATE, time));
    const result = BookingWindow.start({date: BridgeActionsTest.DATE, time: taken}, BridgeActionsTest.CALLER);
    assert.deepEqual(Object.keys(result), ["ok", "reason"]);
    assert.equal(result.ok, false);
    assert.equal(document.body.children.length, 0);
  }

  /**
   * The window shows the table, has one field that is already filled in, refuses a bad name
   * and returns no name. The next window for that table offers the same booking and makes no
   * second one. The read for every site doesn't tell.
   */
  static async testBooking() {
    BridgeActionsTest.newWindow();
    const read = BridgeActionsTest.entries(bridge).get("get_open_tables");
    const time = (await read.execute({dates: [BridgeActionsTest.DATE]})).days[0].freeTimes[0];
    const table = {date: BridgeActionsTest.DATE, time: time};
    const answer = BookingWindow.start(table, BridgeActionsTest.CALLER);
    const shown = BridgeActionsTest.text(document.body);
    for (const part of ["Fri, Nov 20, 2026", time, "For 2", "fictional demo booking", new URL(BridgeActionsTest.CALLER.callerOrigin).host]) {
      assert.ok(shown.includes(part), `The window does not show ${part}.`);
    }
    assert.ok(document.head.querySelector("link").href.endsWith("/cafe/styles.css"));
    const inputs = document.body.querySelectorAll("input");
    assert.equal(inputs.length, 1);
    assert.ok(BridgeActionsTest.button("Confirm booking"));
    const form = document.body.querySelector("form");
    assert.equal(inputs[0].value, "Guest");
    inputs[0].value = "Ada Lovelace";
    form.dispatch("submit");
    assert.match(BridgeActionsTest.text(form), /1 to 30 letters/);
    inputs[0].value = "Ada";
    form.dispatch("submit");
    const result = await answer;
    assert.deepEqual(Object.keys(result), ["ok", "reference", "date", "time", "summary"]);
    assert.equal(result.ok, true);
    assert.match(result.reference, /^JUN-[A-Z2-9]{4}$/);
    assert.equal(result.date, table.date);
    assert.equal(result.time, table.time);
    assert.ok(!JSON.stringify(result).includes("Ada"), "The name went back to the chat.");
    BridgeActionsTest.newWindow();
    const saved = localStorage.getItem("juniper-cafe-bookings-v1");
    const again = BookingWindow.start(table, BridgeActionsTest.CALLER);
    assert.ok(BridgeActionsTest.text(document.body).includes(result.reference));
    assert.equal(document.body.querySelectorAll("input").length, 0);
    assert.ok(BridgeActionsTest.button("Use this booking"));
    document.body.querySelector("form").dispatch("submit");
    assert.deepEqual(await again, result);
    assert.equal(localStorage.getItem("juniper-cafe-bookings-v1"), saved);
    assert.ok((await read.execute({dates: [BridgeActionsTest.DATE]})).days[0].freeTimes.includes(time));
  }

  /**
   * "Don't book" books nothing and says so.
   */
  static async testDecline() {
    BridgeActionsTest.newWindow();
    const saved = localStorage.getItem("juniper-cafe-bookings-v1");
    const time = TableBook.times().findLast((each) => !TableBook.takenByOthers(BridgeActionsTest.DATE, each));
    const answer = BookingWindow.start({date: BridgeActionsTest.DATE, time: time}, BridgeActionsTest.CALLER);
    BridgeActionsTest.button("Don't book").dispatch("click");
    const result = await answer;
    assert.equal(result.ok, false);
    assert.match(result.reason, /Nothing was booked/);
    assert.equal(localStorage.getItem("juniper-cafe-bookings-v1"), saved);
  }
}

test("the bridge shares three actions with the page's names and inputs", BridgeActionsTest.testNamesAndInputs);
test("the reads are for every site and the booking for exact origins", BridgeActionsTest.testCallers);
test("the shared facts match the page's", BridgeActionsTest.testCafeInfo);
test("the shared free times match the page's and bad dates get a reason", BridgeActionsTest.testOpenTables);
test("the booking refuses a taken table before any form", BridgeActionsTest.testRefusesBeforeAForm);
test("the booking keeps the first name in the window", BridgeActionsTest.testBooking);
test("declining books nothing", BridgeActionsTest.testDecline);
