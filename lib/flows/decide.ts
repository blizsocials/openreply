import { matchKeywords } from "@/lib/utils/keyword-matcher";
import type { FlowButton, FlowConfig } from "@/lib/flows/types";

/**
 * What an automation does with one incoming comment or message. Pure: the
 * worker and the "Pretend to be a customer" box both call it, so the preview
 * can never promise something the real thing does not do.
 */

export type Incoming = { kind: "comment" | "message" | "start" | "join" | "mention"; text: string; postId?: string | null; name?: string; buttonId?: string | null; at?: Date };
export type Step = { at?: "menu" | "asking"; buttonId?: string; index?: number; answers?: string[] };
export type Session = { step: Step; human: boolean; isNew: boolean };
export type Out = { text: string; buttons?: { id: string; label: string }[]; link?: { url: string; label: string }; file?: { url: string; name: string } };
export type Decision =
  | { type: "ignore"; reason: "no_match" | "other_post" | "other_trigger" | "person_talking" | "already" | "question" | "angry" | "spam" }
  | { type: "act"; publicReply?: string; messages: Out[]; step: Step; handover?: string; matched: string | null; optIn?: boolean };

const SPAM = /(t\.me\/|bit\.ly|wa\.me\/|crypto|forex signal|bitcoin|gain .{0,12}followers|\$\$\$|click my (profile|bio)|investment platform|sugar mummy|hack(er|ing)? (service|account)|recover your (money|funds))/i;
const ANGRY = /\b(scam(mer)?s?|fraud|thie(f|ves)|refund|useless|rubbish|nonsense|worst|lied|liars?|disappoint\w*|never (again|received|delivered)|still waiting|police|sue)\b/i;
export const looksLikeSpam = (t: string) => SPAM.test(t);
export const looksAngry = (t: string) => ANGRY.test(t);
/** A real question, not just a keyword: has a question mark or a question word and is more than a few words. */
export const looksLikeQuestion = (t: string) => t.trim().split(/\s+/).length >= 4 && (/\?/.test(t) || /^(how|what|why|when|where|which|who|can|could|do|does|is|are|will|would|should)\b/i.test(t.trim()));

