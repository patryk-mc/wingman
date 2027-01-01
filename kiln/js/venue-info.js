import { Calendar } from "./calendar.js";
import { SlotBook } from "./slot-book.js";
import { VenueData } from "./venue-data.js";

/**
 * Describes the venue for an assistant, with only what the public page shows. The page's
 * own action and the one shared with other sites both return it.
 */
export class VenueInfo {
  /** The page's address, from this module's own, so it is right on any host. */
  static URL = new URL("../", import.meta.url).href;

  /** The facts as plain data, with today's date and the last bookable date from the clock. */
  static read() {
    const range = SlotBook.dateRange();
    return {
      name: VenueData.NAME,
      fictional: true,
      notice: VenueData.NOTICE,
      area: VenueData.AREA,
      public: true,
      hours: VenueData.HOURS_TEXT,
      prices: VenueData.MENU.map((item) => ({name: item.name, kind: item.kind, priceText: VenueInfo.money(item.price)})),
      typicalSpendPerPerson: SlotBook.typicalSpend(),
      typicalSpendIs: VenueData.USUALLY_TEXT,
      currency: VenueData.CURRENCY,
      bookings: `Only ${VenueData.WORDS.one}.`,
      today: VenueInfo.day(range.first),
      lastBookableDate: VenueInfo.day(range.last),
      url: VenueInfo.URL,
    };
  }

  /** A date in the form the actions take, and with its weekday. */
  static day(date) {
    return {date: date, day: Calendar.format(date)};
  }

  /** A price as the page shows it, such as "€3.60". */
  static money(price) {
    return `€${price.toFixed(2)}`;
  }
}
