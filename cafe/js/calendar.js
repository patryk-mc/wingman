/**
 * Date helpers. Dates are "YYYY-MM-DD" strings and times are "HH:MM" strings. Day math
 * runs in UTC, so daylight saving changes never add or drop a day.
 *
 * now() is the only place the site reads the clock. Tests pin it by setting
 * Calendar.fixedNow to an object such as {date: "2026-11-11", time: "10:10"}.
 */
export class Calendar {
  static fixedNow = null;

  /**
   * Give the current date and time on the visitor's clock, or the pinned one.
   *
   * :return: The date and time.
   */
  static now() {
    if (Calendar.fixedNow) {
      return Calendar.fixedNow;
    }
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString();
    return {
      date: local.slice(0, 10),
      time: local.slice(11, 16),
    };
  }

  /**
   * Check that a value is a real date written as "YYYY-MM-DD".
   *
   * :param value: The value to check.
   * :return: True for a real date.
   */
  static isDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const date = new Date(`${value}T00:00:00Z`);
    // The round trip rejects dates that do not exist, such as "2026-02-30".
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  /**
   * Add whole days to a date.
   *
   * :param iso: The starting date.
   * :param days: The number of days to add.
   * :return: The new date.
   */
  static addDays(iso, days) {
    const date = new Date(`${iso}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  /**
   * Write a date with its weekday, such as "Wed, Nov 11, 2026".
   *
   * :param iso: The date.
   * :return: The text.
   */
  static format(iso) {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
}
