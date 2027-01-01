// The rules a date plan must pass. Code decides these, not the AI: the time must suit
// both people, the venue must be public and open, the price must fit both budgets, and
// nothing personal is exchanged. The main site and the square Worker share this file.

/** The days in the order the page shows them. day is 0 (Sunday) to 6 (Saturday). */
export const DAYS = [
  { id: "mon", name: "Monday", day: 1 },
  { id: "tue", name: "Tuesday", day: 2 },
  { id: "wed", name: "Wednesday", day: 3 },
  { id: "thu", name: "Thursday", day: 4 },
  { id: "fri", name: "Friday", day: 5 },
  { id: "sat", name: "Saturday", day: 6 },
  { id: "sun", name: "Sunday", day: 0 },
];

/** The parts of a day a date can be in. */
export const PARTS = [
  { id: "morning", from: "10:00", to: "12:00" },
  { id: "afternoon", from: "14:00", to: "17:00" },
  { id: "evening", from: "18:00", to: "20:00" },
];

/** The times a person can say they are free, by id, such as "sat_morning". */
export const TIME_SLOTS = {};
for (const { id, name, day } of DAYS) {
  for (const part of PARTS) {
    TIME_SLOTS[`${id}_${part.id}`] = { label: `${name} ${part.id}`, day: day, from: part.from, to: part.to };
  }
}

const WEEKDAYS = DAYS.slice(0, 5).map((day) => day.id);

/** The choices one button makes. */
export const QUICK_TIMES = [
  { label: "Weekends", times: Object.keys(TIME_SLOTS).filter((id) => /^s(at|un)_/.test(id)) },
  { label: "Weekday evenings", times: WEEKDAYS.map((day) => `${day}_evening`) },
  { label: "Any time", times: Object.keys(TIME_SLOTS) },
];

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

  /**
   * Press one button of the week: add its times, or take them off when all are on already.
   *
   * :param times: The slots chosen so far.
   * :param pressed: The slots of the button: one, a whole day, a whole row or a quick choice.
   * :return: The slots chosen now, in the fixed order.
   */
  static toggle(times, pressed) {
    const off = pressed.every((id) => times.includes(id));
    return Object.keys(TIME_SLOTS).filter((id) => (pressed.includes(id) ? !off : times.includes(id)));
  }

  /**
   * The chosen times as a person says them, such as "Sat and Sun all day, weekday evenings".
   *
   * :param times: TIME_SLOTS ids.
   * :return: The words, or "" when nothing is chosen.
   */
  static inWords(times) {
    // Days with the same parts are said together.
    const groups = new Map();
    for (const { id } of DAYS) {
      const parts = PARTS.map((part) => part.id).filter((part) => times.includes(`${id}_${part}`));
      if (parts.length) {
        groups.set(parts.join(), { parts: parts, days: [...(groups.get(parts.join())?.days ?? []), id] });
      }
    }
    const whole = (group) => group.parts.length === PARTS.length;
    const said = [...groups.values()].sort((a, b) => whole(b) - whole(a)).map((group) => PlanRules.groupInWords(group.days, group.parts, whole(group)));
    const words = said.join(", ");
    return words && words[0].toUpperCase() + words.slice(1);
  }

  /** Some days with the same parts, in words: "weekday evenings" or "Sat all day". */
  static groupInWords(days, parts, whole) {
    const and = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0]);
    if (days.length === DAYS.length) {
      return whole ? "any time" : `every ${and(parts)}`;
    }
    const weekdays = days.join() === WEEKDAYS.join();
    if (whole) {
      return `${weekdays ? "weekdays" : and(PlanRules.dayRuns(days))} all day`;
    }
    const many = days.length > 1 ? parts.map((part) => `${part}s`) : parts;
    return `${weekdays ? "weekday" : and(PlanRules.dayRuns(days))} ${and(many)}`;
  }

  /** Short day names, with three or more in a row as "Mon to Thu". */
  static dayRuns(days) {
    const runs = [];
    for (const { id, name } of DAYS) {
      if (!days.includes(id)) {
        runs.push([]);
      } else {
        runs.push([...(runs.pop() ?? []), name.slice(0, 3)]);
      }
    }
    return runs.flatMap((run) => (run.length > 2 ? [`${run[0]} to ${run.at(-1)}`] : run));
  }

  /**
   * Slots with their next dates, soonest first.
   *
   * :param slots: TIME_SLOTS ids.
   * :param today: The date to count from.
   * :return: A list of {slot, label, date, from, to}.
   */
  static upcoming(slots, today = new Date()) {
    return slots
      .map((id) => ({ slot: id, label: TIME_SLOTS[id].label, date: PlanRules.nextDate(id, today), from: TIME_SLOTS[id].from, to: TIME_SLOTS[id].to }))
      .sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from));
  }

  /** Times from upcoming(), one entry for each day: [{date, times}]. */
  static byDay(times) {
    const days = [];
    for (const time of times) {
      if (days.at(-1)?.date !== time.date) {
        days.push({ date: time.date, times: [] });
      }
      days.at(-1).times.push(time);
    }
    return days;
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
   * True when a venue's answer has a plan's time and price. Its words are a model's, so the
   * clock times and numbers are read from them. The date may be in the question only.
   *
   * :param plan: {date, time, pricePerPerson}.
   * :param answer: What the venue's agent said.
   * :param asked: What it was asked.
   */
  static saidByVenue(plan, answer, asked = "") {
    const clock = /\b\d{1,2}:\d\d(?:\s*[ap]\.?m\b)?|\b\d{1,2}\s*[ap]\.?m\b/gi;
    const dashes = (text) => text.replace(/[\u2010-\u2015]/g, "-").replace(/[\u00a0\u202f]/g, " ");
    const text = dashes(answer);
    const times = (text.match(clock) ?? []).map(PlanRules.readTime);
    const numbers = (text.replace(clock, " ").replace(/\d{4}-\d\d-\d\d/g, " ").match(/\d+(?:[.,]\d{1,2})?/g) ?? []).map((number) => Number(number.replace(",", ".")));
    return `${dashes(asked)} ${text}`.includes(plan.date) && times.includes(plan.time) && numbers.includes(plan.pricePerPerson);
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
