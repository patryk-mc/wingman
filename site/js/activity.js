// "Behind the scenes": a live list of what the agents and the page's code really do.
//
// The rows come from the runtime's trace events (runtime/trace.js), which also carry other
// people's words from before the catfish check, and error messages that may repeat them.
// So this file copies only kinds, names, hosts, times and outcomes out of an event, and
// never its text, arguments, previews or errors.

import { RELAY_NOTE_MODEL } from "./date.js";

const MAX_ROWS = 60;
const MAX_NAME = 40;
const MAX_HOST = 60;
const MAX_NOTE = 200;
/** How close to the end, in pixels, still counts as reading the newest row. */
const BOTTOM_SLACK = 24;

/** What each of this site's own tools does. The runtime puts website_ before the names. */
const TOOLS = new Map([
  ["list_profiles", "Read who is in the square"],
  ["read_profile", "Read one profile"],
  ["shortlist_people", "Put its picks on the page"],
  ["propose_date", "Showed someone's card"],
  ["draft_profile", "Drafted a profile"],
  ["get_match_state", "Checked where the matches stand"],
  // These can be refused by the page's rules or the visitor, and the event doesn't say.
  ["compare_venues", "Asked the page to compare the places"],
  ["propose_plan", "Put a plan forward for the page to check"],
  ["record_booking", "Handed in the booking reference"],
  ["send_yes", "Asked you to confirm a yes"],
]);

const OUR_AGENTS = new Map([["wingman", "Your wingman"], ["planner", "Planner"]]);
/** Tools that only pass the work to another agent. That agent has rows of its own. */
const HANDOFFS = new Set(["agent", "linked network", "remote network"]);
const TONES = { check: "Check", stop: "Stopped", ok: "OK" };

export class Activity {
  static entries = [];
  static onChange = null; // called with the newest entry when a row is added or it changes
  static list = null;
  static rows = new Map(); // entry -> its elements
  static following = true; // false while the reader has scrolled up
  static startedAt = null;
  static attached = new WeakSet();
  static resizes = null;

  /** Draw the list into an element of the page, with the rows so far. */
  static mount(host) {
    const list = document.createElement("ol");
    list.className = "activity";
    list.setAttribute("role", "list"); // Safari drops the role from a list without bullets
    list.setAttribute("aria-label", "What the agents and this page did, newest last");
    list.setAttribute("tabindex", "0"); // so that a keyboard can scroll it
    list.addEventListener("scroll", () => {
      Activity.following = list.scrollHeight - list.scrollTop - list.clientHeight <= BOTTOM_SLACK;
    });
    Activity.list = list;
    Activity.rows.clear();
    Activity.following = true;
    for (const entry of Activity.entries) {
      Activity.draw(entry);
    }
    host.replaceChildren(list);
    Activity.follow();
    // A list in a closed panel has no height, so go to its end when the panel opens.
    Activity.resizes?.disconnect();
    if (globalThis.ResizeObserver) {
      Activity.resizes = new ResizeObserver(Activity.follow);
      Activity.resizes.observe(list);
    }
  }

  /**
   * Show what one runtime engine does from now on.
   *
   * :param trace: The engine's trace bus. Attaching it a second time does nothing.
   * :param scope: "chat" or "date".
   */
  static attach(trace, scope) {
    if (!trace || Activity.attached.has(trace)) {
      return;
    }
    Activity.attached.add(trace);
    const spans = new Map(); // id -> {kind, parent, agent, host, handoff, entry, explained, silent}
    trace.addEventListener("event", (event) => Activity.read(event.detail, spans, scope === "date" ? "date" : "chat"));
  }

  /**
   * Add a step of the page's own code, such as the catfish check.
   *
   * :param text: What happened, in our own words.
   * :param tone: "check", "stop" or "ok".
   */
  static note(text, tone = "check") {
    const known = Object.hasOwn(TONES, tone) ? tone : "check";
    Activity.add({ actor: "This page", text: String(text ?? "").slice(0, MAX_NOTE), tag: "Code", tone: known, state: known === "stop" ? "failed" : "done" });
  }

  /** Empty the list. Work still running when it was emptied does not come back. */
  static clear() {
    Activity.entries = [];
    Activity.rows.clear();
    Activity.startedAt = null;
    Activity.following = true;
    Activity.list?.replaceChildren();
  }

  // ---------------------------------------------------------------- reading events

