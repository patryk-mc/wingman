// Compares the venues for one pair and picks one. Code decides here, not the AI. It uses only
// what each venue's own agent read from its own booking page in this visit, and what both
// people chose to share. Pure functions: nothing here touches the page or the network.

import { PlanRules, TIME_SLOTS } from "./plan-rules.js";

/** How long a venue's answer may be used. Bookings are checked again with the venue anyway. */
export const ANSWER_MAX_AGE_MS = 15 * 60_000;
/** The most dates and times one answer may hold. */
const MAX_DAYS = 14;
const MAX_TIMES = 48;
/** Alternatives shown next to the recommended plan. */
const MAX_ALTERNATIVES = 3;
const NO_PREFERENCE = "No preference";

export class VenueChoice {
  /**
   * Read what a venue's own actions returned while its agent answered. Anything that isn't
   * clear, or that another venue could have said, makes the whole answer unusable.
   *
   * :param venue: The venue that was asked, from CONFIG.venues.
   * :param results: The results of its actions, in order.
   * :return: {price, days: {date: {open, opens, closes, times}}} or {problem}.
   */
  static readAnswer(venue, results) {
    const answers = results.filter((result) => result && typeof result === "object" && result.ok === true && "days" in result);
    if (!answers.length) {
      return { problem: "it gave no free times" };
    }
    const days = {};
    let price = null;
    for (const answer of answers) {
      if (answer.name !== venue.name || answer.area !== venue.area || answer.public !== true || answer.fictional !== true) {
        return { problem: "the answer doesn't match the place that was asked" };
      }
      const spend = answer.typicalSpendPerPerson;
      if (typeof spend !== "number" || !(spend > 0 && spend <= 200) || answer.currency !== "EUR") {
        return { problem: "it gave no clear price" };
      }
      if (price !== null && price !== spend) {
        return { problem: "it gave two different prices" };
      }
      price = spend;
      if (!Array.isArray(answer.days) || !answer.days.length || answer.days.length > MAX_DAYS) {
        return { problem: "it gave no free times" };
      }
      for (const day of answer.days) {
        const read = VenueChoice.readDay(day);
        if (!read || (Object.hasOwn(days, day.date) && JSON.stringify(days[day.date]) !== JSON.stringify(read))) {
          return { problem: "its hours and free times don't add up" };
        }
        days[day.date] = read;
      }
    }
    return { price: price, days: days };
  }

  /** One date of an answer, or null when it is malformed or contradicts itself. */
  static readDay(day) {
    if (!day || !PlanRules.isDate(day.date) || typeof day.open !== "boolean" || !Array.isArray(day.freeTimes) || day.freeTimes.length > MAX_TIMES) {
      return null;
    }
    if (!day.open) {
      return day.freeTimes.length ? null : { open: false, times: [] };
    }
    const isClock = (time) => PlanRules.timeWithin(time, "00:00", "24:00");
    const good = isClock(day.opens) && isClock(day.closes) && day.opens < day.closes
      && day.freeTimes.every((time) => PlanRules.timeWithin(time, day.opens, day.closes));
    return good ? { open: true, opens: day.opens, closes: day.closes, times: [...new Set(day.freeTimes)].sort() } : null;
  }

  /** True when a venue's answer, still fresh, has this plan's date, time and price. */
  static gave(answer, plan, now) {
    return !!answer && !answer.problem && now - answer.at >= 0 && now - answer.at <= ANSWER_MAX_AGE_MS
      && answer.price === plan.pricePerPerson && answer.days[plan.date]?.times.includes(plan.time) === true;
  }

