// The marks. A made-up person is a drawn head and shoulders. Everyone else, and every agent,
// is a circle with one letter: we don't know what a real person looks like, so the page never
// invents a face for them. The line between two circles shows who is talking to whom, and it
// moves only for a state the caller got from a real event.
//
// Every shape and colour below is a constant. A profile's id only picks from them, and no
// word of a profile ever reaches the markup.

/** Muted tints that sit on paper, all light enough for dark ink. */
const TONES = ["#ead2cd", "#dcdfca", "#d3dbdf", "#ebdcbd", "#dfd2dd", "#cfdcd3", "#e6d0b9", "#d8d5e2", "#dbd3c6"];
/** Chosen so that the demo people all get different colours. */
const SPREAD = 1481;

const INK = "#1c1714";

/** Backdrops, a little deeper than the tints above, so a drawing stands off the paper. */
const BACK = { rose: "#e2c8c0", sage: "#ced5bc", slate: "#c6d1d6", sand: "#e7d7b5", mauve: "#d8c9d4", mint: "#c3d3c8", clay: "#e0c3aa", lilac: "#cecada", oat: "#dcd2c2" };
/** Clothes. */
const TOP = { wine: "#7a3a42", pine: "#3f5f50", plum: "#6a5368", rust: "#a4623f", navy: "#46586b", ochre: "#b38d4e", teal: "#4b6d6e", ink: "#3b3632", cream: "#f3ebdc", olive: "#777b54", rose: "#b27d76", stone: "#8f8577" };
const BRASS = "#a5813f";

/** How each made-up person looks. grin is an open smile; without it the smile is a line. */
const LOOKS = {
  riley: { skin: "#f4c6a5", shade: "#dda37d", hair: "waves", tone: "#a8452a", top: TOP.pine, back: BACK.rose, extra: ["freckles"], grin: true },
  maya: { skin: "#b9764b", shade: "#9c5d37", hair: "curls", tone: "#3a1f1a", top: TOP.ochre, back: BACK.rose, extra: ["hoops"], grin: true },
  tomas: { skin: "#f0c29e", shade: "#d9a27a", hair: "short", tone: "#6b4128", top: TOP.pine, back: BACK.sage, extra: ["beard", "collar"] },
  ines: { skin: "#f6d3b8", shade: "#e0b092", hair: "bob", tone: "#2b1d2b", top: TOP.plum, back: BACK.mauve, extra: ["glasses"] },
  arjun: { skin: "#a96a42", shade: "#8c5231", hair: "quiff", tone: "#1f1518", top: TOP.rust, back: BACK.sand, extra: ["stubble"], grin: true },
  lena: { skin: "#fbdcc6", shade: "#e8b99b", hair: "bun", tone: "#cf9f55", top: TOP.navy, back: BACK.slate, extra: ["freckles"] },
  sam: { skin: "#7a4a30", shade: "#613821", hair: "afro", tone: "#221619", top: TOP.wine, back: BACK.clay, extra: [], grin: true },
  noor: { skin: "#d9a273", shade: "#bf8656", hair: "scarf", tone: "#4b6d6e", top: "#3a5657", back: BACK.mint, extra: [] },
  kai: { skin: "#f2c9a0", shade: "#d8a878", hair: "shag", tone: "#1d1a24", top: TOP.stone, back: BACK.sand, extra: ["phones"] },
  joana: { skin: "#e9b48c", shade: "#cc9269", hair: "waves", tone: "#4a2c20", top: TOP.cream, back: BACK.clay, extra: ["studs"] },
  marcus: { skin: "#6b4029", shade: "#53301d", hair: "locs", tone: "#241a18", top: TOP.olive, back: BACK.oat, extra: ["goatee"] },
  yuki: { skin: "#f5d2ae", shade: "#dcae83", hair: "fringe", tone: "#1f1a1f", top: TOP.rose, back: BACK.sage, extra: [] },
  diego: { skin: "#c98a5c", shade: "#ad6f44", hair: "curlytop", tone: "#33211a", top: TOP.cream, back: BACK.slate, extra: ["moustache"] },
  amara: { skin: "#5f3824", shade: "#482818", hair: "braid", tone: "#1c1416", top: TOP.rust, back: BACK.sand, extra: ["studs"], grin: true },
  henrik: { skin: "#f3cbb0", shade: "#d9a88a", hair: "side", tone: "#a9a49c", top: TOP.navy, back: BACK.oat, extra: ["specs", "collar"] },
  priya: { skin: "#b67a4e", shade: "#99603a", hair: "long", tone: "#1e1618", top: TOP.teal, back: BACK.rose, extra: ["studs"] },
  mateo: { skin: "#dba67a", shade: "#c08859", hair: "buzz", tone: "#2c1f1b", top: TOP.stone, back: BACK.mint, extra: ["stubble"], grin: true },
  zofia: { skin: "#fad9c2", shade: "#e5b496", hair: "ponytail", tone: "#c07f4a", top: TOP.wine, back: BACK.slate, extra: ["freckles"], grin: true },
  omar: { skin: "#c78d60", shade: "#aa7146", hair: "curlytop", tone: "#1f1719", top: TOP.wine, back: BACK.lilac, extra: ["beard"] },
  beatriz: { skin: "#ecbd98", shade: "#cf9a74", hair: "curls", tone: "#c9c4bb", top: TOP.plum, back: BACK.sage, extra: ["glasses"], grin: true },
  jonas: { skin: "#f6cfb2", shade: "#dcab8a", hair: "topknot", tone: "#96552f", top: TOP.ink, back: BACK.clay, extra: ["beard", "rollneck"] },
  nia: { skin: "#70442c", shade: "#59321f", hair: "buzz", tone: "#1d1516", top: TOP.cream, back: BACK.mauve, extra: ["hoops", "rollneck"], grin: true },
  wei: { skin: "#f0c79d", shade: "#d5a475", hair: "quiff", tone: "#1b181d", top: TOP.navy, back: BACK.lilac, extra: ["specs", "rollneck"] },
  rosa: { skin: "#f0c3a2", shade: "#d49d79", hair: "pixie", tone: "#7a2f28", top: TOP.olive, back: BACK.oat, extra: ["hoops"] },
  eli: { skin: "#f1cdb0", shade: "#d7a988", hair: "pixie", tone: "#6e4a31", top: TOP.ochre, back: BACK.mint, extra: ["beanie"] },
};

