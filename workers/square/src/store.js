// Every database query the square makes. All values go in as bound parameters.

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

  /** Delete a profile with every yes and shared preference to or from it. */
  async deleteProfile(id) {
    await this.db.batch([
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

  /** True when both people said yes to each other. */
  async isMutual(a, b) {
    const row = await this.db
      .prepare(
        "SELECT 1 AS found FROM yeses mine JOIN yeses theirs ON theirs.from_id = mine.to_id AND theirs.to_id = mine.from_id " +
          "WHERE mine.from_id = ? AND mine.to_id = ?",
      )
      .bind(a, b)
      .first();
    return row !== null;
  }

  /** The people who share a mutual yes with this profile, as [{id, fields}]. */
  async matches(id) {
    const { results } = await this.db
      .prepare(
        "SELECT p.id, p.fields FROM yeses mine " +
          "JOIN yeses theirs ON theirs.from_id = mine.to_id AND theirs.to_id = mine.from_id " +
          "JOIN profiles p ON p.id = mine.to_id WHERE mine.from_id = ? ORDER BY p.id",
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

  /** Delete expired shared preferences and old publish counts. */
  async deleteOld(prefsBefore, countsBefore) {
    await this.db.batch([
      this.db.prepare("DELETE FROM prefs WHERE updated_at <= ?").bind(prefsBefore),
      this.db.prepare("DELETE FROM publish_counts WHERE created_at <= ?").bind(countsBefore),
    ]);
  }
}
