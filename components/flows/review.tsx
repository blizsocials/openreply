"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Back, Check, Comment, Logo, NAMES, Phone, useLoad, type Line, type Net } from "@/components/flows/ui";
import { fill } from "@/lib/flows/decide";
import { DESK, hasGaps, playable, PUBLIC_ONLY, run, sampleSays } from "@/lib/flows/preview";
import type { Flow, FlowPlatform } from "@/lib/flows/types";

type Ig = { id: string; name: string; keywords: string[]; matchAnyWord: boolean; isActive: boolean; instagramAccountId: string; dmMessage: string; openingDmEnabled: boolean; openingDmMessage: string | null; openingDmButtonLabel: string | null; requireFollow: boolean; followPromptMessage: string | null; followPromptButtonLabel: string | null; publicReplyEnabled: boolean; publicReplyMessages: string[]; linkButtonLabel?: string | null; instagramAccount: { username: string }; trackedLinks: { destinationUrl: string }[] };
type Info = { flows: Flow[]; targets: { connectionId: string; name: string }[]; gates: Record<FlowPlatform, { open: boolean; why: string }>; canApprove: boolean };
type Item = { key: string; id: string; net: Net; name: string; who: string; by: string; says: string; reply: string; lines: Line[]; checks: [boolean, string][]; edit: string; gate?: string };

