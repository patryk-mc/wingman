// The portraits, and the line that shows which agents are talking.
//
// Nobody here has a photo, so each person gets a figure behind fluted glass: someone is
// there, and you haven't met yet. It is drawn in code from the profile's id only, so a
// person keeps their portrait and no word of a profile ever reaches the markup. Nothing here
// pretends: a line moves only for a state the caller got from a real event.

/** Backdrop top, backdrop bottom, lamp, figure, the light on their edge. */
const TONES = [
  ["#c4798a", "#4d1f33", "#ffe1d6", "#260c18", "#ffc6bd"],
  ["#2f5a5c", "#0f2226", "#f0c493", "#0a171a", "#e9b483"],
  ["#94a184", "#35402f", "#fbf0ca", "#1a2118", "#efe3b4"],
  ["#a32c3c", "#3a0c18", "#ff8f63", "#1f070d", "#ff9d78"],
  ["#5d3566", "#1d0f27", "#ff9384", "#130a1a", "#f7a08f"],
  ["#e07f62", "#6a1f25", "#ffdcae", "#300d10", "#ffc79a"],
  ["#d3944f", "#6b3119", "#ffe3ab", "#2a120b", "#ffd08a"],
  ["#cbb09a", "#6a473f", "#fff3e2", "#3a211d", "#ffe9d2"],
  ["#43548c", "#141a38", "#f7b98f", "#0b0f22", "#f0a98a"],
];
/** What our own catfish check flagged has no colour. */
const FLAGGED = ["#7a7573", "#211f1f", "#d5cec9", "#121111", "#b5aeaa"];

const drawn = new Map();

export class Art {
  /** A small random number generator, the same for the same id. */
  static dice(id) {
    let seed = 2166136261;
    for (const letter of String(id)) {
      seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
    }
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let mix = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
      return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    };
  }

  static tones(id) {
    let sum = 0;
    for (const letter of String(id)) {
      sum = (sum * 65 + letter.charCodeAt(0)) % 9973;
    }
    return TONES[sum % TONES.length];
  }

  /**
   * The portrait of one profile, as a CSS background image.
   *
   * :param id: The profile's id. Only numbers worked out from it go into the picture.
   * :param look: "glass" or "flagged".
   */
  static picture(id, look = "glass") {
    const key = `${look} ${id}`;
    if (!drawn.has(key)) {
      drawn.set(key, `url("data:image/svg+xml,${encodeURIComponent(Art.svg(id, look))}")`);
    }
    return drawn.get(key);
  }

  static svg(id, look) {
    const roll = Art.dice(id);
    const between = (from, to) => Math.round((from + (to - from) * roll()) * 10) / 10;
    const [top, bottom, lamp, figure, edge] = look === "flagged" ? FLAGGED : Art.tones(id);
    const side = roll() < 0.5 ? -1 : 1;
    const x = 150 + side * between(2, 28);
    const y = between(146, 170);
    const lean = side * between(2, 12);
    const full = roll();
    const soft = (name, colour, from) => `<radialGradient id="${name}"><stop offset="${from}" stop-color="${colour}"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>`;
    const blob = (fill, cx, cy, rx, ry, more = "") => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${fill})" ${more}/>`;
    // One person in one tone, lit from behind: a head, a neck and shoulders, never a face.
    const scene = [
      `<rect x="-300" y="-60" width="900" height="520" fill="url(#back)"/>`,
      blob("lamp", x - side * between(50, 90), y - between(0, 60), 200, 220),
      blob("edge", x - side * 10, y - 2, 70 + full * 16, 88 + full * 18, 'opacity=".8"'),
      blob("edge", x - side * 14, 420, 196, 206, 'opacity=".6"'),
      blob("figure", x + side * 4 + lean, y + full * 24, 70 + full * 18, 84 + full * 24, 'opacity=".94"'),
      blob("figure", x + lean / 2, y + 84, 44, 78, 'opacity=".94"'),
      blob("figure", x + side * 8, 424, 192, 204, 'opacity=".94"'),
      blob("edge", x - side * 30, y + 4, 26, 60, 'opacity=".2"'),
      blob("edge", x - side * 84, 356, 74, 84, 'opacity=".3"'),
    ].join("");
    // The picture is wide, so it can fill any shape: a tall card shows its middle.
    // Each flute squeezes a wider slice of the scene into its width, as real glass does.
    const count = look === "flagged" ? 14 : Math.round(between(11, 17));
    const width = 300 / count;
    const wide = width * (look === "flagged" ? 4.4 : 3.1);
    let glass = "";
    for (let index = -Math.ceil(count / 2); index < count * 1.5; index += 1) {
      const left = index * width;
      const drop = look === "flagged" ? between(-26, 26) : 0;
      glass += `<svg x="${left.toFixed(2)}" width="${(width + 0.4).toFixed(2)}" height="400" viewBox="${(left + width / 2 - wide / 2).toFixed(2)} ${drop} ${wide.toFixed(2)} 400" preserveAspectRatio="none"><use href="#scene"/></svg>`
        + `<rect x="${left.toFixed(2)}" width="${(width + 0.4).toFixed(2)}" height="400" fill="url(#rib)"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 0 600 400" width="1200" height="800"><defs>`
      + `<linearGradient id="back" x2=".3" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`
      + `<linearGradient id="rib"><stop stop-color="#000" stop-opacity=".3"/><stop offset=".22" stop-color="#fff" stop-opacity=".13"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient>`
      + soft("lamp", lamp, 0) + soft("edge", edge, 0.45) + soft("figure", figure, 0.68)
      + `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.1 -.2"/></filter>`
      + `<g id="scene">${scene}</g></defs>`
      + glass
      + `<rect x="-150" width="600" height="400" filter="url(#grain)" opacity=".2" style="mix-blend-mode:overlay"/></svg>`;
  }

  /** A tall portrait. */
  static portrait(profile, look = profile.flagged ? "flagged" : "glass") {
    const node = document.createElement("span");
    node.className = "portrait";
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("style", `background-image:${Art.picture(profile.id, look)}`);
    return node;
  }

  /** A small round portrait with an initial. */
  static disc(profile) {
    const node = Art.initial(Array.from(profile.name || "?")[0], "disc");
    node.setAttribute("style", `background-image:${Art.picture(profile.id, profile.flagged ? "flagged" : "glass")}`);
    return node;
  }

  static initial(letter, className) {
    const node = document.createElement("span");
    node.className = className;
    node.setAttribute("aria-hidden", "true");
    node.textContent = letter;
    return node;
  }

  /** The visitor. Their own words stay out of it: only the initial shows. */
  static you(fields = {}) {
    return Art.disc({ id: "me", name: fields.name || "You" });
  }

  /** The visitor's wingman, which is an agent and not a person, so it has no portrait. */
  static mine() {
    return Art.initial("W", "disc agent");
  }

  static cafe() {
    return Art.initial("J", "disc venue");
  }

  /**
   * Draw who is talking to whom.
   *
   * :param nodes: [{art, name}], from left to right.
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
