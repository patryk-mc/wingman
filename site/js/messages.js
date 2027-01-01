// What two people write to each other, once both said yes. js/chat-ui.js draws it.
//
// With a real person, messages go to the square and nowhere else: no file that talks to an
// AI ever reads them, and neither does the wingman's view of the page. They are kept in
// memory only, and fetched again from the square.
// The visitor can also ask the other person's wingman, which is an AI. With a made-up person
// there is nobody to write to, so their wingman always answers. That talk stays in this
// browser. The two threads with a real person are kept apart: "wingman" below is true for
// the one with their wingman, and a message without it can only go to the person.

import { CHAT, ChatRules } from "./chat-rules.js";

/** How often new messages are looked for, in milliseconds. */
const EVERY = {
  open: 4_000, // the chat on screen
  other: 15_000, // any other match, for the dot in the menu
  hidden: 60_000, // the page in a background tab
};
const LOST = "The square could not be reached.";

export class Messages {
  /** :param page: The WingmanPage this belongs to. */
  constructor(page) {
    this.page = page;
    this.onScreen = ""; // the address of the person whose chat is open, set by js/chat-ui.js
    this.answerFor = null; // set by the page: (profile, earlier, text) => {ok, answer} or {ok: false, reason}
    this.polling = null;
    this.reset();
  }

  /** Forget what is in memory. */
  reset() {
    this.fetched = new Map(); // what the square holds, by the person's address
    this.upTo = new Map(); // the newest message fetched, by the person's address
    this.outbox = new Map(); // messages not sent yet, as [{key, text, at, failed, wingman}], by the person's address
    this.due = new Map(); // when to look again, by the person's address
  }

  /** True when the visitor can write to someone: both said yes, and nobody ended it. */
  canWrite(profile) {
    const isReal = profile?.list === "live";
    return !!profile && (isReal ? !!this.page.state.me.published : profile.list === "demo")
      && !profile.gone && !this.hasEnded(profile) && this.page.yesState(profile).mutual;
  }

  /** Everyone the visitor can write to. */
  people() {
    return this.page.profiles.filter((profile) => this.canWrite(profile));
  }

  /** True when an AI answers in this thread, not a person. */
  static isAi(profile, wingman) {
    return profile.list === "demo" || wingman === true;
  }

  /** The messages with one person, or with their wingman, oldest first, as [{id, mine, text, at}]. */
  with(profile, wingman = false) {
    return (Messages.isAi(profile, wingman) ? this.page.state.chats[profile.url] : this.fetched.get(profile.url)) ?? [];
  }

  /** What the visitor wrote in that thread that has not arrived. */
  unsent(profile, wingman = false) {
    return (this.outbox.get(profile.url) ?? []).filter((message) => message.wingman === Messages.isAi(profile, wingman));
  }

  // ---------------------------------------------------------------- read and unread

  /** True when the person wrote something new. An answer of a real person's wingman doesn't count. */
  hasNew(profile) {
    const seen = this.page.state.read[profile.url] ?? 0;
    return this.with(profile).some((message) => !message.mine && message.id > seen);
  }

  /** The visitor has seen everything there is now. It draws nothing, so drawing may call it. */
  markRead(profile) {
    if (this.hasNew(profile)) {
      this.page.state.read[profile.url] = this.with(profile).at(-1).id;
      this.page.store();
    }
  }

  // ---------------------------------------------------------------- writing

  /**
   * Send a message to a person, or ask their wingman.
   *
   * :param profile: Who it is for.
   * :param value: What the visitor typed.
   * :param wingman: True to ask their wingman. A made-up person's always answers.
   * :return: {ok: true} or {ok: false, reason}. A message that did not arrive stays in unsent().
   */
  async send(profile, value, wingman = false) {
    const text = ChatRules.clean(value);
    const problem = this.canWrite(profile) ? ChatRules.problem(text) : "You can only write to each other after you both said yes.";
    if (problem) {
      return { ok: false, reason: problem };
    }
    // The square knows a message by its key, so sending it again can't add it twice.
    const message = { key: globalThis.crypto.randomUUID(), text: text, at: this.page.now().getTime(), failed: "", wingman: Messages.isAi(profile, wingman) };
    this.outbox.set(profile.url, [...(this.outbox.get(profile.url) ?? []), message]);
    return this.deliver(profile, message);
  }

