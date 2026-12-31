// The marks: every person and agent is a circle with one letter, and the line between two
// circles shows who is talking to whom. A person's colour comes from the profile's id, so
// it stays the same. Nothing here is decoration that pretends: a line moves only for a
// state the caller got from a real event.

/** Soft backgrounds, all light enough for dark ink. */
const TONES = ["#f7cf7a", "#9fd8bd", "#a9c6f5", "#f5b3c8", "#dfb794", "#b9c6d3", "#cfdd86", "#c5b6ef", "#97d3dd"];
/** Chosen so that the demo people all get different colours. */
const SPREAD = 1481;

export class Art {
  /** Make one circle. The letter is set as text, because a name is written by other people. */
  static mono(letter, className, tone = "") {
    const mark = document.createElement("span");
    mark.className = className;
    mark.setAttribute("aria-hidden", "true");
    if (tone) {
      mark.setAttribute("style", `--tone:${tone}`);
    }
    mark.textContent = letter;
    return mark;
  }

  /** The first letter in a text, upper-cased, or "" when it has none. */
  static initial(text) {
    return (String(text ?? "").match(/\p{L}/u)?.[0] ?? "").toUpperCase();
  }

  /** The visitor's wingman. */
  static mine() {
    return Art.mono("W", "mono mine");
  }

  /**
   * The visitor.
   *
   * :param name: The name in their own profile, if they wrote one.
   */
  static you(name = "") {
    return Art.mono(Art.initial(name) || "Y", "mono you");
  }

  /** The same circle under the name js/ui.js uses for a person's place on the line. */
  static disc(profile) {
    return Art.of(profile);
  }

  /** The agent of Juniper Café. */
  static cafe() {
    return Art.mono("J", "mono cafe");
  }

  /** The circle of one profile, or a warning mark when our own check flagged it. */
  static of(profile) {
    if (profile.flagged) {
      return Art.mono("!", "mono flagged");
    }
    let sum = 0;
    for (const letter of String(profile.id)) {
      sum = (sum * SPREAD + letter.charCodeAt(0)) % 9973;
    }
    return Art.mono(Art.initial(profile.name) || Art.initial(profile.id) || "?", "mono", TONES[sum % TONES.length]);
  }

  /**
   * Draw a line with the circles on it.
   *
   * :param nodes: [{art, name, role}], from left to right.
   * :param links: One state per gap: "off", "wait", "out", "back", "done" or "stop".
   * :param label: What the line shows, for screen readers.
   */
  static line(nodes, links, label) {
    const line = document.createElement("div");
    line.className = "line";
    line.setAttribute("role", "img");
    line.setAttribute("aria-label", label);
    nodes.forEach((node, index) => {
      const spot = document.createElement("div");
      spot.className = "spot";
      const name = document.createElement("span");
      name.className = "spot-name";
      name.textContent = node.name;
      spot.append(node.art, name);
      line.append(spot);
      if (index < links.length) {
        const link = document.createElement("div");
        link.className = "link";
        link.dataset.state = links[index];
        link.append(document.createElement("i"));
        line.append(link);
      }
    });
    return line;
  }
}
