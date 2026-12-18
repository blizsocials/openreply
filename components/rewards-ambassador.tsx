"use client";

/** An ambassador's own page: their link, live results, tier progress and the leaderboard. */
import { useEffect, useState } from "react";
import "./rewards-ambassador.css";

type Data = {
  name: string; client: string | null; program: string; link: string; rank: number; payout: number;
  design: { tiers?: string; color?: string; accent?: string; gradientEnd?: string; logo?: string; brandName?: string };
  stats: { clicks: number; week_clicks: number; signups: number; week_signups: number; sales: number; week_sales: number };
  leaderboard: { rank: number; name: string; n: number; me: boolean }[];
};

export default function AmbassadorPage({ code }: { code: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void fetch("/api/rewards/ambassador/" + code, { cache: "no-store" }).then(async (r) => { if (!r.ok) throw new Error(); setD(await r.json()); }).catch(() => setError("This ambassador page could not be found."));
  }, [code]);
  if (error) return <main className="ab"><p className="ab-err">{error}</p></main>;
  if (!d) return <main className="ab"><p className="ab-err">Loading your page…</p></main>;
  const url = (typeof window !== "undefined" ? window.location.origin : "") + d.link;
  const tiers = String(d.design.tiers || "").split("\n").map((t) => { const [name, rest = ""] = t.split("|").map((x) => x.trim()); return { name, need: Number(rest.replace(/[^0-9]/g, "")) || 0, rest }; }).filter((t) => t.name && t.need).sort((a, b) => a.need - b.need);
  const reached = [...tiers].reverse().find((t) => d.stats.signups >= t.need);
  const next = tiers.find((t) => d.stats.signups < t.need);
  const pct = next ? Math.round((d.stats.signups / next.need) * 100) : 100;
  const brand = d.design.brandName || d.client || "";
  const text = encodeURIComponent(`${d.program ? d.program + ". " : ""}Join through my link: ${url}`);
  const first = d.name.split(" ")[0];
  return (
    <main className="ab" style={{ ["--ab-c" as string]: d.design.color || "#0a1a44", ["--ab-a" as string]: d.design.accent || "#e8c66a", ["--ab-g" as string]: d.design.gradientEnd || "#2a4fb0" }}>
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;600;700&display=swap" />
      <header className="ab-hello">
        <span className="ab-av">{first.slice(0, 2).toUpperCase()}</span>
        <div><b>Hi {first}</b><span>{brand ? `${brand} Ambassador` : "Ambassador"}</span></div>
        {reached && <span className="ab-badge">★ {reached.name}</span>}
      </header>
      <section className="ab-hero">
        <p className="ab-lab">PEOPLE YOU BROUGHT</p>
        <p className="ab-big">{d.stats.signups}<small>sign-ups</small></p>
        {next ? <><div className="ab-prog"><i style={{ width: pct + "%" }} /></div><p className="ab-nx">{next.need - d.stats.signups} more to unlock <b>{next.name}</b></p></> : tiers.length ? <p className="ab-nx">You reached the top tier. Thank you!</p> : null}
        <div className="ab-ring" style={{ background: `conic-gradient(var(--ab-a) 0 ${pct}%,#ffffff22 0)` }}><div>{pct}%</div></div>
      </section>
      <section className="ab-card">
        <p className="ab-lab2">YOUR LINK</p>
        <button type="button" className="ab-url" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); }}><span>{url.replace(/^https?:\/\//, "")}</span><b>{copied ? "Copied" : "Copy"}</b></button>
        <div className="ab-share">
          <a href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener" style={{ background: "#e3f6e8", color: "#17602e" }}>WhatsApp</a>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); }} style={{ background: "#fde8f1", color: "#a3215e" }}>Instagram bio</button>
          <a href={`https://x.com/intent/post?text=${text}`} target="_blank" rel="noopener" style={{ background: "#e9eefc", color: "#1f3f9a" }}>X</a>
        </div>
      </section>
      <section className="ab-stats">
        <div><b>{d.stats.clicks}</b><span>Link clicks</span><em>+{d.stats.week_clicks} this week</em></div>
        <div><b>{d.stats.signups}</b><span>Sign-ups</span><em>+{d.stats.week_signups} this week</em></div>
        <div><b>{d.stats.sales}</b><span>Confirmed</span><em>+{d.stats.week_sales} this week</em></div>
      </section>
      {d.leaderboard.length > 1 && <section className="ab-card ab-lb"><h2>Leaderboard<span>{d.rank ? `You are #${d.rank}` : ""}</span></h2>
        {d.leaderboard.map((r) => <div key={r.rank} className={"ab-row" + (r.me ? " me" : "")}><span className="n">{r.rank}</span><span>{r.name}</span><b>{r.n}</b></div>)}
      </section>}
      <p className="ab-foot">Keep this page private. Bookmark it to check your results any time.</p>
    </main>
  );
}
