// The drawings. People are illustrated, because nobody here has a photo, and every person's
// wingman is a small talking bubble in that person's colour. Only the made-up people have a
// drawn face. For anyone else we don't know what they look like, so the page shows their
// wingman instead of inventing a face for them.
//
// Every shape below is a constant. A profile's id only picks from them, and no word of a
// profile ever reaches the markup.

const INK = "#1c1714";

/** How each made-up person looks: skin, its shade, hair, hair colour, top, backdrop, extras. */
const LOOKS = {
  maya: { skin: "#b9764b", shade: "#9c5d37", hair: "curls", tone: "#3a1f1a", top: "#d9b56c", back: "#ead2cd", extra: ["hoops"] },
  tomas: { skin: "#f0c29e", shade: "#d9a27a", hair: "short", tone: "#6b4128", top: "#2f5d46", back: "#cfdcd3", extra: ["beard"] },
  ines: { skin: "#f6d3b8", shade: "#e0b092", hair: "bob", tone: "#2b1d2b", top: "#6d5273", back: "#dfd2dd", extra: ["glasses"] },
  arjun: { skin: "#a96a42", shade: "#8c5231", hair: "quiff", tone: "#1f1518", top: "#a5613a", back: "#e6d0b9", extra: ["stubble"] },
  lena: { skin: "#fbdcc6", shade: "#e8b99b", hair: "bun", tone: "#e0a63f", top: "#46647a", back: "#d3dbdf", extra: ["freckles"] },
  sam: { skin: "#7a4a30", shade: "#613821", hair: "afro", tone: "#221619", top: "#96465a", back: "#dbd3c6", extra: [] },
  noor: { skin: "#d9a273", shade: "#bf8656", hair: "scarf", tone: "#66774f", top: "#4f5f3c", back: "#dcdfca", extra: [] },
  kai: { skin: "#f2c9a0", shade: "#d8a878", hair: "shag", tone: "#1d1a24", top: "#4b4f63", back: "#ebdcbd", extra: ["phones"] },
  joana: { skin: "#e9b48c", shade: "#cc9269", hair: "pony", tone: "#4a2c22", top: "#a5613a", back: "#d3dbdf", extra: ["lines"] },
  marcus: { skin: "#6b4029", shade: "#54301d", hair: "bald", tone: "#2a1b18", top: "#46647a", back: "#ebdcbd", extra: ["beard"] },
  yuki: { skin: "#f7d7ba", shade: "#e2b594", hair: "straight", tone: "#1f1b22", top: "#4f5f3c", back: "#dcdfca", extra: ["fringe"] },
  diego: { skin: "#d79a6b", shade: "#b97c50", hair: "waves", tone: "#b07a3c", top: "#2f6672", back: "#e6d0b9", extra: ["stubble"] },
  amara: { skin: "#5f3826", shade: "#4a2a1b", hair: "puffs", tone: "#1d1416", top: "#b0532f", back: "#efd9b0", extra: ["studs"] },
  henrik: { skin: "#f5cfb5", shade: "#deae90", hair: "sides", tone: "#c9c2b8", top: "#5b6472", back: "#cfdcd3", extra: ["frames", "lines"] },
  priya: { skin: "#b27549", shade: "#935b35", hair: "braid", tone: "#1c1419", top: "#8a3f62", back: "#ead2cd", extra: ["studs"] },
  mateo: { skin: "#c98a5c", shade: "#aa6f45", hair: "beanie", tone: "#2b1c18", top: "#3f6b45", back: "#d3dbdf", extra: ["stubble"] },
  zofia: { skin: "#fbe0cd", shade: "#e9bda2", hair: "pixie", tone: "#efd08a", top: "#33566f", back: "#e6d0b9", extra: ["studs"] },
  omar: { skin: "#bd8152", shade: "#9d663c", hair: "crop", tone: "#211a1b", top: "#6a4a35", back: "#dcdfca", extra: ["beard", "frames"] },
  beatriz: { skin: "#eebf9c", shade: "#d19d78", hair: "curls", tone: "#dcd6cd", top: "#96465a", back: "#d3dbdf", extra: ["lines", "studs"] },
  jonas: { skin: "#f3c5a2", shade: "#db9f7b", hair: "topknot", tone: "#a4532b", top: "#5a5348", back: "#cfdcd3", extra: ["beard"] },
  nia: { skin: "#845033", shade: "#693d25", hair: "locs", tone: "#33211c", top: "#2f7467", back: "#ebdcbd", extra: ["band"] },
  wei: { skin: "#f1cda6", shade: "#d9ab80", hair: "crop", tone: "#17151b", top: "#4b4f63", back: "#dfd2dd", extra: ["glasses"] },
  rosa: { skin: "#e2a980", shade: "#c5885e", hair: "bob", tone: "#8e8580", top: "#5d3f63", back: "#ead2cd", extra: ["frames", "lines"] },
  eli: { skin: "#f8d3bb", shade: "#e3ae90", hair: "shag", tone: "#c9743a", top: "#64763f", back: "#dfd2dd", extra: ["freckles"] },
  clara: { skin: "#eec3a0", shade: "#d3a07a", hair: "pony", tone: "#2a1a17", top: "#2f6672", back: "#efd9b0", extra: ["hoops"] },
  felix: { skin: "#f2cbaa", shade: "#d9a883", hair: "short", tone: "#8a8078", top: "#5a5348", back: "#d3dbdf", extra: ["glasses", "stubble"] },
  layla: { skin: "#cf9566", shade: "#b1784c", hair: "straight", tone: "#241719", top: "#b0532f", back: "#dcdfca", extra: ["studs"] },
  theo: { skin: "#8a5536", shade: "#6f4128", hair: "quiff", tone: "#1e1517", top: "#3f6b45", back: "#ead2cd", extra: ["beard"] },
  riley: { skin: "#f4c6a5", shade: "#dda37d", hair: "waves", tone: "#a8452a", top: "#7a1f2e", back: "#ead2cd", extra: ["freckles"] },
};
/** The looks a visitor can choose for themselves. */
export const MY_LOOKS = ["riley", "sam", "ines", "arjun", "noor", "tomas", "lena", "kai", "maya"];
const COLOURS = ["#2f5d46", "#46647a", "#6d5273", "#96465a", "#94692a", "#4f5f3c"];
/** The same colours made light, to write on. */
const TINTS = ["#cfdcd3", "#d3dbdf", "#dfd2dd", "#ead2cd", "#e6d0b9", "#dcdfca"];

