import { CafeData } from "./cafe-data.js";
import { CafeInfo } from "./cafe-info.js";
import { Calendar } from "./calendar.js";
import { SavedBookings } from "./saved-bookings.js";
import { TableBook } from "./table-book.js";

/**
 * Renders the café page and connects its form to the booking rules.
 *
 * The assistant calls the same operations as the form: cafeInfo, openDays and checkTable
 * only read, and bookTable books. Only the form's own handlers move focus or empty a field.
 */
export class CafePage {
  /**
   * Keep the page's elements.
   *
   * :param doc: The page's document.
   */
  constructor(doc) {
    this.doc = doc;
    this.bookings = new SavedBookings();
    this.book = new TableBook(this.bookings);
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

  /**
   * Fill the page and connect the form.
   */
  start() {
    this.doc.querySelector("#notice").textContent = CafeData.NOTICE;
    this.doc.querySelector("#hours").textContent = `Every day, ${CafeData.OPENS} to ${CafeData.CLOSES}`;
    this.doc.querySelector("#typical-spend").textContent = `A coffee date is usually about €${CafeData.typicalSpendPerPerson()} per person: a drink and a slice of cake.`;
    this.renderMenu();
    // Open on tomorrow, which always has a whole day of times.
    this.dateInput.value = Calendar.addDays(Calendar.now().date, 1);
    this.renderTimes();
    this.renderBookings();
    this.dateInput.addEventListener("change", this.changeDate.bind(this));
    this.form.addEventListener("submit", this.submit.bind(this));
  }

  /**
   * Give the café's public facts.
   *
   * :return: The facts.
   */
  cafeInfo() {
    return CafeInfo.read();
  }

  /**
   * List the free times on a date. It leaves the page as it is.
   *
   * :param date: The date.
   * :return: The free times, or a refusal.
   */
  openTables(date) {
    return this.book.openTables(date);
  }

  /**
   * List the free times on some dates, for an assistant. It leaves the page as it is.
   *
   * :param dates: The dates.
   * :return: The café's facts and free times, or a refusal.
   */
  openDays(dates) {
    return this.book.openDays(dates);
  }

  /**
   * Check whether a table could be booked, without the first name. It changes nothing.
   *
   * :param args: The date and time.
   * :return: {ok: true, when, table}, or a refusal.
   */
  checkTable(args) {
    const problem = this.book.tableProblem(CafePage.table(args));
    if (problem) {
      return problem;
    }
    return {
      ok: true,
      when: `${Calendar.format(args.date)} at ${args.time}`,
      table: `For ${CafeData.PARTY_SIZE}`,
    };
  }

  /**
   * Book a table under the first name in the page's own field, and show the result.
   *
   * :param args: The date and time.
   * :return: The receipt without the name, or a refusal.
   */
  bookTable(args) {
    const result = this.book.book({
      ...CafePage.table(args),
      firstName: this.nameInput.value,
    });
    if (!result.ok) {
      return result;
    }
    const booking = result.booking;
    const receipt = TableBook.receipt(booking);
    this.showError(null);
    this.confirmation.textContent = `Booked for ${booking.firstName}. Your reference is ${booking.reference}. ${receipt.summary}`;
    this.confirmation.hidden = false;
    this.renderTimes();
    this.renderBookings();
    return receipt;
  }

  /**
   * Add the fixed party size to a date and time.
   *
   * :param args: The date and time.
   * :return: The table request.
   */
  static table(args) {
    return {
      date: args.date,
      time: args.time,
      partySize: CafeData.PARTY_SIZE,
    };
  }

  /**
   * Show the menu.
   */
  renderMenu() {
    const rows = [];
    for (const item of CafeData.MENU) {
      const row = this.doc.createElement("li");
      row.append(this.text("span", item.name), this.text("span", CafeData.money(item.price)));
      rows.push(row);
    }
    this.doc.querySelector("#menu-list").replaceChildren(...rows);
  }

  /**
   * Show every time on the chosen date as a button, with the taken ones disabled.
   */
  renderTimes() {
    const range = TableBook.dateRange();
    this.dateInput.min = range.first;
    this.dateInput.max = range.last;
    const open = this.book.openTables(this.dateInput.value);
    const buttons = [];
    if (open.ok) {
      if (!open.freeTimes.includes(this.selectedTime)) {
        this.selectedTime = "";
      }
      for (const time of TableBook.times()) {
        const button = this.text("button", time);
        button.type = "button";
        button.disabled = !open.freeTimes.includes(time);
        button.setAttribute("aria-pressed", String(time === this.selectedTime));
        button.addEventListener("click", this.chooseTime.bind(this, time));
        buttons.push(button);
      }
      this.doc.querySelector("#times-heading").textContent = open.freeTimes.length
        ? `Free tables for two on ${open.day}`
        : `No free tables left on ${open.day}`;
    } else {
      this.selectedTime = "";
      this.doc.querySelector("#times-heading").textContent = "Choose a date to see free tables";
    }
    this.timeList.replaceChildren(...buttons);
  }

  /**
   * List the demo bookings kept in this browser.
   */
  renderBookings() {
    const rows = [];
    for (const booking of this.bookings.all()) {
      rows.push(this.text("li", `${booking.reference}: ${Calendar.format(booking.date)} at ${booking.time}, table for ${booking.partySize}, ${booking.firstName}`));
    }
    this.doc.querySelector("#my-bookings").hidden = rows.length === 0;
    this.doc.querySelector("#booking-list").replaceChildren(...rows);
  }

  /**
   * Show the times of a newly chosen date.
   */
  changeDate() {
    const problem = TableBook.dateProblem(this.dateInput.value);
    this.showError(problem);
    this.renderTimes();
  }

  /**
   * Choose a time.
   *
   * :param time: The time.
   */
  chooseTime(time) {
    this.selectedTime = time;
    this.showError(null);
    for (const button of this.timeList.children) {
      button.setAttribute("aria-pressed", String(button.textContent === time));
    }
  }

  /**
   * Book the chosen table from the page's own form.
   *
   * :param event: The submit event.
   */
  submit(event) {
    event.preventDefault();
    const date = this.dateInput.value;
    let result = null;
    if (!TableBook.dateProblem(date) && !this.selectedTime) {
      result = TableBook.refusal("time", "Choose a free time first.");
    } else {
      result = this.bookTable({
        date: date,
        time: this.selectedTime,
      });
    }
    if (!result.ok) {
      this.showError(result);
      const fields = {
        date: this.dateInput,
        time: this.timeList,
        firstName: this.nameInput,
      };
      fields[result.field]?.focus();
      return;
    }
    this.nameInput.value = "";
    this.confirmation.focus();
  }

  /**
   * Show a refusal next to its field, and clear the other messages.
   *
   * :param refusal: The refusal, or null to clear every message.
   */
  showError(refusal) {
    for (const [field, line] of Object.entries(this.errors)) {
      line.textContent = refusal && refusal.field === field ? refusal.reason : "";
    }
  }

  /**
   * Make an element with text.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :return: The element.
   */
  text(tag, text) {
    const element = this.doc.createElement(tag);
    element.textContent = text;
    return element;
  }
}
