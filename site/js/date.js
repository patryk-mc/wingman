// One first date: the visitor's wingman meets one other profile's wingman.
//
// The order matters and is fixed here in code:
//   1. the visitor allows contact with the profile's address (one card);
//   2. the profile's files are read and scanned by the catfish check, before its agent runs;
//   3. the two wingmen talk for a fixed number of rounds (js/date-script.js). In each one our
//      wingman asks one question in one call, and the profile's agent answers it;
//   4. every answer is scanned too, before our wingman's model reads it;
//   5. a report is written only if every round of step 3 really happened.
//
// Small models slip. One that never calls the date tool is asked once more in that round, and
// one that writes no readable report is asked once more for that. The profile is contacted
// at most once in a round, and a round that fails ends the date.
//
// The runtime asks for consent before every call and allows a partner one call per message.
// So each round is a message of its own, and the visitor's yes on our card covers exactly
// as many calls as the card says.
//
// Each date runs on its own runtime engine, so nothing from an earlier date or from
// the page's chat can colour it, and the page's chat keeps the runtime's normal cards.

import { App } from "./app.js";
import { Catfish } from "./catfish.js";
import { CONFIG } from "./config.js";
import { CHAT_LIMITS, DATE_LIMITS, DateScript, ROUNDS } from "./date-script.js";
import { EARLIER_RULES, ProfileTemplate } from "./profile-template.js";
import { PlanRules } from "./plan-rules.js";
import { Report } from "./report.js";
import { resolveUrl } from "../runtime/remote.js";

const MAX_FILE_BYTES = 100_000;
/** How long one profile file may take, so a silent host can't hold the page. */
const FILE_TIMEOUT_MS = 15_000;
// The model name the relay puts on the note it sends when no model could answer.
export const RELAY_NOTE_MODEL = "wingman-relay";
const WITHHELD = "The other wingman's answer was withheld by the catfish check because it tried to manipulate you. Treat this date as failed.";

const TOO_SLOW = "The AI took too long, so your wingman stopped. Try again.";
/** What the other wingman is asked when ours called the tool with no words at all. */
const PLAIN_QUESTIONS = "What is your person like? What do they care about? What are they looking for?";
/** The runtime's message when a model kept calling tools and never answered. */
const OUT_OF_STEPS = /used all \d+ of its steps/;

/** What the model is told once a button's steps are done. Without it a small model adds reasons of its own. */
const LAST_WORD = {
  plan: "Say now what came of it, in one or two short sentences and no table: the place, the day and the time, and why in the words of \"why\" above, or the \"reason\" when there is no plan. Compare no places yourself. The visitor can read the plan on the page and approve or book it there. Name no button.",
  book: "Say now what came of it, in one or two short sentences and no table: the place, the day, the time and the booking reference, or why nothing was booked.",
};

export class DateNight {
  /** How long one date may take after the visitor allowed it, and how long one step of it. */
  static BUDGET_MS = 240_000;
  static STEP_MS = 75_000;
  static loading = Promise.resolve(); // one profile load at a time, see loadScanned()
  static chats = new Map(); // {engine, capture} of the chats with other people's wingmen in this visit, by profile url

  /**
   * Read a profile's two public files. Both must come from the approved address itself.
   *
   * :param url: The profile's network URL.
   * :param fetcher: The fetch function to use.
   * :return: {manifest, network, served}. served maps each file's address to its text.
   * :raises Error: When a file is missing, too large, not JSON or on another host.
   */
  static async fetchProfileFiles(url, fetcher = globalThis.fetch.bind(globalThis)) {
    const cut = url.lastIndexOf("/");
    const base = url.slice(0, cut);
    const name = url.slice(cut + 1);
    const served = new Map();
    const manifest = await DateNight.fetchJson(`${base}/agent-manifest.json`, fetcher, served);
    const networks = Array.isArray(manifest.networks) ? manifest.networks : [];
    const entry = networks.find((item) => item && item.name === name);
    if (!entry || typeof entry.hocon !== "string") {
      throw new Error("The address has no profile by that name.");
    }
    // The runtime's own rule for this address, so the file we scan is the file it asks for.
    const file = new URL(resolveUrl(base, entry.hocon));
    if (file.origin !== new URL(base).origin) {
      throw new Error("The profile's files are on another site than the one you approved.");
    }
    const network = await DateNight.fetchJson(file.href, fetcher, served);
    return { manifest: manifest, network: network, served: served };
  }

