import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campaign poster", robots: { index: false, follow: false } };

type Page = { title?: string; copy?: string; type?: string; color?: string; accent?: string; redeem?: string; redeemNote?: string };

export default async function Poster({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ to?: string }> }) {
  const { key } = await params, { to } = await searchParams;
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) notFound();
  const [row] = await prisma.$queryRaw<{ name: string; customer_page: Page }[]>`
    SELECT cl.name, r.customer_page FROM rewards.publications p
    JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
    JOIN rewards.campaigns c ON c.id=p.campaign_id
    JOIN rewards.clients cl ON cl.id=c.client_id AND cl.workspace_id=c.workspace_id
    WHERE p.public_key=${key}::uuid AND r.state='approved'`;
  if (!row) notFound();
  const origin = process.env.REWARDS_APP_ORIGIN || "https://automations.blizsocials.com";
  const url = to && /^[a-z0-9][a-z0-9-]{2,47}$/.test(to) ? `${origin}/go/${to}` : `${origin}/rewards-campaign/${key}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const page = row.customer_page;
  const bg = /^#[0-9a-f]{6}$/i.test(page.color || "") ? page.color : "#252044";
  const accent = /^#[0-9a-f]{6}$/i.test(page.accent || "") ? page.accent : "#ffd701";
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f4f1ea", padding: 24, fontFamily: "Poppins, Montserrat, sans-serif" }}>
      <style>{`@media print{body{background:#fff}.no-print{display:none}main{padding:0!important}}`}</style>
      <section style={{ width: "min(100%, 560px)", background: `radial-gradient(90% 70% at 85% 0%, rgba(255,255,255,.16), transparent 60%), ${bg}`, color: "#fff", borderRadius: 28, padding: "40px 36px", textAlign: "center", boxShadow: "0 20px 60px rgba(0,0,0,.18)" }}>
        <p style={{ letterSpacing: ".14em", textTransform: "uppercase", fontSize: 13, opacity: .8, margin: 0 }}>{row.name}</p>
        <h1 style={{ fontSize: 38, lineHeight: 1.1, margin: "14px 0 10px", fontFamily: "Montserrat, sans-serif" }}>{page.title}</h1>
        <p style={{ fontSize: 17, lineHeight: 1.5, opacity: .9, margin: "0 0 26px" }}>{page.copy}</p>
        <div style={{ background: "#fff", borderRadius: 20, padding: 18, width: 280, margin: "0 auto" }} dangerouslySetInnerHTML={{ __html: svg }} />
        <p style={{ display: "inline-block", marginTop: 24, background: accent, color: "#111", borderRadius: 999, padding: "12px 22px", fontWeight: 700, fontSize: 17 }}>Scan with your phone camera to take part</p>
        {page.redeemNote && <p style={{ fontSize: 14, opacity: .85, marginTop: 18 }}>{page.redeemNote}</p>}
        <p style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", opacity: .6, marginTop: 26, marginBottom: 0 }}>Campaign by Blizsocials</p>
      </section>
      <p className="no-print" style={{ marginTop: 20, padding: "12px 22px", borderRadius: 12, border: 0, background: "#111", color: "#fff", fontSize: 15, cursor: "pointer" }}>Use your browser&apos;s Print to print or save as PDF</p>
    </main>
  );
}
