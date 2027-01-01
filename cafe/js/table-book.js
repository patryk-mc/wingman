import { CafeData } from "./cafe-data.js";
import { Calendar } from "./calendar.js";

/**
 * The booking rules, and the only place they are written. The page's form, the
 * assistant's actions and the booking window for other sites all use them.
 *
 * Some tables are already taken. With no server, a hash of the date and time decides
 * which, so every visitor sees the same free times.
 *
 * A refusal is {ok: false, reason, field} and changes nothing. A problem check returns
 * such a refusal, or null when all is fine.
 */
export class TableBook {
  /** Of every 100 tables, about this many are already taken. */
  static TAKEN_PERCENT = 40;

  /** How many dates one question may have. */
  static MAX_DATES = 7;

  /** Reference characters, without ones that look alike, such as 0 and O. */
  static REFERENCE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  /**
   * Create a table book.
   *
   * :param bookings: The visitor's bookings, a SavedBookings or a NoBookings.
   */
  constructor(bookings) {
    this.bookings = bookings;
  }

  /**
   * List every bookable time of a day, from opening to the last one before closing.
   *
   * :return: The times as "HH:MM".
   */
  static times() {
    const times = [];
    const closes = TableBook.minutes(CafeData.CLOSES);
    for (let at = TableBook.minutes(CafeData.OPENS); at < closes; at += CafeData.SLOT_MINUTES) {
      times.push(`${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`);
    }
    return times;
  }

  /**
   * Turn "HH:MM" into minutes after midnight.
   *
   * :param time: The time.
   * :return: The minutes.
   */
  static minutes(time) {
    const [hours, minutes] = time.split(":");
    return Number(hours) * 60 + Number(minutes);
  }

  /**
   * Tell whether another guest already has the table, from a hash of the date and time.
   * One table in each part of the day is never taken.
   *
   * :param date: The date.
   * :param time: The time.
   * :return: True when it is taken.
   */
  static takenByOthers(date, time) {
    if (CafeData.KEPT_FREE.includes(time)) {
      return false;
    }
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    if (weekend && CafeData.WEEKEND_REGULARS.includes(time)) {
      return true;
    }
    // FNV-1a, then a final mix so that neighbouring times do not follow a pattern.
    let hash = 0x811c9dc5;
    for (const letter of `${date} ${time}`) {
      hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
    }
    hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
    hash = (hash ^ (hash >>> 13)) >>> 0;
    return hash % 100 < TableBook.TAKEN_PERCENT;
  }

  /**
   * Give the first and last bookable dates, from today's date.
   *
   * :return: The dates.
   */
  static dateRange() {
    const today = Calendar.now().date;
    return {
      first: today,
      last: Calendar.addDays(today, CafeData.MAX_DAYS_AHEAD),
    };
  }

  /**
   * Make a refusal.
   *
   * :param field: The form field it is about.
   * :param reason: The reason, written for the visitor.
   * :return: The refusal.
   */
  static refusal(field, reason) {
    return {
      ok: false,
      reason: reason,
      field: field,
    };
  }

  /**
   * Check a date.
   *
   * :param date: The date.
   * :return: A refusal, or null.
   */
  static dateProblem(date) {
    if (!Calendar.isDate(date)) {
      return TableBook.refusal("date", "Give a real date as YYYY-MM-DD.");
    }
    const range = TableBook.dateRange();
    if (date < range.first) {
      return TableBook.refusal("date", "That date is in the past.");
    }
    if (date > range.last) {
      return TableBook.refusal("date", `Tables can be booked at most ${CafeData.MAX_DAYS_AHEAD} days ahead, up to ${Calendar.format(range.last)}.`);
    }
    return null;
  }

  /**
   * Check a first name.
   *
   * :param firstName: The name as typed.
   * :return: A refusal, or null.
   */
  static nameProblem(firstName) {
    if (typeof firstName !== "string" || !/^\p{L}[\p{L}\p{M}]{0,29}$/u.test(TableBook.cleanName(firstName))) {
      return TableBook.refusal("firstName", "Type a first name of 1 to 30 letters.");
    }
    return null;
  }

  /**
   * Trim a name, and write each accented letter as one character where there is one.
   *
   * :param firstName: The name as typed.
   * :return: The name to store.
   */
  static cleanName(firstName) {
    return firstName.trim().normalize("NFC");
  }

