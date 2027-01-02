import { afterEach, describe, expect, it, vi } from "vitest";

const ACC = "66b2e19d8c3f5a7e9d0b1c2d";
vi.mock("@/lib/db/client", () => ({ prisma: { socialConnection: { findUnique: async () => ({ id: "c", workspaceId: "w", externalId: `zernio:${ACC}` }) }, zernioConnection: { findUnique: async () => ({ apiKey: "k" }) } } }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: (t: string) => t, encryptToken: (t: string) => t }));
afterEach(() => vi.unstubAllGlobals());
function web(answer: (url: string) => [object, number?]) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => { calls.push({ url: u, body: init.body ? JSON.parse(String(init.body)) : null }); const [b, status = 200] = answer(u); return new Response(JSON.stringify(b), { status }); }));
  return calls;
}
const load = () => import("@/lib/connect/zernio-inbox");
const t = "2027-01-02T10:00:00.000Z";

describe("TikTok in the Inbox", () => {
  it("shows comments with their answers even when messages are not allowed, and shares the answer for a while", async () => {
    const calls = web((u) => u.includes("/comments/posts") ? [{ data: [{ id: "v1", content: "Trade fair", createdTime: t, commentCount: 2 }] }]
      : u.includes("/comments?") ? [{ data: [{ id: `${ACC}:v1:1`, message: "How much?", createdTime: t, from: { username: "ada" }, replies: [{ id: `${ACC}:v1:2`, message: "Hi Ada", createdTime: t, from: { isOwner: true } }] }] }]
        : [{ error: { message: "This account needs Advanced Access" } }, 403]);
    const { tiktokInbox, forget } = await load();
    forget("c");
    const a = await tiktokInbox("c");
    expect(a.posts[0].comments.map((c) => [c.actorName, c.text, c.fromPage, c.parent])).toEqual([["ada", "How much?", false, null], [null, "Hi Ada", true, `${ACC}:v1:1`]]);
    expect([a.postsError, a.chatsError]).toEqual([null, "This account needs Advanced Access"]);
    await tiktokInbox("c");
    expect(calls).toHaveLength(3);
  });
  it("answers a comment once, and never one left for another account", async () => {
    const calls = web(() => [{}, 201]);
    const { replyTiktokComment } = await load();
    await replyTiktokComment("c", `${ACC}:v1:1`, "Hello");
    expect(calls).toEqual([{ url: `https://api.zernio.com/v2/comments/${encodeURIComponent(`${ACC}:v1:1`)}/replies`, body: { text: "Hello" } }]);
    await expect(replyTiktokComment("c", "other:v1:1", "Hello")).rejects.toThrow("Choose a comment");
    expect(calls).toHaveLength(1);
  });
  it("reads a chat oldest first and sends from the right account", async () => {
    const calls = web((u) => u.includes("/conversations/") ? [{ data: [{ id: "2", direction: "outgoing", message: "Hi", sentAt: t }, { id: "1", direction: "incoming", message: null, attachments: [{ type: "image" }], createdAt: t }] }] : [{}]);
    const { tiktokChat, sendTiktokMessage } = await load();
    expect((await tiktokChat("c", "x")).map((m) => [m.id, m.fromMe, m.text])).toEqual([["1", false, "(image) Open TikTok to see it."], ["2", true, "Hi"]]);
    await sendTiktokMessage("c", "x", "Thanks");
    expect(calls.at(-1)).toEqual({ url: "https://api.zernio.com/v2/messages", body: { conversationId: "x", accountId: ACC, message: "Thanks" } });
  });
});
