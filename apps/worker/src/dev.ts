import type { AccountHistory, FollowerProvider } from "@follower-history/core";
import { type ActiveProvider, createFixture } from "@follower-history/providers";
import { reply } from "./api";
import type { Store } from "./store";

/**
 * Controls for local tests, documented in docs/architecture.md. `index.ts` uses this
 * file only when DEV_CONTROLS is "true" and the provider is the fixture one.
 */
const state = { frozenAt: null as number | null, calls: 0, accounts: 0 };

export const devClock = () => state.frozenAt ?? Date.now();

/** Fixtures on the test clock, counted, and priced like X so that budgets apply. */
export function devProvider({ definition }: ActiveProvider): ActiveProvider {
  const fixture = createFixture(devClock);
  const counted =
    <Result>(read: (keys: string[]) => Promise<Result>) =>
    (keys: string[]) => {
      state.calls++;
      state.accounts += keys.length;
      return read(keys);
    };
  const provider: FollowerProvider = {
    ...fixture,
    lookup: counted(fixture.lookup),
    ...(fixture.refresh ? { refresh: counted(fixture.refresh) } : {}),
  };
  const cost = { perAccount: 10_000, oncePerDay: true, perBackfill: 0 };
  return { definition: { ...definition, cost }, provider };
}

/** Null when the request is not for a test control. */
export async function handleDev(
  request: Request,
  store: Store,
  tick: () => Promise<void>,
): Promise<Response | null> {
  const { hostname, pathname } = new URL(request.url);
  if (hostname !== "localhost" && hostname !== "127.0.0.1") return null;

  switch (`${request.method} ${pathname}`) {
    case "PUT /api/dev/clock": {
      const { now } = await request.json<{ now: string | null }>();
      return freeze(now) ?? reply({ now: new Date(devClock()).toISOString() });
    }
    case "PUT /api/dev/dataset": {
      const { now, accounts } = await request.json<{ now: string; accounts: AccountHistory[] }>();
      const refused = freeze(now);
      if (refused) return refused;
      await store.load(accounts);
      return reply({ now, loaded: accounts.map(({ account }) => account.username) });
    }
    case "POST /api/dev/tick":
      await tick();
      return reply({ ok: true });
    case "GET /api/dev/stats":
      return reply({ calls: state.calls, accounts: state.accounts });
    case "POST /api/dev/reset":
      Object.assign(state, { frozenAt: null, calls: 0, accounts: 0 });
      await store.clearFixtures();
      return reply({ ok: true });
    default:
      return null;
  }
}

function freeze(now: string | null): Response | null {
  const time = now === null ? null : Date.parse(now);
  if (Number.isNaN(time)) return reply({ error: "bad_request", message: "now is not a date" }, 400);
  state.frozenAt = time;
  return null;
}
