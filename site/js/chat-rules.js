// The rules for a message between two people who both said yes. The page and the square both
// use this file, so they never disagree about what fits.

export const CHAT = {
  /** The longest message, in characters. */
  maxText: 500,
  /** How many messages of one pair are kept. The oldest go first. */
  kept: 200,
  /** How many messages one person may send in a minute, to all their matches together. */
  perMinute: 20,
};

export class ChatRules {
  /**
   * A message as plain text. Line breaks stay. Other control characters go, and so do the
   * invisible ones that can turn text around.
   *
   * :param value: What someone typed or another browser sent.
   * :return: The text, which may still be too long, or "" for anything but text.
   */
  static clean(value) {
    return (typeof value === "string" ? value : "")
      .replace(/\r\n?|[\u2028\u2029]/g, "\n")
      .replace(/(?!\n)\p{Cc}/gu, " ")
      .replace(/(?![\u200c\u200d])\p{Cf}/gu, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /** Why a cleaned message can't be sent, or "". */
  static problem(text) {
    if (!text) {
      return "Write something first.";
    }
    return text.length > CHAT.maxText ? `A message can be ${CHAT.maxText} characters at most.` : "";
  }
}
