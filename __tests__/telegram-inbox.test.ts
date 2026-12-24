import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/connect/telegram", () => ({ telegramCall: vi.fn(), telegramToken: vi.fn() }));
import { fromUpdate } from "@/lib/connect/telegram-inbox";

describe("Telegram incoming messages", () => {
  it("keeps a group message with who sent it", () => {
    const m = fromUpdate({ update_id: 1, message: { message_id: 7, date: 1767225600, text: "How much is a studio day?", chat: { id: -100123, title: "Bliz Community", type: "supergroup" }, from: { id: 5, first_name: "Ada", last_name: "Obi", username: "adaobi" }, reply_to_message: { message_id: 3 } } });
    expect(m).toMatchObject({ chatId: "-100123", chatTitle: "Bliz Community", fromName: "Ada Obi", fromUsername: "adaobi", text: "How much is a studio day?", replyTo: 3 });
  });

  it("skips bots and updates without a message", () => {
    expect(fromUpdate({ update_id: 2, message: { message_id: 1, date: 0, text: "hi", chat: { id: 1, type: "private" }, from: { id: 9, is_bot: true } } })).toBeNull();
    expect(fromUpdate({ update_id: 3 })).toBeNull();
  });

  it("describes media without text", () => {
    expect(fromUpdate({ update_id: 4, message: { message_id: 2, date: 0, chat: { id: 1, type: "private", first_name: "Tola" }, from: { id: 2, first_name: "Tola" } } })?.text).toMatch(/photo/);
  });
});
