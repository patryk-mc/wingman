// Reads the date report our wingman writes. The model is asked for six labelled lines.
// Small models decorate them, number them or answer in JSON, so this code accepts any shape
// that carries the parts, also when some are missing. It never guesses a verdict that is not there.

export const REPORT_FORMAT = `COMMON: what fits between the two people, in two or three plain sentences
DOUBT: what might not fit, in one sentence
TALK: three things they would talk about, separated by " | "
VERDICT: COFFEE or PASS
WHY: the reason for the verdict, in one sentence
UNKNOWN: what the profiles don't say that matters, in one sentence`;

/** A worked example for the prompt. A model that only copies it has not written a report. */
export const REPORT_EXAMPLE = `COMMON: Both play in a band and cook for their neighbours. They also want the same slow Sundays.
DOUBT: One rehearses four nights a week, and the other likes evenings at home.
TALK: first concerts | street food | learning the drums
VERDICT: PASS
WHY: One wants to settle down soon and the other is about to travel for a year.
UNKNOWN: Neither profile says how they handle distance.`;

/** Other words a model uses for the labels. */
const LABELS = {
  COMMON: "common(?:[ _]ground)?|in[ _]common|what (?:they|you|we) have in common|what fits",
  DOUBT: "doubts?|what might not(?: fit)?|concerns?",
  TALK: "talk(?:ing[ _]points|[ _]about|[ _]topics)?|topics",
  VERDICT: "(?:final[ _])?verdict",
  WHY: "why|reason",
  UNKNOWN: "unknowns?",
};
const LABEL_LINES = Object.entries(LABELS).map(([key, words]) => [key, new RegExp(`^[^\\p{L}]*(?:${words})["'\\s]*(?:(?::|\\s[-–—]\\s|[–—])\\s*(.*)|)$`, "iu")]);
const LABEL_KEYS = Object.entries(LABELS).map(([key, words]) => [key, new RegExp(`^(?:${words})$`, "i")]);
const BULLET = /^\s*(?:[-•–—]|\d+[.)])\s*/;
const EXAMPLE_VERDICT = "VERDICT: PASS";
/** A score, or a promise that two people fit. This site gives neither. */
export const SCORES = /\d\s*(%|percent\b)|\b\d+([.,]\d+)?\s*(\/|out of)\s*(5|10|100)\b|\b(perfect|ideal) match\b|\bsoul ?mates?\b/i;
const COPIED = new Set(`${REPORT_FORMAT}\n${REPORT_EXAMPLE}`.split("\n").filter((line) => line !== EXAMPLE_VERDICT));

export class Report {
  /**
   * Parse the wingman's answer.
   *
   * :param text: The model's final text.
   * :return: {ok, common, doubt, talk, verdict, why, unknown, raw}. ok is false when the
   *   answer has no clear verdict. Sentences with a score are left out.
   */
  static parse(text) {
    const raw = String(text ?? "").trim();
    const plain = Report.withoutThinking(raw);
    const json = Report.fromJson(plain);
    const found = json && Report.verdict(json.VERDICT) ? json : Report.fromLines(plain);
    const verdict = Report.verdict(found.VERDICT);
    return {
      ok: verdict !== "",
      common: Report.withoutScores(found.COMMON),
      doubt: Report.withoutScores(found.DOUBT),
      talk: Report.topics(found.TALK),
      verdict: verdict,
      why: Report.withoutScores(found.WHY),
      unknown: Report.withoutScores(found.UNKNOWN),
      raw: raw,
    };
  }

  /** What is kept for a real date whose wingman gave no readable report. It has no verdict. */
  static partial() {
    return {
      ok: false,
      partial: true,
      common: "",
      doubt: "",
      talk: [],
      verdict: "",
      why: "Your wingman couldn't sum it up. Read the exchange yourself.",
      unknown: "",
      raw: "",
    };
  }

