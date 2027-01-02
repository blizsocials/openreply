import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "me", T = Date.parse("2027-01-02T00:00:00Z"), S = 1000, M = 60_000;
type Turn = { id: string; conversationId: string; inboundMessageId: string; status: string; kind: string; createdAt: Date; error?: string | null; reply?: string };
type Line = { id: string; message?: string; created_time: string; from: { id: string } };
const db = vi.hoisted(() => ({ turns: [] as unknown[], threads: [] as unknown[], chat: [] as unknown[], sent: [] as string[], emails: [] as string[], username: "ollyscatfishfarm" }));
const turns = db.turns as Turn[], threads = db.threads as Record<string, unknown>[], chat = db.chat as Line[];
const say = (who: "them" | "us", text: string | undefined, at: number, id = `m${chat.length}`) => { chat.push({ id, message: text, created_time: new Date(at).toISOString(), from: { id: who === "us" ? ME : "c1" } }); };
let clock = T;

vi.mock("@/lib/db/client", () => ({ prisma: {
  dmAgent: { findMany: async () => [{ workspaceId: "w", instagramAccountId: "a", enabled: true, mode: "live", name: "Mercy", handoffName: "Loveth", handoffEmails: "team@x.com", bookingUrl: "", extraKnowledge: "" }] },
  instagramAccount: { findUnique: async () => ({ id: "a", instagramId: ME, username: "blizsocials" }), findMany: async () => [{ username: "blizsocials" }, { username: "infoblizmedia" }] },
  dmAgentThread: { findUnique: async () => threads[0] ?? null, create: async ({ data }: { data: object }) => { threads.push({ id: "t", stage: "new", summary: "", followUps: 0, lastInboundAt: null, aiMessageIds: [], personName: null, ...data }); return threads[0]; }, update: async ({ data }: { data: Record<string, unknown> }) => { const push = (data.aiMessageIds as { push?: string })?.push; Object.assign(threads[0], data, push ? { aiMessageIds: [...(threads[0].aiMessageIds as string[]), push] } : { aiMessageIds: threads[0].aiMessageIds }); return threads[0]; } },
  dmAgentTurn: {
    findUnique: async ({ where }: { where: { inboundMessageId: string } }) => turns.find((t) => t.inboundMessageId === where.inboundMessageId) ?? null,
    findFirst: async () => turns.find((t) => t.status === "FAILED") ?? null,
    create: async ({ data }: { data: Turn }) => { const t = { ...data, id: `t${turns.length}` }; turns.push(t); return t; },
    update: async ({ where, data }: { where: { inboundMessageId: string }; data: object }) => Object.assign(turns.find((t) => t.inboundMessageId === where.inboundMessageId)!, data),
    updateMany: async ({ where, data }: { where: { id: string }; data: object }) => { Object.assign(turns.find((t) => t.id === where.id)!, data); return { count: 1 }; },
    upsert: async ({ create }: { create: Turn }) => { turns.push(create); return create; },
  },
  inboxThreadState: { upsert: async () => null },
} }));
vi.mock("@/lib/instagram/provider", () => ({ createInstagramContext: async () => ({}) }));
vi.mock("@/lib/instagram/read-inbox", () => ({ getConversations: async () => [{ id: "conv", participants: { data: [{ id: ME }, { id: "c1", username: db.username }] }, messages: { data: [chat[chat.length - 1]] } }], getConversationMessages: async () => [...chat].reverse() }));
vi.mock("@/lib/instagram/send-messages", () => ({ sendDirectMessage: async ({ message }: { message: string }) => { db.sent.push(message); const id = `ai${db.sent.length}`; say("us", message, clock, id); return { message_id: id }; } }));
vi.mock("@/lib/growth/contacts", () => ({ upsertContact: async () => null }));
vi.mock("@/lib/academy/intake", () => ({ sendLeadToAcademy: async () => true }));
vi.mock("@/lib/notify/email", () => ({ sendEmail: async (_: string[], s: string) => { db.emails.push(s); }, workspaceEmails: async () => [] }));
vi.mock("@/lib/growth/once", () => { const done = new Set<string>(); return { onceADay: async (k: string, f: () => Promise<unknown>) => { if (done.has(k)) return false; done.add(k); await f(); return true; } }; });
let brain: () => Promise<object> = async () => ({});
vi.mock("@/lib/mercy/brain", async (o) => ({ ...(await o<object>()), mercyDecide: () => brain() }));

