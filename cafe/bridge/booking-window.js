// The booking this café shares with the sites in BOOKING_CALLERS (bridge-actions.js).
//
// The runtime runs it in a window on the café's own origin. The visitor sees the table
// there and confirms, and can change the name on it. The calling assistant gets back the reference
// and the table, never the name.
import { CafeData } from "../js/cafe-data.js";
import { Calendar } from "../js/calendar.js";
import { NoBookings, SavedBookings } from "../js/saved-bookings.js";
import { TableBook } from "../js/table-book.js";

/**
 * Books one table for two, with the rules and the saved bookings the page uses.
 */
export class BookingWindow {
  /**
   * The name on a table until the visitor types their own.
   */
  static DEFAULT_NAME = "Guest";

  /**
   * Layout for this small window, on top of the café's stylesheet.
   */
  static STYLE = `
.booking-window .notice { padding: 7px 16px; font-size: 0.8rem; }
.booking-window header { justify-content: center; padding: 10px 24px 0; }
.booking-window main { display: block; max-width: 500px; margin: 0 auto; padding: 0 24px 20px; }
.booking-window .intro { display: block; padding: 12px 0 0; text-align: center; }
.booking-window .intro p { font-size: 1rem; line-height: 1.5; color: var(--muted); }
.booking-window h1 { font-size: 2.3rem; margin-bottom: 6px; }
.booking-window dl { display: grid; grid-template-columns: auto 1fr; margin: 14px 0 0; border-top: 1px solid var(--line); }
.booking-window :is(dt, dd) { margin: 0; padding: 8px 0; border-bottom: 1px solid var(--line); }
.booking-window dt { padding-right: 28px; color: var(--muted); }
.booking-window dd { text-align: right; }
.booking-window dd:is(:nth-of-type(1), :nth-of-type(2)) { font-size: 1.4rem; line-height: 1.2; letter-spacing: -0.01em; }
.booking-window dt:is(:nth-of-type(1), :nth-of-type(2)) { padding-top: 10px; }
.booking-window form label { margin-top: 14px; }
.booking-window form input { max-width: none; }
.booking-window .actions { display: flex; flex-wrap: wrap; gap: 12px; }
.booking-window .actions button { flex: 1 1 160px; margin-top: 12px; }
.booking-window main > .panel:only-child { padding: 48px 0; text-align: center; }
`;

