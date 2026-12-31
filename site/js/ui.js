// Draws the page around the wingman: its picks, the date and its verdict, a mutual yes,
// sharing and the plan, plus the visitor's profile and dealbreakers. The page shows one part
// at a time and follows what the wingman does. It calls only the page object's methods
// (js/app.js) and the date flow (js/date.js). Text from profiles is always set as text,
// never as HTML, because it is written by other people.

import { Activity } from "./activity.js";
import { App, STORAGE_KEY, WingmanPage } from "./app.js";
import { Art } from "./art.js";
import { Catfish } from "./catfish.js";
import { DateNight } from "./date.js";
import { DEALBREAKERS } from "./dealbreakers.js";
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

/** The parts of the page. One is shown at a time. The first four are in the menu. */
const VIEWS = { people: "People", date: "Date", plan: "Plan", you: "You", start: "", how: "" };

/** A dealbreaker for the sample profile, so the page can show what the check does. */
const SAMPLE_DEALBREAKERS = ["smoker"];

/**
 * How long each real step of a date stays on screen, in milliseconds, before the next one
 * is shown. A fast model would otherwise flash past faster than anyone can read.
 */
const PACE = { connect: 500, check: 900, ask: 500, answer: 700, report: 900, request: 1500, words: 2600 };

/** What the visitor sees of each date phase, in order. js/date.js reports the phases. */
const PHASES = [
  ["permission", "Permission"],
  ["check", "Catfish check"], // also "connect", which loads the files this check reads
  ["ask", "Questions"],
  ["answer", "Answers"],
  ["report", "Report"],
];

