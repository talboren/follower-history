import type { FollowerHistoryStore } from "./durable-object";

export type SqlParam = string | number | null;

export interface Statement {
  sql: string;
  params: SqlParam[];
}

/**
 * The little we need from SQLite, so D1 and a Durable Object are interchangeable.
 * Lists travel as one JSON parameter: both stores allow only 100 parameters.
 */
export interface SqlDatabase {
  all<Row>(sql: string, params?: SqlParam[]): Promise<Row[]>;
  /** All or nothing. */
  batch(statements: Statement[]): Promise<void>;
}

export function d1Database(db: D1Database): SqlDatabase {
  return {
    async all<Row>(sql: string, params: SqlParam[] = []) {
      const { results } = await db
        .prepare(sql)
        .bind(...params)
        .all<Row>();
      return results;
    },
    async batch(statements) {
      await db.batch(statements.map(({ sql, params }) => db.prepare(sql).bind(...params)));
    },
  };
}

export function durableObjectDatabase(
  namespace: DurableObjectNamespace<FollowerHistoryStore>,
  name = "main",
): SqlDatabase {
  const stub = namespace.get(namespace.idFromName(name));
  return {
    all: async <Row>(sql: string, params: SqlParam[] = []) =>
      (await stub.all(sql, params)) as unknown as Row[],
    batch: async (statements) => {
      await stub.batch(statements);
    },
  };
}
