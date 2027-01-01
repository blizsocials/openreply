import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as { waMessageId: string }[], contact: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ prisma: {
  socialConnection: { findFirst: async () => ({ id: "c", workspaceId: "w", instagramAccountId: "a" }) },
  whatsAppMessage: { findMany: async () => db.rows, createMany: async ({ data }: { data: { waMessageId: string }[] }) => { db.rows.push(...data); return { count: data.length }; } },
} }));
vi.mock("@/lib/growth/contacts", () => ({ upsertContact: db.contact }));
import { copyCaller, copyRows, readRow } from "@/lib/growth/whatsapp-copy";

afterEach(() => vi.unstubAllGlobals());

describe("copying Mercy's WhatsApp chats", () => {
  it("tells her words from theirs", () => {
    expect(readRow({ at: "2026-12-15T14:48:34.023Z", name: "P", from: "2348031110001", text: "Mercy: Hello" })).toMatchObject({ mine: true, text: "Hello" });
    expect(readRow({ at: "2026-12-15T14:48:34.023Z", name: "P", from: "2348031110001", text: "Customer: How much?" })).toMatchObject({ mine: false, text: "How much?" });
    expect(readRow({ at: "2026-10-27T10:01:04.807Z", name: "", from: "447974905090", text: "" })).toBeNull();
    expect(readRow({ at: "", name: "", from: "2348031110001", text: "Hi" })).toBeNull();
  });
  it("adds a row once, and only makes contacts for recent people", async () => {
    const now = { at: new Date().toISOString(), name: "Ada", from: "2348031110001", text: "Customer: Hi" }, old = { ...now, at: "2026-10-27T10:00:00.000Z", from: "2348031110002" };
    expect((await copyRows([now, old])).added).toBe(2);
    expect((await copyRows([now, old])).added).toBe(0);
    expect(db.contact).toHaveBeenCalledTimes(1);
  });
  it("refuses anyone who is not the Blizsocials script", async () => {
    expect((await copyCaller("")).ok).toBe(false);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ aud: "other", email: "someone@gmail.com", email_verified: "true" })));
    expect(await copyCaller("x")).toEqual({ ok: false, aud: "" });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ aud: "other", email: "blizsocials@gmail.com", email_verified: "true" })));
    expect((await copyCaller("x")).ok).toBe(false);
  });
});
