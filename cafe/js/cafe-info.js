import { CafeData } from "./cafe-data.js";
import { Calendar } from "./calendar.js";
import { TableBook } from "./table-book.js";

/**
 * Describes the café for an assistant, with only what the public page shows. The page's
 * own action and the one shared with other sites both return it.
 */
export class CafeInfo {
  /**
   * The café page's address, from this module's own, so it is right on any host.
   */
  static URL = new URL("../", import.meta.url).href;

  /**
   * Give the café's facts, with today's date and the bookable dates from the clock.
   *
   * :return: The facts as plain data.
   */
  static read() {
    const menu = [];
    for (const item of CafeData.MENU) {
      menu.push({
        name: item.name,
        kind: item.kind,
        price: item.price,
        priceText: CafeData.money(item.price),
      });
    }
    const range = TableBook.dateRange();
    return {
      name: CafeData.NAME,
      fictional: true,
      notice: CafeData.NOTICE,
      area: CafeData.AREA,
      public: true,
      openDays: "every day",
      opens: CafeData.OPENS,
      closes: CafeData.CLOSES,
      menu: menu,
      typicalSpendPerPerson: CafeData.typicalSpendPerPerson(),
      currency: CafeData.CURRENCY,
      tables: `Tables for ${CafeData.PARTY_SIZE} only, every ${CafeData.SLOT_MINUTES} minutes.`,
      today: CafeInfo.day(range.first),
      lastBookableDate: CafeInfo.day(range.last),
      url: CafeInfo.URL,
    };
  }

  /**
   * Give a date in the form the actions take and with its weekday.
   *
   * :param date: The date.
   * :return: Both forms.
   */
  static day(date) {
    return {
      date: date,
      day: Calendar.format(date),
    };
  }
}
