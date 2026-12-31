// Worker entry point: connects the relay to its Durable Object counter.

import { DurableObject } from "cloudflare:workers";
import { handleRequest } from "./relay.js";

/**
 * Counts model calls per UTC day, in total and per visitor.
 *
 * One object holds all counts, so the check and the increment are one atomic step.
 */
export class DailyCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS counts (day TEXT, key TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, key)) WITHOUT ROWID",
    );
  }

  /** Count one call. Returns "ok", or "total" / "visitor" for the cap that refused it. */
  take(day, visitor, totalCap, visitorCap) {
    const total = this.#count(day, "total");
    if (total >= totalCap) return "total";
    if (this.#count(day, visitor) >= visitorCap) return "visitor";
    // The first call of a day removes the earlier days' rows.
    if (total === 0) this.sql.exec("DELETE FROM counts WHERE day < ?", day);
    for (const key of ["total", visitor]) {
      this.sql.exec(
        "INSERT INTO counts VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1",
        day,
        key,
      );
    }
    return "ok";
  }

  #count(day, key) {
    return this.sql.exec("SELECT n FROM counts WHERE day = ? AND key = ?", day, key).toArray()[0]?.n ?? 0;
  }
}

export default {
  fetch(request, env) {
    // Reached only when a call is counted, so a counter that fails gives the allowance reply.
    return handleRequest(request, env, { take: (...args) => env.COUNTER.getByName("daily").take(...args) });
  },
};
