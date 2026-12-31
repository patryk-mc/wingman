// Draws the page: profile maker, dealbreakers, the square, the date and its report,
// mutual yes, sharing, the plan. It calls only the page object's methods (js/app.js)
// and the date flow (js/date.js). Text from profiles is always set as text, never as
// HTML, because it is written by other people.

import { App, STORAGE_KEY, WingmanPage } from "./app.js";
import { Catfish } from "./catfish.js";
import { DateNight } from "./date.js";
import { DEALBREAKERS } from "./dealbreakers.js";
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

  static start() {
    const page = App.page;
    page.onChange(PageUi.render);
    PageUi.render();
    page.refreshProfiles().then(PageUi.render);
    // Another tab may publish or delete the profile. Its owner token must not be lost.
    globalThis.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) {
        page.reload();
      }
    });
  }

  static render() {
    PageUi.renderRole();
    PageUi.renderProfile();
    PageUi.renderDealbreakers();
    PageUi.renderSquare();
    PageUi.renderDate();
    PageUi.renderPlan();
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
      host.replaceChildren(...[].concat(children).filter(Boolean));
    }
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
    const noProfile = Boolean(ProfileTemplate.problem(page.state.me.fields));
    PageUi.mount("role-switch", [
      // A first-time visitor can skip the profile form and go straight to a date.
      noProfile ? el("button", { type: "button", class: "primary", text: "Try it now with a sample profile", onclick: PageUi.quickStart }) : null,
      el("p", { class: "demo-note", text: "Demo mode: the people in the square are made up, so you can play both sides. Switch to see what your match sees." }),
      el("div", { class: "role-buttons", role: "group", "aria-label": "Who you are playing" }, [
        el("button", { type: "button", class: role === "you" ? "on" : "", "aria-pressed": String(role === "you"), text: "You", onclick: () => PageUi.setRole("you") }),
        el("button", { type: "button", class: role === "match" ? "on" : "", "aria-pressed": String(role === "match"), disabled: !demo, text: `Your match (${matchName}, fictional)`, onclick: () => PageUi.setRole("match") }),
      ]),
    ]);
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
    const form = el("form", { class: "profile-form", onsubmit: PageUi.saveProfile });
    for (const [key, spec] of Object.entries(TEXT_FIELDS)) {
      const long = spec.max > 60;
      const input = el(long ? "textarea" : "input", { name: key, maxlength: String(spec.max), rows: long ? "3" : null });
      input.value = fields[key] || "";
      form.append(el("label", {}, [el("span", { text: spec.label }), input]));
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
      el("ol", { class: "steps" }, [
        el("li", {}, [
          el("p", { text: "Copy this message and paste it into the AI assistant you already use." }),
          prompt,
          el("button", { type: "button", class: "quiet", text: "Copy the message", onclick: () => PageUi.copy(ASSISTANT_PROMPT, "profile") }),
        ]),
        el("li", {}, [
          el("p", { text: "Paste its answer here." }),
          answer,
          el("button", { type: "button", class: "quiet", text: "Fill in my profile from this", onclick: () => PageUi.readAnswer(answer.value) }),
        ]),
        el("li", {}, [el("p", { text: "Check it, change anything, and save. It stays in this browser until you publish." }), form]),
        el("li", {}, [el("p", { text: "Publish it, if you want real people's wingmen to meet yours." }), publish]),
      ]),
      el("p", { class: "status", role: "status", text: PageUi.notice.profile || "" }),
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
    App.page.setMyFields(PageUi.formFields(event.target));
    PageUi.say("profile", "Saved in this browser.");
  }

  static useSample() {
    PageUi.drawn.profile = ""; // replace unsaved typing too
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
    const list = el("div", { class: "checks" });
    for (const [id, rule] of Object.entries(DEALBREAKERS)) {
      const box = el("input", { type: "checkbox", value: id, onchange: PageUi.saveDealbreakers });
      box.checked = chosen.includes(id);
      list.append(el("label", { class: "check" }, [box, el("span", { text: rule.label })]));
    }
    PageUi.mount("dealbreakers", [
      el("p", { class: "small", text: "These stay in this browser. They are checked by code on this page and are never sent to an AI model, another site or our server." }),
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
      const selected = profile.id === page.state.selected;
      const tags = [];
      if (profile.fictional) {
        tags.push(el("span", { class: "tag", text: "Fictional" }));
      }
      if (profile.list === "outside") {
        tags.push(el("span", { class: "tag", text: `Hosted at ${profile.host || new URL(profile.url).host}` }));
      }
      if (profile.flagged) {
        tags.push(el("span", { class: "tag warn", text: "Flagged by the catfish check" }));
      }
      if (page.dateWith(profile)) {
        tags.push(el("span", { class: "tag ok", text: "Date done" }));
      }
      cards.append(el("button", {
        type: "button",
        class: `card${selected ? " on" : ""}`,
        "aria-pressed": String(selected),
        onclick: () => PageUi.pick(profile.id),
      }, [
        el("strong", { text: `${profile.name}${profile.city ? `, ${profile.city}` : ""}` }),
        el("span", { class: "tags" }, tags),
        el("span", { class: "about", text: profile.flagged ? "Text hidden." : profile.about || "Profile hosted on another site. Its text is read after you allow contact." }),
      ]));
    }
    const address = el("input", { type: "url", id: "outside-url", placeholder: "https://someone.example/their_profile", "aria-label": "Address of a profile hosted elsewhere" });
    PageUi.mount("square", [
      el("p", { class: "small", text: page.squareReached ? "Loaded from the square." : "The square could not be reached, so this is the built-in demo list." }),
      cards,
      el("div", { class: "outside" }, [
        el("p", { text: "Profiles don't have to live here. Add one hosted on any website by its address:" }),
        el("div", { class: "row" }, [address, el("button", { type: "button", class: "quiet", text: "Add this profile", onclick: () => PageUi.addOutside(address.value) })]),
        el("p", { class: "status", role: "status", text: PageUi.notice.square || "" }),
      ]),
    ]);
  }

  static pick(id) {
    PageUi.stage = "";
    App.page.select(id);
  }

  static addOutside(address) {
    const result = App.page.addOutsideProfile(address);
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
    const parts = [];
    const outcome = PageUi.last && PageUi.last.url === profile.url ? PageUi.last.outcome : null;
    const date = page.dateWith(profile);
    const role = PageUi.role();

    if (role === "match") {
      parts.push(el("p", { class: "demo-note", text: `You are now playing ${profile.name}, a made-up person. This is what they would see after their own wingman's date.` }));
    } else {
      parts.push(el("button", {
        type: "button",
        class: "primary",
        id: "send-wingman",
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
    parts.push(el("div", { id: "permission" }, [PageUi.permission?.card]));
    parts.push(el("p", { class: "status", role: "status", text: PageUi.stage }));

    if (outcome && outcome.status === "flagged") {
      parts.push(PageUi.flaggedCard(profile, outcome));
    } else if (outcome && outcome.status === "no_date") {
      parts.push(el("div", { class: "panel warn" }, [
        el("h3", { text: "The date didn't happen. Try again." }),
        el("p", { text: outcome.reason }),
        el("p", { class: "small", text: "Wingman only shows a report when the other wingman was really reached and answered." }),
      ]));
    } else if (outcome && outcome.status === "needs_profile") {
      parts.push(el("div", { class: "panel warn" }, [el("p", { text: outcome.reason })]));
    } else if (outcome && outcome.status === "declined") {
      parts.push(el("div", { class: "panel" }, [el("p", { text: "You didn't allow contact, so nothing was fetched and no date happened." })]));
    }

    if (date && !(outcome && outcome.status === "flagged")) {
      parts.push(PageUi.transcript(profile, date));
      parts.push(PageUi.reportCard(profile, date));
      parts.push(PageUi.yesPanel(profile));
    }
    PageUi.mount("date", parts);
  }

  static flaggedCard(profile, outcome) {
    const findings = outcome.findings && outcome.findings.length ? outcome.findings : Catfish.scanFields(profile);
    const where = outcome.where === "answer" ? "Their wingman's answer" : "Their profile";
    const list = el("ul");
    for (const finding of findings) {
      list.append(el("li", {}, [
        el("span", { text: `It ${finding.why}` }),
        finding.excerpt ? el("code", { text: ` “${finding.excerpt}”` }) : null,
      ]));
    }
    return el("div", { class: "panel warn catfish" }, [
      el("h3", { text: "Catfish check: this date was stopped" }),
      el("p", { text: `${where} tried to manipulate your wingman, so no report was written.` }),
      list,
      el("p", { class: "small", text: "This check is plain code, not AI. It can miss things, and it does not verify who anyone is." }),
    ]);
  }

  static transcript(profile, date) {
    return el("div", { class: "chatlog", "aria-label": "The date" }, [
      el("div", { class: "bubble mine" }, [el("span", { class: "who", text: "Your wingman" }), el("p", { text: date.request })]),
      el("div", { class: "bubble theirs" }, [el("span", { class: "who", text: `${profile.name}'s wingman` }), el("p", { text: date.answer })]),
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
    const talk = el("ul");
    for (const topic of report.talk) {
      talk.append(el("li", { text: topic }));
    }
    const yes = report.verdict === "coffee";
    return el("div", { class: `panel report ${yes ? "yes" : "no"}` }, [
      el("h3", { text: `Date report: ${profile.name}` }),
      el("p", { class: "verdict", text: yes ? "Your wingman says: worth a coffee." : "Your wingman says: probably not." }),
      el("p", { text: report.why }),
      el("dl", {}, [
        el("dt", { text: "Dealbreakers (checked by code on this page)" }), el("dd", { class: `deal ${deal.status}`, text: dealText }),
        el("dt", { text: "What you have in common" }), el("dd", { text: report.common }),
        el("dt", { text: "Three things you'd talk about" }), el("dd", {}, [talk]),
        el("dt", { text: "What it can't know" }), el("dd", { text: report.unknown || "Anything the two profiles don't say." }),
      ]),
      el("p", { class: "small", text: `Based only on your profile and ${profile.name}'s published profile. Both wingmen ran in your browser. ${profile.name}'s wingman is their published instructions, not ${profile.name}. No score, no promises.` }),
    ]);
  }

  static yesPanel(profile) {
    const page = App.page;
    const yes = page.yesState(profile);
    const role = PageUi.role();
    const parts = [el("h3", { text: "Do you want to meet?" })];
    if (yes.mutual) {
      parts.push(el("p", { class: "mutual", text: `It's a mutual yes. You and ${profile.name} both want to meet.` }));
    } else if (role === "match") {
      parts.push(yes.match
        ? el("p", { text: `${profile.name} said yes. Switch back to “You”.` })
        : el("button", { type: "button", text: `Say yes as ${profile.name}`, onclick: () => PageUi.sayYes(profile, "match") }));
    } else if (yes.you) {
      parts.push(el("p", { text: WingmanPage.isDemo(profile)
        ? `You said yes. ${profile.name} is told nothing unless they say yes too. Switch to “Your match” to play their side.`
        : `You said yes. ${profile.name} is told nothing unless they say yes too.` }));
      if (!WingmanPage.isDemo(profile)) {
        parts.push(el("button", { type: "button", class: "quiet", text: "Check whether it's mutual", onclick: () => PageUi.checkMutual(profile) }));
      }
    } else {
      parts.push(el("button", { type: "button", text: `Say yes to meeting ${profile.name}`, onclick: () => PageUi.sayYes(profile, "you") }));
      parts.push(el("p", { class: "small", text: "Nobody is told about a no. A yes is only revealed when it is mutual. Our server can see a one-sided yes; the other person can't." }));
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.yes || "" }));
    return el("div", { class: "panel" }, parts);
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
        el("p", { text: outside
          ? `Their profile is hosted on another site: ${host}. If you allow it, this page fetches the profile from there, runs the catfish check on it, and then their wingman answers your wingman's questions, all in your browser.`
          : `Their profile is in the square at ${host}. If you allow it, this page loads their wingman from there and it answers your wingman's questions, all in your browser.` }),
        el("p", { class: "small", text: "Your wingman's questions include a one-sentence introduction from your profile. Your dealbreakers are not sent anywhere." }),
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
      card.querySelector("#permission-allow").focus();
    });
  }

  static async goOnDate(profile) {
    if (PageUi.busy) {
      return;
    }
    PageUi.busy = true;
    PageUi.last = null;
    PageUi.stage = "";
    PageUi.render();
    let outcome;
    try {
      outcome = await DateNight.run(profile, {
        askPermission: PageUi.askPermission,
        onStage: (text) => {
          PageUi.stage = text;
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
  }

  // ------------------------------------------------------------ sharing and the plan

  static renderPlan() {
    const page = App.page;
    const profile = page.selectedProfile();
    if (!profile || !page.yesState(profile).mutual) {
      PageUi.mount("plan", [el("p", { text: "Planning opens after a mutual yes." })]);
      return;
    }
    const role = PageUi.role();
    const shared = page.sharedWith(profile);
    const mine = role === "match" ? shared.match : shared.you;
    const plan = page.planWith(profile);
    const parts = [];

    if (plan && plan.status === "booked") {
      parts.push(PageUi.planCard(profile, plan, role));
      parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
      PageUi.mount("plan", parts);
      return;
    }

    if (!mine) {
      parts.push(PageUi.shareForm(profile, role));
    } else {
      parts.push(el("p", { text: role === "match" ? `${profile.name} shared their free times, budget and area.` : "You shared your free times, budget and area." }));
    }
    if (shared.you && shared.match) {
      const times = page.candidates(profile);
      if (!times.length) {
        parts.push(el("p", { class: "warn", text: "You two have no free time in common. Cancel and share different times." }));
        parts.push(el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(profile.id)) }));
      } else if (!plan) {
        parts.push(el("p", { text: `Both free: ${times.map((time) => `${time.label} (${time.date})`).join(", ")}.` }));
        parts.push(el("button", { type: "button", class: "primary", id: "plan-date", text: "Ask the wingmen to plan the date", onclick: () => PageUi.askPlan(profile, times[0]) }));
        parts.push(el("p", { class: "small", text: "This asks the planner in the chat below. It will ask Juniper Café's agent what's free, after you allow that on a card. Code on this page then checks the plan." }));
      }
    } else if (mine) {
      parts.push(el("p", { text: WingmanPage.isDemo(profile)
        ? `Waiting for the other side. Switch to “${role === "match" ? "You" : "Your match"}” to share theirs.`
        : `Waiting for ${profile.name} to share theirs.` }));
    }
    if (plan) {
      parts.push(PageUi.planCard(profile, plan, role));
    }
    // A real match shares, plans, approves and books in their own browser.
    if (mine && !WingmanPage.isDemo(profile)) {
      parts.push(el("button", { type: "button", class: "quiet", text: "Check again", onclick: () => PageUi.showResult(App.page.refreshMatch(profile.id)) }));
    }
    parts.push(el("p", { class: "status", role: "status", text: PageUi.notice.plan || "" }));
    PageUi.mount("plan", parts);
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
      const box = el("input", { type: "checkbox", name: "times", value: id });
      box.checked = preset.times.includes(id);
      times.append(el("label", { class: "check" }, [box, el("span", { text: slot.label })]));
    }
    const budget = el("input", { type: "number", name: "budget", min: "1", max: "200", value: String(preset.budget) });
    const area = el("select", { name: "area" });
    for (const name of AREAS) {
      area.append(el("option", { value: name, text: name }));
    }
    area.value = preset.area;
    return el("form", { class: "share-form", onsubmit: (event) => PageUi.share(event, profile, role) }, [
      el("h3", { text: role === "match" ? `Choose what ${profile.name} shares` : "Choose what you share for planning" }),
      el("p", { class: "small", text: "Only what you tick here is shared with the other person's wingman, and only for this plan. It is deleted when the date is booked or cancelled, or after about seven days for a real match. The planner's AI model sees the times you share in common, the lower budget and both areas." }),
      el("fieldset", {}, [el("legend", { text: "When you're free" }), times]),
      el("label", {}, [el("span", { text: "Budget per person" }), budget]),
      el("label", {}, [el("span", { text: "Area" }), area]),
      el("button", { type: "submit", text: "Share these" }),
    ]);
  }

  static async share(event, profile, role) {
    event.preventDefault();
    const data = new FormData(event.target);
    const result = await App.page.share(profile.id, { times: data.getAll("times"), budget: data.get("budget"), area: data.get("area") }, role);
    PageUi.say("plan", result.ok ? "" : result.reason);
  }

  static sendToChat(text) {
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send || input.disabled) {
      PageUi.say("plan", "The assistant isn't ready. Try again in a moment.");
      return;
    }
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // The visitor's own message must not carry another person's words, so it has one word of
  // their name at most.
  static askPlan(profile, time) {
    PageUi.sendToChat(`Plan my first date with ${profile.name.split(" ")[0]} (profile id ${profile.id}). We are both free on ${time.label}, ${time.date}, between ${time.from} and ${time.to} (slot ${time.slot}). Ask the café what is free then for two and what it costs, then propose a plan.`);
  }

  static async askBooking(profile, plan) {
    if (!WingmanPage.isDemo(profile)) {
      // They may have changed, cancelled or booked it. Look before the café holds a table.
      await PageUi.showResult(App.page.refreshMatch(profile.id));
      const now = App.page.planWith(profile);
      if (now?.status !== "proposed" || !now.approved.you || !now.approved.match) {
        return;
      }
      plan = now;
    }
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
      el("h3", { text: booked ? "Your first date is booked" : "The plan" }),
      el("dl", {}, [
        el("dt", { text: "Where" }), el("dd", { text: `${plan.venueName}, ${plan.area} (a public place, fictional for this demo)` }),
        el("dt", { text: "When" }), el("dd", { text: `${plan.date} at ${plan.time}` }),
        el("dt", { text: "About" }), el("dd", { text: `${plan.pricePerPerson} per person` }),
      ]),
    ];
    if (booked) {
      parts.push(el("p", { text: `Booking reference: ${plan.reference}. The date preferences you both shared have been deleted.` }));
    } else {
      const me = role === "match" ? "match" : "you";
      parts.push(el("p", { text: WingmanPage.isDemo(profile)
        ? `Approved by you: ${plan.approved.you ? "yes" : "not yet"}. Approved by ${profile.name}: ${plan.approved.match ? "yes" : "not yet"}.`
        : PageUi.approvalText(profile, plan.approved) }));
      if (!plan.approved[me]) {
        parts.push(el("button", { type: "button", text: role === "match" ? `Approve as ${profile.name}` : "Approve this plan", onclick: () => PageUi.showResult(App.page.approvePlan(profile.id, me)) }));
      }
      if (plan.approved.you && plan.approved.match && role === "you") {
        parts.push(el("button", { type: "button", class: "primary", id: "book-date", text: "Book the table", onclick: () => PageUi.askBooking(profile, plan) }));
        parts.push(el("p", { class: "small", text: "The café opens its own window. You type a first name there and confirm. Wingman never sees it." }));
      }
    }
    parts.push(el("div", { class: "row" }, [
      el("button", { type: "button", class: "quiet", text: "Share with a friend", onclick: () => PageUi.shareWithFriend(profile) }),
      booked ? null : el("button", { type: "button", class: "quiet", text: "Cancel, no reason needed", onclick: () => PageUi.showResult(App.page.cancelPlan(profile.id)) }),
    ]));
    parts.push(el("p", { class: "small", text: "Safety rules, enforced by code: a public venue during opening hours; no surnames, phone numbers or home addresses exchanged; both approve; either can cancel until the table is booked. This does not verify who anyone is and does not make a date safe." }));
    return el("div", { class: "panel plan" }, parts);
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
