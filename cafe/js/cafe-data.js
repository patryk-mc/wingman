/**
 * The fictional café's facts: its name, hours, booking limits and menu.
 *
 * The page, the assistant's actions and the action bridge all read them from here.
 */
export class CafeData {
  static NAME = "Juniper Café";
  static AREA = "Old town";
  static OPENS = "09:00";
  static CLOSES = "20:00";
  static CURRENCY = "EUR";

  /** Every table seats two, and one can be booked every 30 minutes. */
  static PARTY_SIZE = 2;
  static SLOT_MINUTES = 30;
  static MAX_DAYS_AHEAD = 60;

  /** Kept free of other guests, so a morning, an afternoon and an evening always have a table. */
  static KEPT_FREE = ["11:00", "15:30", "19:00"];

  /** On Saturdays and Sundays the regulars have these tables: the first of the busy hours. */
  static WEEKEND_REGULARS = ["10:00", "14:00"];

  static NOTICE = "Juniper Café is a fictional café made for the Wingman demo. Bookings here are not real.";

  /** The menu. Prices are in euros. */
  static MENU = [
    {id: "espresso", name: "Espresso", kind: "drink", price: 2.4},
    {id: "filter-coffee", name: "Filter coffee", kind: "drink", price: 3},
    {id: "flat-white", name: "Flat white", kind: "drink", price: 3.6},
    {id: "pot-of-tea", name: "Pot of tea", kind: "drink", price: 3.4},
    {id: "hot-chocolate", name: "Hot chocolate", kind: "drink", price: 3.8},
    {id: "carrot-cake", name: "Carrot cake", kind: "cake", price: 4.8},
    {id: "lemon-cake", name: "Lemon drizzle cake", kind: "cake", price: 4.6},
    {id: "brownie", name: "Walnut brownie", kind: "cake", price: 4.2},
    {id: "brunch-plate", name: "Brunch plate", kind: "food", price: 11.5},
    {id: "cheese-toastie", name: "Cheese toastie", kind: "food", price: 7.2},
  ];

  /**
   * Work out what one person usually spends on a coffee date: an average drink plus an
   * average cake, rounded to a whole euro.
   *
   * :return: The amount in euros.
   */
  static typicalSpendPerPerson() {
    return Math.round(CafeData.averagePrice("drink") + CafeData.averagePrice("cake"));
  }

  /**
   * Average the prices of one kind of menu item.
   *
   * :param kind: "drink", "cake" or "food".
   * :return: The average price in euros.
   */
  static averagePrice(kind) {
    let total = 0;
    let count = 0;
    for (const item of CafeData.MENU) {
      if (item.kind === kind) {
        total += item.price;
        count += 1;
      }
    }
    return total / count;
  }

  /**
   * Write a price as the page shows it.
   *
   * :param price: The price in euros.
   * :return: The text, such as "€3.60".
   */
  static money(price) {
    return `€${price.toFixed(2)}`;
  }
}