  /** Try a message that failed once more. */
  async retry(profile, key) {
    const message = this.outbox.get(profile.url)?.find((one) => one.key === key && one.failed);
    return message ? this.deliver(profile, message) : { ok: false, reason: "That message is not waiting." };
  }

  /** Take back a message that was never sent. */
  drop(profile, key) {
    this.outbox.set(profile.url, (this.outbox.get(profile.url) ?? []).filter((message) => message.key !== key));
    this.page.notify();
  }

  async deliver(profile, message) {
    message.failed = "";
    this.page.notify();
    const result = await (message.wingman ? this.askWingman(profile, message) : this.post(profile, message));
    if (this.hasEnded(profile)) {
      return result;
    }
    if (result.ok) {
      this.outbox.set(profile.url, (this.outbox.get(profile.url) ?? []).filter((one) => one !== message));
      this.page.save();
    } else {
      message.failed = result.reason;
      this.page.notify();
    }
    return result;
  }

  async post(profile, { key, text }) {
    const answer = await this.call("POST", profile, "/messages", { key: key, text: text });
    if (answer.ok) {
      this.take(profile, [answer.data.message]);
    }
    return answer;
  }

  async askWingman(profile, message) {
    const earlier = this.with(profile, true);
    const result = await this.answerFor(profile, earlier.slice(-4), message.text);
    if (result.ok && this.canWrite(profile)) {
      const before = this.with(profile, true);
      const next = (before.at(-1)?.id ?? 0) + 1;
      this.page.state.chats[profile.url] = [
        ...before,
        { id: next, mine: true, text: message.text, at: message.at },
        { id: next + 1, mine: false, text: result.answer, at: this.page.now().getTime() },
      ].slice(-CHAT.kept);
    }
    return result;
  }

  // ---------------------------------------------------------------- the square

