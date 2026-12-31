// The drawings: every wingman is a bird on a wire, and the wire shows who is talking to
// whom. The shapes are <symbol>s in index.html. A bird's colours come from the profile's
// id, so a person keeps their bird. Nothing here is decoration that pretends: a wire moves
// only for a state the caller got from a real event.

const COLOURS = [
  ["#f9b233", "#c97a06", "#ffe3a8", "#e4572e"],
  ["#3fa37c", "#1f7352", "#c3e8d7", "#f9b233"],
  ["#4a7fe0", "#2852a6", "#c9dbfa", "#f9b233"],
  ["#f28bab", "#c4527b", "#ffdbe7", "#f9b233"],
  ["#b07a55", "#7b4d2d", "#ecd2bd", "#f9b233"],
  ["#7d90a3", "#4e5f70", "#dae2ea", "#f9b233"],
  ["#a9bd3f", "#738320", "#ecf2c4", "#e4572e"],
  ["#8a6fd1", "#5b429c", "#ded5f7", "#f9b233"],
  ["#2fa6b8", "#17717f", "#c5e9ee", "#f9b233"],
];
/** Chosen so that the demo people all get different colours. */
const SPREAD = 1481;
const CRESTS = ["art-tuft", "art-crest", "art-cap", ""];

export class Art {
  /** Draw one or more symbols on top of each other. */
  static draw(names, className, style = "") {
    // The tests' stand-in document has no SVG.
    const make = (tag) => (document.createElementNS ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag));
    const svg = make("svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("class", className);
    svg.setAttribute("aria-hidden", "true");
    if (style) {
      svg.setAttribute("style", style);
    }
    for (const name of names.filter(Boolean)) {
      const use = make("use");
      use.setAttribute("href", `#${name}`);
      svg.append(use);
    }
    return svg;
  }

  static mine() {
    return Art.draw(["art-bird", "art-scarf"], "bird mine");
  }

  static you() {
    return Art.draw(["art-you"], "bird human");
  }

  /** The same bird under the name js/ui.js uses for a person's place on the wire. */
  static disc(profile) {
    return Art.of(profile);
  }

  static cafe() {
    return Art.draw(["art-cup"], "bird cup");
  }

  /** The bird of one profile, or a catfish when our own check flagged it. */
  static of(profile) {
    if (profile.flagged) {
      return Art.draw(["art-catfish"], "bird fish");
    }
    let sum = 0;
    for (const letter of String(profile.id)) {
      sum = (sum * SPREAD + letter.charCodeAt(0)) % 9973;
    }
    const [body, wing, belly, beak] = COLOURS[sum % COLOURS.length];
    return Art.draw(["art-bird", CRESTS[sum % CRESTS.length]], "bird", `--body:${body};--wing:${wing};--belly:${belly};--beak:${beak}`);
  }

  /**
   * Draw a wire with its birds.
   *
   * :param nodes: [{art, name, role}], from left to right.
   * :param links: One state per gap: "off", "wait", "out", "back", "done" or "stop".
   * :param label: What the wire shows, for screen readers.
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
