import { afterEach, expect, it, vi } from "vitest";
import { getAllUserMedia } from "@/lib/meta/client";

afterEach(() => vi.unstubAllGlobals());

it("stops reading posts once they are older than the dates asked for", async () => {
  const pages = [["2026-12-30", "2026-12-20"], ["2026-12-10", "2026-11-01"], ["2026-10-01", "2026-09-01"]];
  let calls = 0;
  vi.stubGlobal("fetch", async () => { const p = pages[calls++]; return new Response(JSON.stringify({ data: p.map((d) => ({ id: d, timestamp: `${d}T10:00:00+0000` })), paging: { next: "https://graph.instagram.com/next" } })); });
  const got = await getAllUserMedia("t", 500, Date.parse("2026-12-01T00:00:00Z"));
  expect(calls).toBe(2);
  expect(got.map((m) => m.id)).toContain("2026-12-10");
});
