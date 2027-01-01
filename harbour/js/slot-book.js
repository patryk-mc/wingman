import { Calendar } from "./calendar.js";
import { VenueData } from "./venue-data.js";

/**
 * The booking rules, and the only place they are written. The page's form, the
 * assistant's actions and the booking window for other sites all use them.
 *
 * Some times are already taken. With no server, a hash of the venue, date and time decides
 * which, so every visitor sees the same free times.
 *
 * A refusal is {ok: false, reason, field} and changes nothing. A problem check returns
 * such a refusal, or null when all is fine.
 */
export class SlotBook {
  /** Reference characters, without ones that look alike, such as 0 and O. */
  static REFERENCE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  /** How many dates one question may have. */
  static MAX_DATES = 7;

  /**
   * :param bookings: The visitor's bookings, a SavedBookings or a NoBookings.
   */
  constructor(bookings) {
    this.bookings = bookings;
  }

  /** The opening hours and start times of a date, or null when the venue is closed. */
  static dayOf(date) {
    return VenueData.WEEK[new Date(`${date}T00:00:00Z`).getUTCDay()];
  }

  /** The weekday of a date, such as "Monday". */
  static weekday(date) {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {timeZone: "UTC", weekday: "long"});
  }

  /** Every start time that any day of the week has, in order. */
  static allTimes() {
    return [...new Set(VenueData.WEEK.flatMap((day) => day?.starts ?? []))].sort();
  }

  /** A number from 0 to 99 that depends only on the text (FNV-1a with a final mix). */
  static percent(text) {
    let hash = 0x811c9dc5;
    for (const letter of text) {
      hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
    }
    hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
    hash = (hash ^ (hash >>> 13)) >>> 0;
    return hash % 100;
  }

  /** True when other guests have the whole day. */
  static isFull(date) {
    return SlotBook.percent(`${VenueData.NAME} ${date}`) < VenueData.FULL_PERCENT;
  }

  /** True when other guests have this time. */
  static takenByOthers(date, time) {
    if (SlotBook.isFull(date)) {
      return true;
    }
    return !VenueData.KEPT_FREE.includes(time) && SlotBook.percent(`${VenueData.NAME} ${date} ${time}`) < VenueData.TAKEN_PERCENT;
  }

  /** The first and last bookable dates. */
  static dateRange() {
    const today = Calendar.now().date;
    return {first: today, last: Calendar.addDays(today, VenueData.MAX_DAYS_AHEAD)};
  }

  /**
   * Make a refusal.
   *
   * :param field: The form field it is about.
   * :param reason: The reason, written for the visitor.
   */
  static refusal(field, reason) {
    return {ok: false, reason: reason, field: field};
  }

  /** Check a date. A closed day is a real date, so it passes. */
  static dateProblem(date) {
    if (!Calendar.isDate(date)) {
      return SlotBook.refusal("date", "Give a real date as YYYY-MM-DD.");
    }
    const range = SlotBook.dateRange();
    if (date < range.first) {
      return SlotBook.refusal("date", "That date is in the past.");
    }
    if (date > range.last) {
      return SlotBook.refusal("date", `You can book at most ${VenueData.MAX_DAYS_AHEAD} days ahead, up to ${Calendar.format(range.last)}.`);
    }
    return null;
  }

  /** Check a first name. */
  static nameProblem(firstName) {
    if (typeof firstName !== "string" || !/^\p{L}[\p{L}\p{M}]{0,29}$/u.test(SlotBook.cleanName(firstName))) {
      return SlotBook.refusal("firstName", "Type a first name of 1 to 30 letters.");
    }
    return null;
  }

  /** Trim a name, and write each accented letter as one character where there is one. */
  static cleanName(firstName) {
    return firstName.trim().normalize("NFC");
  }

  /**
   * Check a request, without the visitor's name.
   *
   * :param request: {date, time, partySize}.
   * :return: A refusal, or null.
   */
  problem({date, time, partySize}) {
    const {WORDS, PARTY_SIZE} = VenueData;
    if (partySize !== PARTY_SIZE) {
      return SlotBook.refusal("partySize", `Every ${WORDS.thing} is for exactly ${PARTY_SIZE} people.`);
    }
    const dateProblem = SlotBook.dateProblem(date);
    if (dateProblem) {
      return dateProblem;
    }
    const day = SlotBook.dayOf(date);
    if (!day) {
      return SlotBook.refusal("date", `We are closed on ${SlotBook.weekday(date)}s.`);
    }
    if (!day.starts.includes(time)) {
      return SlotBook.refusal("time", `On ${SlotBook.weekday(date)}s you can book ${day.starts.join(", ")}.`);
    }
    if (SlotBook.isOver(date, time)) {
      return SlotBook.refusal("time", "That time has already passed today.");
    }
    if (!this.isFree(date, time)) {
      return SlotBook.refusal("time", `The ${WORDS.thing} at ${time} on ${Calendar.format(date)} ${WORDS.taken}. Choose another time.`);
    }
    return null;
  }

  /** True when a time is now or earlier. */
  static isOver(date, time) {
    const now = Calendar.now();
    return date === now.date && time <= now.time;
  }

  /** True when nobody has the time: neither another guest nor this visitor. */
  isFree(date, time) {
    return !this.bookings.all().some((booking) => booking.date === date && booking.time === time)
      && !SlotBook.takenByOthers(date, time);
  }

  /** The free times of one good date, which is empty on a closed day. */
  freeTimes(date) {
    return (SlotBook.dayOf(date)?.starts ?? []).filter((time) => !SlotBook.isOver(date, time) && this.isFree(date, time));
  }

  /**
   * The free times on some dates, with what a caller needs to compare this venue with
   * others: its name, area, hours on each date and the usual price.
   *
   * :param dates: One to seven dates.
   * :return: The facts and days, or a refusal.
   */
  openDays(dates) {
    if (!Array.isArray(dates) || !dates.length || dates.length > SlotBook.MAX_DATES) {
      return SlotBook.refusal("date", `Give one to ${SlotBook.MAX_DATES} dates.`);
    }
    const days = [];
    for (const date of new Set(dates)) {
      const problem = SlotBook.dateProblem(date);
      if (problem) {
        return problem;
      }
      const hours = SlotBook.dayOf(date);
      days.push({
        date: date,
        day: Calendar.format(date),
        open: hours !== null,
        ...(hours ? {opens: hours.opens, closes: hours.closes} : {}),
        freeTimes: this.freeTimes(date),
      });
    }
    return {
      ok: true,
      name: VenueData.NAME,
      fictional: true,
      public: true,
      area: VenueData.AREA,
      partySize: VenueData.PARTY_SIZE,
      typicalSpendPerPerson: SlotBook.typicalSpend(),
      currency: VenueData.CURRENCY,
      days: days,
    };
  }

  /**
   * What one person usually spends: the average of each kind in VenueData.USUALLY, added
   * up and rounded to a whole euro.
   */
  static typicalSpend() {
    let total = 0;
    for (const kind of VenueData.USUALLY) {
      const prices = VenueData.MENU.filter((item) => item.kind === kind).map((item) => item.price);
      total += prices.reduce((sum, price) => sum + price, 0) / prices.length;
    }
    return Math.round(total);
  }

  /**
   * Book. It checks everything first and stores nothing when it refuses.
   *
   * :param request: {date, time, partySize, firstName}.
   * :return: {ok: true, booking}, or a refusal.
   */
  book(request) {
    const problem = this.problem(request) || SlotBook.nameProblem(request.firstName);
    if (problem) {
      return problem;
    }
    const booking = {
      reference: this.newReference(),
      date: request.date,
      time: request.time,
      partySize: request.partySize,
      firstName: SlotBook.cleanName(request.firstName),
    };
    this.bookings.add(booking);
    return {ok: true, booking: booking};
  }

  /** Make a reference this browser has not used: the venue's letters and four more. */
  newReference() {
    const used = new Set(this.bookings.all().map((booking) => booking.reference));
    let reference = "";
    do {
      reference = `${VenueData.REFERENCE}-`;
      for (const number of crypto.getRandomValues(new Uint32Array(4))) {
        reference += SlotBook.REFERENCE_LETTERS[number % SlotBook.REFERENCE_LETTERS.length];
      }
    } while (used.has(reference));
    return reference;
  }

  /** Describe a booking for an assistant: what was booked, never the name. */
  static receipt(booking) {
    return {
      ok: true,
      reference: booking.reference,
      date: booking.date,
      time: booking.time,
      summary: `Demo booking at ${VenueData.NAME} (fictional): ${VenueData.WORDS.one} on ${Calendar.format(booking.date)} at ${booking.time}.`,
    };
  }
}
