// Mounts the assistant inside the page, then draws the page. Load it with:
//   <script type="module" src="site.js"></script>
import { Activity } from "./js/activity.js";
import { AiChoice } from "./js/ai-choice.js";
import { App } from "./js/app.js";
import { CONFIG } from "./js/config.js";
import { DateNight, RELAY_NOTE_MODEL } from "./js/date.js";
import { Drawer } from "./js/drawer.js";
import { PageUi } from "./js/ui.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the visitor.
 */
export class AssistantMount {
  /**
   * The first chat message: what the assistant can do here.
   */
  static GREETING = "Hi, I'm your wingman. Ask me to find you someone. You see them first, and if you like them I go and meet their wingman. The drawn people here are made up.";

  /**
   * The confirmation dialog's words for each irreversible action.
   */
  static DIALOGS = {
    send_yes: {
      title: "Say yes to meeting this person?",
      sentence: "We will record your yes. It can't be taken back. They are told only if they say yes too.",
      confirm: "Say yes",
      decline: "Don't say yes",
    },
  };

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#wingman-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      DateNight.protectChat(booted.engine);
      Activity.attach(booted.trace, "chat");
      AssistantMount.follow(booted.trace);
      PageUi.watchTurn();
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Assistant needs your AI provider key. Add it in the AI settings tab."
        : "Assistant connected to this page.";
      // The stylesheet hides the line once it has nothing left to say.
      status.dataset.state = needsKey ? "key" : "ok";
      document.body.dataset.ai = needsKey ? "key" : booted.engine.publisherFundedLLM ? "free" : "own";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Open the drawer for each card that waits in the chat, and show on the page's lines
   * when the chat's agents really talk to another site's agent.
   *
   * :param trace: The runtime's trace bus.
   */
  static follow(trace) {
    Drawer.onCard = (card) => {
      if (card.matches(".ns-action-window")) {
        PageUi.setContact("window", App.page.planWith(App.page.selectedProfile())?.venue ?? "");
      }
      AssistantMount.focusConsentCard();
      Drawer.showNewest();
    };
    Drawer.watchCards();
    trace.addEventListener("event", (event) => {
      const { kind, phase, status, peerOrigin, respModel } = event.detail;
      // The relay's note that the free AI could not answer points to the visitor's own key.
      if (kind === "model_call" && phase === "end" && respModel === RELAY_NOTE_MODEL) {
        // On a phone the chat covers the page, and its own link to the settings is in view.
        if (Drawer.isPinned()) {
          PageUi.show("settings");
        }
        Drawer.showNewest();
      }
      if (kind === "remote_call" && phase === "start") {
        PageUi.setContact("ask", AssistantMount.venueOn(peerOrigin));
      } else if ((kind === "remote_call" || kind === "remote_fetch") && phase === "end" && status === "error") {
        PageUi.setContact("failed", AssistantMount.venueOn(peerOrigin));
      } else if (kind === "remote_call" && phase === "end") {
        PageUi.setContact("done", AssistantMount.venueOn(peerOrigin));
      }
    });
  }

  /** The id of the public venue on a host, or "" for anyone else's site. */
  static venueOn(host) {
    return Object.values(CONFIG.venues).find((venue) => new URL(venue.page).host === host)?.id ?? "";
  }

