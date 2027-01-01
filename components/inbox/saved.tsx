"use client";

/** Replies the whole team shares. Opens from the button, or by typing "/" in the reply box. */
import { useEffect, useRef, useState } from "react";
import { api } from "@/components/flows/ui";
import { Ico } from "@/components/inbox/parts";
import { fill, type Saved } from "@/components/inbox/types";

const OLD = "inbox:savedReplies", FIRST = ["Thank you so much! 🙏", "Please check your DM, we just sent you the details.", "We'll get back to you shortly."];
const mineHere = (): string[] => { try { const v = JSON.parse(window.localStorage.getItem(OLD) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string" && !FIRST.includes(x)) : []; } catch { return []; } };

export function SavedReplies({ all, setAll, client, clientName, name, draft, find, pick, close }: { all: Saved[]; setAll: (l: Saved[]) => void; client: string; clientName: string; name: string; draft: string; find: string | null; pick: (text: string) => void; close: () => void }) {
  const [q, setQ] = useState(""), [edit, setEdit] = useState<{ id?: string; title: string; text: string; own: boolean } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [local, setLocal] = useState<string[]>([]);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { queueMicrotask(() => setLocal(mineHere())); if (find === null && window.matchMedia("(pointer:fine)").matches) box.current?.focus(); }, [find]);
  const word = (find ?? q).trim().toLowerCase();
  const list = all.filter((r) => (!r.client || r.client === client) && (!word || `${r.title} ${r.text}`.toLowerCase().includes(word))).sort((a, b) => Number(!!b.client) - Number(!!a.client) || b.uses - a.uses);
  const run = async (body: object) => { setBusy(true); setErr(""); try { setAll(await api<Saved[]>("/api/inbox/replies", { body })); return true; } catch (e) { setErr(e instanceof Error ? e.message : "Not saved. Try again."); return false; } finally { setBusy(false); } };
  const use = (r: Saved) => { pick(fill(r.text, name)); void api<Saved[]>("/api/inbox/replies", { body: { action: "used", id: r.id } }).then(setAll).catch(() => undefined); };

  return <div className="ib-pop ib-saved bottom-full left-0 mb-2" role="dialog" aria-label="Saved replies" onKeyDown={(e) => { if (e.key === "Escape") close(); if (e.key === "Enter" && !edit && list[0] && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); use(list[0]); } }}>
    {edit ? <form className="ib-form" onSubmit={(e) => { e.preventDefault(); void run({ action: "save", id: edit.id, title: edit.title, text: edit.text, client: edit.own ? client : null }).then((ok) => ok && setEdit(null)); }}>
      <label>Short name<input className="fx-in" autoFocus value={edit.title} maxLength={40} placeholder="Price" onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
      <label>The reply<textarea className="fx-in" rows={4} maxLength={1000} value={edit.text} placeholder="Good day {name}, thank you for asking." onChange={(e) => setEdit({ ...edit, text: e.target.value })} /></label>
      <p className="fx-s fx-g">Write {"{name}"} where their first name should go.</p>
      <div className="fx-seg ib-seg"><button type="button" aria-pressed={!edit.own} onClick={() => setEdit({ ...edit, own: false })}>Every client</button><button type="button" aria-pressed={edit.own} onClick={() => setEdit({ ...edit, own: true })}>Only @{clientName}</button></div>
      {err && <p className="ib-err">{err}</p>}
      <div className="flex gap-2"><button type="submit" className="fx-btn sm flex-1" disabled={busy || !edit.text.trim()}>{busy ? "Saving" : "Save for the team"}</button><button type="button" className="fx-btn w sm" onClick={() => setEdit(null)}>Cancel</button></div>
    </form> : <>
      <div className="top">{find === null ? <input ref={box} className="fx-in" type="search" value={q} placeholder="Find a saved reply" aria-label="Find a saved reply" onChange={(e) => setQ(e.target.value)} /> : <b>Saved replies</b>}<button type="button" className="ib-ico" aria-label="Close" onClick={close}><Ico n="x" size={16} /></button></div>
      <div className="list">{list.map((r, i) => <div key={r.id} className={i === 0 && word ? "first" : ""}><button type="button" onClick={() => use(r)}>{r.title && <b>{r.title}</b>}<span>{fill(r.text, name)}</span></button><button type="button" className="ib-ico" aria-label={`Change ${r.title || "this reply"}`} onClick={() => setEdit({ id: r.id, title: r.title, text: r.text, own: !!r.client })}><Ico n="edit" size={15} /></button><button type="button" className="ib-ico" disabled={busy} aria-label={`Remove ${r.title || "this reply"}`} onClick={() => { if (window.confirm("Remove this reply for the whole team?")) void run({ action: "remove", id: r.id }); }}><Ico n="x" size={15} /></button></div>)}
        {!list.length && <p className="fx-s fx-g p-3">{word ? "Nothing matches that" : "Nothing saved yet. Save the answers you type every day."}</p>}</div>
      {err && <p className="ib-err">{err}</p>}
      {local.length > 0 && <button type="button" className="add" disabled={busy} onClick={async () => { for (const text of local) if (!(await run({ action: "save", title: "", text: text.slice(0, 1000), client: null }))) return; try { window.localStorage.removeItem(OLD); } catch { /* stays here */ } setLocal([]); }}>Share the {local.length} saved on this device with the team</button>}
      <button type="button" className="add" onClick={() => setEdit({ title: "", text: find === null ? draft : "", own: false })}><Ico n="plus" size={15} />{find === null && draft.trim() ? "Save what I have typed" : "New saved reply"}</button>
    </>}
  </div>;
}
