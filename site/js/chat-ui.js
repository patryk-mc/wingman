// Draws the messages between two people who both said yes, under the plan. js/messages.js
// holds them and knows the rules. The chat is built once for a person and then only added to,
// so that typing and the keyboard's place survive a new message. Everything anyone wrote is
// set as text, never as HTML.

import { Activity } from "./activity.js";
import { AiChoice } from "./ai-choice.js";
import { App } from "./app.js";
import { Art } from "./art.js";
import { CHAT, ChatRules } from "./chat-rules.js";
import { DateNight } from "./date.js";
import { CHAT_LIMITS } from "./date-script.js";
import { el } from "./el.js";
import { PageUi } from "./ui.js";

/** From how many characters left on the page says how many. */
const FEW_LEFT = 80;

export class ChatUi {
  static view = null; // the chat on screen: {url, node, log, nodes, input, send, status, ask}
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
    if (profile && PageUi.current === "plan" && ChatUi.inView && !document.hidden) {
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

  /** Show someone's chat and put the keyboard in it. */
  static open(profile) {
    App.page.select(profile.id);
    PageUi.show("plan");
    ChatUi.view?.node.scrollIntoView({ block: "start", behavior: "instant" });
    ChatUi.view?.input.focus({ preventScroll: true });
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
    }
    if (profile) {
      if (!ChatUi.view) {
        ChatUi.view = ChatUi.build(profile);
        PageUi.mount("message-room", [ChatUi.view.node]);
      }
      ChatUi.update(profile);
      return;
    }
    const selected = page.selectedProfile();
    const booked = selected && page.messages.hasEnded(selected) && page.planWith(selected)?.status === "booked";
    PageUi.mount("message-room", booked ? [el("p", { class: "panel", text: `Your match with ${PageUi.firstName(selected)} has ended, so you can't write to each other. The table is still booked at the café.` })] : []);
  }

