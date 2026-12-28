import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
import { telegramKeywordMatches } from "../lib/connect/telegram-automations";

describe("Telegram automation keyword matching", () => {
  it("matches a standalone keyword regardless of case and punctuation", () => {
    expect(telegramKeywordMatches("Hi! Tell me the price.", "hi")).toBe(true);
    expect(telegramKeywordMatches("Can I see the PRICE?", "price")).toBe(true);
  });

  it("does not reply when a keyword only occurs inside another word", () => {
    expect(telegramKeywordMatches("This is a thing", "hi")).toBe(false);
    expect(telegramKeywordMatches("Please open the window", "win")).toBe(false);
  });

  it("handles multiword phrases and literal punctuation", () => {
    expect(telegramKeywordMatches("Could you send a  price   list?", "price list")).toBe(true);
    expect(telegramKeywordMatches("I want C++ lessons", "C++")).toBe(true);
    expect(telegramKeywordMatches("A C language class", "C++")).toBe(false);
    expect(telegramKeywordMatches("Anything", "  ")).toBe(false);
  });
});
