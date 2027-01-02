import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const findFirst = vi.hoisted(() => vi.fn());
const updateMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: async () => "test-workspace" }));
vi.mock("@/lib/db/client", () => ({ prisma: { scheduledPost: { findFirst, updateMany } } }));

import { POST } from "@/app/api/scheduled-posts/[id]/route";

const request = (body: unknown) => new NextRequest("https://example.test/api/scheduled-posts/test-post", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const params = { params: Promise.resolve({ id: "test-post" }) };

beforeEach(() => {
  vi.clearAllMocks();
  findFirst.mockResolvedValue({ externalPostIds: { linkedin: "posted-id" }, updatedAt: new Date("2027-01-01T12:00:00Z") });
  updateMany.mockResolvedValue({ count: 1 });
});

describe("failed post retry review", () => {
  it("rejects a direct retry without both destination and timing review", async () => {
    for (const body of [{}, { reviewedDestinations: true }, { confirmedTimely: true }]) {
      const response = await POST(request(body), params);
      expect(response.status).toBe(400);
    }
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("requires a person to resolve every uncertain destination before retry", async () => {
    findFirst.mockResolvedValue({ externalPostIds: { "~youtube": "1|ref" }, updatedAt: new Date("2027-01-01T12:00:00Z") });
    const response = await POST(request({ reviewedDestinations: true, confirmedTimely: true, live: {} }), params);
    expect(response.status).toBe(400);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("queues only the reviewed failed post and preserves recorded destinations", async () => {
    const response = await POST(request({ reviewedDestinations: true, confirmedTimely: true, live: {} }), params);
    expect(response.status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "test-post", workspaceId: "test-workspace", status: "FAILED", updatedAt: new Date("2027-01-01T12:00:00Z") },
      data: expect.objectContaining({ externalPostIds: { linkedin: "posted-id" }, attempts: 1 }),
    }));
  });
});

