"use client";

import { useState } from "react";
import { api, useLoad } from "@/components/flows/ui";
import { PlatformIcon } from "@/components/platform-icon";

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
      <More />
    </div>
  );
}

/** More accounts, for posting only. They are connected inside Buffer, then brought in here. */
function More() {
  const d = useLoad<{ name: string; placed: boolean }[]>("/api/connect/tiktok/buffer"), list = d.data ?? [];
  const [key, setKey] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const bring = async () => {
    setBusy(true); setNote(null);
    try { const names = await api<string[]>("/api/connect/tiktok/buffer", { body: { apiKey: key.trim() } }); setKey(""); setNote({ ok: true, text: `Found ${names.join(", ")}. Say whose they are on Clients.` }); d.reload(); }
    catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : "That did not work. Try again." }); }
    setBusy(false);
  };
  return (
    <section className="fx-card mt-5 p-6">
      <h2 className="text-[18px] font-bold">More TikTok accounts</h2>
      <p className="fx-g mt-2">Up to three more, for posting only. Connect them inside Buffer, paste the Buffer key once, then bring them in.</p>
      {list.length > 0 && <ul className="mt-4 grid gap-2">{list.map((c) => <li key={c.name} className="flex items-center gap-3 rounded-xl border border-[#E6E6E6] px-4 py-3 text-[14px] font-semibold"><PlatformIcon id="tiktok" size={17} /><span className="flex-1">{c.name}</span>{!c.placed && <a href="/clients" className="underline underline-offset-4">Choose the client</a>}</li>)}</ul>}
      <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); void bring(); }}>
        <label className="block"><span className="fx-lab">{list.length ? "Buffer key, only if it changed" : "Buffer key"}</span><input className="fx-in w-full" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste it here" /></label>
        {note && <p role="status" className="text-[14px] font-semibold" style={{ color: note.ok ? "#1F7A3A" : "#B42318" }}>{note.text}</p>}
        <div><button type="submit" disabled={busy || (!list.length && key.trim().length < 10)} className="min-h-11 rounded-full bg-[#0E0E0E] px-5 text-[14px] font-bold text-white disabled:opacity-40">{busy ? "Looking" : "Bring in my TikTok accounts"}</button></div>
      </form>
    </section>
  );
}