const HAIR = {
  curls: {
    back: (c) => [[58, 74, 22], [142, 74, 22], [52, 102, 22], [148, 102, 22], [58, 130, 20], [142, 130, 20], [80, 52, 24], [120, 52, 24], [100, 46, 24]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join(""),
    front: (c) => [[72, 64, 15], [92, 56, 16], [113, 57, 16], [130, 67, 14]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join(""),
  },
  short: { back: () => "", front: (c) => `<path d="M60 92C52 50 78 36 104 38c30 1 42 24 36 54-3-12-7-18-13-22-18 5-38 4-53-1-7 6-11 13-14 23z" fill="${c}"/>` },
  bob: { back: (c) => `<path d="M52 92c-4-40 20-58 48-58s52 18 48 58c-1 18 3 34 1 44-16 8-82 8-98 0-2-10 2-26 1-44z" fill="${c}"/>`, front: (c) => `<path d="M59 90c0-30 17-46 41-46s41 16 41 46c-10-9-24-12-39-12s-29 3-39 12z" fill="${c}"/>` },
  quiff: { back: () => "", front: (c) => `<path d="M60 90c-6-22 0-40 16-44 6-14 34-20 52-6 14 10 17 30 12 50-4-14-9-20-16-24-20 2-34-2-44-8-8 8-16 18-20 32z" fill="${c}"/>` },
  bun: { back: (c) => `<circle cx="100" cy="32" r="21" fill="${c}"/><ellipse cx="100" cy="78" rx="45" ry="42" fill="${c}"/>`, front: (c) => `<path d="M60 92c-2-32 16-46 40-46s42 14 40 46c-5-18-17-28-33-31-19 3-41 9-47 31z" fill="${c}"/>` },
  afro: { back: (c) => `<circle cx="100" cy="74" r="59" fill="${c}"/>`, front: (c) => `<path d="M59 86c1-28 18-42 41-42s40 14 41 42c-10-12-22-16-38-16s-28 4-38 16z" fill="${c}"/>` },
  scarf: { back: (c) => `<path d="M46 98c0-42 22-64 54-64s54 22 54 64c0 26 8 46 14 62H32c6-16 14-36 14-62z" fill="${c}"/>`, front: (c) => `<path fill-rule="evenodd" d="M50 98c0-40 20-60 50-60s50 20 50 60-18 56-50 56-50-16-50-56zm14-4c0 28 16 45 36 45s36-17 36-45c0-26-15-37-36-37s-36 11-36 37z" fill="${c}"/><path d="M60 138c22 18 58 18 82 0 4 14 0 24-8 30-24 4-50 2-66-8-6-6-9-14-8-22z" fill="${c}"/><path d="M66 150c22 13 48 13 68 2" fill="none" stroke="#00000026" stroke-width="3" stroke-linecap="round"/>` },
  shag: { back: (c) => `<path d="M54 96c-6-40 18-58 46-58s52 18 46 58l4 22-18-6H68l-18 6z" fill="${c}"/>`, front: (c) => `<path d="M59 90c-3-30 16-44 41-44s44 14 41 44l-12-18-6 14-13-17-9 16-12-16-8 16-9-12z" fill="${c}"/>` },
  bald: { back: () => "", front: () => "" },
  sides: { back: () => "", front: (c) => `<path d="M60 108c-10-16-9-40 7-50 1 18-1 34-7 50zM140 108c10-16 9-40-7-50-1 18 1 34 7 50z" fill="${c}"/>` },
  crop: { back: () => "", front: (c) => `<path d="M59 90c-5-26 3-45 24-49 24-6 50 1 56 23 2 9 2 18 1 26-3-11-7-18-13-22-16 0-33-3-45-11-8 9-18 15-23 33z" fill="${c}"/>` },
  pixie: { back: (c) => `<ellipse cx="100" cy="76" rx="45" ry="38" fill="${c}"/>`, front: (c) => `<path d="M57 96c-6-36 14-54 45-52 27 2 43 20 41 48-9-8-15-17-19-27-13 11-33 15-51 13-7 4-12 10-16 18z" fill="${c}"/>` },
  straight: { back: (c) => `<path d="M53 92c-4-40 19-58 47-58s51 18 47 58c-1 26 3 52 4 76-16 8-86 8-102 0 1-24 5-50 4-76z" fill="${c}"/>`, front: (c) => `<path d="M57 100c-4-38 14-56 43-56s47 18 43 56c-7-15-19-29-43-42-24 13-36 27-43 42z" fill="${c}"/>` },
  pony: { back: (c) => `<path d="M126 42c34-10 50 20 42 60-3 16-12 28-24 32 8-24 4-54-18-74z" fill="${c}"/><ellipse cx="100" cy="78" rx="45" ry="42" fill="${c}"/>`, front: (c) => `<path d="M59 94c-3-34 15-50 43-50s42 16 39 50c-6-16-14-25-25-31-22 1-46 9-57 31z" fill="${c}"/>` },
  braid: { back: (c) => `<path d="M54 92c-4-40 18-58 46-58s50 18 46 58c-1 16-4 26-10 34H64c-6-8-9-18-10-34z" fill="${c}"/>${[[146, 118, 13], [150, 136, 12], [150, 153, 11], [147, 169, 9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join("")}`, front: (c) => `<path d="M57 98c-4-36 14-54 43-54s47 18 43 54c-7-15-22-31-51-38-18 9-29 21-35 38z" fill="${c}"/>` },
  puffs: { back: (c) => `<circle cx="57" cy="52" r="27" fill="${c}"/><circle cx="143" cy="52" r="27" fill="${c}"/><ellipse cx="100" cy="76" rx="43" ry="38" fill="${c}"/>`, front: (c) => `<path d="M59 88c1-29 17-44 41-44s40 15 41 44c-9-14-23-22-41-24-18 2-32 10-41 24z" fill="${c}"/><path d="M100 44v20" stroke="#ffffff30" stroke-width="2.5"/>` },
  topknot: { back: (c) => `<circle cx="100" cy="33" r="17" fill="${c}"/>`, front: (c) => `<path d="M60 88c-1-29 15-44 40-44s41 15 40 44c-6-15-18-23-40-24-22 1-34 9-40 24z" fill="${c}"/><path d="M88 46q12 6 24 0" fill="none" stroke="#00000030" stroke-width="3"/>` },
  locs: { back: (c) => `<ellipse cx="100" cy="76" rx="48" ry="42" fill="${c}"/><g stroke="${c}" stroke-width="12" stroke-linecap="round" fill="none"><path d="M57 80q-9 40-6 80"/><path d="M68 88q-6 40-3 82"/><path d="M143 80q9 40 6 80"/><path d="M132 88q6 40 3 82"/></g>`, front: (c) => `<path d="M58 92c-2-32 15-48 42-48s44 16 42 48c-8-14-18-22-42-24-24 2-34 10-42 24z" fill="${c}"/>` },
  beanie: { back: (c) => `<path d="M56 84c-2 14 0 24 4 32h80c4-8 6-18 4-32z" fill="${c}"/>`, front: () => `<path d="M55 80c-3-34 16-52 45-52s48 18 45 52c-28-9-62-9-90 0z" fill="#b0532f"/><path d="M54 70c28-10 64-10 92 0l2 15c-30-10-66-10-96 0z" fill="#94421f"/>` },
  waves: { back: (c) => `<path d="M54 90c-4-38 18-56 46-56s50 18 46 56c-1 14 10 22 6 38-3 13 4 20-2 30-24 8-76 8-100 0-6-10 1-17-2-30-4-16 7-24 6-38z" fill="${c}"/>`, front: (c) => `<path d="M58 94c-5-34 14-51 42-51s47 17 42 51c-6-16-16-27-32-31-10 14-34 14-48 31z" fill="${c}"/>` },
};

const EXTRA = {
  studs: () => `<g fill="#d9b56c"><circle cx="60" cy="110" r="3.6"/><circle cx="140" cy="110" r="3.6"/></g>`,
  lines: (look) => `<g fill="none" stroke="${look.shade}" stroke-width="2.4" stroke-linecap="round"><path d="M68 101q5 5 11 5M132 101q-5 5-11 5M78 114q-3 5-1 10M122 114q3 5 1 10"/></g>`,
  frames: () => `<g fill="#ffffff40" stroke="#7a3b2a" stroke-width="4"><rect x="70" y="83" width="27" height="22" rx="7"/><rect x="103" y="83" width="27" height="22" rx="7"/><path d="M97 91h6M70 90l-8-3M130 90l8-3" fill="none"/></g>`,
  fringe: (look) => `<path d="M62 82c2-24 16-36 38-36s36 12 38 36c-12-5-24-6-38-6s-26 1-38 6z" fill="${look.tone}"/>`,
  band: () => `<path d="M59 72c24-14 58-14 82 0l1 11c-26-13-58-13-84 0z" fill="#d9b56c"/>`,
  hoops: () => `<g fill="none" stroke="#d9b56c" stroke-width="4"><circle cx="61" cy="116" r="7"/><circle cx="139" cy="116" r="7"/></g>`,
  beard: (look) => `<path d="M62 98c2 32 18 44 38 44s36-12 38-44c-6 10-12 12-18 10-12-6-28-6-40 0-6 2-12 0-18-10z" fill="${look.tone}"/>`,
  stubble: (look) => `<path d="M63 102c3 27 18 37 37 37s34-10 37-37c-6 8-12 9-18 7-12-5-26-5-38 0-6 2-12 1-18-7z" fill="${look.tone}" opacity=".28"/>`,
  glasses: () => `<g fill="#ffffff40" stroke="${INK}" stroke-width="3.5"><circle cx="84" cy="94" r="13"/><circle cx="116" cy="94" r="13"/><path d="M97 93h6M71 92l-8-3M129 92l8-3" fill="none"/></g>`,
  freckles: (look) => `<g fill="${look.shade}">${[[74, 108], [80, 112], [86, 107], [114, 107], [120, 112], [126, 108]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7"/>`).join("")}</g>`,
  phones: () => `<path d="M56 96c-6-74 94-74 88 0" fill="none" stroke="#96465a" stroke-width="7"/><rect x="48" y="86" width="15" height="28" rx="7" fill="#96465a"/><rect x="137" y="86" width="15" height="28" rx="7" fill="#96465a"/>`,
};

export class Art {
  /** Put one constant drawing in a box. */
  static box(className, inner, viewBox = "0 0 200 200", style = "") {
    const node = document.createElement("span");
    node.className = `art ${className}`;
    node.setAttribute("aria-hidden", "true");
    if (style) {
      node.setAttribute("style", style);
    }
    node.innerHTML = `<svg viewBox="${viewBox}" focusable="false">${inner}</svg>`;
    return node;
  }

  /** A small number that is always the same for the same id. */
  static number(id) {
    let sum = 0;
    for (const letter of String(id)) {
      sum = (sum * 65 + letter.charCodeAt(0)) % 9973;
    }
    return sum;
  }

  /** Head and shoulders. The class names are what styles.css moves. */
  static bust(look) {
    const hair = HAIR[look.hair];
    return `<g class="sway">${hair.back(look.tone)}`
      + `<path d="M82 124h36v30c0 12-36 12-36 0z" fill="${look.shade}"/>`
      + `<path d="M22 206c2-36 30-48 60-54 10 14 26 14 36 0 30 6 58 18 60 54z" fill="${look.top}"/>`
      + `<g class="nod"><circle cx="61" cy="99" r="9" fill="${look.shade}"/><circle cx="139" cy="99" r="9" fill="${look.shade}"/>`
      + `<path d="M61 88c0-26 16-40 39-40s39 14 39 40c0 34-17 52-39 52S61 122 61 88z" fill="${look.skin}"/>`
      + look.extra.filter((name) => name === "beard" || name === "stubble").map((name) => EXTRA[name](look)).join("")
      + `<circle cx="76" cy="109" r="8" fill="#ff5a5a" opacity=".22"/><circle cx="124" cy="109" r="8" fill="#ff5a5a" opacity=".22"/>`
      + `<g class="blink" fill="${INK}"><ellipse cx="84" cy="95" rx="4.6" ry="6"/><ellipse cx="116" cy="95" rx="4.6" ry="6"/></g>`
      + `<g fill="none" stroke="${look.hair === "scarf" ? INK : look.tone}" stroke-width="3.6" stroke-linecap="round"><path d="M76 82q8-5 15-1"/><path d="M109 81q8-4 15 1"/></g>`
      + `<path d="M100 98q-5 9 2 10" fill="none" stroke="${look.shade}" stroke-width="3.4" stroke-linecap="round"/>`
      + `<path d="M85 115q15 5 30 0-3 15-15 15t-15-15z" fill="#8c2f3a"/><path d="M87 116q13 4 26 0-1 5-3 6-10 2-20 0-2-2-3-6z" fill="#fff"/>`
      + hair.front(look.tone)
      + look.extra.filter((name) => name !== "beard" && name !== "stubble").map((name) => EXTRA[name](look)).join("")
      + "</g></g>";
  }

  /** True for the page's own made-up people. Only they have a face. */
  static hasFace(profile) {
    return profile.fictional !== false && Object.hasOwn(LOOKS, profile.id);
  }

  /** A drawn person, or their wingman when we have no drawing of them. */
  static of(profile) {
    if (profile.flagged) {
      return Art.stranger();
    }
    const look = Art.hasFace(profile) ? LOOKS[profile.id] : null;
    return look ? Art.box("person-art", Art.bust(look), "0 0 200 200", `--back:${look.back}`) : Art.buddy(profile);
  }

  /** The visitor, as the look they picked. */
  static you(look = Art.myLook()) {
    return Art.box("person-art", Art.bust(LOOKS[look]), "0 0 200 200", `--back:${LOOKS[look].back}`);
  }

  static myLook() {
    let saved = "";
    try {
      saved = globalThis.localStorage?.getItem("wingman.look") || "";
    } catch {
      // Storage is blocked. The first look is fine.
    }
    return Object.hasOwn(LOOKS, saved) ? saved : "riley";
  }

  /** Go back to the first look. */
  static forgetMyLook() {
    try {
      globalThis.localStorage.removeItem("wingman.look");
    } catch {
      // Storage is blocked, so nothing was kept there.
    }
  }

  static setMyLook(look) {
    try {
      globalThis.localStorage.setItem("wingman.look", look);
    } catch {
      // It then lasts until the page is closed.
    }
  }

  /** What our own check flagged: someone who hides who they are. */
  static stranger() {
    return Art.box("person-art", `<path d="M84 128h32v34H84z" fill="#a49ca7"/><path d="M22 206c2-36 30-48 78-48s76 12 78 48z" fill="#7d7480"/><path d="M61 92c0-28 16-42 39-42s39 14 39 42c0 32-17 50-39 50S61 124 61 92z" fill="#b9b1bb"/><path d="M34 66q66-20 132 0-10 12-22 10-44-9-88 0-12 2-22-10z" fill="#4e4653"/><path d="M62 62c2-30 14-34 38-34s36 4 38 34q-38-9-76 0z" fill="#5d5462"/><rect x="68" y="84" width="28" height="19" rx="9" fill="#2e2832"/><rect x="104" y="84" width="28" height="19" rx="9" fill="#2e2832"/><path d="M94 90h12" stroke="#2e2832" stroke-width="4"/><path d="M88 124q12-7 24 0" fill="none" stroke="#4e4653" stroke-width="4" stroke-linecap="round"/>`, "0 0 200 200", "--back:#e3dacd");
  }

  /** A wingman: a talking bubble with a face. more is drawn on top of it. */
  static bubble(colour, more = "") {
    return Art.box("buddy", `<g class="hop"><path d="M20 58c0-26 20-42 46-42s46 16 46 42-20 42-46 42c-7 0-13-1-19-3-8 7-18 10-27 9 5-6 8-12 8-19-5-8-8-17-8-29z" fill="${colour}"/>`
      + `<g class="blink" fill="#fff"><ellipse cx="51" cy="54" rx="7" ry="9"/><ellipse cx="81" cy="54" rx="7" ry="9"/></g><g class="blink" fill="${INK}"><circle cx="53" cy="55" r="4"/><circle cx="83" cy="55" r="4"/></g>`
      + `<path class="mouth" d="M55 71q11 11 22 0z" fill="${INK}"/>${more}</g>`, "10 6 112 112");
  }

  /** The visitor's own wingman wears a bow tie. */
  static mine() {
    return Art.bubble("#7a1f2e", `<path d="M66 92 48 83v18zM66 92l18-9v18z" fill="#d9b56c"/><circle cx="66" cy="92" r="5" fill="#b98f45"/>`);
  }

  /** The wingman of someone else, in their colour. */
  static buddy(profile) {
    const look = Object.hasOwn(LOOKS, profile.id) ? LOOKS[profile.id] : null;
    return Art.bubble(profile.flagged ? "#7d7480" : look ? { "#d9b56c": "#94692a" }[look.top] || look.top : COLOURS[Art.number(profile.id) % COLOURS.length]);
  }

  /** A venue's agent, with what the place is known for. An unknown one has nothing in its hand. */
  static venue(id) {
    const [colour, thing] = {
      juniper: ["#2f5d46", `<path d="M84 78h24v13c0 7-5 11-12 11s-12-4-12-11z" fill="#d9b56c"/><path d="M108 82h3a5 5 0 0 1 0 10h-3" fill="none" stroke="#d9b56c" stroke-width="3.5"/>`],
      harbour: ["#5f1622", `<path d="M85 74h20c1 14-4 19-10 19s-11-5-10-19z" fill="#ebdcbd"/><path d="M86 82h18c-1 7-5 9-9 9s-8-2-9-9z" fill="#b8434f"/><path d="M95 93v11M88 105h14" fill="none" stroke="#ebdcbd" stroke-width="3"/>`],
      kiln: ["#8f4125", `<path d="M84 84h24c0 11-5 17-12 17s-12-6-12-17z" fill="#f3e8d8"/><path d="M84 84h24l-1 5H85z" fill="#c98f5c"/>`],
    }[id] ?? ["#2f5d46", ""];
    return Art.bubble(colour, thing);
  }

  static disc(profile) {
    return Art.buddy(profile);
  }

  /** The first letter of a real person's name, in their colour. */
  static letter(profile) {
    const node = document.createElement("span");
    node.className = "art letter";
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("style", `--back:${COLOURS[Art.number(profile.id) % COLOURS.length]}`);
    node.textContent = [...profile.name][0]?.toUpperCase() ?? "";
    return node;
  }

  /** A light colour for the visitor's messages and another for the other person's: [yours, theirs]. */
  static tints(profile) {
    const mine = LOOKS[Art.myLook()].back;
    const theirs = Art.hasFace(profile) ? LOOKS[profile.id].back : TINTS[Art.number(profile.id) % TINTS.length];
    return [mine, theirs === mine ? TINTS.find((tint) => tint !== mine) : theirs];
  }

  /**
   * The date: two people, and the two wingmen between them. styles.css moves the wingmen by
   * the data-phase on it, which js/ui.js sets from the date's real steps.
   */
  static scene(them, themName) {
    const scene = document.createElement("div");
    scene.className = "scene";
    scene.setAttribute("role", "img");
    const side = (className, art, name) => {
      const box = document.createElement("div");
      box.className = `side ${className}`;
      const label = document.createElement("span");
      label.textContent = name;
      box.append(art, label);
      return box;
    };
    const helper = (className, art) => {
      const box = document.createElement("div");
      box.className = `helper ${className}`;
      box.append(art);
      return box;
    };
    scene.append(side("left", Art.you(), "You"), side("right", Art.of(them), themName), helper("ours", Art.mine()), helper("theirs", Art.buddy(them)));
    return scene;
  }

  /** One person with their wingman beside them. */
  static duo(person, buddy) {
    const node = document.createElement("span");
    node.className = "duo";
    node.append(person, buddy);
    return node;
  }

  /**
   * Draw who is talking to whom.
   *
   * :param nodes: [{art, name}], from left to right.
   * :param links: One state per gap: "off", "wait", "out", "back", "done" or "stop".
   * :param label: What the picture shows, for screen readers.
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