const dots = (list, colour) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>`).join("");
const NONE = () => "";

/** Hair behind the head and in front of it. */
const HAIR = {
  curls: { back: (c) => dots([[58, 74, 22], [142, 74, 22], [52, 102, 22], [148, 102, 22], [58, 130, 20], [142, 130, 20], [80, 52, 24], [120, 52, 24], [100, 46, 24]], c), front: (c) => dots([[72, 64, 15], [92, 56, 16], [113, 57, 16], [130, 67, 14]], c) },
  short: { back: NONE, front: (c) => `<path d="M60 92C52 50 78 36 104 38c30 1 42 24 36 54-3-12-7-18-13-22-18 5-38 4-53-1-7 6-11 13-14 23z" fill="${c}"/>` },
  bob: { back: (c) => `<path d="M52 92c-4-40 20-58 48-58s52 18 48 58c-1 18 3 34 1 44-16 8-82 8-98 0-2-10 2-26 1-44z" fill="${c}"/>`, front: (c) => `<path d="M59 90c0-30 17-46 41-46s41 16 41 46c-10-9-24-12-39-12s-29 3-39 12z" fill="${c}"/>` },
  fringe: { back: (c) => `<path d="M53 92c-3-40 19-57 47-57s50 17 47 57l2 32c-6 5-92 5-98 0z" fill="${c}"/>`, front: (c) => `<path d="M58 104c-5-40 14-61 42-61s47 21 42 61c-3-7-5-14-5-22-22 4-52 4-74 0 0 8-2 15-5 22z" fill="${c}"/>` },
  quiff: { back: NONE, front: (c) => `<path d="M60 90c-6-22 0-40 16-44 6-14 34-20 52-6 14 10 17 30 12 50-4-14-9-20-16-24-20 2-34-2-44-8-8 8-16 18-20 32z" fill="${c}"/>` },
  side: { back: NONE, front: (c) => `<path d="M60 94c-9-34 5-54 34-56 32-3 53 15 46 56-3-13-8-21-15-26-17 1-32-4-42-13-6 12-18 20-23 39z" fill="${c}"/>` },
  bun: { back: (c) => `<circle cx="100" cy="32" r="21" fill="${c}"/><ellipse cx="100" cy="78" rx="45" ry="42" fill="${c}"/>`, front: (c) => `<path d="M60 92c-2-32 16-46 40-46s42 14 40 46c-5-18-17-28-33-31-19 3-41 9-47 31z" fill="${c}"/>` },
  topknot: { back: (c) => `<circle cx="100" cy="32" r="14" fill="${c}"/>`, front: (c) => `<path d="M60 94c-5-34 12-52 40-52s45 18 40 52c-2-14-6-22-12-27-18-5-38-5-56 0-6 5-10 13-12 27z" fill="${c}"/>` },
  ponytail: { back: (c) => `<path d="M122 38c42-6 50 38 38 74-4 14 4 24-2 36-14-4-22-18-20-36 3-26 0-44-16-54z" fill="${c}"/><ellipse cx="100" cy="76" rx="43" ry="38" fill="${c}"/>`, front: (c) => `<path d="M60 92c-4-32 14-49 40-49s44 17 40 49c-4-16-12-26-24-30-20-2-46 6-56 30z" fill="${c}"/>` },
  long: { back: (c) => `<path d="M54 90c-3-38 18-56 46-56s49 18 46 56l6 82c-16 9-88 9-104 0z" fill="${c}"/>`, front: (c) => `<path d="M58 104c-5-40 12-60 42-60s47 20 42 60c-3-20-16-38-42-50-26 12-39 30-42 50z" fill="${c}"/>` },
  braid: { back: (c) => `<ellipse cx="100" cy="78" rx="45" ry="43" fill="${c}"/>`, front: (c) => `<path d="M60 94c-4-34 14-51 40-51s44 17 40 51c-4-18-14-28-28-32-20 1-44 8-52 32z" fill="${c}"/>`, over: (c) => `<g fill="${c}" stroke="#ffffff30" stroke-width="2"><ellipse cx="146" cy="112" rx="11" ry="13"/><ellipse cx="149" cy="130" rx="11" ry="12"/><ellipse cx="149" cy="147" rx="10" ry="12"/><ellipse cx="146" cy="163" rx="9" ry="11"/></g>` },
  locs: { back: (c) => `<path d="M58 72v66M51 82v44M142 72v66M149 82v44M67 66v76M133 66v76" stroke="${c}" stroke-width="12" stroke-linecap="round"/><ellipse cx="100" cy="74" rx="46" ry="40" fill="${c}"/>`, front: (c) => `<path d="M58 98c-5-38 14-57 42-57s47 19 42 57c-5-5-7-15-8-27-10-4-19-5-30-10-14 6-26 7-38 10-1 12-3 22-8 27z" fill="${c}"/><path d="M80 48q-8 7-9 19M100 44v15M120 48q8 7 9 19" fill="none" stroke="#ffffff26" stroke-width="2.4" stroke-linecap="round"/>` },
  afro: { back: (c) => `<circle cx="100" cy="74" r="59" fill="${c}"/>`, front: (c) => `<path d="M59 86c1-28 18-42 41-42s40 14 41 42c-10-12-22-16-38-16s-28 4-38 16z" fill="${c}"/>` },
  curlytop: { back: NONE, front: (c) => `<path d="M60 92c-4-22 2-38 14-44h52c12 6 18 22 14 44-3-10-6-17-11-22H71c-5 5-8 12-11 22z" fill="${c}"/>${dots([[70, 54, 14], [86, 44, 15], [104, 41, 15], [121, 46, 14], [132, 58, 12], [94, 60, 12], [113, 60, 12]], c)}` },
  buzz: { back: NONE, front: (c) => `<path d="M60 88c-3-30 14-45 40-45s43 15 40 45c-3-12-7-19-13-22-17-5-37-5-54 0-6 3-10 10-13 22z" fill="${c}" opacity=".88"/>` },
  pixie: { back: (c) => `<ellipse cx="100" cy="82" rx="44" ry="42" fill="${c}"/>`, front: (c) => `<path d="M58 106c-8-42 10-66 42-66 34 0 49 24 42 66-5-8-7-18-8-28-24 2-42-4-50-16-4 14-12 22-20 27 0 6-2 12-6 17z" fill="${c}"/>` },
  scarf: { back: (c) => `<path d="M46 98c0-42 22-64 54-64s54 22 54 64c0 26 10 50 20 74H26c10-24 20-48 20-74z" fill="${c}"/>`, front: (c) => `<path fill-rule="evenodd" d="M50 98c0-40 20-60 50-60s50 20 50 60-18 56-50 56-50-16-50-56zm14-4c0 28 16 45 36 45s36-17 36-45c0-26-15-37-36-37s-36 11-36 37z" fill="${c}"/><path d="M60 138c22 18 58 18 82 0 4 14 0 24-8 30-24 4-50 2-66-8-6-6-9-14-8-22z" fill="${c}"/><path d="M66 150c22 13 48 13 68 2" fill="none" stroke="#00000026" stroke-width="3" stroke-linecap="round"/>` },
  shag: { back: (c) => `<path d="M54 96c-6-40 18-58 46-58s52 18 46 58l4 22-18-6H68l-18 6z" fill="${c}"/>`, front: (c) => `<path d="M59 90c-3-30 16-44 41-44s44 14 41 44l-12-18-6 14-13-17-9 16-12-16-8 16-9-12z" fill="${c}"/>` },
  waves: { back: (c) => `<path d="M54 90c-4-38 18-56 46-56s50 18 46 56c-1 14 10 22 6 38-3 13 4 20-2 30-24 8-76 8-100 0-6-10 1-17-2-30-4-16 7-24 6-38z" fill="${c}"/>`, front: (c) => `<path d="M58 94c-5-34 14-51 42-51s47 17 42 51c-6-16-16-27-32-31-10 14-34 14-48 31z" fill="${c}"/>` },
};

/** Facial hair, drawn under the mouth and the hair. */
const FACIAL = {
  beard: (look) => `<path d="M62 98c2 32 18 44 38 44s36-12 38-44c-6 10-12 12-18 10-12-6-28-6-40 0-6 2-12 0-18-10z" fill="${look.tone}"/>`,
  stubble: (look) => `<path d="M63 102c3 27 18 37 37 37s34-10 37-37c-6 8-12 9-18 7-12-5-26-5-38 0-6 2-12 1-18-7z" fill="${look.tone}" opacity=".22"/>`,
  goatee: (look) => `<path d="M82 116c0-8 8-9 18-9s18 1 18 9c0 14-6 26-18 26s-18-12-18-26z" fill="${look.tone}"/>`,
};
/** On the clothes. */
const WORN = {
  collar: () => `<path d="M80 150l20 20-15 13-17-28zM120 150l-20 20 15 13 17-28z" fill="#fffdf9" opacity=".82"/>`,
  rollneck: (look) => `<path d="M78 141q22 11 44 0l4 19q-26 13-52 0z" fill="${look.top}"/><path d="M75 158q25 12 50 0" fill="none" stroke="#1c171426" stroke-width="2.6" stroke-linecap="round"/>`,
};
/** On the face, over the hair. */
const EXTRA = {
  hoops: () => `<g fill="none" stroke="${BRASS}" stroke-width="3.4"><circle cx="61" cy="116" r="7"/><circle cx="139" cy="116" r="7"/></g>`,
  studs: () => dots([[61, 107, 3], [139, 107, 3]], BRASS),
  glasses: () => `<g fill="#ffffff33" stroke="${INK}" stroke-width="3"><circle cx="84" cy="94" r="13"/><circle cx="116" cy="94" r="13"/><path d="M97 93h6M71 92l-8-3M129 92l8-3" fill="none"/></g>`,
  specs: () => `<g fill="#ffffff33" stroke="${INK}" stroke-width="3"><rect x="70" y="84" width="27" height="20" rx="5"/><rect x="103" y="84" width="27" height="20" rx="5"/><path d="M97 91h6M70 90l-7-2M130 90l7-2" fill="none"/></g>`,
  freckles: (look) => `<g class="detail">${dots([[74, 108, 1.7], [80, 112, 1.7], [86, 107, 1.7], [114, 107, 1.7], [120, 112, 1.7], [126, 108, 1.7]], look.shade)}</g>`,
  moustache: (look) => `<path d="M100 109c-7-3-17-1-21 7 8 2 16 1 21-2 5 3 13 4 21 2-4-8-14-10-21-7z" fill="${look.tone}"/>`,
  phones: () => `<path d="M56 96c-6-74 94-74 88 0" fill="none" stroke="${TOP.navy}" stroke-width="7"/><rect x="48" y="86" width="15" height="28" rx="7" fill="${TOP.navy}"/><rect x="137" y="86" width="15" height="28" rx="7" fill="${TOP.navy}"/>`,
  beanie: () => `<path d="M56 72c-2-32 18-48 44-48s46 16 44 48z" fill="${TOP.wine}"/><rect x="52" y="62" width="96" height="19" rx="9" fill="#8d4a51"/>`,
};
const pick = (parts, look) => look.extra.filter((name) => Object.hasOwn(parts, name)).map((name) => parts[name](look)).join("");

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

  /** The look of a made-up person, or null. */
  static look(id) {
    return Object.hasOwn(LOOKS, id) ? LOOKS[id] : null;
  }

  /** Head and shoulders, from constants only. The class names are what styles.css moves or hides. */
  static bust(look) {
    const hair = HAIR[look.hair];
    return `<g class="sway">${hair.back(look.tone)}`
      + `<path d="M82 124h36v30c0 12-36 12-36 0z" fill="${look.shade}"/>`
      + `<path d="M22 206c2-36 30-48 60-54 10 14 26 14 36 0 30 6 58 18 60 54z" fill="${look.top}"/>${pick(WORN, look)}`
      + `<g class="nod"><circle cx="61" cy="99" r="9" fill="${look.shade}"/><circle cx="139" cy="99" r="9" fill="${look.shade}"/>`
      + `<path d="M61 88c0-26 16-40 39-40s39 14 39 40c0 34-17 52-39 52S61 122 61 88z" fill="${look.skin}"/>${pick(FACIAL, look)}`
      + `<g class="eyes" fill="${INK}"><ellipse cx="84" cy="95" rx="4" ry="5.2"/><ellipse cx="116" cy="95" rx="4" ry="5.2"/></g>`
      + `<g class="detail" fill="none" stroke="${look.hair === "scarf" ? INK : look.tone}" stroke-width="3.2" stroke-linecap="round"><path d="M76 82q8-5 15-1"/><path d="M109 81q8-4 15 1"/></g>`
      + `<path class="detail" d="M100 98q-5 9 2 10" fill="none" stroke="${look.shade}" stroke-width="3" stroke-linecap="round"/>`
      + Art.mouth(look)
      + `${hair.front(look.tone)}${pick(EXTRA, look)}</g>${hair.over ? hair.over(look.tone) : ""}</g>`;
  }

  static mouth(look) {
    if (look.grin) {
      return '<path d="M87 117q13 5 26 0-2 12-13 12t-13-12z" fill="#7d3436"/><path d="M89 118q11 4 22 0-1 4-3 5-8 2-16 0-2-1-3-5z" fill="#fffdf9"/>';
    }
    const covered = look.extra.some((name) => name === "beard" || name === "goatee");
    return `<path d="M89 119q11 8 22 0" fill="none" stroke="${covered ? "#f0d9c8" : "#7d3436"}" stroke-width="3.2" stroke-linecap="round"/>`;
  }

  /** One drawn person in a circle. It has the class of the letter circle, so it takes its size. */
  static person(id) {
    const look = LOOKS[id];
    const node = document.createElement("span");
    node.className = "mono person-art";
    node.setAttribute("aria-hidden", "true");
    // Everyone blinks and moves at their own moment.
    node.setAttribute("style", `--tone:${look.back};--lag:-${((Object.keys(LOOKS).indexOf(id) * 1.7) % 9).toFixed(1)}s`);
    // Safe as markup: the id only picked a look, and every part of the drawing is a constant above.
    node.innerHTML = `<svg viewBox="14 10 172 172" focusable="false">${Art.bust(look)}</svg>`;
    return node;
  }

  /** The visitor's wingman. */
  static mine() {
    return Art.mono("W", "mono mine");
  }

  /**
   * The visitor: the drawing of Riley, the made-up person they play in the demo, or the letter
   * of the name they wrote themselves.
   *
   * :param name: The name in their own profile, if they wrote one.
   */
  static you(name = "") {
    const own = String(name ?? "").trim();
    return own && own !== "Riley" ? Art.mono(Art.initial(own) || "Y", "mono you") : Art.person("riley");
  }

  /** The same circle under the name js/ui.js uses for a person's place on the line. */
  static disc(profile) {
    return Art.of(profile);
  }

  /** The agent of Juniper Café. */
  static cafe() {
    return Art.mono("J", "mono cafe");
  }

  /** One profile: a drawing for a made-up person, a letter for anyone else, or a warning mark when our own check flagged it. */
  static of(profile) {
    if (profile.flagged) {
      return Art.mono("!", "mono flagged");
    }
    if (profile.fictional === true && Art.look(profile.id)) {
      return Art.person(profile.id);
    }
    let sum = 0;
    for (const letter of String(profile.id)) {
      sum = (sum * SPREAD + letter.charCodeAt(0)) % 9973;
    }
    return Art.mono(Art.initial(profile.name) || Art.initial(profile.id) || "?", "mono", TONES[sum % TONES.length]);
  }

  /**
   * The line between two circles, with the dot that moves on it.
   *
   * :param state: "off", "wait", "out", "back", "done" or "stop".
   */
  static wire(state) {
    const wire = document.createElement("div");
    wire.className = "wire";
    wire.dataset.state = state;
    wire.append(document.createElement("i"));
    return wire;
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
        line.append(Art.wire(links[index]));
      }
    });
    return line;
  }
}
