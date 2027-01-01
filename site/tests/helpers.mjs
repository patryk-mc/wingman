// Shared stand-ins for the unit tests. Not a test file itself.
import { WingmanPage } from "../js/app.js";
import { CONFIG } from "../js/config.js";
import { PlanRules } from "../js/plan-rules.js";
import { ProfileTemplate } from "../js/profile-template.js";
import { DEMO_PROFILES } from "../js/demo-data.js";

export const SQUARE = "https://square.example";

/** A Wednesday at noon, local time. */
export const NOW = () => new Date(2026, 10, 11, 12, 0, 0);

export const ME = {
  name: "Riley",
  city: "Lisbon",
  about: "Curious and easy to talk to.",
  cares: "Close friends and keeping promises.",
  looking: "Someone kind and funny.",
  facts: { smoking: "no", kids: "open", pets: "none", moving: "open", drinks: "social" },
};

export const LIVE = {
  id: "jo_ab12",
  url: `${SQUARE}/p/jo_ab12/jo_ab12_profile`,
  name: "Jo",
  city: "Lisbon",
  about: "Plays the cello badly.",
  cares: "Good neighbours.",
  looking: "Someone patient.",
  facts: { smoking: "no", kids: "open" },
};

export const COFFEE_REPORT = [
  "COMMON: Both like long dinners.",
  "DOUBT: One goes out more than the other.",
  "TALK: food | running | dogs",
  "VERDICT: COFFEE",
  "WHY: They want the same thing.",
  "UNKNOWN: How they handle conflict.",
].join("\n");

export function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items: items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

/** The square's API, as workers/square/README.md describes it, for one owner: "riley_0001". */
export class FakeSquare {
  constructor() {
    this.requests = [];
    this.demo = DEMO_PROFILES.map((profile) => ({
      ...ProfileTemplate.clean(profile),
      id: profile.id,
      list: "demo",
      url: `${SQUARE}/p/${profile.id}/${profile.id}_profile`,
      flagged: false,
    }));
    this.live = [{ ...LIVE }];
    this.token = "owner-token-1";
    this.theySaidYes = false;
    this.iSaidYes = false;
    this.mine = null;
    this.theirs = null;
    this.plan = null; // the pair's {plan, approved: {mine, theirs}, reference}, as GET /plan gives it
    this.claimedBy = ""; // "me", "them" or nobody
    this.messages = []; // between the two, as the owner sees them: {id, mine, text, at, key}
    this.blocked = false; // true once the owner blocked them
    this.down = false;
    this.refuse = null;
    this.fetch = this.fetch.bind(this);
  }

  /** The requests made with this method to this path. */
  made(method, path) {
    return this.requests.filter((request) => request.method === method && request.path === path);
  }

