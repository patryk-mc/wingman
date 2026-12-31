// Private dealbreakers. They are picked from a fixed list, kept in this browser, and
// compared with a profile's published facts by this code. They are never sent to a
// model, a tool result, another site or our server.

export const DEALBREAKERS = {
  smoker: { label: "They smoke", fact: "smoking", hit: ["yes"] },
  any_smoking: { label: "They smoke at all, even sometimes", fact: "smoking", hit: ["yes", "sometimes"] },
  has_kids: { label: "They already have kids", fact: "kids", hit: ["has"] },
  wants_kids: { label: "They want kids", fact: "kids", hit: ["wants"] },
  doesnt_want_kids: { label: "They don't want kids", fact: "kids", hit: ["doesnt_want"] },
  has_dog: { label: "They have a dog", fact: "pets", hit: ["dog"] },
  has_cat: { label: "They have a cat", fact: "pets", hit: ["cat"] },
  pet_allergy: { label: "They're allergic to pets", fact: "pets", hit: ["allergic"] },
  staying_put: { label: "They won't move city", fact: "moving", hit: ["staying"] },
  drinks: { label: "They drink", fact: "drinks", hit: ["social"] },
};

export class Dealbreakers {
  /**
   * Keep only known dealbreaker ids.
   *
   * :param ids: A list of ids from storage or a form.
   * :return: The known ids, without repeats.
   */
  static clean(ids) {
    const out = [];
    for (const id of Array.isArray(ids) ? ids : []) {
      if (Object.hasOwn(DEALBREAKERS, id) && !out.includes(id)) {
        out.push(id);
      }
    }
    return out;
  }

  /**
   * Compare the visitor's dealbreakers with a profile's published facts.
   *
   * :param ids: The visitor's dealbreaker ids.
   * :param facts: The profile's facts, such as {smoking: "no"}.
   * :return: {status, hits, unknown}. status is "clear", "hit" or "unknown"; hits and
   *   unknown are lists of dealbreaker labels.
   */
  static check(ids, facts) {
    const hits = [];
    const unknown = [];
    const published = facts && typeof facts === "object" ? facts : {};
    for (const id of Dealbreakers.clean(ids)) {
      const rule = DEALBREAKERS[id];
      const value = published[rule.fact];
      if (value === undefined) {
        unknown.push(rule.label);
      } else if (rule.hit.includes(value)) {
        hits.push(rule.label);
      }
    }
    let status = "clear";
    if (hits.length) {
      status = "hit";
    } else if (unknown.length) {
      status = "unknown";
    }
    return { status: status, hits: hits, unknown: unknown };
  }
}
