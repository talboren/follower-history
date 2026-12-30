import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SqlDatabase, SqlParam, Statement } from "../src/database";

const migrations = join(import.meta.dirname, "../migrations");

/** An in-memory database with the real migrations applied. */
export function sqliteDatabase(): SqlDatabase {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).sort()) {
    db.exec(readFileSync(join(migrations, file), "utf8"));
  }
  const run = (sql: string, params: SqlParam[]) => db.prepare(sql).all(...params);
  return {
    all: async <Row>(sql: string, params: SqlParam[] = []) => run(sql, params) as Row[],
    batch: async (statements: Statement[]) => {
      db.exec("BEGIN");
      try {
        for (const { sql, params } of statements) run(sql, params);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
