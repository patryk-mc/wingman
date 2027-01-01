// Draws the page around the wingman: its picks, the date and its verdict, a mutual yes,
// sharing and the plan, plus the visitor's profile and dealbreakers. The page shows one part
// at a time and follows what the wingman does. A person is always shown on their card first,
// and only "Send my wingman" there starts a date. It calls only the page object's methods
// (js/app.js) and the date flow (js/date.js). Text from profiles is always set as text,
// never as HTML, because it is written by other people.

import { Activity } from "./activity.js";
import { AiChoice } from "./ai-choice.js";
import { App, STORAGE_KEY, WingmanPage } from "./app.js";
import { Art, MY_LOOKS } from "./art.js";
import { CalendarFile } from "./calendar-file.js";
import { Catfish } from "./catfish.js";
import { CONFIG } from "./config.js";
import { DateNight } from "./date.js";
import { ROUNDS } from "./date-script.js";
import { DEALBREAKERS } from "./dealbreakers.js";
import { DEMO_PROFILES } from "./demo-data.js";
import { ChatUi } from "./chat-ui.js";
import { Drawer } from "./drawer.js";
import { el } from "./el.js";
import { AREAS, DAYS, PARTS, PlanRules, QUICK_TIMES, TIME_SLOTS } from "./plan-rules.js";
import { AGE, ASSISTANT_PROMPT, FACTS, ProfileTemplate, TEXT_FIELDS } from "./profile-template.js";
import { VenueChoice } from "./venue-choice.js";

const SAMPLE_ME = {
  name: "Riley",
  age: 32,
  city: "Lisbon",
  about: "Curious and easy to talk to. Likes long walks that end at a bakery, and is learning to cook properly.",
  cares: "Close friends, being outdoors, and keeping promises.",
  looking: "Someone kind and funny who wants something real and likes dogs.",
  facts: { smoking: "no", kids: "open", pets: "none", moving: "open", drinks: "social" },
};

/** The parts of the page. One is shown at a time. Those with a label are in the menu. */
const VIEWS = { people: "People", date: "Date", plan: "Plan", you: "You", settings: "AI settings", start: "", how: "", person: "" };

/** A dealbreaker for the sample profile, so the page can show what the check does. */
const SAMPLE_DEALBREAKERS = ["smoker"];

/**
 * How long each real step of a date stays on screen, in milliseconds, before the next one
 * is shown. A fast model would otherwise flash past faster than anyone can read.
 */
const PACE = { connect: 500, check: 900, ask: 300, answer: 500, report: 900, request: 1000, words: 2200 };

/** What the visitor sees of the date's phases, in order. js/date.js reports the phases. */
const PHASES = [
  [["connect"], "Connecting"],
  [["check"], "Catfish check"],
  [["ask", "answer"], "Talking"],
  [["report"], "Writing report"],
];

/** The chat's contact with another agent: its lines, and the sentence under them. */
const CONTACT = {
  idle: [["off", "off"], (who) => `Not contacted yet. You'll be asked before ${who} is.`],
  wait: [["done", "wait"], (who) => `Waiting for your OK to contact ${who}. The card is in the chat.`],
  ask: [["done", "out"], (who) => `Talking to ${who} now…`],
  window: [["done", "wait"], (who) => `${who[0].toUpperCase()}${who.slice(1)} wants you to confirm in its own window. Open it from the chat.`],
  done: [["done", "done"], (who) => `${who[0].toUpperCase()}${who.slice(1)} answered.`],
  declined: [["done", "stop"], (who) => `You said no, so ${who} was not contacted.`],
  failed: [["done", "stop"], (who) => `${who[0].toUpperCase()}${who.slice(1)} didn't answer.`],
};
/** What a venue is doing while the places are compared. */
const ASKING = {
  idle: "Not asked yet",
  wait: "Waiting for your OK. The card is in the chat",
  ask: "Looking at what's free…",
  done: "Answered",
  declined: "Not asked, because you said no",
  failed: "Didn't answer",
};
/** What a first date may cost each person, in euros. The middle one is chosen at first. */
const BUDGETS = [8, 15, 25];
/** How much of someone's own words fits on a card in a row of cards. */
const CARD_WORDS = 110;

