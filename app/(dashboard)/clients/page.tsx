"use client";
import ClientConnections from "@/components/client-connections";
import TelegramConnect from "@/components/telegram-connect";
import { PlatformIcon, PlatformStrip, PLATFORMS as LOGOS, type PlatformId } from "@/components/platform-icon";

/**
 * Blizsocials: clients and their non-Meta platform connections. Staff create a
 * connect link per client; the client opens it and connects YouTube (and later
 * Pinterest, TikTok, LinkedIn) themselves. Meta accounts come through the
 * agency's Facebook login instead.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

type Account = { id: string; username: string };
type Link = { id: string; clientName: string; instagramAccountId: string | null; url: string; expiresAt: string; createdAt: string };
type Connection = { id: string; clientName: string; instagramAccountId: string | null; platform: string; name: string; handle: string | null; avatarUrl: string | null };

const BLACK = "#0E0E0E";
const YELLOW = "#FFD701";
const PLATFORM_NAMES: Record<string, string> = { youtube: "YouTube", pinterest: "Pinterest", tiktok: "TikTok", linkedin: "LinkedIn", telegram: "Telegram" };

const NOTICES: Record<string, string> = {
  connected: "Account connected.",
  denied: "The connection was cancelled.",
  no_channel: "That Google account has no YouTube channel.",
  not_configured: "This platform is not switched on yet: its app keys are missing in Vercel.",
  invalid: "The connection timed out. Please try again.",
  failed: "The connection failed.",
};

export default function ClientsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [name, setName] = useState("");
  const [igId, setIgId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/connect-links")
      .then((r) => r.json())
      .then((p) => {
        if (p.success) {
          setLinks(p.data.links);
          setConnections(p.data.connections);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/instagram/accounts")
      .then((r) => r.json())
      .then((p) => setAccounts(p?.data?.instagramAccounts ?? []))
      .catch(() => {});
    load();
    const q = new URLSearchParams(window.location.search);
    const yt = q.get("youtube") ?? q.get("tiktok") ?? q.get("pinterest") ?? q.get("linkedin");
    if (yt) {
      const reason = q.get("reason");
      void Promise.resolve().then(() => setMessage(`${NOTICES[yt] ?? yt}${reason ? ` (${reason})` : ""}`));
    }
  }, [load]);

  const usernameOf = useMemo(() => new Map(accounts.map((a) => [a.id, a.username])), [accounts]);

  async function createLink() {
    if (!name.trim()) return setMessage("Enter the client's name");
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/connect-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientName: name.trim(), instagramAccountId: igId || null }),
      });
      const p = await res.json();
      if (!p.success) throw new Error(p.error ?? "Could not create the link");
      setName("");
      setIgId("");
      load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not create the link");
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string, id: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setMessage(url);
    }
  }

  async function assignToClient(connectionId: string, instagramAccountId: string | null) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/connections/assign", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId, instagramAccountId }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.error ?? "Could not assign this account");
      setConnections((current) => current.map((item) => item.id === connectionId ? { ...item, instagramAccountId } : item));
      setMessage("Account assignment saved. It will appear with this client in Schedule.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not assign this account");
    } finally {
      setBusy(false);
    }
  }

  function whatsappText(l: Link) {
    return encodeURIComponent(
      `Hi ${l.clientName}, please use this secure link to connect your YouTube and other accounts to Blizsocials, so our team can post and report for you. You sign in yourself, so we never see your password: ${l.url}`
    );
  }

  const clientsWithConnections = useMemo(() => {
    const map = new Map<string, Connection[]>();
    for (const c of connections) {
      const key = c.clientName || "Unassigned";
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map.entries()];
  }, [connections]);

  const field = "w-full rounded-xl border border-border bg-surface px-3 py-3 text-sm outline-none focus:border-accent";

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <ClientConnections />
      <p className="text-sm text-muted">Instagram and Facebook connect through your Business Manager. For YouTube, TikTok and other platforms, send each client a connect link.</p>

      <PlatformStrip />

      {message && <p role="status" className="panel p-4 text-sm font-semibold">{message}</p>}

      <section className="panel grid gap-0 overflow-hidden p-0 lg:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold">Send a client their connect link</h2>
            <p className="mt-1 text-sm text-muted">They open it on their own phone or laptop and sign in to each platform themselves, so you never handle their passwords.</p>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Client name
            <input value={name} onChange={(e) => setName(e.target.value)} className={field} placeholder="e.g. Schoolhub" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Their Instagram <span className="font-normal text-muted">(optional, links their other accounts to it)</span>
            <select value={igId} onChange={(e) => setIgId(e.target.value)} className={field}>
              <option value="">Not on Instagram yet</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>@{a.username}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || !name.trim()} onClick={() => void createLink()} className="h-11 rounded-xl px-6 text-sm font-bold disabled:opacity-40" style={{ background: YELLOW, color: BLACK }}>
              Create link
            </button>
            <p className="text-xs text-muted">Valid for 7 days.</p>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border bg-[#FAFAF7] p-5 sm:p-6 lg:border-l lg:border-t-0">
          <div>
            <h3 className="text-sm font-semibold">Or connect an account yourself</h3>
            <p className="mt-1 text-xs text-muted">For accounts you already manage and can sign in to.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([
              ["youtube", "YouTube", "/api/connect/youtube/start"],
              ["tiktok", "TikTok", "/api/connect/tiktok/start"],
              ["pinterest", "Pinterest", "/api/connect/pinterest/start"],
              ["linkedin", "LinkedIn", "/api/connect/linkedin/start"],
            ] as const).map(([id, label, href]) => (
              <a key={id} href={href} className="group flex items-center gap-2.5 rounded-xl border border-border bg-white px-3 py-2.5 text-sm font-semibold transition-colors hover:border-[#0E0E0E]">
                <PlatformIcon id={id} size={20} />
                <span className="flex-1">{label}</span>
                <span aria-hidden className="text-muted transition-transform group-hover:translate-x-0.5">›</span>
              </a>
            ))}
            <div className="col-span-2 flex items-center gap-3 rounded-xl border border-dashed border-[#D6D2C7] bg-[#F8F7F3] px-3 py-2.5 text-sm" role="status">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white font-bold text-[#4285F4]">G</span>
              <span className="min-w-0 flex-1"><b>Google Business Profile</b><span className="block text-xs text-[#6B6A66]">Connection setup is awaiting Google API access.</span></span>
              <span className="shrink-0 rounded-full bg-[#FFF3C4] px-2 py-1 text-[11px] font-semibold text-[#6B5A00]">Pending</span>
            </div>
          </div>
        </div>
      </section>

      {links.filter((l) => l.clientName === "Review Test Client").map((l) => {
        const token = l.url.split("/").pop();
        const steps: Array<[string, string]> = [
          ["Facebook and Instagram", "/api/facebook/connect"],
          ["YouTube", `/api/connect/youtube/start?link=${token}`],
          ["TikTok", `/api/connect/tiktok/start?link=${token}`],
          ["Pinterest", `/api/connect/pinterest/start?link=${token}`],
          ["LinkedIn", `/api/connect/linkedin/start?link=${token}`],
        ];
        return (
          <section key={l.id} className="panel p-5 flex flex-col gap-3" style={{ borderColor: YELLOW }}>
            <h2 className="text-lg font-semibold">Review Test Client</h2>
            <p className="text-sm text-muted">This test client holds no real customer data. Connect each platform with the test account; you will see that platform&apos;s own permission screen, and the account then appears under Connected accounts below.</p>
            <div className="flex flex-wrap gap-3">
              {steps.map(([label, href]) => (
                <a key={label} href={href} className="rounded-xl px-5 py-3 text-sm font-bold" style={{ background: BLACK, color: YELLOW }}>
                  Connect {label}
                </a>
              ))}
            </div>
          </section>
        );
      })}

      <TelegramConnect accounts={accounts} onDone={load} />

      <section className="panel p-5 flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Connect links</h2>
        {links.length === 0 && <p className="text-sm text-muted">No links yet.</p>}
        {links.map((l) => {
          const expired = new Date(l.expiresAt) < new Date();
          return (
            <div key={l.id} className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
              <div className="flex flex-col min-w-0" style={{ flex: "1 1 240px" }}>
                <span className="text-sm font-semibold">
                  {l.clientName}
                  {l.instagramAccountId && usernameOf.get(l.instagramAccountId) ? ` · @${usernameOf.get(l.instagramAccountId)}` : ""}
                </span>
                <span className="text-xs text-muted truncate">{expired ? "Expired" : `Valid until ${new Date(l.expiresAt).toLocaleDateString()}`} · {l.url}</span>
              </div>
              {!expired && (
                <>
                  <button type="button" onClick={() => void copy(l.url, l.id)} className="rounded-xl px-4 py-2 text-sm font-semibold border border-border bg-surface">
                    {copied === l.id ? "Copied" : "Copy link"}
                  </button>
                  <a href={`https://wa.me/?text=${whatsappText(l)}`} target="_blank" rel="noopener noreferrer" className="rounded-xl px-4 py-2 text-sm font-semibold" style={{ background: BLACK, color: YELLOW }}>
                    Send on WhatsApp
                  </a>
                </>
              )}
            </div>
          );
        })}
      </section>

      <section className="panel p-5 flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Connected accounts outside Meta</h2>
        <p className="text-xs text-muted">Choose which client&apos;s Instagram account each connection belongs with. Schedule will then show all of that client&apos;s channels together.</p>
        {clientsWithConnections.length === 0 && <p className="text-sm text-muted">Nothing connected yet.</p>}
        {clientsWithConnections.map(([client, list]) => (
          <div key={client} className="flex flex-col gap-2 border-t border-border pt-3">
            <span className="text-sm font-semibold">{client}</span>
            <div className="flex flex-wrap gap-2">
              {list.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-[#FAFAF7] px-3 py-2 text-xs font-semibold">
                  {c.platform in LOGOS && <PlatformIcon id={c.platform as PlatformId} size={16} />}
                  <span>{PLATFORM_NAMES[c.platform] ?? c.platform}: {c.name}</span>
                  <label className="ml-auto flex items-center gap-2 text-muted">
                    Schedule with
                    <select
                      aria-label={`Schedule ${c.name} with client`}
                      className="max-w-[190px] rounded-lg border border-border bg-white px-2 py-1.5 text-xs text-[#0E0E0E]"
                      value={c.instagramAccountId ?? ""}
                      disabled={busy}
                      onChange={(event) => void assignToClient(c.id, event.target.value || null)}
                    >
                      <option value="">No Instagram link</option>
                      {accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
                    </select>
                  </label>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
