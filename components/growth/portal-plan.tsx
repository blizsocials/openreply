"use client";

import { useMemo, useState } from "react";

/**
 * Client portal: the content plan as a calendar. The client taps a day to
 * read that post's idea, and can like it or leave a note on just that one.
 * Both are optional: the whole plan is still approved with one tap below.
 */

type PlanPost = { day: string; date: string; time?: string; format: string; hook: string; caption: string; visual: string };
type Feedback = { reaction: "like" | "change"; note?: string };
export type PortalPlanData = { id: string; week_of: string | Date; period: "week" | "month"; posts: PlanPost[]; client_status: string | null; client_note: string | null; post_feedback?: Record<string, Feedback> | null };

const INK = "#0E0E0E";
const YELLOW = "#FFD701";
const LINE = "#E8E6DF";
const MUTED = "#71717A";
const FORMAT_COLOR: Record<string, string> = { reel: "#E1306C", carousel: "#3B6FE0", photo: "#1F7A3A", story: "#9A5B05" };
const colorOf = (f: string) => FORMAT_COLOR[f.toLowerCase()] ?? MUTED;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function PortalPlan({ plan, onReact, onDecide }: {
  plan: PortalPlanData;
  onReact: (index: number, reaction: "like" | "change" | null, note: string) => Promise<void>;
  onDecide: (status: "approved" | "changes", note: string) => Promise<void>;
}) {
  const monthly = plan.period === "month";
  const start = new Date(typeof plan.week_of === "string" ? `${plan.week_of.slice(0, 10)}T00:00:00Z` : plan.week_of);
  const locked = !!plan.client_status;
  const [feedback, setFeedback] = useState<Record<string, Feedback>>(plan.post_feedback ?? {});
  const byDate = useMemo(() => {
    const m = new Map<string, number[]>();
    plan.posts.forEach((p, i) => { if (p.date) m.set(p.date, [...(m.get(p.date) ?? []), i]); });
    return m;
  }, [plan.posts]);
  const firstDay = plan.posts.findIndex((p) => !!p.date);
  const [selected, setSelected] = useState<number>(Math.max(0, firstDay));
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [planNote, setPlanNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  // The grid: Monday-first weeks covering the plan.
  const cells = useMemo(() => {
    const first = new Date(start);
    const last = new Date(start);
    if (monthly) { last.setUTCMonth(last.getUTCMonth() + 1); last.setUTCDate(0); } else last.setUTCDate(last.getUTCDate() + 6);
    const lead = (first.getUTCDay() + 6) % 7;
    const out: Array<Date | null> = Array.from({ length: lead }, () => null);
    for (let d = new Date(first); d <= last; d.setUTCDate(d.getUTCDate() + 1)) out.push(new Date(d));
    while (out.length % 7) out.push(null);
    return out;
  }, [start, monthly]);

  const liked = Object.values(feedback).filter((f) => f.reaction === "like").length;
  const noted = Object.values(feedback).filter((f) => f.reaction === "change").length;
  const p = plan.posts[selected];
  const fb = feedback[String(selected)];

  async function react(i: number, reaction: "like" | "change" | null, note = "") {
    setBusy(`react-${i}`); setError(null);
    try {
      await onReact(i, reaction, note);
      setFeedback((cur) => { const next = { ...cur }; if (reaction) next[String(i)] = { reaction, ...(note ? { note } : {}) }; else delete next[String(i)]; return next; });
      setNoteFor(null);
    } catch (e) { setError(e instanceof Error ? e.message : "That did not go through. Try again."); }
    finally { setBusy(null); }
  }

  function step(dir: number) {
    const order = plan.posts.map((x, i) => ({ i, d: x.date ?? "" })).sort((a, b) => a.d.localeCompare(b.d)).map((x) => x.i);
    const pos = order.indexOf(selected);
    const next = order[pos + dir];
    if (next !== undefined) { setSelected(next); setNoteFor(null); }
  }

  const box = { background: "#fff", borderRadius: 18, border: `1px solid ${LINE}` } as const;
  const btn = (primary?: boolean) => ({ minHeight: 46, borderRadius: 12, padding: "0 18px", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit", border: primary ? 0 : `1px solid ${LINE}`, background: primary ? YELLOW : "#fff", color: INK }) as const;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...box, padding: 16 }}>
        <p style={{ fontWeight: 700, margin: 0, fontSize: 16 }}>
          {monthly ? `Your plan for ${start.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}` : `Your plan for the week of ${start.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`}
        </p>
        <p style={{ fontSize: 13, color: MUTED, margin: "4px 0 0", lineHeight: 1.5 }}>
          {plan.posts.length} posts. {locked ? "Tap a day to look back at any post." : "Tap a day to see its post. If you like to, give it a heart or leave a note on that one. Then approve the plan below."}
        </p>
        {(liked > 0 || noted > 0) && <p style={{ fontSize: 12.5, margin: "8px 0 0", fontWeight: 600 }}>{liked ? `♥ ${liked} liked` : ""}{liked && noted ? " · " : ""}{noted ? `✎ ${noted} with a note` : ""}</p>}
      </div>

      <div style={{ ...box, padding: 10 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }}>
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} style={{ textAlign: "center", fontSize: 11, fontWeight: 700, color: MUTED }}>{d}</span>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
          {cells.map((d, k) => {
            if (!d) return <span key={k} />;
            const idx = byDate.get(dayKey(d)) ?? [];
            const on = idx.includes(selected);
            const has = idx.length > 0;
            const f = idx.map((i) => feedback[String(i)]).find(Boolean);
            return (
              <button
                key={k}
                type="button"
                disabled={!has}
                onClick={() => { setSelected(idx[0]); setNoteFor(null); }}
                aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${has ? `, ${plan.posts[idx[0]].format}` : ", no post"}`}
                style={{
                  position: "relative", height: monthly ? 54 : 70, borderRadius: 12, fontFamily: "inherit", cursor: has ? "pointer" : "default",
                  border: on ? `2px solid ${INK}` : `1px solid ${has ? LINE : "transparent"}`,
                  background: on ? INK : has ? "#FAF9F6" : "transparent", color: on ? "#fff" : has ? INK : "#C4C1B8",
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, padding: 0,
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 700 }}>{d.getUTCDate()}</span>
                {has && <span style={{ width: 7, height: 7, borderRadius: 99, background: on ? YELLOW : colorOf(plan.posts[idx[0]].format) }} />}
                {f && <span style={{ position: "absolute", top: 3, right: 5, fontSize: 10, color: on ? YELLOW : f.reaction === "like" ? "#E1306C" : "#9A5B05" }}>{f.reaction === "like" ? "♥" : "✎"}</span>}
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "10px 4px 2px", fontSize: 11.5, color: MUTED, fontWeight: 600 }}>
          {["Reel", "Carousel", "Photo", "Story"].filter((f) => plan.posts.some((x) => x.format?.toLowerCase() === f.toLowerCase())).map((f) => (
            <span key={f} style={{ display: "flex", alignItems: "center", gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: 99, background: colorOf(f), display: "inline-block" }} />{f}</span>
          ))}
        </div>
      </div>

      {p && (
        <div style={{ ...box, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" aria-label="Previous post" onClick={() => step(-1)} style={{ ...btn(), minHeight: 38, width: 38, padding: 0 }}>‹</button>
            <div style={{ flex: 1, textAlign: "center" }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>{p.day}{p.date ? `, ${new Date(`${p.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}` : ""}</p>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}><span style={{ color: colorOf(p.format), fontWeight: 700 }}>{p.format}</span>{p.time ? ` · ${p.time}` : ""}</p>
            </div>
            <button type="button" aria-label="Next post" onClick={() => step(1)} style={{ ...btn(), minHeight: 38, width: 38, padding: 0 }}>›</button>
          </div>
          <p style={{ fontWeight: 700, fontSize: 17, margin: "14px 0 6px", lineHeight: 1.35 }}>{p.hook}</p>
          <p style={{ whiteSpace: "pre-wrap", fontSize: 14, margin: 0, lineHeight: 1.6 }}>{p.caption}</p>
          {p.visual && <p style={{ fontSize: 13, color: "#3E3E3E", margin: "12px 0 0", background: "#F6F3EA", borderRadius: 12, padding: "10px 12px", lineHeight: 1.5 }}><b>What it will show:</b> {p.visual}</p>}

          {fb?.reaction === "change" && fb.note && noteFor !== selected && <p style={{ fontSize: 13, margin: "12px 0 0", background: "#FFF6E0", borderRadius: 12, padding: "10px 12px", lineHeight: 1.5 }}><b>Your note:</b> {fb.note}</p>}

          {!locked && (noteFor === selected ? (
            <div style={{ marginTop: 12 }}>
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={1000} autoFocus placeholder="What would you like changed on this post?" style={{ width: "100%", borderRadius: 12, border: `1px solid ${LINE}`, padding: 12, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }} />
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setNoteFor(null)} style={{ ...btn(), flex: 1 }}>Cancel</button>
                <button type="button" disabled={!draft.trim() || !!busy} onClick={() => void react(selected, "change", draft.trim())} style={{ ...btn(true), flex: 2, opacity: !draft.trim() ? 0.5 : 1 }}>{busy ? "Saving…" : "Save note"}</button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button type="button" aria-pressed={fb?.reaction === "like"} disabled={!!busy} onClick={() => void react(selected, fb?.reaction === "like" ? null : "like")} style={{ ...btn(), flex: 1, background: fb?.reaction === "like" ? "#FDE7EF" : "#fff", borderColor: fb?.reaction === "like" ? "#E1306C" : LINE, color: fb?.reaction === "like" ? "#B0124E" : INK }}>
                {fb?.reaction === "like" ? "♥ You like it" : "♡ I like it"}
              </button>
              <button type="button" disabled={!!busy} onClick={() => { setDraft(fb?.note ?? ""); setNoteFor(selected); }} style={{ ...btn(), flex: 1 }}>{fb?.reaction === "change" ? "✎ Edit note" : "✎ Leave a note"}</button>
            </div>
          ))}
          {error && <p style={{ color: "#B42318", fontSize: 13, margin: "10px 0 0", fontWeight: 600 }}>{error}</p>}
        </div>
      )}

      <div style={{ ...box, padding: 16 }}>
        {locked ? (
          <p style={{ margin: 0, fontWeight: 600, lineHeight: 1.5 }}>
            {plan.client_status === "approved" ? `You approved this plan. Thank you! We are now creating the posts${monthly ? " for the month" : ""}.` : "We have your feedback and are updating the plan."}
            {plan.client_note ? ` Your note: ${plan.client_note}` : ""}
          </p>
        ) : (
          <>
            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>Happy with the plan?</p>
            <textarea value={planNote} onChange={(e) => setPlanNote(e.target.value)} rows={2} maxLength={2000} placeholder="Anything about the whole plan? (optional when approving)" style={{ width: "100%", borderRadius: 12, border: `1px solid ${LINE}`, padding: 12, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              <button type="button" disabled={!!busy} onClick={async () => { setBusy("decide"); setError(null); try { await onDecide("approved", planNote); } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); } }} style={{ ...btn(true), flex: "2 1 180px" }}>{busy === "decide" ? "Sending…" : noted ? `Approve, with my ${noted} note${noted === 1 ? "" : "s"}` : "Approve the plan"}</button>
              <button type="button" disabled={!!busy} onClick={async () => { if (!planNote.trim() && !noted) { setError("Tell us what to change, here or on a post."); return; } setBusy("decide"); setError(null); try { await onDecide("changes", planNote || "See my notes on the posts"); } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); } }} style={{ ...btn(), flex: "1 1 140px" }}>Request changes</button>
            </div>
            <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0", lineHeight: 1.5 }}>Approving with notes is fine: we make the posts and adjust the ones you commented on.</p>
          </>
        )}
      </div>
    </div>
  );
}
