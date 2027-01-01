// The actions this café shares with other agent sites, through its action bridge.
// bridge/agent-manifest.json loads this module in a frame on the café's origin, which has
// no page. Each action has the name and input of the page's own (site-actions.js), so the
// network's instructions fit both. The booking is in booking-window.js.
import { CafeInfo } from "../js/cafe-info.js";
import { NoBookings } from "../js/saved-bookings.js";
import { TableBook } from "../js/table-book.js";
import { BookingWindow } from "./booking-window.js";

// CHANGE THIS when the main Wingman site's address changes: the only sites whose visitors
// may book a table here from their own chat. Exact origins, with no path and no final "/".
// The first is the main Wingman site's production origin. The second is that site served
// on this machine for local checks. Never put "*" here.
const BOOKING_CALLERS = [
  "https://wingman-date.trywingman.workers.dev",
  "http://127.0.0.1:8080",
];

/**
 * Shares two reads with every site, and a booking with the sites in BOOKING_CALLERS.
 */
class BridgeActions {
  /**
   * Every site on the web. The two reads return only what the public page shows.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads and the booking.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.cafeInfoAction());
    actions.register(BridgeActions.openTablesAction());
    actions.register(BookingWindow.definition(BOOKING_CALLERS));
  }

  /**
   * Describe the shared read of the café's facts.
   *
   * :return: The action definition.
   */
  static cafeInfoAction() {
    return {
      name: "get_cafe_info",
      description: "Read the café's area, opening hours, menu with prices, typical spend per person, today's date, the last bookable date and the page's link. Changes nothing. Call it before answering about the café, its prices or its hours.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: CafeInfo.read,
    };
  }

  /**
   * Describe the shared read of the free tables on some dates.
   *
   * :return: The action definition.
   */
  static openTablesAction() {
    return {
      name: "get_open_tables",
      description: "List the times a table for two is free on one to seven dates, with the opening hours and the typical spend per person, or ok false with the reason. Changes nothing. Call it once with all the dates, before saying what is free.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["dates"],
        properties: {
          // No "format" here: the site's own check refuses a bad date with a reason.
          dates: {
            type: "array",
            minItems: 1,
            maxItems: TableBook.MAX_DATES,
            items: {type: "string"},
            description: "The dates, each as YYYY-MM-DD.",
          },
        },
      },
      execute: BridgeActions.openTables,
    };
  }

  /**
   * List the free times without this visitor's own bookings: every site may call this, and
   * a booking is the visitor's business. The booking window checks those too.
   *
   * :param args: The dates.
   * :return: The free times, or a refusal.
   */
  static openTables(args) {
    return new TableBook(new NoBookings()).openDays(args.dates);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
