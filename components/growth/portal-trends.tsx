"use client";

import { useState } from "react";

/** Client portal: trends the team picked for this brand. One tap to say yes or pass. */

type Trend = { id: string; title: string; url: string; why: string; idea: string; status: string; client_note: string | null };

export function PortalTrends({ token, trends }: { token: string; trends: Trend[] }) {
  const [list, setList] = useState(trends);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!list.length) return null;

  async function answer(id: string, yes: boolean) {
    setBusy(id); setError(null);
    const r = await fetch(`/api/portal/${token}/trend`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pitchId: id, yes, note }) }).then((x) => x.json()).catch(() => ({ success: false }));
    setBusy(null);
    if (!r.success) { setError(r.error ?? "That did not go through. Please try again."); return; }
    setList((l) => l.map((t) => (t.id === id ? { ...t, status: yes ? "accepted" : "declined", client_note: note || null } : t)));
    setNoteFor(null); setNote("");
  }

  const open = list.filter((t) => t.status === "sent").length;
  return (
    <section style={{ background: "#fff", borderRadius: 18, border: "1px solid #E8E6DF", padding: 16, marginBottom: 14 }}>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>🔥 Trending now{open ? `: ${open} for you to look at` : ""}</p>
      <p style={{ margin: "4px 0 12px", fontSize: 13, color: "#71717A", lineHeight: 1.5 }}>We picked these because they fit your brand. Trends fade within days, so the sooner you say yes, the better they do.</p>
      <div style={{ display: "grid", gap: 10 }}>
        {list.map((t) => (
          <div key={t.id} style={{ border: "1px solid #E8E6DF", borderRadius: 14, padding: 14, background: t.status === "sent" ? "#FFFDF2" : "#FAF9F6" }}>
            <p style={{ margin: 0, fontWeight: 700, lineHeight: 1.4 }}>{t.title}</p>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.55 }}><b>For you:</b> {t.idea}</p>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#71717A", lineHeight: 1.5 }}>{t.why}</p>
            {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 8, fontSize: 13, fontWeight: 700, color: "#0E0E0E" }}>Watch an example ↗</a>}
            {t.status === "sent" ? (
              noteFor === t.id ? (
                <div style={{ marginTop: 10 }}>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="Anything we should know? (optional)" style={{ width: "100%", borderRadius: 12, border: "1px solid #E8E6DF", padding: 10, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button type="button" disabled={busy === t.id} onClick={() => void answer(t.id, true)} style={{ flex: 2, minHeight: 46, border: 0, borderRadius: 12, background: "#FFD701", fontWeight: 700, fontFamily: "inherit", fontSize: 14, cursor: "pointer" }}>{busy === t.id ? "Sending…" : "Yes, let's do it"}</button>
                    <button type="button" disabled={busy === t.id} onClick={() => void answer(t.id, false)} style={{ flex: 1, minHeight: 46, border: "1px solid #E8E6DF", borderRadius: 12, background: "#fff", fontWeight: 600, fontFamily: "inherit", fontSize: 14, cursor: "pointer" }}>Not this one</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button type="button" disabled={busy === t.id} onClick={() => void answer(t.id, true)} style={{ flex: 2, minHeight: 46, border: 0, borderRadius: 12, background: "#FFD701", fontWeight: 700, fontFamily: "inherit", fontSize: 14, cursor: "pointer" }}>{busy === t.id ? "Sending…" : "Yes, let's do it"}</button>
                  <button type="button" onClick={() => { setNoteFor(t.id); setNote(""); }} style={{ flex: 1, minHeight: 46, border: "1px solid #E8E6DF", borderRadius: 12, background: "#fff", fontWeight: 600, fontFamily: "inherit", fontSize: 14, cursor: "pointer" }}>Add a note</button>
                </div>
              )
            ) : (
              <p style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 700, color: t.status === "accepted" ? "#1F7A3A" : "#71717A" }}>{t.status === "accepted" ? "✓ You said yes. We are on it." : "You passed on this one."}</p>
            )}
          </div>
        ))}
      </div>
      {error && <p style={{ color: "#B42318", fontSize: 13, fontWeight: 600, margin: "10px 0 0" }}>{error}</p>}
    </section>
  );
}