  /** Drop a model's thinking, which some models put in front of their answer. */
  static withoutThinking(text) {
    let out = String(text ?? "").replace(/^[\s\S]*<\|channel\|>\s*final\s*<\|message\|>/i, "").replace(/<\|[^|>]*\|>/g, "");
    out = out.replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "");
    // The opening tag can be missing. What follows the last closing tag is the answer.
    out = out.replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, "");
    // With no closing tag there is no telling where the thinking ends.
    return out.replace(/<(?:think|thinking|reasoning)>[\s\S]*$/i, "").trim();
  }

  /** A value without the sentences that give a score or call it a perfect match. */
  static withoutScores(value) {
    return String(value ?? "").split(/(?<=[.!?])\s+/).filter((sentence) => !SCORES.test(sentence)).join(" ");
  }

  /** The parts from labelled lines. The first line with a label wins. */
  static fromLines(text) {
    const found = {};
    let open = ""; // the label whose value may continue on the next lines
    let copying = false;
    for (const source of text.split(/\r?\n/)) {
      const line = source.replace(/[*`#]/g, "").trim();
      if (!line) {
        continue;
      }
      // A line of the prompt repeated is not an answer, and neither is the example's verdict.
      copying = COPIED.has(line) || (copying && line === EXAMPLE_VERDICT);
      if (copying) {
        continue;
      }
      const label = LABEL_LINES.find(([, pattern]) => pattern.test(line));
      if (label) {
        const [key, pattern] = label;
        open = "";
        if (found[key] === undefined) {
          const value = Report.tidy(line.match(pattern)[1] ?? "");
          found[key] = key === "TALK" && value.endsWith(":") ? "" : value;
          open = key === "TALK" || !found[key] ? key : "";
        }
      } else if (open === "TALK" && (BULLET.test(line) || !found.TALK)) {
        found.TALK = [found.TALK, Report.tidy(line.replace(BULLET, ""))].filter(Boolean).join(" | ");
      } else if (open) {
        // One line under an empty label is its value. Anything later is chatter.
        found[open] ||= Report.tidy(line.replace(BULLET, ""));
        open = "";
      }
    }
    return found;
  }

  /** The parts from a JSON object, alone, fenced or inside other text, or null. */
  static fromJson(text) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < start) {
      return null;
    }
    let data;
    try {
      data = JSON.parse(text.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return null;
    }
    // Some models wrap it once, such as {"report": {...}}.
    const inner = Object.values(data).filter((value) => value && typeof value === "object" && !Array.isArray(value));
    for (const object of [data, ...inner]) {
      const found = {};
      for (const [name, value] of Object.entries(object)) {
        const label = LABEL_KEYS.find(([, pattern]) => pattern.test(name.trim()));
        const words = (Array.isArray(value) ? value : [value]).filter((item) => typeof item === "string").map(Report.tidy);
        if (label && words.length && found[label[0]] === undefined) {
          found[label[0]] = words.join(label[0] === "TALK" ? " | " : " ");
        }
      }
      if (found.VERDICT !== undefined) {
        return found;
      }
    }
    return null;
  }

  /** One value without markdown, and without the quotes and comma of a broken JSON line. */
  static tidy(value) {
    return value.replace(/[*`]/g, "").trim().replace(/^["'\s]+(?=\S)|["']\s*,?$/g, "").trim();
  }

  /** Up to three topics from one value. */
  static topics(value) {
    const text = String(value ?? "");
    let parts = text.split("|");
    if (parts.length === 1) {
      const numbered = text.split(/(?:^|\s)[1-9][.)]\s+/).filter((part) => part.trim());
      const commas = text.split(",");
      parts = numbered.length > 1 ? numbered : text.includes(";") ? text.split(";") : commas.length === 3 ? commas : parts;
    }
    return parts.map((part) => part.replace(/^\s*and\s+/i, "").replace(/[\s,;]+$/, "").trim()).filter(Boolean).slice(0, 3);
  }

  /**
   * Read a verdict only when the text is clear.
   *
   * :param value: What the model wrote after "VERDICT:".
   * :return: "coffee", "pass" or "".
   */
  static verdict(value) {
    const text = String(value ?? "").replace(/[^\p{L}\p{N}\s'’/|.,:;!?&-]/gu, " ").trim();
    // The first word decides. "COFFEE or PASS" is the format line repeated, not a choice,
    // and "Coffee? No" or "Coffee, maybe" takes it back.
    const first = text.match(/^\W*(coffee|pass)\b/i);
    if (first) {
      const undecided = /^\W*(coffee|pass)(\W*(\bor\b|[/|&])\W*(coffee|pass)\b|\s*\?|\W+(no|maybe|perhaps)\W*$)/i.test(text);
      return undecided ? "" : first[1].toLowerCase();
    }
    const negated = /\b(not|no|never|hardly|without|skip|avoid|maybe|perhaps|if|unless|unsure|depends)\b|n['’]t\b|\?/i.test(text);
    const yes = !negated && (/^\W*yes\b/i.test(text) || /\bworth (a |the )?coffee\b/i.test(text));
    const no = /^\W*no\W*$|^\W*no[.,;:!]|\bnot worth\b|n['’]t worth\b/i.test(text);
    if (/\byes\b/i.test(text) && no) {
      return "";
    }
    if (yes || no) {
      return yes ? "coffee" : "pass";
    }
    // A few plain words around exactly one of the two, such as "I'd say COFFEE".
    const named = [...new Set((text.match(/\b(coffee|pass)\b/gi) || []).map((word) => word.toLowerCase()))];
    return named.length === 1 && !negated && text.split(/\s+/).length <= 4 ? named[0] : "";
  }
}
