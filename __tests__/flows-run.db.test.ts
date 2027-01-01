import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Runs against a local database only: FLOWS_TEST_DATABASE_URL must be set.
const url = process.env.FLOWS_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
vi.mock("@/lib/notify/email", () => ({ sendEmail: vi.fn(), workspaceEmails: vi.fn().mockResolvedValue(["t@example.com"]) }));

suite("running automations", () => {
  let prisma: (typeof import("@/lib/db/client"))["prisma"], run: typeof import("@/lib/flows/run"), store: typeof import("@/lib/flows/store"), types: typeof import("@/lib/flows/types");
  let ws = "", id = "";
  const sends: string[] = [];
  const adapter = { privateAllowed: true, sendPrivate: async (o: { text: string }) => { sends.push(o.text); } };
  beforeAll(async () => {
    process.env.DATABASE_URL = url; delete process.env.AIVEN_DATABASE_URL;
    ({ prisma } = await import("@/lib/db/client")); run = await import("@/lib/flows/run"); store = await import("@/lib/flows/store"); types = await import("@/lib/flows/types");
    const u = await prisma.user.create({ data: { email: `f${Date.now()}@example.com` } });
    const w = await prisma.workspace.create({ data: { name: "T", ownerId: u.id } });
    ws = w.id;
    id = await store.saveFlow(ws, { platform: "whatsapp", clientId: null, connectionId: "c1", targetId: "t1", name: "Hello", mode: "easy", builtBy: "", config: types.configSchema.parse({ trigger: { kind: "message", when: "word", words: ["price"] }, message: { text: "Menu", buttons: [{ id: "p", label: "Talk to a person", then: "person" }] }, handTo: "Loveth" }) });
    await store.setFlowStatus(ws, id, "on");
  });
  afterAll(async () => { if (ws) await prisma.workspace.delete({ where: { id: ws } }); });

  it("answers once even when the same message arrives twice at the same moment", async () => {
    const e = { id: "m1", kind: "message" as const, text: "price?", person: "234", name: "Tolu", at: new Date() };
    await Promise.all([run.runEvent("whatsapp", "t1", e, adapter), run.runEvent("whatsapp", "t1", e, adapter)]);
    expect(sends).toEqual(["Menu"]);
  });
  it("hands over, then stays quiet while the person waits for the team", async () => {
    await run.runEvent("whatsapp", "t1", { id: "m2", kind: "message", text: "Talk to a person", person: "234", name: "Tolu", buttonId: "p", at: new Date() }, adapter);
    expect(sends.at(-1)).toContain("Loveth will reply here shortly");
    await run.runEvent("whatsapp", "t1", { id: "m3", kind: "message", text: "price", person: "234", at: new Date() }, adapter);
    expect(sends).toHaveLength(2);
    const waiting = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int n FROM growth.auto_runs WHERE flow_id=${id} AND kind='handover' AND status='waiting'`;
    expect(waiting[0].n).toBe(1);
  });
  it("remembers a question it had no words for", async () => {
    await run.runEvent("whatsapp", "t1", { id: "m4", kind: "message", text: "do you deliver to Ikorodu", person: "999", name: "Ada", at: new Date() }, adapter);
    const m = await prisma.$queryRaw<{ text: string }[]>`SELECT text FROM growth.auto_missed WHERE scope_id=${id}`;
    expect(m.map((x) => x.text)).toEqual(["do you deliver to Ikorodu"]);
  });
  it("does nothing when paused", async () => {
    await store.setFlowStatus(ws, id, "paused");
    expect(await run.runEvent("whatsapp", "t1", { id: "m5", kind: "message", text: "price", person: "777", at: new Date() }, adapter)).toBe(false);
  });
});
