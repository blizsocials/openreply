"use client";

import { useState } from "react";
import type { PortalData } from "@/lib/growth/portal";
import { PortalPlan, type PortalPlanData } from "@/components/growth/portal-plan";
import { PortalFeed } from "@/components/growth/portal-feed";
import { PortalTrends } from "@/components/growth/portal-trends";

const fmt = (v: number | null | undefined) => (v == null ? "Collecting" : v.toLocaleString("en-NG"));
const when = (d: string | Date | null) => (d ? new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const SRC: Record<string, string> = { comment_automation: "Instagram comment", lead_ad: "Lead ad", email_signup: "Signup page", whatsapp: "WhatsApp", import: "Imported", manual: "Added by team" };

export function PortalView({ token, data }: { token: string; data: PortalData }) {
  const [tab, setTab] = useState<"overview" | "approve" | "plan" | "feed" | "ask" | "leads" | "reports">(data.posts.some((p) => p.status === "SCHEDULED" && !p.approval) ? "approve" : "overview");
  const [posts, setPosts] = useState(data.posts);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState(data.plan);
  const monthly = plan?.period === "month";
  const planName = monthly ? `${new Date(plan!.week_of).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}'s plan` : "Next week's plan";
  const [askDone, setAskDone] = useState<string | null>(null);
  async function post(path: string, body: unknown) {
    const r = await fetch(`/api/portal/${token}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ success: false, error: "Could not send. Try again." }));
    if (!r.success) throw new Error(r.error || "Could not send. Try again.");
  }
  const pending = posts.filter((p) => p.status === "SCHEDULED" && (!p.approval || p.approval.status === "PENDING")).length;

  async function decide(id: string, status: "APPROVED" | "CHANGES") {
    if (status === "CHANGES" && !notes[id]?.trim()) return window.alert("Tell us what to change, so we get it right.");
    setBusy(id);
    const ok = await sendDecision(id, status, notes[id] ?? "");
    setBusy(null);
    if (!ok) window.alert("That did not go through. Please try again.");
  }
  async function sendDecision(id: string, status: "APPROVED" | "CHANGES", note: string) {
    const r = await fetch(`/api/portal/${token}/decide`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postId: id, status, note }) }).then((x) => x.json()).catch(() => ({ success: false }));
    if (r.success) setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, approval: { status, note, decidedAt: new Date() } } : p)));
    return !!r.success;
  }

  const n = data.numbers;
  const reachChange = n.reach30 != null && n.reachPrev ? Math.round(((n.reach30 - n.reachPrev) / n.reachPrev) * 100) : null;
  const card = (label: string, value: string, sub?: string, dark?: boolean) => (
    <div style={{ background: dark ? "#0E0E0E" : "#fff", color: dark ? "#fff" : "#0E0E0E", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }}>
      <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: dark ? "#FFD701" : "#71717A", margin: 0 }}>{label}</p>
      <p style={{ fontSize: 26, fontWeight: 700, margin: "6px 0 0" }}>{value}</p>
      {sub && <p style={{ fontSize: 12, margin: "2px 0 0", color: dark ? "#d4d4d8" : "#71717A" }}>{sub}</p>}
    </div>
  );

  return (
    <main style={{ minHeight: "100vh", background: "#F4F2EC", fontFamily: "Poppins, Arial, sans-serif", color: "#0E0E0E" }}>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "20px 16px 60px" }}>
        <header style={{ background: "radial-gradient(120% 140% at 100% 0%, #3a2f05 0%, #0E0E0E 55%)", color: "#fff", borderRadius: 24, padding: "22px 20px", marginBottom: 14, boxShadow: "0 18px 40px rgba(0,0,0,.18)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <img src="/bliz-app-logo.png" alt="" width={38} height={38} style={{ borderRadius: 10 }} />
            <p style={{ margin: 0, fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: "#FFD701", fontWeight: 700 }}>Blizsocials client portal</p>
          </div>
          <h1 style={{ margin: "14px 0 4px", fontSize: 26, lineHeight: 1.15, letterSpacing: -0.5 }}>{(() => { const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hour12: false })); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; })()}, {data.link.clientName}</h1>
          <p style={{ margin: 0, fontSize: 14, color: "#d4d4d8" }}>@{data.account.username} · {pending ? `${pending} post${pending > 1 ? "s" : ""} waiting for your approval` : plan && !plan.client_status ? `${planName} is ready for you` : "Everything is on track this week"}</p>
          {(pending > 0 || (plan && !plan.client_status)) && <button type="button" onClick={() => setTab(pending ? "approve" : "plan")} style={{ marginTop: 14, background: "#FFD701", color: "#0E0E0E", border: 0, borderRadius: 12, padding: "11px 18px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>{pending ? "Review posts" : "See the plan"}</button>}
        </header>

        <nav style={{ display: "flex", gap: 6, overflowX: "auto", whiteSpace: "nowrap", WebkitOverflowScrolling: "touch", scrollbarWidth: "none", background: "#E8E6DF", padding: 4, borderRadius: 12, marginBottom: 16 }}>
          {([["overview", "Overview"], ["approve", `Approve posts${pending ? ` (${pending})` : ""}`], ...(plan ? [["plan", plan.client_status ? planName : `${planName} (new)`] as const] : []), ...(data.feed ? [["feed", "Your feed"] as const] : []), ["ask", "Ask us"], ["leads", "New contacts"], ["reports", "Monthly reports"]] as const).map(([id, l]) => (
            <button key={id} type="button" onClick={() => setTab(id)} style={{ flex: "0 0 auto", border: 0, borderRadius: 9, padding: "9px 14px", fontWeight: 600, fontSize: 13, cursor: "pointer", background: tab === id ? "#0E0E0E" : "transparent", color: tab === id ? "#fff" : "#0E0E0E" }}>{l}</button>
          ))}
        </nav>

        {(tab === "overview" || tab === "plan") && data.trends?.length ? <PortalTrends token={token} trends={data.trends} /> : null}

        {tab === "plan" && plan && (
          <PortalPlan
            plan={plan as unknown as PortalPlanData}
            onReact={(index, reaction, note) => post("plan", { planId: plan.id, index, reaction, note })}
            onDecide={async (status, note) => { await post("plan", { planId: plan.id, status, note }); setPlan({ ...plan, client_status: status, client_note: note }); }}
          />
        )}

        {tab === "feed" && data.feed && (
          <PortalFeed token={token} username={data.account.username} posts={posts as never} live={data.feed.live} onDecide={sendDecision} onChanged={(id, patch) => setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } as typeof p : p)))} />
        )}

        {tab === "ask" && (
          <form style={{ background: "#fff", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }} onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy("ask"); try { await post("request", { kind: f.get("kind"), message: f.get("message") }); setAskDone("Sent. Our team will get back to you within one working day."); } catch (err) { setAskDone(err instanceof Error ? err.message : "Failed"); } finally { setBusy(null); } }}>
            <p style={{ fontWeight: 700, margin: "0 0 4px" }}>Ask the Blizsocials team</p>
            <p style={{ fontSize: 13, color: "#71717A", margin: "0 0 12px" }}>Start a rewards campaign, request a post, plan ads, or anything else. It goes straight to your account team.</p>
            <select name="kind" style={{ ...{ width: "100%", borderRadius: 10, border: "1px solid #E8E6DF", padding: 10, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }, marginBottom: 10 }}><option value="rewards">Start a rewards campaign (spin to win, referrals, loyalty)</option><option value="content">A post or a change to my content</option><option value="ads">Run ads for me</option><option value="other">Something else</option></select>
            <textarea name="message" required minLength={5} maxLength={2000} rows={4} placeholder="Tell us what you have in mind. For a rewards campaign: what you sell and what prizes you can give." style={{ width: "100%", borderRadius: 10, border: "1px solid #E8E6DF", padding: 10, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }} />
            <button disabled={busy === "ask"} style={{ ...{ background: "#FFD701", border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 700, cursor: "pointer" }, marginTop: 10 }}>Send to my team</button>
            {askDone && <p style={{ fontSize: 14, marginTop: 10 }}>{askDone}</p>}
          </form>
        )}

        {tab === "overview" && (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
              {card("Followers", fmt(n.followers), n.followerGrowth != null ? `${n.followerGrowth >= 0 ? "+" : ""}${fmt(n.followerGrowth)} in 30 days` : undefined, true)}
              {card("Organic reach, 30 days", fmt(n.reach30), reachChange != null ? `${reachChange >= 0 ? "▲" : "▼"} ${Math.abs(reachChange)}% vs the 30 days before` : undefined)}
              {card("New contacts, 30 days", fmt(n.leads30), "People who reached out or signed up")}
              {card("Automated replies, 30 days", fmt(n.dms30), "Comment-to-DM messages sent")}
            </div>
            {data.goals && data.goals.length > 0 && (
              <div style={{ background: "#fff", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }}>
                <p style={{ fontWeight: 700, margin: 0 }}>Your goals this month</p>
                <p style={{ fontSize: 12.5, color: "#71717A", margin: "2px 0 12px" }}>What we agreed to aim for together. The line shows where we should be by today.</p>
                <div style={{ display: "grid", gap: 14 }}>
                  {data.goals.map((g) => {
                    const colour = g.onPace == null ? "#BDB9AE" : g.onPace ? "#1F7A3A" : "#C2620A";
                    return (
                      <div key={g.metric}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
                          <span style={{ fontWeight: 600 }}>{g.label}</span>
                          <span style={{ color: "#71717A", whiteSpace: "nowrap" }}><b style={{ color: "#0E0E0E" }}>{g.actual == null ? "counting" : fmt(g.actual)}</b> of {fmt(g.target)}</span>
                        </div>
                        <div role="progressbar" aria-label={g.label} aria-valuenow={g.pct ?? 0} aria-valuemin={0} aria-valuemax={100} style={{ position: "relative", height: 10, borderRadius: 99, background: "#EEECE5", marginTop: 6, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${Math.min(100, g.pct ?? 0)}%`, background: colour, borderRadius: 99 }} />
                          {data.goalsElapsed < 1 && <div style={{ position: "absolute", top: 0, bottom: 0, left: `${Math.round(data.goalsElapsed * 100)}%`, width: 2, background: "rgba(14,14,14,.55)" }} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {data.email.length > 0 && (
              <div style={{ background: "#fff", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }}>
                <p style={{ fontWeight: 700, margin: "0 0 8px" }}>Recent emails</p>
                {data.email.map((e, i) => <p key={i} style={{ margin: "6px 0", fontSize: 14 }}><b>{e.subject || e.name}</b> · sent to {fmt(e.sent)} · {e.sent ? Math.round((e.opens / e.sent) * 100) : 0}% opened · {e.sent ? Math.round((e.clicks / e.sent) * 100) : 0}% clicked</p>)}
              </div>
            )}
            {data.rewards?.length > 0 && (
              <div style={{ background: "#fff", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }}>
                <p style={{ fontWeight: 700, margin: "0 0 8px" }}>Your rewards campaigns, last 30 days</p>
                {data.rewards.map((r, i) => <p key={i} style={{ margin: "6px 0", fontSize: 14 }}><b>{r.title}</b> ({r.status}) · {fmt(r.entries)} entries · {fmt(r.leads)} new leads · {fmt(r.won)} prizes won · {fmt(r.redeemed)} redeemed{r.revenue ? ` · ₦${Math.round(r.revenue).toLocaleString("en-NG")} in sales` : ""}</p>)}
              </div>
            )}
            <p style={{ fontSize: 12, color: "#71717A" }}>Organic numbers only. Paid ad results are reported separately and never added in.</p>
          </div>
        )}

        {tab === "approve" && (
          <div style={{ display: "grid", gap: 12 }}>
            {posts.length === 0 && <p style={{ color: "#71717A" }}>Nothing scheduled right now.</p>}
            {posts.map((p) => {
              const st = p.approval?.status;
              return (
                <div key={p.id} style={{ background: "#fff", borderRadius: 16, padding: 14, border: "1px solid #E8E6DF", display: "grid", gridTemplateColumns: "minmax(120px,180px) 1fr", gap: 14 }}>
                  <div style={{ display: "grid", gap: 4 }}>
                    {p.media[0] ? <img src={p.media[0]} alt="" style={{ width: "100%", aspectRatio: "4/5", objectFit: "cover", borderRadius: 10, background: "#F4F2EC" }} /> : p.videoUrl ? <video src={p.videoUrl} controls style={{ width: "100%", borderRadius: 10 }} /> : <div style={{ aspectRatio: "4/5", borderRadius: 10, background: "#FFF8CC" }} />}
                    {p.media.length > 1 && <span style={{ fontSize: 11, color: "#71717A" }}>+{p.media.length - 1} more slides</span>}
                  </div>
                  <div>
                    <p style={{ margin: 0, fontSize: 12, color: "#71717A" }}>{p.status === "PUBLISHED" ? "Posted" : "Goes out"} {when(p.when)} · {p.platforms.join(", ")} · {p.kind.toLowerCase()}</p>
                    <p style={{ whiteSpace: "pre-wrap", fontSize: 14, margin: "8px 0" }}>{p.caption || <i>No caption</i>}</p>
                    {p.status === "PUBLISHED" ? (
                      p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>See it live</a> : <span style={{ fontSize: 13, color: "#16A34A" }}>Posted</span>
                    ) : st === "APPROVED" ? (
                      <p style={{ color: "#16A34A", fontWeight: 600, fontSize: 14 }}>✓ You approved this</p>
                    ) : st === "CHANGES" ? (
                      <p style={{ color: "#EA580C", fontWeight: 600, fontSize: 14 }}>You asked for changes: &quot;{p.approval?.note}&quot;. The team will update it.</p>
                    ) : (
                      <div style={{ display: "grid", gap: 8 }}>
                        <textarea placeholder="Anything to change? (optional for approval)" value={notes[p.id] ?? ""} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} rows={2} style={{ border: "1px solid #E8E6DF", borderRadius: 10, padding: 8, fontSize: 14 }} />
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button type="button" disabled={busy === p.id} onClick={() => decide(p.id, "APPROVED")} style={{ background: "#FFD701", border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 700, cursor: "pointer" }}>Approve</button>
                          <button type="button" disabled={busy === p.id} onClick={() => decide(p.id, "CHANGES")} style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}>Request changes</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "leads" && (
          <div style={{ background: "#fff", borderRadius: 16, padding: 16, border: "1px solid #E8E6DF" }}>
            <p style={{ fontWeight: 700, margin: "0 0 8px" }}>Latest people who reached out</p>
            {data.leads.length === 0 && <p style={{ color: "#71717A" }}>No new contacts yet.</p>}
            {data.leads.map((l, i) => <p key={i} style={{ margin: "8px 0", fontSize: 14, borderTop: i ? "1px solid #F4F2EC" : 0, paddingTop: i ? 8 : 0 }}><b>{l.name}</b> · {SRC[l.source] ?? l.source}{l.hasEmail ? " · email" : ""}{l.hasPhone ? " · phone" : ""}<span style={{ float: "right", color: "#71717A", fontSize: 12 }}>{when(l.at)}</span></p>)}
          </div>
        )}

        {tab === "reports" && (
          <div style={{ display: "grid", gap: 10 }}>
            {data.months.map((m) => <a key={m.month} href={m.url} target="_blank" rel="noreferrer" style={{ background: "#fff", borderRadius: 14, padding: 16, border: "1px solid #E8E6DF", color: "#0E0E0E", textDecoration: "none", fontWeight: 600 }}>{m.label} report →</a>)}
          </div>
        )}

        <footer style={{ marginTop: 40, textAlign: "center", fontSize: 12, color: "#71717A" }}>
          <p style={{ fontStyle: "italic" }}>&quot;Seest thou a man diligent in his business? he shall stand before kings; he shall not stand before mean men.&quot; Proverbs 22:29</p>
          <p>Managed with care by Blizsocials</p>
        </footer>
      </div>
    </main>
  );
}
