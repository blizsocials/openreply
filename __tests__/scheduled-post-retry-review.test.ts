import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const updateMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: async () => "test-workspace" }));
vi.mock("@/lib/db/client", () => ({ prisma: { scheduledPost: { updateMany } } }));

import { POST } from "@/app/api/scheduled-posts/[id]/route";

const request = (body: unknown) => new NextRequest("https://example.test/api/scheduled-posts/test-post", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const params = { params: Promise.resolve({ id: "test-post" }) };

beforeEach(() => {
  vi.clearAllMocks();
  updateMany.mockResolvedValue({ count: 1 });
});

describe("failed post retry review", () => {
  it("does not queue a retry until staff confirms destination review", async () => {
    const response = await POST(request({}), params);
    expect(response.status).toBe(400);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("queues a reviewed retry only for the failed post in the current workspace", async () => {
    const response = await POST(request({ reviewedDestinations: true }), params);
    expect(response.status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "test-post", workspaceId: "test-workspace", status: "FAILED" },
    }));
  });
});

