"use client";

import { useState } from "react";
import { api } from "@/components/growth/ui";
import { Btn, copyText, field, Say, useFast, Window } from "@/components/studio/kit";
import type { Client, Sender } from "./shared";

const PROVIDERS = [
  ["brevo", "Brevo", "300 a day", "At brevo.com, verify your domain under Senders, then open SMTP and API. Copy the SMTP login and the SMTP key."],
  ["gmail", "Gmail or Google Workspace", "about 450 a day", "Create an app password at myaccount.google.com/apppasswords. Good for small lists."],
  ["zoho", "Zoho Mail", "200 a day", "Use your Zoho address and an app password from its security page."],
  ["mailjet", "Mailjet", "200 a day", "At mailjet.com, verify your domain. The API key is the login and the secret key is the password."],
  ["resend", "Resend", "100 a day", "Create an API key at resend.com/api-keys and paste it as the key."],
  ["ses", "Amazon SES", "large lists", "Create SMTP credentials in the SES console. Your account needs production access."],
  ["custom", "Another mail server", "your own limit", "Ask your provider for the SMTP server, port, login and password."],
] as const;
const EMPTY = { preset: "brevo", host: "", port: "", username: "", password: "", fromName: "", fromEmail: "", replyTo: "", label: "", dailyLimit: "", instagramAccountId: "", test: "" };
const named = (clients: Client[], id: string | null) => { const c = clients.find((x) => x.id === id); return c ? c.label ?? c.username : "Any client"; };

/** The addresses emails come from. */
export function Sending({ clients, client }: { clients: Client[]; client: string }) {
  const { data, error, reload } = useFast<Sender[]>("/api/email/senders");
  const [add, setAdd] = useState(false), [test, setTest] = useState<Sender | null>(null), [drop, setDrop] = useState<Sender | null>(null), [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null), [to, setTo] = useState(""), [busy, setBusy] = useState(false), [day] = useState(() => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10));
  if (!data) return error ? <Say say={{ bad: true, text: error }} /> : <div className="h-60 animate-pulse rounded-[20px] bg-white" aria-label="Loading" />;
  const run = async (f: () => Promise<unknown>, text: string, done: () => void) => { setBusy(true); try { await f(); setSay({ text }); reload(); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(false); done(); } };
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <Say say={say} onClose={() => setSay(null)} />
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-[60ch] text-[14.5px] leading-relaxed text-[#555]">Every client sends from their own address, so one list can never harm another.</p><Btn skin="black" onClick={() => setAdd(true)}>Add an address</Btn></div>
    {data.length === 0 ? <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">No address yet</p><p className="mx-auto mt-1.5 max-w-[42ch] text-[14.5px] leading-relaxed text-[#555]">Add one and a test email will tell you it works.</p></div>
      : <ul className="grid gap-3 lg:grid-cols-2">{data.map((s) => { const sent = s.sentDay === day ? s.sentToday : 0; return <li key={s.id} className="rounded-[20px] border border-[#E6E6E6] bg-white p-5"><b className="block text-[17px] font-semibold">{s.fromName}</b><p className="mt-0.5 break-all text-[14.5px] text-[#555]">{s.fromEmail}</p><p className="mt-1 text-[14px] text-[#666]">{named(clients, s.instagramAccountId)}</p>
        <div className="mt-4 h-1.5 rounded-full bg-[#EDEDED]"><div className="h-1.5 rounded-full bg-[#FFD701]" style={{ width: `${Math.min(100, (sent / Math.max(1, s.dailyLimit)) * 100)}%` }} /></div><p className="mt-2 text-[14px]">{sent.toLocaleString("en-NG")} of {s.dailyLimit.toLocaleString("en-NG")} sent today</p>
        <div className="mt-3 flex gap-5 text-[14px]"><button type="button" onClick={() => setTest(s)} className="h-9 font-medium underline underline-offset-4">Send a test</button><button type="button" onClick={() => setDrop(s)} className="h-9 text-[#8A1C1C] underline underline-offset-4">Remove</button></div></li>; })}</ul>}
    {add && <AddAddress clients={clients} client={client} onClose={() => setAdd(false)} onDone={(t) => { setAdd(false); setSay({ text: t }); reload(); }} />}
    {test && <Window title="Send a test" sub={`From ${test.fromEmail}`} onClose={() => setTest(null)} foot={<Btn skin="yellow" busy={busy && "Sending"} disabled={!to.trim()} onClick={() => void run(() => api("/api/email/senders", { id: test.id, test: to.trim() }, "PUT"), `Sent to ${to.trim()}. Look in spam too.`, () => setTest(null))}>Send it</Btn>}><input aria-label="Your email" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Your email" className={field} /></Window>}
    {drop && <Window title="Remove this address?" sub={`${drop.fromEmail}. Emails that use it will not go out.`} onClose={() => setDrop(null)} foot={<><Btn onClick={() => setDrop(null)}>Keep it</Btn><Btn skin="black" busy={busy && "Removing"} onClick={() => void run(() => api(`/api/email/senders?id=${drop.id}`, undefined, "DELETE"), "Removed.", () => setDrop(null))}>Remove</Btn></>}><span /></Window>}
  </div>;
}

function AddAddress({ clients, client, onClose, onDone }: { clients: Client[]; client: string; onClose: () => void; onDone: (t: string) => void }) {
  const [f, setF] = useState({ ...EMPTY, instagramAccountId: client }), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), p = PROVIDERS.find((x) => x[0] === f.preset)!;
  const put = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => { setBusy(true); setBad(""); try { await api("/api/email/senders", f); onDone(f.test ? `Saved, and a test is on its way to ${f.test}.` : "Saved."); } catch (e) { setBad(e instanceof Error ? e.message : "Not saved."); setBusy(false); } };
  const keyed = f.preset === "resend", one = (k: keyof typeof EMPTY, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label key={k} className="grid gap-1.5 text-[14px] font-medium">{label}<input value={f[k]} onChange={put(k)} className={field} {...more} /></label>;
  return <Window title="Add an address" onClose={onClose} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn skin="yellow" busy={busy && "Checking"} disabled={!f.fromName.trim() || !f.fromEmail.trim() || !f.password || (!keyed && !f.username.trim())} onClick={() => void save()}>Save</Btn></>}>
    <div className="grid gap-4">{bad && <p role="alert" className="rounded-xl bg-[#FDECEA] px-4 py-3 text-[14px] font-medium text-[#8A1C1C]">{bad}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{one("fromName", "Name people see", { placeholder: "Ezee Logistics" })}{one("fromEmail", "Address", { type: "email", placeholder: "hello@theirdomain.com" })}</div>
      <label className="grid gap-1.5 text-[14px] font-medium">Whose is it?<select value={f.instagramAccountId} onChange={put("instagramAccountId")} className={field}><option value="">Not one client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.label ?? c.username}</option>)}</select></label>
      <label className="grid gap-1.5 text-[14px] font-medium">Sent through<select value={f.preset} onChange={put("preset")} className={field}>{PROVIDERS.map(([k, l, n]) => <option key={k} value={k}>{l}, {n}</option>)}</select><span className="font-normal leading-relaxed text-[#555]">{p[3]}</span></label>
      {(f.preset === "custom" || f.preset === "ses") && <div className="grid gap-4 sm:grid-cols-[1fr_110px]">{one("host", "Server", { autoCapitalize: "none" })}{f.preset === "custom" && one("port", "Port", { inputMode: "numeric", placeholder: "587" })}</div>}
      <div className="grid gap-4 sm:grid-cols-2">{!keyed && one("username", "Login", { autoComplete: "off", autoCapitalize: "none" })}{one("password", keyed ? "API key" : "Password or key", { type: "password", autoComplete: "new-password" })}</div>
      <p className="-mt-1 text-[13.5px] leading-relaxed text-[#666]">Locked away as soon as you save, and never shown again.</p>
      <div className="grid gap-4 sm:grid-cols-2">{one("test", "Send a test to", { type: "email", placeholder: "Your email" })}{one("replyTo", "Replies go to (optional)", { type: "email" })}</div>{one("dailyLimit", "Most in a day (optional)", { inputMode: "numeric", placeholder: "Leave empty for the usual limit" })}
      <p className="rounded-xl bg-[#F6F6F6] px-4 py-3 text-[14px] leading-relaxed text-[#444]">Before the first real email, add the SPF and DKIM records your provider gives you to the client&apos;s domain. That is what keeps emails out of spam.</p></div></Window>;
}

