import { VenueData } from "./venue-data.js";

/**
 * Keeps this browser's demo bookings in localStorage, on this site's own origin. There is
 * no server. The page and the booking window both use it, so each sees the other's
 * bookings. When storage is blocked, bookings last only as long as the page.
 */
export class SavedBookings {
  static KEY = VenueData.STORAGE_KEY;

  /**
   * Start with no bookings held in memory.
   */
  constructor() {
    this.unsaved = [];
  }

  /**
   * Read the bookings.
   *
   * :return: The bookings, each with reference, date, time, partySize and firstName.
   */
  all() {
    let saved = [];
    try {
      const list = JSON.parse(localStorage.getItem(SavedBookings.KEY) || "[]");
      if (Array.isArray(list)) {
        saved = list.filter((booking) => booking && typeof booking === "object");
      }
    } catch {
      // Storage is blocked or holds something else: use only what is in memory.
    }
    return [...saved, ...this.unsaved];
  }

  /**
   * Add a booking.
   *
   * :param booking: The booking.
   */
  add(booking) {
    try {
      localStorage.setItem(SavedBookings.KEY, JSON.stringify([...this.all(), booking]));
      this.unsaved = [];
    } catch {
      this.unsaved.push(booking);
    }
  }
}

/**
 * An empty list of bookings, for reads that must not depend on one visitor's bookings.
 */
export class NoBookings {
  /**
   * Give no bookings.
   *
   * :return: An empty list.
   */
  all() {
    return [];
  }
}
