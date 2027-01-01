// Both sides of a first date for the scripted provider: what the visitor's wingman asks,
// what the other wingman answers, and the report. It reads the same prompts a real model
// gets, and nothing else. The lines about the made-up people are in fake-people.mjs;
// anyone else is spoken about in the words of their own profile.

import { DEMO_PROFILES } from "../site/js/demo-data.js";
import { PEOPLE, THEMES } from "./fake-people.mjs";

/** The possible sticking points: how the wingman's task names one, and how a question does. */
const STICKING = {
  kids: [/about kids/, /children/],
  pets: [/allergic/, /pets/],
  age: [/years apart/, /age gap/],
  distance: [/different cities/, /distance/],
  smoking: [/smokes/, /smoking/],
  drinks: [/drinks/, /drinking/],
  pace: [/./, /hard to live with|going out/],
};

export class FakeDate {
  /** The value of one "Label: value" line. */
  static line(text, label) {
    const found = text.split("\n").find((line) => line.startsWith(`${label}: `));
    return found ? found.slice(label.length + 2) : "";
  }

  /** The profile in a prompt, the visitor's or the other person's. */
  static person(text) {
    const get = (label) => FakeDate.line(text, label);
    return { name: get("First name"), city: get("City"), about: get("What they're like"), cares: get("What they care about"), looking: get("What they're looking for"), facts: get("Lifestyle") };
  }

  /** One of some choices, always the same for the same two people. */
  static pick(seed, choices, shift = 0) {
    let sum = shift;
    for (const character of seed) {
      sum = (sum * 31 + character.codePointAt(0)) % 100_003;
    }
    return choices[sum % choices.length];
  }

  // ---------------------------------------------------------------- the visitor's wingman

