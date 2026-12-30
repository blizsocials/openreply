import { describe, expect, it } from "vitest";
import { parseFacebookAutomationEvents } from "@/lib/meta/facebook-automation-events";

describe("Facebook Page automation webhook parsing", () => {
  it("accepts new visitor comments and inbound Messenger text for the Page", () => {
    expect(parseFacebookAutomationEvents({ object: "page", entry: [{
      id: "page-1",
      changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "comment-1", post_id: "page-1_post-1", from: { id: "visitor-1" }, message: "  price please  " } }],
      messaging: [{ sender: { id: "visitor-2" }, message: { mid: "message-1", text: "  Hello " } }],
    }] })).toEqual([
      { pageId: "page-1", eventId: "comment-1", kind: "comment", postId: "page-1_post-1", senderId: "visitor-1", text: "price please" },
      { pageId: "page-1", eventId: "message-1", kind: "message", postId: null, senderId: "visitor-2", text: "Hello" },
    ]);
  });

  it("ignores echoes, Page comments, edits, empty text and non-Page objects", () => {
    expect(parseFacebookAutomationEvents({ object: "page", entry: [{
      id: "page-1",
      changes: [
        { field: "feed", value: { item: "comment", verb: "add", comment_id: "self", from: { id: "page-1" }, message: "price" } },
        { field: "feed", value: { item: "comment", verb: "edited", comment_id: "edited", from: { id: "visitor" }, message: "price" } },
      ],
      messaging: [
        { sender: { id: "visitor" }, message: { mid: "echo", text: "price", is_echo: true } },
        { sender: { id: "visitor" }, message: { mid: "empty", text: "   " } },
      ],
    }] })).toEqual([]);
    expect(parseFacebookAutomationEvents({ object: "instagram", entry: [] })).toEqual([]);
  });
});
