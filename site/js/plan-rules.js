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
      if (Object.hasOwn(TIME_SLOTS, id) && !times.includes(id)) {
        times.push(id);
      }
    }
    const budget = Math.max(0, Math.min(200, Math.round(Number(source.budget) || 0)));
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

  /** True when "HH:MM" time lies in [from, to). */
  static timeWithin(time, from, to) {
    return /^\d\d:\d\d$/.test(String(time)) && time >= from && time < to;
  }

  /**
   * Check a proposed plan against both people's shared preferences and the venue.
   *
   * :param plan: {slot, date, time, venue, pricePerPerson}.
   * :param mine: The visitor's shared preferences.
   * :param theirs: The other person's shared preferences.
   * :param venue: {name, public, area, opens, closes} from the venue's own agent.
   * :return: {ok: true} or {ok: false, reason}.
   */
  static check(plan, mine, theirs, venue) {
    const refuse = (reason) => ({ ok: false, reason: reason });
    if (!plan || !Object.hasOwn(TIME_SLOTS, plan.slot)) {
      return refuse("Pick one of the time slots both people are free.");
    }
    if (!PlanRules.overlap(mine, theirs).includes(plan.slot)) {
      return refuse("That time doesn't suit both people.");
    }
    const slot = TIME_SLOTS[plan.slot];
    if (!/^\d{4}-\d\d-\d\d$/.test(String(plan.date)) || new Date(`${plan.date}T00:00:00Z`).getUTCDay() !== slot.day) {
      return refuse(`The date must be a ${slot.label.split(" ")[0]}.`);
    }
    if (!PlanRules.timeWithin(plan.time, slot.from, slot.to)) {
      return refuse(`The time must be between ${slot.from} and ${slot.to}.`);
    }
    if (!venue || venue.public !== true) {
      return refuse("The venue must be a public place.");
    }
    if (!PlanRules.timeWithin(plan.time, venue.opens, venue.closes)) {
      return refuse(`${venue.name} is not open at that time.`);
    }
    const price = Number(plan.pricePerPerson);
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
