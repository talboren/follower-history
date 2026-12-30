import type { ChartState } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { embedCode, shareUrl } from "../src/export";

const view: ChartState = {
  usernames: ["a", "b"],
  range: "90d",
  mode: "growth",
  hidden: ["b"],
};

describe("sharing", () => {
  it("embeds the exact chart in both themes and links to it", () => {
    const { code, preview } = embedCode(view, "https://example.test");
    const search = "?range=90d&amp;mode=growth&amp;hide=b";
    expect(code).toContain(`href="https://example.test/a,b${search}"`);
    expect(code).toContain(`srcset="https://example.test/embed/a,b.svg${search}&amp;theme=dark"`);
    expect(code).toContain(`src="https://example.test/embed/a,b.svg${search}&amp;theme=light"`);
    expect(code).toContain('alt="Follower history for @a and @b"');
    // The policy on X content rules out iframes: docs/architecture.md, X data rules, 8.
    expect(code).not.toContain("iframe");
    expect(preview.dark).toBe(
      "https://example.test/embed/a,b.svg?range=90d&mode=growth&hide=b&theme=dark",
    );
  });

  it("drafts a post with the whole address", () => {
    const url = "https://example.test/a,b?range=90d&mode=growth";
    const draft = new URL(shareUrl(view, url));
    expect(draft.origin).toBe("https://x.com");
    expect(draft.searchParams.get("url")).toBe(url);
    expect(draft.searchParams.get("text")).toBe("Follower history for @a and @b");
  });
});