  /** Whom else the visitor can write to. */
  static renderPeople(current) {
    const { messages } = App.page;
    const people = messages.people();
    const others = people.some((profile) => profile !== current);
    PageUi.mount("message-people", others ? [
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
  }

  /** A drawn face for a made-up person. We don't know what a real one looks like. */
  static picture(profile) {
    return Art.hasFace(profile) ? Art.of(profile) : Art.letter(profile);
  }

  static build(profile) {
    const demo = profile.list === "demo";
    const name = PageUi.firstName(profile);
    const status = el("p", { class: "status", role: "status" });
    const input = el("textarea", {
      id: "message-text",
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
          ChatUi.send(profile);
        }
      },
    });
    const send = el("button", { type: "submit", text: "Send" });
    const log = el("div", { class: "messages-log", role: "log", tabindex: "0", "aria-label": `Messages with ${demo ? `${name}'s wingman` : name}` });
    const ask = el("div", { class: "chat-permission" });
    const empty = el("p", { class: "chat-empty", text: `Nothing here yet. Say hello to ${demo ? `${name}'s wingman` : name}.` });
    const [mine, theirs] = Art.tints(profile);
    const node = el("section", { class: "panel chat", "aria-labelledby": "chat-heading", style: `--mine:${mine};--theirs:${theirs}` }, [
      el("header", {}, [
        ChatUi.picture(profile),
        el("div", {}, [
          el("h2", { id: "chat-heading", text: demo ? `${name}'s wingman` : name }),
          demo ? el("p", { class: "made-up", text: `${name} is made up. Their wingman answers for them.` }) : null,
        ]),
      ]),
      el("p", { class: "small", text: demo
        ? "This chat is kept in this browser only. What you write goes to the AI that runs their wingman."
        : "Messages are stored on our server until one of you deletes them, and our server can read them. No AI gets them." }),
      demo ? null : el("p", { class: "small", text: "Stick to first names. Don't share your address or send money, and meet in a public place." }),
      empty,
      log,
      ask,
      el("form", { novalidate: true, onsubmit: (event) => { event.preventDefault(); ChatUi.send(profile); } }, [
        el("label", { for: "message-text", text: `Message ${demo ? `${name}'s wingman` : name}` }),
        input,
        send,
      ]),
      status,
      demo ? null : el("div", { class: "row chat-end" }, [
        el("button", { type: "button", class: "linklike", text: `Unmatch ${name}`, onclick: () => ChatUi.askEnd(profile, false) }),
        el("button", { type: "button", class: "linklike", text: "Block and delete", onclick: () => ChatUi.askEnd(profile, true) }),
      ]),
    ]);
    return { url: profile.url, node: node, log: log, nodes: new Map(), input: input, send: send, status: status, ask: ask, empty: empty };
  }

  /** Bring the chat on screen up to date, touching only what changed. */
  static update(profile) {
    const { log, nodes, send, empty } = ChatUi.view;
    const { messages } = App.page;
    const unsent = messages.unsent(profile);
    const sending = unsent.some((message) => !message.failed);
    const items = [
      ...messages.with(profile).map((message) => ({ ...message, key: `m${message.id}` })),
      ...unsent.map((message) => ({ ...message, sendKey: message.key, key: `${message.key} ${message.failed} ${!!ChatUi.permission}`, mine: true, unsent: true })),
      ...(sending && profile.list === "demo" && !ChatUi.permission ? [{ key: "typing", mine: false, typing: true }] : []),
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
        nodes.set(item.key, ChatUi.bubble(profile, item, items[same + index - 1]?.mine === item.mine));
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
   * :param item: {mine, text, at}, and {unsent, failed, sendKey} while it has not arrived.
   * :param follows: True after another message from the same side, which has the picture.
   */
  static bubble(profile, item, follows) {
    const demo = profile.list === "demo";
    const name = PageUi.firstName(profile);
    const who = item.mine ? "You" : demo ? `${name}'s wingman` : name;
    const { messages } = App.page;
    const picture = item.mine ? Art.you() : ChatUi.picture(profile);
    if (item.typing) {
      return el("div", { class: "message theirs" }, [picture, el("div", { class: "typing", role: "img", "aria-label": `${who} is answering` }, [el("i"), el("i"), el("i")])]);
    }
    const foot = !item.unsent ? el("time", { datetime: new Date(item.at).toISOString(), text: ChatUi.time(item.at) })
      : !item.failed ? el("span", { class: "message-foot", text: ChatUi.permission ? "Waiting for your OK" : "Sending…" })
        : el("span", { class: "message-foot failed" }, [
          el("span", { text: `Not sent. ${item.failed}` }),
          el("button", { type: "button", class: "linklike", text: "Try again", onclick: () => { ChatUi.view.input.focus(); messages.retry(profile, item.sendKey); } }),
          el("button", { type: "button", class: "linklike", text: "Remove", onclick: () => { ChatUi.view.input.focus(); messages.drop(profile, item.sendKey); } }),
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

  static async send(profile) {
    const { input, status } = ChatUi.view;
    const { messages } = App.page;
    if (messages.unsent(profile).some((message) => !message.failed)) {
      return; // One at a time, so they arrive in order.
    }
    if (profile.list === "demo" && !AiChoice.ready({ do: "chat", id: profile.id })) {
      return;
    }
    const text = input.value;
    const problem = ChatRules.problem(ChatRules.clean(text));
    status.textContent = problem;
    input.focus();
    if (!problem) {
      input.value = "";
      await messages.send(profile, text);
    }
  }

  /** Ask before a made-up person's wingman is contacted from the chat. */
  static askPermission(profile) {
    return new Promise((resolve) => {
      const name = PageUi.firstName(profile);
      const title = el("h3", { tabindex: "-1", text: `Can I pass your messages to ${name}'s wingman?` });
      const card = el("div", { class: "panel permission", role: "group", "aria-label": "Permission to contact another site" }, [
        title,
        el("p", { class: "host" }, [el("span", { text: "Hosted in the square" }), el("code", { text: new URL(profile.url).host })]),
        el("p", { text: `If you allow it, up to ${CHAT_LIMITS.contacts} messages you send here go to their wingman, which answers in your browser. Then you're asked again.` }),
        el("p", { class: "small", text: `What you write, the last few messages and ${name}'s public profile go to ${PageUi.aiName()}.` }),
        el("div", { class: "row" }, [
          el("button", { type: "button", id: "chat-allow", text: "Allow this chat", onclick: () => finish(true) }),
          el("button", { type: "button", class: "quiet", text: "Don't contact them", onclick: () => finish(false) }),
        ]),
      ]);
      const { ask, input } = ChatUi.view;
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
      el("p", { text: `This deletes your messages for both of you${booked ? "" : ", and any plan you haven't booked"}. You can't undo it. ${name} only sees that the match has ended.` }),
      block ? el("p", { text: `${name} can't match with this profile of yours or write to it again.` }) : null,
      booked ? el("p", { text: "Your table stays booked at the café." }) : null,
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
