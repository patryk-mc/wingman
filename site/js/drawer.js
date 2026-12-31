// The wingman's panel. On a wide screen it is always open beside the page. On a phone it is
// a sheet that opens from the bar at the bottom. The runtime's chat always stays in the
// page; this file only shows and hides the section around it.
// The launcher button names the drawer in aria-controls, so assistive technology (and the
// organisers' Stage 1 checker) can tell which button opens it.

const OPEN_KEY = "wingman.drawer";
/** Cards in the chat that wait for the visitor's answer. */
const WAITING = ".ns-consent, .ns-linker, .ns-widget";

export class Drawer {
  static onCard = null; // called after a waiting card opened the drawer

  /** Connect the launcher, the close button, links to the chat and the Escape key. */
  static start() {
    const launcher = document.getElementById("ask-wingman");
    launcher.addEventListener("click", () => {
      Drawer.open();
      Drawer.focus();
    });
    document.getElementById("drawer-close").addEventListener("click", () => {
      Drawer.close();
      launcher.focus();
    });
    document.getElementById("drawer-scrim").addEventListener("click", Drawer.close);
    document.addEventListener("click", (event) => {
      if (event.target.closest?.('a[href="#assistant"]')) {
        event.preventDefault();
        Drawer.open();
        Drawer.focus();
      }
    });
    document.addEventListener("keydown", (event) => {
      // Escape in a confirmation dialog answers that dialog, not the drawer.
      if (event.key === "Escape" && Drawer.isOpen() && !document.querySelector("dialog[open]")
        && document.getElementById("assistant").contains(document.activeElement)) {
        Drawer.close();
        launcher.focus();
      }
    });
    // "Save and start" in the AI model settings reloads the page. Come back to the chat.
    if (Drawer.remembered()) {
      Drawer.open();
    }
  }

  /** Open the drawer whenever the chat shows a card that needs the visitor. */
  static watchCards() {
    const messages = document.getElementById("ns-msgs");
    if (!messages) {
      return;
    }
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node.matches(WAITING) || node.querySelector(WAITING))) {
            Drawer.open();
            document.getElementById("ai-settings").open = false; // the card needs the room
            Drawer.onCard?.(node);
          }
        }
      }
    }).observe(messages, { childList: true });
  }

  /** Open the drawer at the choice between the free AI and the visitor's own key. */
  static openSettings() {
    Drawer.open();
    const settings = document.getElementById("ai-settings");
    settings.open = true;
    settings.querySelector(".ai-own").scrollIntoView({ block: "start" });
  }

  /** Bring the newest message into view, after the drawer has its final layout. */
  static showNewest() {
    requestAnimationFrame(() => {
      const messages = document.getElementById("ns-msgs");
      messages.scrollTop = messages.scrollHeight;
    });
  }

  /** True where the panel is always on screen, as in assistant.css. */
  static isPinned() {
    return matchMedia("(min-width: 1000px)").matches;
  }

  /** On a phone, get out of the way of the page. */
  static tuck() {
    if (!Drawer.isPinned()) {
      Drawer.close();
    }
  }

  static isOpen() {
    return document.body.dataset.drawer === "open";
  }

  static open() {
    document.body.dataset.drawer = "open";
    document.getElementById("ask-wingman").setAttribute("aria-expanded", "true");
    Drawer.remember("1");
  }

  static close() {
    document.body.dataset.drawer = "closed";
    document.getElementById("ask-wingman").setAttribute("aria-expanded", "false");
    Drawer.remember("");
  }

  /** Start typing at once on a computer. On a phone that would throw up the keyboard. */
  static focus() {
    const typing = matchMedia("(pointer: fine)").matches;
    document.getElementById(typing && document.getElementById("ns-input") ? "ns-input" : "assistant-heading").focus();
  }

  static remembered() {
    try {
      return sessionStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  }

  static remember(value) {
    try {
      sessionStorage.setItem(OPEN_KEY, value);
    } catch {
      // The drawer still works without storage.
    }
  }
}
