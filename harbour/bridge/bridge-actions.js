// The actions this venue shares with other agent sites, through its action bridge.
// bridge/agent-manifest.json loads this module in a frame on this site's origin, which has
// no page. Each action has the name and input of the page's own (site-actions.js), so the
// network's instructions fit both. The booking is in booking-window.js.
import { NoBookings } from "../js/saved-bookings.js";
import { SlotBook } from "../js/slot-book.js";
import { ACTION_WORDS } from "../js/venue-actions.js";
import { VenueInfo } from "../js/venue-info.js";
import { BookingWindow } from "./booking-window.js";

// CHANGE THIS when the main Wingman site's address changes: the only sites whose visitors
// may book here from their own chat. Exact origins, with no path and no final "/". The
// first is the main Wingman site's production origin. The second is that site served on
// this machine for local checks. Never put "*" here.
const BOOKING_CALLERS = [
  "https://wingman-date.trywingman.workers.dev",
  "http://127.0.0.1:8080",
];

/** The two reads return only what the public page shows, so every site may call them. */
const EVERY_SITE = {availability: "bridge", callerOrigins: ["*"]};

// The bridge calls the module's registerActions export.
export function registerActions(actions) {
  actions.register({...ACTION_WORDS.info, ...EVERY_SITE, execute: () => VenueInfo.read()});
  // Without this visitor's own bookings, which are the visitor's business. The booking
  // window checks those too.
  actions.register({...ACTION_WORDS.open, ...EVERY_SITE, execute: (args) => new SlotBook(new NoBookings()).openDays(args.dates)});
  actions.register(BookingWindow.definition(BOOKING_CALLERS));
}
