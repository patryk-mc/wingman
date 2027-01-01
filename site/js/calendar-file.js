// Builds the calendar file (.ics, RFC 5545) for a booked date. Pure text in, text out.
// Names and venue words come from other people, so every value is escaped: none of them can
// end its line and start a property of its own.

/** A plan has a start and no end, so the date takes an hour in the calendar. */
const MINUTES = 60;
/** The longest line the standard allows, in bytes, without its line ending. */
const LINE_BYTES = 75;

export class CalendarFile {
  /**
   * Build the file for one booking.
   *
   * :param booking: {reference, name, date, time, venue, area}, with the date as
   *   "YYYY-MM-DD" and the time as "HH:MM".
   * :param now: When the file is made.
   * :return: The file's text.
   */
  static build({ reference, name, date, time, venue, area }, now = new Date()) {
    const text = CalendarFile.escape;
    const start = new Date(`${date}T${time}:00Z`);
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Wingman//First date//EN",
      "BEGIN:VEVENT",
      `UID:${text(reference)}@wingman`,
      `DTSTAMP:${CalendarFile.stamp(now)}Z`,
      // "Floating" times, with no time zone: 15:00 at the venue is 15:00 in the calendar.
      `DTSTART:${CalendarFile.stamp(start)}`,
      `DTEND:${CalendarFile.stamp(new Date(start.getTime() + MINUTES * 60_000))}`,
      `SUMMARY:${text(`First date with ${name}`)}`,
      `LOCATION:${text(`${venue}, ${area}`)}`,
      `DESCRIPTION:${text(`Booking reference: ${reference}\nBooked with Wingman. The place is fictional, made for the demo.`)}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    return lines.map((line) => `${CalendarFile.fold(line)}\r\n`).join("");
  }

  /** A date's UTC parts as "20261114T150000". */
  static stamp(date) {
    return date.toISOString().slice(0, 19).replace(/[-:]/g, "");
  }

  /** A value as the standard writes it. Line breaks of any kind become the two letters \n. */
  static escape(value) {
    return String(value)
      .replace(/[\\;,]/g, "\\$&")
      .replace(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/g, "\\n")
      .replace(/\p{Cc}/gu, "");
  }

  /** Break a long line. Each part after the first starts with a space, which readers drop. */
  static fold(line) {
    const size = (text) => new TextEncoder().encode(text).length;
    const parts = [""];
    for (const letter of line) {
      if (size(parts.at(-1) + letter) > LINE_BYTES) {
        parts.push(" ");
      }
      parts[parts.length - 1] += letter;
    }
    return parts.join("\r\n");
  }
}
