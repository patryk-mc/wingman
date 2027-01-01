// The page object: everything Wingman knows and can do in this browser. The page's own
// buttons and the assistant's website_* actions both call these methods, so there is
// one set of rules. Nothing here touches the DOM; js/ui.js draws it.

import { CONFIG } from "./config.js";
import { DEMO_PROFILES, DEMO_SHARED } from "./demo-data.js";
import { DEALBREAKERS, Dealbreakers } from "./dealbreakers.js";
import { PlanRules } from "./plan-rules.js";
import { FACTS, ProfileTemplate, TEXT_FIELDS } from "./profile-template.js";
import { Catfish } from "./catfish.js";
import { CHAT } from "./chat-rules.js";
import { Messages } from "./messages.js";
import { SCORES } from "./report.js";

export const STORAGE_KEY = "wingman.v1";

/** How often a real match is looked up while the visitor waits, and how far errors slow it down. */
const REFRESH_EVERY_MS = 8_000;
const REFRESH_MAX_SLOWDOWN = 16;

/** A booking reference as Juniper Café makes them, such as "JUN-7KQ2". */
const REFERENCES = /\bJUN-[A-Z0-9]{4}\b/gi;

/** The assistant's shortlist: how many people, and how long the reason for each may be. */
const MAX_PICKS = 3;
const MAX_REASON = 160;
/** A visitor's message that asks for people to meet, such as "find me someone who likes hiking". */
const ASKS_FOR_SOMEONE = /\b(find|show|pick|suggest|recommend|get)\b.{0,20}\b(someone|somebody|anyone|people|person|picks)\b/i;

/** How much of a person's own words the assistant sees in the list. */
const MAX_SUMMARY = 110;
/** How many published people the assistant's list holds, so that it stays short. */
const MAX_LIVE_FOR_AGENT = 12;

/** The end of a public link to someone's page here, such as "#p/ana_1f2e3d4c". */
const PUBLIC_LINK = /^#p\/([a-z0-9_]{1,40})$/;

/** What a model writes in a field it has no words for. */
const NO_ANSWER = /^\W*(ask me|unknown|not (given|sure|specified|provided|mentioned)|n\/?a|none|null|undefined)\W*$/i;

/** An in-memory stand-in for localStorage, used when the browser has none (and in tests). */
class MemoryStorage {
  constructor() {
    this.items = new Map();
  }

  getItem(key) {
    return this.items.has(key) ? this.items.get(key) : null;
  }

  setItem(key, value) {
    this.items.set(key, String(value));
  }

  removeItem(key) {
    this.items.delete(key);
  }
}

export class WingmanPage {
  /**
   * :param options: {storage, fetch, squareUrl, now}. All optional; tests pass stand-ins.
   */
  constructor(options = {}) {
    this.storage = options.storage || WingmanPage.browserStorage();
    this.fetch = options.fetch || ((...args) => globalThis.fetch(...args));
    this.squareUrl = (options.squareUrl || CONFIG.squareUrl).replace(/\/$/, "");
    this.now = options.now || (() => new Date());
    this.listeners = [];
    this.profiles = WingmanPage.demoProfiles(this.squareUrl);
    this.squareReached = false;
    this.publishing = false;
    this.planning = false; // true while the chat answers a request for a plan or a booking
    this.venueAnswers = []; // what venues' agents said in this visit, for recordBooking
    this.changes = 0; // counts saves, so a slow background refresh can't undo a newer step
    this.autoRefresh = null; // the running background refresh, see startAutoRefresh()
    this.picks = []; // the assistant's shortlist in this visit, as [{profileId, reason}]
    this.opened = new Map(); // published people opened by their link in this visit, by profile url
    this.onProposeDate = null; // set by the page: (profile) => {ok, reason?}, shows the person's card
    this.onDraft = null; // set by the page: () => {}, after the assistant filled in profile fields
    this.state = this.load();
    this.messages = new Messages(this); // what two people who both said yes write to each other
  }

  static browserStorage() {
    try {
      globalThis.localStorage.getItem(STORAGE_KEY);
      return globalThis.localStorage;
    } catch {
      return new MemoryStorage();
    }
  }

  /** The bundled fictional people, addressed at the square. */
  static demoProfiles(squareUrl) {
    const out = [];
    for (const profile of DEMO_PROFILES) {
      const fields = ProfileTemplate.clean(profile);
      out.push({
        ...fields,
        id: profile.id,
        list: "demo",
        url: `${squareUrl}/p/${profile.id}/${ProfileTemplate.networkName(profile.id)}`,
        flagged: Catfish.scanFields(fields).length > 0,
      });
    }
    return out;
  }

  // ---------------------------------------------------------------- storage

  static emptyState() {
    return {
      me: { fields: ProfileTemplate.clean({}), published: null },
      dealbreakers: [],
      selected: "",
      passed: [],
      role: "you",
      dates: {},
      yes: {},
      shared: {},
      plans: {},
      chats: {}, // with other people's wingmen only, as {url: [{id, mine, text, at}]}
      read: {}, // the last message seen, by profile url
      ended: [], // the profile urls of matches that are over
    };
  }

  load() {
    const state = WingmanPage.emptyState();
    try {
      const saved = JSON.parse(this.storage.getItem(STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        Object.assign(state, saved);
        state.me = { ...WingmanPage.emptyState().me, ...(saved.me || {}) };
        state.me.fields = ProfileTemplate.clean(state.me.fields);
        state.dealbreakers = Dealbreakers.clean(state.dealbreakers);
        WingmanPage.dropDamaged(state);
      }
    } catch {
      // A damaged save starts fresh.
      return WingmanPage.emptyState();
    }
    return state;
  }

  /** Drop the parts of a saved state that don't have the shape this page writes. */
  static dropDamaged(state) {
    const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
    const keep = (value, good) => Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter(([key, item]) => isObject(item) && good(item, key)));
    const { published } = state.me;
    if (!isObject(published) || ![published.id, published.url, published.ownerToken].every((value) => typeof value === "string")) {
      state.me.published = null;
    }
    state.selected = typeof state.selected === "string" ? state.selected : "";
    state.passed = Array.isArray(state.passed) ? state.passed.filter((url) => typeof url === "string") : [];
    state.role = state.role === "match" ? "match" : "you";
    for (const date of Object.values(isObject(state.dates) ? state.dates : {})) {
      // Dates used to have one question and one answer.
      if (isObject(date) && !date.rounds && typeof date.answer === "string") {
        date.rounds = [{ request: date.request, answer: date.answer }];
      }
    }
    const isRound = (round) => isObject(round) && typeof round.request === "string" && typeof round.answer === "string";
    state.dates = keep(state.dates, (date, url) => isObject(date.profile) && date.profile.url === url && typeof date.profile.id === "string"
      && typeof date.profile.name === "string" && isObject(date.report) && Array.isArray(date.report.talk)
      && Array.isArray(date.rounds) && date.rounds.every(isRound));
    state.yes = keep(state.yes, () => true);
    state.shared = keep(state.shared, () => true);
    for (const shared of Object.values(state.shared)) {
      shared.you = shared.you ? PlanRules.cleanShared(shared.you) : null;
      shared.match = shared.match ? PlanRules.cleanShared(shared.match) : null;
    }
    state.plans = keep(state.plans, (plan) => isObject(plan.approved) && Object.hasOwn(CONFIG.venues, plan.venue));
    const isMessage = (message) => isObject(message) && Number.isInteger(message.id) && typeof message.text === "string";
    state.chats = Object.fromEntries(Object.entries(isObject(state.chats) ? state.chats : {})
      .filter(([, chat]) => Array.isArray(chat) && chat.every(isMessage)).map(([url, chat]) => [url, chat.slice(-CHAT.kept)]));
    state.read = Object.fromEntries(Object.entries(isObject(state.read) ? state.read : {}).filter(([, id]) => Number.isInteger(id)));
    state.ended = Array.isArray(state.ended) ? state.ended.filter((url) => typeof url === "string") : [];
  }

  /** Take in what another tab saved, so this tab's next save doesn't undo it. */
  reload() {
    this.changes += 1;
    this.state = this.load();
    this.notify();
  }

