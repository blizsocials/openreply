"use client";

import { useState } from "react";
import { api, useLoad } from "@/components/flows/ui";
import { PlatformIcon } from "@/components/platform-icon";

/** More accounts, for posting only. They are connected inside Buffer, then brought in here. */
export default function BufferAccounts() {
  const d = useLoad<{ platform: "tiktok" | "x"; name: string; placed: boolean }[]>("/api/connect/buffer"), list = d.data ?? [];
  const [key, setKey] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const bring = async () => {
    setBusy(true); setNote(null);
    try { const names = await api<string[]>("/api/connect/buffer", { body: { apiKey: key.trim() } }); setKey(""); setNote({ ok: true, text: `Found ${names.join(", ")}. Say whose they are on Clients.` }); d.reload(); }
    catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : "That did not work. Try again." }); }
    setBusy(false);
  };
  return (
    <section className="fx-card mt-5 p-6">
      <h2 className="text-[18px] font-bold">More TikTok and X accounts</h2>
      <p className="fx-g mt-2">Up to three in all, TikTok or X, for posting only. Connect them inside Buffer, paste the Buffer key once, then bring them in.</p>
      {list.length > 0 && <ul className="mt-4 grid gap-2">{list.map((c) => <li key={c.platform + c.name} className="flex items-center gap-3 rounded-xl border border-[#E6E6E6] px-4 py-3 text-[14px] font-semibold"><PlatformIcon id={c.platform} size={17} /><span className="flex-1">{c.name}</span>{!c.placed && <a href="/clients" className="underline underline-offset-4">Choose the client</a>}</li>)}</ul>}
      <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); void bring(); }}>
        <label className="block"><span className="fx-lab">{list.length ? "Buffer key, only if it changed" : "Buffer key"}</span><input className="fx-in w-full" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste it here" /></label>
        {note && <p role="status" className="text-[14px] font-semibold" style={{ color: note.ok ? "#1F7A3A" : "#B42318" }}>{note.text}</p>}
        <div><button type="submit" disabled={busy || (!list.length && key.trim().length < 10)} className="min-h-11 rounded-full bg-[#0E0E0E] px-5 text-[14px] font-bold text-white disabled:opacity-40">{busy ? "Looking" : list.length ? "Look for new accounts" : "Bring in my accounts"}</button></div>
      </form>
    </section>
  );
}
