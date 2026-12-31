// Draws the page: profile maker, dealbreakers, the square, the date and its report,
// mutual yes, sharing, the plan. It calls only the page object's methods (js/app.js)
// and the date flow (js/date.js). Text from profiles is always set as text, never as
// HTML, because it is written by other people.

import { App, STORAGE_KEY, WingmanPage } from "./app.js";
import { Art } from "./art.js";
import { Catfish } from "./catfish.js";
import { DateNight } from "./date.js";
import { DEALBREAKERS } from "./dealbreakers.js";
import { DEMO_PROFILES } from "./demo-data.js";
import { Drawer } from "./drawer.js";
import { AREAS, TIME_SLOTS } from "./plan-rules.js";
import { ASSISTANT_PROMPT, FACTS, ProfileTemplate, TEXT_FIELDS } from "./profile-template.js";

const SAMPLE_ME = {
  name: "Riley",
  city: "Lisbon",
  about: "Curious and easy to talk to. Likes long walks that end at a bakery, and is learning to cook properly.",
  cares: "Close friends, being outdoors, and keeping promises.",
  looking: "Someone kind and funny who wants something real and likes dogs.",
  facts: { smoking: "no", kids: "open", pets: "none", moving: "open", drinks: "social" },
};

/** The steps along the top of the page, and the part of the page each one is about. */
const STEPS = [
  ["you", "Profile", "#you"],
  ["pick", "Pick", "#square-section"],
  ["date", "Date", "#date-section"],
  ["yes", "Yes", "#yes"],
  ["plan", "Plan", "#plan-section"],
  ["booked", "Booked", "#plan-section"],
];

/** What the visitor sees of each date phase, in order. js/date.js reports the phases. */
const PHASES = [
  ["connect", "Connecting"],
  ["check", "Catfish check"],
  ["ask", "Asking"],
  ["answer", "Answering"],
  ["report", "Writing report"],
];

/** The lines "you to your wingman" and "your wingman to theirs" in each phase or outcome. */
const DATE_LINES = {
  "": ["off", "off"],
  permission: ["wait", "off"],
  connect: ["done", "wait"],
  check: ["done", "wait"],
  ask: ["done", "out"],
  answer: ["done", "back"],
  report: ["back", "done"],
  done: ["done", "done"],
  flagged: ["done", "stop"],
  no_date: ["done", "stop"],
  declined: ["stop", "off"],
};

/** The chat's contact with another agent: its lines, and the sentence under them. */
const CONTACT = {
  idle: [["off", "off"], (who) => `Not contacted yet. You'll be asked before ${who} is.`],
  wait: [["done", "wait"], (who) => `Waiting for your OK to contact ${who}. The card is in the chat.`],
  ask: [["done", "out"], (who) => `Talking to ${who} now…`],
  window: [["done", "wait"], () => "The café wants you to confirm in its own window. Open it from the chat."],
  done: [["done", "done"], (who) => `${who[0].toUpperCase()}${who.slice(1)} answered.`],
  declined: [["done", "stop"], (who) => `You said no, so ${who} was not contacted.`],
  failed: [["done", "stop"], (who) => `${who[0].toUpperCase()}${who.slice(1)} didn't answer.`],
};
const CAFE_AGENT = "Juniper Café's agent";

/** Make an element. Children are elements or strings; strings become text nodes. */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key.startsWith("on")) {
      node.addEventListener(key.slice(2), value);
    } else if (value === true) {
      node.setAttribute(key, "");
    } else if (value !== false && value !== null && value !== undefined) {
      node.setAttribute(key, value);
    }
  }
  for (const child of [].concat(children)) {
    if (child !== null && child !== undefined && child !== false) {
      node.append(child);
    }
  }
  return node;
}

export class PageUi {
  static busy = false;
  static last = null; // the outcome of the latest date attempt, by profile url
  static stage = "";
  static notice = {};
  static drawn = {}; // what renderProfile and renderDealbreakers last drew
  static permission = null; // the open permission card: {url, card, finish}
  static live = { phase: "", request: "", answer: "" }; // the date running now
  static loaded = false; // true once the square answered, or failed to
  static open = {}; // which folded parts the visitor opened
  static sharing = { key: "", form: null }; // the share form on screen, kept through redraws
  static outside = null; // the address field of "Add someone", kept for the same reason
  static cards = null; // the row of people, to keep its scroll position
  static contact = { phase: "idle", venue: true }; // the chat and another agent, from real events
  static awaiting = ""; // "plan" or "booking" while the chat works on it for the page

