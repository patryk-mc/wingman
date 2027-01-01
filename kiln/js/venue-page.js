import { Calendar } from "./calendar.js";
import { SavedBookings } from "./saved-bookings.js";
import { SlotBook } from "./slot-book.js";
import { VenueData } from "./venue-data.js";
import { VenueInfo } from "./venue-info.js";

/**
 * Draws the venue's page and connects its form to the booking rules.
 *
 * The assistant calls the same operations as the form: info, openDays and check only read,
 * and book books. Only the form's own handlers move focus or empty a field.
 */
export class VenuePage {
  constructor(doc) {
    this.doc = doc;
    this.bookings = new SavedBookings();
    this.slots = new SlotBook(this.bookings);
    this.form = doc.querySelector("#booking-form");
    this.dateInput = doc.querySelector("#date");
    this.timeList = doc.querySelector("#times");
    this.nameInput = doc.querySelector("#first-name");
    this.confirmation = doc.querySelector("#confirmation");
    this.errors = {
      date: doc.querySelector("#date-error"),
      time: doc.querySelector("#time-error"),
      firstName: doc.querySelector("#first-name-error"),
    };
    this.selectedTime = "";
  }

  /** Fill the page and connect the form. */
  start() {
    this.doc.querySelector("#notice").textContent = VenueData.NOTICE;
    this.doc.querySelector("#hours").textContent = VenueData.HOURS_TEXT;
    this.doc.querySelector("#typical-spend").textContent = `Usually about €${SlotBook.typicalSpend()} per person: ${VenueData.USUALLY_TEXT}.`;
    this.renderMenu();
    this.dateInput.value = this.firstDate();
    this.renderTimes();
    this.renderBookings();
    this.dateInput.addEventListener("change", this.changeDate.bind(this));
    this.form.addEventListener("submit", this.submit.bind(this));
  }

  /** The first date from tomorrow that has a free time. */
  firstDate() {
    const range = SlotBook.dateRange();
    let date = Calendar.addDays(range.first, 1);
    while (date < range.last && !this.slots.freeTimes(date).length) {
      date = Calendar.addDays(date, 1);
    }
    return date;
  }

  /** The venue's public facts. */
  info() {
    return VenueInfo.read();
  }

  /** The free times on some dates, or a refusal. */
  openDays(dates) {
    return this.slots.openDays(dates);
  }

  /** Check whether a date and time could be booked: {ok: true, when, what}, or a refusal. */
  check(args) {
    const problem = this.slots.problem(VenuePage.forTwo(args));
    return problem ?? {ok: true, when: `${Calendar.format(args.date)} at ${args.time}`, what: `For ${VenueData.PARTY_SIZE}`};
  }

  /** Book under the first name in the page's own field: the receipt without the name, or a refusal. */
  book(args) {
    const result = this.slots.book({...VenuePage.forTwo(args), firstName: this.nameInput.value});
    if (!result.ok) {
      return result;
    }
    const receipt = SlotBook.receipt(result.booking);
    this.showError(null);
    this.confirmation.textContent = `Booked for ${result.booking.firstName}. Your reference is ${receipt.reference}. ${receipt.summary}`;
    this.confirmation.hidden = false;
    this.renderTimes();
    this.renderBookings();
    return receipt;
  }

  /** Add the fixed party size to a date and time. */
  static forTwo({date, time}) {
    return {date: date, time: time, partySize: VenueData.PARTY_SIZE};
  }

  renderMenu() {
    this.doc.querySelector("#menu-list").replaceChildren(...VenueData.MENU.map((item) => {
      const row = this.doc.createElement("li");
      row.className = item.kind;
      row.append(this.text("span", item.name), this.text("span", VenueInfo.money(item.price)));
      return row;
    }));
  }

  /** Show every time of the chosen date as a button, with the taken ones disabled. */
  renderTimes() {
    const range = SlotBook.dateRange();
    this.dateInput.min = range.first;
    this.dateInput.max = range.last;
    const date = this.dateInput.value;
    const good = !SlotBook.dateProblem(date);
    const day = good ? SlotBook.dayOf(date) : null;
    const free = good ? this.slots.freeTimes(date) : [];
    if (!free.includes(this.selectedTime)) {
      this.selectedTime = "";
    }
    let heading = `Choose a date to see free ${VenueData.WORDS.many}`;
    if (good) {
      const when = Calendar.format(date);
      heading = !day ? `Closed on ${SlotBook.weekday(date)}s` : free.length ? `Free ${VenueData.WORDS.many} on ${when}` : `Fully booked on ${when}`;
    }
    this.doc.querySelector("#times-heading").textContent = heading;
    this.timeList.replaceChildren(...(day?.starts ?? []).map((time) => {
      const button = this.text("button", time);
      button.type = "button";
      button.disabled = !free.includes(time);
      button.setAttribute("aria-pressed", String(time === this.selectedTime));
      button.addEventListener("click", this.chooseTime.bind(this, time));
      return button;
    }));
  }

  /** List the demo bookings kept in this browser. */
  renderBookings() {
    const rows = this.bookings.all().map((booking) => this.text("li", `${booking.reference}: ${Calendar.format(booking.date)} at ${booking.time}, for ${booking.partySize}, ${booking.firstName}`));
    this.doc.querySelector("#my-bookings").hidden = rows.length === 0;
    this.doc.querySelector("#booking-list").replaceChildren(...rows);
  }

  changeDate() {
    this.showError(SlotBook.dateProblem(this.dateInput.value));
    this.renderTimes();
  }

  chooseTime(time) {
    this.selectedTime = time;
    this.showError(null);
    for (const button of this.timeList.children) {
      button.setAttribute("aria-pressed", String(button.textContent === time));
    }
  }

  /** Book from the page's own form. */
  submit(event) {
    event.preventDefault();
    const date = this.dateInput.value;
    const result = !SlotBook.dateProblem(date) && !this.selectedTime
      ? SlotBook.refusal("time", "Choose a free time first.")
      : this.book({date: date, time: this.selectedTime});
    if (!result.ok) {
      this.showError(result);
      ({date: this.dateInput, time: this.timeList, firstName: this.nameInput})[result.field]?.focus();
      return;
    }
    this.nameInput.value = "";
    this.confirmation.focus();
  }

  /** Show a refusal next to its field, and clear the other messages. null clears them all. */
  showError(refusal) {
    for (const [field, line] of Object.entries(this.errors)) {
      line.textContent = refusal && refusal.field === field ? refusal.reason : "";
    }
  }

  text(tag, text) {
    const element = this.doc.createElement(tag);
    element.textContent = text;
    return element;
  }
}
