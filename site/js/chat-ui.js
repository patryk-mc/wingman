// Draws the messages between two people who both said yes, under the plan. js/messages.js
// holds them and knows the rules. A switch on top chooses between the person and their
// wingman. With a real person those are two threads. A made-up person can't write, so both
// show the one thread with their wingman. The chat is built once for a person and then only
// added to, so that typing and the keyboard's place survive a new message. Everything anyone
// wrote is set as text, never as HTML.

import { Activity } from "./activity.js";
import { AiChoice } from "./ai-choice.js";
import { App } from "./app.js";
import { Art } from "./art.js";
import { CHAT, ChatRules } from "./chat-rules.js";
import { DateNight } from "./date.js";
import { CHAT_LIMITS } from "./date-script.js";
import { el } from "./el.js";
import { Messages } from "./messages.js";
import { PageUi } from "./ui.js";

/** From how many characters left on the page says how many. */
const FEW_LEFT = 80;

export class ChatUi {
  static view = null; // the chat on screen: {url, node, line, tabs, threads, shown}. tabs and threads are {person, wingman}
  static tab = "person"; // whom the visitor writes to: "person" or "wingman"
  static inView = !globalThis.IntersectionObserver; // true while the chat is in the window
  static permission = null; // the open permission card: {finish}

  static start() {
    const { messages } = App.page;
    messages.answerFor = (profile, earlier, text) => DateNight.message(profile, earlier, text, {
      askPermission: ChatUi.askPermission,
      makeEngine: async () => {
        const engine = await DateNight.makeEngine();
        Activity.attach(engine.trace, "date");
        return engine;
      },
    });
    if (globalThis.IntersectionObserver) {
      new IntersectionObserver(([entry]) => {
        ChatUi.inView = entry.isIntersecting;
        PageUi.render();
      }, { rootMargin: "0px 0px -160px 0px" }).observe(document.getElementById("message-room"));
    }
    document.addEventListener("visibilitychange", () => PageUi.render());
    messages.startPolling();
  }

  /** The person whose chat is on the Plan tab, or null. */
  static person() {
    const profile = App.page.selectedProfile();
    return profile && App.page.messages.canWrite(profile) ? profile : null;
  }

  /** A message counts as read once its chat was in the window. */
  static markSeen() {
    const profile = ChatUi.person();
    const shown = profile?.list === "demo" || ChatUi.tab === "person";
    if (profile && shown && PageUi.current === "plan" && ChatUi.inView && !document.hidden) {
      App.page.messages.markRead(profile);
    }
  }

  /** True when a message waits in any chat, for the dot in the menu. */
  static hasNew() {
    const { messages } = App.page;
    return messages.people().some((profile) => messages.hasNew(profile));
  }

  /** The way into a chat from another part of the page, or null while they can't write. */
  static button(profile, className = "quiet") {
    const { messages } = App.page;
    if (!messages.canWrite(profile)) {
      return null;
    }
    const name = PageUi.firstName(profile);
    const text = messages.hasNew(profile) ? `New message from ${name}` : messages.with(profile).length ? `Message ${name}` : `Say hello to ${name}`;
    return el("button", { type: "button", class: className, "data-keep": "to-chat", text: text, onclick: () => ChatUi.open(profile) });
  }

  /** Show someone's chat, or the one with their wingman, and put the keyboard in it. */
  static open(profile, wingman = false) {
    App.page.select(profile.id);
    PageUi.show("plan");
    ChatUi.pick(wingman ? "wingman" : "person");
    ChatUi.view?.node.scrollIntoView({ block: "start", behavior: "instant" });
    ChatUi.view?.threads[ChatUi.tab].input.focus({ preventScroll: true });
  }

  /** Switch between the person and their wingman. */
  static pick(tab) {
    ChatUi.tab = tab;
    PageUi.render();
  }

  // ------------------------------------------------------------ drawing

