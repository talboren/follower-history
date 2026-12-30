import { expect, test } from "vitest";
import worker from "../src/index";

test("reports health", async () => {
  const response = await worker.fetch(new Request("http://localhost/api/health"));
  expect(await response.json()).toEqual({ ok: true });
});
