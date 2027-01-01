// Addresses of the other Wingman pieces. Change them here when a deployment moves.
// On a local machine (127.0.0.1 or localhost) the local servers are used instead.

import { VENUES } from "./venues.js";

const LOCAL = typeof location !== "undefined" && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);

/** Each venue's own site. */
const PAGES = {
  juniper: LOCAL ? "http://localhost:8081/" : "https://wingman-cafe.trywingman.workers.dev/",
  harbour: LOCAL ? "http://localhost:8082/" : "https://wingman-harbour.trywingman.workers.dev/",
  kiln: LOCAL ? "http://localhost:8083/" : "https://wingman-kiln.trywingman.workers.dev/",
};

export const CONFIG = {
  /** The square: profile list, profile files, yes signals, shared date preferences and plans. */
  squareUrl: LOCAL ? "http://localhost:8787" : "https://wingman-square.trywingman.workers.dev",

  /** Public venues a plan may use. Code checks a plan against this list, not the AI. */
  venues: Object.fromEntries(Object.values(VENUES).map((venue) => [venue.id, { ...venue, page: PAGES[venue.id] }])),
};
