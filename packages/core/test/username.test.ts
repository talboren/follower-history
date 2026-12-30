import { describe, expect, it } from "vitest";
import { parseUsername, parseUsernames } from "../src";

describe("parseUsername", () => {
  it.each([
    "talboren",
    "@talboren",
    " talboren ",
    "https://x.com/talboren",
    "https://twitter.com/talboren",
    "http://www.twitter.com/talboren/",
    "https://mobile.twitter.com/talboren?s=20",
    "x.com/talboren/status/123",
    "https://X.com/@talboren#top",
  ])("accepts %s", (input) => expect(parseUsername(input)).toBe("talboren"));

  it("keeps the casing it was given", () => expect(parseUsername("@TalBoren")).toBe("TalBoren"));

  it.each([
    "",
    "@",
    "@@talboren",
    "sixteen_letters_",
    "tal-boren",
    "tal boren",
    "https://x.com/",
    "https://x.com/i/lists/1",
    "https://x.com/home",
    "https://example.com/talboren",
    "https://x.com.example.com/talboren",
    "https://notx.com/talboren",
    "<script>",
  ])("rejects %j", (input) => expect(parseUsername(input)).toBeNull());
});

describe("parseUsernames", () => {
  it("splits a list, removes repeats whatever their casing, and reports the rest", () => {
    expect(parseUsernames("talboren, @TalBoren\nhttps://x.com/shaharglazner no-pe")).toEqual({
      usernames: ["talboren", "shaharglazner"],
      invalid: ["no-pe"],
    });
  });
});
