import { SlotBook } from "./slot-book.js";
import { VenueData } from "./venue-data.js";

const {ACTIONS, WORDS} = VenueData;

/**
 * The names, words and inputs of the venue's three actions. The page's own assistant
 * (site-actions.js) and other sites (bridge/bridge-actions.js) get the same ones, so the
 * agent's instructions fit both.
 */
export const ACTION_WORDS = {
  info: {
    name: ACTIONS.info,
    description: `Read the ${WORDS.place}'s area, opening hours, prices, typical spend per person, today's date, the last bookable date and the page's link. Changes nothing. Call it before answering about the ${WORDS.place}, its prices or its hours.`,
    effect: "read",
    inputSchema: {type: "object", properties: {}, additionalProperties: false},
  },
  open: {
    name: ACTIONS.open,
    description: `List the times ${WORDS.one} is free on one to ${SlotBook.MAX_DATES} dates, with the opening hours on each date and the typical spend per person, or ok false with the reason. Changes nothing. Call it once with all the dates, before saying what is free.`,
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
          maxItems: SlotBook.MAX_DATES,
          items: {type: "string"},
          description: "The dates, each as YYYY-MM-DD.",
        },
      },
    },
  },
  book: {
    name: ACTIONS.book,
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["date", "time"],
      properties: {
        date: {type: "string", format: "date", description: "The date as YYYY-MM-DD."},
        time: {type: "string", enum: SlotBook.allTimes(), description: `A free time from ${ACTIONS.open}, as HH:MM.`},
      },
    },
  },
};
