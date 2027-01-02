import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() }));
const connection = vi.hoisted(() => ({ findUnique: vi.fn() }));
const alert = vi.hoisted(() => vi.fn(async () => undefined));
const linkedinPublish = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/client", () => ({ prisma: { scheduledPost: db, socialConnection: connection } }));
vi.mock("@/lib/publishing/alerts", () => ({ alertPostFailed: alert }));
vi.mock("@/lib/connect/linkedin", () => ({ linkedinAccessToken: vi.fn(async () => "token"), linkedinPublish }));

import { publishDuePosts } from "@/lib/publishing/publish-due";

beforeEach(() => {
  vi.clearAllMocks();
  db.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "post-1", attempts: 0, instagramAccountId: null }]);
  db.findUnique.mockResolvedValue({
    id: "post-1", platforms: ["linkedin"], socialConnectionIds: ["li-1"],
    instagramAccountId: null, mediaAssetIds: [], externalPostIds: null,
    platformSettings: null, mediaKind: "IMAGE", caption: "Test post",
  });
  db.updateMany.mockResolvedValue({ count: 1 });
  connection.findUnique.mockResolvedValue({ id: "li-1", platform: "linkedin", externalId: "page-1" });
  linkedinPublish.mockRejectedValue(new Error("Connection closed after upload"));
});

describe("ambiguous external send failure", () => {
  it("holds the post for review and alerts staff without scheduling an automatic replay", async () => {
    await expect(publishDuePosts()).resolves.toEqual({ published: 0, failed: 1, recovered: 0 });
    expect(linkedinPublish).toHaveBeenCalledTimes(1);
    expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "post-1", status: "PUBLISHING" },
      data: expect.objectContaining({ status: "FAILED", errorMessage: "Connection closed after upload" }),
    }));
    expect(db.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "SCHEDULED" }) }));
    expect(alert).toHaveBeenCalledWith("post-1");
  });
});

