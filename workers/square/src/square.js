// The square: a list of public profiles, plus yes signals, shared date preferences, plans, and
// the messages of two people who both said yes.
// Profile text is untrusted, so only the output of ProfileTemplate.clean is ever stored
// or served.
import { ProfileTemplate } from "../../../site/js/profile-template.js";
import { Catfish } from "../../../site/js/catfish.js";
import { DEMO_PROFILES } from "../../../site/js/demo-data.js";
import { CHAT, ChatRules } from "../../../site/js/chat-rules.js";
import { PlanRules, TIME_SLOTS } from "../../../site/js/plan-rules.js";
import { VENUES, Venues } from "../../../site/js/venues.js";
import { Security } from "./security.js";
import { Store } from "./store.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PREFS_MAX_AGE_MS = 7 * DAY_MS;
const COUNTS_MAX_AGE_MS = 2 * DAY_MS;
const CLAIM_MS = 10 * 60 * 1000;
const NOT_OPEN = "Both people must approve an open plan before it is booked.";
const CLAIMED = "Your match is booking right now.";
const MAX_BODY_BYTES = 20 * 1024;
const MAX_LIVE_PROFILES = 100;
const PUBLISHES_PER_DAY = 20;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

/** What belongs to one pair. Only our own site's pages may read these answers. */
const PAIR_PATH = /^\/matches\/([^/]+)\/([^/]+)(?:\/(messages|block))?$/;
const NO_MATCH = "You can only write to each other after a mutual yes.";

const DEMO = new Map();
for (const profile of DEMO_PROFILES) {
  DEMO.set(profile.id, ProfileTemplate.clean(profile));
}

