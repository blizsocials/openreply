import { expect, it, vi } from "vitest";
vi.stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
vi.stubEnv("GOOGLE_CLIENT_ID", "id");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
const db = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ prisma: { socialConnection: db } }));
import { driveAccessToken } from "@/lib/connect/gdrive";
import { encryptToken } from "@/lib/meta/oauth";

it("reuses a good pass and renews one that would end too soon", async () => {
  db.findUnique.mockResolvedValue({ id: "c1", platform: "gdrive", accessToken: encryptToken("first"), refreshToken: encryptToken("refresh"), expiresAt: new Date(Date.now() + 30 * 60_000) });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ access_token: "second", expires_in: 3600 }))));
  expect([await driveAccessToken("c1"), await driveAccessToken("c1")]).toEqual(["first", "first"]);
  expect(db.findUnique).toHaveBeenCalledTimes(1);
  expect(await driveAccessToken("c1", 45 * 60_000)).toBe("second");
  expect(await driveAccessToken("c1")).toBe("second");
  expect(db.update).toHaveBeenCalledTimes(1);
});