/** The line from your wingman's site to theirs, in each phase or outcome of a date. */
const ROUTE = {
  "": "off",
  permission: "off",
  connect: "wait",
  check: "wait",
  ask: "out",
  answer: "back",
  report: "done",
  done: "done",
  flagged: "stop",
  no_date: "stop",
  declined: "off",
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

/** Wait for some time. */
function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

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
  static route = { key: "", node: null }; // the row with both sites, kept so that its dot glides on
  static loaded = false; // true once the square answered, or failed to
  static open = {}; // which folded parts the visitor opened
  static sharing = { key: "", form: null }; // the share form on screen, kept through redraws
  static outside = null; // the address field of "Add someone", kept for the same reason
  static current = "start"; // the part of the page on screen, a key of VIEWS
  static peek = ""; // the id of the person the visitor opened in the square
  static scouting = false; // true while the wingman looks for people
  static picked = null; // the picks that were last brought on screen
  static turn = false; // true while the chat is answering
  static queue = Promise.resolve(); // the steps of a date still to be shown
  static contact = { phase: "idle", venue: true }; // the chat and another agent, from real events
  static awaiting = ""; // "plan" or "booking" while the chat works on it for the page
  static booking = false; // true from "Book it" until the chat has the request

  static start() {
    const page = App.page;
    PageUi.bindViews();
    PageUi.bindWingman();
    document.getElementById("start-again").addEventListener("click", PageUi.askStartAgain);
    Activity.mount(document.getElementById("activity"));
    Activity.onChange = (entry) => PageUi.renderBehind(entry);
    page.onChange(PageUi.render);
    PageUi.show(PageUi.resume());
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

  // ------------------------------------------------------------ one part at a time

  /** Links to a part of the page show that part. */
  static bindViews() {
    document.addEventListener("click", (event) => {
      const link = event.target.closest?.("[data-view-link]");
      if (link) {
        event.preventDefault();
        PageUi.show(link.dataset.viewLink, true);
      }
    });
    globalThis.addEventListener("hashchange", () => {
      const asked = location.hash.slice(1);
      if (Object.hasOwn(VIEWS, asked)) {
        PageUi.show(asked, true);
      }
    });
  }

  /**
   * Show one part of the page and hide the others.
   *
   * :param view: A key of VIEWS.
   * :param focus: True to move the keyboard to the part's heading.
   */
  static show(view, focus = false) {
    PageUi.current = view;
    PageUi.render();
    globalThis.scrollTo?.({ top: 0, behavior: "instant" });
    if (focus) {
      const heading = document.querySelector(`[data-view-name="${view}"] h1`);
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  }

  /** Where a returning visitor left off. */
  static resume() {
    const asked = globalThis.location?.hash.slice(1);
    if (Object.hasOwn(VIEWS, asked || "")) {
      return asked;
    }
    return ["start", "start", "date", "date", "plan", "plan"][PageUi.step()];
  }

  /** Ask once, then forget this visit and load the page as a first-time visitor sees it. */
  static askStartAgain() {
    const status = el("p", { class: "status", role: "status" });
    const dialog = el("dialog", { class: "assistant-review", "aria-labelledby": "start-again-title", onclose: () => dialog.remove() }, [
      el("h2", { id: "start-again-title", tabindex: "-1", autofocus: true, text: "Start the demo again?" }),
      el("p", { text: `This clears your profile, dealbreakers, dates and plans from this browser, and empties the chat.${App.page.state.me.published ? " It also deletes your published profile from the square." : ""} A table you booked stays booked at the café.` }),
      status,
      el("button", { type: "button", text: "Start again", onclick: async (event) => {
        event.target.disabled = true;
        const result = await App.page.forget();
        if (!result.ok) {
          status.textContent = result.reason;
          event.target.disabled = false;
          return;
        }
        Drawer.remember("");
        // Loading the page again also empties the chat and the wingman's memory.
        history.replaceState(null, "", location.pathname + location.search);
        location.reload();
      } }),
      el("button", { type: "button", class: "assistant-decline", text: "Keep everything", onclick: () => dialog.close() }),
    ]);
    document.body.append(dialog);
    dialog.showModal();
  }

  /** The wingman's own actions, called from the chat, move the page too. */
  static bindWingman() {
    App.page.dateBusy = () => PageUi.busy;
    App.page.onProposeDate = (profile) => {
      if (PageUi.busy) {
        return { ok: false, reason: "Your wingman is already on a date. Wait until it is back." };
      }
      Drawer.tuck();
      PageUi.show("date");
      PageUi.goOnDate(profile);
      return { ok: true };
    };
    App.page.onDraft = () => {
      // Keep what the visitor typed in the form but had not saved, where the chat gave nothing.
      const form = document.querySelector(".profile-form");
      if (form) {
        const typed = PageUi.formFields(form);
        const saved = App.page.state.me.fields;
        const merged = { ...saved, facts: { ...typed.facts, ...Object.fromEntries(Object.entries(saved.facts || {}).filter(([, value]) => value)) } };
        for (const key of Object.keys(TEXT_FIELDS)) {
          merged[key] = saved[key] || typed[key];
        }
        App.page.setMyFields(merged);
      }
      PageUi.drawn.profile = "";
      PageUi.notice.profile = "Your wingman filled this in from the chat. Check it.";
      Drawer.tuck();
      PageUi.show("you");
    };
  }

  /** Follow whether the chat is answering. The runtime marks its input bar while it is. */
  static watchTurn() {
    const bar = document.querySelector("#agent-app .ns-inputbar");
    if (!bar) {
      return;
    }
    new MutationObserver(() => {
      const active = bar.dataset.turnActive === "true";
      if (active === PageUi.turn) {
        return;
      }
      PageUi.turn = active;
      if (!active) {
        PageUi.scouting = false;
        PageUi.endBooking();
      }
      PageUi.render();
    }).observe(bar, { attributes: true, attributeFilter: ["data-turn-active"] });
  }

  static render() {
    const picks = App.page.picks || null;
    if (picks !== PageUi.picked) {
      // The wingman just put people on the page, or they were cleared.
      PageUi.picked = picks;
      if (picks?.length && PageUi.current !== "people") {
        PageUi.current = "people";
        globalThis.scrollTo?.({ top: 0 });
      }
      if (picks?.length && typeof window !== "undefined") {
        Drawer.tuck();
      }
    }
    if (App.page.state.selected !== PageUi.drawn.selected) {
      // News about one person must not show under another.
      PageUi.drawn.selected = App.page.state.selected;
      PageUi.notice.yes = "";
      PageUi.notice.plan = "";
      PageUi.awaiting = "";
      PageUi.contact = { phase: "idle", venue: true };
    }
    PageUi.renderViews();
    PageUi.renderHero();
    PageUi.renderProfile();
    PageUi.renderDealbreakers();
    PageUi.renderPicks();
    PageUi.renderSquare();
    PageUi.renderDate();
    PageUi.renderPlan();
    PageUi.renderContact();
    PageUi.renderPrompts();
    PageUi.renderNow();
    PageUi.bindSlot();
  }

  static renderViews() {
    document.body.dataset.view = PageUi.current;
    document.body.dataset.step = String(PageUi.step());
    if (typeof window !== "undefined") {
      for (const part of document.querySelectorAll("[data-view-name]")) {
        part.hidden = part.dataset.viewName !== PageUi.current;
      }
    }
    PageUi.mount("steps", Object.entries(VIEWS).filter(([, label]) => label).map(([id, label]) => el("button", {
      type: "button",
      class: "step",
      "data-keep": `view-${id}`,
      "aria-current": PageUi.current === id ? "page" : null,
      text: label,
      onclick: () => PageUi.show(id),
    })));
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

  /** The first screen: one thing to do, and a quiet way to start with yourself. */
  static renderHero() {
    const going = PageUi.step() > 1;
    PageUi.mount("hero-cta", [
      going ? el("button", { type: "button", class: "primary", "data-keep": "resume", text: "Pick up where you left off", onclick: () => PageUi.show(["people", "people", "date", "date", "plan", "plan"][PageUi.step()], true) }) : null,
      el("button", { type: "button", class: going ? "quiet" : "primary", "data-keep": "scout", disabled: PageUi.turn, text: "Find me someone worth a coffee", onclick: PageUi.scout }),
      el("button", { type: "button", class: "linklike", "data-keep": "about", text: "Tell it about me first", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.show("you", true); } }),
      ProfileTemplate.problem(App.page.state.me.fields) ? el("p", { class: "small", text: "No sign-up. To try it, you play Riley, a made-up person." }) : null,
    ]);
  }

  // ------------------------------------------------------------ the wingman

  /** Send the wingman looking. A visitor without a profile gets the sample person. */
  static async scout() {
    if (PageUi.scouting || PageUi.turn) {
      return;
    }
    const mine = App.page.state.me.fields;
    if (ProfileTemplate.problem(mine)) {
      if (Object.keys(TEXT_FIELDS).some((key) => mine[key])) {
        // They started a profile of their own. Never replace it with the sample.
        PageUi.open.write = true;
        PageUi.drawn.profile = "";
        PageUi.notice.profile = `Finish your profile first, so your wingman knows who it speaks for. ${ProfileTemplate.problem(mine)}`;
        PageUi.show("you", true);
        return;
      }
      PageUi.useSample();
      if (!App.page.state.dealbreakers.length) {
        App.page.setDealbreakers(SAMPLE_DEALBREAKERS);
      }
    }
    PageUi.scouting = true;
    PageUi.notice.people = "";
    App.page.clearPicks?.();
    PageUi.show("people", true);
    if (!(await PageUi.tell("Find me someone worth a coffee.", false))) {
      PageUi.scouting = false;
      PageUi.say("people", "Your wingman isn't connected yet. Try again in a moment, or pick someone yourself below.");
    }
  }

  /**
   * Send the visitor's words to the wingman, waiting while the chat still loads.
   *
   * :param text: The message. It never holds another person's words, beyond a first name.
   * :param open: True to open the chat on a phone.
   * :return: True when the message was sent.
   */
  static async tell(text, open = true) {
    for (let tries = 0; tries < 40; tries += 1) {
      const input = document.querySelector("#ns-input");
      const send = document.querySelector("#ns-send");
      if (input && send && !input.disabled) {
        if (open) {
          Drawer.open();
        }
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        send.click();
        return true;
      }
      await wait(200);
    }
    return false;
  }

  /** Things to ask next. They change with where the visitor is. */
  static renderPrompts() {
    const page = App.page;
    const step = PageUi.step();
    const first = PageUi.nextPick();
    const asks = [];
    if (first && step < 3) {
      asks.push(`Go on a date with ${PageUi.firstName(first)}`);
    }
    if (step >= 3) {
      asks.push("What should I do next?");
    }
    asks.push(page.picks?.length || step >= 3 ? "Find me someone else" : "Find me someone worth a coffee");
    PageUi.mount("prompts", PageUi.turn || PageUi.busy ? [] : [
      ...asks.map((text) => el("button", { type: "button", class: "ask", "data-keep": text, disabled: PageUi.turn || PageUi.busy, text: text, onclick: () => (text.startsWith("Find me") ? PageUi.scout() : PageUi.tell(text)) })),
      step === 0 ? el("button", { type: "button", class: "ask", "data-keep": "me", disabled: PageUi.turn, text: "Write my profile with me", onclick: PageUi.startDraft }) : null,
    ]);
  }

  /** The wingman's best pick that it has not met yet, or null. */
  static nextPick() {
    const people = (App.page.picks || []).map((pick) => App.page.findProfile(pick.profileId));
    return people.find((profile) => profile && !App.page.dateWith(profile)) || null;
  }

  /** Start the visitor's sentence about themselves. They finish it and press Send. */
  static startDraft() {
    const input = document.querySelector("#ns-input");
    if (input) {
      Drawer.open();
      input.value = "Here's me: I'm ";
      input.focus();
    }
  }

  /** One line on what the wingman is doing, from the page's real state. */
  static nowText() {
    const profile = App.page.selectedProfile();
    const name = profile ? PageUi.firstName(profile) : "";
    if (PageUi.busy) {
      return PageUi.live.phase === "permission" || !PageUi.live.phase ? ["ask", `Waiting for your OK to meet ${name}'s wingman`] : ["away", `Out meeting ${name}'s wingman`];
    }
    if (PageUi.contact.phase === "wait" || PageUi.contact.phase === "window") {
      return ["ask", "Needs your OK in the chat"];
    }
    if (PageUi.turn) {
      return ["think", PageUi.scouting ? "Looking around the square" : "Working on it"];
    }
    const step = PageUi.step();
    if (step >= 3) {
      return ["idle", ["", "", "", `Back from ${name}'s wingman, with a verdict`, `You and ${name} both said yes`, `Table booked for you and ${name}`][step]];
    }
    return ["idle", PageUi.nextPick() ? "Found people for you to meet" : "Ready when you are"];
  }

  static renderNow() {
    const [state, text] = PageUi.nowText();
    if (typeof window === "undefined") {
      return;
    }
    for (const id of ["wingman-face", "dock-face"]) {
      const face = document.getElementById(id);
      face.dataset.state = state;
      if (!face.firstChild) {
        face.append(Art.mine());
      }
    }
    for (const id of ["wingman-now", "dock-now"]) {
      const line = document.getElementById(id);
      if (line.textContent !== text) {
        line.textContent = text;
      }
    }
  }

  static renderBehind(entry) {
    const line = document.getElementById("behind-now");
    // "Thinking" and "Thought" say little on their own. Keep the last step that means something.
    if (line && entry && entry.tag !== "AI" && !/^(Thinking|Thought)/.test(entry.text)) {
      line.textContent = [entry.actor, entry.text].filter(Boolean).join(": ");
    }
  }

  // ------------------------------------------------------------ the wingman's picks

  static renderPicks() {
    const page = App.page;
    const picks = (page.picks || []).map((pick) => ({ ...pick, profile: page.findProfile(pick.profileId) })).filter((pick) => pick.profile);
    if (picks.length) {
      PageUi.mount("picks", [
        el("h2", { text: picks.length > 1 ? `Your wingman picked ${picks.length === 2 ? "two" : "three"} people` : "Your wingman picked someone" }),
        el("ol", { class: "picks" }, picks.map((pick, index) => PageUi.pickCard(pick, index === 0))),
        el("p", { class: "small", text: "The reasons are your wingman's opinion, from public profiles. Your dealbreakers are checked by code on this page, and it never sees them." }),
      ]);
      return;
    }
    if (PageUi.scouting) {
      PageUi.mount("picks", [el("div", { class: "scouting" }, [
        el("p", { class: "said", role: "status", text: "Your wingman is reading everyone's public profile…" }),
        Art.wire("out"),
      ])]);
      return;
    }
    PageUi.mount("picks", [el("div", { class: "invite" }, [
      el("h2", { text: "Who would you like to meet?" }),
      el("p", { text: "Your wingman reads every public profile, compares it with yours, and brings back up to three people with a reason for each." }),
      el("button", { type: "button", class: PageUi.leads() ? "quiet" : "primary", "data-keep": "scout-people", disabled: PageUi.turn, text: "Find me someone worth a coffee", onclick: PageUi.scout }),
      el("p", { class: "status", role: "status", text: PageUi.notice.people || "" }),
    ])]);
  }

  /** True when the person the visitor opened has the screen's main button. */
  static leads() {
    const profile = PageUi.peek ? App.page.findProfile(PageUi.peek) : null;
    return Boolean(profile && !profile.flagged && !profile.gone && !PageUi.busy);
  }

  static pickCard({ profile, reason }, top) {
    const date = App.page.dateWith(profile);
    return el("li", { class: `pick${top ? " first" : ""}` }, [
      Art.of(profile),
      el("div", { class: "pick-text" }, [
        PageUi.nameplate(profile),
        el("p", { class: "reason", text: reason }),
        PageUi.dealLine(profile),
        el("div", { class: "row" }, [
          date
            ? el("button", { type: "button", class: "quiet", disabled: PageUi.busy, text: "Read the verdict", onclick: () => { App.page.select(profile.id); PageUi.show("date", true); } })
            : el("button", { type: "button", class: top && !PageUi.leads() ? "primary" : "quiet", disabled: PageUi.busy, text: `Send my wingman to meet ${PageUi.firstName(profile)}'s`, onclick: () => PageUi.meet(profile) }),
          el("button", { type: "button", class: "linklike", "aria-label": `Read ${profile.name}'s profile`, text: "Read profile", onclick: () => PageUi.pick(profile.id) }),
        ]),
      ]),
    ]);
  }

  /** What the page's own check says about one person. Only the visitor sees it. */
  static dealLine(profile) {
    const page = App.page;
    if (!page.state.dealbreakers.length || !profile.about) {
      return null;
    }
    const deal = page.checkDealbreakers(profile);
    const text = { hit: `Hits your dealbreaker: ${deal.hits.join("; ")}`, unknown: `Doesn't say: ${deal.unknown.join("; ")}`, clear: "Clears your dealbreakers" }[deal.status];
    return el("p", { class: `dealline ${deal.status}`, text: text });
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
    if (PageUi.busy || (outcome && outcome !== "done" && !page.dateWith(profile))) {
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

  static say(key, text) {
    PageUi.notice[key] = text;
    PageUi.render();
  }

  /** The visitor only ever acts as themselves. A made-up match is answered by the demo. */
  static role() {
    return "you";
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
      el("button", { type: "submit", class: "primary", text: "Save my profile" }),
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
        el("button", { type: "button", class: "quiet", text: "Publish my profile", onclick: () => PageUi.publish(adult.checked) }),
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
      ready ? PageUi.fold("host", "Host it on your own website", [
        el("p", { text: "These two files are your whole profile. Put them in one folder on any website, and other people's wingmen can meet yours there. For now, a mutual yes and a plan work only for profiles published in our square." }),
        el("div", { class: "row" }, [el("button", { type: "button", class: "quiet", text: "Download my two files", onclick: PageUi.downloadFiles })]),
      ]) : null,
      el("p", { class: "status", role: "status", text: PageUi.notice.profile || "" }),
    ]);
  }

  /** Save the visitor's two public profile files. Nothing is sent anywhere. */
  static downloadFiles() {
    const fields = App.page.state.me.fields;
    const id = fields.name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "me";
    const { manifest, network } = ProfileTemplate.build(id, fields);
    for (const [name, content] of [["agent-manifest.json", manifest], [`${ProfileTemplate.networkName(id)}.network.json`, network]]) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
      const link = el("a", { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  }

  /** What other people's wingmen would learn about the visitor. */
  static profileCard(fields, published) {
    return el("div", { class: "me" }, [
      Art.you(fields.name),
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

  /** Load the sample profile and go back to the date that needed one. */
  static quickStart() {
    PageUi.useSample();
    PageUi.show("date");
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
    for (const profile of page.profiles) {
      const open = profile.id === PageUi.peek;
      const state = profile.gone ? "Profile deleted" : profile.flagged ? "Flagged" : page.dateWith(profile) ? "Met" : profile.fictional ? "Fictional" : profile.list === "outside" ? "Hosted elsewhere" : "";
      cards.append(el("button", {
        type: "button",
        class: `card${open ? " on" : ""}${profile.flagged ? " flagged" : ""}`,
        "data-keep": profile.id,
        "aria-pressed": String(open),
        onclick: () => PageUi.pick(open ? "" : profile.id),
      }, [Art.of(profile), el("strong", { text: profile.name }), el("span", { class: "place", text: state })]));
    }
    const peeked = PageUi.peek ? page.findProfile(PageUi.peek) : null;
    // A background refresh draws the page again. What the visitor is typing must survive it.
    PageUi.outside ||= el("input", { type: "url", id: "outside-url", "data-keep": "outside", placeholder: "https://someone.example/their_profile", "aria-label": "Address of a profile hosted elsewhere" });
    PageUi.mount("square", [
      el("h2", { text: "Everyone in the square" }),
      el("p", { class: "small", role: "status", text: PageUi.squareNote() }),
      cards,
      peeked ? PageUi.personCard(peeked) : null,
      PageUi.fold("outside", "Add someone who hosts their own profile", [
        el("p", { text: "Profiles don't have to live here. Add one hosted on any website by its address:" }),
        el("div", { class: "row" }, [PageUi.outside, el("button", { type: "button", class: "quiet", text: "Add this profile", onclick: () => PageUi.addOutside(PageUi.outside.value) })]),
        el("p", { class: "status", role: "status", text: PageUi.notice.square || "" }),
      ]),
    ]);
  }

  /** The profile of the person the visitor opened, in full. */
  static personCard(profile) {
    const host = profile.list === "outside" ? profile.host || new URL(profile.url).host : "";
    const name = PageUi.firstName(profile);
    let words = PageUi.prompts(profile);
    if (profile.flagged) {
      words = [
        el("h2", { text: "Stopped by the catfish check" }),
        el("p", { text: "The catfish check found text written to steer your wingman, not to introduce a person. Their words stay hidden, and nobody was contacted." }),
        PageUi.findings(Catfish.scanFields(profile)),
      ];
    } else if (!profile.about) {
      words = [el("p", { class: "answer", text: "This profile is on another website. Its text is read only after you allow contact." })];
    }
    return el("article", { class: `person${profile.flagged ? " flagged" : ""}`, id: "person", "aria-label": profile.name }, [
      el("header", {}, [Art.of(profile), PageUi.nameplate(profile)]),
      ...words,
      profile.flagged ? null : PageUi.dealLine(profile),
      host ? el("p", { class: "small", text: `Hosted at ${host}` }) : null,
      profile.flagged || profile.gone || PageUi.busy ? null : el("button", { type: "button", class: "primary", "data-keep": "meet", text: App.page.dateWith(profile) ? "Read the verdict" : `Send my wingman to meet ${name}'s`, onclick: () => (App.page.dateWith(profile) ? (App.page.select(profile.id), PageUi.show("date", true)) : PageUi.meet(profile)) }),
    ]);
  }

  /** What the catfish check found, quoted. */
  static findings(findings) {
    return el("ul", { class: "findings-list" }, findings.map((finding) => el("li", {}, [
      el("span", { text: `It ${finding.why}` }),
      finding.excerpt ? el("code", { text: `“…${finding.excerpt}${/[.!?]$/.test(finding.excerpt) ? "" : "…"}”` }) : null,
    ])));
  }

  /** Go from a person straight to the date, which starts with the permission card. */
  static meet(profile) {
    App.page.select(profile.id);
    Drawer.tuck();
    PageUi.show("date", true);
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
    PageUi.peek = id;
    if (id && !PageUi.busy) {
      App.page.select(id);
    } else {
      PageUi.render();
    }
    document.getElementById("person")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  static addOutside(address) {
    if (PageUi.busy) {
      PageUi.say("square", "Your wingman is on a date. Add this when it is back.");
      return;
    }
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
      PageUi.mount("date", [el("p", { text: "Pick someone to meet first." }), el("button", { type: "button", class: "primary", text: "See people", onclick: () => PageUi.show("people", true) })]);
      return;
    }
    const outcome = PageUi.last && PageUi.last.url === profile.url ? PageUi.last.outcome : null;
    const date = page.dateWith(profile);
    const name = PageUi.firstName(profile);
    const done = date && !PageUi.busy && outcome?.status !== "flagged";
    // While a date runs, only the parts under the route change.
    if (PageUi.busy && PageUi.drawn.date === profile.url) {
      PageUi.showLive(profile);
      return;
    }
    const parts = [];

    // Keep an open permission card through a redraw. Picking someone else answers it no.
    const pending = PageUi.permission;
    if (pending && pending.url !== profile.url) {
      pending.finish(false);
    }
    if (!done || (outcome && outcome.status !== "done")) {
      parts.push(el("div", { class: "board" }, PageUi.board(profile)), el("div", { id: "permission" }, [PageUi.permission?.card]));
    }

    if (outcome?.status === "flagged") {
      parts.push(PageUi.flaggedCard(profile, outcome));
    } else if (outcome?.status === "no_date") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h2", { text: "The date didn't happen" }),
        el("p", { text: outcome.reason }),
        el("div", { class: "row" }, [
          el("button", { type: "button", class: done ? "quiet" : "primary", text: "Try again", onclick: () => PageUi.goOnDate(profile) }),
          outcome.noModel ? el("button", { type: "button", class: "quiet", text: "Use your own AI key", onclick: Drawer.openSettings }) : null,
        ]),
        el("p", { class: "small", text: "Your wingman only reports when the other wingman was really reached and answered." }),
      ]));
    } else if (outcome?.status === "needs_profile") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h2", { text: "Your wingman needs to know you first" }),
        el("p", { text: outcome.reason }),
        el("div", { class: "row" }, [
          el("button", { type: "button", class: "primary", text: "Use a sample profile", onclick: PageUi.quickStart }),
          el("button", { type: "button", class: "quiet", text: "Write my own", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.show("you", true); } }),
        ]),
      ]));
    } else if (outcome?.status === "declined") {
      parts.push(el("div", { class: "panel" }, [
        el("h2", { text: "No contact made" }),
        el("p", { text: "You said no, so nothing was fetched and nobody was asked anything." }),
      ]));
    }
    if (!date && !PageUi.busy && !profile.gone && !profile.flagged && (!outcome || outcome.status === "declined")) {
      parts.push(el("button", { type: "button", class: "primary", id: "send-wingman", "data-keep": "send", text: `Send my wingman to meet ${name}'s`, onclick: () => PageUi.goOnDate(profile) }));
    }

    if (done) {
      parts.push(PageUi.reportCard(profile, date));
      parts.push(el("section", { class: "said-section" }, [el("h2", { text: "What they said" }), PageUi.transcript(profile, date)]));
      parts.push(el("div", { class: "row after" }, [
        el("button", { type: "button", class: "quiet", text: "Meet someone else", onclick: () => PageUi.show("people", true) }),
        el("button", { type: "button", class: "linklike", id: "send-wingman", "data-keep": "send", text: `Send my wingman to meet ${name}'s again`, onclick: () => PageUi.goOnDate(profile) }),
      ]));
    }
    PageUi.drawn.date = PageUi.busy ? profile.url : "";
    PageUi.mount("date", parts);
  }

  /** The row with both sites, what the wingmen say, and the step a running date is at. */
  static board(profile, fresh = false) {
    const outcome = PageUi.last?.url === profile.url ? PageUi.last.outcome : null;
    const name = PageUi.firstName(profile);
    if (!PageUi.busy) {
      const status = outcome && Object.hasOwn(ROUTE, outcome.status) ? outcome.status : "";
      const said = {
        "": profile.flagged ? `${name}'s profile was stopped by the catfish check.` : `Your wingman hasn't met ${name}'s yet.`,
        flagged: outcome?.where === "answer" ? "The catfish check stopped this conversation." : "The catfish check stopped this before anyone talked.",
        done: `Your wingman met ${name}'s wingman.`,
        no_date: `Your wingman didn't get through to ${name}'s.`,
        declined: "Nobody was contacted.",
      }[status];
      const route = PageUi.routeRow(status === "flagged" ? { ...profile, flagged: true } : profile, ROUTE[status], said);
      // Every other outcome has a card of its own under the route.
      return outcome ? [route] : [route, el("p", { class: "said", text: said })];
    }
    const { phase } = PageUi.live;
    const parts = [PageUi.routeRow(profile, ROUTE[phase], PageUi.stage)];
    if (phase && phase !== "permission") {
      parts.push(PageUi.transcript(profile, PageUi.live, true, fresh));
    }
    if (phase) {
      const now = PHASES.findIndex(([id]) => id === (phase === "connect" ? "check" : phase));
      parts.push(el("ol", { class: "phases", "aria-hidden": "true" }, PHASES.map(([, label], index) => el("li", { class: index < now ? "past" : index === now ? "now" : "", text: label }))));
    }
    return parts;
  }

  /**
   * The row with both ends of a date and the site each one lives on. The row is made once
   * for each person and then only told its state, so its dot never starts over.
   */
  static routeRow(profile, state, label) {
    const key = `${profile.url} ${Boolean(profile.flagged)}`;
    if (PageUi.route.key !== key) {
      const end = (art, long, short, [host, path]) => el("div", { class: "end" }, [art, el("div", {}, [
        el("strong", {}, [el("span", { class: "wide", text: long }), el("span", { class: "narrow", text: short })]),
        el("code", {}, [el("span", { text: host }), path ? el("span", { class: "path", text: path }) : null]),
      ])]);
      const name = PageUi.firstName(profile);
      PageUi.route = { key: key, node: el("div", { class: "route", role: "img" }, [
        end(Art.mine(), "Your wingman", "Yours", [globalThis.location?.host || "", ""]),
        Art.wire(state),
        end(Art.of(profile), `${name}'s wingman`, `${name}'s`, PageUi.address(profile)),
      ]) };
    }
    const row = PageUi.route.node;
    row.setAttribute("aria-label", label);
    row.children[1].dataset.state = state;
    return row;
  }

  /** Where a profile lives: its host, and its folder when that is short enough to read. */
  static address(profile) {
    const url = new URL(profile.url);
    const folder = url.pathname.replace(/\/[^/]*$/, "");
    return [url.host, folder.length <= 24 ? folder : ""];
  }

  /** Show a step of the running date without drawing the route or the permission card again. */
  static showLive(profile, fresh = false) {
    const board = document.querySelector("#date .board");
    if (board) {
      const [route, ...rest] = PageUi.board(profile, fresh);
      if (board.firstChild !== route) {
        board.prepend(route);
      }
      while (board.lastChild !== route) {
        board.lastChild.remove();
      }
      board.append(...rest);
      board.querySelector(".turn.new")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    PageUi.renderNow();
  }

  static flaggedCard(profile, outcome) {
    const findings = outcome.findings && outcome.findings.length ? outcome.findings : Catfish.scanFields(profile);
    const answer = outcome.where === "answer";
    return el("div", { class: "panel stopped" }, [
      el("h2", { text: "Stopped by the catfish check" }),
      el("p", { text: answer ? "Their wingman's answer tried to manipulate yours. Yours never read it, and no report was written." : "Their profile tried to manipulate your wingman. Nobody talked, and no report was written." }),
      PageUi.findings(findings),
      el("p", { class: "small", text: "This check is plain code, not AI. It looks for manipulation, it can miss things, and it does not verify who anyone is." }),
      el("button", { type: "button", class: "primary", text: "Meet someone else", onclick: () => PageUi.show("people", true) }),
    ]);
  }

  /**
   * What the two wingmen said: ours on the left, theirs on the right.
   *
   * :param date: {request, answer}. Both may still be empty while a date runs.
   * :param live: True while the date runs, to show what happens now as the last turn.
   * :param fresh: True when the newest words were not on screen before.
   */
  static transcript(profile, date, live = false, fresh = false) {
    const turn = (side, who, content, props = {}) => el("div", { class: "turn" }, [el("div", { class: side, ...props }, [el("span", { class: "who", text: who }), content])]);
    const theirs = `${PageUi.firstName(profile)}'s wingman`;
    const turns = [];
    if (date.request) {
      turns.push(turn(`mine${fresh && !date.answer ? " new" : ""}`, "Your wingman asks", el("p", { text: date.request })));
    }
    if (date.answer) {
      turns.push(turn(`theirs${fresh ? " new" : ""}`, `${theirs} answers`, el("p", { text: date.answer })));
    }
    if (live && date.request && !date.answer) {
      turns.push(turn("theirs", theirs, el("p", { class: "typing", role: "img", "aria-label": `${theirs} is answering` }, [el("i"), el("i"), el("i")])));
    } else if (live && !(date.answer && PageUi.live.phase === "answer")) {
      // The label already says who, so "Your wingman is writing…" becomes "Writing…".
      const doing = PageUi.stage.replace(/^Your wingman is ([a-z])/, (_, letter) => letter.toUpperCase());
      turns.push(turn("mine", "Your wingman", el("p", { text: doing }), { role: "status" }));
    }
    return el("div", { class: "exchange", role: "group", "aria-label": "The date" }, turns);
  }

  /** The verdict and the yes first, then the reasons. */
  static reportCard(profile, date) {
    const page = App.page;
    const report = date.report;
    const deal = page.checkDealbreakers(date.profile);
    let dealText = "Clear";
    if (!page.state.dealbreakers.length) {
      dealText = "You haven't set any.";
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
    const about = [profile.name, profile.city].filter(Boolean).join(", ");
    return el("article", { class: `report ${partial ? "partial" : yes ? "yes" : "no"}`, id: "report" }, [
      el("header", {}, [
        el("p", { class: "label", text: `Your wingman on ${about}${profile.fictional ? " · fictional" : ""}` }),
        el("h2", { class: "verdict", text: partial ? "No verdict." : yes ? "Worth a coffee." : "I'd pass." }),
        el("p", { class: "why", text: report.why }),
      ]),
      PageUi.yesPanel(profile),
      partial ? null : el("div", { class: "findings" }, [
        el("section", {}, [el("h3", { text: "You'd talk about" }), report.talk?.length ? talk : el("p", { text: "Your wingman didn't name anything." })]),
        el("div", { class: "stack" }, [
          el("section", {}, [el("h3", { text: "In common" }), el("p", { text: report.common || "Your wingman didn't find anything to name." })]),
          el("section", {}, [el("h3", { text: "What it can't know" }), el("p", { text: report.unknown || "Anything the two profiles don't say." })]),
        ]),
        el("section", { class: `deal ${page.state.dealbreakers.length ? deal.status : "none"}` }, [
          el("h3", { text: "Your private dealbreakers" }),
          el("p", { text: dealText }),
          el("p", { class: "small", text: "Checked by code on this page. The AI never saw them." }),
        ]),
      ]),
      el("p", { class: "small", text: `Based only on the two public profiles. Both wingmen ran in your browser, and ${profile.name}'s wingman is their published instructions, not ${profile.name}. No score, no promises.` }),
    ]);
  }

  static yesPanel(profile) {
    const page = App.page;
    const yes = page.yesState(profile);
    const name = PageUi.firstName(profile);
    const parts = [];
    if (yes.mutual) {
      parts.push(el("p", { class: "mutual", text: `It's mutual. You and ${name} both want to meet.` }));
      parts.push(el("button", { type: "button", class: "primary", "data-keep": "to-plan", text: "Plan the first date", onclick: () => PageUi.show("plan", true) }));
    } else if (yes.you && WingmanPage.isDemo(profile)) {
      parts.push(el("p", { text: `You said yes. ${name} is made up, so the demo answers for them.` }));
      parts.push(el("button", { type: "button", class: "primary", "data-keep": "demo-yes", text: `See if ${name} says yes`, onclick: () => PageUi.sayYes(profile, "match") }));
    } else if (yes.you) {
      parts.push(el("p", { text: `You said yes. ${name} is told nothing unless they say yes too.` }));
      parts.push(el("button", { type: "button", class: "quiet", "data-keep": "mutual", text: "Check whether it's mutual", onclick: () => PageUi.checkMutual(profile) }));
    } else {
      parts.push(el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", "data-keep": "yes", text: `Yes, I'd meet ${name}`, onclick: () => PageUi.sayYes(profile, "you") }),
        el("button", { type: "button", class: "quiet", text: "Not for me", onclick: () => PageUi.show("people", true) }),
      ]));
      parts.push(el("p", { class: "small", text: `They never hear about a no, and hear about a yes only if they say yes too.${WingmanPage.isDemo(profile) ? "" : " Our server can see a one-sided yes to a real person."}` }));
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.yes || "" }));
    return el("div", { class: "yes-panel", id: "yes" }, parts);
  }

  static async sayYes(profile, as) {
    const result = await App.page.sayYes(profile.id, as);
    PageUi.say("yes", result.ok ? "" : result.reason);
    if (App.page.yesState(profile).mutual) {
      PageUi.show("plan", true);
    }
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
        el("h3", { text: `Can I go and meet ${profile.name}'s wingman?` }),
        el("p", { class: "host" }, [el("span", { text: outside ? "Hosted on another site" : "Hosted in the square" }), el("code", { text: host })]),
        el("p", { text: outside
          ? `Their profile is hosted on another site: ${host}. If you allow it, this page fetches the profile from there, runs the catfish check on it, and then their wingman answers your wingman's questions, all in your browser.`
          : `Their profile is in the square at ${host}. If you allow it, this page loads their wingman from there and it answers your wingman's questions, all in your browser.` }),
        el("p", { class: "small", text: "Your wingman's questions include a one-sentence introduction from your profile. Your dealbreakers are not sent anywhere." }),
        el("p", { class: "small", text: PageUi.aiNote() }),
        el("div", { class: "row" }, [
          el("button", { type: "button", class: "primary", id: "permission-allow", text: "Allow this date", onclick: () => finish(true) }),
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
      // Start on the title, which no key can press, and never take the keyboard from the chat.
      if (!document.activeElement?.closest("#agent-app")) {
        const title = card.querySelector("h3");
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
      card.scrollIntoView({ block: "center" });
    });
  }

  /** Who reads the words of a date, for the AI in use now. */
  static aiNote() {
    return globalThis.__nsweb?.engine?.publisherFundedLLM === false
      ? "Your profile, theirs, and the questions and answers go to the AI provider whose key you added."
      : "Your profile, theirs, and the questions and answers go to Cloudflare Workers AI, the free AI this site pays for.";
  }

  /** Show one step of a date, and keep it on screen for a moment before the next. */
  static pace(milliseconds, step) {
    PageUi.queue = PageUi.queue.then(() => {
      step();
      return milliseconds ? wait(milliseconds) : null;
    });
  }

  static async goOnDate(profile) {
    if (PageUi.busy) {
      return;
    }
    PageUi.busy = true;
    PageUi.live = { phase: "", request: "", answer: "" };
    PageUi.last = null;
    PageUi.stage = "";
    PageUi.queue = Promise.resolve();
    PageUi.render();
    let outcome;
    try {
      outcome = await DateNight.run(profile, {
        askPermission: PageUi.askPermission,
        makeEngine: async () => {
          const engine = await DateNight.makeEngine();
          Activity.attach(engine.trace, "date");
          return engine;
        },
        onExchange: (words) => PageUi.pace(words.answer ? PACE.words : PACE.request, () => {
          Object.assign(PageUi.live, words);
          PageUi.showLive(profile, true);
        }),
        onStage: (text, phase) => {
          if (phase === "check") {
            Activity.note("Catfish check on their public files", "check");
          }
          PageUi.pace(PACE[phase] || 0, () => {
            PageUi.stage = text;
            PageUi.live.phase = phase;
            PageUi.showLive(profile);
          });
        },
      });
    } catch (error) {
      outcome = { status: "no_date", reason: DateNight.friendly(error) };
    }
    await PageUi.queue;
    if (outcome.status === "flagged") {
      Activity.note(outcome.where === "answer" ? "Catfish check withheld their answer" : "Catfish check stopped the date", "stop");
    } else if (outcome.status === "done") {
      Activity.note("Dealbreakers compared on this page, out of the AI's sight", "ok");
    }
    PageUi.busy = false;
    PageUi.stage = "";
    PageUi.last = { url: profile.url, outcome: outcome };
    PageUi.render();
    if (PageUi.current === "date" && outcome.status === "done") {
      globalThis.scrollTo?.({ top: 0, behavior: "smooth" });
    }
    if (outcome.noModel) {
      Drawer.openSettings();
    }
  }

  // ------------------------------------------------------------ sharing and the plan

  static renderPlan() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (!profile || !page.yesState(profile).mutual) {
      PageUi.mount("plan", [el("div", { class: "panel" }, [
        el("h2", { text: "Nothing to plan yet" }),
        el("p", { text: "When you and someone else both say yes, your wingman asks a café's agent for a table that suits you both." }),
        el("button", { type: "button", class: "primary", text: "See people", onclick: () => PageUi.show("people", true) }),
      ])]);
      return;
    }
    const demo = WingmanPage.isDemo(profile);
    const name = PageUi.firstName(profile);
    const shared = page.sharedWith(profile);
    const plan = page.planWith(profile);
    const contact = el("div", { class: "contact" });
    const parts = [];

    if (plan?.status === "booked") {
      PageUi.mount("plan", [PageUi.planCard(profile, plan), contact]);
      return;
    }
    if (!plan) {
      parts.push(el("p", { class: "said", text: `It's mutual. You and ${name} both want to meet.` }));
    }
    if (!shared.you) {
      if (PageUi.sharing.key !== profile.url) {
        PageUi.sharing = { key: profile.url, form: PageUi.shareForm(profile, "you") };
      }
      parts.push(PageUi.sharing.form);
    } else if (!shared.match) {
      parts.push(el("p", { class: "tick", text: "You shared your free times, budget and area." }), el("p", { text: `Waiting for ${name} to share theirs.` }));
    } else if (!plan) {
      const times = page.candidates(profile).sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from));
      if (times.length) {
        const working = PageUi.awaiting === "plan" && (PageUi.turn || PageUi.contact.phase === "wait");
        parts.push(el("div", { class: "panel" }, [
          el("h2", { text: "When suits you?" }),
          el("p", { text: `You and ${name} are both free then.${demo ? ` ${name}'s times are preset, because they are made up.` : ""} Pick one and your wingman asks the café.` }),
          el("div", { class: "times" }, times.map((time, index) => el("button", { type: "button", class: "quiet time", id: index === 0 ? "plan-date" : null, "data-keep": `plan-${time.slot}`, disabled: working || PageUi.turn, onclick: () => PageUi.askPlan(profile, time) }, [el("strong", { text: PageUi.day(time.date) }), el("span", { text: `${time.from} to ${time.to}` })]))),
        ]));
        parts.push(contact);
      } else {
        parts.push(el("p", { class: "warn", text: "You two have no free time in common. Cancel and share different times." }));
        parts.push(el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(profile.id)) }));
      }
    }
    if (plan) {
      parts.push(PageUi.planCard(profile, plan), contact);
    }
    // A real match shares, plans, approves and books in their own browser.
    if (shared.you && !demo) {
      parts.push(el("button", { type: "button", class: "quiet", "data-keep": "check", text: `Check for news from ${name}`, onclick: () => PageUi.showResult(App.page.refreshMatch(profile.id)) }));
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
        { art: Art.you(App.page.state.me.fields.name), name: "You" },
        { art: Art.mine(), name: venue ? "Your planner" : "Your wingman" },
        venue || !profile ? { art: Art.cafe(), name: "Café's agent" } : { art: Art.of(profile), name: `${PageUi.firstName(profile)}'s wingman` },
      ], links, text),
      el("p", { class: "said", text: text }),
    ];
  }

  /** Draw the line to the café in the plan, and the same line at the top of the chat. */
  static renderContact() {
    const { phase, venue } = PageUi.contact;
    if (typeof window !== "undefined") {
      for (const spot of document.querySelectorAll("#plan .contact")) {
        spot.replaceChildren(...(venue && phase !== "idle" ? PageUi.contactLine() : []));
      }
    }
    // A card that waits for an answer needs the room on a phone.
    PageUi.mount("drawer-line", ["idle", "wait", "window"].includes(phase) ? [] : PageUi.contactLine());
    PageUi.renderNext();
    PageUi.renderNow();
  }

  /** When the plan or the booking the visitor asked for is there, show it. */
  static renderNext() {
    const profile = App.page.selectedProfile();
    const status = profile ? App.page.planWith(profile)?.status : "";
    const ready = (PageUi.awaiting === "plan" && status === "proposed") || (PageUi.awaiting === "booking" && status === "booked");
    if (ready && !PageUi.turn) {
      PageUi.showPlan();
    }
  }

  /** The chat is done. When it recorded no booking, say on the plan what the visitor can do. */
  static endBooking() {
    const profile = App.page.selectedProfile();
    if (PageUi.awaiting === "booking" && profile && App.page.planWith(profile)?.status === "proposed") {
      PageUi.notice.plan = "No booking was recorded for this plan. Press “Book it” to try again, or cancel and pick another time.";
      PageUi.showPlan();
    }
  }

  static showPlan() {
    PageUi.awaiting = "";
    Drawer.tuck();
    PageUi.show("plan", true);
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
      el("h2", { text: "When could you go?" }),
      el("p", { class: "small", text: "Only what you tick here is shared with the other person's wingman, and only for this plan. It is deleted when the date is booked or cancelled, or after about seven days for a real match. The planner's AI model sees the times you share in common, the lower budget and both areas." }),
      el("fieldset", {}, [el("legend", { text: "When you're free" }), times]),
      el("div", { class: "pairs" }, [
        el("label", {}, [el("span", { text: "Budget per person (€)" }), budget]),
        el("label", {}, [el("span", { text: "Area" }), area]),
      ]),
      el("button", { type: "submit", class: "primary", text: "Share these" }),
    ]);
  }

  static async share(event, profile, role) {
    event.preventDefault();
    const data = new FormData(event.target);
    let result = await App.page.share(profile.id, { times: data.getAll("times"), budget: data.get("budget"), area: data.get("area") }, role);
    if (result.ok) {
      PageUi.sharing = { key: "", form: null };
      if (WingmanPage.isDemo(profile)) {
        result = await App.page.share(profile.id, WingmanPage.demoShared(profile), "match");
      }
    }
    PageUi.say("plan", result.ok ? "" : result.reason);
  }

  static async sendToChat(text) {
    if (!(await PageUi.tell(text))) {
      PageUi.say("plan", "Your wingman isn't connected. Try again in a moment.");
    }
  }

  // The visitor's own message must not carry another person's words, so it has one word of
  // their name at most.
  static askPlan(profile, time) {
    PageUi.awaiting = "plan";
    PageUi.contact = { phase: "idle", venue: true };
    PageUi.sendToChat(`Plan my first date with ${profile.name.split(" ")[0]} (profile id ${profile.id}). We are both free on ${time.label}, ${time.date}, between ${time.from} and ${time.to} (slot ${time.slot}). Ask the café what is free then for two and what it costs, then propose a plan.`);
  }

  /**
   * One press approves the plan and starts the booking. A real match must have approved on
   * their own device first: claimBooking() checks that with the square.
   */
  static async book(profile) {
    if (PageUi.booking) {
      return;
    }
    PageUi.booking = true;
    try {
      const { approved } = App.page.planWith(profile);
      if ((approved.you && approved.match) || await PageUi.approve(profile)) {
        await PageUi.askBooking(profile);
      }
    } finally {
      PageUi.booking = false;
    }
  }

  static async askBooking(profile) {
    // They may have changed, cancelled or booked it, or be booking it right now.
    const claim = await App.page.claimBooking(profile.id);
    if (!claim.ok) {
      PageUi.say("plan", claim.reason);
      return;
    }
    PageUi.say("plan", "");
    const plan = App.page.planWith(profile);
    PageUi.awaiting = "booking";
    await PageUi.sendToChat(`Book the plan with ${profile.name.split(" ")[0]} (profile id ${profile.id}): a table for two at ${plan.venueName} on ${plan.date} at ${plan.time}. Then record the café's booking reference.`);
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

  static planCard(profile, plan) {
    const page = App.page;
    const demo = WingmanPage.isDemo(profile);
    const name = PageUi.firstName(profile);
    const booked = plan.status === "booked";
    const parts = [
      el("div", { class: "ticket-people", "aria-hidden": "true" }, [Art.mine(), Art.of(profile), Art.cafe()]),
      el("p", { class: "label", text: booked ? `Your first date with ${name} is booked` : `First date with ${name}` }),
      el("h2", { class: "when", text: PageUi.day(plan.date) }),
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
        parts.push(el("p", { class: "gone", text: `${name} has deleted their profile since. That doesn't cancel the table.` }));
      }
    } else {
      const { approved } = plan;
      if (approved.you || approved.match) {
        parts.push(el("p", { class: "tick", text: PageUi.approvalText(profile, approved) }));
      }
      if (demo || approved.match) {
        parts.push(el("button", { type: "button", class: "primary", id: "book-date", "data-keep": "book", disabled: PageUi.turn, text: "Book it", onclick: () => PageUi.book(profile) }));
        const both = demo && !approved.you ? `Both people must approve. This button approves for you, and ${name} is made up, so the demo approves for them. ` : approved.you ? "" : "This approves the plan for you. ";
        parts.push(el("p", { class: "small", text: `${both}Nothing is booked until you confirm in the café's own window.` }));
      } else if (!approved.you) {
        parts.push(el("button", { type: "button", class: "primary", "data-keep": "approve", text: "Looks good to me", onclick: () => PageUi.approve(profile) }));
        parts.push(el("p", { class: "small", text: PageUi.approvalText(profile, approved) }));
      }
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
    parts.push(el("div", { class: "row" }, [
      el("button", { type: "button", class: "quiet", text: "Share with a friend", onclick: () => PageUi.shareWithFriend(profile) }),
      booked ? null : el("button", { type: "button", class: "linklike", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(page.cancelPlan(profile.id)) }),
    ]));
    parts.push(el("p", { class: "small", text: "Checked by code: a public venue in its opening hours, a time you both chose, within both budgets, and no surnames, phone numbers or home addresses exchanged. This does not verify who anyone is and does not make a date safe." }));
    return el("div", { class: `ticket${booked ? " booked" : ""}` }, parts);
  }

  /** Approve for the visitor. In the demo, the made-up match then approves too, and the page says so. */
  static async approve(profile) {
    let result = await App.page.approvePlan(profile.id, "you");
    if (result.ok && WingmanPage.isDemo(profile)) {
      result = await App.page.approvePlan(profile.id, "match");
    }
    PageUi.say("plan", result.ok ? "" : result.reason);
    return result.ok;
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