  static render() {
    const page = App.page;
    const profile = ChatUi.person();
    page.messages.open(PageUi.current === "plan" ? profile : null);
    ChatUi.renderPeople(profile);
    if (ChatUi.view && ChatUi.view.url !== profile?.url) {
      ChatUi.permission?.finish(false);
      ChatUi.view = null;
      ChatUi.tab = "person";
    }
    if (profile) {
      if (!ChatUi.view) {
        ChatUi.view = ChatUi.build(profile);
        PageUi.mount("message-room", [ChatUi.view.node]);
      }
      ChatUi.showTab(profile);
      for (const thread of new Set(Object.values(ChatUi.view.threads))) {
        ChatUi.update(profile, thread);
      }
      return;
    }
    const selected = page.selectedProfile();
    const booked = selected && page.messages.hasEnded(selected) && page.planWith(selected)?.status === "booked";
    PageUi.mount("message-room", booked ? [el("p", { class: "panel", text: `Your match with ${PageUi.firstName(selected)} has ended, so you can't write to each other. The date is still booked at the venue.` })] : []);
  }

  /** Everyone who said yes back, at the top of the plan. */
  static renderPeople(current) {
    const { messages } = App.page;
    const people = messages.people();
    PageUi.mount("message-people", people.length ? [
      el("h2", { text: "Your matches" }),
      el("div", { class: "row" }, people.map((profile) => el("button", {
        type: "button",
        class: "match-chip",
        "data-keep": `chat-${profile.id}`,
        "aria-pressed": String(profile === current),
        "aria-label": `${profile.name}${messages.hasNew(profile) ? ", new message" : ""}`,
        onclick: () => App.page.select(profile.id),
      }, [ChatUi.picture(profile), profile.name, messages.hasNew(profile) ? el("i", { class: "dot" }) : null]))),
    ] : []);
    ChatUi.renderWeek(people, current);
  }

