import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
import { tiktokSettingsProblem, type TiktokSettings } from "@/lib/connect/tiktok";

const base: TiktokSettings = { privacy: "PUBLIC_TO_EVERYONE", allowComment: false, allowDuet: false, allowStitch: false, commercial: false, yourBrand: false, brandedContent: false };

describe("tiktokSettingsProblem", () => {
  it("needs an audience chosen, with no default", () => {
    expect(tiktokSettingsProblem(null)).toMatch(/Choose who can view/);
    expect(tiktokSettingsProblem({ ...base, privacy: "" })).toMatch(/Choose who can view/);
    expect(tiktokSettingsProblem(base)).toBeNull();
  });
  it("needs a disclosure option once commercial content is switched on", () => {
    expect(tiktokSettingsProblem({ ...base, commercial: true })).toBe("You need to indicate if your content promotes yourself, a third party, or both.");
    expect(tiktokSettingsProblem({ ...base, commercial: true, yourBrand: true })).toBeNull();
  });
  it("refuses private branded content", () => {
    expect(tiktokSettingsProblem({ ...base, privacy: "SELF_ONLY", commercial: true, brandedContent: true })).toBe("Branded content visibility cannot be set to private.");
    expect(tiktokSettingsProblem({ ...base, privacy: "SELF_ONLY", commercial: true, yourBrand: true })).toBeNull();
  });
});