/** One signup page for each client: the honest way to grow a list. */
export function Links({ clients, client }: { clients: Client[]; client: string }) {
  const [tag, setTag] = useState(""), [done, setDone] = useState(""), base = typeof window === "undefined" ? "" : window.location.origin, slug = tag.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5"><div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_320px]"><p className="max-w-[62ch] text-[14.5px] leading-relaxed text-[#555]">Put a client&apos;s link in their bio, stories and comment replies. Everybody who joins lands in Contacts, already agreed.</p><label className="grid gap-1.5 text-[14px] font-medium">Where will you use it? (optional)<input value={tag} maxLength={40} onChange={(e) => setTag(e.target.value)} placeholder="January promo" className={field} /></label></div>
    <ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{clients.filter((c) => !client || c.id === client).map((c) => { const url = `${base}/join/${c.id}${slug ? `?tag=${encodeURIComponent(slug)}` : ""}`; return <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#EEE] px-4 py-3.5 last:border-0 sm:px-5"><div className="min-w-0 flex-1 basis-[220px]"><b className="block text-[15.5px] font-semibold">{c.label ?? c.username}</b><span className="block truncate text-[13.5px] text-[#666]">{url.replace(/^https?:\/\//, "")}</span></div><a href={url} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center px-2 text-[14px] font-medium underline underline-offset-4">See it</a><Btn onClick={() => void copyText(url).then((ok) => setDone(ok ? c.id + slug : ""))}>{done === c.id + slug ? "Copied" : "Copy link"}</Btn></li>; })}</ul></div>;
}
