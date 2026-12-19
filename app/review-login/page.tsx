export const metadata = { title: "Reviewer sign in · Blizsocials", robots: { index: false } };

const MESSAGES: Record<string, string> = {
  wrong: "That email or password is not right. Check the details in the review notes.",
  off: "Reviewer sign in is not switched on yet.",
  server: "The server could not sign you in.",
};

export default async function ReviewLogin({ searchParams }: { searchParams: Promise<{ error?: string; detail?: string }> }) {
  const { error, detail } = await searchParams;
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#000", fontFamily: "Poppins, sans-serif", padding: 24 }}>
      <form method="post" action="/api/review-login" style={{ background: "#fff", borderRadius: 20, padding: 32, width: "100%", maxWidth: 400, display: "grid", gap: 14 }}>
        <img src="/brand/blizsocials-logo-yellow.png" alt="Blizsocials" style={{ height: 44, width: "auto", justifySelf: "start", borderRadius: 8 }} />
        <h1 style={{ fontFamily: "Montserrat, sans-serif", fontSize: 24, margin: 0 }}>Reviewer sign in</h1>
        <p style={{ margin: 0, color: "#444", fontSize: 14 }}>For platform app review teams. Use the test login from the review notes; it opens a test workspace with no real client data.</p>
        {error && <p role="alert" style={{ margin: 0, color: "#b00020", fontSize: 14 }}>{MESSAGES[error] ?? MESSAGES.wrong}{detail ? ` (${detail})` : ""}</p>}
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Email<input name="email" type="email" required autoComplete="username" style={{ padding: 12, borderRadius: 10, border: "1px solid #ccc" }} /></label>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Password<input name="password" type="password" required autoComplete="current-password" style={{ padding: 12, borderRadius: 10, border: "1px solid #ccc" }} /></label>
        <button style={{ background: "#FFD700", color: "#000", fontWeight: 700, border: 0, borderRadius: 12, padding: 14, fontSize: 15 }}>Sign in</button>
      </form>
    </main>
  );
}