  /**
   * Describe the shared booking.
   *
   * :param callers: The exact origins of the sites that may book.
   * :return: The action definition.
   */
  static definition(callers) {
    return {
      name: "book_table",
      description: "Book a table for two at one date and time. Call it only when asked to book a specific date and time. First call get_open_tables for that date in the same turn. A window opens on this café's site, where the visitor checks the table and the name on it and confirms, so never ask for a name or any other personal detail. It returns once the visitor has booked or declined there. Returns the reference, date, time and a summary, or ok false with the reason.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: callers,
      // The form below shows the booking and asks the visitor to confirm or decline, so
      // the bridge's generic dialog is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "time"],
        properties: {
          date: {
            type: "string",
            format: "date",
            description: "The date as YYYY-MM-DD.",
          },
          time: {
            type: "string",
            enum: TableBook.times(),
            description: "A free time from get_open_tables, as HH:MM.",
          },
        },
      },
      execute: BookingWindow.start,
    };
  }

  /**
   * Check the table with the café's rules, then ask the visitor in this window. A table
   * this browser booked before is not booked twice: the visitor can use that booking.
   *
   * :param args: The date and time.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the booking or the visitor's decline.
   */
  static start(args, context) {
    const bookings = new SavedBookings();
    const book = new TableBook(bookings);
    const table = {
      date: args.date,
      time: args.time,
      partySize: CafeData.PARTY_SIZE,
    };
    const earlier = bookings.all().find((booking) => booking.date === table.date && booking.time === table.time);
    // A table the café would refuse gets no form, only the reason.
    const problem = (earlier ? new TableBook(new NoBookings()) : book).tableProblem(table);
    if (problem) {
      return {
        ok: false,
        reason: problem.reason,
      };
    }
    const state = {
      book: book,
      table: table,
      earlier: earlier,
      name: bookings.all().at(-1)?.firstName || BookingWindow.DEFAULT_NAME,
      caller: BookingWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(BookingWindow.showForm.bind(null, state));
  }

  /**
   * Show the booking and its form, and wait for the visitor.
   *
   * :param state: The table book, the table, this browser's earlier booking of it if any,
   *   the name to start with, the caller and whether the form is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `Book a table at ${CafeData.NAME} (fictional demo)`;
    BookingWindow.addStyles();
    document.body.className = "booking-window";
    state.box = BookingWindow.element("main", "");
    state.box.append(
      BookingWindow.intro(state),
      BookingWindow.tableCard(state),
      BookingWindow.form(state),
    );
    const header = BookingWindow.element("header", "");
    header.append(BookingWindow.element("span", CafeData.NAME, "brand"));
    document.body.append(BookingWindow.element("p", CafeData.NOTICE, "notice"), header, state.box);
    // Start on the title, so a stray Enter confirms nothing.
    const title = state.box.querySelector("h1");
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Add the café's stylesheet, its icon and this window's layout to the page head.
   */
  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    // Resolved from this module, so the bridge page's own location does not matter.
    sheet.href = new URL("../styles.css", import.meta.url).href;
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.type = "image/svg+xml";
    icon.href = new URL("../favicon.svg", import.meta.url).href;
    // The bridge page is copied from the runtime and has no viewport line for phones.
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    document.head.append(viewport, sheet, icon, BookingWindow.element("style", BookingWindow.STYLE));
  }

  /**
   * Say which site asked for this booking, and what happens with the name.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = BookingWindow.element("section", "", "intro");
    if (state.earlier) {
      intro.append(
        BookingWindow.element("h1", "You already have this table"),
        BookingWindow.element("p", `You booked it before in this browser. Your reference is ${state.earlier.reference}. Use that booking for the plan on ${state.caller}?`),
      );
      return intro;
    }
    intro.append(
      BookingWindow.element("h1", "Book this table?"),
      BookingWindow.element("p", `The assistant on ${state.caller} asked us to book this for you. Its chat gets the reference and the table, not the name.`),
    );
    return intro;
  }

  /**
   * Show what will be booked.
   *
   * :param state: The window's state, with the table.
   * :return: The table card.
   */
  static tableCard(state) {
    const card = BookingWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are booking");
    const list = document.createElement("dl");
    const lines = [
      ["Date", Calendar.format(state.table.date)],
      ["Time", state.table.time],
      ["Table", `For ${state.table.partySize}`],
      ["Kind", "A fictional demo booking. It costs nothing."],
    ];
    for (const [term, value] of lines) {
      list.append(BookingWindow.element("dt", term), BookingWindow.element("dd", value));
    }
    card.append(list);
    return card;
  }

  /**
   * Make the form: a first name that is already filled in, the confirm button and the
   * decline button. An earlier booking has its name, so it gets the buttons only.
   *
   * :param state: The window's state. The field and its error line are stored on it.
   * :return: The form.
   */
  static form(state) {
    const form = BookingWindow.element("form", "", "panel");
    form.noValidate = true;
    const label = BookingWindow.element("label", "First name for the table. Change it if you like.");
    label.htmlFor = "book-first-name";
    const input = document.createElement("input");
    input.id = "book-first-name";
    input.name = "firstName";
    input.type = "text";
    input.autocomplete = "given-name";
    input.maxLength = 30;
    input.required = true;
    input.value = state.name;
    input.setAttribute("aria-describedby", "book-error");
    const error = BookingWindow.element("p", "", "field-error");
    error.id = "book-error";
    error.setAttribute("role", "alert");
    state.input = input;
    state.error = error;
    const bookButton = BookingWindow.element("button", state.earlier ? "Use this booking" : "Confirm booking");
    bookButton.type = "submit";
    const declineButton = BookingWindow.element("button", state.earlier ? "Don't use it" : "Don't book", "secondary");
    declineButton.type = "button";
    const actions = BookingWindow.element("div", "", "actions");
    actions.append(bookButton, declineButton);
    form.append(...(state.earlier ? [] : [label, input, error]), actions);
    form.addEventListener("submit", BookingWindow.submit.bind(null, state));
    declineButton.addEventListener("click", BookingWindow.decline.bind(null, state));
    return form;
  }

  /**
   * Book the table when the café's rules allow it, or show why not.
   *
   * :param state: The window's state.
   * :param event: The submit event.
   */
  static submit(state, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    // This checks the table again: another tab may have booked it since.
    const result = state.earlier ? { ok: true, booking: state.earlier } : state.book.book({
      ...state.table,
      firstName: state.input.value,
    });
    if (!result.ok) {
      state.error.textContent = result.reason;
      state.input.setAttribute("aria-invalid", String(result.field === "firstName"));
      state.input.focus();
      return;
    }
    state.done = true;
    const receipt = TableBook.receipt(result.booking);
    BookingWindow.finish(state, "Booked", [
      `Booked for ${result.booking.firstName}. Your reference is ${receipt.reference}.`,
      receipt.summary,
      `This window closes by itself. If it stays open, go back to ${state.caller}: your plan is there.`,
    ]);
    state.resolve(receipt);
  }

  /**
   * End without a booking, after the visitor clicks the decline button.
   *
   * :param state: The window's state.
   */
  static decline(state) {
    if (state.done) {
      return;
    }
    state.done = true;
    BookingWindow.finish(state, "Not booked", [
      `Nothing was booked. This window closes now, and the chat on ${state.caller} carries on.`,
    ]);
    state.resolve({
      ok: false,
      reason: "The visitor chose not to book in the café's window. Nothing was booked.",
    });
  }

  /**
   * Replace the form with a short closing message.
   *
   * :param state: The window's state.
   * :param title: The heading.
   * :param lines: The paragraphs.
   */
  static finish(state, title, lines) {
    const panel = BookingWindow.element("section", "", "panel");
    panel.append(BookingWindow.element("h2", title));
    for (const line of lines) {
      panel.append(BookingWindow.element("p", line));
    }
    state.box.replaceChildren(panel);
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin from the bridge, if any.
   * :return: The host, or "another site" when the origin is missing or not a URL.
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "" for none.
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }
}
