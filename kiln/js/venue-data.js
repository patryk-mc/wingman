/**
 * The Kiln Room's own facts: its name, hours, sessions and prices.
 *
 * The page, the assistant's actions and the action bridge all read them from here. This is
 * the only file in js/ and bridge/ that differs from the other new venue, Harbour Table.
 */

/** A session lasts an hour and a half, and starts only at these times. */
const WEEKDAY = {opens: "13:00", closes: "19:00", starts: ["14:00", "16:00"]};
const WEEKEND = {opens: "09:30", closes: "18:00", starts: ["10:00", "14:00", "16:00"]};

export class VenueData {
  static NAME = "The Kiln Room";
  static AREA = "Old town";
  static CURRENCY = "EUR";
  static NOTICE = "The Kiln Room is a fictional pottery studio made for the Wingman demo. Bookings here are not real.";

  /** The week from Sunday (0) to Saturday (6). null is a closed day. */
  static WEEK = [WEEKEND, null, null, WEEKDAY, WEEKDAY, WEEKDAY, WEEKEND];
  static HOURS_TEXT = "Wednesday to Friday, 13:00 to 19:00. Saturday and Sunday, 09:30 to 18:00. Closed on Mondays and Tuesdays.";

  /** Every booking is for two. */
  static PARTY_SIZE = 2;
  static MAX_DAYS_AHEAD = 60;

  /** No day is full from the start. */
  static FULL_PERCENT = 0;
  /** About this many of every 100 sessions are taken. */
  static TAKEN_PERCENT = 30;
  /** Kept free on every open day. */
  static KEPT_FREE = ["14:00"];

  /** The start of a booking reference, which no other venue uses. */
  static REFERENCE = "KIL";
  static STORAGE_KEY = "kiln-room-bookings-v1";

  /** What it costs. Prices are in euros, per person. */
  static MENU = [
    {id: "wheel", name: "Taster on the wheel, 90 minutes", kind: "session", price: 11.5},
    {id: "hand", name: "Taster by hand, 90 minutes", kind: "session", price: 10.5},
    {id: "firing", name: "Glaze and firing for one piece", kind: "firing", price: 3},
    {id: "tile", name: "A tile to paint and take home", kind: "extra", price: 4},
  ];

  /** What one person usually has: one of each of these kinds. */
  static USUALLY = ["session", "firing"];
  static USUALLY_TEXT = "one taster session and the firing of one piece";

  /** The names of the three actions this venue offers to assistants. */
  static ACTIONS = {info: "get_studio_info", open: "get_open_sessions", book: "book_session"};

  /** The words for what is booked here. */
  static WORDS = {
    place: "studio",
    thing: "session",
    one: "a session for two",
    many: "sessions for two",
    taken: "is full",
    bookingLabel: "Places",
    title: "Book this session?",
    already: "You already have this session",
  };
}