  /** Turn one trace event into a new row, a changed row, or nothing. */
  static read(event, spans, scope) {
    // Notes about consent overwrite the field phase, so they are known by their kind.
    if (event?.kind === "consent" && event.decision === "declined") {
      Activity.add({ ...Activity.who(event.parent, spans), text: "Contact was not allowed, so nothing was sent", host: Activity.host(event.peerOrigin), tag: "Code", state: "failed", scope: scope });
    } else if (event?.kind === "composition_limit") {
      Activity.add({ ...Activity.who(event.parent, spans), text: "Stopped at the limit for one message", tag: "Code", state: "failed", scope: scope });
    } else if (event?.phase === "start") {
      Activity.start(event, spans, scope);
    } else if (event?.phase === "end" && spans.has(event.id)) {
      Activity.end(event, spans, scope);
    }
  }

  static start(event, spans, scope) {
    const span = { kind: event.kind, parent: event.parent, agent: "", host: "", handoff: false, entry: null, explained: false, silent: false };
    spans.set(event.id, span);
    if (event.kind === "agent") {
      span.agent = Activity.name(event.agent);
      return;
    }
    if (event.kind === "remote_call" && event.peerOrigin !== event.origin) {
      span.host = Activity.host(event.peerOrigin);
    }
    const row = Activity.describe(event, span, Activity.who(event.parent, spans));
    if (row) {
      span.entry = Activity.add({ ...row, state: "running", scope: scope });
    }
  }

  /** The row for work that starts, or null for work that needs no row. */
  static describe(event, span, who) {
    switch (event.kind) {
      case "model_call":
        // Another site's agent runs in this page, on the visitor's AI, from that site's file.
        return { ...who, text: event.mock === true ? "Thinking (scripted test model)" : "Thinking", tag: who.host ? "Other site" : "AI" };
      case "tool": {
        span.handoff = HANDOFFS.has(event.toolKind);
        if (span.handoff) {
          return null;
        }
        const name = Activity.name(event.tool).replace(/^website_/, "");
        if (event.toolKind === "unknown") {
          return { ...who, text: `Asked for a tool it doesn't have: ${name}`, tag: "Code" };
        }
        const known = who.host ? "" : TOOLS.get(name);
        return { ...who, text: known || `Used the tool ${name}`, tag: who.host ? "Other site" : "Code" };
      }
      case "remote_fetch": {
        const host = Activity.host(event.peerOrigin);
        return { ...who, text: `Loading ${host}'s agent file`, host: host, tag: "Other site" };
      }
      case "remote_call":
        return { ...who, text: "Asking the other site's agent", host: Activity.host(event.peerOrigin), tag: "Other site" };
      default:
        return null;
    }
  }

  static end(event, spans, scope) {
    const span = spans.get(event.id);
    const noModel = span.kind === "model_call" && event.respModel === RELAY_NOTE_MODEL;
    if (noModel) {
      Activity.markSilent(span, spans);
    }
    // The runtime ends a call to a tool that doesn't exist as if it had worked.
    const failed = event.status === "error" || noModel || span.silent || (span.kind === "tool" && event.toolKind === "unknown");
    if (span.entry) {
      const change = { state: failed ? "failed" : "done", durationMs: Number.isFinite(event.durationMs) ? event.durationMs : null };
      if (noModel) {
        change.text = "No AI model was available to answer";
      } else if (span.kind === "model_call") {
        change.text = failed ? "The AI call failed" : event.interrupted === true ? "Stopped to read your new message" : span.entry.text.replace("Thinking", "Thought");
      } else if (span.kind === "remote_call") {
        change.text = failed ? "The other site's agent gave no answer" : "The other site's agent answered";
      } else if (span.kind === "remote_fetch") {
        change.text = failed ? `Could not load ${span.entry.host}'s agent file` : `Loaded ${span.entry.host}'s agent file`;
      }
      Activity.update(span.entry, change);
    } else if (failed && !span.explained) {
      const text = {
        agent: "Stopped without an answer",
        tool: "The hand-off to the other agent was stopped",
        run: "The message could not be answered",
        compile: "This site's agents could not be loaded",
      }[span.kind];
      if (!text) {
        return;
      }
      const who = span.agent ? Activity.who(event.id, spans) : Activity.who(span.parent, spans);
      Activity.add({ ...who, text: text, tag: "Code", state: "failed", scope: scope });
    }
    // One failure passes up through every span around it. Show it once. A failed tool is
    // where it stops: the agent reads the error and goes on, and may fail later by itself.
    const parent = spans.get(span.parent);
    if (failed && parent && !noModel && span.kind !== "tool") {
      parent.explained = true;
    }
  }

