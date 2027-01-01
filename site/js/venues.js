// The public venues a plan may use, as the page and the square know them: who they are, when
// they are open and how their booking references look. What is free and what it costs is not
// in here: only the venue's own agent says that. All of them are made up for the demo.

const daily = (opens, closes) => [opens, closes];

/** week is Sunday (0) to Saturday (6), each [opens, closes], or null on a closed day. */
export const VENUES = {
  juniper: {
    id: "juniper",
    name: "Juniper Café",
    place: "café",
    kind: "Coffee and cake",
    books: "a table for two",
    fictional: true,
    public: true,
    area: "Old town",
    week: Array(7).fill(daily("09:00", "20:00")),
    hours: "Every day, 09:00 to 20:00",
    network: "juniper_cafe",
    reference: "JUN",
  },
  harbour: {
    id: "harbour",
    name: "Harbour Table",
    place: "restaurant",
    kind: "Sit-down dinner",
    books: "a table for two",
    fictional: true,
    public: true,
    area: "Riverside",
    week: [daily("18:00", "22:30"), null, ...Array(5).fill(daily("18:00", "22:30"))],
    hours: "Tuesday to Sunday, 18:00 to 22:30",
    network: "harbour_table",
    reference: "HAR",
  },
  kiln: {
    id: "kiln",
    name: "The Kiln Room",
    place: "studio",
    kind: "Pottery taster for two",
    books: "a session for two",
    fictional: true,
    public: true,
    area: "Old town",
    week: [daily("09:30", "18:00"), null, null, ...Array(3).fill(daily("13:00", "19:00")), daily("09:30", "18:00")],
    hours: "Wednesday to Friday, 13:00 to 19:00, and weekends, 09:30 to 18:00",
    network: "kiln_room",
    reference: "KIL",
  },
};

export class Venues {
  /** The booking references in a text that look like those of these venues, each once, in capitals. */
  static referencesIn(text, venues = Object.values(VENUES)) {
    const pattern = new RegExp(`\\b(?:${venues.map((venue) => venue.reference).join("|")})-[A-Z0-9]{4}\\b`, "gi");
    return [...new Set((String(text ?? "").match(pattern) ?? []).map((found) => found.toUpperCase()))];
  }

  /** True when a reference has the form that this venue gives. Another venue's never has. */
  static isReference(venueId, reference) {
    return typeof reference === "string" && Object.hasOwn(VENUES, venueId) && Venues.referencesIn(reference, [VENUES[venueId]])[0] === reference;
  }
}
