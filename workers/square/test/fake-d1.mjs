// A small stand-in for a D1 database, built on Node's own SQLite. It copies only the
// parts of the D1 interface the square uses.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

class FakeStatement {
  constructor(sqlite, sql, values = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) {
    return new FakeStatement(this.sqlite, this.sql, values);
  }

  async first() {
    return this.sqlite.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return { success: true, results: this.sqlite.prepare(this.sql).all(...this.values), meta: {} };
  }

  async run() {
    const { changes } = this.sqlite.prepare(this.sql).run(...this.values);
    return { success: true, results: [], meta: { changes: Number(changes) } };
  }
}

export class FakeD1 {
  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  }

  prepare(sql) {
    return new FakeStatement(this.sqlite, sql);
  }

  /** Run the statements as one transaction, as D1 does. */
  async batch(statements) {
    this.sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  /** Every row of a table, for checks on what is stored. */
  rows(table) {
    return this.sqlite.prepare(`SELECT * FROM ${table}`).all();
  }
}
