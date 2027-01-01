import { VenuePage } from "./venue-page.js";

/**
 * Starts the page and keeps it in App.page. index.html loads this module. The assistant's
 * actions (site-actions.js) and dialog (site.js) import it by the same URL, so they share
 * the page's state.
 */
export class App {
  static page = new VenuePage(document);
}

App.page.start();
