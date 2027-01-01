"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { useLoad } from "@/components/flows/ui";

export type FeedPost = { id: string; label: string; createdAt?: string | null; permalink?: string | null; thumb?: string | null };

/** The account's own feed, so people pick the post they can see. */
export default function PostGrid({ platform, connectionId, value, onPick }: { platform: string; connectionId: string; value?: string | null; onPick: (p: FeedPost) => void }) {
  const { data, error, loading, reload } = useLoad<FeedPost[]>(connectionId ? `/api/flows/posts?platform=${platform}&connectionId=${encodeURIComponent(connectionId)}` : null);
  const [q, setQ] = useState("");
  if (!connectionId) return <p className="fx-g fx-s">Choose the account first and its posts appear here.</p>;
  if (loading) return <div className="fx-posts" aria-label="Loading posts">{Array.from({ length: 10 }, (_, i) => <span key={i} className="fx-post animate-pulse" />)}</div>;
  if (error) return <p className="fx-note bad fx-s">{error} <button type="button" className="fx-link" onClick={reload}>Try again</button></p>;
  if (!data?.length) return <p className="fx-note fx-s">No posts found on this account yet. Choose “any” or “my next” instead.</p>;
  const list = data.filter((p) => p.label.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      {data.length > 8 && <input className="fx-in mb-2.5" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by the words in the post" aria-label="Search posts" />}
      <div className="fx-posts">
        {list.map((p) => (
          <button key={p.id} type="button" className="fx-post" aria-pressed={p.id === value} title={p.label} onClick={() => onPick(p)}>
            {p.thumb ? <img src={p.thumb} alt={p.label} loading="lazy" /> : <span className="t">{p.label}</span>}
          </button>
        ))}
      </div>
      {!list.length && <p className="fx-s fx-g mt-2">No post has those words.</p>}
    </div>
  );
}
