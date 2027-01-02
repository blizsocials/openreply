import { describe, expect, it } from "vitest";
import { plainReason } from "@/lib/publishing/reasons";

describe("publishing failure guidance", () => {
  it("keeps a Threads account ID error instead of calling it a media ratio error", () => {
    const error = "Threads: Unsupported post request. Object with ID '30078918825061024' does not exist, cannot be loaded due to missing permissions, or does not support this operation";
    expect(plainReason(error)).toContain("Unsupported post request");
  });

  it("still identifies an actual aspect ratio error", () => {
    expect(plainReason("Unsupported aspect ratio for image")).toContain("rejected the media");
  });

  it("warns staff to check all destinations after an interrupted multi-platform post", () => {
    const advice = plainReason("Publishing was interrupted. A platform may have received the post before its result was saved.");
    expect(advice).toContain("every selected platform");
    expect(advice).toContain("still timely");
  });
});

