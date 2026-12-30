import type { FollowerProvider } from "@follower-history/core";
import { fixture } from "./fixture";
import type { ProviderDefinition, ProviderEnv } from "./provider";
import { xApi } from "./x-api";

export { createFixture, fixture } from "./fixture";
export * from "./provider";
export { createXApi, xApi } from "./x-api";

/** Register a provider here. The first one with its credentials present is used. */
const PROVIDERS: ProviderDefinition[] = [xApi, fixture];

export interface ActiveProvider {
  definition: ProviderDefinition;
  /** Null when `DATA_PROVIDER` names a provider whose credential is missing. */
  provider: FollowerProvider | null;
}

/**
 * `DATA_PROVIDER` pins one provider, so that a real deployment which loses its
 * credential keeps serving stored data and never falls back to fixtures.
 */
export function selectProvider(env: ProviderEnv): ActiveProvider {
  const pinned = env.DATA_PROVIDER;
  if (typeof pinned === "string" && pinned !== "") {
    const definition = PROVIDERS.find(({ id }) => id === pinned);
    if (!definition) throw new Error(`Unknown DATA_PROVIDER "${pinned}"`);
    return { definition, provider: definition.create(env) };
  }
  for (const definition of PROVIDERS) {
    const provider = definition.create(env);
    if (provider) return { definition, provider };
  }
  throw new Error("No provider is available");
}