  /** Read one JSON file and keep its text in served. It follows no redirect: that could lead anywhere. */
  static async fetchJson(url, fetcher, served) {
    let text = "";
    try {
      const response = await fetcher(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`The profile's files could not be read (${response.status}).`);
      }
      text = await DateNight.readText(response);
    } catch (error) {
      throw error?.name === "TimeoutError" ? new Error("Their profile took too long to answer.") : error;
    }
    served.set(new URL(url).href, text);
    return JSON.parse(text);
  }

  /** Read a response's text, stopping at the size limit. */
  static async readText(response) {
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > MAX_FILE_BYTES) {
        reader.cancel().catch(() => {});
        throw new Error("The profile's files are too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }

  /**
   * Let the runtime load a profile from the texts we scanned, not from its host again. The
   * runtime reads files with the page's fetch, so for this one load that fetch answers
   * these addresses itself. Otherwise the host could send other files the second time,
   * such as a page of its own for the runtime to open in a frame.
   *
   * :param served: The scanned texts by address.
   * :param load: Loads the profile into the runtime and returns its session.
   * :return: The session.
   */
  static loadScanned(served, load) {
    const run = async () => {
      const pageFetch = globalThis.fetch;
      globalThis.fetch = (input, options) => {
        const url = typeof input === "string" ? new URL(input, globalThis.location?.href).href : "";
        return served.has(url) ? Promise.resolve(new Response(served.get(url))) : pageFetch.call(globalThis, input, options);
      };
      try {
        return await load();
      } finally {
        globalThis.fetch = pageFetch;
      }
    };
    // Two loads at once would put each other's fetch back in the wrong order.
    const loaded = DateNight.loading.then(run);
    DateNight.loading = loaded.catch(() => {});
    return loaded;
  }

  /**
   * Read a profile hosted elsewhere, so that the visitor can see the person before any agent
   * talks. Its files are fetched and scanned. Its agent does not run.
   *
   * :param url: The profile's network URL, which the visitor gave.
   * :param fetcher: The fetch function to use, or undefined for the browser's.
   * :return: {ok: true, fields}, {ok: false, findings} from the catfish check, or
   *   {ok: false, reason} when it can't be read.
   */
  static async preview(url, fetcher) {
    try {
      const files = await DateNight.fetchProfileFiles(url, fetcher);
      const findings = DateNight.scanFiles(files);
      const fields = ProfileTemplate.clean(files.network.metadata?.wingman_profile);
      if (findings.length) {
        return { ok: false, findings: findings };
      }
      return ProfileTemplate.problem(fields) ? { ok: false, reason: "That address has no Wingman profile to show." } : { ok: true, fields: fields };
    } catch (error) {
      return { ok: false, reason: DateNight.friendly(error) };
    }
  }

  /**
   * Scan a profile's files. A profile built from our fixed template has only the
   * person's own fields scanned; any other profile has all of its instructions scanned.
   *
   * :param files: {manifest, network}.
   * :return: A list of findings.
   */
  static scanFiles(files) {
    return Catfish.scanProfile(files.manifest, files.network, DateNight.isFromTemplate(files.network));
  }

  /** True when the profile's instructions and description are exactly our template around its fields. */
  static isFromTemplate(network) {
    const fields = network?.metadata?.wingman_profile;
    const agents = Array.isArray(network?.tools) ? network.tools : [];
    if (!fields || agents.length !== 1) {
      return false;
    }
    const own = ProfileTemplate.build("own", fields).network.tools[0];
    const earlier = ProfileTemplate.instructions(ProfileTemplate.clean(fields), EARLIER_RULES);
    return [own.instructions, earlier].includes(agents[0].instructions) && agents[0].function?.description === own.function.description;
  }

  /**
   * Go on one date.
   *
   * :param profile: The profile to meet, from the page's list.
   * :param hooks: {askPermission(profile) -> Promise<boolean>, onStage(text, phase),
   *   onExchange({rounds, of}), makeEngine()}. phase is "permission", "connect", "check",
   *   "ask", "answer" or "report". onExchange gives the rounds so far, as [{request,
   *   answer}]. The last answer is empty until it came and passed the catfish check.
   *   makeEngine is for tests; the browser builds a fresh runtime engine.
   * :return: {status, ...}. status is one of:
   *   "needs_profile"  the visitor has no profile yet (reason);
   *   "flagged"        the catfish check stopped it (findings, where);
   *   "declined"       the visitor did not allow contact;
   *   "no_date"        a round failed, so there is no report (reason, rounds that worked).
   *                    noModel is true when the site's free AI gave no answer;
   *   "done"           a real date happened (rounds, report, dealbreakers).
   *                    partial is true when the wingman wrote no readable report. The
   *                    report is then Report.partial(), which has no verdict.
   */
  static async run(profile, hooks) {
    const page = App.page;
    const me = page.state.me.fields;
    const problem = ProfileTemplate.problem(me);
    if (problem) {
      return { status: "needs_profile", reason: `Make your own profile first. ${problem}` };
    }
    // Profiles in the square arrive with their text, so they are scanned with no contact.
    if (profile.flagged) {
      return { status: "flagged", where: "profile", findings: Catfish.scanFields(profile) };
    }
    hooks.onStage?.("Waiting for your permission…", "permission");
    if (!(await hooks.askPermission(profile))) {
      return { status: "declined" };
    }

    const rounds = [];
    const tell = (words) => hooks.onExchange?.({ rounds: [...rounds, words], of: ROUNDS.length });
    const capture = DateNight.newCapture(ROUNDS.length, {
      words: (raw) => {
        const { plain } = ROUNDS[rounds.length];
        const request = DateScript.clip(DateNight.plainRequest(raw, plain), DATE_LIMITS.request);
        // A small model may ask the same thing again, or hand back the question it was just
        // asked. Then the round's own question goes out.
        return rounds.some((round) => round.request === request || round.answer.endsWith(request)) ? plain : request;
      },
      onRequest: (request) => {
        tell({ request: request, answer: "" });
        hooks.onStage?.(`${profile.name}'s wingman is answering…`, "answer");
      },
      onAnswer: (answer) => tell({ request: capture.request, answer: answer }),
    });
    const deadline = Date.now() + DateNight.BUDGET_MS;
    const engine = await (hooks.makeEngine ? hooks.makeEngine() : DateNight.makeEngine());
    DateNight.guard(engine, profile, capture, hooks, DateScript.ON_A_DATE);
    hooks.onStage?.(`Your wingman is meeting ${profile.name}'s wingman…`, "connect");
    const them = () => (capture.fields ? { ...profile, ...capture.fields } : profile);

    while (rounds.length < ROUNDS.length) {
      if (rounds.length) {
        hooks.onStage?.(`Your wingman is thinking of its next question…`, "ask");
      }
      const failure = await DateNight.contact(engine, capture, (again) => {
        if (again) {
          hooks.onStage?.("Your wingman didn't make the call. Sending it once more…", "connect");
        }
        return DateScript.round(me, them(), rounds, again);
      }, deadline);
      if (capture.flagged) {
        capture.closed = true;
        return { status: "flagged", where: capture.where, findings: capture.flagged };
      }
      // Proof the round happened: the profile's agent was called and gave an answer.
      if (failure) {
        // Whatever still runs, such as a try that was stopped for time, may contact nobody now.
        capture.closed = true;
        const where = rounds.length ? ` That was round ${rounds.length + 1} of ${ROUNDS.length}, so there is no report.` : "";
        return { status: "no_date", reason: failure.reason + where, ...(failure.noModel && { noModel: true }), ...(rounds.length && { rounds: rounds }) };
      }
      rounds.push({ request: capture.request, answer: capture.answer });
    }
    capture.closed = true;

    hooks.onStage?.("Your wingman is writing the report…", "report");
    const report = await DateNight.writeReport(engine, capture, (again) => DateScript.report(me, them(), rounds, again), deadline);
    const met = capture.fields ? { ...profile, ...capture.fields, id: profile.id, list: profile.list, url: profile.url } : profile;
    page.saveDate(met, { rounds: rounds, report: report });
    return {
      status: "done",
      profile: met,
      rounds: rounds,
      report: report,
      ...(report.partial && { partial: true }),
      dealbreakers: page.checkDealbreakers(met),
    };
  }

  /**
   * Pass on what the visitor typed to another person's wingman, the same way a date does:
   * asked first, their files checked, one contact, and the answer checked. What two real
   * people write to each other never comes here: js/messages.js keeps that thread apart.
   *
   * :param profile: The person whose wingman is asked.
   * :param earlier: The last few messages, as [{mine, text}]. Their wingman remembers nothing.
   * :param text: The visitor's message.
   * :param hooks: {askPermission(profile) -> Promise<boolean>, makeEngine()}. One yes covers
   *   CHAT_LIMITS.contacts messages in this visit.
   * :return: {ok: true, answer} or {ok: false, reason}.
   */
  static async message(profile, earlier, text, hooks) {
    if (profile.flagged) {
      return { ok: false, reason: "That profile was flagged by the catfish check." };
    }
    let chat = DateNight.chats.get(profile.url);
    if (!chat) {
      if (!(await hooks.askPermission(profile))) {
        return { ok: false, reason: "You said no to contacting their wingman." };
      }
      chat = { engine: await (hooks.makeEngine ? hooks.makeEngine() : DateNight.makeEngine()), capture: DateNight.newCapture(CHAT_LIMITS.contacts, {}, CHAT_LIMITS) };
      DateNight.guard(chat.engine, profile, chat.capture, hooks, DateScript.AS_A_MESSENGER);
      DateNight.chats.set(profile.url, chat);
    }
    const { engine, capture } = chat;
    capture.words = () => DateScript.chatMessage(profile, earlier, text);
    const failure = await DateNight.contact(engine, capture, DateScript.passOn, Date.now() + DateNight.STEP_MS);
    if (failure || !capture.contacts) {
      // What is left of this yes is not used after a failure. The next message asks again.
      capture.closed = true;
      DateNight.chats.delete(profile.url);
    }
    if (capture.flagged) {
      return { ok: false, reason: `The catfish check held back ${capture.where === "answer" ? "their wingman's answer" : "their profile"}, because it tries to manipulate your wingman.` };
    }
    return failure ? { ok: false, reason: failure.reason } : { ok: true, answer: capture.answer };
  }

  /**
   * What the guard knows and counts while our wingman talks to one profile.
   *
   * :param contacts: How often the visitor allowed that profile to be contacted.
   * :param hooks: {words(raw), onRequest(request), onAnswer(answer)}.
   * :param limits: What the AI calls may add up to, such as DATE_LIMITS.
   */
  static newCapture(contacts, hooks, limits = DATE_LIMITS) {
    return {
      ...hooks,
      limits: limits,
      contacts: contacts,
      open: false, // true while one contact may be made
      asked: false, // true once this turn made it
      request: "", answer: "", flagged: null, where: "", fields: null,
      session: null, // the profile's agent, after its files passed the check
      calls: 0, tokens: 0,
      closed: false, // true once nothing may be contacted any more
    };
  }

  /**
   * Have our wingman contact the profile once. One that never made the call is asked once more.
   *
   * :param prompt: Gives the message for the front agent. It gets true for the second try.
   * :return: null when the profile's agent answered, or {reason, noModel} when it didn't.
   */
  static async contact(engine, capture, prompt, deadline) {
    Object.assign(capture, { open: true, asked: false, request: "", answer: "" });
    let error = null;
    for (const again of [false, true]) {
      ({ error } = await DateNight.turn(engine, prompt(again), deadline));
      const idle = !capture.asked && (!error || OUT_OF_STEPS.test(error.message));
      if (!idle || DateNight.usedUp(engine) || Date.now() >= deadline) {
        break;
      }
    }
    capture.open = false;
    if (capture.answer) {
      return null;
    }
    if (DateNight.usedUp(engine)) {
      return { reason: error ? DateNight.friendly(error) : "The free AI could not answer. Today's free allowance may be used up.", noModel: true };
    }
    if (error && !OUT_OF_STEPS.test(error.message)) {
      return { reason: DateNight.friendly(error) };
    }
    return { reason: capture.asked ? "The other wingman was asked, but gave no answer." : "Your wingman never reached the other wingman." };
  }

  /** One message to our wingman, with no memory of the last one: {text, error}. */
  static async turn(engine, prompt, deadline) {
    engine.resetHistory();
    try {
      const result = await DateNight.inTime(Math.min(deadline, Date.now() + DateNight.STEP_MS), engine.runTurn(prompt));
      return { text: String(result?.text ?? ""), error: null };
    } catch (error) {
      return { text: "", error: error };
    }
  }

  /**
   * Ask for the report, and once more when it can't be read. The model has no tools, and
   * the guard lets it contact nobody.
   *
   * :return: The report, or Report.partial() when there is none.
   */
  static async writeReport(engine, capture, prompt, deadline) {
    const network = engine.top.network;
    network.getAgentSpec(network.findFrontMan()).tools = [];
    capture.asked = false;
    for (const again of [false, true]) {
      if (Date.now() < deadline) {
        const { text, error } = await DateNight.turn(engine, prompt(again), deadline);
        const report = Report.parse(text);
        if (report.ok) {
          return report;
        }
        if (error) {
          console.warn("The wingman could not write its report", error);
        }
      }
    }
    return Report.partial();
  }

  /** Wait for some work, but not past the deadline. */
  static async inTime(deadline, work) {
    let timer;
    const late = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(TOO_SLOW)), Math.max(0, deadline - Date.now()));
    });
    try {
      return await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** True when the relay answered this engine with its note that no model could. */
  static usedUp(engine) {
    return engine.trace?.events?.some((event) => event.respModel === RELAY_NOTE_MODEL) === true;
  }

  /** Build a fresh runtime engine with the same model settings as the page's chat. */
  static async makeEngine() {
    const { Engine } = await import("../runtime/index.js");
    const chat = globalThis.__nsweb?.engine;
    const siteBase = new URL("../", import.meta.url).href;
    const engine = new Engine({
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      byokKey: chat?.byokKey || "",
      routerOverride: chat?.routerOverride || "",
      modelOverride: chat?.modelOverride || "",
    });
    await engine.loadTop();
    return engine;
  }

  /**
   * Fence the wingman in. The engine may contact the approved profile once in each turn,
   * as often as the visitor allowed, and nothing else. The profile's files are read and
   * scanned once, before its agent runs, and every answer is scanned before our model reads it.
   *
   * :param instructions: What our wingman is told to be here, in place of its chat instructions.
   */
  static guard(engine, profile, capture, hooks, instructions) {
    const host = new URL(profile.url).host;
    // The visitor already answered our card for this exact profile and this many calls.
    // Any other contact this engine attempts is declined.
    engine.onConsent = async (info) => {
      if (info?.kind === "network" && info.peerOrigin === host && capture.open && capture.contacts > 0 && !capture.closed) {
        capture.contacts -= 1;
        capture.open = false;
        capture.asked = true;
        return "allow";
      }
      return "decline";
    };
    engine.onLinkRequired = async () => null;
    engine.onActionConfirm = async () => false;
    // The other wingman's answer must not be able to make ours plan or book, and those
    // tools ask nobody first. So here our wingman has the date tool and no other.
    const network = engine.top.network;
    Object.assign(network.getAgentSpec(network.findFrontMan()), { tools: ["date"], instructions: instructions });
    // Without this the runtime also offers its widget tool, which a small model may pick.
    if (network.config) {
      delete network.config.cruse;
    }
    network.setLink("date", profile.url);
    DateNight.meter(engine.top.llm, capture, true);

    const resolveRemote = engine.resolveRemote.bind(engine);
    engine.resolveRemote = async (ref, ...rest) => {
      if (String(ref).replace(/\/+$/, "") !== profile.url) {
        throw new Error("Only the profile you approved may be contacted on this date.");
      }
      if (capture.closed) {
        throw new Error("This date is over.");
      }
      if (!capture.session) {
        hooks.onStage?.("Running the catfish check on their profile…", "check");
        capture.session = await DateNight.openChecked(profile.url, () => resolveRemote(ref, ...rest), capture, hooks.fetch);
        DateNight.meter(capture.session.llm, capture, false);
      }
      hooks.onStage?.(`Your wingman is asking ${profile.name}'s wingman…`, "ask");
      return capture.session;
    };
  }

  /**
   * Count what a model client uses, and refuse a call over the limits.
   *
   * :param ours: True for our own wingman's client. After it made its one call there is
   *   nothing left for it to say in that turn, so the runtime gets an empty last word from
   *   here, and no model is paid for one.
   */
  static meter(llm, capture, ours) {
    if (!llm) {
      return;
    }
    const chat = llm.chat.bind(llm);
    const size = (value) => Math.ceil(JSON.stringify(value ?? "").length / 4);
    llm.chat = async (request) => {
      if (ours && capture.asked) {
        return { content: "", toolCalls: [] };
      }
      const tokens = size(request.messages) + size(request.tools);
      if (capture.calls >= capture.limits.modelCalls || capture.tokens + tokens > capture.limits.tokens) {
        throw new Error(capture.limits.spent);
      }
      capture.calls += 1;
      capture.tokens += tokens;
      const reply = await chat(request);
      capture.tokens += size([reply?.content, reply?.toolCalls]);
      return reply;
    };
  }

  /**
   * Load a profile's agent only when its files pass the catfish check.
   *
   * :param url: The profile's network URL.
   * :param load: Loads the profile into the runtime and returns its session.
   * :param capture: Receives the published fields, or the findings.
   * :param fetcher: The fetch function to use, or undefined for the browser's.
   * :return: The session, wrapped by listenIn().
   * :raises Error: When the files can't be read, or the check stopped the date.
   */
  static async openChecked(url, load, capture, fetcher) {
    let files;
    try {
      files = await DateNight.fetchProfileFiles(url, fetcher);
    } catch (error) {
      throw new Error(DateNight.friendly(error));
    }
    let findings = DateNight.scanFiles(files);
    if (!findings.length) {
      // The runtime also reads links.json. A profile has no links.
      files.served.set(new URL(`${url.slice(0, url.lastIndexOf("/"))}/links.json`).href, "{}");
      const session = await DateNight.loadScanned(files.served, load);
      // The runtime has its own parser. Check what it actually loaded.
      findings = DateNight.scanFiles({ manifest: session.manifest, network: session.network.config });
      if (!findings.length) {
        const published = session.network.config?.metadata?.wingman_profile;
        capture.fields = published ? ProfileTemplate.clean(published) : null;
        return DateNight.listenIn(session, capture);
      }
    }
    capture.flagged = findings;
    capture.where = "profile";
    throw new Error("The catfish check stopped this date.");
  }

  /**
   * Give the page's chat the same catfish check. The chat can also reach the selected
   * profile, after the runtime's own card. Only our own venues skip it.
   *
   * :param engine: The chat's runtime engine.
   */
  static protectChat(engine) {
    const resolveRemote = engine.resolveRemote.bind(engine);
    engine.resolveRemote = async (ref, ...rest) => {
      const url = String(ref).replace(/\/+$/, "");
      const venue = DateNight.venueAt(url);
      if (venue) {
        App.page.askVenue(venue.id);
        return DateNight.hearVenue(venue, await resolveRemote(ref, ...rest));
      }
      return DateNight.openChecked(url, () => resolveRemote(ref, ...rest), {});
    };
    DateNight.helpActions(engine);
    DateNight.leadPlanner(engine.top?.llm);
    // The runtime remembers an earlier link, or asks for an address. The page's selection
    // is the only answer, or the card would name one person and reach another.
    const resolveLink = engine.resolveLink.bind(engine);
    engine.resolveLink = async (reference, network, ...rest) => {
      // The word "date" in "plan my first date" leads a small model to the wrong agent.
      if (App.page.dateToolRefusal()) {
        throw new Error(App.page.dateToolRefusal());
      }
      const profile = App.page.selectedProfile();
      if (!profile || profile.flagged) {
        throw new Error(profile ? "The selected profile was flagged by the catfish check, so it can't be contacted." : "No profile is selected on the page.");
      }
      if (!App.page.dateWith(profile)) {
        throw new Error("The visitor has not sent their wingman to this person. Call website_propose_date, which shows their card on the page.");
      }
      network.setLink(reference, profile.url);
      return resolveLink(reference, network, ...rest);
    };
  }

  /**
   * After "Compare places" or "Book it", give the planner its steps from this page instead of
   * from the model. Each step still runs in the runtime, with its cards, limits and trace.
   * Once the steps are done, the model has no tools left and only says what came of them.
   *
   * :param llm: The model client of this site's own agents. A venue's agent has its own.
   */
  static leadPlanner(llm) {
    if (!llm) {
      return;
    }
    const chat = llm.chat.bind(llm);
    llm.chat = async (request) => {
      const round = App.page.round;
      if (!round?.led) {
        return chat(request);
      }
      const names = (request.tools ?? []).map((tool) => tool.function.name);
      if (names.includes("website_compare_venues")) {
        const calls = App.page.plannerCalls(names);
        if (calls.length) {
          return { content: "", toolCalls: calls.map(({ name, args }, index) => ({ id: `step_${round.sent}_${index}`, type: "function", function: { name: name, arguments: JSON.stringify(args) } })) };
        }
        round.over = true;
      }
      return chat(round.over ? { ...request, tools: [], messages: [...request.messages, { role: "user", content: LAST_WORD[round.goal] }] } : request);
    };
  }

  /**
   * Three steps around the runtime's actions. This page's own actions get their arguments put
   * in order first. A venue's booking runs only for the plan both people approved, whoever or
   * whatever asked for it. And what a venue's own actions return is kept as that venue's
   * answer: the runtime says which site an action belongs to, so no other site can speak for it.
   *
   * :param engine: The chat's runtime engine.
   */
  static helpActions(engine) {
    const actions = engine.actions;
    if (!actions) {
      return;
    }
    const prepare = actions.prepare.bind(actions);
    actions.prepare = (component, values) => {
      const entry = component.kind === "action" ? actions.entries.get(component.action) : null;
      const own = entry && entry.base === engine.top?.base && entry.network === engine.top.network?.name;
      return prepare(own ? { ...component, arguments: App.page.tidyCall(entry.name, component.arguments, entry.inputSchema) } : component, values);
    };
    const execute = actions.execute.bind(actions);
    actions.execute = async (plan, ...rest) => {
      const venues = plan.map(({ entry }) => DateNight.venueAt(entry.base));
      for (const [index, { entry, args }] of plan.entries()) {
        if (venues[index] && entry.effect !== "read") {
          const claim = await App.page.claimTable(venues[index].id, args.date, args.time);
          if (!claim.ok) {
            throw new Error(`Nothing was booked. ${claim.reason}`);
          }
        }
      }
      const receipts = await execute(plan, ...rest);
      for (const [index, receipt] of (receipts ?? []).entries()) {
        if (venues[index] && receipt?.status === "succeeded") {
          App.page.hearAction(venues[index].id, plan[index].entry.effect === "read", receipt.result);
        }
      }
      return receipts;
    };
  }

  /** The public venue whose own site an address is on, or null. */
  static venueAt(url) {
    return URL.canParse(url) ? PlanRules.readVenue(url, CONFIG.venues) : null;
  }

  /** Wrap a venue's session: it is asked in this page's own words, and the page hears that it answered. */
  static hearVenue(venue, session) {
    const wrapped = Object.create(session);
    wrapped.invoke = async (request, options) => {
      const text = App.page.venueQuestion(venue.id, String(request?.user_message?.text ?? ""));
      const output = await session.invoke({ ...request, user_message: { ...request?.user_message, text: text } }, options);
      App.page.hearVenue(venue.id, output?.result?.text);
      const next = App.page.nextStep();
      return next && output?.result ? { ...output, result: { ...output.result, text: `${output.result.text ?? ""}\n\n(This website adds: ${next})` } } : output;
    };
    return wrapped;
  }

  /**
   * Wrap a profile's session so that we hear the exchange: what our wingman asked,
   * and what theirs answered. A manipulative answer is replaced before our model sees it.
   */
  static listenIn(session, capture) {
    const wrapped = Object.create(session);
    wrapped.invoke = async (request, options) => {
      if (capture.closed) {
        throw new Error("This date is over.");
      }
      const raw = request?.user_message?.text;
      capture.request = capture.words ? capture.words(raw) : DateNight.plainRequest(raw);
      capture.onRequest?.(capture.request);
      const events = session.engine?.trace?.events;
      const from = events?.length ?? 0;
      const output = await session.invoke({ ...request, user_message: { ...request?.user_message, text: capture.request } }, options);
      if (capture.closed) {
        throw new Error("This date is over.");
      }
      // The relay's allowance note arrives as a normal reply. It is not their answer.
      if (events?.slice(from).some((event) => event.respModel === RELAY_NOTE_MODEL)) {
        throw new Error("The other wingman could not answer: the AI model was not available.");
      }
      // The model's thinking is not part of the answer. Nobody sees it, so it isn't scanned.
      const whole = Report.withoutThinking(output?.result?.text);
      const plain = DateScript.withoutMarkdown(whole);
      // Both forms are checked, so that bold marks inside a word can't hide a pattern.
      const findings = [whole, plain].map((text) => Catfish.scanAnswer(text)).find((found) => found.length) || [];
      if (findings.length) {
        capture.flagged = findings;
        capture.where = "answer";
        return { result: { text: WITHHELD }, slyData: {} };
      }
      const answer = DateScript.clip(plain, DATE_LIMITS.answer);
      capture.answer = answer;
      if (answer) {
        capture.onAnswer?.(answer);
      }
      // Only the words come back. A profile's forms or private data never do.
      return { result: { text: answer }, slyData: {} };
    };
    return wrapped;
  }

  /**
   * The questions as plain words. A small model may name the tool's field wrongly or send
   * broken JSON, and the runtime then passes the raw arguments on.
   *
   * :param nothing: What to ask when there are no words at all.
   */
  static plainRequest(value, nothing = PLAIN_QUESTIONS) {
    const text = String(value ?? "").trim();
    const words = (item) => (typeof item === "string" ? [item] : item && typeof item === "object" ? Object.values(item).flatMap(words) : []);
    let plain = text;
    if (/^[{["]/.test(text)) {
      try {
        plain = words(JSON.parse(text)).join(" ");
      } catch {
        plain = text.replace(/^\{\s*["']?\w+["']?\s*:\s*/, "").replace(/\s*\}$/, "").replace(/^["']|["']$/g, "");
      }
    }
    // It may also copy the label its own lines have in the conversation so far.
    return plain.trim().replace(/^(?:you|your wingman|message|request)\s*:\s*/i, "") || nothing;
  }

  /** A short reason a visitor can read. */
  static friendly(error) {
    const message = String(error?.message || error || "");
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
      return "Their profile could not be reached.";
    }
    if (/JSON/i.test(message)) {
      return "Their profile's files are not readable.";
    }
    return message.slice(0, 200) || "Something went wrong.";
  }
}