import { runMercy } from "@/lib/mercy/run";
const good = async () => ({ reply: "A real answer", stage: "qualifying", summary: "", handoff: false, handoffReason: "", personName: null, phone: null, email: null, business: null });
const broken = async () => { throw new Error("The AI assistant needs a free Gemini key."); };
const at = async (t: number) => { clock = t; return (await runMercy(t))[0]; };
let n = 0;
beforeEach(() => { turns.length = threads.length = chat.length = 0; db.sent.length = db.emails.length = 0; db.username = "ollyscatfishfarm"; brain = good; n++; });
const id = (x: string) => `${x}-${n}`;

describe("Mercy answers every customer", () => {
  it("answers a new message within the minute, once", async () => {
    say("them", "I need a team for my business", T, id("a"));
    await at(T + 10 * S); expect(db.sent).toEqual([]);
    await at(T + 40 * S); await at(T + 70 * S); expect(db.sent).toEqual(["A real answer"]);
  });
  it("is not fooled by Instagram's own instant reply", async () => {
    say("them", "What are your packages and prices?", T, id("a")); say("us", "Please click the link above", T + 2 * S, id("b"));
    await at(T + 60 * S); expect(db.sent).toEqual(["A real answer"]);
  });
  it("leaves a teammate's answer alone, and carries on if the customer is then left waiting ten minutes", async () => {
    say("them", "Hello", T, id("a")); say("us", "Good day!", T + 5 * M, id("b")); await at(T + 6 * M); expect(db.sent).toEqual([]);
    say("them", "How much is it?", T + 7 * M, id("c")); await at(T + 9 * M); expect(db.sent).toEqual([]);
    await at(T + 18 * M); expect(db.sent).toEqual(["A real answer"]);
  });
  it("keeps trying when the AI fails, holds the customer once, tells the team, then gives the real answer", async () => {
    brain = broken; say("them", "How much is page management?", T, id("a"));
    for (const s of [30, 60, 90, 200, 240, 300]) await at(T + s * S);
    expect(turns).toHaveLength(1); expect(turns[0].status).toBe("FAILED"); expect(turns[0].error).toMatch(/Gemini key/);
    expect(db.sent).toHaveLength(1); expect(db.sent[0]).toMatch(/₦350,000/); expect(db.emails).toHaveLength(1);
    brain = good; await at(T + 340 * S); await at(T + 400 * S); expect(db.sent.slice(1)).toEqual(["A real answer"]); expect(turns[0].status).toBe("SENT");
  });
  it("picks up a reply that a restart cut off", async () => {
    say("them", "Hello", T, id("a")); await at(T + 5 * S); turns.push({ id: "x", conversationId: "conv", inboundMessageId: id("a"), status: "PENDING", kind: "reply", createdAt: new Date(T + 30 * S) });
    await at(T + 60 * S); expect(db.sent).toEqual([]); await at(T + 5 * M); expect(db.sent).toEqual(["A real answer"]);
  });
  it("never sells to our own pages or answers a shared post with no words", async () => {
    db.username = "infoblizmedia"; say("them", "Check this", T, id("a")); await at(T + 60 * S); expect(db.sent).toEqual([]);
    chat.length = 0; db.username = "someone"; say("them", undefined, T, id("b")); await at(T + 60 * S); expect(db.sent).toEqual([]);
  });
});
