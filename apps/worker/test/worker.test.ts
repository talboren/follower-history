import type { HistoryResponse } from "@follower-history/core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Runtime, startRuntime } from "./runtime";

let runtime: Runtime;
beforeAll(async () => {
  runtime = await startRuntime();
}, 30_000);
afterAll(() => runtime?.close());

test.each(["d1", "durableObject"] as const)(
  "the whole Worker runs on %s",
  async (storage) => {
    const server = runtime.servers[storage];
    const read = async (): Promise<HistoryResponse> => {
      const response = await server.fetch("/api/history?accounts=talboren,shaharglazner");
      return (await response.json()) as HistoryResponse;
    };
    const answers = await Promise.all(Array.from({ length: 20 }, read));
    for (const { accounts, errors, fixture } of answers) {
      expect([accounts.length, errors, fixture]).toEqual([2, [], true]);
    }

    // Its only reading is its own, not one from before tracking started.
    const fresh = await server.fetch("/api/history?accounts=new_demo");
    const { account, observations } = ((await fresh.json()) as HistoryResponse).accounts[0] ?? {};
    expect(observations?.map(({ at }) => at)).toEqual([account?.trackingStartedAt]);

    const worker = server.getWorker();
    expect(await worker.scheduled({ cron: "*/10 * * * *" })).toMatchObject({ outcome: "ok" });
    // Everyone was given the same first reading, and it is still there.
    const live = ({ accounts }: HistoryResponse) => accounts[0]?.observations.at(-1);
    expect(new Set([...answers, await read()].map((answer) => live(answer)?.at)).size).toBe(1);
  },
  30_000,
);