export default function Review() {
  const router = useRouter();
  const ig = useLoad<Ig[]>("/api/automations"), info = useLoad<Info>("/api/flows"), rev = useLoad<{ canApprove: boolean; items: { id: string; review: string; builtBy: string }[] }>("/api/flows/instagram");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState("");
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const live = new Map((ig.data ?? []).filter((a) => a.isActive).flatMap((a) => a.keywords.map((k): [string, string] => [`${a.instagramAccountId}:${k.toLowerCase()}`, a.name])));
  const n = (t: string) => t.replaceAll("{username}", "tolu.beauty").replaceAll("{link}", "").trim();
  const items: Item[] = [
    ...(rev.data?.items ?? []).filter((i) => i.review === "waiting").flatMap((i): Item[] => {
      const a = ig.data?.find((x) => x.id === i.id);
      if (!a) return [];
      const lines: Line[] = [];
      if (a.openingDmEnabled) lines.push({ from: "us", out: { text: n(a.openingDmMessage ?? ""), buttons: [{ id: "o", label: a.openingDmButtonLabel ?? "" }] } }, { from: "them", text: a.openingDmButtonLabel ?? "" });
      if (a.requireFollow) lines.push({ from: "us", out: { text: n(a.followPromptMessage || "Please follow this page first, then tap the button."), buttons: [{ id: "f", label: a.followPromptButtonLabel ?? "I'm following" }] } }, { from: "them", text: a.followPromptButtonLabel ?? "I'm following" });
      const link = a.trackedLinks[0]?.destinationUrl;
      lines.push({ from: "us", out: { text: n(a.dmMessage), ...(link ? { link: { url: link, label: a.linkButtonLabel || "Open link" } } : {}) } });
      const clash = a.keywords.find((k) => live.has(`${a.instagramAccountId}:${k.toLowerCase()}`));
      const pub = a.publicReplyMessages.filter((r) => r.trim());
      return [{ key: `i${a.id}`, id: a.id, net: "instagram", name: a.name, who: a.instagramAccount.username, by: i.builtBy, says: a.matchAnyWord ? "Love this!" : `${a.keywords[0]} please`, reply: a.publicReplyEnabled ? n(pub[0] ?? "") : "", lines, edit: `/campaigns/${a.id}/edit`, checks: [
        [!!link, link ? `The button opens ${link.replace(/^https?:\/\//, "").slice(0, 46)}` : "There is no link in this one"],
        [!clash, clash ? `“${live.get(`${a.instagramAccountId}:${clash.toLowerCase()}`)}” already answers “${clash}”` : "No other automation uses these words"],
        [/\{username\}/.test(a.dmMessage + (a.openingDmMessage ?? "")), /\{username\}/.test(a.dmMessage + (a.openingDmMessage ?? "")) ? "The message has the person’s name" : "The message does not use the person’s name"],
        [pub.length !== 1 || !a.publicReplyEnabled, pub.length === 1 && a.publicReplyEnabled ? "The public reply has one version. Add another so it does not look copied." : "The public reply will not look copied"]] }];
    }),
    ...(info.data?.flows ?? []).filter((f) => f.status === "review").map((f): Item => {
      const c = playable(f.config), desk = DESK.includes(f.platform), says = sampleSays(c);
      const at = new Date(Date.UTC(2027, 0, 4, c.trigger.when === "after_hours" ? 21 : 9));
      const r = run(f.platform, c, { text: says, at });
      const lines: Line[] = c.trigger.kind === "comment" || !says ? [] : [{ from: "them", text: says }];
      if (r.decision.type === "act") lines.push(...r.decision.messages.map((out): Line => ({ from: "us", out })));
      const g = info.data!.gates[f.platform];
      return { key: `f${f.id}`, id: f.id, net: f.platform, name: f.name, who: info.data!.targets.find((t) => t.connectionId === f.connectionId)?.name ?? "Your client", by: f.builtBy, says, reply: desk ? "A reply is written here and waits for a person to press Send." : fill(c.publicReplies[0] ?? "", "Tolu"), lines: desk || PUBLIC_ONLY.includes(f.platform) ? [] : lines, edit: `/campaigns/flow?id=${f.id}`, gate: g.open ? undefined : g.why, checks: [
        [!hasGaps(c), hasGaps(c) ? "Some words are still in [square brackets]" : "Every gap is filled in"],
        ...(c.publicReplies.some((x) => x.trim()) ? [[c.publicReplies.filter((x) => x.trim()).length > 1, c.publicReplies.filter((x) => x.trim()).length > 1 ? "More than one public reply, so it does not look copied" : "One public reply only. Add another so it does not look copied."] as [boolean, string]] : []),
        ...(c.message.buttons.length ? [[true, `${c.message.buttons.length} buttons, each with its own path`] as [boolean, string]] : []),
        [g.open, g.open ? `${NAMES[f.platform]} is ready` : g.why]] };
    }),
  ];
  const on = items.find((i) => i.key === at) ?? items[0];
  const loading = ig.loading || info.loading || rev.loading;
  const can = info.data?.canApprove ?? false;

  async function act(ok: boolean) {
    setBusy(ok ? "ok" : "back"); setMsg(null);
    try {
      if (on.net === "instagram") { await api("/api/flows/instagram", { body: { id: on.id, action: ok ? "approve" : "send_back", note } }); rev.reload(); ig.reload(); }
      else { await api("/api/flows", { method: "PATCH", body: { id: on.id, action: ok ? "on" : "send_back", note } }); info.reload(); }
      setMsg({ ok: true, text: ok ? `“${on.name}” is live.` : `Sent back${on.by ? ` to ${on.by}` : ""} with your note.` }); setBack(false); setNote("");
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); }
  }
  return (
    <div className="fx fx-bd">
      <div className="fx-top"><Back onClick={() => router.push("/campaigns")} /><h3>Check before it goes live</h3><span className="fx-sp" />{on && <><span className="fx-g fx-s">{on.by ? `${on.by} built this` : "Built by the team"}</span><span className="fx-sp" /><div className="fx-row fx-wrap fx-acts" style={{ gap: 9 }}><Link className="fx-btn w sm" href={on.edit}>Edit</Link>{can && <><button type="button" className="fx-btn w sm" onClick={() => setBack((b) => !b)}>Send back</button><button type="button" className="fx-btn" disabled={!!busy || !!on.gate} onClick={() => act(true)}>{busy === "ok" ? "Turning on…" : "Approve and turn on"}</button></>}</div></>}
        {back && <form className="fx-row w-full" onSubmit={(e) => { e.preventDefault(); void act(false); }}><input autoFocus className="fx-in" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="What should they change?" aria-label="Note" required /><button className="fx-btn k" disabled={!!busy}>Send back</button></form>}
        {msg && <p role="status" className={`fx-note fx-s w-full ${msg.ok ? "ok" : "bad"}`}>{msg.text}</p>}
      </div>
      {loading ? <p className="fx-g p-10">Loading…</p> : !on ? <div className="grid flex-1 place-items-center p-10 text-center"><div><h2>Nothing is waiting for you</h2><p className="fx-g mt-2">When someone presses “Send to be checked”, it shows up here.</p><Link href="/campaigns" className="fx-btn mt-5">Back to automations</Link></div></div>
        : <div className="fx-wk"><div className="fx-stage"><div className="fx-cols" style={{ gridTemplateColumns: undefined }}>
          <div className="lg:col-span-1"><p className="fx-cap">When this is said</p><div className="fx-pc pad" style={{ cursor: "default" }}><Comment who="tolu.beauty">{on.says || "Tolu joined the group"}</Comment></div>{on.reply && <><p className="fx-cap">{on.lines.length ? "Everyone sees" : "The reply"}</p><div className="fx-pc pad" style={{ cursor: "default" }}><Comment who={on.who}>{on.reply}</Comment></div></>}</div>
          {on.lines.length > 0 && <div><p className="fx-cap">Only Tolu sees</p><Phone net={on.net} name={on.who} lines={on.lines} /></div>}
        </div></div>
        <aside className="fx-ed" data-open="true" style={{ position: "static", transform: "none", visibility: "visible", maxHeight: "none", borderRadius: 0, boxShadow: "none" }}>
          <div><h2 className="mb-1">{on.name}</h2><p className="fx-row fx-g" style={{ gap: 8 }}><Logo id={on.net} size={20} />{on.who}</p></div>
          <div><span className="fx-lab">We already checked</span><div className="grid gap-3">{on.checks.map(([ok, t]) => <Check key={t} ok={ok}>{t}</Check>)}</div></div>
          {!can && <p className="fx-note fx-s">Only an admin can approve this.</p>}
          {items.length > 1 && <div><span className="fx-lab">Waiting for you</span><div className="grid gap-2">{items.map((i) => <button key={i.key} type="button" className="fx-ch" aria-pressed={i.key === on.key} onClick={() => { setAt(i.key); setMsg(null); setBack(false); }}><Logo id={i.net} size={22} /><span className="min-w-0"><span className="fx-b block truncate">{i.name}</span><span className="fx-s fx-g block truncate">{i.who}</span></span></button>)}</div></div>}
        </aside></div>}
    </div>
  );
}
