// Every database query the square makes. All values go in as bound parameters.

/** For a query that has a yes as "mine": nobody of the pair blocked the other. */
const NOT_BLOCKED = "NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.from_id = mine.from_id AND b.to_id = mine.to_id) OR (b.from_id = mine.to_id AND b.to_id = mine.from_id))";

export class Store {
  /** :param db: A D1 database binding. */
  constructor(db) {
    this.db = db;
  }

  /** One published profile as {id, fields, tokenHash}, or null. */
  async profile(id) {
    const row = await this.db.prepare("SELECT id, fields, token_hash FROM profiles WHERE id = ?").bind(id).first();
    return row ? { id: row.id, fields: JSON.parse(row.fields), tokenHash: row.token_hash } : null;
  }

  /** The newest published profiles as [{id, fields}]. */
  async newestProfiles(limit) {
    const { results } = await this.db
      .prepare("SELECT id, fields FROM profiles ORDER BY created_at DESC, rowid DESC LIMIT ?")
      .bind(limit)
      .all();
    return results.map((row) => ({ id: row.id, fields: JSON.parse(row.fields) }));
  }

  /** Save a new profile. Returns false when the id is already taken. */
  async addProfile(id, fields, tokenHash, now) {
    const result = await this.db
      .prepare("INSERT INTO profiles (id, fields, token_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(id, JSON.stringify(fields), tokenHash, now)
      .run();
    return result.meta.changes > 0;
  }

  /** Replace the text of a published profile. Its id, token and place in the list stay. */
  async updateProfile(id, fields) {
    await this.db.prepare("UPDATE profiles SET fields = ? WHERE id = ?").bind(JSON.stringify(fields), id).run();
  }

  /** Delete a profile with every message, yes, block, shared preference and plan to or from it. */
  async deleteProfile(id) {
    await this.db.batch([
      this.db.prepare("DELETE FROM messages WHERE a_id = ? OR b_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM blocks WHERE from_id = ? OR to_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM claims WHERE a_id = ? OR b_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM plans WHERE a_id = ? OR b_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM prefs WHERE from_id = ? OR to_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM yeses WHERE from_id = ? OR to_id = ?").bind(id, id),
      this.db.prepare("DELETE FROM profiles WHERE id = ?").bind(id),
    ]);
  }

  /** Count one publish in a single statement. Returns false once the limit is reached. */
  async countPublish(ipDayHash, limit, now) {
    const result = await this.db
      .prepare(
        "INSERT INTO publish_counts (ip_day_hash, count, created_at) VALUES (?, 1, ?) " +
          "ON CONFLICT (ip_day_hash) DO UPDATE SET count = count + 1 WHERE count < ?",
      )
      .bind(ipDayHash, now, limit)
      .run();
    return result.meta.changes > 0;
  }

  /** Record a yes. Saying it twice changes nothing. */
  async addYes(from, to, now) {
    await this.db
      .prepare("INSERT INTO yeses (from_id, to_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(from, to, now)
      .run();
  }

  /** True when both people said yes to each other and neither blocked the other. */
  async isMutual(a, b) {
    const row = await this.db
      .prepare(
        "SELECT 1 AS found FROM yeses mine JOIN yeses theirs ON theirs.from_id = mine.to_id AND theirs.to_id = mine.from_id " +
          `WHERE mine.from_id = ? AND mine.to_id = ? AND ${NOT_BLOCKED}`,
      )
      .bind(a, b)
      .first();
    return row !== null;
  }

  /** True when the first person blocked the second. */
  async hasBlocked(from, to) {
    return (await this.db.prepare("SELECT 1 AS found FROM blocks WHERE from_id = ? AND to_id = ?").bind(from, to).first()) !== null;
  }

  /** The people who share a mutual yes with this profile, as [{id, fields}]. */
  async matches(id) {
    const { results } = await this.db
      .prepare(
        "SELECT p.id, p.fields FROM yeses mine " +
          "JOIN yeses theirs ON theirs.from_id = mine.to_id AND theirs.to_id = mine.from_id " +
          `JOIN profiles p ON p.id = mine.to_id WHERE mine.from_id = ? AND ${NOT_BLOCKED} ORDER BY p.id`,
      )
      .bind(id)
      .all();
    return results.map((row) => ({ id: row.id, fields: JSON.parse(row.fields) }));
  }

  /** Save what one person shares with another, replacing what was there. */
  async savePrefs(from, to, prefs, now) {
    await this.db
      .prepare(
        "INSERT INTO prefs (from_id, to_id, prefs, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (from_id, to_id) DO UPDATE SET prefs = excluded.prefs, updated_at = excluded.updated_at",
      )
      .bind(from, to, JSON.stringify(prefs), now)
      .run();
  }

  /** What one person shared with another since a time, or null. */
  async prefs(from, to, since) {
    const row = await this.db
      .prepare("SELECT prefs FROM prefs WHERE from_id = ? AND to_id = ? AND updated_at > ?")
      .bind(from, to, since)
      .first();
    return row ? JSON.parse(row.prefs) : null;
  }

  /** Delete both people's shared preferences for a pair. */
  async deletePrefs(a, b) {
    await this.db
      .prepare("DELETE FROM prefs WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)")
      .bind(a, b, b, a)
      .run();
  }

  /** Save a pair's plan, unapproved, replacing what was there. Returns false when a date is already booked. */
  async savePlan(from, to, plan, now, since) {
    const result = await this.db
      .prepare(
        "INSERT INTO plans (a_id, b_id, plan, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (a_id, b_id) DO UPDATE SET plan = excluded.plan, approved_a = 0, approved_b = 0, reference = '', " +
          "updated_at = excluded.updated_at WHERE reference = '' OR updated_at <= ?",
      )
      .bind(...Store.pair(from, to), JSON.stringify(plan), now, since)
      .run();
    if (result.meta.changes > 0) {
      await this.dropClaim(from, to);
    }
    return result.meta.changes > 0;
  }

  /** A pair's plan since a time, as {plan, approved: {mine, theirs}, reference} seen by from, or null. */
  async plan(from, to, since) {
    const row = await this.db
      .prepare("SELECT * FROM plans WHERE a_id = ? AND b_id = ? AND updated_at > ?")
      .bind(...Store.pair(from, to), since)
      .first();
    if (!row) {
      return null;
    }
    const a = row.approved_a === 1;
    const b = row.approved_b === 1;
    return {
      plan: JSON.parse(row.plan),
      approved: row.a_id === from ? { mine: a, theirs: b } : { mine: b, theirs: a },
      reference: row.reference,
    };
  }

  /** Record one person's approval of exactly this plan. Returns false when it is not the open plan. */
  async approvePlan(from, to, plan, since) {
    const [a, b] = Store.pair(from, to);
    const result = await this.db
      .prepare(
        "UPDATE plans SET approved_a = MAX(approved_a, ?), approved_b = MAX(approved_b, ?) " +
          "WHERE a_id = ? AND b_id = ? AND plan = ? AND reference = '' AND updated_at > ?",
      )
      .bind(Number(a === from), Number(b === from), a, b, JSON.stringify(plan), since)
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Give one person the booking of a plan both approved, in a single statement, so two
   * callers at the same moment can't both get it. The holder may claim again.
   *
   * :param stale: Claims made at or before this time have run out.
   * :return: False when the other person holds it, or there is no approved open plan.
   */
  async claimPlan(from, to, now, stale, since) {
    const result = await this.db
      .prepare(
        "INSERT INTO claims (a_id, b_id, by_id, claimed_at) SELECT a_id, b_id, ?, ? FROM plans " +
          "WHERE a_id = ? AND b_id = ? AND approved_a = 1 AND approved_b = 1 AND reference = '' AND updated_at > ? " +
          "ON CONFLICT (a_id, b_id) DO UPDATE SET by_id = excluded.by_id, claimed_at = excluded.claimed_at " +
          "WHERE claims.by_id = excluded.by_id OR claims.claimed_at <= ?",
      )
      .bind(from, now, ...Store.pair(from, to), since, stale)
      .run();
    return result.meta.changes > 0;
  }

  /** The id of the person who holds a pair's claim, run out or not, or "". */
  async claimHolder(from, to) {
    const row = await this.db
      .prepare("SELECT by_id FROM claims WHERE a_id = ? AND b_id = ?")
      .bind(...Store.pair(from, to))
      .first();
    return row?.by_id ?? "";
  }

  async dropClaim(from, to) {
    await this.db.prepare("DELETE FROM claims WHERE a_id = ? AND b_id = ?").bind(...Store.pair(from, to)).run();
  }

  /** Record a booking reference. Returns false unless both approved a plan that is not booked yet and from holds its claim. */
  async bookPlan(from, to, reference, now, since) {
    const result = await this.db
      .prepare(
        "UPDATE plans SET reference = ?, updated_at = ? " +
          "WHERE a_id = ? AND b_id = ? AND approved_a = 1 AND approved_b = 1 AND reference = '' AND updated_at > ? " +
          "AND EXISTS (SELECT 1 FROM claims c WHERE c.a_id = plans.a_id AND c.b_id = plans.b_id AND c.by_id = ?)",
      )
      .bind(reference, now, ...Store.pair(from, to), since, from)
      .run();
    if (result.meta.changes > 0) {
      await this.dropClaim(from, to);
    }
    return result.meta.changes > 0;
  }

  /** Delete a pair's plan, unless it is booked. */
  async deletePlan(from, to) {
    await this.db
      .prepare("DELETE FROM plans WHERE a_id = ? AND b_id = ? AND reference = ''")
      .bind(...Store.pair(from, to))
      .run();
    await this.dropClaim(from, to);
  }

  /**
   * Save one message and drop the pair's oldest above the limit. The mutual yes and the
   * sender's rate are checked in the same statement, so a match that ends at this moment
   * gets no message, and many requests at once can't pass the limit.
   *
   * :param key: Made by the sender's page. The same key again adds nothing.
   * :param limits: {kept, perMinute}.
   * :return: The saved message as messages() gives it, or null when it was not saved.
   */
  async addMessage(from, to, key, body, now, limits) {
    const [a, b] = Store.pair(from, to);
    await this.db.batch([
      this.db
        .prepare(
          "INSERT INTO messages (a_id, b_id, from_id, key, body, sent_at) SELECT ?, ?, ?, ?, ?, ? " +
            "WHERE EXISTS (SELECT 1 FROM yeses mine JOIN yeses theirs ON theirs.from_id = mine.to_id AND theirs.to_id = mine.from_id " +
            `WHERE mine.from_id = ? AND mine.to_id = ? AND ${NOT_BLOCKED}) ` +
            "AND (SELECT COUNT(*) FROM messages WHERE from_id = ? AND sent_at > ?) < ? ON CONFLICT DO NOTHING",
        )
        .bind(a, b, from, key, body, now, from, to, from, now - 60_000, limits.perMinute),
      this.db
        .prepare("DELETE FROM messages WHERE a_id = ? AND b_id = ? AND id <= (SELECT id FROM messages WHERE a_id = ? AND b_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)")
        .bind(a, b, a, b, limits.kept),
    ]);
    const row = await this.db
      .prepare("SELECT id, from_id, body, sent_at FROM messages WHERE from_id = ? AND key = ? AND a_id = ? AND b_id = ?")
      .bind(from, key, a, b)
      .first();
    return row ? Store.message(row, from) : null;
  }

  /** A pair's messages after one id, oldest first, as {id, mine, text, at} seen by from. */
  async messages(from, to, after) {
    const { results } = await this.db
      .prepare("SELECT id, from_id, body, sent_at FROM messages WHERE a_id = ? AND b_id = ? AND id > ? ORDER BY id")
      .bind(...Store.pair(from, to), after)
      .all();
    return results.map((row) => Store.message(row, from));
  }

  static message(row, from) {
    return { id: row.id, mine: row.from_id === from, text: row.body, at: row.sent_at };
  }

  /**
   * End a match for both people: their messages, both yeses, shared preferences and plan go.
   *
   * :param blockedAt: When from also blocks to, or 0 for no block.
   */
  async endMatch(from, to, blockedAt = 0) {
    const [a, b] = Store.pair(from, to);
    const both = [from, to, to, from];
    await this.db.batch([
      ...(blockedAt ? [this.db.prepare("INSERT INTO blocks (from_id, to_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(from, to, blockedAt)] : []),
      this.db.prepare("DELETE FROM yeses WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").bind(...both),
      this.db.prepare("DELETE FROM prefs WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").bind(...both),
      this.db.prepare("DELETE FROM messages WHERE a_id = ? AND b_id = ?").bind(a, b),
      this.db.prepare("DELETE FROM claims WHERE a_id = ? AND b_id = ?").bind(a, b),
      this.db.prepare("DELETE FROM plans WHERE a_id = ? AND b_id = ?").bind(a, b),
    ]);
  }

  /** Two ids in the order the plans table keeps them. */
  static pair(from, to) {
    return from < to ? [from, to] : [to, from];
  }

  /** Delete expired shared preferences and plans, and old publish counts. */
  async deleteOld(prefsBefore, countsBefore) {
    await this.db.batch([
      this.db.prepare("DELETE FROM prefs WHERE updated_at <= ?").bind(prefsBefore),
      this.db.prepare("DELETE FROM plans WHERE updated_at <= ?").bind(prefsBefore),
      this.db.prepare("DELETE FROM claims WHERE claimed_at <= ?").bind(prefsBefore),
      this.db.prepare("DELETE FROM publish_counts WHERE created_at <= ?").bind(countsBefore),
    ]);
  }
}