  /**
   * Every date at a glance, soonest first, then the matches with no date yet. Pressing one
   * shows that person's plan.
   */
  static renderWeek(people, current) {
    const rows = people.map((profile) => ({ profile: profile, plan: App.page.planWith(profile) }))
      .sort((a, b) => ChatUi.weekKey(a).localeCompare(ChatUi.weekKey(b)));
    PageUi.mount("plan-week", rows.length ? [
      el("h2", { text: "Your week" }),
      el("ul", {}, rows.map(({ profile, plan }) => {
        const name = PageUi.firstName(profile);
        const day = plan ? new Date(`${plan.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "";
        return el("li", {}, [el("button", {
          type: "button",
          class: "week-date",
          "data-keep": `week-${profile.id}`,
          "aria-pressed": String(profile === current),
          onclick: () => { App.page.select(profile.id); PageUi.show("plan"); },
        }, [
          el("span", { class: "week-when", text: plan ? `${day}, ${plan.time}` : "No date yet" }),
          el("strong", { text: plan ? `${name} at ${plan.venueName}` : name }),
          el("span", { class: "week-state", text: !plan ? "Pick a time together" : plan.status === "booked" ? "Booked" : "Not booked yet" }),
        ])]);
      })),
    ] : []);
  }

  /** Dates in order of day and time, people without one after them, by name. */
  static weekKey({ profile, plan }) {
    return plan ? `0 ${plan.date} ${plan.time} ${profile.name}` : `1 ${profile.name}`;
  }

  /** A drawn face for a made-up person. We don't know what a real one looks like. */
  static picture(profile) {
    return Art.hasFace(profile) ? Art.of(profile) : Art.letter(profile);
  }

  static build(profile) {
    const demo = profile.list === "demo";
    const name = PageUi.firstName(profile);
    const person = ChatUi.buildThread(profile, false);
    const threads = { person: person, wingman: demo ? person : ChatUi.buildThread(profile, true) };
    const tabs = Object.fromEntries(Object.entries({ person: name, wingman: `${name}'s wingman` }).map(([tab, label]) => [tab, el("button", {
      type: "button",
      role: "tab",
      id: `chat-tab-${tab}`,
      "aria-controls": demo ? "chat-person" : `chat-${tab}`,
      onclick: () => ChatUi.pick(tab),
      onkeydown: (event) => {
        const next = { ArrowLeft: "person", Home: "person", ArrowRight: "wingman", End: "wingman" }[event.key];
        if (next) {
          event.preventDefault();
          ChatUi.pick(next);
          tabs[next].focus();
        }
      },
    }, [label])]));
    const line = demo ? el("p", { class: "made-up" }) : null;
    const [mine, theirs] = Art.tints(profile);
    const node = el("section", { class: "panel chat", "aria-labelledby": "chat-heading", style: `--mine:${mine};--theirs:${theirs}` }, [
      el("header", {}, [ChatUi.picture(profile), el("div", {}, [el("h2", { id: "chat-heading", text: name }), line])]),
      el("div", { class: "chat-tabs", role: "tablist", "aria-label": "Who you write to" }, Object.values(tabs)),
      ...new Set(Object.values(threads).map((thread) => thread.panel)),
      demo ? null : el("div", { class: "row chat-end" }, [
        el("button", { type: "button", class: "linklike", text: `Unmatch ${name}`, onclick: () => ChatUi.askEnd(profile, false) }),
        el("button", { type: "button", class: "linklike", text: "Block and delete", onclick: () => ChatUi.askEnd(profile, true) }),
      ]),
    ]);
    return { url: profile.url, node: node, line: line, tabs: tabs, threads: threads, shown: "" };
  }

  /** Bring the switch up to date, and show the thread it stands on. */
  static showTab(profile) {
    const { view, tab } = ChatUi;
    const demo = profile.list === "demo";
    const name = PageUi.firstName(profile);
    const news = !demo && tab === "wingman" && App.page.messages.hasNew(profile);
    if (view.shown === tab && view.news === news) {
      return;
    }
    view.tabs.person.replaceChildren(...[name, news ? el("i", { class: "dot" }) : null].filter(Boolean));
    view.tabs.person.setAttribute("aria-label", `${name}${news ? ", new message" : ""}`);
    view.news = news;
    if (view.shown === tab) {
      return;
    }
    view.shown = tab;
    for (const [key, button] of Object.entries(view.tabs)) {
      button.setAttribute("aria-selected", String(key === tab));
      button.setAttribute("tabindex", key === tab ? "0" : "-1");
      view.threads[key].panel.hidden = view.threads[key] !== view.threads[tab];
    }
    const { panel, log, label, empty } = view.threads[tab];
    panel.setAttribute("aria-labelledby", `chat-tab-${tab}`);
    const who = tab === "wingman" ? `${name}'s wingman` : name;
    label.textContent = `Message ${who}`;
    empty.textContent = tab === "wingman" && !demo ? `Nothing here yet. Ask ${who} something about ${name}.` : `Nothing here yet. Say hello to ${who}.`;
    if (demo) {
      view.line.textContent = tab === "person" ? `${name} is made up, so their wingman answers for them.` : `This is the same chat as under ${name}, who is made up.`;
    }
    log.scrollTop = log.scrollHeight;
  }

  /**
   * One thread: what to know first, the messages, and where to write.
   *
   * :param wingman: True for the thread with a real person's wingman.
   */
  static buildThread(profile, wingman) {
    const ai = Messages.isAi(profile, wingman);
    const name = PageUi.firstName(profile);
    const field = wingman ? "wingman-text" : "message-text";
    const thread = { wingman: wingman, ai: ai, nodes: new Map() };
    const status = el("p", { class: "status", role: "status" });
    const input = el("textarea", {
      id: field,
      rows: "2",
      maxlength: String(CHAT.maxText),
      enterkeyhint: "send",
      oninput: () => {
        const left = CHAT.maxText - input.value.length;
        status.textContent = left <= FEW_LEFT ? `${left} characters left` : "";
      },
      onkeydown: (event) => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          ChatUi.send(profile, thread);
        }
      },
    });
    const send = el("button", { type: "submit", text: "Send" });
    const log = el("div", { class: "messages-log", role: "log", tabindex: "0", "aria-label": `Messages with ${ai ? `${name}'s wingman` : name}` });
    const ask = el("div", { class: "chat-permission" });
    const empty = el("p", { class: "chat-empty" });
    const label = el("label", { for: field });
    const panel = el("div", { class: "chat-thread", role: "tabpanel", id: wingman ? "chat-wingman" : "chat-person" }, [
      wingman ? el("p", { class: "small", text: `Their wingman is an AI. It answers from ${name}'s public profile, and ${name} isn't told.` }) : null,
      el("p", { class: "small", text: ai
        ? "This chat is kept in this browser only. What you write here goes to the AI that runs their wingman."
        : "Messages are stored on our server until one of you deletes them, and our server can read them. No AI gets them." }),
      ai ? null : el("p", { class: "small", text: "Stick to first names. Don't share your address or send money, and meet in a public place." }),
      empty,
      log,
      ask,
      el("form", { novalidate: true, onsubmit: (event) => { event.preventDefault(); ChatUi.send(profile, thread); } }, [
        label,
        input,
        send,
      ]),
      status,
    ]);
    return Object.assign(thread, { panel: panel, log: log, label: label, input: input, send: send, status: status, ask: ask, empty: empty });
  }

  /** Bring one thread up to date, touching only what changed. */
  static update(profile, thread) {
    const { log, nodes, send, empty, ai, wingman } = thread;
    const { messages } = App.page;
    const asking = ai && !!ChatUi.permission;
    const unsent = messages.unsent(profile, wingman);
    const sending = unsent.some((message) => !message.failed);
    const items = [
      ...messages.with(profile, wingman).map((message) => ({ ...message, key: `m${message.id}` })),
      ...unsent.map((message) => ({ ...message, sendKey: message.key, key: `${message.key} ${message.failed} ${asking}`, asking: asking, mine: true, unsent: true })),
      ...(sending && ai && !asking ? [{ key: "typing", mine: false, typing: true }] : []),
    ];
    send.disabled = sending;
    empty.hidden = items.length > 0;

    const keys = new Set(items.map((item) => item.key));
    for (const [key, node] of nodes) {
      if (!keys.has(key)) {
        node.remove();
        nodes.delete(key);
      }
    }
    // Everything up to the first difference stays where it is, so it isn't read out again.
    const same = items.findIndex((item, index) => !nodes.has(item.key) || log.children[index] !== nodes.get(item.key));
    if (same < 0) {
      return;
    }
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    items.slice(same).forEach((item, index) => {
      if (!nodes.has(item.key)) {
        nodes.set(item.key, ChatUi.bubble(profile, thread, item, items[same + index - 1]?.mine === item.mine));
      }
      log.append(nodes.get(item.key));
    });
    if (atEnd || items.at(-1).mine) {
      log.scrollTop = log.scrollHeight;
    }
  }

  /**
   * One message.
   *
   * :param item: {mine, text, at}, and {unsent, failed, sendKey, asking} while it has not arrived.
   * :param follows: True after another message from the same side, which has the picture.
   */
  static bubble(profile, thread, item, follows) {
    const name = PageUi.firstName(profile);
    const who = item.mine ? "You" : thread.ai ? `${name}'s wingman` : name;
    const { messages } = App.page;
    const picture = item.mine ? Art.you() : thread.ai ? Art.buddy(profile) : ChatUi.picture(profile);
    if (item.typing) {
      return el("div", { class: "message theirs" }, [picture, el("div", { class: "typing", role: "img", "aria-label": `${who} is answering` }, [el("i"), el("i"), el("i")])]);
    }
    const foot = !item.unsent ? el("time", { datetime: new Date(item.at).toISOString(), text: ChatUi.time(item.at) })
      : !item.failed ? el("span", { class: "message-foot", text: item.asking ? "Waiting for your OK" : "Sending…" })
        : el("span", { class: "message-foot failed" }, [
          el("span", { text: `Not sent. ${item.failed}` }),
          el("button", { type: "button", class: "linklike", text: "Try again", onclick: () => { thread.input.focus(); messages.retry(profile, item.sendKey); } }),
          el("button", { type: "button", class: "linklike", text: "Remove", onclick: () => { thread.input.focus(); messages.drop(profile, item.sendKey); } }),
        ]);
    return el("div", { class: `message ${item.mine ? "mine" : "theirs"}${follows ? " follows" : ""}` }, [
      picture,
      el("div", {}, [el("span", { class: "who", text: who }), el("p", { text: item.text }), foot]),
    ]);
  }

  /** "14:32", with the day when it wasn't today. */
  static time(at) {
    const date = new Date(at);
    const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return date.toDateString() === App.page.now().toDateString() ? time : `${date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
  }

  // ------------------------------------------------------------ what the visitor does

  static async send(profile, { input, status, ai, wingman }) {
    const { messages } = App.page;
    if (messages.unsent(profile, wingman).some((message) => !message.failed)) {
      return; // One at a time, so they arrive in order.
    }
    if (ai && !AiChoice.ready({ do: "chat", id: profile.id, wingman: wingman })) {
      return;
    }
    const text = input.value;
    const problem = ChatRules.problem(ChatRules.clean(text));
    status.textContent = problem;
    input.focus();
    if (!problem) {
      input.value = "";
      await messages.send(profile, text, wingman);
    }
  }

  /** Ask before another person's wingman is contacted from the chat. */
  static askPermission(profile) {
    return new Promise((resolve) => {
      const name = PageUi.firstName(profile);
      const title = el("h3", { tabindex: "-1", text: `Can I pass your messages to ${name}'s wingman?` });
      const card = el("div", { class: "panel permission", role: "group", "aria-label": "Permission to contact another site" }, [
        title,
        el("p", { class: "host" }, [el("span", { text: "Hosted in the square" }), el("code", { text: new URL(profile.url).host })]),
        el("p", { text: `If you allow it, up to ${CHAT_LIMITS.contacts} messages you send here go to their wingman, which answers in your browser. Then you're asked again.` }),
        el("p", { class: "small", text: `What you write here, the last few messages of this chat and ${name}'s public profile go to ${PageUi.aiName()}.` }),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "chat-allow", text: "Allow this chat", onclick: () => finish(true) }),
          el("button", { type: "button", class: "quiet", text: "Don't contact them", onclick: () => finish(false) }),
        ]),
      ]);
      const { ask, input } = ChatUi.view.threads.wingman;
      const finish = (answer) => {
        ChatUi.permission = null;
        card.remove();
        input.focus();
        resolve(answer);
        PageUi.render();
      };
      ChatUi.permission = { finish: finish };
      PageUi.render();
      ask.replaceChildren(card);
      title.focus({ preventScroll: true });
      card.scrollIntoView({ block: "center" });
    });
  }

  /** Ask once, then end a real match for both. */
  static askEnd(profile, block) {
    const name = PageUi.firstName(profile);
    const booked = App.page.planWith(profile)?.status === "booked";
    const status = el("p", { class: "status", role: "status" });
    const dialog = el("dialog", { class: "assistant-review", "aria-labelledby": "end-title", onclose: () => dialog.remove() }, [
      el("h2", { id: "end-title", tabindex: "-1", autofocus: true, text: block ? `Block ${name}?` : `Unmatch ${name}?` }),
      el("p", { text: `This deletes your messages for both of you${booked ? "" : ", and any plan you haven't booked"}. Your chat with their wingman goes too. You can't undo it. ${name} only sees that the match has ended.` }),
      block ? el("p", { text: `${name} can't match with this profile of yours or write to it again.` }) : null,
      booked ? el("p", { text: "Your booking at the venue stays." }) : null,
      status,
      el("button", { type: "button", text: block ? "Block and delete" : "Unmatch", onclick: async (event) => {
        event.target.disabled = true;
        const result = await App.page.messages.end(profile, block);
        if (!result.ok) {
          status.textContent = result.reason;
          event.target.disabled = false;
          return;
        }
        dialog.close();
        PageUi.show("plan", true);
      } }),
      el("button", { type: "button", class: "assistant-decline", text: "Keep the match", onclick: () => dialog.close() }),
    ]);
    document.body.append(dialog);
    dialog.showModal();
  }
}