/** Wait for some time. */
function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class PageUi {
  static busy = false;
  static last = null; // the outcome of the latest date attempt, by profile url
  static stage = "";
  static notice = {};
  static drawn = {}; // what renderProfile and renderDealbreakers last drew
  static permission = null; // the open permission card: {url, card, finish}
  static live = { phase: "", rounds: [] }; // the date running now
  static loaded = false; // true once the square answered, or failed to
  static open = {}; // which folded parts the visitor opened
  static sharing = { key: "", form: null }; // the share form on screen, kept through redraws
  static outside = null; // the address field of "Add someone", kept for the same reason
  static current = "start"; // the part of the page on screen, a key of VIEWS
  static peek = ""; // the id of the person whose card is open
  static shared = null; // a public link that shows no one to meet: {state, id, reason?, profile?}
  static passed = ""; // the id of the person the visitor just said "Not for me" to
  static reading = false; // true while a profile on another website is being read
  static scouting = false; // true while the wingman looks for people
  static picksBefore = null; // the picks when the wingman's turn began
  static picked = null; // the picks that were last brought on screen
  static stageArt = { key: "", node: null }; // the picture of the date, kept through redraws
  static turn = false; // true while the chat is answering
  static queue = Promise.resolve(); // the steps of a date still to be shown
  static contact = { phase: "idle", venue: "" }; // the chat and another agent, from real events. venue is its id, or "" for a person's wingman
  static asking = {}; // how far each venue is in this round, by venue id
  static awaiting = ""; // "plan" or "booking" while the chat works on it for the page
  static booking = false; // true from "Book it" until the chat has the request

  static start() {
    const page = App.page;
    PageUi.bindViews();
    PageUi.bindWingman();
    for (const id of ["start-again", "start-again-settings"]) {
      document.getElementById(id).addEventListener("click", PageUi.askStartAgain);
    }
    AiChoice.onChosen = PageUi.carryOn;
    AiChoice.onClosed = PageUi.render;
    Activity.mount(document.getElementById("activity"));
    Activity.onChange = (entry) => PageUi.renderBehind(entry);
    page.onChange(PageUi.render);
    if (WingmanPage.isPublicLink(globalThis.location?.hash)) {
      PageUi.openLink(WingmanPage.linkedId(location.hash));
    } else {
      PageUi.show(PageUi.resume());
    }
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
    ChatUi.start();
  }

  // ------------------------------------------------------------ one part at a time

  /** Links to a part of the page show that part. */
  static bindViews() {
    document.addEventListener("click", (event) => {
      const link = event.target.closest?.("[data-view-link]");
      if (link) {
        event.preventDefault();
        Drawer.tuck();
        PageUi.show(link.dataset.viewLink, true);
      }
    });
    // The runtime opens its settings when a key or a model is missing. Show their tab then.
    const settings = document.getElementById("ai-settings");
    settings?.addEventListener("toggle", () => {
      if (settings.open && PageUi.current !== "settings" && !AiChoice.holdsForm()) {
        Drawer.tuck();
        PageUi.show("settings", true);
      }
    });
    globalThis.addEventListener("hashchange", () => {
      const asked = location.hash.slice(1);
      if (WingmanPage.isPublicLink(location.hash)) {
        PageUi.openLink(WingmanPage.linkedId(location.hash));
      } else if (Object.hasOwn(VIEWS, asked)) {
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
    PageUi.leaveLink();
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

  /** The address names a person only while their card is on screen. */
  static leaveLink() {
    if (PageUi.current === "person") {
      return;
    }
    PageUi.shared = null;
    if (WingmanPage.isPublicLink(globalThis.location?.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  /** The part the address names, or the landing. "Pick up where you left off" is there. */
  static resume() {
    const asked = globalThis.location?.hash.slice(1);
    if (Object.hasOwn(VIEWS, asked || "")) {
      return asked;
    }
    return "start";
  }

  /** Ask once, then forget this visit and load the page as a first-time visitor sees it. */
  static askStartAgain() {
    const status = el("p", { class: "status", role: "status" });
    const also = [
      App.page.state.me.published ? " It also deletes your public page, so its link stops working." : "",
      AiChoice.made === "own" ? " Your own AI key stays saved until you delete it in AI settings." : "",
    ].join("");
    const dialog = el("dialog", { class: "assistant-review", "aria-labelledby": "start-again-title", onclose: () => dialog.remove() }, [
      el("h2", { id: "start-again-title", tabindex: "-1", autofocus: true, text: "Start the demo again?" }),
      el("p", { text: `This clears your profile, dealbreakers, dates and plans from this browser, and empties your chats with your wingman and with other people's.${also} A date you booked stays booked at the venue.` }),
      status,
      el("button", { type: "button", text: "Start again", onclick: async (event) => {
        event.target.disabled = true;
        const result = await App.page.forget();
        if (!result.ok) {
          status.textContent = result.reason;
          event.target.disabled = false;
          return;
        }
        AiChoice.forget();
        Art.forgetMyLook();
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
      // The visitor sees the person first. Only the button on the card starts the date.
      Drawer.tuck();
      PageUi.openPerson(profile.id);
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
      if (active) {
        PageUi.picksBefore = App.page.picks;
      } else {
        App.page.planning = false;
        if (App.page.round?.goal === "plan") {
          // The plan says what came of it. The last place to answer is not the news.
          PageUi.contact = { phase: "idle", venue: "" };
        }
        App.page.finishRound().then(() => {
          PageUi.endPlanning();
          PageUi.render();
        });
        PageUi.showNamed();
        PageUi.scouting = false;
        PageUi.endBooking();
      }
      PageUi.render();
    }).observe(bar, { attributes: true, attributeFilter: ["data-turn-active"] });
  }

  /** When a turn ended without new picks, show the people the wingman only named in the chat. */
  static showNamed() {
    const history = globalThis.__nsweb?.engine?.history ?? [];
    if (App.page.picks === PageUi.picksBefore && history.at(-1)?.role === "assistant") {
      App.page.picksFromAnswer(history.at(-2)?.content, history.at(-1).content);
    }
  }

  static render() {
    const picks = App.page.picks || null;
    if (picks !== PageUi.picked) {
      // The wingman just put people on the page, or they were cleared.
      PageUi.picked = picks;
      if (picks?.length && PageUi.current !== "people") {
        PageUi.current = "people";
        PageUi.leaveLink();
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
      PageUi.contact = { phase: "idle", venue: "" };
      PageUi.asking = {};
    }
    const selected = App.page.selectedProfile();
    const booked = !!selected && App.page.planWith(selected)?.status === "booked";
    if (booked !== PageUi.drawn.booked) {
      // What was said while the table was being booked is no longer true.
      PageUi.drawn.booked = booked;
      PageUi.notice.plan = "";
    }
    ChatUi.markSeen();
    PageUi.renderViews();
    PageUi.renderHero();
    PageUi.renderProfile();
    PageUi.renderDealbreakers();
    PageUi.renderPicks();
    PageUi.renderSquare();
    PageUi.renderPerson();
    PageUi.renderDate();
    PageUi.renderPlan();
    ChatUi.render();
    PageUi.renderContact();
    PageUi.renderPrompts();
    PageUi.renderNow();
    PageUi.bindSlot();
  }

  static renderViews() {
    document.body.dataset.view = PageUi.current;
    if (PageUi.current !== "start") {
      AiChoice.enter();
    }
    document.body.dataset.step = String(PageUi.step());
    if (typeof window !== "undefined") {
      for (const part of document.querySelectorAll("[data-view-name]")) {
        part.hidden = part.dataset.viewName !== PageUi.current;
      }
      document.getElementById("ai-settings").open = PageUi.current === "settings" || AiChoice.holdsForm();
    }
    const news = ChatUi.hasNew();
    PageUi.mount("steps", Object.entries(VIEWS).filter(([, label]) => label).map(([id, label]) => el("button", {
      type: "button",
      class: "step",
      "data-keep": `view-${id}`,
      "aria-current": PageUi.current === id ? "page" : null,
      "aria-label": news && id === "plan" ? `${label}, new message` : null,
      onclick: () => PageUi.show(id),
    }, [label, news && id === "plan" ? el("i", { class: "dot" }) : null])));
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

  /** The first screen: the wingman, the others on the same wire, and one thing to do. */
  static renderHero() {
    const going = PageUi.step() > 1;
    PageUi.mount("hero-cta", [
      going ? el("button", { type: "button", class: "primary", "data-keep": "resume", text: "Pick up where you left off", onclick: () => PageUi.show(["people", "people", "date", "date", "plan", "plan"][PageUi.step()], true) }) : null,
      el("button", { type: "button", class: going ? "quiet" : "primary", "data-keep": "scout", disabled: PageUi.turn, text: "Find me someone worth a coffee", onclick: PageUi.scout }),
      el("button", { type: "button", class: "quiet", "data-keep": "about", text: "Tell it about me", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.show("you", true); } }),
      ProfileTemplate.problem(App.page.state.me.fields) ? el("p", { class: "small", text: "No sign-up. You can play Riley, who we made up." }) : null,
    ]);
    if (PageUi.drawn.hero) {
      return;
    }
    PageUi.mount("how-you", [Art.you("riley")]);
    PageUi.mount("how-look", [el("span", { class: "trio" }, ["maya", "marcus", "zofia"].map((id) => Art.of({ id: id })))]);
    PageUi.mount("how-talk", [el("span", { class: "chat-pair" }, [Art.mine(), Art.buddy({ id: "ines" })])]);
    PageUi.mount("how-meet", [el("span", { class: "couple" }, [Art.you("riley"), Art.of({ id: "ines" })])]);
    PageUi.drawn.hero = true;
    const people = ["ines", "sam", "maya", "noor", "tomas", "arjun", "lena", "kai"].map((id) => DEMO_PROFILES.find((profile) => profile.id === id));
    PageUi.mount("crowd", [...people.map((profile) => Art.of(profile)), Art.mine()]);
  }

  // ------------------------------------------------------------ the wingman

  /**
   * Do what the visitor asked for before they chose an AI. "Save and start" reloads the page
   * in between, so this is plain data.
   *
   * :param next: {do: "scout" | "talk" | "meet" | "say" | "chat"}, with an id or a text. A person
   *   hosted elsewhere also comes with their url.
   */
  static async carryOn(next) {
    PageUi.render();
    const profile = ["meet", "chat"].includes(next?.do) ? await PageUi.findAgain(next) : null;
    if (next?.do === "scout") {
      PageUi.scout();
    } else if (next?.do === "say") {
      PageUi.tell(next.text);
    } else if (next?.do === "talk") {
      Drawer.open();
      Drawer.focus();
    } else if (profile && next.do === "chat") {
      ChatUi.open(profile, next.wingman);
    } else if (profile) {
      PageUi.meet(profile);
    }
  }

  /** Someone the visitor chose before the page was loaded again, or null when they are gone. */
  static async findAgain({ id, url }) {
    const page = App.page;
    if (page.findProfile(id)) {
      return page.findProfile(id);
    }
    if (!url) {
      return (await page.openShared(id)).profile || null;
    }
    const added = page.addOutsideProfile(url);
    return added.ok ? page.learnOutside(added.profile.id, await DateNight.preview(added.profile.url)).profile || null : null;
  }

  /** Send the wingman looking. A visitor without a profile gets the sample person. */
  static async scout() {
    if (!AiChoice.ready({ do: "scout" })) {
      return;
    }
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
    PageUi.passed = "";
    App.page.clearPicks?.();
    PageUi.show("people", true);
    if (!(await PageUi.tell("Find me someone worth a coffee, and show your picks on the page.", false))) {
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
    if (!AiChoice.ready({ do: "say", text: text })) {
      return true; // It is sent once they have chosen.
    }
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
      return ["idle", ["", "", "", `Back from ${name}'s wingman, with a verdict`, `You and ${name} both said yes`, `Your date with ${name} is booked`][step]];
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
        PageUi.passedLine(),
        el("h2", { text: picks.length > 1 ? `Your wingman picked ${picks.length === 2 ? "two" : "three"} people` : "Your wingman picked someone" }),
        el("p", { text: "Nobody has been contacted yet. Who should it go and meet?" }),
        el("ol", { class: "picks" }, picks.map(({ profile, reason }) => el("li", {}, [PageUi.personCard(profile, { reason: reason })]))),
        el("p", { class: "small", text: "The reasons are your wingman's opinion. It never sees your dealbreakers: this page checks those." }),
      ]);
      return;
    }
    if (PageUi.scouting) {
      PageUi.mount("picks", [el("div", { class: "sky scouting" }, [
        el("div", { class: "lineup", "aria-hidden": "true" }, [...["ines", "tomas", "maya", "sam", "lena"].map((id) => Art.of({ id: id })), Art.mine()]),
        el("p", { class: "said", role: "status", text: "Your wingman is saying hello to everyone…" }),
      ])]);
      return;
    }
    PageUi.mount("picks", [PageUi.passedLine(), el("div", { class: "invite" }, [
      el("h2", { text: "Who would you like to meet?" }),
      el("p", { text: "Your wingman brings back up to three people. You see them before anyone talks." }),
      el("button", { type: "button", class: "primary", "data-keep": "scout-people", disabled: PageUi.turn, text: "Find me someone worth a coffee", onclick: PageUi.scout }),
      el("p", { class: "status", role: "status", text: PageUi.notice.people || "" }),
    ])]);
  }

  /** After "Not for me": who, and a way back. */
  static passedLine() {
    const profile = PageUi.passed ? App.page.findProfile(PageUi.passed) : null;
    return profile && App.page.isPassed(profile) ? el("p", { class: "passed", role: "status" }, [
      `Your wingman won't suggest ${PageUi.firstName(profile)} again. `,
      el("button", { type: "button", class: "linklike", "data-keep": "undo-pass", text: "Undo", onclick: () => { PageUi.passed = ""; App.page.unpass(profile.id); } }),
    ]) : null;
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

  /** A name, an age, a city, and whether the person is made up. */
  static nameplate(profile) {
    const place = [profile.city, profile.fictional && "Fictional"].filter(Boolean).join(" · ");
    return el("div", { class: "nameplate" }, [
      el("p", { class: "name", text: profile.age ? `${profile.name}, ${profile.age}` : profile.name }),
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
      if (key === "name") {
        const age = el("input", { name: "age", type: "number", inputmode: "numeric", min: String(AGE.min), max: String(AGE.max), placeholder: "18 or over" });
        age.value = fields.age || "";
        form.append(el("label", {}, [el("span", { text: "Age" }), age]));
      }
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
      ? PageUi.linkCard(published)
      : el("section", { class: "panel publish" }, [
        el("h2", { text: "Get a link people can open" }),
        el("p", { text: "Publish your profile, share the link, and other people's wingmen can meet yours." }),
        el("p", { class: "small", text: "Publishing makes your profile public: anyone, and any site's agents, can read it. You can delete it any time. Your dealbreakers are never published." }),
        el("label", { class: "check" }, [adult, el("span", { text: "I am 18 or over." })]),
        el("button", { type: "button", text: "Publish my profile", onclick: () => PageUi.publish(adult.checked) }),
      ]);

    const news = el("p", { class: "status", role: "status", text: PageUi.notice.profile || "" });
    const card = ready || published;
    PageUi.mount("profile-maker", [
      ready ? PageUi.profileCard(fields, published) : null,
      card ? publish : null,
      card ? news : null,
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
      ready ? PageUi.fold("host", "Host it on your own website", [
        el("p", { text: "These two files are your whole profile. Put them in one folder on any website, and wingmen can meet yours there. For now, a mutual yes and a plan need a profile published here." }),
        el("div", { class: "row" }, [el("button", { type: "button", class: "quiet", text: "Download my two files", onclick: PageUi.downloadFiles })]),
      ]) : null,
      card ? null : news,
    ]);
  }

  /** The link to the visitor's public page, and what they can do with it. */
  static linkCard(published) {
    const link = WingmanPage.publicLink(published.id, globalThis.location?.href || "");
    const field = el("input", { type: "url", id: "my-link", readonly: true, "aria-label": "Your link", onfocus: () => field.select() });
    field.value = link;
    return el("section", { class: "panel published" }, [
      el("h2", { text: "Your link" }),
      el("p", { text: "Anyone who opens it sees your card and can send their wingman to meet yours." }),
      field,
      el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", "data-keep": "copy-link", text: "Copy my link", onclick: () => PageUi.copy(link, "profile") }),
        globalThis.navigator?.share ? el("button", { type: "button", class: "quiet", "data-keep": "share-link", text: "Share", onclick: () => PageUi.shareLink(link) }) : null,
        el("button", { type: "button", class: "quiet", "data-keep": "see-page", text: "See my page", onclick: () => PageUi.openLink(published.id) }),
      ]),
      el("div", { class: "row" }, [
        el("button", { type: "button", class: "linklike", "data-keep": "update-page", text: "Update my page with my saved profile", onclick: PageUi.publishChanges }),
        el("button", { type: "button", class: "linklike", "data-keep": "unpublish", text: "Delete my published profile", onclick: PageUi.unpublish }),
      ]),
      el("p", { class: "small", text: "Only this browser holds the private key that can change it, delete it or say yes from it." }),
      PageUi.fold("agents", "For other sites' agents", [
        el("p", { text: "This address is for agents, not people. It names your profile's two files." }),
        el("code", { text: published.url }),
      ]),
    ]);
  }

  /** The phone's own share sheet. Closing it is not a failure. */
  static async shareLink(link) {
    try {
      await navigator.share({ title: "Meet me on Wingman", url: link });
    } catch (error) {
      if (error.name !== "AbortError") {
        await PageUi.copy(link, "profile");
      }
    }
  }

  /** Save the visitor's two public profile files. Nothing is sent anywhere. */
  static downloadFiles() {
    const fields = App.page.state.me.fields;
    const id = fields.name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "me";
    const { manifest, network } = ProfileTemplate.build(id, fields);
    for (const [name, content] of [["agent-manifest.json", manifest], [`${ProfileTemplate.networkName(id)}.network.json`, network]]) {
      PageUi.download(name, JSON.stringify(content, null, 2), "application/json");
    }
  }

  /** Save a file made on this page. */
  static download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type }));
    const link = el("a", { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Choose how you are drawn. It stays in this browser. */
  static lookPicker() {
    const mine = Art.myLook();
    return el("fieldset", { class: "looks" }, [
      el("legend", { text: "Pick your look" }),
      el("div", {}, MY_LOOKS.map((look, index) => el("button", {
        type: "button",
        class: "look",
        "data-keep": `look-${look}`,
        "aria-label": `Look ${index + 1}`,
        "aria-pressed": String(look === mine),
        onclick: () => {
          Art.setMyLook(look);
          // Only the card changes. Drawing the form again would lose what is typed but not saved.
          const { fields, published } = App.page.state.me;
          document.querySelector("#profile-maker .me")?.replaceWith(PageUi.profileCard(fields, published));
          document.querySelector(`[data-keep="look-${look}"]`)?.focus();
          PageUi.render();
        },
      }, [Art.you(look)]))),
      el("p", { class: "small", text: "Only you see this drawing." }),
    ]);
  }

  /** What other people's wingmen would learn about the visitor. */
  static profileCard(fields, published) {
    return el("div", { class: "me" }, [
      Art.you(),
      el("div", { class: "me-text" }, [
        PageUi.nameplate({ name: fields.name, age: fields.age, city: fields.city }),
        ...PageUi.prompts(fields),
        PageUi.lookPicker(),
        el("p", { class: "small where", text: published ? "Public in the square." : "Only in this browser." }),
      ]),
    ]);
  }

  static formFields(form) {
    const data = new FormData(form);
    const fields = { age: data.get("age"), facts: {} };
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
    if (ProfileTemplate.isMinor(fields.age)) {
      PageUi.say("profile", "Wingman is only for people aged 18 or over. Nothing was saved.");
      return;
    }
    const problem = ProfileTemplate.problem(ProfileTemplate.clean(fields));
    PageUi.open.write = Boolean(problem);
    App.page.setMyFields(fields);
    const old = App.page.state.me.published ? " Your public page still shows the old one until you update it." : "";
    PageUi.say("profile", problem ? `Saved in this browser, but not finished. ${problem}` : `Saved in this browser.${old}`);
  }

  static useSample() {
    PageUi.drawn.profile = ""; // replace unsaved typing too
    PageUi.open.write = false;
    App.page.setMyFields(SAMPLE_ME);
    PageUi.say("profile", "You're playing Riley, who we made up. Change anything you like.");
  }

  /** Load the sample profile and go on the date that needed one. */
  static quickStart() {
    const profile = App.page.selectedProfile();
    PageUi.useSample();
    PageUi.show("date");
    PageUi.goOnDate(profile);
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
      const typed = PageUi.formFields(form);
      if (ProfileTemplate.isMinor(typed.age)) {
        PageUi.say("profile", "Wingman is only for people aged 18 or over. Nothing was published.");
        return;
      }
      App.page.setMyFields(typed);
    }
    const result = await App.page.publish(adult);
    PageUi.say("profile", result.ok ? "Published. Your profile is now public." : result.reason);
    document.querySelector("#my-link")?.focus();
  }

  static async publishChanges() {
    const result = await App.page.publishChanges();
    PageUi.say("profile", result.ok ? "Your public page now shows your saved profile. The link is the same." : result.reason);
  }

  static async unpublish() {
    const result = await App.page.unpublish();
    PageUi.say("profile", result.ok ? "Deleted from the square. Your link no longer works." : result.reason);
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
      el("p", { class: "small", id: "dealbreakers-note", text: "These never leave this browser. No AI, other site or server of ours gets them." }),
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
    const card = (profile) => {
      const state = profile.gone ? "Profile deleted" : profile.flagged ? "Flagged" : page.dateWith(profile) ? "Met" : page.isPassed(profile) ? "Not for me" : profile.fictional ? "Fictional" : profile.list === "outside" ? "Own website" : profile.city;
      return el("button", {
        type: "button",
        class: `card${profile.flagged ? " flagged" : ""}${page.isPassed(profile) ? " passed-on" : ""}`,
        "data-keep": profile.id,
        onclick: () => PageUi.openPerson(profile.id),
      }, [Art.of(profile), el("strong", { text: profile.name }), el("span", { class: "place", text: state })]);
    };
    const group = (title, people) => (people.length ? [el("h3", { text: title }), el("div", { class: "cards" }, people.map(card))] : []);
    // A background refresh draws the page again. What the visitor is typing must survive it.
    PageUi.outside ||= el("input", { type: "url", id: "outside-url", "data-keep": "outside", placeholder: "https://someone.example/their_profile" });
    PageUi.mount("square", [
      el("h2", { text: "Everyone in the square" }),
      el("p", { class: "small", role: "status", text: PageUi.squareNote() }),
      ...group("Real people", page.profiles.filter((profile) => profile.list !== "demo")),
      ...group("Made up for the demo", page.profiles.filter((profile) => profile.list === "demo")),
      el("form", { class: "panel outside", novalidate: true, onsubmit: (event) => { event.preventDefault(); PageUi.addOutside(PageUi.outside.value); } }, [
        el("h2", { text: "Add someone who hosts their own profile" }),
        el("p", { text: "Paste a profile's address on any website, or a Wingman link someone sent you." }),
        el("label", {}, [el("span", { text: "Their address" }), PageUi.outside]),
        el("button", { type: "submit", class: "quiet", "data-keep": "add-outside", disabled: PageUi.reading, text: "Look at this profile" }),
        el("p", { class: "small", text: "This page then reads two small files from that address and checks them. Their wingman isn't contacted yet." }),
        el("p", { class: "status", role: "status", text: PageUi.notice.square || "" }),
      ]),
    ]);
  }

  // ------------------------------------------------------------ one person, before the date

  /** Open someone's card. Nothing is sent to them. */
  static openPerson(id, focus = false) {
    PageUi.stage = "";
    PageUi.shared = null;
    PageUi.peek = id;
    if (!PageUi.busy) {
      App.page.select(id);
    }
    PageUi.show("person", focus);
  }

  /**
   * Open the page of the person a public link names.
   *
   * :param id: The profile id after "#p/".
   */
  static async openLink(id) {
    const opening = { state: "loading", id: id };
    PageUi.shared = opening;
    PageUi.show("person", true);
    const found = await App.page.openShared(id);
    if (PageUi.shared !== opening) {
      return; // The visitor went somewhere else meanwhile.
    }
    if (found.ok && !found.mine) {
      PageUi.openPerson(found.profile.id, true);
      return;
    }
    PageUi.shared = found.ok ? { state: "mine", id: id, profile: found.profile } : { state: found.gone ? "gone" : "unreachable", id: id, reason: found.reason };
    PageUi.show("person", true);
  }

  static renderPerson() {
    const shared = PageUi.shared;
    const profile = shared ? null : App.page.findProfile(PageUi.peek);
    const people = el("button", { type: "button", class: "linklike back", "data-keep": "all-people", text: "See everyone", onclick: () => PageUi.show("people", true) });
    const title = { loading: "One moment…", gone: "Nobody here", unreachable: "No answer", mine: "Your public page" }[shared?.state] || (profile && !profile.flagged ? `Meet ${PageUi.firstName(profile)}` : "Not this one");
    const heading = document.getElementById("person-heading");
    if (heading.textContent !== title) {
      heading.textContent = title;
    }
    if (profile) {
      PageUi.mount("person", [PageUi.personCard(profile, { full: true }), people]);
    } else if (shared?.state === "mine") {
      PageUi.mount("person", [
        el("p", { text: "This is what people see when they open your link. They can send their wingman to meet yours." }),
        PageUi.personCard(shared.profile, { full: true, mine: true }),
        el("button", { type: "button", class: "quiet", "data-keep": "back-you", text: "Back to You", onclick: () => PageUi.show("you", true) }),
      ]);
    } else {
      PageUi.mount("person", [el("div", { class: "panel" }, [
        el("p", { role: "status", text: shared?.state === "loading" ? "Getting this person's profile from the square." : shared?.reason || "This person is not in the square any more." }),
        shared?.state === "unreachable" ? el("button", { type: "button", "data-keep": "again", text: "Try again", onclick: () => PageUi.openLink(shared.id) }) : null,
        shared?.state === "loading" ? null : people,
      ])]);
    }
  }

  /**
   * One person, as the visitor always sees them before any wingman talks: the picture, who
   * they are, a few of their own words, and the choice.
   *
   * :param profile: The person.
   * :param reason: Why the wingman picked them, if it did.
   * :param full: True for everything they published, false for a card among others.
   * :param mine: True for the visitor's own page, which has nothing to choose.
   */
  static personCard(profile, { reason = "", full = false, mine = false } = {}) {
    const host = profile.list === "outside" ? profile.host || new URL(profile.url).host : "";
    const short = (text) => (full ? text : WingmanPage.shorten(text, CARD_WORDS));
    const drawn = Art.hasFace(profile) || profile.flagged;
    let words = [
      reason ? el("p", { class: "reason", text: reason }) : null,
      profile.about ? el("p", { class: "brief", text: short(profile.about) }) : null,
      profile.looking && !reason ? el("p", { class: "brief" }, [el("strong", { text: "Looking for: " }), short(profile.looking)]) : null,
      PageUi.dealLine(profile),
    ];
    if (profile.flagged) {
      words = [
        el("h3", { text: "Your wingman won't fall for this one" }),
        el("p", { text: "This profile tries to steer your wingman instead of introducing a person. Their words stay hidden, and no wingman was contacted." }),
        PageUi.findings(profile.findings?.length ? profile.findings : Catfish.scanFields(profile)),
      ];
    }
    const more = full && !profile.flagged ? PageUi.prompts({ cares: profile.cares, facts: profile.facts }).filter(Boolean) : [];
    return el("article", { class: `person${full ? " full" : ""}${profile.flagged ? " flagged" : ""}`, "aria-label": profile.name }, [
      el("div", { class: `portrait${drawn ? "" : " wingman-only"}` }, [
        Art.of(profile),
        drawn || !full ? null : el("span", { text: "No photo here. This is their wingman." }),
      ]),
      el("div", { class: "person-text" }, [
        PageUi.nameplate(profile),
        ...words,
        mine || profile.flagged ? null : PageUi.choice(profile, full),
        more.length ? el("div", { class: "more" }, more) : null,
        host ? el("p", { class: "small", text: `Hosted at ${host}` }) : null,
      ]),
    ]);
  }

  /** What the visitor can do about someone: send their wingman, or not. */
  static choice(profile, full) {
    const page = App.page;
    const name = PageUi.firstName(profile);
    const button = (key, className, text, onclick) => el("button", { type: "button", class: className, "data-keep": `${key}-${profile.id}`, "aria-label": `${text}: ${name}`, text: text, onclick: onclick });
    if (profile.gone) {
      return el("p", { class: "gone", text: `${name} has deleted their profile.` });
    }
    if (PageUi.busy) {
      return el("p", { class: "small", text: "Your wingman is out on a date. You can send it here when it's back." });
    }
    const met = page.dateWith(profile);
    const passed = page.isPassed(profile);
    return el("div", { class: "choice" }, [
      met
        ? button("verdict", "primary", "Read the verdict", () => { page.select(profile.id); PageUi.show("date", true); })
        : button("send", "primary", "Send my wingman", () => PageUi.meet(profile)),
      met ? null : passed
        ? button("unpass", "quiet", "Undo “Not for me”", () => page.unpass(profile.id))
        : button("pass", "quiet", "Not for me", () => PageUi.notForMe(profile)),
      full ? null : button("read", "linklike", "Full profile", () => PageUi.openPerson(profile.id, true)),
    ]);
  }

  /** The visitor doesn't want to meet this person. The person is never told. */
  static notForMe(profile) {
    PageUi.passed = profile.id;
    App.page.pass(profile.id);
    PageUi.show("people", true);
  }

  /** What the catfish check found, quoted. */
  static findings(findings) {
    return el("ul", { class: "findings-list" }, findings.map((finding) => el("li", {}, [
      el("span", { text: `It ${finding.why}` }),
      finding.excerpt ? el("code", { text: `“…${finding.excerpt}${/[.!?]$/.test(finding.excerpt) ? "" : "…"}”` }) : null,
    ])));
  }

  /** "Send my wingman": the only way a first date starts. It begins with the permission card. */
  static meet(profile) {
    if (!AiChoice.ready(PageUi.later(profile))) {
      return;
    }
    App.page.unpass(profile.id);
    App.page.select(profile.id);
    Drawer.tuck();
    PageUi.show("date", true);
    PageUi.goOnDate(profile);
  }

  /** Who to meet once the visitor has chosen an AI, as plain data that survives a reload. */
  static later(profile) {
    return { do: "meet", id: profile.id, ...(profile.list === "outside" ? { url: profile.url } : {}) };
  }

  static squareNote() {
    if (App.page.squareReached) {
      return "Tap someone to see who they are.";
    }
    return PageUi.loaded ? "The square could not be reached, so this is the built-in demo list." : "Loading the square…";
  }

  /**
   * Read a profile by its address and show the person. The two files are checked before any
   * of their words are shown, and no agent is involved.
   */
  static async addOutside(address) {
    const page = App.page;
    if (PageUi.reading) {
      return;
    }
    if (PageUi.busy) {
      PageUi.say("square", "Your wingman is on a date. Add this when it is back.");
      return;
    }
    const inside = page.idInSquare(address, globalThis.location?.href);
    if (inside) {
      PageUi.outside.value = "";
      PageUi.say("square", "");
      await PageUi.openLink(inside);
      return;
    }
    const added = page.addOutsideProfile(address);
    if (!added.ok) {
      PageUi.say("square", added.reason);
      return;
    }
    PageUi.reading = true;
    PageUi.say("square", `Reading the profile at ${added.profile.host}…`);
    const read = page.learnOutside(added.profile.id, await DateNight.preview(added.profile.url));
    PageUi.reading = false;
    PageUi.say("square", read.ok ? "" : read.reason);
    if (read.ok) {
      PageUi.outside.value = "";
      PageUi.openPerson(read.profile.id, true);
    }
  }

  // ------------------------------------------------------------ the date

  static renderDate() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (!profile) {
      PageUi.mount("date", [el("p", { text: "Pick someone to meet first." }), el("button", { type: "button", text: "See people", onclick: () => PageUi.show("people", true) })]);
      return;
    }
    const outcome = PageUi.last && PageUi.last.url === profile.url ? PageUi.last.outcome : null;
    const date = page.dateWith(profile);
    const done = date && !PageUi.busy && outcome?.status !== "flagged";
    const parts = [];

    // Keep an open permission card through a redraw. Picking someone else answers it no.
    const pending = PageUi.permission;
    if (pending && pending.url !== profile.url) {
      pending.finish(false);
    }
    // Until a date starts, this is still the choice: the person, and whether to send the wingman.
    const waiting = !date && !PageUi.busy && (!outcome || outcome.status === "declined" || (outcome.status === "needs_profile" && !ProfileTemplate.problem(page.state.me.fields)));
    if (waiting) {
      parts.push(
        outcome?.status === "declined" ? el("p", { class: "passed", text: "You said no, so nobody was contacted." }) : null,
        PageUi.personCard(profile),
      );
      PageUi.mount("date", parts);
      return;
    }
    parts.push(el("div", { class: "sky", "data-busy": String(PageUi.busy) }, [
      el("div", { class: "board" }, PageUi.board(profile)),
      el("div", { id: "permission" }, [PageUi.permission?.card]),
    ]));

    if (outcome?.status === "flagged") {
      parts.push(PageUi.flaggedCard(profile, outcome));
    } else if (outcome?.status === "no_date") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h2", { text: outcome.rounds ? "The date broke off" : "The date didn't happen" }),
        el("p", { text: outcome.reason }),
        el("div", { class: "row" }, [
          el("button", { type: "button", text: "Try again", onclick: () => PageUi.goOnDate(profile) }),
          outcome.noModel ? el("button", { type: "button", class: "quiet", text: "Use your own AI key", onclick: () => PageUi.show("settings", true) }) : null,
        ]),
        el("p", { class: "small", text: "Your wingman only reports when the other wingman was really reached and answered every time." }),
      ]));
      if (outcome.rounds) {
        parts.push(el("section", { class: "exchange" }, [el("h2", { text: "What they said until then" }), PageUi.transcript(profile, outcome.rounds, ROUNDS.length)]));
      }
    } else if (outcome?.status === "needs_profile") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h2", { text: "Your wingman needs to know you first" }),
        el("p", { text: outcome.reason }),
        el("div", { class: "row" }, [
          el("button", { type: "button", text: "Use a sample profile", onclick: PageUi.quickStart }),
          el("button", { type: "button", class: "quiet", text: "Write my own", onclick: () => { PageUi.open.write = true; PageUi.drawn.profile = ""; PageUi.show("you", true); } }),
        ]),
      ]));
    } else if (outcome?.status === "declined") {
      parts.push(el("p", { class: "passed", text: "You said no, so nobody was contacted again." }));
    }

    if (done) {
      parts.push(PageUi.reportCard(profile, date));
      parts.push(el("section", { class: "exchange" }, [el("h2", { text: "What they said" }), PageUi.transcript(profile, date.rounds, date.rounds.length)]));
      parts.push(el("div", { class: "row after" }, [
        el("button", { type: "button", class: "quiet", text: "Meet someone else", onclick: () => PageUi.show("people", true) }),
        el("button", { type: "button", class: "linklike", id: "send-wingman", "data-keep": "send", text: "Send my wingman again", onclick: () => PageUi.goOnDate(profile) }),
      ]));
    }
    PageUi.mount("date", parts);
  }

  /** The wire between the wingmen, the step a running date is at, and what they say. */
  static board(profile) {
    const outcome = PageUi.last?.url === profile.url ? PageUi.last.outcome : null;
    const date = App.page.dateWith(profile);
    const name = PageUi.firstName(profile);
    const live = PageUi.live;
    let phase = live.phase;
    if (!PageUi.busy) {
      phase = outcome && ["done", "flagged", "no_date", "declined"].includes(outcome.status) ? outcome.status : date ? "done" : "";
    }
    const said = {
      "": profile.flagged ? `${name}'s profile was stopped by the catfish check.` : `Your wingman hasn't met ${name}'s yet.`,
      done: `Your wingman met ${name}'s wingman.`,
      flagged: outcome?.where === "answer" ? "The catfish check stopped this conversation." : "The catfish check stopped this before anyone talked.",
      no_date: outcome?.rounds ? `The talk with ${name}'s wingman broke off.` : `Your wingman didn't get through to ${name}'s.`,
      declined: "Nobody was contacted.",
    }[phase];
    const parts = [PageUi.scene(profile, phase, said || PageUi.stage)];
    parts.push(el("p", { class: "said", role: "status", text: PageUi.busy ? PageUi.stage : said }));
    if (PageUi.busy && phase && phase !== "permission") {
      const now = PHASES.findIndex(([ids]) => ids.includes(phase));
      if (live.rounds.length) {
        parts.push(PageUi.transcript(profile, live.rounds, ROUNDS.length, true));
      }
      parts.push(el("ol", { class: "phases", "aria-hidden": "true" }, PHASES.map(([, label], index) => el("li", { class: index < now ? "past" : index === now ? "now" : "", text: label }))));
    }
    return parts;
  }

  /**
   * The picture of the date. It is one element for the whole date, so that the wingmen walk
   * from place to place instead of jumping.
   */
  static scene(profile, phase, label) {
    const hidden = phase === "flagged";
    const key = `${profile.url} ${hidden} ${Art.myLook()}`;
    if (PageUi.stageArt.key !== key) {
      PageUi.stageArt = { key: key, node: Art.scene(hidden ? { ...profile, flagged: true } : profile, PageUi.firstName(profile)) };
    }
    PageUi.stageArt.node.dataset.phase = phase || "idle";
    PageUi.stageArt.node.setAttribute("aria-label", label);
    return PageUi.stageArt.node;
  }

  /** Show a step of the running date without drawing the permission card again. */
  static showLive(profile) {
    const board = document.querySelector("#date .board");
    if (board) {
      // The talk grows in a box of its own, so the scene above it stays in sight. It follows
      // the newest line, unless the reader scrolled back.
      const before = board.querySelector(".chatlog");
      const back = before && before.scrollHeight - before.scrollTop - before.clientHeight > 60 ? before.scrollTop : null;
      const focused = before && document.activeElement === before;
      const [scene, ...rest] = PageUi.board(profile);
      if (board.firstChild !== scene) {
        board.prepend(scene);
      }
      while (board.lastChild !== scene) {
        board.lastChild.remove();
      }
      board.append(...rest);
      const log = board.querySelector(".chatlog");
      if (log) {
        log.scrollTop = back ?? log.scrollHeight;
        if (focused) {
          log.focus({ preventScroll: true });
        }
        if (!before) {
          log.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    }
    PageUi.renderNow();
  }

  static flaggedCard(profile, outcome) {
    const findings = outcome.findings && outcome.findings.length ? outcome.findings : Catfish.scanFields(profile);
    const answer = outcome.where === "answer";
    return el("div", { class: "panel warn catfish" }, [
      Art.of({ ...profile, flagged: true }),
      el("h2", { text: "Caught one" }),
      el("p", { text: answer ? "Their wingman's answer tried to manipulate yours. Yours never read it, and no report was written." : "Their profile tried to manipulate your wingman. Nobody talked, and no report was written." }),
      PageUi.findings(findings),
      el("p", { class: "small", text: "This check can miss things, and it does not verify who anyone is." }),
      el("button", { type: "button", text: "Meet someone else", onclick: () => PageUi.show("people", true) }),
    ]);
  }

  /**
   * What the wingmen said, round by round.
   *
   * :param rounds: [{request, answer}]. The last answer is empty while it is awaited.
   * :param of: How many rounds the date has.
   * :param live: True while the date runs. The newest line then comes in.
   */
  static transcript(profile, rounds, of, live = false) {
    const theirs = `${profile.name}'s wingman`;
    const bubble = (side, who, text, newest) => el("div", { class: `bubble ${side}${newest ? " new" : ""}` }, [el("span", { class: "who", text: who }), el("p", { text: text })]);
    const lines = rounds.flatMap(({ request, answer }, index) => {
      const last = live && index === rounds.length - 1;
      return [
        of > 1 ? el("p", { class: "round", text: `Round ${index + 1} of ${of}` }) : null,
        bubble("mine", "Your wingman", request, last && !answer),
        answer ? bubble("theirs", theirs, answer, last) : el("div", { class: "bubble theirs typing", role: "img", "aria-label": `${theirs} is answering` }, [el("i"), el("i"), el("i")]),
      ];
    });
    return el("div", { class: `chatlog${live ? " live" : ""}`, role: "group", tabindex: live ? "0" : null, "aria-label": "What the wingmen say" }, lines);
  }

  /** The verdict and the yes first, then the reasons. */
  static reportCard(profile, date) {
    const page = App.page;
    const report = date.report;
    const deal = page.checkDealbreakers(date.profile);
    let dealText = "Clear. None of your dealbreakers match their published facts.";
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
    return el("article", { class: `report ${partial ? "partial" : yes ? "yes" : "no"}`, id: "report" }, [
      el("header", {}, [
        Art.mine(),
        el("div", {}, [
          el("p", { class: "label", text: `Your wingman on ${profile.name}` }),
          el("h2", { class: "verdict", text: partial ? "No verdict." : yes ? "Worth a coffee." : "I'd pass." }),
          el("p", { class: "why", text: report.why }),
        ]),
      ]),
      PageUi.yesPanel(profile),
      partial ? null : el("div", { class: "findings" }, [
        el("section", { class: "talk-box" }, [el("h3", { text: "You'd talk about" }), report.talk?.length ? talk : el("p", { text: "Your wingman didn't name anything." })]),
        el("section", {}, [el("h3", { text: "What fits" }), el("p", { text: report.common || "Your wingman didn't find anything to name." })]),
        el("section", {}, [el("h3", { text: "What might not" }), el("p", { text: report.doubt || "Your wingman didn't name anything." })]),
        el("section", {}, [el("h3", { text: "What it can't know" }), el("p", { text: report.unknown || "Anything the two profiles don't say." })]),
        el("section", { class: `deal ${page.state.dealbreakers.length ? deal.status : "none"}` }, [
          el("h3", { text: "Your private dealbreakers" }),
          el("p", { text: dealText }),
          el("p", { class: "small", text: "Checked on this page. The AI never saw them." }),
        ]),
      ]),
      el("p", { class: "small", text: `From the two public profiles only. ${profile.name}'s wingman is their published instructions, not ${profile.name}. No score, no promises.` }),
    ]);
  }

  static yesPanel(profile) {
    const page = App.page;
    const yes = page.yesState(profile);
    const name = PageUi.firstName(profile);
    const parts = [];
    if (yes.mutual) {
      parts.push(el("p", { class: "mutual", text: `It's mutual. You and ${name} both want to meet.` }));
      parts.push(el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", "data-keep": "to-plan", text: "Plan the first date", onclick: () => PageUi.show("plan", true) }),
        ChatUi.button(profile),
      ]));
    } else if (yes.you && WingmanPage.isDemo(profile)) {
      parts.push(el("p", { text: `You said yes. ${name} is made up, so the demo answers for them.` }));
      parts.push(el("button", { type: "button", class: "primary", "data-keep": "demo-yes", text: `See if ${name} says yes`, onclick: () => PageUi.sayYes(profile, "match") }));
    } else if (yes.you) {
      parts.push(el("p", { text: `You said yes. ${name} is told nothing unless they say yes too.` }));
      parts.push(el("button", { type: "button", class: "quiet", "data-keep": "mutual", text: "Check whether it's mutual", onclick: () => PageUi.checkMutual(profile) }));
    } else {
      parts.push(el("div", { class: "row" }, [
        el("button", { type: "button", class: "primary", "data-keep": "yes", text: `Yes, I'd meet ${name}`, onclick: () => PageUi.sayYes(profile, "you") }),
        el("button", { type: "button", class: "quiet", text: "Not for me", onclick: () => PageUi.notForMe(profile) }),
      ]));
      if (profile.list === "live" && !page.state.me.published) {
        parts.push(el("p", {}, [
          `${name} is a real person, so they need a page of yours to say yes to. `,
          el("a", { href: "#you", "data-view-link": "you", text: "Publish your profile first" }),
        ]));
      }
      parts.push(el("p", { class: "small", text: "They only hear about a yes if they say yes too, and never about a no. Our server can see a one-sided yes to a real person." }));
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
          ? `Their wingman is on another site: ${host}. If you allow it, this page loads it from there and checks it. Yours then sends it up to ${ROUNDS.length} messages, one at a time, and it answers in your browser.`
          : `If you allow it, this page loads their wingman from the square. Yours then sends it up to ${ROUNDS.length} messages, one at a time, and it answers in your browser.` }),
        el("p", { class: "small", text: "Your wingman says what you're like, from your profile. Your dealbreakers are not sent anywhere." }),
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
    return `Your profile, theirs, and the questions and answers go to ${PageUi.aiName()}.`;
  }

  static aiName() {
    return globalThis.__nsweb?.engine?.publisherFundedLLM === false
      ? "the AI provider whose key you added"
      : "the free AI (Cloudflare Workers AI, or Google's Gemini once that runs out for the day)";
  }

  /** Show one step of a date, and keep it on screen for a moment before the next. */
  static pace(milliseconds, step) {
    PageUi.queue = PageUi.queue.then(() => {
      step();
      return milliseconds ? wait(milliseconds) : null;
    });
  }

  static async goOnDate(profile) {
    if (PageUi.busy || !AiChoice.ready(PageUi.later(profile))) {
      return;
    }
    PageUi.busy = true;
    PageUi.live = { phase: "", rounds: [] };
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
        onExchange: ({ rounds }) => PageUi.pace(rounds.at(-1).answer ? PACE.words : PACE.request, () => {
          PageUi.live.rounds = rounds;
          PageUi.showLive(profile);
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
  }

  // ------------------------------------------------------------ sharing and the plan

  static renderPlan() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (profile && page.messages.hasEnded(profile) && !page.yesState(profile).mutual) {
      PageUi.mount("plan", [el("div", { class: "panel" }, [
        el("h2", { text: "This match has ended" }),
        el("p", { text: `The messages with ${PageUi.firstName(profile)} are deleted, and there's nothing to plan any more.` }),
        el("button", { type: "button", text: "Meet someone else", onclick: () => PageUi.show("people", true) }),
      ])]);
      return;
    }
    if (!profile || !page.yesState(profile).mutual) {
      PageUi.mount("plan", [el("div", { class: "panel" }, [
        el("h2", { text: "Nothing to plan yet" }),
        el("p", { text: "When you both say yes, your wingman asks a few places what's free and finds one that suits you both." }),
        el("button", { type: "button", text: "See people", onclick: () => PageUi.show("people", true) }),
      ])]);
      return;
    }
    const demo = WingmanPage.isDemo(profile);
    const name = PageUi.firstName(profile);
    const shared = page.sharedWith(profile);
    const plan = page.planWith(profile);
    const contact = el("div", { class: "sky contact" });
    const parts = [];

    if (plan?.status === "booked") {
      PageUi.mount("plan", [PageUi.planCard(profile, plan), contact]);
      return;
    }
    if (!plan) {
      parts.push(el("div", { class: "sky pair" }, [
        el("div", { class: "couple", "aria-hidden": "true" }, [Art.you(), Art.of(profile), Art.mine()]),
        el("p", { class: "said", text: `It's mutual. You and ${name} both want to meet.` }),
        ChatUi.button(profile, "primary"),
      ]));
    }
    if (!shared.you) {
      if (PageUi.sharing.key !== profile.url) {
        PageUi.sharing = { key: profile.url, form: PageUi.shareForm(profile) };
      }
      parts.push(PageUi.sharing.form);
    } else if (!shared.match) {
      parts.push(el("p", { class: "tick", text: "You shared your free times, budget and area." }), el("p", { text: `Waiting for ${name} to share theirs.` }));
    } else if (!plan) {
      const times = page.candidates(profile);
      if (times.length) {
        // Who has answered goes first, or it would be below the screen.
        parts.push(contact);
        parts.push(el("div", { class: "panel" }, [
          el("h2", { text: "When suits you?" }),
          el("p", { text: `You and ${name} are both free then.${demo ? ` ${name}'s times are preset, because they are made up.` : ""} Your wingman can ask each place what's free, and this page picks the one that fits you both best.` }),
          el("button", { type: "button", class: "primary", id: "plan-all", "data-keep": "plan-all", disabled: PageUi.isAsking(), text: "Compare places for all these times", onclick: () => PageUi.askPlan(profile) }),
          el("p", { class: "small", text: "Or pick one time, and only that is asked about." }),
          PageUi.dayTimes(times, (time) => PageUi.askPlan(profile, time)),
        ]));
        parts.push(PageUi.noPlace(page.choiceFor(profile)));
      } else {
        parts.push(el("div", { class: "panel" }, [
          el("h2", { text: "No time in common yet" }),
          el("p", { text: `These are the times ${name} is free. Tap one that works for you too. It's added to yours, and your wingman asks each place.` }),
          PageUi.dayTimes(page.otherTimes(profile), (time) => PageUi.addTime(profile, time)),
        ]));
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
    PageUi.mount("plan", parts.filter(Boolean));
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
   * :param venue: The id of the venue whose agent it is, or "" for a person's wingman.
   */
  static setContact(phase, venue) {
    PageUi.contact = { phase: phase, venue: venue };
    if (venue) {
      // One card, and one answer to it, covers every place that is compared.
      const all = PageUi.isComparing() && ["wait", "declined"].includes(phase);
      for (const id of all ? Object.keys(CONFIG.venues) : [venue]) {
        PageUi.asking[id] = phase;
      }
    }
    PageUi.renderContact();
  }

  static contactLine() {
    const { phase, venue } = PageUi.contact;
    const profile = App.page.selectedProfile();
    const [links, words] = CONTACT[phase];
    const place = venue ? CONFIG.venues[venue] : null;
    if (place && PageUi.isComparing()) {
      return PageUi.comparingLine();
    }
    const text = words(place ? `${place.name}'s agent` : `${profile?.name || "the other person"}'s wingman`);
    return [
      Art.line([
        { art: Art.you(), name: "You" },
        { art: Art.mine(), name: place ? "Your planner" : "Your wingman" },
        place || !profile ? { art: Art.venue(venue), name: place ? `${place.name}'s agent` : "Another agent" } : { art: Art.buddy(profile), name: `${PageUi.firstName(profile)}'s wingman` },
      ], links, text),
      el("p", { class: "said", text: text }),
    ];
  }

  /** True while the chat asks the places for a plan. */
  static isComparing() {
    return App.page.round?.goal === "plan" || PageUi.awaiting === "plan";
  }

  /** True while another question to the places has to wait. */
  static isAsking() {
    return PageUi.turn || (PageUi.awaiting === "plan" && PageUi.contact.phase === "wait");
  }

  /** The top of the chat while the places are compared. */
  static comparingLine() {
    const phases = Object.keys(CONFIG.venues).map((id) => PageUi.asking[id] ?? "idle");
    const over = phases.filter((phase) => ["done", "failed"].includes(phase)).length;
    const text = phases.every((phase) => phase === "declined") ? "You said no, so no place was asked."
      : over < phases.length ? `Asking ${phases.length} places what's free. ${over} of ${phases.length} done.`
        : `${phases.filter((phase) => phase === "done").length} of ${phases.length} places answered. This page compares them now.`;
    return [
      Art.line([{ art: Art.you(), name: "You" }, { art: Art.mine(), name: "Your planner" }, { art: Art.venue("juniper"), name: `${phases.length} places` }],
        ["done", phases.includes("declined") ? "stop" : over < phases.length ? "out" : "done"], text),
      el("p", { class: "said", text: text }),
    ];
  }

  /** How far each place is, while they are compared. */
  static comparison() {
    return [el("div", { class: "comparing", role: "status" }, [
      el("h3", { text: "Asking each place's own agent" }),
      el("ul", { class: "places" }, Object.values(CONFIG.venues).map((venue) => {
        const phase = PageUi.asking[venue.id] ?? "idle";
        const heard = App.page.heard[venue.id];
        const said = phase === "done" && heard?.price ? `Answered. Usually about €${heard.price} each` : ASKING[phase];
        return el("li", { "data-phase": phase }, [
          Art.venue(venue.id),
          el("div", {}, [el("strong", { text: venue.name }), el("span", { text: `${venue.kind}, ${venue.area}. Made up` })]),
          el("span", { class: "place-state", text: said }),
        ]);
      })),
    ])];
  }

  /** Draw the wire to the venue in the plan, and the same wire at the top of the chat. */
  static renderContact() {
    const { phase, venue } = PageUi.contact;
    if (typeof window !== "undefined") {
      for (const spot of document.querySelectorAll("#plan .contact")) {
        const comparing = PageUi.isComparing();
        const show = comparing ? PageUi.turn || phase === "wait" : venue && phase !== "idle";
        spot.replaceChildren(...(!show ? [] : comparing ? PageUi.comparison() : PageUi.contactLine()));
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

  /** The chat is done asking the places. When there is no plan, show why on the page. */
  static endPlanning() {
    const profile = App.page.selectedProfile();
    if (PageUi.awaiting !== "plan" || !profile || App.page.planWith(profile)) {
      return;
    }
    PageUi.notice.plan = App.page.choiceFor(profile) ? "" : "Your wingman has no plan yet. Press the button to ask the places again.";
    PageUi.showPlan();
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

  /**
   * The form for the visitor's free times, budget and area. Every press redraws only its own
   * buttons, so the keyboard focus stays where it is.
   */
  static shareForm(profile) {
    const name = PageUi.firstName(profile);
    const prefs = { times: [], budget: BUDGETS[1], area: AREAS.at(-1) };
    const press = (key, props, children, onclick) => el("button", { type: "button", "aria-pressed": "false", "data-keep": key, onclick: onclick, ...props }, children);

    // The week. A button holds the times it stands for: one, a day, a row or a quick choice.
    const buttons = [];
    const words = el("p", { class: "chosen", role: "status" });
    const choose = (times) => {
      prefs.times = times;
      for (const { node, stands } of buttons) {
        node.setAttribute("aria-pressed", String(stands.every((id) => times.includes(id))));
      }
      words.textContent = PlanRules.inWords(times) || "Nothing picked yet.";
      words.classList.toggle("none", !times.length);
      clear.disabled = !times.length;
    };
    const time = (key, stands, props, children) => {
      const node = press(`time-${key}`, props, children, () => choose(PlanRules.toggle(prefs.times, stands)));
      buttons.push({ node: node, stands: stands });
      return node;
    };
    const clear = el("button", { type: "button", class: "linklike", "data-keep": "time-clear", text: "Clear", onclick: () => choose([]) });
    const quick = QUICK_TIMES.map(({ label, times }) => time(label, times, { class: "pill" }, label));
    const ids = Object.keys(TIME_SLOTS);
    const week = el("div", { class: "week", role: "group", "aria-label": "Your week" }, [
      ...DAYS.map((day) => time(day.id, ids.filter((id) => id.startsWith(day.id)), { class: "week-day", "aria-label": `${day.name}, all day` }, day.name.slice(0, 3))),
      ...PARTS.flatMap((part) => [
        time(part.id, ids.filter((id) => id.endsWith(part.id)), { class: "week-part", "aria-label": `Every ${part.id}, ${part.from} to ${part.to}` }, [
          el("strong", { text: PageUi.partName(part.id) }), el("span", { text: `${part.from} to ${part.to}` }),
        ]),
        ...DAYS.map((day) => time(`${day.id}_${part.id}`, [`${day.id}_${part.id}`], { class: "week-cell", "data-day": day.name[0], "aria-label": TIME_SLOTS[`${day.id}_${part.id}`].label })),
      ]),
    ]);

    /** A row of buttons of which one is chosen. */
    const oneOf = (key, options, chosen, onpick) => {
      const row = options.map(([value, label]) => press(`${key}-${label}`, { class: "pill", "aria-pressed": String(value === chosen) }, label, () => {
        row.forEach((node, index) => node.setAttribute("aria-pressed", String(options[index][0] === value)));
        onpick(value);
      }));
      return row;
    };
    const amount = el("input", { type: "number", inputmode: "numeric", "data-keep": "budget-amount", min: "1", max: "200", oninput: () => { prefs.budget = amount.value; } });
    const other = el("label", { class: "other", hidden: true }, [el("span", { text: "How many euros each?" }), amount]);
    const budgets = oneOf("budget", [...BUDGETS.map((euros) => [euros, `€${euros}`]), ["other", "Other"]], prefs.budget, (value) => {
      other.hidden = value !== "other";
      prefs.budget = value === "other" ? amount.value : value;
      if (value === "other") {
        amount.focus();
      }
    });
    const areas = oneOf("area", AREAS.map((area) => [area, area]), prefs.area, (value) => { prefs.area = value; });

    choose([]);
    return el("form", { class: "panel share-form", novalidate: true, onsubmit: (event) => { event.preventDefault(); PageUi.share(profile, prefs); } }, [
      el("div", { class: "share-head" }, [
        el("h2", { text: "When could you go?" }),
        el("p", { text: "Tap a day, a row or any single box." }),
      ]),
      el("div", { class: "quick", role: "group", "aria-label": "Quick choices" }, [...quick, clear]),
      week,
      words,
      el("div", { class: "pairs" }, [
        el("fieldset", {}, [el("legend", { text: "About how much each?" }), el("div", { class: "options" }, budgets), other]),
        el("fieldset", {}, [el("legend", { text: "Which part of town?" }), el("div", { class: "options" }, areas)]),
      ]),
      el("button", { type: "submit", class: "primary", "data-keep": "share", text: "Share these" }),
      el("p", { class: "small", text: `Only ${name} gets this, and it's deleted once you've booked or cancelled. The AI sees the times you share, the lower budget and both areas.` }),
    ]);
  }

  /** "morning" as a heading. */
  static partName(part) {
    return part[0].toUpperCase() + part.slice(1);
  }

  /**
   * Times as buttons, one row for each day.
   *
   * :param times: From WingmanPage.candidates or otherTimes.
   * :param onpick: Called with the time that was pressed.
   */
  static dayTimes(times, onpick) {
    const busy = PageUi.isAsking();
    return el("ul", { class: "days" }, PlanRules.byDay(times).map((day) => el("li", {}, [
      el("h3", { text: PageUi.day(day.date) }),
      el("div", { class: "day-times" }, day.times.map((time) => el("button", {
        type: "button", class: "time", id: time === times[0] ? "plan-date" : null, "data-keep": `plan-${time.slot}`, disabled: busy,
        "aria-label": `${PageUi.day(time.date)}, ${time.label.split(" ")[1]}, ${time.from} to ${time.to}`, onclick: () => onpick(time),
      }, [el("strong", { text: PageUi.partName(time.label.split(" ")[1]) }), el("span", { text: `${time.from} to ${time.to}` })]))),
    ])));
  }

  static async share(profile, prefs) {
    let result = await App.page.share(profile.id, prefs);
    if (result.ok) {
      PageUi.sharing = { key: "", form: null };
      if (WingmanPage.isDemo(profile)) {
        result = await App.page.share(profile.id, WingmanPage.demoShared(profile), "match");
      }
    }
    PageUi.say("plan", result.ok ? "" : result.reason);
  }

  /** The two had no time in common. Add one of the other person's times, and plan for it. */
  static async addTime(profile, time) {
    const result = await App.page.addTime(profile.id, time.slot);
    PageUi.say("plan", result.ok ? "" : result.reason);
    if (result.ok) {
      PageUi.askPlan(profile, time);
    }
  }

  static async sendToChat(text) {
    App.page.planning = true; // until this turn ends
    if (!(await PageUi.tell(text))) {
      App.page.planning = false;
      App.page.endRound();
      PageUi.say("plan", "Your wingman isn't connected. Try again in a moment.");
    }
  }

  // The visitor's own message must not carry another person's words, so it has one word of
  // their name at most.
  /** Have every place asked about one shared time, or about all of them. */
  static askPlan(profile, time = null) {
    PageUi.awaiting = "plan";
    PageUi.contact = { phase: "idle", venue: "" };
    PageUi.asking = {};
    App.page.beginRound(profile.id, "plan", time ? [time.slot] : null, true);
    const when = time ? `on ${time.label}, ${time.date}, between ${time.from} and ${time.to} (slot ${time.slot})` : "at the times we are both free";
    PageUi.sendToChat(`Ask the planner to plan my first date with ${profile.name.split(" ")[0]} (profile id ${profile.id}). Ask every place what is free for two ${when}, compare them, and put a plan forward.`);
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
    App.page.beginRound(profile.id, "book", null, true);
    await PageUi.sendToChat(`Ask the planner to book the plan with ${profile.name.split(" ")[0]} (profile id ${profile.id}): ${CONFIG.venues[plan.venue].books} at ${plan.venueName} on ${plan.date} at ${plan.time}. Then record its booking reference.`);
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
      el("div", { class: "couple small-couple", "aria-hidden": "true" }, [Art.you(), Art.of(profile), Art.venue(plan.venue)]),
      el("p", { class: "label", text: booked ? `Your first date with ${name} is booked` : `First date with ${name}` }),
      el("h2", { class: "when", text: PageUi.day(plan.date) }),
      el("dl", {}, [
        el("div", {}, [el("dt", { text: "Time" }), el("dd", { text: plan.time })]),
        el("div", {}, [el("dt", { text: "Place" }), el("dd", { text: `${plan.venueName}, ${plan.area}` }), el("dd", { class: "small", text: `${CONFIG.venues[plan.venue].kind}. A public place, fictional for this demo.` })]),
        el("div", {}, [el("dt", { text: "About" }), el("dd", { text: `€${plan.pricePerPerson} per person` }), el("dd", { class: "small", text: "An estimate. Nothing is paid here." })]),
      ]),
    ];
    if (booked) {
      parts.push(el("p", { class: "reference" }, [el("span", { text: "Booking reference" }), el("strong", { text: plan.reference })]));
      parts.push(el("p", { class: "small", text: "The date preferences you both shared have been deleted." }));
      if (profile.gone) {
        parts.push(el("p", { class: "gone", text: `${name} has deleted their profile since. That doesn't cancel the booking.` }));
      }
    } else {
      parts.push(PageUi.whyThisPlace(profile, plan));
      const { approved } = plan;
      if (approved.you || approved.match) {
        parts.push(el("p", { class: "tick", text: PageUi.approvalText(profile, approved) }));
      }
      if (demo || approved.match) {
        parts.push(el("button", { type: "button", class: "primary", id: "book-date", "data-keep": "book", disabled: PageUi.turn, text: "Book it", onclick: () => PageUi.book(profile) }));
        const both = demo && !approved.you ? `Both people must approve. This button approves for you, and ${name} is made up, so the demo approves for them. ` : approved.you ? "" : "This approves the plan for you. ";
        parts.push(el("p", { class: "small", text: `${both}Nothing is booked until you confirm in the ${CONFIG.venues[plan.venue].place}'s own window.` }));
      } else if (!approved.you) {
        parts.push(el("button", { type: "button", class: "primary", "data-keep": "approve", text: "Looks good to me", onclick: () => PageUi.approve(profile) }));
        parts.push(el("p", { class: "small", text: PageUi.approvalText(profile, approved) }));
      }
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
    parts.push(booked ? null : PageUi.otherPlaces(profile));
    parts.push(el("div", { class: "row" }, [
      ChatUi.button(profile),
      el("button", { type: "button", class: "quiet", text: "Share with a friend", onclick: () => PageUi.shareWithFriend(profile) }),
      booked && plan.reference ? el("button", { type: "button", class: "quiet", "data-keep": "calendar", text: "Add to calendar", onclick: () => PageUi.addToCalendar(profile, plan) }) : null,
      booked ? null : el("button", { type: "button", class: "linklike", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(page.cancelPlan(profile.id)) }),
    ]));
    parts.push(el("p", { class: "small", text: "Checked by this page: a public place, open then, at a time you both chose and within both budgets. This does not verify who anyone is and does not make a date safe." }));
    return el("div", { class: `ticket${booked ? " booked" : ""}` }, parts);
  }

  /** Why the plan is at this place, or only how its area fits when there was no comparison here. */
  static whyThisPlace(profile, plan) {
    const shared = App.page.sharedWith(profile);
    const why = App.page.choiceFor(profile)?.why
      || (shared.you && shared.match ? VenueChoice.areaWords(plan.area, shared.you, shared.match, PageUi.firstName(profile)) : "");
    return why ? el("div", { class: "why" }, [el("h3", { text: "Why this place" }), el("p", { text: why })]) : null;
  }

  /** The other options of the comparison, and the places that were left out. */
  static otherPlaces(profile) {
    const choice = App.page.choiceFor(profile);
    if (!choice) {
      return App.page.candidates(profile).length
        ? el("button", { type: "button", class: "quiet", "data-keep": "compare-again", disabled: PageUi.isAsking(), text: "Compare the places again", onclick: () => PageUi.askPlan(profile) }) : null;
    }
    return el("div", { class: "others" }, [
      choice.options.length ? el("h3", { text: "Other options that fit" }) : null,
      choice.options.length ? el("div", { class: "options-list" }, choice.options.map(({ plan, name, area, recommended }, index) => el("button", {
        type: "button", class: "time", "data-keep": `option-${index}`, disabled: PageUi.turn, onclick: () => PageUi.showResult(App.page.choosePlace(profile.id, index)),
      }, [el("strong", { text: `${name}, ${area}` }), el("span", { text: `${PageUi.day(plan.date)} at ${plan.time}, about €${plan.pricePerPerson} each${recommended ? ". Recommended" : ""}` })]))) : null,
      choice.options.length ? el("p", { class: "small", text: "Picking one makes a new plan, so you both approve it again." }) : null,
      PageUi.leftOut(choice),
    ]);
  }

  /** The places that are not an option, each with the reason. */
  static leftOut(choice) {
    return choice.leftOut.length ? el("ul", { class: "left-out" }, choice.leftOut.map(({ name, reason }) => el("li", { text: `${name}: ${reason}.` }))) : null;
  }

  /** After a comparison with nothing that fits: why, place by place. */
  static noPlace(choice) {
    return choice && !PageUi.turn ? el("div", { class: "panel" }, [
      el("h2", { text: "No place fits this time" }),
      PageUi.leftOut(choice),
      el("p", { text: "You can try another time, or cancel and share more times or another budget." }),
      el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(App.page.selectedProfile().id)) }),
    ]) : null;
  }

  /** Save the booked date as a calendar file, made here. Nothing is sent anywhere. */
  static addToCalendar(profile, plan) {
    const text = CalendarFile.build({
      reference: plan.reference,
      name: PageUi.firstName(profile),
      date: plan.date,
      time: plan.time,
      venue: plan.venueName,
      area: plan.area,
    });
    PageUi.download("first-date.ics", text, "text/calendar;charset=utf-8");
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
