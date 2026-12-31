// The visitor's first choice: the free AI, or their own key. Until it is made the page is
// only the landing, with no chat. The popup asks when the visitor first wants something from
// the wingman, and then carries on with that.
// The key itself is never touched here. It is typed into the runtime's own field and saved by
// the runtime's own button. This file only moves that form into the popup and back.

/** Holds "free" or "own", nothing else. */
const CHOICE_KEY = "wingman.ai";
/** What the visitor asked for, kept while "Save and start" reloads the page. */
const NEXT_KEY = "wingman.ai.next";

export class AiChoice {
  static made = ""; // "free", "own", or "" before the visitor chose
  static next = null; // what to do once they have
  static opener = null; // where the keyboard was
  static onChosen = null; // called with `next`
  static onClosed = null; // called when the popup closes
  static home = null; // where the runtime's form lives, in the AI settings tab

  /** Read the earlier choice and connect the popup's buttons. */
  static start() {
    AiChoice.keep(AiChoice.read("localStorage", CHOICE_KEY));
    const on = (id, press) => document.getElementById(id).addEventListener("click", press);
    on("ai-pick-free", AiChoice.pickFree);
    on("ai-settings-free", AiChoice.pickFree);
    on("ai-pick-own", AiChoice.showForm);
    on("ai-choice-back", AiChoice.showPick);
    on("ai-choice-close", () => AiChoice.dialog().close());
    AiChoice.dialog().addEventListener("close", AiChoice.closed);
  }

  /**
   * Tell whether an AI is chosen. If not, open the popup and remember what was asked for.
   *
   * :param next: What the visitor wanted, as plain data for PageUi.carryOn.
   * :return: True when the caller can go ahead.
   */
  static ready(next) {
    if (!AiChoice.made && !AiChoice.dialog().open) {
      AiChoice.next = next;
      AiChoice.opener = document.activeElement;
      AiChoice.dialog().showModal();
      AiChoice.showPick();
    }
    return Boolean(AiChoice.made);
  }

  /**
   * Keep the choice in this browser and let the chat in. Any other value is ignored.
   *
   * :param choice: "free" or "own".
   */
  static keep(choice) {
    if (choice !== "free" && choice !== "own") {
      return;
    }
    AiChoice.made = choice;
    AiChoice.write("localStorage", CHOICE_KEY, choice);
    document.body.dataset.chat = "on";
  }

  /**
   * Once the runtime has started, follow what it really uses. A saved key counts as the
   * choice, and a deleted one puts the visitor back on the free AI.
   *
   * :param using: "own", "free" or "key" (no AI yet), or "" when the runtime didn't start.
   */
  static settle(using) {
    const next = AiChoice.read("sessionStorage", NEXT_KEY);
    AiChoice.write("sessionStorage", NEXT_KEY, "");
    if (using === "own") {
      AiChoice.keep("own");
      if (next) {
        AiChoice.onChosen?.(JSON.parse(next));
      }
    } else if (using === "free" && AiChoice.made) {
      AiChoice.keep("free");
    }
  }

  /** Forget the choice, so that the popup asks again. A saved key belongs to the runtime and stays. */
  static forget() {
    AiChoice.made = "";
    AiChoice.write("localStorage", CHOICE_KEY, "");
    AiChoice.write("sessionStorage", NEXT_KEY, "");
  }

  static pickFree() {
    AiChoice.keep("free");
    document.body.classList.add("chat-arrives");
    const next = AiChoice.next;
    AiChoice.dialog().close();
    AiChoice.onChosen?.(next);
  }

  // ------------------------------------------------------------ the popup

  static dialog() {
    return document.getElementById("ai-choice");
  }

  /** True while the runtime's key form is in the popup. */
  static holdsForm() {
    return AiChoice.home !== null;
  }

  /** The two choices. */
  static showPick() {
    AiChoice.formHome();
    AiChoice.step("ai-choice-pick", "ai-choice-heading");
  }

  /** The runtime's own key form, moved here whole, so its own code keeps working. */
  static showForm() {
    const form = document.getElementById("ai-settings");
    AiChoice.home = form.parentElement;
    document.getElementById("ai-form-spot").append(form);
    form.open = true;
    AiChoice.step("ai-choice-own", "ai-own-heading");
    AiChoice.write("sessionStorage", NEXT_KEY, JSON.stringify(AiChoice.next));
  }

  static step(shown, heading) {
    for (const id of ["ai-choice-pick", "ai-choice-own"]) {
      document.getElementById(id).hidden = id !== shown;
    }
    document.getElementById("ai-choice-back").hidden = shown === "ai-choice-pick";
    AiChoice.dialog().setAttribute("aria-labelledby", heading);
    AiChoice.dialog().scrollTop = 0;
    document.getElementById(heading).focus();
  }

  /** Put the form back in its tab, where it is the last thing in its box. */
  static formHome() {
    if (AiChoice.home) {
      const form = document.getElementById("ai-settings");
      form.open = false;
      AiChoice.home.append(form);
      AiChoice.home = null;
    }
    AiChoice.write("sessionStorage", NEXT_KEY, "");
  }

  /** Closed by a choice, "Not now" or Escape. Without a choice nothing on the page changes. */
  static closed() {
    AiChoice.formHome();
    AiChoice.next = null;
    AiChoice.onClosed?.();
    const opener = AiChoice.opener;
    AiChoice.opener = null;
    if (!AiChoice.made) {
      // The page may have drawn the pressed button again meanwhile.
      const again = opener?.dataset?.keep ? document.querySelector(`[data-keep="${CSS.escape(opener.dataset.keep)}"]`) : null;
      (opener?.isConnected ? opener : again)?.focus();
    }
  }

  // ------------------------------------------------------------ storage

  static read(store, key) {
    try {
      return globalThis[store].getItem(key) || "";
    } catch {
      return "";
    }
  }

  static write(store, key, value) {
    try {
      globalThis[store].setItem(key, value);
    } catch {
      // Without storage the choice lasts until the page is closed.
    }
  }
}
