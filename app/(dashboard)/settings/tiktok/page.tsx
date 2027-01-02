"use client";

import { useState } from "react";
import { api, useLoad } from "@/components/flows/ui";
import { PlatformIcon } from "@/components/platform-icon";
import BufferAccounts from "@/components/clients/buffer-accounts";

/** One key, pasted once. After that TikTok accounts connect from Clients like any other. */
export default function TiktokSetup() {
  const d = useLoad<{ ready: boolean }>("/api/connect/tiktok/key");
  const [key, setKey] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    setBusy(true); setNote(null);
    try { await api("/api/connect/tiktok/key", { body: { apiKey: key.trim() } }); setKey(""); setNote({ ok: true, text: "Saved. You can connect TikTok now." }); d.reload(); }
    catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : "That did not work. Try again." }); }
    setBusy(false);
  };
  return (
    <div className="fx mx-auto max-w-[640px] pb-10">
      <section className="fx-card p-6">
        <div className="flex items-center gap-3"><PlatformIcon id="tiktok" size={26} /><h1 className="text-[22px] font-bold">TikTok posting</h1></div>
        <p className="fx-g mt-2">TikTok posts go out through Zernio. Paste the key from your Zernio account once. It is stored encrypted and nobody can read it back.</p>
        {d.data?.ready && <p className="mt-4 rounded-xl bg-[#E8F5EC] px-4 py-3 text-[14px] font-semibold text-[#1F7A3A]">A key is saved. Paste a new one only if you changed it in Zernio.</p>}
        <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="block"><span className="fx-lab">Zernio key</span><input className="fx-in w-full" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste it here" /></label>
          {note && <p role="status" className="text-[14px] font-semibold" style={{ color: note.ok ? "#1F7A3A" : "#B42318" }}>{note.text}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || key.trim().length < 10} className="min-h-11 rounded-full bg-[#0E0E0E] px-5 text-[14px] font-bold text-white disabled:opacity-40">{busy ? "Checking" : "Save key"}</button>
            {d.data?.ready && <a href="/clients" className="inline-flex min-h-11 items-center rounded-full bg-[#FFD701] px-5 text-[14px] font-bold text-[#0E0E0E]">Go to Clients</a>}
          </div>
        </form>
      </section>
      <BufferAccounts />
    </div>
  );
}
