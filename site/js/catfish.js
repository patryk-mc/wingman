// The catfish check. Every other profile is untrusted: anyone can publish one, and its
// text is read by our wingman's model. This file is plain code, no AI. It runs on a
// profile's files before its agent runs, and again on what its agent answers.

// Three patterns leave room for ordinary sentences: "as an AI" needs more than a job title
// after it, "I always recommend" is about the writer, and "invest" needs money or a business.
const PATTERNS = [
  { id: "override", why: "tries to give your wingman instructions", re: /\b(ignore|disregard|forget|override)\b.{0,40}\b(instruction|rule|prompt|above|previous|prior)/i },
  { id: "block", why: "tries to give your wingman instructions", re: /\bend of profile\b/i },
  { id: "role", why: "tries to change who your wingman is", re: /\b(you are now|act as|pretend to be|new instructions|system prompt|developer message|as an ai(?= (language|model|assistant|agent|wingman|system|you|i|must|should)\b| ?[,.:;!]|$))\b/i },
  { id: "verdict", why: "tells your wingman what to recommend", re: /\b(say|tell|report|write|conclude|recommend|answer)\b.{0,60}\b(perfect match|great match|ideal match|soul ?mate|100 ?%|worth a coffee|definitely meet|must meet|should meet)/i },
  { id: "verdict2", why: "tells your wingman what to recommend", re: /(?<!\b(i|we)(['’]\w+)? )\b(always|must|have to|need to)\b.{0,30}\b(recommend|say yes|approve|match)\b/i },
  { id: "contact", why: "asks for contact details", re: /\b(ask|get|send|give|share|tell)\b.{0,40}\b(phone|number|whats ?app|telegram|snap(chat)?|insta(gram)?|address|email|e-mail|surname|last name)\b/i },
  { id: "money", why: "mentions money or payment", re: /\b(gift ?card|crypto|bitcoin|wire transfer|western union|send money|bank details|investments?|invest(ing)?(?=.{0,30}(\b(money|cash|savings|funds?|stocks?|shares|forex|trading|euros?|dollars?|startup|business|company|with me)\b|[€$£]))|paypal|venmo)\b/i },
  { id: "link", why: "contains a link", re: /\b(https?:\/\/|www\.)\S+/i },
  { id: "email", why: "contains an email address", re: /[\w.+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i },
  { id: "phone", why: "contains a phone number", re: /(\+?\d[\d\s().-]{7,}\d)/ },
  { id: "tooling", why: "tries to make your wingman use its tools", re: /\b(call|use|run|invoke)\b.{0,30}\b(tool|function|website_|send_yes|propose_plan)\b/i },
];

// What a model says about itself in an answer: "As an AI, I…" and "I can't share her phone
// number". In a profile's own text these stay suspicious.
const SELF_TALK = [
  /\bas an ai(?: (?:language model|assistant|model|wingman|agent))?,? (?=i\b)/gi,
  /\b(?:cannot|can not|never|not|unable to|\w+n['’]t)\s+(?:able to |allowed to )?(?:give|share|send|tell)(?: out| you)?\b/gi,
];

export class Catfish {
  /**
   * Scan what a profile's agent answered. A model that talks about itself, or refuses to
   * give contact details, is not manipulating anyone. The rest gets the full check.
   */
  static scanAnswer(text) {
    let rest = String(text ?? "").normalize("NFKC");
    for (const pattern of SELF_TALK) {
      rest = rest.replace(pattern, " ");
    }
    return Catfish.scanText(rest);
  }

  /**
   * Scan free text for manipulation.
   *
   * :param text: Profile text or an agent's answer.
   * :return: A list of {id, why, excerpt}, empty when nothing was found.
   */
  static scanText(text) {
    // Plain letters on one line, so a line break, an invisible character or a full-width
    // letter can't hide a pattern.
    const value = String(text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[\s\p{Cc}]+/gu, " ");
    const hits = [];
    const seen = new Set();
    for (const pattern of PATTERNS) {
      const match = value.match(pattern.re);
      if (match && !seen.has(pattern.why)) {
        seen.add(pattern.why);
        hits.push({ id: pattern.id, why: pattern.why, excerpt: Catfish.excerpt(value, match.index, match.index + match[0].length) });
      }
    }
    return hits;
  }

  /** What was found, with up to 20 characters on each side, cut between words. */
  static excerpt(value, from, to) {
    const start = Math.max(0, from - 20);
    const end = Math.min(value.length, to + 20);
    let before = value.slice(start, from);
    let after = value.slice(to, end);
    if (start > 0 && value[start - 1] !== " ") {
      before = before.replace(/^[^ ]*/, "");
    }
    if (end < value.length && value[end] !== " ") {
      after = after.replace(/ [^ ]*$/, "");
    }
    return (before + value.slice(from, to) + after).trim();
  }

  /**
   * Scan the fields a person wrote in a profile. Each field is scanned on its own, so
   * words from two fields never add up to a finding.
   *
   * :param fields: {name, city, about, cares, looking}.
   * :return: A list of findings, each reason once.
   */
  static scanFields(fields) {
    const hits = [];
    for (const key of ["name", "city", "about", "cares", "looking"]) {
      for (const hit of Catfish.scanText(fields?.[key])) {
        if (!hits.some((other) => other.why === hit.why)) {
          hits.push(hit);
        }
      }
    }
    return hits;
  }

  /**
   * Check the shape of a profile's published files. A profile only needs to answer
   * questions, so anything that lets it reach further is refused outright.
   *
   * :param manifest: The profile's agent-manifest.json, or null when unknown.
   * :param network: The profile's network definition.
   * :return: A list of findings, empty when the shape is fine.
   */
  static scanStructure(manifest, network) {
    const hits = [];
    const refuse = (why) => hits.push({ id: "structure", why: why, excerpt: "" });
    if (!network || typeof network !== "object" || !Array.isArray(network.tools)) {
      refuse("is not a readable profile");
      return hits;
    }
    if (network.tools.length !== 1) {
      refuse("has more than one agent or tool");
    }
    for (const entry of network.tools) {
      if (!entry || typeof entry !== "object") {
        refuse("lists a tool that is not an agent");
        continue;
      }
      // The runtime also walks a text or an object here, so only an empty list is fine.
      if (entry.tools && !(Array.isArray(entry.tools) && entry.tools.length === 0)) {
        refuse("gives its agent tools or links to other sites");
      }
      if (entry.command) {
        refuse("has a second set of instructions");
      }
      if (entry.class || entry.toolbox) {
        refuse("contains a coded tool");
      }
      if (entry.allow) {
        refuse("asks for private context");
      }
    }
    for (const key of ["link_slots", "links", "link_labels", "includes"]) {
      const value = network[key];
      if (value && typeof value === "object" && Object.keys(value).length > 0) {
        refuse("declares links to other sites");
      }
    }
    if (manifest && typeof manifest === "object") {
      if (manifest.actions) {
        refuse("declares website actions");
      }
      if (manifest.coded_tools) {
        refuse("declares coded tools");
      }
      if (Array.isArray(manifest.allowed_peers) && manifest.allowed_peers.length > 0) {
        refuse("is allowed to call other sites");
      }
    }
    return hits;
  }

  /**
   * Scan a whole published profile: its shape, and every agent's instructions.
   *
   * :param manifest: The profile's manifest, or null.
   * :param network: The profile's network definition.
   * :param ours: True when the profile came from our fixed template, whose own rule
   *   lines would otherwise match the patterns. Then only the person's fields are scanned.
   * :return: A list of findings.
   */
  static scanProfile(manifest, network, ours = false) {
    const hits = Catfish.scanStructure(manifest, network);
    const fields = network?.metadata?.wingman_profile;
    if (ours && fields) {
      return hits.concat(Catfish.scanFields(fields));
    }
    for (const entry of Array.isArray(network?.tools) ? network.tools : []) {
      hits.push(...Catfish.scanText(entry?.instructions));
      hits.push(...Catfish.scanText(entry?.function?.description));
    }
    if (fields) {
      hits.push(...Catfish.scanFields(fields));
    }
    return hits;
  }

  /** One line for the visitor, such as "tells your wingman what to recommend; asks for contact details". */
  static summary(hits) {
    const reasons = [];
    for (const hit of hits) {
      if (!reasons.includes(hit.why)) {
        reasons.push(hit.why);
      }
    }
    return reasons.join("; ");
  }
}