export const firstName = (name?: string) => (name ?? "").trim().replace(/^@/, "").split(/[\s._]+/)[0]?.replace(/[^\p{L}\p{N}'-]/gu, "") ?? "";
/** Fills {first_name}. Without a name the sentence is tidied rather than left with a gap. */
export function fill(text: string, name?: string) {
  const n = firstName(name);
  const nice = n ? n[0].toUpperCase() + n.slice(1) : "";
  if (nice) return text.replace(/\{(first_name|name)\}/gi, nice);
  return text.replace(/,?\s*\{(first_name|name)\}/gi, "").replace(/^\s*,\s*/, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()).trim();
}

/** Lagos office hours. */
export function isOpen(hours: FlowConfig["hours"], at = new Date()) {
  const lagos = new Date(at.getTime() + 3600_000);
  const day = lagos.getUTCDay(), h = lagos.getUTCHours();
  if (!hours.weekends && (day === 0 || day === 6)) return false;
  return h >= hours.from && h < hours.to;
}

export function wordHit(c: FlowConfig, text: string): { matched: boolean; word: string | null } {
  if (c.trigger.anyWord) return { matched: true, word: null };
  const r = matchKeywords(text, c.trigger.words, true);
  return { matched: r.matched, word: r.matchedKeyword };
}

const live = (b: FlowButton) => b.label.trim() !== "";

function opening(c: FlowConfig, name: string | undefined, at: Date): Out {
  const text = c.message.afterHours && !isOpen(c.hours, at) ? c.message.afterHours : c.message.text;
  const buttons = c.message.buttons.filter(live).map((b) => ({ id: b.id, label: b.label }));
  return {
    text: fill(text, name),
    ...(buttons.length ? { buttons } : {}),
    ...(c.message.linkUrl ? { link: { url: c.message.linkUrl, label: c.message.linkLabel || "Open link" } } : {}),
    ...(c.message.fileUrl ? { file: { url: c.message.fileUrl, name: c.message.fileName || "File" } } : {}),
  };
}

function afterButton(b: FlowButton, c: FlowConfig, name?: string): { out: Out[]; step: Step; handover?: string } {
  const who = c.handTo || "someone from the team";
  const questions = b.questions.filter((q) => q.trim());
  if (b.then === "ask" && questions.length) return { out: [{ text: fill(b.text ? `${b.text}\n\n${questions[0]}` : questions[0], name) }], step: { at: "asking", buttonId: b.id, index: 0, answers: [] } };
  if (b.then === "person") return { out: [{ text: fill(b.text || `Thank you. ${who[0].toUpperCase() + who.slice(1)} will reply here shortly.`, name) }], step: {}, handover: `Tapped "${b.label}"` };
  if (b.then === "link" && b.url) return { out: [{ text: fill(b.text || "Here you go.", name), link: { url: b.url, label: b.label.slice(0, 20) } }], step: {} };
  if (b.then === "file" && b.url) return { out: [{ text: fill(b.text || "Here you go.", name), file: { url: b.url, name: b.label } }], step: {} };
  return { out: [{ text: fill(b.text || "Thank you.", name) }], step: {} };
}

/** `startsHere` is false when the platform cannot send private messages (YouTube, Threads): only public replies are used. */
export function decide(c: FlowConfig, e: Incoming, s: Session, opts: { privateAllowed: boolean; pick?: (n: number) => number } = { privateAllowed: true }): Decision {
  const at = e.at ?? new Date();
  const chat = e.kind === "message" || e.kind === "start";

  // A conversation already in progress comes first.
  if (chat && s.human && c.stopForPerson) return { type: "ignore", reason: "person_talking" };
  if (chat && e.kind === "message" && !s.isNew) {
    const tapped = c.message.buttons.filter(live).find((b) => b.id === e.buttonId || b.label.trim().toLowerCase() === e.text.trim().toLowerCase());
    if (s.step.at !== "asking" && tapped) {
      const r = afterButton(tapped, c, e.name);
      return { type: "act", messages: r.out, step: r.step, handover: r.handover, matched: tapped.label };
    }
    if (s.step.at === "asking") {
      const b = c.message.buttons.find((x) => x.id === s.step.buttonId);
      const qs = (b?.questions ?? []).filter((q) => q.trim());
      const answers = [...(s.step.answers ?? []), e.text.trim().slice(0, 500)];
      const next = (s.step.index ?? 0) + 1;
      if (b && next < qs.length) return { type: "act", messages: [{ text: fill(qs[next], e.name) }], step: { at: "asking", buttonId: b.id, index: next, answers }, matched: null };
      const summary = qs.map((q, i) => `${q} ${answers[i] ?? ""}`).join("\n");
      const who = c.handTo || "Someone from the team";
      return { type: "act", messages: [{ text: fill(`Thank you {first_name}, I have everything. ${who} will reply here shortly.`, e.name) }], step: {}, handover: `${b?.label ?? "Questions"}\n${summary}`, matched: null };
    }
  }

  const t = c.trigger;
  if (t.kind === "comment" || t.kind === "mention") {
    if (e.kind !== t.kind) return { type: "ignore", reason: "other_trigger" };
    if (t.scope !== "any" && (!t.postId || t.postId !== e.postId)) return { type: "ignore", reason: "other_post" };
  } else if (t.kind === "start" && e.kind !== "start") return { type: "ignore", reason: "other_trigger" };
  else if (t.kind === "join" && e.kind !== "join") return { type: "ignore", reason: "other_trigger" };
  else if (t.kind === "message" && !chat) return { type: "ignore", reason: "other_trigger" };

  let matched: string | null = null;
  const needsWord = t.kind === "comment" || t.kind === "mention" || (t.kind === "message" && t.when === "word");
  if (t.kind === "message" && t.when === "first" && !s.isNew) return { type: "ignore", reason: "no_match" };
  if (t.kind === "message" && t.when === "after_hours" && (isOpen(c.hours, at) || !s.isNew)) return { type: "ignore", reason: "no_match" };
  if (e.kind === "comment" && c.holdSpam && looksLikeSpam(e.text)) return { type: "ignore", reason: "spam" };
  if (e.kind === "comment" && c.skipAngry && looksAngry(e.text)) return { type: "ignore", reason: "angry" };
  if (needsWord) {
    const hit = wordHit(c, e.text);
    if (!hit.matched) return { type: "ignore", reason: c.keepQuestions && looksLikeQuestion(e.text) ? "question" : "no_match" };
    matched = hit.word;
  }
  if (c.once && !s.isNew && e.kind === "comment") return { type: "ignore", reason: "already" };

  const replies = c.publicReplies.filter((r) => r.trim());
  const pick = opts.pick ?? ((n: number) => Math.floor(Math.random() * n));
  const publicReply = e.kind === "comment" && replies.length ? fill(replies[pick(replies.length) % replies.length], e.name) : undefined;
  const first = opts.privateAllowed && c.message.text.trim() ? [opening(c, e.name, at)] : [];
  if (!publicReply && !first.length) return { type: "ignore", reason: "no_match" };
  return { type: "act", publicReply, messages: first, step: first[0]?.buttons ? { at: "menu" } : {}, matched };
}
