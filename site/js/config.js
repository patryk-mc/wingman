// Addresses of the other Wingman pieces. Change them here when a deployment moves.
// On a local machine (127.0.0.1 or localhost) the local servers are used instead.

const LOCAL = typeof location !== "undefined" && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);

export const CONFIG = {
  /** The square: profile list, profile files, yes signals, shared date preferences and plans. */
  squareUrl: LOCAL ? "http://localhost:8787" : "https://wingman-square.trywingman.workers.dev",

  /** Public venues a plan may use. Code checks a plan against this list, not the AI. */
  venues: {
    juniper: {
      id: "juniper",
      name: "Juniper Café",
      fictional: true,
      public: true,
      area: "Old town",
      opens: "09:00",
      closes: "20:00",
      page: LOCAL ? "http://localhost:8081/" : "https://wingman-cafe.trywingman.workers.dev/",
    },
  },
};