  /** The relay's note comes back as if the other site's agent had answered. It did not. */
  static markSilent(span, spans) {
    let around = span;
    while (around && around.kind !== "remote_call") {
      around = spans.get(around.parent);
    }
    if (around) {
      around.silent = true;
    }
  }

  /** Whose work a span is: the nearest agent around it, and that agent's site if not ours. */
  static who(id, spans) {
    let agent = "";
    let host = "";
    for (let span = spans.get(id); span; span = spans.get(span.parent)) {
      agent ||= span.agent;
      host ||= span.host;
    }
    if (!agent) {
      return { actor: "This page", host: host };
    }
    return { actor: (!host && OUR_AGENTS.get(agent)) || agent, host: host };
  }

  /** A tool or agent name, cut to characters that can't carry markup, links or a layout trick. */
  static name(value) {
    const name = typeof value === "string" ? value.replace(/[^A-Za-z0-9_-]+/g, " ").trim().slice(0, MAX_NAME) : "";
    return name || "unnamed";
  }

  /** A host name. A long one keeps its end, which says whose site it is. */
  static host(value) {
    const host = typeof value === "string" ? value.toLowerCase() : "";
    if (!/^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(:\d+)?$/.test(host)) {
      return "unknown site";
    }
    return host.length > MAX_HOST ? `…${host.slice(1 - MAX_HOST)}` : host;
  }

  // ---------------------------------------------------------------- the list

  static add(fields) {
    const now = performance.now();
    Activity.startedAt ??= now;
    const entry = { atMs: now - Activity.startedAt, host: "", tone: "", scope: "", durationMs: null, ...fields };
    Activity.entries.push(entry);
    if (Activity.list) {
      Activity.draw(entry);
    }
    while (Activity.entries.length > MAX_ROWS) {
      const oldest = Activity.entries.shift();
      Activity.rows.get(oldest)?.row.remove();
      Activity.rows.delete(oldest);
    }
    Activity.follow();
    Activity.onChange?.(entry);
    return entry;
  }

  static update(entry, change) {
    // A row that left the list, by its limit or by clear(), stays away.
    if (!Activity.entries.includes(entry)) {
      return;
    }
    Object.assign(entry, change);
    Activity.fill(entry);
    Activity.follow();
    if (entry === Activity.entries.at(-1)) {
      Activity.onChange?.(entry);
    }
  }

  /** Keep the newest row in view, unless the reader scrolled up. */
  static follow() {
    if (Activity.list && Activity.following) {
      Activity.list.scrollTop = Activity.list.scrollHeight;
    }
  }

  static draw(entry) {
    const parts = { row: document.createElement("li") };
    for (const part of ["time", "actor", "tag", "text", "host", "state"]) {
      parts[part] = document.createElement("span");
      parts[part].className = `activity-${part}`;
      // The spaces keep the words apart when the row is copied or read out.
      parts.row.append(parts[part], " ");
    }
    Activity.rows.set(entry, parts);
    Activity.fill(entry);
    Activity.list.append(parts.row);
  }

  static fill(entry) {
    const parts = Activity.rows.get(entry);
    if (!parts) {
      return;
    }
    parts.row.className = "activity-row";
    parts.row.setAttribute("data-state", entry.state);
    parts.row.setAttribute("data-tag", entry.tag);
    parts.row.setAttribute("data-tone", entry.tone);
    parts.row.setAttribute("data-scope", entry.scope);
    parts.time.textContent = `+${Activity.seconds(entry.atMs)}`;
    parts.actor.textContent = entry.actor;
    parts.tag.textContent = entry.tag;
    parts.text.textContent = entry.text;
    parts.host.textContent = entry.host;
    parts.host.hidden = !entry.host;
    parts.state.textContent = Activity.stateText(entry);
  }

  static stateText(entry) {
    if (entry.tone) {
      return TONES[entry.tone];
    }
    const word = { running: "Working…", done: "Done", failed: "Failed" }[entry.state];
    return entry.durationMs === null ? word : `${word} in ${Activity.seconds(entry.durationMs)}`;
  }

  static seconds(ms) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
}
