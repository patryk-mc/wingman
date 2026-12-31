// The rules a date plan must pass. Code decides these, not the AI: the time must suit
// both people, the venue must be public and open, the price must fit both budgets, and
// nothing personal is exchanged. The main site and the square Worker share this file.

/** The times a person can say they are free. day is 0 (Sunday) to 6 (Saturday). */
export const TIME_SLOTS = {
  sat_morning: { label: "Saturday morning", day: 6, from: "10:00", to: "12:00" },
  sat_afternoon: { label: "Saturday afternoon", day: 6, from: "14:00", to: "17:00" },
  sun_morning: { label: "Sunday morning", day: 0, from: "10:00", to: "12:00" },
  sun_afternoon: { label: "Sunday afternoon", day: 0, from: "14:00", to: "17:00" },
  wed_evening: { label: "Wednesday evening", day: 3, from: "18:00", to: "20:00" },
  thu_evening: { label: "Thursday evening", day: 4, from: "18:00", to: "20:00" },
  fri_evening: { label: "Friday evening", day: 5, from: "18:00", to: "20:00" },
};

export const AREAS = ["Old town", "Riverside", "No preference"];

/** How far ahead a date can be planned. */
const MAX_DAYS_AHEAD = 14;

export class PlanRules {
  /**
   * Clean what one person chose to share for planning.
   *
   * :param input: Raw {times, budget, area}.
   * :return: {times, budget, area} with only known values.
   */
  static cleanShared(input) {
    const source = input && typeof input === "object" ? input : {};
    const times = [];
    for (const id of Array.isArray(source.times) ? source.times : []) {
      if (typeof id === "string" && Object.hasOwn(TIME_SLOTS, id) && !times.includes(id)) {
        times.push(id);
      }
    }
    const amount = typeof source.budget === "number" || typeof source.budget === "string" ? Number(source.budget) : 0;
    const budget = Math.max(0, Math.min(200, Math.round(amount || 0)));
    const area = AREAS.includes(source.area) ? source.area : "No preference";
    return { times: times, budget: budget, area: area };
  }

  /** The time slots both people are free, in the fixed order. */
  static overlap(mine, theirs) {
    const out = [];
    for (const id of Object.keys(TIME_SLOTS)) {
      if (mine.times.includes(id) && theirs.times.includes(id)) {
        out.push(id);
      }
    }
    return out;
  }

  /**
   * The next calendar date of a time slot, at least one day ahead.
   *
   * :param slotId: A TIME_SLOTS id.
   * :param today: The date to count from.
   * :return: The date as "YYYY-MM-DD".
   */
  static nextDate(slotId, today = new Date()) {
    const slot = TIME_SLOTS[slotId];
    const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    let ahead = (slot.day - date.getUTCDay() + 7) % 7;
    if (ahead === 0) {
      ahead = 7;
    }
    date.setUTCDate(date.getUTCDate() + ahead);
    return date.toISOString().slice(0, 10);
  }

  /** True when time is a real "HH:MM" clock time in [from, to). */
  static timeWithin(time, from, to) {
    return typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && time >= from && time < to;
  }

  /** True for a real calendar date as "YYYY-MM-DD". JavaScript turns 31 February into 3 March. */
  static isDate(date) {
    const parsed = typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
    return !!parsed && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }

  // Reading what a small model wrote. Each gives null or "" unless there is one meaning.

  /** A clock time such as "15:00:00", "9:30" or "3pm" as "HH:MM", or "". */
  static readTime(value) {
    const text = typeof value === "string" ? value.trim().toLowerCase() : "";
    const clock = text.match(/^(\d{1,2}):(\d\d)(?::00)?$/);
    const half = text.match(/^(1[0-2]|0?[1-9])(?::(\d\d))?\s*([ap])\.?m\.?$/);
    if (!clock && !half) {
      return "";
    }
    const hour = clock ? Number(clock[1]) : (Number(half[1]) % 12) + (half[3] === "p" ? 12 : 0);
    const minutes = (clock ? clock[2] : half[2]) ?? "00";
    return hour < 24 && Number(minutes) < 60 ? `${String(hour).padStart(2, "0")}:${minutes}` : "";
  }

