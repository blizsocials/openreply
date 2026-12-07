import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/client";

/** Public signup page for a client's email and WhatsApp list. Share it in bio, stories and DMs. */
export const dynamic = "force-dynamic";

export default async function JoinPage({ params, searchParams }: { params: Promise<{ client: string }>; searchParams: Promise<{ done?: string; tag?: string }> }) {
  const { client } = await params;
  const { done, tag } = await searchParams;
  const acct = await prisma.instagramAccount.findUnique({ where: { id: client }, select: { id: true, username: true, name: true } });
  if (!acct) notFound();
  const name = acct.name || `@${acct.username}`;
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#F4F2EC", fontFamily: "Arial, sans-serif", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 20, padding: 28, width: "100%", maxWidth: 420 }}>
        {done ? (
          <>
            <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>You&apos;re in 🎉</h1>
            <p style={{ color: "#555" }}>Thank you for joining {name}. Look out for our next message.</p>
          </>
        ) : (
          <form action="/api/join" method="post" style={{ display: "grid", gap: 10 }}>
            <h1 style={{ fontSize: 24, margin: 0 }}>Join {name}</h1>
            <p style={{ color: "#555", margin: 0 }}>Get offers, news and first access, straight to your inbox or WhatsApp.</p>
            <input type="hidden" name="client" value={acct.id} />
            <input type="hidden" name="tag" value={tag ?? "signup form"} />
            <input name="name" placeholder="Your name" required style={inp} />
            <input name="email" type="email" placeholder="Email address" style={inp} />
            <input name="phone" placeholder="WhatsApp number (optional)" style={inp} />
            <label style={{ fontSize: 13, color: "#444" }}><input type="checkbox" name="email_ok" defaultChecked /> Send me emails</label>
            <label style={{ fontSize: 13, color: "#444" }}><input type="checkbox" name="wa_ok" /> Send me WhatsApp messages</label>
            <input name="website" tabIndex={-1} autoComplete="off" style={{ display: "none" }} />
            <button style={{ background: "#FFD701", border: 0, borderRadius: 12, padding: 14, fontWeight: 700, fontSize: 16, cursor: "pointer" }}>Join</button>
            <p style={{ fontSize: 11, color: "#888", margin: 0 }}>You can unsubscribe at any time. We never share your details.</p>
          </form>
        )}
      </div>
    </main>
  );
}
const inp = { border: "1px solid #E8E6DF", borderRadius: 10, padding: "12px 14px", fontSize: 15 } as const;
