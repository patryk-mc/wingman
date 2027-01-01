/**
 * Harbour Table's own facts: its name, hours, tables and menu.
 *
 * The page, the assistant's actions and the action bridge all read them from here. This is
 * the only file in js/ and bridge/ that differs from the other new venue, The Kiln Room.
 */

/** The seatings of an evening. The kitchen takes the last guests at 21:00. */
const SEATINGS = ["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00"];
const EVENING = {opens: "18:00", closes: "22:30", starts: SEATINGS};

export class VenueData {
  static NAME = "Harbour Table";
  static AREA = "Riverside";
  static CURRENCY = "EUR";
  static NOTICE = "Harbour Table is a fictional restaurant made for the Wingman demo. Bookings here are not real.";

  /** The week from Sunday (0) to Saturday (6). null is a closed day. */
  static WEEK = [EVENING, null, EVENING, EVENING, EVENING, EVENING, EVENING];
  static HOURS_TEXT = "Tuesday to Sunday, 18:00 to 22:30. Closed on Mondays.";

  /** Every booking is for two. */
  static PARTY_SIZE = 2;
  static MAX_DAYS_AHEAD = 60;

  /** There are few tables. Of every 100 evenings, about this many are full. */
  static FULL_PERCENT = 25;
  /** On the other evenings, about this many of every 100 seatings are taken. */
  static TAKEN_PERCENT = 50;
  /** Kept free on every evening that is not full. */
  static KEPT_FREE = ["19:00"];

  /** The start of a booking reference, which no other venue uses. */
  static REFERENCE = "HAR";
  static STORAGE_KEY = "harbour-table-bookings-v1";

  /** The menu. Prices are in euros. */
  static MENU = [
    {id: "leek", name: "Charred leek with hazelnuts", kind: "starter", price: 5.5},
    {id: "soup", name: "Tomato and bread soup", kind: "starter", price: 5},
    {id: "risotto", name: "Lemon and herb risotto", kind: "main", price: 14},
    {id: "squash", name: "Roast squash, white beans, sage", kind: "main", price: 13.5},
    {id: "pasta", name: "Handmade pasta with wild mushrooms", kind: "main", price: 14.5},
    {id: "custard", name: "Baked vanilla custard", kind: "dessert", price: 5.5},
    {id: "pears", name: "Pears in red wine", kind: "dessert", price: 6},
    {id: "lemonade", name: "House lemonade", kind: "drink", price: 3.5},
    {id: "wine", name: "Glass of house wine", kind: "drink", price: 5.5},
  ];

  /** What one person usually has: one of each of these kinds. */
  static USUALLY = ["starter", "main", "drink"];
  static USUALLY_TEXT = "a starter, a main course and a drink";

  /** The names of the three actions this venue offers to assistants. */
  static ACTIONS = {info: "get_restaurant_info", open: "get_free_tables", book: "book_table"};

  /** The words for what is booked here. */
  static WORDS = {
    place: "restaurant",
    thing: "table",
    one: "a table for two",
    many: "tables for two",
    taken: "is taken",
    bookingLabel: "Table",
    title: "Book this table?",
    already: "You already have this table",
  };
}
