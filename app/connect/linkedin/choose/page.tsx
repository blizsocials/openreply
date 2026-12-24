import { cookies } from "next/headers";
import { readLinkedinPending } from "@/lib/connect/linkedin-pending";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose your LinkedIn Pages · Blizsocials", robots: { index: false } };

const BLACK = "#0E0E0E";
const YELLOW = "#FFD701";

export default async function ChooseLinkedinPages() {
  const pending = readLinkedinPending((await cookies()).get("li_pending")?.value);
  return (
    <main style={{ minHeight: "100vh", background: "#F4F2EE", fontFamily: "Montserrat, Poppins, system-ui, sans-serif", color: BLACK, padding: "40px 16px" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
          <span style={{ background: YELLOW, borderRadius: 10, width: 40, height: 40, display: "grid", placeItems: "center", fontWeight: 800 }}>b</span>
          <b style={{ fontSize: 18 }}>Blizsocials</b>
        </div>
        <div style={{ background: "#fff", borderRadius: 20, padding: 28 }}>
          {!pending ? (
            <>
              <h1 style={{ fontSize: 24, margin: "0 0 12px" }}>This step timed out</h1>
              <p style={{ lineHeight: 1.6 }}>Please go back and press Connect on LinkedIn again.</p>
            </>
          ) : (
            <form method="post" action="/api/connect/linkedin/choose">
              <h1 style={{ fontSize: 24, margin: "0 0 12px" }}>Which LinkedIn Pages should we manage?</h1>
              <p style={{ lineHeight: 1.6, margin: "0 0 20px" }}>
                Your LinkedIn account manages {pending.pages.length} Pages. Tick only the ones that belong to {pending.clientName || "this business"}. Pages you leave unticked are not connected, and you can change this any time by connecting again.
              </p>
              <div style={{ display: "grid", gap: 10, marginBottom: 24 }}>
                {pending.pages.map((p) => (
                  <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid #E5E2DC", borderRadius: 14, padding: "14px 16px", fontSize: 16, cursor: "pointer" }}>
                    <input type="checkbox" name="page" value={p.id} style={{ width: 20, height: 20, accentColor: BLACK }} />
                    {p.name}
                  </label>
                ))}
              </div>
              <button type="submit" style={{ width: "100%", background: BLACK, color: YELLOW, border: 0, borderRadius: 14, padding: "14px 20px", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Connect the ticked Pages</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
