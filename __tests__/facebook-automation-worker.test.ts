import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeFacebookLoginToken } from "@/lib/meta/facebook-login";

const mock = vi.hoisted(() => ({
  query: vi.fn(), execute: vi.fn(), findAccount: vi.fn(),
  decrypt: vi.fn(), sendPrivate: vi.fn(), sendMessenger: vi.fn(),
}));
vi.mock("@/lib/db/client", () => ({ prisma: { $queryRaw: mock.query, $executeRaw: mock.execute, instagramAccount: { findFirst: mock.findAccount } } }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: mock.decrypt }));
vi.mock("@/lib/meta/facebook-inbox", () => ({ sendFacebookCommentPrivateReply: mock.sendPrivate, sendMessengerReply: mock.sendMessenger }));

import { processFacebookAutomations } from "@/lib/meta/facebook-automation-worker";

const event = { id: BigInt(1), workspace_id: "workspace", page_id: "page-1", kind: "comment", post_id: "page-1_post-1", event_id: "comment-1", sender_id: "visitor", message_text: "What is the price?", created_at: new Date() };
const rule = { id: "rule-1", instagram_account_id: "account-1", post_id: null, keyword: "price", reply_text: "Here is the price list." };

beforeEach(() => {
  process.env.FACEBOOK_AUTOMATIONS_ENABLED = "true";
  vi.clearAllMocks();
  mock.execute.mockResolvedValue(1);
  mock.findAccount.mockResolvedValue({ accessToken: "stored-token" });
  mock.decrypt.mockReturnValue(encodeFacebookLoginToken({ ig: "ig-1", page: "page-1", t: "page-token" }));
  mock.sendPrivate.mockResolvedValue({ id: "sent-1" });
  mock.sendMessenger.mockResolvedValue({ id: "sent-2" });
});

describe("Facebook automation worker", () => {
  it("does not read events or send when the launch gate is closed", async () => {
    delete process.env.FACEBOOK_AUTOMATIONS_ENABLED;
    expect(await processFacebookAutomations()).toBe(0);
    expect(mock.query).not.toHaveBeenCalled();
    expect(mock.sendPrivate).not.toHaveBeenCalled();
  });
  it("delivers one private reply for a matching Page comment", async () => {
    mock.query.mockResolvedValueOnce([event]).mockResolvedValueOnce([rule]);
    expect(await processFacebookAutomations()).toBe(1);
    expect(mock.sendPrivate).toHaveBeenCalledWith(expect.any(String), "comment-1", "Here is the price list.");
    expect(mock.sendMessenger).not.toHaveBeenCalled();
  });

  it("does not send when another worker already claimed the event", async () => {
    mock.query.mockResolvedValueOnce([event]).mockResolvedValueOnce([rule]);
    mock.execute.mockResolvedValueOnce(0);
    expect(await processFacebookAutomations()).toBe(0);
    expect(mock.sendPrivate).not.toHaveBeenCalled();
  });

  it("marks a nonmatching event processed without replying", async () => {
    mock.query.mockResolvedValueOnce([{ ...event, message_text: "Hello" }]).mockResolvedValueOnce([rule]);
    expect(await processFacebookAutomations()).toBe(0);
    expect(mock.execute).toHaveBeenCalledTimes(1);
    expect(mock.sendPrivate).not.toHaveBeenCalled();
  });

  it("keeps a post-specific rule silent on another Page post", async () => {
    mock.query.mockResolvedValueOnce([event]).mockResolvedValueOnce([{ ...rule, post_id: "page-1_post-2" }]);
    expect(await processFacebookAutomations()).toBe(0);
    expect(mock.sendPrivate).not.toHaveBeenCalled();
  });

  it("holds a failed send for review without an automatic retry", async () => {
    mock.query.mockResolvedValueOnce([event]).mockResolvedValueOnce([rule]);
    mock.sendPrivate.mockRejectedValueOnce(new Error("Meta refused the reply"));
    expect(await processFacebookAutomations()).toBe(0);
    expect(mock.sendPrivate).toHaveBeenCalledTimes(1);
    expect(mock.execute).toHaveBeenCalledTimes(3);
  });
});