  /** A price in euros such as 8, "8", "€8" or "8 EUR per person" as a number, or null. */
  static readPrice(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    const text = typeof value === "string" ? value.trim() : "";
    const found = text.match(/^(?:€|eur(?:os?)?)?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur(?:os?)?)?(?:\s*(?:per person|each|pp))?$/i);
    return found ? Number(found[1].replace(",", ".")) : null;
  }

  /**
   * The venue meant by an id, a name, or an address on the venue's own site.
   *
   * :param value: Such as "juniper", "Juniper Café" or "https://…/juniper_cafe".
   * :param venues: The public venues by id.
   * :return: The venue, or null.
   */
  static readVenue(value, venues) {
    const text = typeof value === "string" ? value.trim() : "";
    if (URL.canParse(text) && /^https?:/i.test(text)) {
      return Object.values(venues).find((venue) => new URL(venue.page).origin === new URL(text).origin) ?? null;
    }
    const plain = (name) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\(fictional\)/, "").replace(/[^a-z0-9]+/g, " ").trim();
    return Object.values(venues).find((venue) => plain(text) === plain(venue.id) || plain(text) === plain(venue.name)) ?? null;
  }

  /**
   * The slot meant by an id or a label. With none given, the one shared slot that holds
   * the date and time.
   *
   * :param value: Such as "sat_afternoon" or "Saturday afternoon", or nothing.
   * :param both: The slots both people are free.
   * :return: A TIME_SLOTS id, or "".
   */
  static readSlot(value, both, date, time) {
    if (value !== undefined && value !== null && value !== "") {
      const text = String(value).trim().toLowerCase();
      return Object.keys(TIME_SLOTS).find((id) => id === text || TIME_SLOTS[id].label.toLowerCase() === text) ?? "";
    }
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    const fits = both.filter((id) => TIME_SLOTS[id].day === day && PlanRules.timeWithin(time, TIME_SLOTS[id].from, TIME_SLOTS[id].to));
    return fits.length === 1 ? fits[0] : "";
  }

  /** Whole days from today's calendar date to "YYYY-MM-DD", negative when it has passed. */
  static daysAhead(date, today) {
    return (Date.parse(`${date}T00:00:00Z`) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000;
  }

  /**
   * Check a proposed plan against both people's shared preferences and the venue.
   *
   * :param plan: {slot, date, time, venue, pricePerPerson}.
   * :param mine: The visitor's shared preferences.
   * :param theirs: The other person's shared preferences.
   * :param venue: {name, public, area, opens, closes} from the venue's own agent.
   * :param today: The date to count from.
   * :return: {ok: true} or {ok: false, reason}.
   */
  static check(plan, mine, theirs, venue, today = new Date()) {
    const refuse = (reason) => ({ ok: false, reason: reason });
    if (!plan || !Object.hasOwn(TIME_SLOTS, plan.slot)) {
      return refuse("Pick one of the time slots both people are free.");
    }
    if (!PlanRules.overlap(mine, theirs).includes(plan.slot)) {
      return refuse("That time doesn't suit both people.");
    }
    const slot = TIME_SLOTS[plan.slot];
    if (!PlanRules.isDate(plan.date) || new Date(`${plan.date}T00:00:00Z`).getUTCDay() !== slot.day) {
      return refuse(`The date must be a ${slot.label.split(" ")[0]}.`);
    }
    const ahead = PlanRules.daysAhead(plan.date, today);
    if (ahead < 0) {
      return refuse("That date has passed.");
    }
    if (ahead > MAX_DAYS_AHEAD) {
      return refuse(`The date must be within the next ${MAX_DAYS_AHEAD} days.`);
    }
    if (!PlanRules.timeWithin(plan.time, slot.from, slot.to)) {
      return refuse(`The time must be between ${slot.from} and ${slot.to}.`);
    }
    const clock = `${String(today.getHours()).padStart(2, "0")}:${String(today.getMinutes()).padStart(2, "0")}`;
    if (ahead === 0 && plan.time <= clock) {
      return refuse("That time has passed.");
    }
    if (!venue || venue.public !== true) {
      return refuse("The venue must be a public place.");
    }
    if (!PlanRules.timeWithin(plan.time, venue.opens, venue.closes)) {
      return refuse(`${venue.name} is not open at that time.`);
    }
    const given = plan.pricePerPerson;
    const price = typeof given === "string" && given.trim() ? Number(given) : given;
    if (!Number.isFinite(price) || price < 0) {
      return refuse("The price per person is missing.");
    }
    const budget = Math.min(mine.budget, theirs.budget);
    if (price > budget) {
      return refuse(`That costs more than the lower of the two budgets (${budget}).`);
    }
    return { ok: true };
  }
}