  save() {
    this.changes += 1;
    this.store();
    this.notify();
  }

  /** Write the state to this browser, without telling the page. */
  store() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage is full or blocked. The page keeps its state until it is closed.
    }
  }

  /**
   * Forget everything this browser keeps for the visitor. A published profile is deleted
   * from the square first, because its only key is in here.
   *
   * :return: {ok: true}, or {ok: false, reason} when nothing was cleared.
   */
  async forget() {
    if (this.state.me.published) {
      const result = await this.unpublish();
      if (!result.ok) {
        return { ok: false, reason: `Nothing was cleared, because your published profile could not be deleted. ${result.reason}` };
      }
    }
    this.stopAutoRefresh();
    this.messages.stopPolling();
    this.messages.reset();
    this.changes += 1;
    this.state = WingmanPage.emptyState();
    this.picks = [];
    this.venueAnswers = [];
    this.opened.clear();
    try {
      this.storage.removeItem(STORAGE_KEY);
    } catch {
      // Storage is blocked, so nothing was kept there.
    }
    return { ok: true };
  }

  notify() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** Call a function after every change. */
  onChange(listener) {
    this.listeners.push(listener);
  }

  // ---------------------------------------------------------------- my profile

  /** Save the visitor's own profile fields in this browser. */
  setMyFields(input) {
    this.state.me.fields = ProfileTemplate.clean({ ...input, fictional: false });
    this.save();
    return { ok: true, fields: this.state.me.fields };
  }

  /** Save the visitor's private dealbreakers in this browser. */
  setDealbreakers(ids) {
    this.state.dealbreakers = Dealbreakers.clean(ids);
    this.save();
    return { ok: true };
  }

  /**
   * Publish the visitor's profile to the square's live list.
   *
   * :param adult: True when the visitor confirmed they are 18 or over.
   * :return: {ok: true, url} or {ok: false, reason}.
   */
  async publish(adult) {
    const fields = this.state.me.fields;
    if (adult !== true) {
      return { ok: false, reason: ProfileTemplate.problem(fields) || "You must confirm you are 18 or over." };
    }
    const problem = this.publicProblem();
    if (problem) {
      return { ok: false, reason: problem };
    }
    if (this.state.me.published) {
      return { ok: false, reason: "Your profile is already published. Delete it first to publish a new one." };
    }
    // A second profile would replace the first one's token, and nobody could delete that one.
    if (this.publishing) {
      return { ok: false, reason: "Your profile is being published." };
    }
    this.publishing = true;
    try {
      const response = await this.fetch(`${this.squareUrl}/profiles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: fields, adult: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { ok: false, reason: data.error || "The square refused the profile." };
      }
      this.state.me.published = { id: data.id, url: data.url, ownerToken: data.ownerToken };
      this.save();
      return { ok: true, url: data.url };
    } catch {
      return { ok: false, reason: "The square could not be reached. Your profile is still saved in this browser." };
    } finally {
      this.publishing = false;
    }
  }

  /** Delete the visitor's published profile from the square. */
  /** Why the visitor's profile can't be public as it is, or "". */
  publicProblem() {
    const fields = this.state.me.fields;
    return ProfileTemplate.problem(fields)
      || (Catfish.scanFields(fields).length ? "Your profile text looks like instructions, a link or contact details. Remove them and try again." : "");
  }

  /** Put the visitor's saved text on their public page. The link to it stays the same. */
  async publishChanges() {
    const { published, fields } = this.state.me;
    const problem = published ? this.publicProblem() : "Your profile is not published.";
    if (problem) {
      return { ok: false, reason: problem };
    }
    try {
      const response = await this.fetch(`${this.squareUrl}/profiles/${published.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${published.ownerToken}` },
        body: JSON.stringify({ fields: fields }),
      });
      const data = await response.json();
      return response.ok ? { ok: true } : { ok: false, reason: data.error || "The square refused the change." };
    } catch {
      return { ok: false, reason: "The square could not be reached. Your changes are still saved in this browser." };
    }
  }

  async unpublish() {
    const published = this.state.me.published;
    if (!published) {
      return { ok: false, reason: "Your profile is not published." };
    }
    try {
      const response = await this.fetch(`${this.squareUrl}/profiles/${published.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${published.ownerToken}` },
      });
      if (!response.ok && response.status !== 404) {
        return { ok: false, reason: "The square refused to delete the profile." };
      }
    } catch {
      return { ok: false, reason: "The square could not be reached. Try again." };
    }
    this.state.me.published = null;
    // The square deleted every yes, preference and plan of this profile with it. A booked
    // table still stands at the venue, so its details stay in this browser.
    for (const [url, date] of Object.entries(this.state.dates)) {
      if (date.profile.list === "live") {
        delete this.state.chats[url];
      }
      if (date.profile.list === "live" && this.state.plans[url]?.status !== "booked") {
        delete this.state.yes[url];
        delete this.state.shared[url];
        delete this.state.plans[url];
      }
    }
    // The messages with real people went with the profile. A new profile starts with nobody.
    this.messages.reset();
    this.state.ended = [];
    this.save();
    return { ok: true };
  }

  // ---------------------------------------------------------------- the square

  /**
   * Load everyone in the square: the made-up people, and the real people who published.
   * Published profiles are public, so every visitor gets both lists.
   *
   * :return: The profiles now known.
   */
  async refreshProfiles() {
    const profiles = WingmanPage.demoProfiles(this.squareUrl);
    try {
      const seen = new Set();
      const loaded = [];
      for (const list of ["demo", "live"]) {
        const response = await this.fetch(`${this.squareUrl}/profiles?list=${list}`);
        if (!response.ok) {
          throw new Error("The square refused the list.");
        }
        const data = await response.json();
        for (const entry of Array.isArray(data.profiles) ? data.profiles : []) {
          const profile = WingmanPage.cleanListed(entry, list);
          if (profile && !seen.has(profile.url) && profile.id !== this.state.me.published?.id) {
            seen.add(profile.url);
            loaded.push(profile);
          }
        }
      }
      if (loaded.length) {
        profiles.length = 0;
        profiles.push(...loaded);
      }
      this.squareReached = true;
    } catch {
      this.squareReached = false;
    }
    // The list holds only the newest people. Ask about anyone else this browser knows.
    const met = Object.values(this.state.dates).map((date) => date.profile).filter((profile) => profile.list === "live");
    const gone = new Set();
    for (const known of [...met, ...this.opened.values()]) {
      if (profiles.some((p) => p.url === known.url) || gone.has(known.url) || known.id === this.state.me.published?.id) {
        continue;
      }
      const found = this.squareReached ? await this.lookUp(known.id) : { ok: false };
      if (found.gone) {
        gone.add(known.url);
      } else {
        profiles.push(found.ok ? found.profile : known);
      }
    }
    for (const url of gone) {
      this.opened.delete(url);
    }
    // From here on nothing waits, so nobody who was added meanwhile gets lost.
    for (const person of this.opened.values()) {
      if (!profiles.some((p) => p.url === person.url)) {
        profiles.push(person);
      }
    }
    const added = this.profiles.concat(Object.values(this.state.dates).map((date) => date.profile));
    for (const outside of added) {
      if (outside.list === "outside" && !profiles.some((p) => p.url === outside.url)) {
        profiles.push(outside);
      }
    }
    // Someone may delete their profile after booking. The booking is still on, so their card stays.
    for (const [url, plan] of Object.entries(this.state.plans)) {
      const person = this.state.dates[url]?.profile;
      if (plan.status === "booked" && person?.list === "live" && !profiles.some((p) => p.url === url)) {
        profiles.push({ ...person, gone: gone.has(url) });
      }
    }
    this.profiles = profiles;
    if (!this.findProfile(this.state.selected)) {
      const first = profiles.find((profile) => !profile.flagged) || profiles[0];
      this.state.selected = first ? first.id : "";
    }
    // The page brings a new list on screen, so an unchanged one stays the same array.
    const here = this.picks.filter((pick) => !WingmanPage.cannotMeet(this.findProfile(pick.profileId)));
    this.picks = here.length === this.picks.length ? this.picks : here;
    this.save();
    return this.profiles;
  }

  /** Clean one entry of the square's list. Its text is untrusted. */
  static cleanListed(entry, list) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !/^[a-z0-9_]{1,40}$/.test(entry.id)) {
      return null;
    }
    let url = "";
    try {
      url = new URL(String(entry.url)).href;
    } catch {
      return null;
    }
    if (!/^https?:/.test(url)) {
      return null;
    }
    const fields = ProfileTemplate.clean(entry);
    return {
      ...fields,
      fictional: list === "demo",
      id: entry.id,
      list: list,
      url: url,
      flagged: Catfish.scanFields(fields).length > 0,
    };
  }

  /**
   * Ask the square for one person.
   *
   * :param id: The profile id.
   * :return: {ok: true, profile}, or {ok: false, gone} where gone is true when the square
   *   has nobody by that id (any more), and false when it gave no usable answer.
   */
  async lookUp(id) {
    if (!id) {
      return { ok: false, gone: true };
    }
    try {
      const response = await this.fetch(`${this.squareUrl}/profiles/${encodeURIComponent(id)}`);
      if (response.status === 404) {
        return { ok: false, gone: true };
      }
      const { profile } = response.ok ? await response.json() : {};
      const clean = WingmanPage.cleanListed(profile, profile?.list === "demo" ? "demo" : "live");
      return clean?.id === id ? { ok: true, profile: clean } : { ok: false, gone: false };
    } catch {
      return { ok: false, gone: false };
    }
  }

  /** The public link to a published person's page on this site. The part after # stays in the browser. */
  static publicLink(id, page) {
    return `${String(page).replace(/[?#].*$/, "")}#p/${id}`;
  }

  /** True for a public link to someone, also one that is damaged. */
  static isPublicLink(hash) {
    return String(hash ?? "").startsWith("#p/");
  }

  /** The person a link to this site names after its #, or "". */
  static linkedId(hash) {
    return String(hash ?? "").match(PUBLIC_LINK)?.[1] || "";
  }

  /**
   * Whom an address names, when they are in our own square: a public link to this site, or the
   * address of the profile's files there. Anyone else is hosted elsewhere.
   *
   * :param address: What the visitor pasted.
   * :param page: This page's own address.
   * :return: The profile id, or "".
   */
  idInSquare(address, page) {
    if (!URL.canParse(String(address).trim())) {
      return "";
    }
    const url = new URL(String(address).trim());
    if (page && url.origin === new URL(page).origin) {
      return WingmanPage.linkedId(url.hash);
    }
    return url.origin === new URL(this.squareUrl).origin ? url.pathname.match(/^\/p\/([a-z0-9_]{1,40})(\/|$)/)?.[1] || "" : "";
  }

  /**
   * Open one person in the square by their id, as a public link does. They need not be in
   * the list, and the visitor need not have a profile.
   *
   * :param id: The profile id.
   * :return: {ok: true, profile, mine} or {ok: false, gone, reason}. mine is true for the
   *   visitor's own published profile, which is never someone to meet.
   */
  async openShared(id) {
    const known = this.findProfile(id);
    const found = known?.list === "demo" ? { ok: true, profile: known } : await this.lookUp(id);
    if (!found.ok && found.gone) {
      const url = known?.url;
      this.opened.delete(url);
      if (known && this.planWith(known)?.status !== "booked") {
        this.profiles = this.profiles.filter((profile) => profile.url !== url);
        this.notify();
      }
      return { ok: false, gone: true, reason: "This profile is no longer here. The person deleted it, or the link has a mistake in it." };
    }
    const profile = found.ok ? found.profile : known;
    if (!profile) {
      return { ok: false, gone: false, reason: "The square could not be reached, so we can't show this person right now." };
    }
    if (profile.id === this.state.me.published?.id) {
      return { ok: true, profile: profile, mine: true };
    }
    if (profile.list === "live") {
      this.opened.set(profile.url, profile);
    }
    this.profiles = this.profiles.some((other) => other.url === profile.url)
      ? this.profiles.map((other) => (other.url === profile.url ? profile : other))
      : [...this.profiles, profile];
    this.notify();
    return { ok: true, profile: profile, mine: false };
  }

  /**
   * Add a profile hosted somewhere else, by its network URL.
   *
   * :param address: Such as https://someone.example/maya_profile.
   * :return: {ok: true, profile} or {ok: false, reason}.
   */
  addOutsideProfile(address) {
    let url;
    try {
      url = new URL(String(address).trim());
    } catch {
      return { ok: false, reason: "That is not a web address." };
    }
    const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
      return { ok: false, reason: "The address must start with https://." };
    }
    const name = url.pathname.replace(/\/+$/, "").split("/").pop() || "";
    if (!/^[A-Za-z0-9_.-]{1,60}$/.test(name)) {
      return { ok: false, reason: "The address must end in the profile's network name, such as /maya_profile." };
    }
    const href = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    const existing = this.profiles.find((profile) => profile.url === href);
    if (existing) {
      this.state.selected = existing.id;
      this.save();
      return { ok: true, profile: existing };
    }
    let number = this.profiles.length;
    const makeId = () => `out_${number}_${name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20)}`;
    while (this.findProfile(makeId())) {
      number += 1;
    }
    const profile = {
      ...ProfileTemplate.clean({ name: name.replace(/_profile$/, "") }),
      id: makeId(),
      list: "outside",
      url: href,
      flagged: false,
      host: url.host,
    };
    this.profiles.push(profile);
    this.state.selected = profile.id;
    this.save();
    return { ok: true, profile: profile };
  }

  /**
   * Take in what DateNight.preview read at a hosted profile's address. Someone whose files
   * can't be read is taken off the list again.
   *
   * :param id: The profile id from addOutsideProfile.
   * :param read: DateNight.preview's answer.
   * :return: {ok: true, profile} or {ok: false, reason}. A flagged profile stays, marked.
   */
  learnOutside(id, read) {
    const index = this.profiles.findIndex((profile) => profile.id === id && profile.list === "outside");
    if (index < 0) {
      return { ok: false, reason: "That person is not on the page any more." };
    }
    if (!read.ok && !read.findings) {
      this.profiles.splice(index, 1);
      this.state.selected = this.findProfile(this.state.selected) ? this.state.selected : this.profiles[0]?.id || "";
      this.save();
      return { ok: false, reason: read.reason };
    }
    this.profiles[index] = { ...this.profiles[index], ...(read.ok ? read.fields : {}), flagged: !read.ok, findings: read.findings || [] };
    this.save();
    return { ok: true, profile: this.profiles[index] };
  }

  /** "Not for me": the wingman doesn't suggest this person again. Kept in this browser only. */
  pass(id) {
    const profile = this.findProfile(id);
    if (!profile) {
      return { ok: false, reason: "No such profile in the square." };
    }
    if (!this.isPassed(profile)) {
      this.state.passed.push(profile.url);
    }
    this.picks = this.picks.filter((pick) => pick.profileId !== profile.id);
    this.save();
    return { ok: true };
  }

  /** Take back "Not for me". */
  unpass(id) {
    const profile = this.findProfile(id);
    if (profile && this.isPassed(profile)) {
      this.state.passed = this.state.passed.filter((url) => url !== profile.url);
      this.save();
    }
    return { ok: true };
  }

  isPassed(profile) {
    return this.state.passed.includes(profile.url);
  }

  findProfile(id) {
    return this.profiles.find((profile) => profile.id === id) || null;
  }

  selectedProfile() {
    return this.findProfile(this.state.selected);
  }

  select(id) {
    if (!this.findProfile(id)) {
      return { ok: false, reason: "No such profile in the square." };
    }
    this.state.selected = id;
    this.save();
    return { ok: true };
  }

  /** True when a profile sits on an address other than our square. */
  isOutside(profile) {
    return new URL(profile.url).origin !== new URL(this.squareUrl).origin;
  }

  // ---------------------------------------------------------------- dates and reports

  /**
   * Check the visitor's private dealbreakers against a profile's published facts.
   * The result is for the report card only. It never goes to a model.
   */
  checkDealbreakers(profile) {
    return Dealbreakers.check(this.state.dealbreakers, profile.facts);
  }

  /** Keep the record of a date that really happened: {rounds, report}. */
  saveDate(profile, record) {
    this.state.dates[profile.url] = {
      profile: profile,
      at: this.now().toISOString(),
      rounds: record.rounds,
      report: record.report,
    };
    // An outside profile's fields are known only once its files were read.
    const index = this.profiles.findIndex((known) => known.url === profile.url && known.list === "outside");
    if (index >= 0) {
      this.profiles[index] = profile;
    }
    this.save();
  }

  dateWith(profile) {
    return profile ? this.state.dates[profile.url] || null : null;
  }

  // ---------------------------------------------------------------- yes and mutual yes

  /** True for the made-up people, whose whole flow stays in this browser. */
  static isDemo(profile) {
    return profile.list === "demo";
  }

  /**
   * Say yes to meeting someone. Needs a date report first. For a made-up person the yes
   * stays in this browser; for a real one it goes to the square with the owner's token.
   *
   * :param id: The profile id.
   * :param as: "you", or "match" when the visitor plays the made-up person in demo mode.
   * :return: {ok: true, mutual} or {ok: false, reason}.
   */
  async sayYes(id, as = "you") {
    const profile = this.findProfile(id);
    if (!profile) {
      return { ok: false, reason: "No such profile in the square." };
    }
    if (profile.flagged) {
      return { ok: false, reason: "That profile was flagged by the catfish check." };
    }
    if (!this.dateWith(profile)) {
      return { ok: false, reason: "Send your wingman on a date with them first." };
    }
    const yes = this.state.yes[profile.url] || { you: false, match: false };
    if (WingmanPage.isDemo(profile)) {
      yes[as === "match" ? "match" : "you"] = true;
    } else if (profile.list === "live") {
      const published = this.state.me.published;
      if (!published) {
        return { ok: false, reason: "Publish your own profile first, so they can say yes to you too." };
      }
      try {
        const response = await this.fetch(`${this.squareUrl}/yes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${published.ownerToken}` },
          body: JSON.stringify({ from: published.id, to: profile.id }),
        });
        const data = await response.json();
        if (!response.ok) {
          return { ok: false, reason: data.error || "The square refused the yes." };
        }
        yes.you = true;
        yes.match = data.mutual === true;
        this.state.ended = this.state.ended.filter((url) => url !== profile.url);
      } catch {
        return { ok: false, reason: "The square could not be reached. Nothing was sent." };
      }
    } else {
      return { ok: false, reason: "A mutual yes only works with profiles in the square. Tell them yourself." };
    }
    this.state.yes[profile.url] = yes;
    this.save();
    return { ok: true, mutual: yes.you && yes.match };
  }

  yesState(profile) {
    const yes = this.state.yes[profile.url] || { you: false, match: false };
    return { you: yes.you === true, match: yes.match === true, mutual: yes.you === true && yes.match === true };
  }

  // ---------------------------------------------------------------- sharing and planning

  /**
   * Share date preferences with a mutual match. Each person chooses what to share.
   *
   * :param id: The profile id.
   * :param prefs: {times, budget, area}.
   * :param as: "you" or, in demo mode, "match".
   */
  async share(id, prefs, as = "you") {
    const profile = this.findProfile(id);
    if (!profile || !this.yesState(profile).mutual) {
      return { ok: false, reason: "Sharing opens after both of you say yes." };
    }
    const clean = PlanRules.cleanShared(prefs);
    if (!clean.times.length) {
      return { ok: false, reason: "Pick at least one time you are free." };
    }
    if (clean.budget <= 0) {
      return { ok: false, reason: "Give a budget per person." };
    }
    const shared = this.state.shared[profile.url] || { you: null, match: null };
    if (WingmanPage.isDemo(profile)) {
      shared[as === "match" ? "match" : "you"] = clean;
    } else {
      const published = this.state.me.published;
      if (!published) {
        return { ok: false, reason: "Your profile is not published." };
      }
      try {
        const response = await this.fetch(`${this.squareUrl}/prefs`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${published.ownerToken}` },
          body: JSON.stringify({ from: published.id, to: profile.id, prefs: clean }),
        });
        if (!response.ok) {
          return { ok: false, reason: "The square refused the preferences." };
        }
        shared.you = clean;
      } catch {
        return { ok: false, reason: "The square could not be reached. Nothing was shared." };
      }
    }
    this.state.shared[profile.url] = shared;
    this.save();
    return { ok: true };
  }

  /** What a made-up person is set up to share, for the demo's "Your match" role. */
  static demoShared(profile) {
    return PlanRules.cleanShared(DEMO_SHARED[profile.id] || {});
  }

  /**
   * For a real match: fetch whether they said yes, what they shared, and the pair's plan.
   *
   * :param id: The profile id.
   * :param quiet: True for the background refresh. It then tells the page only about a real
   *   change, and gives way to anything the visitor did meanwhile.
   * :return: {ok: true}, or {ok: false, reason} when there is something to tell the visitor.
   *   failed is true when the square gave no usable answer.
   */
  async refreshMatch(id, quiet = false) {
    const profile = this.findProfile(id);
    const published = this.state.me.published;
    // A booked date is final, and stays here when the other person deletes their profile.
    if (!profile || profile.list !== "live" || !published || this.planWith(profile)?.status === "booked") {
      return { ok: true };
    }
    const started = this.changes;
    const headers = { Authorization: `Bearer ${published.ownerToken}` };
    let mutual = false;
    let prefs = null;
    let pulled = { ok: false };
    try {
      const answer = await this.fetch(`${this.squareUrl}/matches?id=${published.id}`, { headers });
      const matches = await answer.json();
      if (!answer.ok) {
        return { ok: false, failed: true, reason: typeof matches?.error === "string" ? matches.error : "The square refused to say." };
      }
      mutual = (matches.matches || []).some((match) => match.id === profile.id);
      if (mutual) {
        const response = await this.fetch(`${this.squareUrl}/prefs?from=${published.id}&to=${profile.id}`, { headers });
        prefs = response.ok ? await response.json() : null;
        pulled = await this.planOnSquare("GET", "/plan", profile);
      }
    } catch {
      // The page keeps what it had.
      return { ok: false, failed: true, reason: "The square could not be reached." };
    }
    if (quiet && this.changes !== started) {
      return { ok: true };
    }
    if (!mutual && this.yesState(profile).mutual) {
      // They ended it, or deleted their profile.
      this.messages.close(profile);
      return { ok: true };
    }
    const before = this.matchSnapshot(profile);
    const yes = this.state.yes[profile.url] || { you: false, match: false };
    yes.match = mutual;
    yes.you = yes.you || mutual;
    this.state.yes[profile.url] = yes;
    if (prefs) {
      this.state.shared[profile.url] = {
        you: prefs.mine ? PlanRules.cleanShared(prefs.mine) : null,
        match: prefs.theirs ? PlanRules.cleanShared(prefs.theirs) : null,
      };
    }
    const result = pulled.ok ? this.receivePlan(profile, pulled.data) : { ok: true };
    if (!quiet || this.matchSnapshot(profile) !== before) {
      this.save();
    }
    return result;
  }

  /** Everything the page shows about a pair, as text to compare. */
  matchSnapshot(profile) {
    return JSON.stringify([this.yesState(profile), this.sharedWith(profile), this.planWith(profile)]);
  }

  /** True while the visitor waits for a real person: their yes, their times, their approval or their booking. */
  waitsForMatch(profile = this.selectedProfile()) {
    return !!profile && profile.list === "live" && !!this.state.me.published
      && this.yesState(profile).you && this.planWith(profile)?.status !== "booked";
  }

  /**
   * Look up the selected real match every few seconds while the page is on screen, so the
   * visitor sees a yes, a plan or an approval without asking. A change reaches the page
   * through onChange. Made-up people never cause a request.
   *
   * :param options: {every, page}. The pause in milliseconds, and the document whose
   *   visibility counts. Tests pass their own.
   */
  startAutoRefresh({ every = REFRESH_EVERY_MS, page = globalThis.document } = {}) {
    if (this.autoRefresh) {
      return;
    }
    const run = { timer: null, slowdown: 1, busy: false, stop: () => {} };
    const next = () => {
      clearTimeout(run.timer);
      if (this.autoRefresh === run && !page?.hidden) {
        run.timer = setTimeout(look, every * run.slowdown);
      }
    };
    const look = async () => {
      if (run.busy) {
        return;
      }
      run.busy = true;
      try {
        if (this.waitsForMatch()) {
          const result = await this.refreshMatch(this.state.selected, true);
          run.slowdown = result.failed ? Math.min(run.slowdown * 2, REFRESH_MAX_SLOWDOWN) : 1;
        }
      } catch (error) {
        run.slowdown = Math.min(run.slowdown * 2, REFRESH_MAX_SLOWDOWN);
        console.error("Could not refresh the match", error);
      } finally {
        run.busy = false;
        next();
      }
    };
    // Coming back to the page looks at once.
    const onVisibility = () => (page.hidden ? clearTimeout(run.timer) : look());
    page?.addEventListener?.("visibilitychange", onVisibility);
    run.stop = () => {
      clearTimeout(run.timer);
      page?.removeEventListener?.("visibilitychange", onVisibility);
    };
    this.autoRefresh = run;
    next();
  }

  stopAutoRefresh() {
    const run = this.autoRefresh;
    this.autoRefresh = null;
    run?.stop();
  }

  /**
   * Send one plan request to the square, as the visitor's published profile.
   *
   * :param extra: More body fields, for the methods that have a body.
   * :return: {ok: true, data} or {ok: false, status, reason}. status is 0 when it was not reached.
   */
  async planOnSquare(method, path, profile, extra = {}) {
    const published = this.state.me.published;
    if (!published) {
      return { ok: false, status: 0, reason: "Your profile is not published." };
    }
    const pair = { from: published.id, to: profile.id };
    const inQuery = method === "GET" || method === "DELETE";
    try {
      const response = await this.fetch(`${this.squareUrl}${path}${inQuery ? `?${new URLSearchParams(pair)}` : ""}`, {
        method: method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${published.ownerToken}` },
        body: inQuery ? undefined : JSON.stringify({ ...pair, ...extra }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { ok: false, status: response.status, reason: typeof data?.error === "string" ? data.error : "The square refused the plan." };
      }
      return { ok: true, data: data };
    } catch {
      return { ok: false, status: 0, reason: "The square could not be reached. Try again." };
    }
  }

  /**
   * Take in the pair's plan from the square. The other person's browser may have written
   * it, so it is cleaned and must pass the same rules as a plan made here. A plan that
   * fails them is not kept, so it can't be approved.
   *
   * :param data: The square's {plan, approved, reference}.
   * :return: {ok: true} or {ok: false, reason}.
   */
  receivePlan(profile, data) {
    if (this.planWith(profile)?.status === "booked") {
      return { ok: true };
    }
    delete this.state.plans[profile.url];
    if (!data?.plan || typeof data.plan !== "object") {
      return { ok: true };
    }
    const fields = WingmanPage.planFields(data.plan);
    const reference = WingmanPage.cleanReference(data.reference);
    const approved = { you: data.approved?.mine === true, match: data.approved?.theirs === true };
    const booked = reference !== "" && approved.you && approved.match;
    let { you, match } = this.sharedWith(profile);
    const now = this.now();
    if (booked) {
      // The preferences are deleted by now, and a booked date may already have started
      // today. Everything else is still checked.
      you = { times: [fields.slot], budget: fields.pricePerPerson };
      match = you;
      now.setHours(0, 0, 0, 0);
    }
    const venue = Object.hasOwn(CONFIG.venues, fields.venue) ? CONFIG.venues[fields.venue] : null;
    const check = you && match
      ? PlanRules.check(data.plan, you, match, venue, now)
      : { ok: false, reason: "What you both shared is no longer there." };
    if (!check.ok) {
      return { ok: false, reason: `There is a plan, but it doesn't pass the rules, so it isn't shown. ${check.reason}` };
    }
    this.state.plans[profile.url] = WingmanPage.makePlan(fields, venue, approved, booked ? reference : "");
    return { ok: true };
  }

  /** The fields of a plan that both people approve, and the only ones the square keeps. */
  static planFields(plan) {
    return { slot: String(plan.slot), date: String(plan.date), time: String(plan.time), venue: String(plan.venue), pricePerPerson: Number(plan.pricePerPerson) };
  }

  /** A plan as this page keeps it, from fields that passed the rules. */
  static makePlan(fields, venue, approved, reference = "") {
    return {
      slot: fields.slot,
      date: fields.date,
      time: fields.time,
      venue: venue.id,
      venueName: venue.name,
      area: venue.area,
      pricePerPerson: fields.pricePerPerson,
      status: reference ? "booked" : "proposed",
      approved: approved,
      reference: reference,
    };
  }

  /** A venue's booking reference, or "" when it doesn't look like one. */
  static cleanReference(value) {
    const reference = typeof value === "string" ? value.trim() : "";
    return /^[A-Za-z0-9-]{3,24}$/.test(reference) ? reference : "";
  }

  sharedWith(profile) {
    return this.state.shared[profile.url] || { you: null, match: null };
  }

  /** The times both people are free, each with its next date, soonest first. */
  candidates(profile) {
    const shared = this.sharedWith(profile);
    if (!shared.you || !shared.match) {
      return [];
    }
    return PlanRules.upcoming(PlanRules.overlap(shared.you, shared.match), this.now());
  }

  /** The times the other person is free, soonest first, when the two have none in common. */
  otherTimes(profile) {
    const shared = this.sharedWith(profile);
    if (!shared.you || !shared.match || this.candidates(profile).length) {
      return [];
    }
    return PlanRules.upcoming(shared.match.times, this.now());
  }

  /**
   * Add one time to what the visitor already shared.
   *
   * :param id: The profile id.
   * :param slot: A TIME_SLOTS id.
   * :return: What share() returns.
   */
  async addTime(id, slot) {
    const profile = this.findProfile(id);
    const you = profile && this.sharedWith(profile).you;
    if (!you) {
      return { ok: false, reason: "Share your own times first." };
    }
    return this.share(id, { ...you, times: [...you.times, slot] });
  }

  /**
   * Record a proposed plan, if it passes the rules. Code decides; the AI only proposes.
   * For a real match it also goes to the square, so the other person can see it.
   *
   * :param input: {profileId, slot, date, time, venue, pricePerPerson}, as a model wrote them.
   * :param byAssistant: True when a model proposes it. Then the venue's own agent must have
   *   given the time and the price in this visit, or the model made them up.
   * :return: {ok: true, plan} or {ok: false, reason}.
   */
  async proposePlan(input, byAssistant = false) {
    const read = this.readPlan(input);
    if (!read.ok) {
      return read;
    }
    const { profile, venue, args } = read;
    const shared = this.sharedWith(profile);
    const check = PlanRules.check(args, shared.you, shared.match, venue, this.now());
    if (!check.ok) {
      return check;
    }
    if (byAssistant && !this.venueAnswers.some((heard) => PlanRules.saidByVenue(args, heard.text, heard.asked))) {
      return { ok: false, reason: `The café's assistant has not given ${args.time} on ${args.date} at ${args.pricePerPerson} euros per person. Ask the café what is free then and what it costs, and use only its answer.` };
    }
    const fields = WingmanPage.planFields(args);
    if (profile.list === "live") {
      const sent = await this.planOnSquare("PUT", "/plan", profile, { plan: fields });
      if (!sent.ok) {
        return this.refusedBySquare(profile, sent);
      }
    }
    const plan = WingmanPage.makePlan(fields, venue, { you: false, match: false });
    this.state.plans[profile.url] = plan;
    this.save();
    return { ok: true, plan: plan };
  }

  /**
   * Read a model's proposal. Slips with one possible meaning are put right, such as "3pm"
   * or a venue's name for its id. Nothing here accepts a plan: PlanRules.check does.
   *
   * :param input: The proposal's fields.
   * :return: {ok: true, profile, venue, args}, or {ok: false, reason} that says what to give.
   */
  readPlan(input) {
    const profile = this.profileFromModel(input?.profileId);
    if (!profile) {
      return { ok: false, reason: "No such profile in the square. Use the profileId from website_get_match_state." };
    }
    if (!this.yesState(profile).mutual) {
      return { ok: false, reason: "A plan needs a yes from both people first." };
    }
    const shared = this.sharedWith(profile);
    if (!shared.you || !shared.match) {
      return { ok: false, reason: "Both people must choose what to share before a plan can be made." };
    }
    if (this.state.plans[profile.url]?.status === "booked") {
      return { ok: false, reason: "This date is already booked." };
    }
    const venue = PlanRules.readVenue(input.venue, CONFIG.venues);
    if (!venue) {
      return { ok: false, reason: `Unknown venue. Public venues: ${Object.keys(CONFIG.venues).join(", ")}.` };
    }
    const date = typeof input.date === "string" ? input.date.trim() : "";
    if (!PlanRules.isDate(date)) {
      return { ok: false, reason: "The date must be a real date as YYYY-MM-DD, from timesBothAreFree." };
    }
    const time = PlanRules.readTime(input.time);
    if (!time) {
      return { ok: false, reason: "The time is missing or unclear. Give one time as HH:MM, such as 15:00." };
    }
    const pricePerPerson = PlanRules.readPrice(input.pricePerPerson);
    if (pricePerPerson === null) {
      return { ok: false, reason: "The price per person is missing or unclear. Give one number in euros, such as 8." };
    }
    const both = PlanRules.overlap(shared.you, shared.match);
    const slot = PlanRules.readSlot(input.slot, both, date, time);
    if (!slot) {
      return { ok: false, reason: both.length ? `Give a slot both people are free: ${both.join(", ")}.` : "You two have no free time in common." };
    }
    return { ok: true, profile: profile, venue: venue, args: { profileId: profile.id, slot: slot, date: date, time: time, venue: venue.id, pricePerPerson: pricePerPerson } };
  }

  /** The profile a model means. Ids are lower case, so "Maya" can only be "maya". */
  profileFromModel(id) {
    return this.findProfile(id) || this.findProfile(String(id ?? "").trim().toLowerCase());
  }

  /**
   * Put a model's arguments for one of this page's actions in order before the runtime
   * checks them against the action's schema, which refuses any slip with few words.
   *
   * :param name: The action's name.
   * :param input: The model's arguments.
   * :param schema: The action's input schema.
   * :return: The arguments.
   * :raises Error: With a reason the model can act on. Then nothing ran.
   */
  tidyCall(name, input, schema) {
    const args = {};
    for (const [key, value] of Object.entries(input && typeof input === "object" ? input : {})) {
      const wanted = Object.hasOwn(schema.properties, key) ? schema.properties[key].type : "";
      if (wanted && value !== null) {
        args[key] = wanted === "string" && typeof value === "number" ? String(value) : value;
      }
    }
    if (name === "propose_plan") {
      const read = this.readPlan(args);
      if (!read.ok) {
        throw new Error(read.reason);
      }
      return read.args;
    }
    if (name === "record_booking") {
      const reference = WingmanPage.referencesIn(args.reference);
      if (reference.length !== 1) {
        throw new Error("Give the one booking reference the café returned, such as JUN-7KQ2.");
      }
      args.reference = reference[0];
    }
    // The page's own methods say what is wrong. The runtime would only say "Invalid arguments".
    if (name === "shortlist_people") {
      args.picks = [].concat(args.picks ?? []).map((pick) => ({ profileId: String(pick?.profileId ?? ""), reason: String(pick?.reason ?? "") }));
    }
    if (name === "draft_profile" && "facts" in args) {
      args.facts = Object.fromEntries(Object.entries(args.facts).filter(([key, value]) => Object.hasOwn(FACTS, key) && typeof value === "string"));
    }
    return args;
  }

  /** The café's booking references in a text, each once. */
  static referencesIn(text) {
    return [...new Set((String(text ?? "").match(REFERENCES) || []).map((found) => found.toUpperCase()))];
  }

  /** Pass on the square's refusal. A 409 means the plan moved on there, so fetch it again. */
  async refusedBySquare(profile, answer) {
    if (answer.status === 409) {
      await this.refreshMatch(profile.id);
    }
    return { ok: false, reason: answer.reason };
  }

  planWith(profile) {
    return profile ? this.state.plans[profile.url] || null : null;
  }

  /** Approve the proposed plan. Both people must approve before it can be booked. */
  async approvePlan(id, as = "you") {
    const profile = this.findProfile(id);
    const plan = this.planWith(profile);
    if (!plan || plan.status !== "proposed") {
      return { ok: false, reason: "There is no proposed plan to approve." };
    }
    if (!WingmanPage.isDemo(profile)) {
      if (as === "match") {
        return { ok: false, reason: "They approve on their own device." };
      }
      // The square gets the plan we saw, so it can refuse if that one was replaced.
      const sent = await this.planOnSquare("POST", "/plan/approve", profile, { plan: WingmanPage.planFields(plan) });
      if (!sent.ok) {
        return this.refusedBySquare(profile, sent);
      }
    }
    plan.approved[as === "match" ? "match" : "you"] = true;
    this.save();
    // They may have approved meanwhile. A demo profile has nothing to fetch.
    await this.refreshMatch(id);
    return { ok: true, plan: this.planWith(profile) };
  }

  /**
   * Cancel the plan, or planning before there is one. Shared preferences are deleted,
   * for a real match on the square too.
   */
  async cancelPlan(id) {
    const profile = this.findProfile(id);
    if (!profile || (!this.planWith(profile) && !this.state.shared[profile.url])) {
      return { ok: false, reason: "There is no plan to cancel." };
    }
    if (profile.list === "live") {
      const sent = await this.planOnSquare("DELETE", "/plan", profile);
      if (!sent.ok) {
        return this.refusedBySquare(profile, sent);
      }
    }
    delete this.state.plans[profile.url];
    delete this.state.shared[profile.url];
    this.save();
    return { ok: true };
  }

  /**
   * Take the booking of a real match's plan for this visitor, before the café's window
   * opens. The square gives it to one of the two for ten minutes, so they can't both hold
   * a table. A made-up match has nobody to collide with.
   *
   * :param id: The profile id.
   * :param table: {date, time} about to be booked, or null for the plan's own.
   * :return: {ok: true} or {ok: false, reason}.
   */
  async claimBooking(id, table = null) {
    const profile = this.findProfile(id);
    if (!profile || profile.list !== "live") {
      return { ok: true };
    }
    // They may have changed, cancelled or booked it meanwhile.
    const fresh = await this.refreshMatch(id);
    if (!fresh.ok) {
      return fresh;
    }
    const plan = this.planWith(profile);
    if (plan?.status === "booked") {
      return { ok: false, reason: `This date is already booked. The reference is ${plan.reference}.` };
    }
    if (!plan || (table && (table.date !== plan.date || table.time !== plan.time))) {
      return { ok: false, reason: "The plan was changed or cancelled. Look at it again before booking." };
    }
    if (!plan.approved.you || !plan.approved.match) {
      return { ok: false, reason: "Both people must approve the plan before it is booked." };
    }
    const claim = await this.planOnSquare("POST", "/plan/claim", profile);
    return claim.ok ? { ok: true } : { ok: false, reason: claim.reason };
  }

  /** The same for a table the chat is about to book, when it is the table of a real match's plan. */
  async claimTable(date, time) {
    for (const [url, plan] of Object.entries(this.state.plans)) {
      const profile = this.profiles.find((known) => known.url === url);
      if (profile?.list === "live" && plan.status === "proposed" && plan.date === date && plan.time === time) {
        return this.claimBooking(profile.id, { date: date, time: time });
      }
    }
    return { ok: true };
  }

  /**
   * Record the venue's booking reference once the visitor confirmed the booking in the
   * venue's own window. Planning is then over, so shared preferences are deleted.
   *
   * :param args: {profileId, reference}.
   * :param byAssistant: True when a model gave the reference. Then a venue's own agent
   *   must have said it in this visit, or the model made it up.
   */
  async recordBooking(args, byAssistant = false) {
    const profile = byAssistant ? this.profileFromModel(args?.profileId) : this.findProfile(args?.profileId);
    const plan = this.planWith(profile);
    if (!plan) {
      return { ok: false, reason: "There is no plan for that profile. Propose one first." };
    }
    if (plan.status === "booked") {
      return { ok: false, reason: "This date is already booked." };
    }
    if (!plan.approved.you || !plan.approved.match) {
      return { ok: false, reason: "Both people must approve the plan before it is booked." };
    }
    // A model may put words around it. Then exactly one reference must be in there.
    const named = byAssistant ? WingmanPage.referencesIn(args.reference) : [];
    const reference = byAssistant ? (named.length === 1 ? named[0] : "") : WingmanPage.cleanReference(args.reference);
    if (!reference) {
      return { ok: false, reason: "The booking reference from the venue is missing." };
    }
    if (byAssistant && !this.venueAnswers.some(({ text }) => WingmanPage.referencesIn(text).includes(reference))) {
      return { ok: false, reason: "The café's assistant did not give that reference. Ask the café to book first." };
    }
    if (profile.list === "live") {
      // The claim may have been skipped or run out. Whoever holds it may ask again.
      const claim = await this.planOnSquare("POST", "/plan/claim", profile);
      const sent = claim.ok ? await this.planOnSquare("PUT", "/plan/booking", profile, { reference: reference }) : claim;
      if (!sent.ok) {
        const refused = await this.refusedBySquare(profile, sent);
        return { ok: false, reason: `The café's reference ${reference} was not recorded. ${refused.reason}` };
      }
    }
    plan.status = "booked";
    plan.reference = reference;
    this.state.plans[profile.url] = plan;
    delete this.state.shared[profile.url];
    this.save();
    return { ok: true, plan: plan };
  }

  /** Keep what a venue's agent was asked and answered, so a made-up time, price or reference can be told apart. */
  hearVenue(text, asked = "") {
    this.venueAnswers.push({ text: String(text), asked: String(asked) });
  }

  /**
   * The text a visitor can send to a friend: place and time only. No names beyond a
   * first name, no addresses, no phone numbers.
   */
  shareText(id) {
    const profile = this.findProfile(id);
    const plan = this.planWith(profile);
    if (!plan) {
      return "";
    }
    const venue = CONFIG.venues[plan.venue];
    const state = plan.status === "booked" ? `Booked, reference ${plan.reference}.` : "Not booked yet.";
    return `I'm meeting ${profile.name.split(" ")[0]} for a first date at ${venue.name} (${venue.area}), a public place, on ${plan.date} at ${plan.time}. ${state} Check in with me afterwards.`;
  }

  // ---------------------------------------------------------------- what the assistant may do on the page

  /** Why nobody can be sent to meet a profile, or "" when they can. */
  static cannotMeet(profile) {
    if (!profile) {
      return "No such profile in the square. Use an id from website_list_profiles.";
    }
    if (profile.flagged) {
      return "That profile was flagged by the catfish check.";
    }
    return profile.gone ? "That person has left the square." : "";
  }

  /**
   * Show the assistant's shortlist on the page. One bad pick refuses the whole list. The
   * reasons are a model's words about untrusted profiles, so they are checked, shown as
   * text, kept in memory only, and never part of the answer.
   *
   * :param args: {picks: [{profileId, reason}]}, one to three.
   * :return: {ok: true, shown} or {ok: false, reason}.
   */
  setPicks(args) {
    const given = Array.isArray(args?.picks) ? args.picks : [];
    if (!given.length || given.length > MAX_PICKS) {
      return { ok: false, reason: `Give one to ${MAX_PICKS} people.` };
    }
    const picks = [];
    let passed = 0;
    for (const [index, pick] of given.entries()) {
      const refuse = (why) => ({ ok: false, reason: `Pick ${index + 1}: ${why} Nothing was shown.` });
      const profile = this.profileFromModel(pick?.profileId);
      const problem = WingmanPage.cannotMeet(profile);
      if (problem) {
        return refuse(problem);
      }
      if (picks.some((other) => other.profileId === profile.id)) {
        return refuse("That person is in the list twice.");
      }
      // The whole reason is checked before it is cut.
      const reason = ProfileTemplate.cleanText(pick.reason, Infinity);
      if (!reason) {
        return refuse("Give a one-line reason.");
      }
      const findings = Catfish.scanText(reason);
      if (findings.length) {
        return refuse(`The reason ${Catfish.summary(findings)}. Write a plain one.`);
      }
      if (SCORES.test(reason)) {
        return refuse("The reason has a score or calls it a perfect match. Say what they have in common instead.");
      }
      // The visitor said "Not for me". A model may forget that, so code leaves them out.
      if (this.isPassed(profile)) {
        passed += 1;
        continue;
      }
      picks.push({ profileId: profile.id, reason: WingmanPage.shorten(reason, MAX_REASON) });
    }
    if (!picks.length && passed) {
      return { ok: false, reason: "The visitor said \"Not for me\" to everyone in that list. Pick people without notForMe." };
    }
    this.picks = picks;
    this.notify();
    return { ok: true, shown: picks.map((pick) => pick.profileId), status: "The shortlist and your reasons are on the page. Nobody has been contacted. Now answer in one or two plain sentences: your top pick and why. No table and no list." };
  }

  /**
   * Put the people on the page whom the wingman only named in the chat. A small model often
   * answers "find me someone" with a list in its text and never calls the shortlist action.
   * Every rule of setPicks still applies, and people it can't show are left out.
   *
   * :param asked: The visitor's message. Only a request for someone to meet counts.
   * :param answer: The wingman's answer to it.
   * :return: The same as setPicks, or {ok: false} when there is nobody to show.
   */
  picksFromAnswer(asked, answer) {
    if (!ASKS_FOR_SOMEONE.test(String(asked))) {
      return { ok: false, reason: "The visitor did not ask for someone." };
    }
    const picks = [];
    for (const source of String(answer ?? "").split("\n")) {
      const line = source.replace(/[*_`#>]/g, "");
      const named = this.profiles.filter((profile) => !WingmanPage.cannotMeet(profile) && !this.isPassed(profile)
        && new RegExp(`(?<!\\p{L})${profile.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "u").test(line));
      for (const profile of named) {
        if (picks.length < MAX_PICKS && !picks.some((pick) => pick.profileId === profile.id)) {
          // A line about one person is its reason. Otherwise the chat has it.
          const reason = named.length === 1 ? line.slice(line.indexOf(profile.name) + profile.name.length).replace(/\|/g, " ").replace(/^[^\p{L}]+/u, "").trim() : "";
          const fine = reason.length > 20 && !Catfish.scanText(reason).length && !SCORES.test(reason);
          picks.push({ profileId: profile.id, reason: fine ? reason : "Your wingman says why in the chat." });
        }
      }
    }
    return picks.length ? this.setPicks({ picks: picks }) : { ok: false, reason: "The answer named nobody." };
  }

  /** Why the chat may not ask a person's wingman now, or "" when it may. */
  dateToolRefusal() {
    return this.planning ? "This is a plan or a booking, and a person's wingman can't help with that. Call planner, with the visitor's whole message as the request." : "";
  }

  /** Take the shortlist off the page. */
  clearPicks() {
    this.picks = [];
    this.notify();
    return { ok: true };
  }

  /**
   * Show one person's card on the page. The visitor decides there whether their wingman goes,
   * so this starts no date and says only that the card is on the page.
   *
   * :param profileId: The person to meet.
   * :return: {ok: true, status} or {ok: false, reason}.
   */
  proposeDate(profileId) {
    const profile = this.profileFromModel(profileId);
    const problem = WingmanPage.cannotMeet(profile);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const unfinished = ProfileTemplate.problem(this.state.me.fields);
    if (unfinished) {
      return { ok: false, reason: `The visitor's own profile is not finished. ${unfinished}`, missing: this.missingFields() };
    }
    if (typeof this.onProposeDate !== "function") {
      return { ok: false, reason: "The page can't show their card right now." };
    }
    // Selecting someone answers an open permission card with no, so ask before that.
    if (this.dateBusy?.()) {
      return { ok: false, reason: "The wingman is already on a date, or its permission card is open. Finish that first." };
    }
    const before = this.state.selected;
    this.select(profile.id);
    let opened = null;
    try {
      opened = this.onProposeDate(profile);
    } catch (error) {
      console.error("Could not show the person's card", error);
    }
    if (opened?.ok !== true) {
      // A refusal changes nothing, such as the person on screen during another date.
      this.select(before);
      return { ok: false, reason: WingmanPage.publicReason(opened?.reason) };
    }
    return { ok: true, status: "Their card is on the page. No date has started and nobody has been contacted. The visitor starts it there with \"Send my wingman\"." };
  }

  /** The page's reason for the assistant, unless it would tell a private dealbreaker. */
  static publicReason(reason) {
    const text = typeof reason === "string" ? reason.trim() : "";
    const lower = text.toLowerCase();
    const isPrivate = /deal-?\s?breaker/.test(lower) || Object.values(DEALBREAKERS).some((rule) => lower.includes(rule.label.toLowerCase()));
    return text && !isPrivate ? text : "The page did not show their card. The visitor can look at the page.";
  }

  /** The names of the visitor's fields that a profile needs and that are still empty. */
  missingFields() {
    const fields = this.state.me.fields;
    return Object.keys(TEXT_FIELDS).filter((key) => ProfileTemplate.problem({ ...ProfileTemplate.clean({ name: "x", about: "x", looking: "x" }), [key]: fields[key] }));
  }

  /**
   * Fill in the visitor's own profile from what they said in the chat. An empty value
   * never replaces one that is there, and nothing is published.
   *
   * :param args: {name, age, city, about, cares, looking, facts}, each optional.
   * :return: {ok: true, saved, missing} or {ok: false, reason, missing}.
   */
  draftProfile(args) {
    if (ProfileTemplate.isMinor(args?.age)) {
      return { ok: false, reason: "Wingman is only for people aged 18 or over. Nothing was saved.", missing: this.missingFields() };
    }
    const clean = ProfileTemplate.clean(args);
    const found = clean.age ? { age: clean.age } : {};
    for (const key of Object.keys(TEXT_FIELDS)) {
      if (clean[key] && !NO_ANSWER.test(clean[key])) {
        found[key] = clean[key];
      }
    }
    const saved = [...Object.keys(found), ...(Object.keys(clean.facts).length ? ["facts"] : [])];
    if (!saved.length) {
      return { ok: false, reason: "There was nothing to save. Give the visitor's own words for at least one field.", missing: this.missingFields() };
    }
    if (Catfish.scanFields(found).length) {
      return { ok: false, reason: "The text looks like instructions, a link or contact details. Nothing was saved. Ask the visitor to say it without them.", missing: this.missingFields() };
    }
    const mine = this.state.me.fields;
    this.setMyFields({ ...mine, ...found, facts: { ...mine.facts, ...clean.facts } });
    try {
      this.onDraft?.();
    } catch (error) {
      console.error("Could not show the draft", error);
    }
    return {
      ok: true,
      saved: saved,
      missing: this.missingFields(),
      status: this.state.me.published ? "Saved in this browser. The published profile is unchanged." : "Saved in this browser. Not published.",
    };
  }

  /** A text of at most max characters, cut between words. */
  static shorten(text, max) {
    if (text.length <= max) {
      return text;
    }
    const cut = text.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    return `${cut.slice(0, space > max / 2 ? space : max - 1).replace(/[\ud800-\udbff\s,;:.]+$/, "")}…`;
  }

  // ---------------------------------------------------------------- what the assistant may read

  /** A profile's name or city for the assistant, withheld when it is an attempt to manipulate it. */
  static safeLabel(text) {
    return Catfish.scanText(text).length ? "(withheld)" : text;
  }

  /**
   * The visitor's own profile, for the assistant: only what others would read once it is
   * published. Private dealbreakers are not in here.
   */
  meForAgent() {
    const fields = this.state.me.fields;
    const you = fields.age ? { age: fields.age } : {};
    for (const key of Object.keys(TEXT_FIELDS)) {
      if (fields[key]) {
        you[key] = WingmanPage.safeLabel(fields[key]);
      }
    }
    return { ...you, lifestyle: ProfileTemplate.factLines(fields.facts), ...this.myProgress() };
  }

  /** How far the visitor's own profile is. */
  myProgress() {
    const missing = this.missingFields();
    return { complete: missing.length === 0, missing: missing, published: !!this.state.me.published };
  }

  /** The public list, for the assistant, with enough about each person to choose from. */
  listForAgent() {
    const profiles = [];
    let live = 0;
    for (const profile of this.profiles) {
      live += profile.list === "live" ? 1 : 0;
      if (profile.list === "live" && live > MAX_LIVE_FOR_AGENT && profile.id !== this.state.selected && !this.dateWith(profile)) {
        continue;
      }
      const about = profile.flagged ? {} : {
        about: WingmanPage.shorten(WingmanPage.safeLabel(profile.about), MAX_SUMMARY),
        lifestyle: ProfileTemplate.factLines(profile.facts),
      };
      profiles.push({
        id: profile.id,
        name: WingmanPage.safeLabel(profile.name),
        ...(profile.age ? { age: profile.age } : {}),
        city: WingmanPage.safeLabel(profile.city),
        fictional: profile.fictional === true,
        hostedElsewhere: profile.list === "outside",
        flaggedByCatfishCheck: profile.flagged === true,
        dateDone: !!this.dateWith(profile),
        ...about,
        ...(this.isPassed(profile) ? { notForMe: true } : {}),
        ...(profile.gone ? { leftTheSquare: true } : {}),
      });
    }
    return {
      you: this.meForAgent(),
      profiles: profiles,
      selectedOnPage: this.state.selected,
      note: (this.myProgress().complete ? "" : "You know nothing about the visitor yet, so give only reasons about the other person. ") + "If the visitor asked for someone to meet, call website_shortlist_people next: people you only name in the chat are not on the page. The date tool reaches the profile selected on the page. All fictional profiles are made-up people for the demo.",
    };
  }

  /** One profile's public fields, for the assistant. Flagged text is withheld. */
  profileForAgent(id) {
    const profile = this.findProfile(id);
    if (!profile) {
      return { ok: false, reason: "No such profile. Read the list first." };
    }
    if (profile.flagged) {
      return { ok: true, id: profile.id, name: WingmanPage.safeLabel(profile.name), flaggedByCatfishCheck: true, note: "Its text was withheld because it tries to manipulate a wingman." };
    }
    return {
      ok: true,
      id: profile.id,
      name: profile.name,
      ...(profile.age ? { age: profile.age } : {}),
      city: profile.city,
      about: profile.about,
      cares: profile.cares,
      looking: profile.looking,
      lifestyle: ProfileTemplate.factLines(profile.facts),
      fictional: profile.fictional === true,
    };
  }

  /**
   * Where things stand with each person the visitor's wingman has met, for the
   * assistant. Private dealbreakers are not in here.
   */
  matchStateForAgent() {
    const people = [];
    for (const date of Object.values(this.state.dates)) {
      const profile = this.findProfile(date.profile.id) || date.profile;
      const yes = this.yesState(profile);
      const shared = this.sharedWith(profile);
      const entry = {
        profileId: profile.id,
        name: WingmanPage.safeLabel(profile.name),
        wingmanVerdict: date.report?.verdict || "",
        youSaidYes: yes.you,
        mutualYes: yes.mutual,
        bothSharedPreferences: !!(shared.you && shared.match),
        plan: this.planWith(profile),
      };
      if (yes.mutual && shared.you && shared.match) {
        entry.timesBothAreFree = this.candidates(profile);
        entry.budgetPerPerson = Math.min(shared.you.budget, shared.match.budget);
        entry.areas = [shared.you.area, shared.match.area];
      }
      people.push(entry);
    }
    return {
      yourProfile: this.myProgress(),
      people: people,
      venues: Object.values(CONFIG.venues).map((venue) => ({
        venue: venue.id, name: venue.name, area: venue.area, opens: venue.opens, closes: venue.closes, public: venue.public, fictional: venue.fictional, link: venue.page,
      })),
      safetyRules: [
        "Public venues only, during opening hours.",
        "No home addresses, surnames or phone numbers are exchanged.",
        "Both people approve the plan. Either can cancel with no reason, until the table is booked.",
        "The venue gets a table for two under a first name, confirmed in the venue's own window.",
      ],
    };
  }
}

/** The one page object, shared by the page's buttons and the assistant's actions. */
export class App {
  static page = new WingmanPage();
}