/** A refusal with an HTTP status. Its message is shown to the caller. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class Square {
  /** :param now: Returns the current time in milliseconds. Tests replace it. */
  constructor(now = () => Date.now()) {
    this.now = now;
  }

  /**
   * Answer one request.
   *
   * :param request: A Fetch API Request.
   * :param env: The Worker environment, with the D1 binding DB.
   * :return: A Response that always carries the CORS headers.
   */
  async handle(request, env) {
    const response = await this.answer(request, env);
    if (PAIR_PATH.test(new URL(request.url).pathname)) {
      response.headers.delete("Access-Control-Allow-Origin");
      if (env.SITE_ORIGIN) {
        response.headers.set("Access-Control-Allow-Origin", new URL(env.SITE_ORIGIN).origin);
      }
    }
    return response;
  }

  async answer(request, env) {
    try {
      return await this.route(request, new Store(env.DB), env.SITE_ORIGIN);
    } catch (error) {
      if (error instanceof HttpError) {
        return Square.json({ error: error.message }, error.status);
      }
      console.error(error);
      return Square.json({ error: "Something went wrong in the square." }, 500);
    }
  }

  /** Delete what is past its time. Runs daily from the Cron Trigger. */
  async cleanup(env) {
    const now = this.now();
    await new Store(env.DB).deleteOld(now - PREFS_MAX_AGE_MS, now - COUNTS_MAX_AGE_MS);
  }

  async route(request, store, site) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
    }
    const url = new URL(request.url);
    switch (`${request.method} ${url.pathname}`) {
      case "GET /":
        return new Response("Wingman square: public dating profiles, each one a tiny agent network. Try /profiles?list=demo\n", {
          headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" },
        });
      case "GET /profiles":
        return this.listProfiles(url, store);
      case "POST /profiles":
        return this.publish(request, url, store);
      case "POST /yes":
        return this.sayYes(request, store);
      case "GET /matches":
        return this.listMatches(request, url, store);
      case "PUT /prefs":
        return this.savePrefs(request, store);
      case "GET /prefs":
        return this.readPrefs(request, url, store);
      case "DELETE /prefs":
        return this.deletePrefs(request, url, store);
      case "PUT /plan":
        return this.savePlan(request, store);
      case "GET /plan":
        return this.readPlan(request, url, store);
      case "POST /plan/approve":
        return this.approvePlan(request, store);
      case "POST /plan/claim":
        return this.claimPlan(request, store);
      case "PUT /plan/booking":
        return this.bookPlan(request, store);
      case "DELETE /plan":
        return this.deletePlan(request, url, store);
    }
    const person = Square.personIn(url.pathname);
    if (request.method === "GET" && person !== null && site) {
      return Square.toPersonPage(person, site);
    }
    const [, from, to, part = ""] = url.pathname.match(PAIR_PATH) || [];
    switch (from && `${request.method} ${part}`) {
      case "GET messages":
        return this.readMessages(request, from, to, url, store);
      case "POST messages":
        return this.sendMessage(request, from, to, store);
      case "POST block":
        return this.block(request, from, to, store);
      case "DELETE ":
        return this.unmatch(request, from, to, store);
    }
    const file = url.pathname.match(/^\/p\/([^/]+)\/([^/]+)$/);
    if (request.method === "GET" && file) {
      return this.profileFile(file[1], file[2], store);
    }
    const profile = url.pathname.match(/^\/profiles\/([^/]+)$/);
    if (request.method === "GET" && profile) {
      return this.oneProfile(profile[1], url, store);
    }
    if (request.method === "PUT" && profile) {
      return this.updateProfile(request, profile[1], store);
    }
    if (request.method === "DELETE" && profile) {
      return this.deleteProfile(request, profile[1], store);
    }
    throw new HttpError(404, "Not found.");
  }

  /**
   * The id in an address a person may open by hand: /p/<id>, /p/<id>/ or the agent address
   * /p/<id>/<id>_profile. Agents never ask for these: they add a file name.
   *
   * :return: The id, or null for any other path.
   */
  static personIn(path) {
    const [, id, name] = path.match(/^\/p\/([^/]+)(?:\/([^/]*))?$/) || [];
    return id && (!name || name === ProfileTemplate.networkName(id)) ? id : null;
  }

  /**
   * Send a browser to the person's page on our site, which also says when they are gone. The
   * target is always our own site: the id only ever goes, encoded, after its "#".
   */
  static toPersonPage(id, site) {
    return new Response(null, { status: 302, headers: { ...CORS, Location: `${new URL(site).origin}/#p/${encodeURIComponent(id)}`, "Cache-Control": "no-store" } });
  }

  // Public endpoints

  async listProfiles(url, store) {
    const list = url.searchParams.get("list") ?? "demo";
    let people;
    if (list === "demo") {
      people = Array.from(DEMO, ([id, fields]) => ({ id: id, fields: fields }));
    } else if (list === "live") {
      people = await store.newestProfiles(MAX_LIVE_PROFILES);
    } else {
      throw new HttpError(400, "The list must be demo or live.");
    }
    return Square.json({ profiles: people.map((person) => Square.card(person, list, url.origin)) });
  }

  /** One person, for a shared link. The list holds only the newest, and a link must keep working. */
  async oneProfile(id, url, store) {
    Square.requireId(id);
    const demo = DEMO.get(id);
    const person = demo ? { id: id, fields: demo } : await store.profile(id);
    if (!person) {
      throw new HttpError(404, "No such profile.");
    }
    return Square.json({ profile: Square.card(person, demo ? "demo" : "live", url.origin) });
  }

  async profileFile(id, name, store) {
    Square.requireId(id);
    const fields = DEMO.get(id) ?? (await store.profile(id))?.fields;
    if (!fields) {
      throw new HttpError(404, "No such profile.");
    }
    const { manifest, network } = ProfileTemplate.build(id, fields);
    const files = {
      "agent-manifest.json": manifest,
      [`${ProfileTemplate.networkName(id)}.network.json`]: network,
      "links.json": { version: 1, networks: {} },
    };
    if (!Object.hasOwn(files, name)) {
      throw new HttpError(404, "Not found.");
    }
    return Square.json(files[name], 200, "public, max-age=60");
  }

  async publish(request, url, store) {
    const body = await Square.readBody(request);
    if (body.adult !== true) {
      throw new HttpError(400, "You must confirm you are 18 or over.");
    }
    const fields = Square.publicFields(body.fields);

    const now = this.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const ipDayHash = await Security.sha256(`${Security.ipKey(request.headers.get("CF-Connecting-IP") || "unknown")}|${day}`);
    if (!(await store.countPublish(ipDayHash, PUBLISHES_PER_DAY, now))) {
      throw new HttpError(429, "That's enough new profiles for today. Try again tomorrow.");
    }

    const ownerToken = Security.randomHex(32);
    const tokenHash = await Security.sha256(ownerToken);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const id = ProfileTemplate.makeId(fields.name, Security.randomHex(4));
      if (!DEMO.has(id) && (await store.addProfile(id, fields, tokenHash, now))) {
        return Square.json({ id: id, url: Square.profileUrl(url.origin, id), ownerToken: ownerToken }, 201);
      }
    }
    throw new Error("Could not find a free profile id.");
  }

  // Owner endpoints. Each one checks the bearer token first.

  /** Change a published profile. Its address and its public link stay the same. */
  async updateProfile(request, id, store) {
    const { fields } = await Square.readBody(request);
    await Square.requireOwner(request, id, store);
    await store.updateProfile(id, Square.publicFields(fields));
    return Square.json({ ok: true });
  }

  async deleteProfile(request, id, store) {
    await Square.requireOwner(request, id, store);
    await store.deleteProfile(id);
    return Square.json({ ok: true });
  }

  async sayYes(request, store) {
    const { from, to } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    Square.requireId(to);
    if (from === to) {
      throw new HttpError(400, "You can't say yes to yourself.");
    }
    // The demo flow runs in the browser, so a yes to a fictional person is not stored.
    if (DEMO.has(to)) {
      return Square.json({ ok: true, mutual: false });
    }
    if (!(await store.profile(to))) {
      throw new HttpError(404, "No such profile.");
    }
    if (await store.hasBlocked(from, to)) {
      throw new HttpError(409, "You blocked this person.");
    }
    await store.addYes(from, to, this.now());
    return Square.json({ ok: true, mutual: await store.isMutual(from, to) });
  }

  async listMatches(request, url, store) {
    const id = url.searchParams.get("id");
    await Square.requireOwner(request, id, store);
    const matches = [];
    for (const person of await store.matches(id)) {
      matches.push({ id: person.id, name: person.fields.name, url: Square.profileUrl(url.origin, person.id) });
    }
    return Square.json({ matches: matches });
  }

  async savePrefs(request, store) {
    const { from, to, prefs } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    await store.savePrefs(from, to, Square.cleanPrefs(prefs), this.now());
    return Square.json({ ok: true });
  }

  async readPrefs(request, url, store) {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    const since = this.now() - PREFS_MAX_AGE_MS;
    return Square.json({ mine: await store.prefs(from, to, since), theirs: await store.prefs(to, from, since) });
  }

  async deletePrefs(request, url, store) {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    await Square.requireOwner(request, from, store);
    Square.requireId(to);
    await store.deletePrefs(from, to);
    return Square.json({ ok: true });
  }

  // A pair's plan. The pages check it against both people's preferences (PlanRules); here
  // only its shape is checked, and that its venue is one of ours. Nobody can approve for the other person.

  async savePlan(request, store) {
    const { from, to, plan } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    const now = this.now();
    if (!(await store.savePlan(from, to, Square.cleanPlan(plan), now, now - PREFS_MAX_AGE_MS))) {
      throw new HttpError(409, "This date is already booked.");
    }
    return Square.json({ ok: true });
  }

  async readPlan(request, url, store) {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    const found = await store.plan(from, to, this.now() - PREFS_MAX_AGE_MS);
    return Square.json(found ?? { plan: null, approved: { mine: false, theirs: false }, reference: "" });
  }

  /** The caller sends the plan they saw, so a plan swapped a moment ago is never approved. */
  async approvePlan(request, store) {
    const { from, to, plan } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    if (!(await store.approvePlan(from, to, Square.cleanPlan(plan), this.now() - PREFS_MAX_AGE_MS))) {
      throw new HttpError(409, "That plan was changed, cancelled or booked. Look at it again.");
    }
    return Square.json({ ok: true });
  }

  /** One of the two gets the booking for ten minutes, before the venue's window opens. */
  async claimPlan(request, store) {
    const { from, to } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    const now = this.now();
    const since = now - PREFS_MAX_AGE_MS;
    if (!(await store.claimPlan(from, to, now, now - CLAIM_MS, since))) {
      const found = await store.plan(from, to, since);
      const open = found && !found.reference && found.approved.mine && found.approved.theirs;
      throw new HttpError(409, open ? CLAIMED : found?.reference ? "This date is already booked." : NOT_OPEN);
    }
    return Square.json({ ok: true });
  }

  /** Planning is over once a date is booked, so both people's preferences are deleted. */
  async bookPlan(request, store) {
    const { from, to, reference } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store);
    if (typeof reference !== "string" || !/^[A-Za-z0-9-]{3,24}$/.test(reference)) {
      throw new HttpError(400, "The booking reference from the venue is missing.");
    }
    const now = this.now();
    // Each venue has its own kind of reference, so no venue's answer can book another's plan.
    const found = await store.plan(from, to, now - PREFS_MAX_AGE_MS);
    if (found && !Venues.isReference(found.plan.venue, reference)) {
      throw new HttpError(400, "That reference is not from this plan's venue.");
    }
    if (!(await store.bookPlan(from, to, reference, now, now - PREFS_MAX_AGE_MS))) {
      const holder = await store.claimHolder(from, to);
      throw new HttpError(409, holder && holder !== from ? CLAIMED : holder ? NOT_OPEN : `${NOT_OPEN} Then claim the booking first.`);
    }
    await store.deletePrefs(from, to);
    return Square.json({ ok: true });
  }

  async deletePlan(request, url, store) {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    await Square.requireOwner(request, from, store);
    Square.requireId(to);
    await store.deletePlan(from, to);
    await store.deletePrefs(from, to);
    if (await store.plan(from, to, this.now() - PREFS_MAX_AGE_MS)) {
      throw new HttpError(409, "This date is already booked.");
    }
    return Square.json({ ok: true });
  }

  // Messages between two people who both said yes. from is always the caller. Someone who was
  // blocked or unmatched gets the same answer as someone who never matched.

  async readMessages(request, from, to, url, store) {
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store, NO_MATCH);
    const after = Number(url.searchParams.get("after") ?? 0);
    if (!Number.isSafeInteger(after) || after < 0) {
      throw new HttpError(400, "after must be the id of a message.");
    }
    return Square.json({ messages: await store.messages(from, to, after) });
  }

  async sendMessage(request, from, to, store) {
    const { text, key } = await Square.readBody(request);
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store, NO_MATCH);
    const clean = ChatRules.clean(text);
    const problem = ChatRules.problem(clean);
    if (problem) {
      throw new HttpError(400, problem);
    }
    if (typeof key !== "string" || !/^[a-z0-9-]{8,40}$/i.test(key)) {
      throw new HttpError(400, "The message needs a key.");
    }
    const message = await store.addMessage(from, to, key, clean, this.now(), CHAT);
    if (!message) {
      await Square.requireMutual(from, to, store, NO_MATCH);
      throw new HttpError(429, "That's a lot of messages at once. Wait a minute and try again.");
    }
    return Square.json({ message: message }, 201);
  }

  /** End the match. The other person's page then only says that it has ended. */
  async unmatch(request, from, to, store) {
    await Square.requireOwner(request, from, store);
    await Square.requireMutual(from, to, store, "There is no match to end.");
    await store.endMatch(from, to);
    return Square.json({ ok: true });
  }

  /** End the match for good. It holds on every device, because it is kept here. */
  async block(request, from, to, store) {
    await Square.requireOwner(request, from, store);
    Square.requireId(to);
    if (from === to || !(await store.profile(to))) {
      throw new HttpError(404, "No such profile.");
    }
    await store.endMatch(from, to, this.now());
    return Square.json({ ok: true });
  }

  // Checks

  /** Refuse anything that is not shaped like a profile id. */
  static requireId(id) {
    if (!Security.isId(id)) {
      throw new HttpError(404, "No such profile.");
    }
  }

  /** Refuse unless the request carries the token of this live profile. */
  static async requireOwner(request, id, store) {
    const token = Security.bearer(request);
    if (!token) {
      throw new HttpError(403, "The owner token is missing or wrong.");
    }
    Square.requireId(id);
    const profile = await store.profile(id);
    if (!profile) {
      throw new HttpError(404, "No such profile.");
    }
    if (!Security.sameHash(await Security.sha256(token), profile.tokenHash)) {
      throw new HttpError(403, "The owner token is missing or wrong.");
    }
  }

  /** Refuse unless both said yes. The message never says which yes is missing. */
  static async requireMutual(from, to, store, reason = "You can only plan a date after a mutual yes.") {
    Square.requireId(to);
    if (!(await store.isMutual(from, to))) {
      throw new HttpError(409, reason);
    }
  }

  // Input and output

  /** Read a JSON object from a request, stopping at the size limit. */
  static async readBody(request) {
    const chunks = [];
    let size = 0;
    const reader = request.body?.getReader();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new HttpError(413, "The request is too large.");
      }
      chunks.push(value);
    }
    let body = null;
    try {
      body = JSON.parse(await new Blob(chunks).text());
    } catch {
      // Handled below, together with JSON that is not an object.
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Send a JSON object.");
    }
    return body;
  }

  /** The entries of an object that are plain strings. */
  static onlyStrings(value) {
    const entries = Object.entries(value && typeof value === "object" ? value : {});
    return Object.fromEntries(entries.filter(([, item]) => typeof item === "string"));
  }

  /** Keep only plain strings and the age, so a nested value can't slip through the shared cleaner. */
  static plainFields(input) {
    return { ...Square.onlyStrings(input), age: input?.age, facts: Square.onlyStrings(input?.facts) };
  }

  /** The cleaned fields of a real person's profile, or a refusal that says what is wrong. */
  static publicFields(input) {
    if (ProfileTemplate.isMinor(input?.age)) {
      throw new HttpError(400, "Wingman is only for people aged 18 or over.");
    }
    const fields = { ...ProfileTemplate.clean(Square.plainFields(input)), fictional: false };
    const problem = ProfileTemplate.problem(fields);
    if (problem) {
      throw new HttpError(400, problem);
    }
    return fields;
  }

  /** Clean shared date preferences. Only plain strings can be time slots. */
  static cleanPrefs(input) {
    const times = Array.isArray(input?.times) ? input.times.filter((item) => typeof item === "string") : [];
    return PlanRules.cleanShared({ times: times, budget: input?.budget, area: input?.area });
  }

  /** Keep a plan's fixed fields, in a fixed order, or refuse it. */
  static cleanPlan(input) {
    const { slot, date, time, venue, pricePerPerson } = input && typeof input === "object" ? input : {};
    const good =
      typeof slot === "string" && Object.hasOwn(TIME_SLOTS, slot) &&
      PlanRules.isDate(date) &&
      typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) &&
      typeof venue === "string" && Object.hasOwn(VENUES, venue) &&
      typeof pricePerPerson === "number" && pricePerPerson >= 0 && pricePerPerson <= 200;
    if (!good) {
      throw new HttpError(400, "The plan needs a slot, date, time, venue and price per person.");
    }
    return { slot: slot, date: date, time: time, venue: venue, pricePerPerson: pricePerPerson };
  }

  static profileUrl(origin, id) {
    return `${origin}/p/${id}/${ProfileTemplate.networkName(id)}`;
  }

  /** One profile as it appears in a list. */
  static card(person, list, origin) {
    const { name, age, city, about, cares, looking, facts, fictional } = person.fields;
    return {
      id: person.id,
      url: Square.profileUrl(origin, person.id),
      list: list,
      fictional: fictional,
      name: name,
      age: age,
      city: city,
      about: about,
      cares: cares,
      looking: looking,
      facts: facts,
      flagged: Catfish.scanFields(person.fields).length > 0,
    };
  }

  static json(data, status = 200, cache = "no-store") {
    return new Response(JSON.stringify(data), {
      status: status,
      headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache },
    });
  }
}