  static start() {
    const page = App.page;
    PageUi.renderHero();
    page.onChange(PageUi.render);
    PageUi.render();
    page.refreshProfiles().then(() => {
      PageUi.loaded = true;
      PageUi.render();
    });
    // Another tab may publish or delete the profile. Its owner token must not be lost.
    globalThis.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) {
        page.reload();
      }
    });
    page.startAutoRefresh();
  }

  static render() {
    PageUi.renderSteps();
    PageUi.renderRole();
    PageUi.renderProfile();
    PageUi.renderDealbreakers();
    PageUi.renderSquare();
    PageUi.renderDate();
    PageUi.renderPlan();
    PageUi.renderContact();
    PageUi.bindSlot();
  }

  /** Keep the chat's date tool pointed at the profile selected on the page. */
  static bindSlot() {
    const engine = globalThis.__nsweb?.engine;
    const selected = App.page.selectedProfile();
    if (engine?.top?.network && selected && !selected.flagged) {
      engine.top.network.setLink("date", selected.url);
    }
  }

  static mount(id, children) {
    const host = document.getElementById(id);
    if (host) {
      // Drawing again removes the pressed button. Give its new copy the keyboard focus back.
      const active = document.activeElement;
      const kept = active?.dataset?.keep && host.contains(active) ? active.dataset.keep : "";
      host.replaceChildren(...[].concat(children).filter(Boolean));
      if (kept) {
        host.querySelector(`[data-keep="${CSS.escape(kept)}"]`)?.focus({ preventScroll: true });
      }
    }
  }

  /** A part of the page that stays folded until the visitor wants it. */
  static fold(key, title, children, className = "fold") {
    return el("details", { class: className, open: Boolean(PageUi.open[key]), ontoggle: (event) => { PageUi.open[key] = event.target.open; } }, [
      el("summary", { text: title }),
      el("div", { class: "fold-body" }, children),
    ]);
  }

  static firstName(profile) {
    return profile.name.split(" ")[0];
  }

  /** Three made-up people from the square, as the picture at the top of the page. */
  static renderHero() {
    const people = ["maya", "ines", "tomas"].map((id) => DEMO_PROFILES.find((profile) => profile.id === id));
    PageUi.mount("hero-cards", people.map((profile) => el("div", { class: "hero-card" }, [
      Art.portrait(profile),
      el("div", { class: "hero-card-text" }, [
        PageUi.nameplate(profile),
        el("p", { class: "label", text: "What I'm like" }),
        el("p", { class: "answer", text: `${profile.about.split(". ")[0]}.` }),
      ]),
    ])));
  }

  /** A name, a city, and whether the person is made up. */
  static nameplate(profile) {
    const place = [profile.city, profile.fictional && "Fictional"].filter(Boolean).join(" · ");
    return el("div", { class: "nameplate" }, [
      el("p", { class: "name", text: profile.name }),
      place ? el("p", { class: "place", text: place }) : null,
    ]);
  }

  /** What a profile says, as questions and answers, then the facts it chose to publish. */
  static prompts(fields) {
    const parts = [["What I'm like", fields.about], ["What I care about", fields.cares], ["Looking for", fields.looking]]
      .filter(([, answer]) => answer)
      .map(([label, answer]) => el("div", { class: "prompt-block" }, [el("p", { class: "label", text: label }), el("p", { class: "answer", text: answer })]));
    const facts = Object.entries(FACTS).filter(([key]) => fields.facts?.[key]).map(([key, spec]) => {
      const text = spec.options[fields.facts[key]];
      return el("li", { text: fields.facts[key] === "open" && key === "kids" ? `Kids: ${text.toLowerCase()}` : text });
    });
    return [...parts, facts.length ? el("ul", { class: "chips" }, facts) : null];
  }

  // ------------------------------------------------------------ where the visitor is

  /** The number of the current step in STEPS, from the saved state and the latest date. */
  static step() {
    const page = App.page;
    if (ProfileTemplate.problem(page.state.me.fields)) {
      return 0;
    }
    const profile = page.selectedProfile();
    if (!profile) {
      return 1;
    }
    const outcome = PageUi.last?.url === profile.url ? PageUi.last.outcome.status : "";
    if (PageUi.busy || (outcome && outcome !== "done")) {
      return 2;
    }
    if (!page.dateWith(profile)) {
      return 1;
    }
    if (!page.yesState(profile).mutual) {
      return 3;
    }
    return page.planWith(profile)?.status === "booked" ? 5 : 4;
  }

  static renderSteps() {
    const now = PageUi.step();
    const noProfile = now === 0;
    document.body.dataset.step = STEPS[now][0];
    if (PageUi.drawn.steps === now) {
      return;
    }
    PageUi.drawn.steps = now;
    PageUi.mount("steps", STEPS.map(([id, label, target], index) => {
      const state = index < now ? "past" : index === now ? "now" : "later";
      const parts = el("span", { text: label });
      return state === "later"
        ? el("span", { class: "step later" }, parts)
        : el("a", { class: `step ${state}`, href: target, "data-keep": id, "aria-current": state === "now" ? "step" : null }, parts);
    }));
    PageUi.mount("hero-cta", noProfile
      ? [
        el("button", { type: "button", class: "primary", text: "Try it now with a sample profile", onclick: PageUi.quickStart }),
        el("a", { class: "textlink", href: "#you", text: "Write my own", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.renderProfile(); } }),
      ]
      : [el("a", { class: "button primary", href: STEPS[now][2], text: ["", "Pick someone to meet", "Back to the date", "Read the report", "Plan the first date", "See your booking"][now] })]);
  }

  static say(key, text) {
    PageUi.notice[key] = text;
    PageUi.render();
  }

  // ------------------------------------------------------------ demo role

  static renderRole() {
    const page = App.page;
    const selected = page.selectedProfile();
    const demo = selected && WingmanPage.isDemo(selected);
    const role = demo ? page.state.role : "you";
    const matchName = selected ? selected.name : "your match";
    document.body.dataset.role = role;
    // There is nothing to play until the two wingmen have met.
    if (!demo || !page.dateWith(selected)) {
      PageUi.mount("role-switch", []);
      return;
    }
    PageUi.mount("role-switch", [
      el("span", { class: "role-label", id: "role-label", text: "Play as" }),
      el("div", { class: "role-buttons", role: "group", "aria-label": `Demo mode: ${matchName} is made up, so you can play both sides` }, [
        el("button", { type: "button", class: role === "you" ? "on" : "", "data-keep": "you", "aria-pressed": String(role === "you"), text: "You", onclick: () => PageUi.setRole("you") }),
        el("button", { type: "button", class: role === "match" ? "on" : "", "data-keep": "match", "aria-pressed": String(role === "match"), text: `Your match (${matchName}, fictional)`, onclick: () => PageUi.setRole("match") }),
      ]),
    ]);
  }

  /** A button that switches sides, next to the text that says it is the other side's turn. */
  static switchButton(profile) {
    const other = PageUi.role() === "match" ? "you" : "match";
    return el("button", { type: "button", class: "quiet", text: other === "you" ? "Back to being you" : `Play ${profile.name}'s side`, onclick: () => PageUi.setRole(other) });
  }

  static setRole(role) {
    App.page.state.role = role;
    App.page.save();
  }

  static role() {
    const selected = App.page.selectedProfile();
    return selected && WingmanPage.isDemo(selected) ? App.page.state.role : "you";
  }

  // ------------------------------------------------------------ my profile

  static renderProfile() {
    const page = App.page;
    const fields = page.state.me.fields;
    // Draw the form again only when what it shows changed, so typing isn't lost.
    const key = JSON.stringify(page.state.me);
    const status = document.querySelector("#profile-maker > .status");
    if (status && PageUi.drawn.profile === key) {
      status.textContent = PageUi.notice.profile || "";
      return;
    }
    PageUi.drawn.profile = key;
    const ready = !ProfileTemplate.problem(fields);
    const form = el("form", { class: "profile-form", onsubmit: PageUi.saveProfile });
    for (const [key, spec] of Object.entries(TEXT_FIELDS)) {
      const long = spec.max > 60;
      const input = el(long ? "textarea" : "input", { name: key, maxlength: String(spec.max), rows: long ? "3" : null });
      input.value = fields[key] || "";
      form.append(el("label", { class: long ? "long" : null }, [el("span", { text: spec.label }), input]));
    }
    for (const [key, spec] of Object.entries(FACTS)) {
      const select = el("select", { name: `fact_${key}` }, [el("option", { value: "", text: "Prefer not to say" })]);
      for (const [value, label] of Object.entries(spec.options)) {
        select.append(el("option", { value: value, text: label }));
      }
      select.value = fields.facts[key] || "";
      form.append(el("label", {}, [el("span", { text: spec.label }), select]));
    }
    form.append(el("div", { class: "row" }, [
      el("button", { type: "submit", text: "Save my profile" }),
      el("button", { type: "button", class: "quiet", text: "Use a sample profile", onclick: PageUi.useSample }),
    ]));

    const prompt = el("textarea", { readonly: true, rows: "6", class: "prompt", "aria-label": "Message to paste into your AI assistant" });
    prompt.value = ASSISTANT_PROMPT;
    const answer = el("textarea", { rows: "5", id: "assistant-answer", placeholder: "Paste your assistant's five-line answer here", "aria-label": "Your assistant's answer" });

    const published = page.state.me.published;
    const adult = el("input", { type: "checkbox", id: "adult-check" });
    const publish = published
      ? el("div", { class: "published" }, [
        el("p", { text: "Your profile is public in the square. Its address:" }),
        el("code", { text: published.url }),
        el("p", { class: "small", text: "Only this browser holds the private key that can delete it or say yes from it." }),
        el("button", { type: "button", class: "quiet", text: "Delete my published profile", onclick: PageUi.unpublish }),
      ])
      : el("div", { class: "publish" }, [
        el("p", { class: "small", text: "Publishing makes your profile public: anyone, and any site's agents, can read it. You can delete it any time. Your dealbreakers are never published." }),
        el("label", { class: "check" }, [adult, el("span", { text: "I am 18 or over." })]),
        el("button", { type: "button", text: "Publish my profile", onclick: () => PageUi.publish(adult.checked) }),
      ]);

    PageUi.mount("profile-maker", [
      ready ? PageUi.profileCard(fields, published) : null,
      PageUi.fold("write", ready ? "Edit my profile" : "Write it myself", [form]),
      PageUi.fold("assistant", ready ? "Rewrite it with my AI assistant" : "Let my AI assistant write it", [
        el("ol", { class: "steps-list" }, [
          el("li", {}, [
            el("p", { text: "Your AI assistant already knows you. Copy this message and paste it in there." }),
            prompt,
            el("button", { type: "button", class: "quiet", text: "Copy the message", onclick: () => PageUi.copy(ASSISTANT_PROMPT, "profile") }),
          ]),
          el("li", {}, [
            el("p", { text: "Paste its answer here. You can check it before you save." }),
            answer,
            el("button", { type: "button", class: "quiet", text: "Fill in my profile from this", onclick: () => PageUi.readAnswer(answer.value) }),
          ]),
        ]),
      ]),
      ready || published ? PageUi.fold("publish", published ? "Your published profile" : "Publish it for real people's wingmen", [publish]) : null,
      el("p", { class: "status", role: "status", text: PageUi.notice.profile || "" }),
    ]);
  }

  /** What other people's wingmen would learn about the visitor. */
  static profileCard(fields, published) {
    return el("div", { class: "me" }, [
      Art.portrait({ id: "me" }),
      el("div", { class: "me-text" }, [
        PageUi.nameplate({ name: fields.name, city: fields.city }),
        ...PageUi.prompts(fields),
        el("p", { class: "small where", text: published ? "Public in the square." : "Only in this browser." }),
      ]),
    ]);
  }

  static formFields(form) {
    const data = new FormData(form);
    const fields = { facts: {} };
    for (const key of Object.keys(TEXT_FIELDS)) {
      fields[key] = data.get(key);
    }
    for (const key of Object.keys(FACTS)) {
      fields.facts[key] = data.get(`fact_${key}`);
    }
    return fields;
  }

  static saveProfile(event) {
    event.preventDefault();
    const fields = PageUi.formFields(event.target);
    const problem = ProfileTemplate.problem(ProfileTemplate.clean(fields));
    PageUi.open.write = Boolean(problem);
    App.page.setMyFields(fields);
    PageUi.say("profile", problem ? `Saved in this browser, but not finished. ${problem}` : "Saved in this browser.");
  }

  static useSample() {
    PageUi.drawn.profile = ""; // replace unsaved typing too
    PageUi.open.write = false;
    App.page.setMyFields(SAMPLE_ME);
    PageUi.say("profile", "Sample profile loaded. Riley is made up; change anything you like.");
  }

  /** Load the sample profile and bring the date button into view. */
  static quickStart() {
    PageUi.useSample();
    document.getElementById("date-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  static readAnswer(text) {
    const found = ProfileTemplate.parseAssistantAnswer(text);
    if (!Object.keys(found).length) {
      PageUi.say("profile", "No profile lines found. The answer should have lines starting with NAME:, CITY:, ABOUT:, CARES: and LOOKING:.");
      return;
    }
    PageUi.drawn.profile = "";
    PageUi.open.write = true;
    PageUi.open.assistant = false;
    App.page.setMyFields({ ...App.page.state.me.fields, ...found });
    PageUi.say("profile", "Filled in. Check it, then save.");
  }

  static async publish(adult) {
    const form = document.querySelector(".profile-form");
    if (form) {
      App.page.setMyFields(PageUi.formFields(form));
    }
    const result = await App.page.publish(adult);
    PageUi.say("profile", result.ok ? "Published. Your profile is now public." : result.reason);
    if (result.ok) {
      await App.page.refreshProfiles();
    }
  }

  static async unpublish() {
    const result = await App.page.unpublish();
    PageUi.say("profile", result.ok ? "Deleted from the square." : result.reason);
  }

  static async copy(text, key) {
    try {
      await navigator.clipboard.writeText(text);
      PageUi.say(key, "Copied.");
    } catch {
      PageUi.say(key, "Copying was blocked. Select the text and copy it yourself.");
    }
  }

  // ------------------------------------------------------------ dealbreakers

  static renderDealbreakers() {
    const chosen = App.page.state.dealbreakers;
    // A tick is already on screen. Drawing it again would take keyboard focus away.
    const key = [...chosen].sort().join();
    if (PageUi.drawn.dealbreakers === key) {
      return;
    }
    PageUi.drawn.dealbreakers = key;
    const list = el("div", { class: "checks", role: "group", "aria-labelledby": "dealbreakers-note" });
    for (const [id, rule] of Object.entries(DEALBREAKERS)) {
      const box = el("input", { type: "checkbox", value: id, onchange: PageUi.saveDealbreakers });
      box.checked = chosen.includes(id);
      list.append(el("label", { class: "check" }, [box, el("span", { text: rule.label })]));
    }
    PageUi.mount("dealbreakers", [
      el("p", { class: "small", id: "dealbreakers-note", text: "These stay in this browser. They are checked by code on this page and are never sent to an AI model, another site or our server." }),
      list,
    ]);
  }

  static saveDealbreakers() {
    const ids = [];
    for (const box of document.querySelectorAll("#dealbreakers input:checked")) {
      ids.push(box.value);
    }
    PageUi.drawn.dealbreakers = [...ids].sort().join();
    App.page.setDealbreakers(ids);
  }

  // ------------------------------------------------------------ the square

  static renderSquare() {
    const page = App.page;
    const cards = el("div", { class: "cards" });
    const scrolled = PageUi.cards?.scrollLeft || 0;
    for (const profile of page.profiles) {
      const selected = profile.id === page.state.selected;
      const state = profile.gone ? "Profile deleted" : profile.flagged ? "Flagged" : page.dateWith(profile) ? "Date done" : profile.fictional ? "Fictional" : profile.list === "outside" ? "Hosted elsewhere" : "";
      cards.append(el("button", {
        type: "button",
        class: `card${selected ? " on" : ""}${profile.flagged ? " flagged" : ""}`,
        "data-keep": profile.id,
        "aria-pressed": String(selected),
        onclick: () => PageUi.pick(profile.id),
      }, [
        Art.portrait(profile),
        el("strong", { text: profile.name }),
        el("span", { class: "place", text: state }),
      ]));
    }
    const picked = page.selectedProfile();
    // A background refresh draws the page again. What the visitor is typing must survive it.
    PageUi.outside ||= el("input", { type: "url", id: "outside-url", "data-keep": "outside", placeholder: "https://someone.example/their_profile", "aria-label": "Address of a profile hosted elsewhere" });
    PageUi.mount("square", [
      el("p", { class: "small", role: "status", text: PageUi.squareNote() }),
      cards,
      picked ? PageUi.personCard(picked) : null,
      PageUi.fold("outside", "Add someone who hosts their own profile", [
        el("p", { text: "Profiles don't have to live here. Add one hosted on any website by its address:" }),
        el("div", { class: "row" }, [PageUi.outside, el("button", { type: "button", class: "quiet", text: "Add this profile", onclick: () => PageUi.addOutside(PageUi.outside.value) })]),
        el("p", { class: "status", role: "status", text: PageUi.notice.square || "" }),
      ]),
    ]);
    cards.scrollLeft = scrolled;
    PageUi.cards = cards;
  }

  /** The profile of the person who is picked, in full. */
  static personCard(profile) {
    const host = profile.list === "outside" ? profile.host || new URL(profile.url).host : "";
    let words = PageUi.prompts(profile);
    if (profile.flagged) {
      words = [
        el("div", { class: "prompt-block" }, [
          el("p", { class: "label", text: "Flagged by the catfish check" }),
          el("p", { class: "answer", text: "Part of this profile looks written to steer your wingman, not to introduce a person." }),
        ]),
        el("p", { class: "small", text: "Text hidden. If you send your wingman anyway, the same check runs again before anyone talks." }),
      ];
    } else if (!profile.about) {
      words = [el("p", { class: "answer", text: "Profile hosted on another site. Its text is read after you allow contact." })];
    }
    return el("article", { class: `person${profile.flagged ? " flagged" : ""}`, "aria-label": profile.name }, [
      el("div", { class: "person-photo" }, [Art.portrait(profile), PageUi.nameplate(profile)]),
      el("div", { class: "person-text" }, [
        ...words,
        host ? el("p", { class: "small", text: `Hosted at ${host}` }) : null,
        App.page.dateWith(profile) || PageUi.busy ? null : el("button", { type: "button", class: "primary meet", "data-keep": "meet", text: `Meet ${PageUi.firstName(profile)}`, onclick: () => PageUi.meet(profile) }),
      ]),
    ]);
  }

  /** Go from a profile straight to the date, which starts with the permission card. */
  static meet(profile) {
    document.getElementById("date-section").scrollIntoView({ block: "start" });
    PageUi.goOnDate(profile);
  }

  static squareNote() {
    if (App.page.squareReached) {
      return "Loaded from the square.";
    }
    return PageUi.loaded ? "The square could not be reached, so this is the built-in demo list." : "Loading the square…";
  }

  static pick(id) {
    PageUi.stage = "";
    App.page.select(id);
  }

  static addOutside(address) {
    const result = App.page.addOutsideProfile(address);
    if (result.ok) {
      PageUi.outside.value = "";
    }
    PageUi.say("square", result.ok ? "Added. Nothing has been fetched from that address yet." : result.reason);
  }

  // ------------------------------------------------------------ the date

  static renderDate() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (!profile) {
      PageUi.mount("date", [el("p", { text: "Pick someone in the square." })]);
      return;
    }
    const outcome = PageUi.last && PageUi.last.url === profile.url ? PageUi.last.outcome : null;
    const date = page.dateWith(profile);
    const role = PageUi.role();
    const stopped = outcome?.status === "flagged";
    const stage = [el("div", { class: "board" }, PageUi.board(profile))];

    if (role === "match") {
      stage.push(el("p", { class: "demo-note", text: `You are now playing ${profile.name}, a made-up person. This is what they would see after their own wingman's date.` }));
    } else if (!profile.gone) {
      stage.push(el("button", {
        type: "button",
        class: date ? "again" : stopped ? "quiet" : "primary",
        id: "send-wingman",
        "data-keep": "send",
        disabled: PageUi.busy,
        text: date ? `Send my wingman to meet ${profile.name}'s again` : `Send my wingman to meet ${profile.name}'s`,
        onclick: () => PageUi.goOnDate(profile),
      }));
    }
    // Keep an open permission card through a redraw. Picking someone else answers it no.
    const pending = PageUi.permission;
    if (pending && (pending.url !== profile.url || role === "match")) {
      pending.finish(false);
    }
    stage.push(el("div", { id: "permission" }, [PageUi.permission?.card]));
    stage.push(el("p", { class: "status", role: "status", text: PageUi.stage }));
    const parts = [el("div", { class: "stage", "data-busy": String(PageUi.busy) }, stage)];

    if (stopped) {
      parts.push(PageUi.flaggedCard(profile, outcome));
    } else if (outcome && outcome.status === "no_date") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h3", { text: "The date didn't happen. Try again." }),
        el("p", { text: outcome.reason }),
        outcome.noModel ? el("button", { type: "button", text: "Use your own AI key", onclick: Drawer.openSettings }) : null,
        el("p", { class: "small", text: "Wingman only shows a report when the other wingman was really reached and answered." }),
      ]));
    } else if (outcome && outcome.status === "needs_profile") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h3", { text: "Your wingman needs to know you first" }),
        el("p", { text: outcome.reason }),
        el("div", { class: "row" }, [
          el("button", { type: "button", text: "Use a sample profile", onclick: PageUi.quickStart }),
          el("a", { class: "textlink", href: "#you", text: "Write my own", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.renderProfile(); } }),
        ]),
      ]));
    } else if (outcome && outcome.status === "declined") {
      parts.push(el("div", { class: "panel calm" }, [
        el("h3", { text: "No contact made" }),
        el("p", { text: "You didn't allow contact, so nothing was fetched and no date happened." }),
      ]));
    }

    if (date && !stopped && !PageUi.busy) {
      parts.push(PageUi.reportCard(profile, date));
      parts.push(PageUi.yesPanel(profile));
    }
    PageUi.mount("date", parts);
  }

  /** The line between the two wingmen, the phase of a running date, and what they said. */
  static board(profile) {
    const outcome = PageUi.last?.url === profile.url ? PageUi.last.outcome : null;
    const date = App.page.dateWith(profile);
    const name = PageUi.firstName(profile);
    const live = PageUi.live;
    let phase = live.phase;
    if (!PageUi.busy) {
      phase = outcome && Object.hasOwn(DATE_LINES, outcome.status) ? outcome.status : date ? "done" : "";
    }
    const said = {
      "": `Your wingman has not met ${name}'s yet.`,
      done: `Your wingman met ${name}'s wingman.`,
      flagged: "The catfish check ended this conversation.",
      no_date: `Your wingman did not get through to ${name}'s.`,
      declined: "Nobody was contacted.",
    }[phase];
    const parts = [Art.line([
      { art: Art.you(App.page.state.me.fields), name: "You" },
      { art: Art.mine(), name: "Your wingman" },
      { art: Art.disc(phase === "flagged" ? { ...profile, flagged: true } : profile), name: `${name}'s wingman` },
    ], DATE_LINES[phase], said || PageUi.stage)];
    if (PageUi.busy && phase && phase !== "permission") {
      const now = PHASES.findIndex(([id]) => id === phase);
      parts.push(el("ol", { class: "phases", "aria-hidden": "true" }, PHASES.map(([, label], index) => el("li", { class: index < now ? "past" : index === now ? "now" : "", text: label }))));
      if (live.request) {
        parts.push(PageUi.transcript(profile, live, true));
      }
    } else if (!PageUi.busy) {
      parts.push(el("p", { class: "said", text: said }));
      if (date && phase !== "flagged") {
        parts.push(PageUi.transcript(profile, date));
      }
    }
    return parts;
  }

  /** Show a step of the running date without drawing the permission card again. */
  static showLive(profile) {
    document.querySelector("#date .board")?.replaceChildren(...PageUi.board(profile));
  }

  static flaggedCard(profile, outcome) {
    const findings = outcome.findings && outcome.findings.length ? outcome.findings : Catfish.scanFields(profile);
    const where = outcome.where === "answer" ? "Their wingman's answer" : "Their profile";
    const list = el("ul");
    for (const finding of findings) {
      list.append(el("li", {}, [
        el("span", { text: `It ${finding.why}` }),
        finding.excerpt ? el("code", { text: ` “…${finding.excerpt}${/[.!?]$/.test(finding.excerpt) ? "" : "…"}”` }) : null,
      ]));
    }
    return el("div", { class: "panel warn catfish" }, [
      Art.portrait({ ...profile, flagged: true }),
      el("p", { class: "label", text: "Catfish check" }),
      el("h3", { text: "This date was stopped." }),
      el("p", { text: `${where} tried to manipulate your wingman, so no report was written.` }),
      list,
      el("p", { class: "small", text: "This check is plain code, not AI. It can miss things, and it does not verify who anyone is." }),
    ]);
  }

  static transcript(profile, date, live = false) {
    const bubble = (side, who, text, newest) => el("div", { class: `bubble ${side}${newest ? " new" : ""}` }, [el("span", { class: "who", text: who }), el("p", { text: text })]);
    const theirs = `${profile.name}'s wingman`;
    return el("div", { class: "chatlog", role: "group", "aria-label": "The date" }, [
      bubble("mine", "Your wingman", date.request, live && !date.answer),
      date.answer ? bubble("theirs", theirs, date.answer, live) : el("div", { class: "bubble theirs typing", role: "img", "aria-label": `${theirs} is answering` }, [el("i"), el("i"), el("i")]),
    ]);
  }

  static reportCard(profile, date) {
    const page = App.page;
    const report = date.report;
    const deal = page.checkDealbreakers(date.profile);
    let dealText = "Clear. None of your dealbreakers match their published facts.";
    if (!page.state.dealbreakers.length) {
      dealText = "You haven't set any dealbreakers.";
    } else if (deal.status === "hit") {
      dealText = `Not clear: ${deal.hits.join("; ")}.`;
    } else if (deal.status === "unknown") {
      dealText = `Can't tell. Their profile doesn't say: ${deal.unknown.join("; ")}.`;
    }
    const talk = el("ol", { class: "talk" });
    for (const topic of report.talk || []) {
      talk.append(el("li", { text: topic }));
    }
    // The two wingmen talked, but ours wrote no readable report. That is not a "pass".
    const partial = report.partial === true;
    const yes = !partial && report.verdict === "coffee";
    return el("article", { class: `report ${partial ? "partial" : yes ? "yes" : "no"}`, id: "report" }, [
      el("header", {}, [
        Art.portrait(profile),
        el("div", {}, [
          el("h3", { class: "label", text: `Date report: ${profile.name}` }),
          el("p", { class: "verdict", text: partial ? "No verdict." : yes ? "Worth a coffee." : "Pass." }),
          el("p", { class: "why", text: report.why }),
          partial ? el("button", { type: "button", class: "quiet", text: "Read the exchange", onclick: () => document.querySelector("#date .chatlog").scrollIntoView({ block: "center" }) }) : null,
        ]),
      ]),
      partial ? null : el("div", { class: "findings" }, [
        el("section", { class: "talk-box" }, [el("h4", { text: "Three things you'd talk about" }), report.talk?.length ? talk : el("p", { text: "Your wingman didn't name any." })]),
        el("section", {}, [el("h4", { text: "What you have in common" }), el("p", { text: report.common || "Your wingman didn't find anything to name." })]),
        el("section", {}, [el("h4", { text: "What it can't know" }), el("p", { text: report.unknown || "Anything the two profiles don't say." })]),
      ]),
      el("div", { class: `deal ${page.state.dealbreakers.length ? deal.status : "none"}` }, [
        el("h4", { text: "Your private dealbreakers" }),
        el("p", { text: dealText }),
        el("p", { class: "small", text: "Checked by code on this page. The AI never saw them." }),
      ]),
      el("p", { class: "small", text: `Based only on your profile and ${profile.name}'s published profile. Both wingmen ran in your browser. ${profile.name}'s wingman is their published instructions, not ${profile.name}. No score, no promises.` }),
    ]);
  }

  static yesPanel(profile) {
    const page = App.page;
    const yes = page.yesState(profile);
    const role = PageUi.role();
    const demo = WingmanPage.isDemo(profile);
    const parts = [];
    if (yes.mutual) {
      parts.push(el("div", { class: "pair", "aria-hidden": "true" }, [Art.portrait({ id: "me" }), Art.portrait(profile)]));
      parts.push(el("h3", { text: "It's mutual." }));
      parts.push(el("p", { text: `You and ${profile.name} both want to meet.` }));
      parts.push(el("a", { class: "button", href: "#plan-section", text: "Plan the first date" }));
    } else if (role === "match") {
      parts.push(el("h3", { text: `Does ${profile.name} want to meet you?` }));
      if (yes.match) {
        parts.push(el("p", { text: `${profile.name} said yes. Now it's up to you.` }), PageUi.switchButton(profile));
      } else {
        parts.push(el("button", { type: "button", text: `Say yes as ${profile.name}`, onclick: () => PageUi.sayYes(profile, "match") }));
      }
    } else if (yes.you) {
      parts.push(el("h3", { text: "You said yes." }));
      parts.push(el("p", { text: `${profile.name} is told nothing unless they say yes too.` }));
      if (demo) {
        parts.push(el("p", { class: "small", text: `${profile.name} is made up, so you can answer for them.` }), PageUi.switchButton(profile));
      } else {
        parts.push(el("button", { type: "button", class: "quiet", text: "Check whether it's mutual", onclick: () => PageUi.checkMutual(profile) }));
      }
    } else {
      parts.push(el("h3", { text: `Do you want to meet ${PageUi.firstName(profile)}?` }));
      parts.push(el("button", { type: "button", text: `Say yes to meeting ${profile.name}`, onclick: () => PageUi.sayYes(profile, "you") }));
      parts.push(el("p", { class: "small", text: "Nobody is told about a no. A yes is only revealed when it is mutual. Our server can see a one-sided yes; the other person can't." }));
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.yes || "" }));
    return el("div", { class: `yes-panel${yes.mutual ? " mutual" : ""}`, id: "yes" }, parts);
  }

  static async sayYes(profile, as) {
    const result = await App.page.sayYes(profile.id, as);
    PageUi.say("yes", result.ok ? "" : result.reason);
  }

  static async checkMutual(profile) {
    const result = await App.page.refreshMatch(profile.id);
    PageUi.say("yes", result.ok ? "" : result.reason);
  }

  static askPermission(profile) {
    return new Promise((resolve) => {
      const host = new URL(profile.url).host;
      const outside = App.page.isOutside(profile);
      const card = el("div", { class: "panel permission", role: "group", "aria-label": "Permission to contact another site" }, [
        el("h3", { text: `Let your wingman meet ${profile.name}'s?` }),
        el("p", { class: "host" }, [el("span", { text: outside ? "Hosted on another site" : "Hosted in the square" }), el("code", { text: host })]),
        el("p", { text: outside
          ? `Their profile is hosted on another site: ${host}. If you allow it, this page fetches the profile from there, runs the catfish check on it, and then their wingman answers your wingman's questions, all in your browser.`
          : `Their profile is in the square at ${host}. If you allow it, this page loads their wingman from there and it answers your wingman's questions, all in your browser.` }),
        el("p", { class: "small", text: "Your wingman's questions include a one-sentence introduction from your profile. Your dealbreakers are not sent anywhere." }),
        el("p", { class: "small", text: PageUi.aiNote() }),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "permission-allow", text: "Allow this date", onclick: () => finish(true) }),
          el("button", { type: "button", class: "quiet", text: "Don't contact them", onclick: () => finish(false) }),
        ]),
      ]);
      const finish = (answer) => {
        PageUi.permission = null;
        card.remove();
        resolve(answer);
      };
      PageUi.permission = { url: profile.url, card: card, finish: finish };
      document.getElementById("permission")?.replaceChildren(card);
      card.querySelector("#permission-allow").focus({ preventScroll: true });
      card.scrollIntoView({ block: "center" });
    });
  }

  /** Who reads the words of a date, for the AI in use now. */
  static aiNote() {
    return globalThis.__nsweb?.engine?.publisherFundedLLM === false
      ? "Your profile, theirs, and the questions and answers go to the AI provider whose key you added."
      : "Your profile, theirs, and the questions and answers go to Cloudflare Workers AI, the free AI this site pays for.";
  }

  static async goOnDate(profile) {
    if (PageUi.busy) {
      return;
    }
    PageUi.busy = true;
    PageUi.live = { phase: "", request: "", answer: "" };
    PageUi.last = null;
    PageUi.stage = "";
    PageUi.render();
    let outcome;
    try {
      outcome = await DateNight.run(profile, {
        askPermission: PageUi.askPermission,
        onExchange: (words) => Object.assign(PageUi.live, words),
        onStage: (text, phase) => {
          PageUi.stage = text;
          PageUi.live.phase = phase;
          PageUi.showLive(profile);
          const status = document.querySelector("#date .status");
          if (status) {
            status.textContent = text;
          }
        },
      });
    } catch (error) {
      outcome = { status: "no_date", reason: DateNight.friendly(error) };
    }
    PageUi.busy = false;
    PageUi.stage = "";
    PageUi.last = { url: profile.url, outcome: outcome };
    PageUi.render();
    if (outcome.noModel) {
      Drawer.openSettings();
    }
  }

  // ------------------------------------------------------------ sharing and the plan

  static renderPlan() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (!profile || !page.yesState(profile).mutual) {
      PageUi.mount("plan", [el("p", { class: "later-note", text: "Planning opens after a mutual yes." })]);
      return;
    }
    const role = PageUi.role();
    const shared = page.sharedWith(profile);
    const mine = role === "match" ? shared.match : shared.you;
    const plan = page.planWith(profile);
    const parts = [];

    if (plan && plan.status === "booked") {
      parts.push(PageUi.planCard(profile, plan, role));
      parts.push(el("div", { class: "contact" }));
      PageUi.mount("plan", parts);
      return;
    }

    if (!mine) {
      const key = `${role} ${profile.url}`;
      if (PageUi.sharing.key !== key) {
        PageUi.sharing = { key: key, form: PageUi.shareForm(profile, role) };
      }
      parts.push(PageUi.sharing.form);
    } else {
      parts.push(el("p", { class: "tick", text: role === "match" ? `${profile.name} shared their free times, budget and area.` : "You shared your free times, budget and area." }));
    }
    if (shared.you && shared.match) {
      const times = page.candidates(profile);
      if (!times.length) {
        parts.push(el("p", { class: "warn", text: "You two have no free time in common. Cancel and share different times." }));
        parts.push(el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(profile.id)) }));
      } else if (!plan) {
        parts.push(el("h3", { text: "You're both free" }));
        parts.push(el("ul", { class: "chips free" }, times.map((time) => el("li", { text: `${PageUi.day(time.date)}, ${time.from} to ${time.to}` }))));
        parts.push(el("div", { class: "contact" }));
        parts.push(el("button", { type: "button", class: "primary", id: "plan-date", text: "Ask the wingmen to plan the date", onclick: () => PageUi.askPlan(profile, times[0]) }));
        parts.push(el("p", { class: "small", text: "This asks the planner in the chat. It will ask Juniper Café's agent what's free, after you allow that on a card. Code on this page then checks the plan." }));
      }
    } else if (mine) {
      if (WingmanPage.isDemo(profile)) {
        parts.push(el("p", { text: role === "match" ? "Waiting for you to share yours." : `Waiting for ${profile.name} to share theirs. They are made up, so you can do it for them.` }));
        parts.push(PageUi.switchButton(profile));
      } else {
        parts.push(el("p", { text: `Waiting for ${profile.name} to share theirs.` }));
      }
    }
    if (plan) {
      parts.push(PageUi.planCard(profile, plan, role));
      parts.push(el("div", { class: "contact" }));
    }
    // A real match shares, plans, approves and books in their own browser.
    if (mine && !WingmanPage.isDemo(profile)) {
      parts.push(el("button", { type: "button", class: "quiet", text: "Check again", onclick: () => PageUi.showResult(App.page.refreshMatch(profile.id)) }));
    }
    if (!plan) {
      parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
    }
    PageUi.mount("plan", parts);
  }

  /** A date as a person says it, such as "Saturday 14 November". */
  static day(date) {
    return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  }

  // ------------------------------------------------------------ the chat and other agents

  /**
   * Take in what the chat's runtime is really doing with another site's agent. site.js
   * calls this from the runtime's consent cards and trace events.
   *
   * :param phase: A key of CONTACT.
   * :param venue: True for the café's agent, false for a person's wingman.
   */
  static setContact(phase, venue) {
    PageUi.contact = { phase: phase, venue: venue };
    PageUi.renderContact();
  }

  static contactLine() {
    const { phase, venue } = PageUi.contact;
    const profile = App.page.selectedProfile();
    const [links, words] = CONTACT[phase];
    const text = words(venue ? CAFE_AGENT : `${profile?.name || "the other person"}'s wingman`);
    return [
      Art.line([
        { art: Art.you(App.page.state.me.fields), name: "You" },
        { art: Art.mine(), name: venue ? "Your planner" : "Your wingman" },
        venue || !profile ? { art: Art.cafe(), name: "Café's agent" } : { art: Art.disc(profile), name: `${PageUi.firstName(profile)}'s wingman` },
      ], links, text),
      el("p", { class: "said", text: text }),
    ];
  }

  /** Draw the line to the café in the plan, and the same line at the top of the chat. */
  static renderContact() {
    const { phase, venue } = PageUi.contact;
    if (typeof window !== "undefined") {
      for (const spot of document.querySelectorAll("#plan .contact")) {
        spot.replaceChildren(...(venue && !(phase === "idle" && !document.getElementById("plan-date")) ? PageUi.contactLine() : []));
      }
      const ask = document.getElementById("plan-date");
      if (ask) {
        ask.disabled = phase === "wait" || phase === "ask";
      }
    }
    PageUi.mount("drawer-line", phase === "idle" ? [] : PageUi.contactLine());
    PageUi.renderNext();
  }

  /** On a phone the chat covers the page, so say in the chat when the page has news. */
  static renderNext() {
    const profile = App.page.selectedProfile();
    const status = profile ? App.page.planWith(profile)?.status : "";
    const ready = (PageUi.awaiting === "plan" && status === "proposed") || (PageUi.awaiting === "booking" && status === "booked");
    PageUi.mount("drawer-next", ready
      ? [el("button", { type: "button", text: status === "booked" ? "Booked. See it on the page" : "The plan is ready. See it on the page", onclick: PageUi.showPlan })]
      : []);
  }

  static showPlan() {
    PageUi.awaiting = "";
    PageUi.renderNext();
    if (matchMedia("(max-width: 1199px)").matches) {
      Drawer.close();
    }
    document.getElementById("plan-section").scrollIntoView({ block: "start" });
  }

  /** Wait for a plan step and show its reason when it was refused. */
  static async showResult(step) {
    const result = await step;
    PageUi.say("plan", result.ok ? "" : result.reason);
  }

  static shareForm(profile, role) {
    const preset = role === "match" ? WingmanPage.demoShared(profile) : { times: [], budget: 12, area: "No preference" };
    const times = el("div", { class: "checks" });
    for (const [id, slot] of Object.entries(TIME_SLOTS)) {
      const box = el("input", { type: "checkbox", name: "times", value: id, "data-keep": `time-${id}` });
      box.checked = preset.times.includes(id);
      times.append(el("label", { class: "check" }, [box, el("span", { text: slot.label })]));
    }
    const budget = el("input", { type: "number", name: "budget", "data-keep": "budget", min: "1", max: "200", value: String(preset.budget) });
    const area = el("select", { name: "area", "data-keep": "area" });
    for (const name of AREAS) {
      area.append(el("option", { value: name, text: name }));
    }
    area.value = preset.area;
    return el("form", { class: "panel share-form", onsubmit: (event) => PageUi.share(event, profile, role) }, [
      el("h3", { text: role === "match" ? `Choose what ${profile.name} shares` : "Choose what you share for planning" }),
      el("p", { class: "small", text: "Only what you tick here is shared with the other person's wingman, and only for this plan. It is deleted when the date is booked or cancelled, or after about seven days for a real match. The planner's AI model sees the times you share in common, the lower budget and both areas." }),
      el("fieldset", {}, [el("legend", { text: "When you're free" }), times]),
      el("div", { class: "pairs" }, [
        el("label", {}, [el("span", { text: "Budget per person (€)" }), budget]),
        el("label", {}, [el("span", { text: "Area" }), area]),
      ]),
      el("button", { type: "submit", text: "Share these" }),
    ]);
  }

  static async share(event, profile, role) {
    event.preventDefault();
    const data = new FormData(event.target);
    const result = await App.page.share(profile.id, { times: data.getAll("times"), budget: data.get("budget"), area: data.get("area") }, role);
    if (result.ok) {
      PageUi.sharing = { key: "", form: null };
    }
    PageUi.say("plan", result.ok ? "" : result.reason);
  }

  static sendToChat(text) {
    Drawer.open();
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send || input.disabled) {
      PageUi.say("plan", "The assistant isn't ready. Try again in a moment.");
      return false;
    }
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    return true;
  }

  // The visitor's own message must not carry another person's words, so it has one word of
  // their name at most.
  static askPlan(profile, time) {
    PageUi.awaiting = "plan";
    PageUi.contact = { phase: "idle", venue: true };
    PageUi.sendToChat(`Plan my first date with ${profile.name.split(" ")[0]} (profile id ${profile.id}). We are both free on ${time.label}, ${time.date}, between ${time.from} and ${time.to} (slot ${time.slot}). Ask the café what is free then for two and what it costs, then propose a plan.`);
  }

  static async askBooking(profile, plan) {
    // They may have changed, cancelled or booked it, or be booking it right now.
    const claim = await App.page.claimBooking(profile.id);
    if (!claim.ok) {
      PageUi.say("plan", claim.reason);
      return;
    }
    PageUi.say("plan", "");
    plan = App.page.planWith(profile) || plan;
    PageUi.awaiting = "booking";
    PageUi.sendToChat(`Book the plan with ${profile.name.split(" ")[0]} (profile id ${profile.id}): a table for two at ${plan.venueName} on ${plan.date} at ${plan.time}. Then record the café's booking reference.`);
  }

  /** Who has approved a plan with a real match. */
  static approvalText(profile, approved) {
    const name = profile.name.split(" ")[0];
    if (approved.you && approved.match) {
      return `You and ${name} both approved.`;
    }
    if (approved.you) {
      return `You approved. Waiting for ${name}.`;
    }
    return approved.match ? `${name} approved. Waiting for you.` : `Waiting for you and ${name} to approve.`;
  }

  static planCard(profile, plan, role) {
    const page = App.page;
    const booked = plan.status === "booked";
    const parts = [
      Art.portrait(profile),
      el("h3", { class: "label", text: booked ? "Your first date is booked" : `The plan with ${PageUi.firstName(profile)}` }),
      el("p", { class: "when", text: PageUi.day(plan.date) }),
      el("dl", {}, [
        el("div", {}, [el("dt", { text: "Time" }), el("dd", { text: plan.time })]),
        el("div", {}, [el("dt", { text: "Place" }), el("dd", { text: `${plan.venueName}, ${plan.area}` }), el("dd", { class: "small", text: "A public place, fictional for this demo." })]),
        el("div", {}, [el("dt", { text: "About" }), el("dd", { text: `€${plan.pricePerPerson} per person` })]),
      ]),
    ];
    if (booked) {
      parts.push(el("p", { class: "reference" }, [el("span", { text: "Booking reference" }), el("strong", { text: plan.reference })]));
      parts.push(el("p", { class: "small", text: "The date preferences you both shared have been deleted." }));
      if (profile.gone) {
        parts.push(el("p", { class: "gone", text: `${PageUi.firstName(profile)} has deleted their profile since. That doesn't cancel the table.` }));
      }
    } else {
      const me = role === "match" ? "match" : "you";
      if (WingmanPage.isDemo(profile)) {
        parts.push(el("ul", { class: "approvals" }, [["You", plan.approved.you], [profile.name, plan.approved.match]].map(([name, done]) => el("li", { class: done ? "yes" : "", text: `${name}: ${done ? "approved" : "not yet approved"}` }))));
      } else {
        parts.push(el("p", { text: PageUi.approvalText(profile, plan.approved) }));
      }
      if (!plan.approved[me]) {
        parts.push(el("button", { type: "button", text: role === "match" ? `Approve as ${profile.name}` : "Approve this plan", onclick: () => PageUi.showResult(App.page.approvePlan(profile.id, me)) }));
      } else if (WingmanPage.isDemo(profile) && (role === "match" || !plan.approved.match)) {
        parts.push(PageUi.switchButton(profile));
      }
      if (plan.approved.you && plan.approved.match && role === "you") {
        parts.push(el("button", { type: "button", class: "primary", id: "book-date", text: "Book the table", onclick: () => PageUi.askBooking(profile, plan) }));
        parts.push(el("p", { class: "small", text: "The café opens its own window. You type a first name there and confirm. Wingman never sees it." }));
      }
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
    parts.push(el("div", { class: "row" }, [
      el("button", { type: "button", class: "quiet", text: "Share with a friend", onclick: () => PageUi.shareWithFriend(profile) }),
      booked ? null : el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(profile.id)) }),
    ]));
    parts.push(el("p", { class: "small", text: "Safety rules, enforced by code: a public venue during opening hours; no surnames, phone numbers or home addresses exchanged; both approve; either can cancel until the table is booked. This does not verify who anyone is and does not make a date safe." }));
    return el("div", { class: `ticket${booked ? " booked" : ""}` }, parts);
  }

  static async shareWithFriend(profile) {
    const text = App.page.shareText(profile.id);
    if (navigator.share) {
      try {
        await navigator.share({ text: text });
        return;
      } catch {
        // Fall back to copying.
      }
    }
    await PageUi.copy(text, "plan");
  }
}