  async fetch(address, options = {}) {
    const url = new URL(address);
    const request = {
      method: options.method || "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      authorization: options.headers?.Authorization || "",
      body: options.body ? JSON.parse(options.body) : null,
    };
    this.requests.push(request);
    if (this.down) {
      throw new TypeError("Failed to fetch");
    }
    if (this.refuse) {
      return Response.json({ error: this.refuse.error }, { status: this.refuse.status });
    }
    const route = `${request.method} ${request.path}`;
    if (route === "GET /profiles") {
      return Response.json({ profiles: request.query.list === "live" ? this.live : this.demo });
    }
    const one = request.method === "GET" && request.path.match(/^\/profiles\/(\w+)$/)?.[1];
    if (one) {
      const profile = [...this.demo, ...this.live].find((person) => person?.id === one);
      return profile ? Response.json({ profile: { list: "live", ...profile } }) : Response.json({ error: "No such profile." }, { status: 404 });
    }
    if (route === "POST /profiles") {
      return Response.json({ id: "riley_0001", url: `${SQUARE}/p/riley_0001/riley_0001_profile`, ownerToken: this.token }, { status: 201 });
    }
    if (request.authorization !== `Bearer ${this.token}`) {
      return Response.json({ error: "The owner token is missing or wrong." }, { status: 403 });
    }
    if (request.path.startsWith(`/matches/riley_0001/${LIVE.id}`)) {
      return this.pair(request);
    }
    switch (route) {
      case "PUT /profiles/riley_0001":
      case "DELETE /profiles/riley_0001":
        return Response.json({ ok: true });
      case "POST /yes":
        if (this.blocked) {
          return Response.json({ error: "You blocked this person." }, { status: 409 });
        }
        this.iSaidYes = true;
        return Response.json({ ok: true, mutual: this.theySaidYes });
      case "GET /matches":
        return Response.json({ matches: this.iSaidYes && this.theySaidYes ? [{ id: LIVE.id, name: LIVE.name, url: LIVE.url }] : [] });
      case "PUT /prefs":
        this.mine = request.body.prefs;
        return Response.json({ ok: true });
      case "GET /prefs":
        return Response.json({ mine: this.mine, theirs: this.theirs });
      case "DELETE /prefs":
        this.mine = null;
        this.theirs = null;
        return Response.json({ ok: true });
      case "PUT /plan":
        if (this.plan?.reference) {
          return FakeSquare.conflict();
        }
        this.plan = { plan: request.body.plan, approved: { mine: false, theirs: false }, reference: "" };
        return Response.json({ ok: true });
      case "GET /plan":
        return Response.json(this.plan || { plan: null, approved: { mine: false, theirs: false }, reference: "" });
      case "POST /plan/approve":
        if (!this.plan || this.plan.reference || JSON.stringify(this.plan.plan) !== JSON.stringify(request.body.plan)) {
          return FakeSquare.conflict();
        }
        this.plan.approved.mine = true;
        return Response.json({ ok: true });
      case "POST /plan/claim":
        if (!this.plan?.approved.mine || !this.plan.approved.theirs || this.plan.reference) {
          return FakeSquare.conflict();
        }
        if (this.claimedBy === "them") {
          return Response.json({ error: "Your match is booking right now." }, { status: 409 });
        }
        this.claimedBy = "me";
        return Response.json({ ok: true });
      case "PUT /plan/booking":
        if (!this.plan?.approved.mine || !this.plan.approved.theirs || this.plan.reference || this.claimedBy !== "me") {
          return FakeSquare.conflict();
        }
        this.plan.reference = request.body.reference;
        this.mine = null;
        this.theirs = null;
        return Response.json({ ok: true });
      case "DELETE /plan":
        if (this.plan?.reference) {
          return FakeSquare.conflict();
        }
        this.plan = null;
        this.mine = null;
        this.theirs = null;
        return Response.json({ ok: true });
    }
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  /** The messages of the pair, and the end of their match. */
  pair({ method, path, query, body }) {
    if (path.endsWith("/block")) {
      this.blocked = true;
      this.end();
      return Response.json({ ok: true });
    }
    if (!this.iSaidYes || !this.theySaidYes) {
      return Response.json({ error: "You can only write to each other after a mutual yes." }, { status: 409 });
    }
    if (method === "DELETE") {
      this.end();
      return Response.json({ ok: true });
    }
    if (method === "GET") {
      return Response.json({ messages: this.messages.filter((message) => message.id > Number(query.after)) });
    }
    const known = this.messages.find((message) => message.key === body.key);
    return Response.json({ message: known ?? this.write(body.text, true, body.key) }, { status: 201 });
  }

  /** Add a message, from the owner or from the other person. */
  write(text, mine = false, key = "") {
    const message = { id: (this.messages.at(-1)?.id ?? 0) + 1, mine: mine, text: text, at: NOW().getTime(), key: key };
    this.messages.push(message);
    return message;
  }

  /** Either of them ended the match. */
  end() {
    this.iSaidYes = false;
    this.theySaidYes = false;
    this.messages = [];
  }

  static conflict() {
    return Response.json({ error: "The plan moved on." }, { status: 409 });
  }
}

export function makePage(options = {}) {
  const square = new FakeSquare();
  const storage = options.storage || memoryStorage();
  const page = new WingmanPage({ storage: storage, fetch: square.fetch, squareUrl: SQUARE, now: NOW });
  return { page: page, square: square, storage: storage };
}

/** Save a date with a profile, as DateNight.run does. */
export function giveDate(page, id, verdict = "coffee") {
  const profile = page.findProfile(id);
  page.saveDate(profile, {
    rounds: [{ request: "Riley says hello. What do they enjoy?", answer: "They enjoy long dinners." }],
    report: { ok: true, common: "Dinners", doubt: "", talk: ["food"], verdict: verdict, why: "Alike.", unknown: "Much.", raw: "" },
  });
  return profile;
}

/** Take a demo person to a mutual yes with both sides' preferences shared. */
export async function matchWithMaya(page) {
  const maya = giveDate(page, "maya");
  await page.sayYes("maya", "you");
  await page.sayYes("maya", "match");
  await page.share("maya", { times: ["sat_afternoon", "wed_evening"], budget: 12, area: "Riverside" }, "you");
  await page.share("maya", WingmanPage.demoShared(maya), "match");
  return maya;
}

/** A plan for Maya that passes every rule. 14 November 2026 is a Saturday. */
export const GOOD_PLAN = { profileId: "maya", slot: "sat_afternoon", date: "2026-11-14", time: "15:00", venue: "juniper", pricePerPerson: 9 };

/**
 * What a venue's own free-times action returns.
 *
 * :param id: The venue's id.
 * :param days: {date: [free times]}, or {date: null} for a closed day.
 * :param change: Fields to put in the result instead.
 */
export function venueResult(id, days, price = 9, change = {}) {
  const venue = CONFIG.venues[id];
  return {
    ok: true, name: venue.name, fictional: true, public: true, area: venue.area, partySize: 2, typicalSpendPerPerson: price, currency: "EUR",
    days: Object.entries(days).map(([date, times]) => {
      const hours = PlanRules.hoursOn(venue, new Date(`${date}T00:00:00Z`).getUTCDay());
      return times ? { date: date, day: date, open: true, opens: hours?.[0] ?? "18:00", closes: hours?.[1] ?? "22:30", freeTimes: times } : { date: date, day: date, open: false, freeTimes: [] };
    }),
    ...change,
  };
}

/** Let a venue's agent answer in a page, as js/date.js does it from the runtime. With no result it only talks. */
export function venueSays(page, id, ...results) {
  page.askVenue(id);
  for (const result of results) {
    page.hearAction(id, true, result);
  }
  page.hearVenue(id, "Here is what we have.");
}

/** Juniper Café gives what GOOD_PLAN needs. */
export function cafeSays(page) {
  venueSays(page, "juniper", venueResult("juniper", { "2026-11-14": ["14:30", "15:00", "16:00"] }));
}

/** Publish the visitor, load the live list and reach a mutual yes with LIVE. */
export async function matchWithLive(page, square) {
  page.setMyFields(ME);
  await page.publish(true);
  await page.refreshProfiles();
  const profile = giveDate(page, LIVE.id);
  square.theySaidYes = true;
  await page.sayYes(LIVE.id);
  return profile;
}
