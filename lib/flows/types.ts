import { z } from "zod";

/** Automations on every platform except Instagram. Shared by the builder, the API and the worker. */

export const FLOW_PLATFORMS = ["facebook", "whatsapp", "telegram", "youtube", "linkedin", "threads", "tiktok", "x"] as const;
export type FlowPlatform = (typeof FLOW_PLATFORMS)[number];
export type FlowStatus = "draft" | "review" | "on" | "paused";

const https = z.string().trim().max(600).refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Links must start with https://");
const word = z.string().trim().min(1).max(60);

export const buttonSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().max(40).default(""),
  /** What happens when it is tapped. */
  then: z.enum(["reply", "ask", "link", "file", "person"]).default("reply"),
  text: z.string().trim().max(1000).default(""),
  url: https.default(""),
  questions: z.array(z.string().trim().max(200)).max(5).default([]),
});
export type FlowButton = z.infer<typeof buttonSchema>;

export const configSchema = z.object({
  trigger: z.object({
    kind: z.enum(["comment", "message", "start", "join", "mention"]).default("comment"),
    scope: z.enum(["post", "any", "next"]).default("any"),
    postId: z.string().max(200).nullish(),
    postLabel: z.string().max(300).nullish(),
    postThumb: z.string().max(1500).nullish(),
    postUrl: z.string().max(600).nullish(),
    words: z.array(word).max(20).default([]),
    anyWord: z.boolean().default(false),
    when: z.enum(["first", "after_hours", "word", "any"]).default("word"),
  }).prefault({}),
  publicReplies: z.array(z.string().trim().max(1000)).max(6).default([]),
  message: z.object({
    text: z.string().trim().max(3500).default(""),
    afterHours: z.string().trim().max(1000).default(""),
    linkUrl: https.default(""),
    linkLabel: z.string().trim().max(20).default(""),
    fileUrl: https.default(""),
    fileName: z.string().trim().max(80).default(""),
    buttons: z.array(buttonSchema).max(6).default([]),
  }).prefault({}),
  hours: z.object({ from: z.number().int().min(0).max(23).default(8), to: z.number().int().min(1).max(24).default(18), weekends: z.boolean().default(false) }).prefault({}),
  handTo: z.string().trim().max(60).default(""),
  handEmail: z.union([z.literal(""), z.email()]).default(""),
  once: z.boolean().default(true),
  waitMinutes: z.number().int().min(0).max(30).default(0),
  keepQuestions: z.boolean().default(false),
  holdSpam: z.boolean().default(false),
  skipAngry: z.boolean().default(false),
  stopForPerson: z.boolean().default(true),
  nudge: z.object({ on: z.boolean().default(false), hours: z.number().int().min(1).max(22).default(3), text: z.string().trim().max(600).default("") }).prefault({}),
  reminder: z.object({ on: z.boolean().default(false), day: z.number().int().min(0).max(6).default(0), hour: z.number().int().min(0).max(23).default(19), text: z.string().trim().max(600).default("") }).prefault({}),
  perDay: z.number().int().min(1).max(1000).default(150),
  perMonth: z.number().int().min(1).max(1000).default(900),
  desk: z.object({ tone: z.enum(["warm", "expert", "straight"]).default("warm"), draft: z.string().trim().max(1000).default("") }).prefault({}),
});
export type FlowConfig = z.infer<typeof configSchema>;
export const emptyConfig = (): FlowConfig => configSchema.parse({});

export type Flow = {
  id: string; platform: FlowPlatform; clientId: string | null; connectionId: string; targetId: string; name: string; mode: "easy" | "detailed";
  config: FlowConfig; status: FlowStatus; note: string; builtBy: string; activatedAt: string | null; lastError: string; updatedAt: string;
  people: number; sent: number; failed: number; waiting: number;
};