  /**
   * Tell whether the chat needs the visitor's key before it can answer. This is the same
   * test as the runtime's "API key required" badge in runtime/ui.js.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Replace the runtime's general first chat message with GREETING. "New chat" keeps the
   * first message, so the greeting stays for the whole visit.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Ask the visitor to confirm actions before they run. One of this page's actions listed
   * in DIALOGS gets this page's dialog. Anything else, such as a partner site's action,
   * gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation, each with action, origin, effect
   *   and arguments.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason, when its own check refuses the action, or when a
   *   chat form bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    // This page's dialog shows one action with its details and runs the site's own check.
    // A chat form that bundles such an action with others would skip both, so nothing
    // runs.
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    // A partner's action can have the same name as one of this page's. It gets the
    // runtime's dialog, which names the partner's origin, and this page's check never runs.
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        // A dialog would offer a button that cannot work. The runtime runs nothing
        // and gives the agent this reason as an "Error from tool" message.
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   * Focus the card while it waits, then put focus back in the chat.
   *
   * :param info: What the card shows, such as the partner's label and host and the request.
   * :return: The card's answer, unchanged: "allow", "always" or "decline". The runtime
   *   declines the call when this returns anything else.
   */
  static async consent(info) {
    const venue = AssistantMount.venueOn(info?.peerOrigin);
    const asked = venue ? App.page.venueCard(venue, info.requestText) : {};
    if (asked.answer) {
      return asked.answer;
    }
    // defaultConsent() adds the card at once. The card has no role, and the stylesheet
    // hides the status line while it waits, so name the card and focus its title.
    const answer = AssistantMount.defaultConsent(venue ? AssistantMount.nameVenues(info, venue, asked.venues) : AssistantMount.nameDate(info));
    AssistantMount.focusConsentCard();
    PageUi.setContact("wait", venue);
    const decision = await answer;
    if (venue) {
      App.page.answerVenueCard(decision);
    }
    if (decision === "decline") {
      PageUi.setContact("declined", venue);
    }
    // Answering the card removes its buttons, so focus may fall to the page body.
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the person on a card for the "date" link, which the runtime calls only "date".
   *
   * :param info: What the card shows.
   * :return: The same details, with the selected profile's name when the card is for it.
   */
  static nameDate(info) {
    const profile = App.page.selectedProfile();
    if (info?.peerLabel !== "date" || !profile || new URL(profile.url).host !== info.peerOrigin) {
      return info;
    }
    return { ...info, peerLabel: `${profile.name}'s wingman` };
  }

  /**
   * The card for one or more venues: their names and sites, and the exact words they get.
   *
   * :param info: What the card shows.
   * :param venue: The id of the venue that is asked first.
   * :param venues: All the venues this one answer covers.
   * :return: The same details for all of them.
   */
  static nameVenues(info, venue, venues) {
    const names = venues.map(({ name }) => name);
    return {
      ...info,
      peerLabel: `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} (fictional)`,
      peerOrigin: venues.map(({ page }) => new URL(page).host).join(", "),
      requestText: App.page.venueQuestion(venue, info.requestText),
    };
  }

  /**
   * Name the newest consent card after its title, for screen readers. Move focus to that
   * title when focus is in the chat or on the page body, not from the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    // The runtime starts the title with a chain emoji.
    if (title.firstChild?.nodeType === 3) {
      title.firstChild.textContent = title.firstChild.textContent.replace(/^\u{1f517}\s*/u, "");
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing in the page's own form keeps focus, and their keystrokes.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    // tabIndex -1 lets the title take focus. Enter cannot activate a title, so a stray
    // Enter answers nothing.
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words from DIALOGS, the readable
   * details and the exact call. This is plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation, with action, origin, effect and
   *   arguments.
   * :return: The title, sentence, button labels, details, exact call text and the
   *   site's refusal, if any.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      // The dialog then opens the exact call, and the visitor decides.
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Give the readable details of one irreversible action from the page's own read-only
   * operations, so no rule is copied here. The dialog always opens, so the visitor
   * sees what was asked; the site's own check then runs when they confirm.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, or {} when the action has none.
   */
  static reviewDetails(action, args) {
    if (action === "send_yes") {
      const profile = App.page.findProfile(args.profileId);
      if (!profile) {
        return { "Person": `Unknown profile “${String(args.profileId).slice(0, 60)}”. Saying yes will be refused.` };
      }
      const date = App.page.dateWith(profile);
      return {
        "Person": `${profile.name}${profile.fictional ? " (fictional)" : ""}`,
        "Your wingman's verdict": date ? (date.report.partial ? "No verdict" : date.report.verdict === "coffee" ? "Worth a coffee" : "Pass") : "No date yet. Saying yes will be refused.",
      };
    }
    return {};
  }

  /**
   * Open the confirmation dialog: a question, a plain sentence, the readable details,
   * the exact call under "Technical details", and two buttons.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms, and false otherwise.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      // Without readable details, open the exact call, so the visitor still sees it.
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   *
   * :param dialog: The dialog that just closed.
   * :param resolve: Receives true when the visitor pressed the confirm button.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or the consent card left it on the
   * page body. A chat form disables its controls when it is sent, so focus can fall to
   * the body, and the next Tab would start at the top of the page.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  // Draw the page first, so it works even if the assistant fails to load.
  AiChoice.start();
  Drawer.start();
  PageUi.start();
  await AssistantMount.start();
  // A key saved in the runtime's own form counts as the choice. Nothing here reads the key.
  AiChoice.settle(AssistantMount.engine ? document.body.dataset.ai : "");
  PageUi.render();
}