  /**
   * Check a table request, without the visitor's name.
   *
   * :param table: The date, time and partySize.
   * :return: A refusal, or null.
   */
  tableProblem(table) {
    if (table.partySize !== CafeData.PARTY_SIZE) {
      return TableBook.refusal("partySize", `Every table is for exactly ${CafeData.PARTY_SIZE} people.`);
    }
    const dateProblem = TableBook.dateProblem(table.date);
    if (dateProblem) {
      return dateProblem;
    }
    if (!TableBook.times().includes(table.time)) {
      return TableBook.refusal("time", `Choose a time every ${CafeData.SLOT_MINUTES} minutes from ${CafeData.OPENS}, before we close at ${CafeData.CLOSES}.`);
    }
    if (TableBook.isOver(table.date, table.time)) {
      return TableBook.refusal("time", "That time has already passed today.");
    }
    if (!this.isFree(table.date, table.time)) {
      return TableBook.refusal("time", `The table at ${table.time} on ${Calendar.format(table.date)} is taken. Choose another time.`);
    }
    return null;
  }

  /**
   * Tell whether a time has passed.
   *
   * :param date: The date.
   * :param time: The time.
   * :return: True when it is now or earlier.
   */
  static isOver(date, time) {
    const now = Calendar.now();
    return date === now.date && time <= now.time;
  }

  /**
   * Tell whether nobody has the table: neither another guest nor this visitor.
   *
   * :param date: The date.
   * :param time: The time.
   * :return: True when it is free.
   */
  isFree(date, time) {
    for (const booking of this.bookings.all()) {
      if (booking.date === date && booking.time === time) {
        return false;
      }
    }
    return !TableBook.takenByOthers(date, time);
  }

  /**
   * List the free times on a date.
   *
   * :param date: The date.
   * :return: The free times with the opening hours, or a refusal.
   */
  openTables(date) {
    const problem = TableBook.dateProblem(date);
    if (problem) {
      return problem;
    }
    const free = [];
    for (const time of TableBook.times()) {
      if (!TableBook.isOver(date, time) && this.isFree(date, time)) {
        free.push(time);
      }
    }
    return {
      ok: true,
      date: date,
      day: Calendar.format(date),
      opens: CafeData.OPENS,
      closes: CafeData.CLOSES,
      partySize: CafeData.PARTY_SIZE,
      freeTimes: free,
    };
  }

  /**
   * List the free times on some dates, with what another site needs to compare the café
   * with other places: its name, area, hours and the usual price.
   *
   * :param dates: One to seven dates.
   * :return: The facts and days, or a refusal.
   */
  openDays(dates) {
    if (!Array.isArray(dates) || !dates.length || dates.length > TableBook.MAX_DATES) {
      return TableBook.refusal("date", `Give one to ${TableBook.MAX_DATES} dates.`);
    }
    const days = [];
    for (const date of new Set(dates)) {
      const found = this.openTables(date);
      if (!found.ok) {
        return found;
      }
      days.push({
        date: date,
        day: found.day,
        open: true,
        opens: found.opens,
        closes: found.closes,
        freeTimes: found.freeTimes,
      });
    }
    return {
      ok: true,
      name: CafeData.NAME,
      fictional: true,
      public: true,
      area: CafeData.AREA,
      partySize: CafeData.PARTY_SIZE,
      typicalSpendPerPerson: CafeData.typicalSpendPerPerson(),
      currency: CafeData.CURRENCY,
      days: days,
    };
  }

  /**
   * Book a table. It checks everything first and stores nothing when it refuses.
   *
   * :param request: The date, time, partySize and firstName.
   * :return: {ok: true, booking}, or a refusal.
   */
  book(request) {
    const problem = this.tableProblem(request) || TableBook.nameProblem(request.firstName);
    if (problem) {
      return problem;
    }
    const booking = {
      reference: this.newReference(),
      date: request.date,
      time: request.time,
      partySize: request.partySize,
      firstName: TableBook.cleanName(request.firstName),
    };
    this.bookings.add(booking);
    return {
      ok: true,
      booking: booking,
    };
  }

  /**
   * Make a reference this browser has not used, such as "JUN-7KQ2".
   *
   * :return: The reference.
   */
  newReference() {
    const used = new Set();
    for (const booking of this.bookings.all()) {
      used.add(booking.reference);
    }
    let reference = "";
    do {
      reference = "JUN-";
      for (const number of crypto.getRandomValues(new Uint32Array(4))) {
        reference += TableBook.REFERENCE_LETTERS[number % TableBook.REFERENCE_LETTERS.length];
      }
    } while (used.has(reference));
    return reference;
  }

  /**
   * Describe a booking for an assistant: what was booked, never the name.
   *
   * :param booking: The booking.
   * :return: The receipt.
   */
  static receipt(booking) {
    return {
      ok: true,
      reference: booking.reference,
      date: booking.date,
      time: booking.time,
      summary: `Demo booking at ${CafeData.NAME} (fictional): a table for ${booking.partySize} on ${Calendar.format(booking.date)} at ${booking.time}.`,
    };
  }
}
