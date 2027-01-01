import { decide, type Decision, type Incoming, type Out, type Session } from "@/lib/flows/decide";
import type { FlowConfig, FlowPlatform } from "@/lib/flows/types";

/** Runs an automation in the browser, with the same rules the live one uses. */
export const PUBLIC_ONLY: FlowPlatform[] = ["youtube", "threads"];
export const DESK: FlowPlatform[] = ["linkedin", "x"];
export const NEW: Session = { step: {}, human: false, isNew: true };

/** An hour the office is open or shut, on a Monday in Lagos. Null when it never closes. */
export function atHour(c: FlowConfig, shut: boolean): Date | undefined {
  const { from, to } = c.hours;
  const h = shut ? (to < 24 ? to : from > 0 ? from - 1 : null) : from;
  return h === null ? undefined : new Date(Date.UTC(2027, 0, 4, h - 1, 30));
}

export function sampleSays(c: FlowConfig): string {
  const t = c.trigger;
  if (t.kind === "start") return "Start";
  if (t.kind === "join") return "";
  if (t.kind === "message" && t.when !== "word") return "Hello, good day";
  return t.anyWord ? "I love this!" : `${t.words[0] ?? "price"} please`;
}

export function run(p: FlowPlatform, c: FlowConfig, e: Partial<Incoming> & { text: string }, s: Session = NEW): { decision: Decision; session: Session } {
  const t = c.trigger;
  const decision = decide(c, { kind: t.kind, postId: t.postId ?? (t.scope === "any" ? null : "sample"), name: "Tolu", ...e }, s, { privateAllowed: !PUBLIC_ONLY.includes(p), pick: () => 0 });
  return { decision, session: decision.type === "act" ? { step: decision.step, human: !!decision.handover, isNew: false } : s };
}
/** The draft being written may have no chosen post yet; the preview should still play. */
export const playable = (c: FlowConfig): FlowConfig => (c.trigger.scope === "any" || c.trigger.postId ? c : { ...c, trigger: { ...c.trigger, postId: "sample" } });

export function verdict(d: Decision, c: FlowConfig): { ok: boolean; text: string } {
  if (d.type === "act") {
    const why = d.matched ? `“${d.matched}” is in there, so ` : "";
    const what = d.publicReply && d.messages.length ? "they get the public answer and the message." : d.publicReply ? "the reply goes out." : "the message goes out.";
    return { ok: true, text: why ? why + what : what[0].toUpperCase() + what.slice(1) };
  }
  const t = { no_match: c.trigger.kind === "message" && c.trigger.when !== "word" ? "Nothing is sent for this one." : "None of your words are in there, so nothing is sent.", other_post: "This only works on the post you chose.", other_trigger: "Nothing is sent for this one.", person_talking: "Someone from the team is talking to them, so it stays quiet.", already: "They already got it, so nothing is sent again.", question: "A real question. It is kept for you to answer.", angry: "They sound upset, so it is left for a person.", spam: "Looks like spam, so it is hidden." }[d.reason];
  return { ok: ["question", "angry", "spam", "already", "person_talking"].includes(d.reason), text: t };
}
export type { Out, Session };
/** True while a ready-made automation still has [words to fill in]. */
export function hasGaps(c: FlowConfig) {
  const all = [c.message.text, c.message.afterHours, c.reminder.text, c.nudge.text, ...c.publicReplies, ...c.message.buttons.flatMap((b) => [b.text, ...b.questions])];
  return all.some((t) => /\[[^\]]{3,}\]/.test(t));
}
