// Reads the date report our wingman writes. The model is asked for five labelled
// lines; this code turns them into a report card and refuses anything that is not one.

export const REPORT_FORMAT = `COMMON: what the two people share, in one or two sentences
TALK: three things they would talk about, separated by " | "
VERDICT: COFFEE or PASS
WHY: the reason for the verdict, in one sentence
UNKNOWN: what the profiles don't say that matters, in one sentence`;

export class Report {
  /**
   * Parse the wingman's answer.
   *
   * :param text: The model's final text.
   * :return: {ok, common, talk, verdict, why, unknown, raw}. ok is false when the
   *   answer has no verdict line.
   */
  static parse(text) {
    const raw = String(text ?? "").trim();
    const found = {};
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^[\s*#>-]*\**\s*(COMMON|TALK|VERDICT|WHY|UNKNOWN)\**\s*:\**\s*(.*)$/i);
      if (match && found[match[1].toUpperCase()] === undefined) {
        found[match[1].toUpperCase()] = match[2].replace(/\*\*/g, "").trim();
      }
    }
    const talk = [];
    for (const part of String(found.TALK ?? "").split("|")) {
      const topic = part.trim();
      if (topic && talk.length < 3) {
        talk.push(topic);
      }
    }
    let verdict = "";
    if (/\bcoffee\b/i.test(found.VERDICT ?? "")) {
      verdict = "coffee";
    } else if (/\bpass\b/i.test(found.VERDICT ?? "")) {
      verdict = "pass";
    }
    return {
      ok: verdict !== "",
      common: found.COMMON ?? "",
      talk: talk,
      verdict: verdict,
      why: found.WHY ?? "",
      unknown: found.UNKNOWN ?? "",
      raw: raw,
    };
  }
}
