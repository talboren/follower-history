import { DurableObject } from "cloudflare:workers";
import init from "../migrations/0001_init.sql";
import trackingStarted from "../migrations/0002_tracking_started.sql";
import searches from "../migrations/0003_searches.sql";
import type { SqlParam, Statement } from "./database";

/** Order matters. D1 applies the same files through `wrangler d1 migrations apply`. */
const MIGRATIONS = [init, trackingStarted, searches];

/** One SQLite-backed Durable Object holding everything, for accounts without D1. */
export class FollowerHistoryStore extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.blockConcurrencyWhile(async () => {
      const { sql } = ctx.storage;
      sql.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)");
      const done = Number(sql.exec("SELECT COUNT(*) AS n FROM schema_version").one().n);
      ctx.storage.transactionSync(() => {
        MIGRATIONS.slice(done).forEach((migration, index) => {
          sql.exec(migration);
          sql.exec("INSERT INTO schema_version VALUES (?)", done + index + 1);
        });
      });
    });
  }

  all(sql: string, params: SqlParam[]): Record<string, SqlStorageValue>[] {
    return this.ctx.storage.sql.exec(sql, ...params).toArray();
  }

  batch(statements: Statement[]): void {
    this.ctx.storage.transactionSync(() => {
      for (const { sql, params } of statements) this.ctx.storage.sql.exec(sql, ...params);
    });
  }
}