  /** Everything the front agent's prompt says about this date. */
  static read(prompt) {
    const me = FakeDate.person(prompt);
    const them = (prompt.match(/wingman of (.+?)\.\n/) ?? prompt.match(/conversation with (.+?)'s wingman is over/))?.[1] ?? "";
    const lines = prompt.split("\n");
    const asked = lines.filter((line) => line.startsWith("You: ")).map((line) => line.slice(5));
    const answered = lines.filter((line) => line.startsWith(`${them}'s wingman: `)).map((line) => line.slice(them.length + 12));
    // A real person may share a made-up person's name. The first answer tells them apart.
    const known = answered[0] === PEOPLE[them]?.open ? PEOPLE[them] : null;
    return { me: me, them: them, asked: asked, answered: answered, known: known, seed: `${me.name}${me.about}${them}` };
  }

  /** One round's question. */
  static question(prompt) {
    const date = FakeDate.read(prompt);
    const { me, them, seed } = date;
    const task = FakeDate.line(prompt, "Your task");
    const round = date.asked.length + 1;
    if (round === 1) {
      const intro = FakeDate.pick(seed, [
        `${me.name}'s profile starts like this: "${me.about}"`,
        `Hello! I'm here for ${me.name}, who sums it up as "${me.about}"`,
        `About ${me.name}, in the profile's own words: "${me.about}"`,
      ]);
      const ask = FakeDate.pick(seed, [`What is ${them} like? An example would help.`, `And ${them}? What would I notice first?`, `What is ${them} like, with something real and not just adjectives?`], 7);
      return `${intro} ${ask}`;
    }
    const reply = FakeDate.answerBack(date);
    if (round === 4) {
      return `${reply}${FakeDate.stickingQuestion(me, them, task, seed)}`;
    }
    if (round === 5) {
      const topic = date.known ? FakeDate.pick(seed, date.known.topics, 3) : `what matters to ${them}`;
      return `${reply}${FakeDate.pick(seed, [
        `I can already hear ${me.name} asking about ${topic}.`,
        `What ${me.name} would enjoy most, I think, is talking about ${topic}.`,
        `If they meet, ${me.name} should start with ${topic}.`,
      ], 5)} Last question from me: what should ${me.name} know before a first coffee with ${them}?`;
    }
    if (!date.known) {
      return `${reply}${FakeDate.connect(date, "", round)} ${round === 2 ? `What does ${them} care about most, and how does it show?` : `What kind of person would ${them} like to meet?`}`;
    }
    const [theme, , ask] = FakeDate.threads(date)[round - 2];
    return `${reply}${FakeDate.connect(date, theme, round)} ${ask}`;
  }

  /** The threads worth following for this visitor: what the two have in common comes first. */
  static threads({ me, known, seed }) {
    const mine = `${me.about} ${me.cares} ${me.looking}`;
    const start = FakeDate.pick(seed, [0, 1, 2]);
    const turned = known.threads.map((_, index) => known.threads[(start + index) % known.threads.length]);
    return [...turned.filter(([theme]) => THEMES[theme].test(mine)), ...turned.filter(([theme]) => !THEMES[theme].test(mine))];
  }

  /** How the visitor's own profile leads to the next question. */
  static connect({ me, seed }, theme, round) {
    const cares = FakeDate.lower(me.cares.replace(/^I care about /i, ""));
    const looking = FakeDate.lower(me.looking.replace(/^(I['’]m |I am )?looking for /i, ""));
    const own = theme ? FakeDate.sentence(me, THEMES[theme]) : "";
    if (own) {
      return FakeDate.pick(seed, [`${me.name}'s profile has "${own}", so there's something in common.`, `That's close to home. "${own}" is how ${me.name} puts it.`, `${me.name} will want to hear more of that. The profile I have says "${own}".`], round * 7);
    }
    if (theme && THEMES[theme].test(looking)) {
      return `This one matters, because ${me.name} hopes to meet ${looking}`;
    }
    return round === 2 && me.cares !== "not given"
      ? FakeDate.pick(seed, [`${me.name} cares about ${cares} So I'm curious.`, `That's new territory for ${me.name}, who cares about ${cares}`], round)
      : FakeDate.pick(seed, ["That helps, thank you.", `${me.name} is looking for ${looking} So let me ask one more thing.`, "Good to know. Something else, then."], round);
  }

  /** The sentence in which the visitor speaks of a theme, about themselves, or "". */
  static sentence(me, theme) {
    const found = [me.about, me.cares].flatMap((text) => text.match(/[^.!?]+/g) ?? []).find((sentence) => theme.test(sentence));
    return found?.trim() ?? "";
  }

  /** The start of a sentence, for the middle of one. */
  static lower(text) {
    const small = /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
    return /[.!?]$/.test(small) ? small : `${small}.`;
  }

  /** An answer to what their wingman asked at the end of its last message, or "". */
  static answerBack({ me, known, answered }) {
    const [question, theme] = known?.back ?? [];
    if (!question || !answered.at(-1)?.endsWith(question)) {
      return "";
    }
    const own = FakeDate.sentence(me, THEMES[theme]);
    return own ? `To your question: the profile says "${own}", so I'd think so. ` : `To your question: I don't know, that isn't in ${me.name}'s profile. `;
  }

  static stickingQuestion(me, them, task, seed) {
    const kind = Object.keys(STICKING).find((key) => STICKING[key][0].test(task));
    const fact = (label) => (me.facts.split("; ").find((line) => line.startsWith(`${label}: `)) ?? "").slice(label.length + 2).toLowerCase();
    return {
      kids: `Now something that could matter. On children, ${me.name}'s profile says "${fact("Kids")}". Where does ${them} stand?`,
      pets: `One practical thing: pets. ${me.name}'s profile says "${fact("Pets")}". Would that be a problem for ${them}?`,
      age: `There's an age gap between ${me.name} and ${them}. How does ${them} see that?`,
      distance: `They don't live in the same city: ${me.name} is in ${me.city}. How would ${them} feel about the distance?`,
      smoking: `A plain question about smoking. ${me.name}'s profile says "${fact("Smoking")}". How is that for ${them}?`,
      drinks: `About drinking: ${me.name}'s profile says "${fact("Drinking")}". Does it matter to ${them}?`,
      pace: FakeDate.pick(seed, [
        `Nothing in the plain facts worries me, so I'll ask this: what would ${them} find hard to live with?`,
        `The facts look easy between these two. Then what about pace: is ${them} more for going out or for staying in?`,
      ], 11),
    }[kind];
  }

  /** The report, from the words of the conversation only. */
  static report(prompt) {
    const date = FakeDate.read(prompt);
    const { me, them, known, seed, asked, answered } = date;
    const kind = Object.keys(STICKING).find((key) => STICKING[key][1].test(asked[3] ?? "")) ?? "pace";
    const met = known ? known.threads.filter(([, key]) => asked.slice(1, 3).some((text) => text.toLowerCase().includes(key.toLowerCase()))) : [];
    const cares = me.cares === "not given" ? "" : `${me.name} cares about ${FakeDate.lower(me.cares.replace(/^I care about /i, ""))} `;
    const common = met.length === 2
      ? `${cares}${them} ${met[0][4]}, and ${met[1][4]}. ${FakeDate.pick(seed, ["That's more than enough for a first hour.", "They'd find each other easy to ask things.", "I can picture the two of them talking about it."], 2)}`
      : `${cares}Their wingman answered every question from the profile. There is enough in it to talk about.`;
    const staying = /staying put/.test(answered[3] ?? "");
    const doubt = {
      kids: `They don't want the same thing when it comes to children, and neither profile leaves much room.`,
      pets: `One is allergic to pets and the other has one, which doesn't go away with good will.`,
      age: "There's an age gap between them, and they may be at different stages of life.",
      distance: `They live in different cities${staying ? `, and ${them} is staying put` : `, though ${them} is open to moving`}.`,
      smoking: `One of them smokes and the other doesn't.`,
      drinks: `One of them drinks socially and the other doesn't drink.`,
      pace: known ? `I couldn't find out what ${them} would find hard, so ask early.` : `The profile is short, so I can't say much about where they differ.`,
    }[kind];
    const pass = kind === "kids" || kind === "pets";
    return [
      `COMMON: ${common}`,
      `DOUBT: ${doubt}`,
      `TALK: ${(known?.topics ?? ["what each of them cares about", "a good weekend", "the city they live in"]).join(" | ")}`,
      `VERDICT: ${pass ? "PASS" : "COFFEE"}`,
      `WHY: ${pass
        ? `${kind === "kids" ? "Children are" : "An allergy is"} too big a thing to hope around, however good the talk is.`
        : FakeDate.pick(seed, [`${them} sounds like someone ${me.name} would have real questions for.`, `There's a real thread between them, and an hour over coffee costs little.`, `What could be difficult can be talked about, and the rest sounds easy.`], 4)}`,
      `UNKNOWN: ${known ? `I still don't know ${known.gap}.` : "The profile doesn't say how much free time there is."}`,
    ].join("\n");
  }

  // ---------------------------------------------------------------- the other wingman

  /** What the other person's wingman answers. It sees its own profile and one message. */
  static answer(system, message) {
    const person = FakeDate.person(system);
    // Only the exact made-up person gets the written lines.
    const known = DEMO_PROFILES.some((profile) => profile.name === person.name && profile.about === person.about) ? PEOPLE[person.name] : null;
    if (/^Someone who matched with/.test(message)) {
      return FakeDate.chat(person, known, message);
    }
    if (/before a first coffee/.test(message)) {
      return known?.close ?? `${person.name} lives in ${person.city}. The facts in the profile are: ${person.facts}. Anything else you'd better ask in person.`;
    }
    if (/An example would help|What would I notice first|not just adjectives/.test(message)) {
      return known?.open ?? `${person.name} puts it like this: "${person.about}" That's the best example I have.`;
    }
    // The visitor's own words in quotes are not what is asked about.
    const asked = message.replace(/"[^"]*"/g, "").toLowerCase();
    const thread = known?.threads.findIndex(([, key]) => asked.includes(key.toLowerCase())) ?? -1;
    if (thread >= 0) {
      return `${known.threads[thread][3]}${thread === 1 ? ` ${known.back[0]}` : ""}`;
    }
    const kind = Object.keys(STICKING).find((key) => STICKING[key][1].test(message));
    if (kind) {
      return `${FakeDate.pick(person.about, ["Fair question. ", "Good that you ask. ", ""], message.length)}${FakeDate.fact(person, kind)}`;
    }
    if (/care about/.test(message)) {
      return `${person.name} cares about this: "${person.cares}" How it shows from day to day, I don't know, that isn't in the profile.`;
    }
    if (/like to meet/.test(message)) {
      return `In ${person.name}'s own words: "${person.looking}" I wouldn't add anything to that.`;
    }
    return `I don't know, that isn't in ${person.name}'s profile. The closest thing is this: "${person.about}"`;
  }

  /** What a profile's facts say about one sticking point. */
  static fact(person, kind) {
    const { name, city, facts } = person;
    const has = (text) => facts.includes(text);
    const silent = `I don't know, that isn't in ${name}'s profile.`;
    switch (kind) {
      case "kids":
        return has("Wants kids") ? `${name} wants kids, and it doesn't read like a maybe. How soon, I don't know, that isn't in the profile.`
          : has("Has kids") ? `${name} has kids already. Whether there could be more isn't in the profile, so please ask.`
            : has("Doesn't want kids") ? `${name} doesn't want kids. It's stated as a fact, so I wouldn't count on it changing.`
              : has("Open either way") ? `${name} is open either way. There's no more detail than that.` : silent;
      case "pets":
        return has("Has a dog") ? `There's a dog at home, and the dog isn't going anywhere. For an allergy that's hard.`
          : has("Has a cat") ? `There's a cat, and the cat was there first. For an allergy that's hard.`
            : has("Allergic") ? `${name} is allergic to pets, so yes, that would be a real problem.` : has("No pets") ? `${name} has no pets. How animals in general go down, I don't know.` : silent;
      case "age":
        return `I don't know how ${name} sees that, it isn't in the profile. The closest thing is what ${name} is looking for: "${person.looking}"`;
      case "distance":
        return has("Open to moving") ? `${name} lives in ${city} and is open to moving, so it isn't a wall. Weekends on a train, though? I don't know, that isn't in the profile.`
          : has("Staying put") ? `${name} lives in ${city} and is staying put. A first coffee can be arranged, but somebody would do a lot of travelling.` : silent;
      case "smoking":
        return has("Doesn't smoke") ? `${name} doesn't smoke. Whether smoke bothers ${name}, the profile doesn't say.`
          : has("Smokes sometimes") ? `${name} smokes sometimes. How often sometimes is, I don't know.` : has("Smokes") ? `${name} smokes, and doesn't hide it. If that's hard for your person, better to know now.` : silent;
      case "drinks":
        return has("Doesn't drink") ? `${name} doesn't drink. Somebody else having a glass isn't mentioned, for or against.`
          : has("Drinks socially") ? `${name} drinks socially, so an evening without works too, I'd think. There's nothing stricter in the profile.` : silent;
      default:
        return `I don't know, that isn't in ${name}'s profile. The closest thing is what ${name} is looking for: "${person.looking}"`;
    }
  }

  /** The made-up person's wingman in the page's chat. */
  static chat(person, known, message) {
    const text = FakeDate.line(message, "Their message");
    const said = message.split("\n").filter((line) => line.startsWith("You: ")).join(" ");
    const kind = [["kids", /\b(kids?|children)\b/i], ["pets", /\b(pets?|dog|cat)\b/i], ["distance", /\b(city|live|move|moving)\b/i], ["smoking", /\bsmok/i], ["drinks", /\b(drink|wine|beer)/i]].find(([, words]) => words.test(text))?.[0];
    if (/\b(meet|coffee|when|saturday|sunday|weekend)\b/i.test(text)) {
      return `A coffee sounds good. ${person.name}'s free times go into the plan on this page, so that's the place to pick one.`;
    }
    if (kind) {
      return FakeDate.fact(person, kind);
    }
    if (/\blooking for\b/i.test(text)) {
      return `In ${person.name}'s own words: "${person.looking}"`;
    }
    const fresh = (known?.threads ?? []).filter(([, , , tell]) => !said.includes(tell.slice(0, 40)));
    const thread = fresh.find(([theme, key]) => THEMES[theme].test(text) || text.toLowerCase().includes(key.toLowerCase()));
    if (thread) {
      return thread[3];
    }
    if (/^\W*(hi|hello|hey|good (morning|evening))\b/i.test(text)) {
      return `Hello! ${person.name}'s wingman here. ${known ? `Ask me about ${known.topics[0]}, or whatever you like.` : "What would you like to know?"}`;
    }
    return `I don't know, that isn't in ${person.name}'s profile. ${fresh.length ? `What I can tell you: ${person.name} ${fresh[0][4]}.` : `The profile says: "${person.about}"`}`;
  }
}