  /**
   * One request about a pair, as the visitor's published profile.
   *
   * :return: {ok: true, data} or {ok: false, status, reason}. status is 0 when it was not reached.
   */
  async call(method, profile, path, body = null) {
    const { published } = this.page.state.me;
    try {
      const response = await this.page.fetch(`${this.page.squareUrl}/matches/${published.id}/${profile.id}${path}`, {
        method: method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${published.ownerToken}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json();
      if (response.ok) {
        return { ok: true, data: data };
      }
      if (response.status === 409) {
        // The square says there is no match (any more).
        this.close(profile);
      }
      return { ok: false, status: response.status, reason: typeof data?.error === "string" ? data.error : "The square refused it." };
    } catch {
      return { ok: false, status: 0, reason: LOST };
    }
  }

  /** Fetch what is new with one person. */
  async load(profile) {
    const answer = await this.call("GET", profile, `/messages?after=${this.upTo.get(profile.url) ?? 0}`);
    if (answer.ok && this.canWrite(profile)) {
      const found = Array.isArray(answer.data.messages) ? answer.data.messages : [];
      const newest = this.take(profile, found);
      // Only a fetch moves this on. What we sent ourselves may have overtaken one of theirs.
      this.upTo.set(profile.url, Math.max(newest, this.upTo.get(profile.url) ?? 0));
      if (found.length) {
        this.page.notify();
      }
    }
    return answer;
  }

  /** Add messages from the square, each once and in order. Returns the highest id among them. */
  take(profile, found) {
    const known = new Map(this.with(profile).map((message) => [message.id, message]));
    let newest = 0;
    for (const message of found) {
      const text = ChatRules.clean(message?.text);
      if (Number.isInteger(message?.id) && text) {
        known.set(message.id, { id: message.id, mine: message.mine === true, text: text.slice(0, CHAT.maxText), at: Number(message.at) || 0 });
        newest = Math.max(newest, message.id);
      }
    }
    this.fetched.set(profile.url, [...known.values()].sort((a, b) => a.id - b.id).slice(-CHAT.kept));
    return newest;
  }

  // ---------------------------------------------------------------- the end of a match

  /** True when this match is over. Nobody is told which of the two ended it, or how. */
  hasEnded(profile) {
    return this.page.state.ended.includes(profile.url);
  }

  /**
   * End a match with a real person. The square deletes the messages for both.
   *
   * :param block: True to also stop them from ever writing or matching again.
   * :return: {ok: true} or {ok: false, reason}.
   */
  async end(profile, block = false) {
    const answer = await (block ? this.call("POST", profile, "/block", {}) : this.call("DELETE", profile, ""));
    // Unmatching someone who already ended it is done as well.
    if (!answer.ok && !(answer.status === 409 && !block)) {
      return { ok: false, reason: answer.reason };
    }
    this.close(profile);
    if (block) {
      this.page.pass(profile.id);
    }
    return { ok: true };
  }

  /** The match is over: forget the yeses, the messages and the plan. A booked table still stands. */
  close(profile) {
    const { state } = this.page;
    if (this.hasEnded(profile)) {
      return;
    }
    state.ended.push(profile.url);
    this.forget(profile.url);
    if (this.page.planWith(profile)?.status !== "booked") {
      delete state.yes[profile.url];
      delete state.shared[profile.url];
      delete state.plans[profile.url];
    }
    this.page.save();
  }

  /** Forget everything written with one person, in this browser. */
  forget(url) {
    for (const kept of [this.fetched, this.upTo, this.outbox, this.due]) {
      kept.delete(url);
    }
    delete this.page.state.chats[url];
    delete this.page.state.read[url];
  }

  // ---------------------------------------------------------------- looking for new ones

  /**
   * Look for new messages every few seconds, more slowly for a chat that isn't open and
   * while the tab is hidden. A made-up person never causes a request.
   *
   * :param options: {every, page}. The pauses, and the document whose visibility counts.
   *   Tests pass their own.
   */
  startPolling({ every = EVERY, page = globalThis.document } = {}) {
    if (this.polling) {
      return;
    }
    const run = { timer: null, stop: () => {} };
    const look = async () => {
      clearTimeout(run.timer);
      for (const profile of this.people()) {
        if (profile.list !== "live" || Date.now() < (this.due.get(profile.url) ?? 0)) {
          continue;
        }
        const answer = await this.load(profile);
        const pause = page?.hidden ? every.hidden : profile.url === this.onScreen ? every.open : every.other;
        this.due.set(profile.url, Date.now() + (answer.ok ? pause : Math.max(pause, every.other)));
      }
      clearTimeout(run.timer);
      if (this.polling === run) {
        run.timer = setTimeout(look, page?.hidden ? every.hidden : every.open);
      }
    };
    // Coming back to the page looks at once.
    const onVisibility = () => {
      if (!page.hidden) {
        this.due.clear();
        look();
      }
    };
    page?.addEventListener?.("visibilitychange", onVisibility);
    run.stop = () => {
      clearTimeout(run.timer);
      page?.removeEventListener?.("visibilitychange", onVisibility);
    };
    this.polling = run;
    look();
  }

  stopPolling() {
    const run = this.polling;
    this.polling = null;
    run?.stop();
  }

  /** The visitor opened someone's chat, or left it. */
  open(profile) {
    const url = profile?.url ?? "";
    if (url !== this.onScreen) {
      this.onScreen = url;
      this.due.delete(url);
    }
  }
}
