import type { FollowerProvider } from "@follower-history/core";

/** Settings a provider may read. Values come from Worker variables and secrets. */
export type ProviderEnv = Record<string, unknown>;

/** What a provider file exports and `index.ts` registers. */
export interface ProviderDefinition {
  id: string;
  /** Invented data, for development. Never mixed with real accounts. */
  fixture: boolean;
  /** Most accounts one `lookup` or `refresh` call accepts. */
  batchSize: number;
  /** Price in millionths of a US dollar. The budget guard charges this before the call. */
  cost: {
    perAccount: number;
    /** The source bills an account once per UTC day, however often it is read. */
    oncePerDay: boolean;
    perBackfill: number;
  };
  /** Null when a required credential is missing. */
  create(env: ProviderEnv): FollowerProvider | null;
}

/** The whole call failed, as opposed to one account in it. */
export class ProviderFailure extends Error {
  override name = "ProviderFailure";
  constructor(
    message: string,
    readonly options: {
      /** Trying again later may work. */
      retryable: boolean;
      /** The source answered with an error, so it returned nothing billable. */
      unbilled: boolean;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
  }
}
