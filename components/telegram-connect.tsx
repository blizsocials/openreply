"use client";

import { useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";

/** Connect a Telegram channel or group with a bot token made in @BotFather. */
export default function TelegramConnect({ accounts, onDone }: { accounts: { id: string; username: string }[]; onDone: () => void }) {
  const [token, setToken] = useState("");
  const [chat, setChat] = useState("");
  const [clientName, setClientName] = useState("");
  const [igId, setIgId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const field = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px] outline-none focus:border-accent";

  async function connect() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/connect/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, chat, clientName, instagramAccountId: igId || null }),
      });
      const p = await res.json();
      if (!p.success) throw new Error(p.error ?? "Could not connect Telegram");
      setMsg({ ok: true, text: `Connected ${p.data.name}${p.data.handle ? ` (${p.data.handle})` : ""}.` });
      setToken("");
      setChat("");
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not connect Telegram" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel flex flex-col gap-4 p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><PlatformIcon id="telegram" size={22} /> Connect a Telegram channel or group</h2>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
        <li>In Telegram, open @BotFather, send /newbot and follow the steps. Copy the token it gives you.</li>
        <li>Add your new bot as an admin of the channel or group, with permission to post.</li>
        <li>Paste the token and the channel below, then press Connect.</li>
      </ol>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          Bot token
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className={field} placeholder="Paste the token from BotFather" />
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          Channel or group
          <input value={chat} onChange={(e) => setChat(e.target.value)} className={field} placeholder="@yourchannel" />
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          Client name
          <input value={clientName} onChange={(e) => setClientName(e.target.value)} className={field} placeholder="e.g. Blizsocials" />
        </label>
        <label className="flex flex-col gap-2 text-sm font-semibold">
          Their Instagram (optional)
          <select value={igId} onChange={(e) => setIgId(e.target.value)} className={field}>
            <option value="">Not linked</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !token || !chat || !clientName} onClick={() => void connect()} className="min-h-11 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ background: "#FFD701", color: "#0E0E0E" }}>
          {busy ? "Checking…" : "Connect Telegram"}
        </button>
        {msg && <p role="status" className="text-sm font-semibold" style={{ color: msg.ok ? "#1B6B3A" : "#B42318" }}>{msg.text}</p>}
      </div>
    </section>
  );
}
