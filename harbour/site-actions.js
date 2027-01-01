// Registers the page's operations with the agent runtime. agent-manifest.json loads this
// module through "actions.module". Each action becomes a tool named website_<name>. The
// booking rules are in js/slot-book.js. bridge/ shares actions with the same names and
// inputs with other sites.
import { App } from "./js/app.js";
import { ACTION_WORDS } from "./js/venue-actions.js";
import { VenueData } from "./js/venue-data.js";

const {ACTIONS, WORDS} = VenueData;

// The runtime calls the module's registerActions export.
export function registerActions(actions) {
  actions.register({...ACTION_WORDS.info, execute: () => App.page.info()});
  actions.register({...ACTION_WORDS.open, execute: (args) => App.page.openDays(args.dates)});
  actions.register({
    ...ACTION_WORDS.book,
    description: `Book ${WORDS.one} at one date and time. Call it only when the visitor asks to book a specific date and time. First call ${ACTIONS.open} in the same turn and use a free time from it. The page then asks the visitor to confirm and to type a first name there, so never ask for a name. Returns the reference and what was booked, or ok false with the reason.`,
    execute: (args) => App.page.book(args),
  });
}
