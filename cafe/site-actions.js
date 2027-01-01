// Registers the café page's operations with the agent runtime. agent-manifest.json loads
// this module through "actions.module". Each action becomes a tool named website_<name>.
// The booking rules are in js/table-book.js. bridge/ shares actions with the same names
// and inputs with other sites.
import { App } from "./js/app.js";
import { TableBook } from "./js/table-book.js";

/**
 * Describes the page's operations as actions the assistant can call.
 */
class SiteActions {
  /**
   * Register every action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.cafeInfoAction());
    actions.register(SiteActions.openTablesAction());
    actions.register(SiteActions.bookTableAction());
  }

  /**
   * Describe the read of the café's facts.
   *
   * :return: The action definition.
   */
  static cafeInfoAction() {
    return {
      name: "get_cafe_info",
      description: "Read the café's opening hours, menu with prices, typical spend per person, today's date, the last bookable date and the page's link. Call it before answering about the café, its prices or its hours, and to work out a date such as \"Friday\".",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.cafeInfo,
    };
  }

  /**
   * Read the café's facts.
   *
   * :return: The facts.
   */
  static cafeInfo() {
    return App.page.cafeInfo();
  }

  /**
   * Describe the read of the free tables on some dates.
   *
   * :return: The action definition.
   */
  static openTablesAction() {
    return {
      name: "get_open_tables",
      description: "List the times a table for two is free on one to seven dates, with the opening hours and the typical spend per person, or ok false with the reason. Changes nothing. Call it once with all the dates, before saying what is free.",
      effect: "read",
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
      execute: SiteActions.openTables,
    };
  }

  /**
   * List the free times on some dates.
   *
   * :param args: The dates.
   * :return: The free times, or a refusal.
   */
  static openTables(args) {
    return App.page.openDays(args.dates);
  }

  /**
   * Describe the booking, which the visitor confirms in the page's own dialog.
   *
   * :return: The action definition.
   */
  static bookTableAction() {
    return {
      name: "book_table",
      description: "Book a table for two at one date and time. Call it only when the visitor asks to book a specific date and time. First call get_open_tables in the same turn and use a free time from it. The page then asks the visitor to confirm and to type a first name there, so never ask for a name. Returns the reference and what was booked, or ok false with the reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "time"],
        properties: {
          date: {
            type: "string",
            format: "date",
            description: "The date as YYYY-MM-DD.",
          },
          time: {
            type: "string",
            enum: TableBook.times(),
            description: "A free time from get_open_tables, as HH:MM.",
          },
        },
      },
      execute: SiteActions.bookTable,
    };
  }

  /**
   * Book through the same operation as the page's own form.
   *
   * :param args: The date and time.
   * :return: The receipt, or a refusal.
   */
  static bookTable(args) {
    return App.page.bookTable(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