  /**
   * Compare the venues. First the number of area wishes met, then the earliest date and time,
   * then the lower typical spend, then the venue's id, so the same facts always give the same
   * answer.
   *
   * :param venues: The public venues by id.
   * :param heard: What each venue answered, by id: {at, price, days} or {at, problem}.
   * :param times: The times both people are free, from PlanRules.upcoming().
   * :param mine: The visitor's shared preferences.
   * :param theirs: The other person's.
   * :param now: The date and time to count from.
   * :return: {best, alternatives, leftOut: [{venue, reason}], answered, total}. best is a plan, or null.
   */
  static compare({ venues, heard, times, mine, theirs, now }) {
    const places = Object.values(venues);
    const leftOut = [];
    const fits = [];
    let answered = 0;
    for (const venue of places) {
      const answer = Object.hasOwn(heard, venue.id) ? heard[venue.id] : null;
      if (!answer || now - answer.at > ANSWER_MAX_AGE_MS) {
        leftOut.push({ venue: venue.id, reason: "it didn't answer" });
        continue;
      }
      if (answer.problem) {
        leftOut.push({ venue: venue.id, reason: `${answer.problem}, so it can't be checked` });
        continue;
      }
      answered += 1;
      const options = VenueChoice.options(venue, answer, times, mine, theirs, now);
      if (options.length) {
        fits.push(...options);
      } else {
        leftOut.push({ venue: venue.id, reason: VenueChoice.whyNot(venue, answer, times, mine, theirs) });
      }
    }
    const wishes = (plan) => [mine.area, theirs.area].filter((area) => area === venues[plan.venue].area).length;
    fits.sort((a, b) => wishes(b) - wishes(a) || `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)
      || a.pricePerPerson - b.pricePerPerson || a.venue.localeCompare(b.venue));
    const best = fits[0] ?? null;
    // Every other place once, at its own first time, then other times at the chosen place.
    const firsts = fits.filter((plan, index) => plan.venue !== best.venue && fits.findIndex((other) => other.venue === plan.venue) === index);
    const later = fits.filter((plan) => plan !== best && plan.venue === best.venue);
    return { best: best, alternatives: [...firsts, ...later].slice(0, MAX_ALTERNATIVES), rival: firsts[0] ?? null, leftOut: leftOut, answered: answered, total: places.length };
  }

  /** The first free time of a venue in each shared slot that passes every rule of a plan. */
  static options(venue, answer, times, mine, theirs, now) {
    const out = [];
    for (const slot of times) {
      const day = answer.days[slot.date];
      for (const time of day?.open ? day.times : []) {
        const plan = { slot: slot.slot, date: slot.date, time: time, venue: venue.id, pricePerPerson: answer.price };
        // Both the hours it just gave and the ones we know it by must allow the time.
        const said = { ...venue, week: null, opens: day.opens, closes: day.closes };
        if (PlanRules.check(plan, mine, theirs, said, now).ok && PlanRules.check(plan, mine, theirs, venue, now).ok) {
          out.push(plan);
          break;
        }
      }
    }
    return out;
  }

  /** Why a venue that answered has nothing for these two. */
  static whyNot(venue, answer, times, mine, theirs) {
    if (answer.price > Math.min(mine.budget, theirs.budget)) {
      return `about €${answer.price} each is over the lower of your two budgets`;
    }
    const causes = new Set();
    for (const slot of times) {
      const day = answer.days[slot.date];
      if (!day) {
        causes.add("it gave no times for your dates");
      } else if (!day.open) {
        causes.add("closed");
      } else if (day.closes <= TIME_SLOTS[slot.slot].from || day.opens >= TIME_SLOTS[slot.slot].to) {
        causes.add("not open yet");
      } else {
        causes.add("fully booked");
      }
    }
    const words = [...causes];
    return words[0]?.startsWith("it gave") ? words[0] : `${words.join(" or ").replace("not open yet", "not open")} when you're both free`;
  }

  /**
   * How a place's area fits what the two asked for. It never says both asked for it unless
   * both did.
   *
   * :param area: The venue's area.
   * :param mine: The visitor's shared preferences.
   * :param theirs: The other person's.
   * :param name: The other person's first name.
   */
  static areaWords(area, mine, theirs, name) {
    const you = mine.area === NO_PREFERENCE ? "" : mine.area;
    const them = theirs.area === NO_PREFERENCE ? "" : theirs.area;
    if (!you && !them) {
      return `It's in ${area}, and neither of you minds where.`;
    }
    if (you === them) {
      return you === area ? `It's in ${area}, which you both asked for.` : `It's in ${area}, although you both asked for ${you}.`;
    }
    const asked = [you ? `you asked for ${you}` : "", them ? `${name} asked for ${them}` : ""].filter(Boolean);
    if (asked.length === 1) {
      const other = you ? `${name} doesn't mind where` : "you don't mind where";
      return (you || them) === area
        ? `It's in ${area}, which ${you ? "you" : name} asked for, and ${other}.`
        : `It's in ${area}, although ${asked[0]}.`;
    }
    return `It's in ${area}: ${asked.join(", and ")}.`;
  }

  /**
   * The reason for a comparison's best plan, in the order the rules were applied.
   *
   * :param result: From compare(), with a best plan.
   * :param venues: The public venues by id.
   */
  static reason(result, venues, mine, theirs, name) {
    const { best, rival, answered, total } = result;
    const words = [VenueChoice.areaWords(venues[best.venue].area, mine, theirs, name)];
    if (rival) {
      const wishes = (plan) => [mine.area, theirs.area].filter((area) => area === venues[plan.venue].area).length;
      const other = venues[rival.venue].name;
      const when = (plan) => `${plan.date}${plan.time}`;
      if (wishes(best) > wishes(rival)) {
        words.push("No other place that fits is closer to what you asked for.");
      } else if (when(best) < when(rival)) {
        words.push(`It has room sooner than ${other}.`);
      } else if (best.pricePerPerson < rival.pricePerPerson) {
        words.push(`It has room as soon as ${other}, and costs less.`);
      } else {
        words.push(`It was level with ${other}, so the fixed order decided.`);
      }
    } else {
      words.push("It's the only place that fits.");
    }
    if (answered < total) {
      words.push(`Compared with what ${answered} of ${total} places answered.`);
    }
    return words.join(" ");
  }
}
