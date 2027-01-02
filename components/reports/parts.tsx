/** The boxes and figures every client report is built from. */

export const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K` : n.toLocaleString("en-NG"));

export function Block({ title, children, cols }: { title: string; children: React.ReactNode; cols?: number }) {
  return (
    <div className="rounded-xl border border-border">
      <p className="px-4 pt-3 text-sm font-semibold" style={{ fontFamily: "var(--font-display)" }}>{title}</p>
      <div className={`grid ${cols === 1 ? "grid-cols-1" : "grid-cols-2 md:grid-cols-4"}`}>{children}</div>
    </div>
  );
}

export function Metric({ label, value, prev, perDay, note }: { label: string; value: number | null | undefined; prev?: number | null; perDay?: number; note?: string }) {
  const d = value != null && prev ? Math.round(((value - prev) / Math.abs(prev)) * 1000) / 10 : null;
  return (
    <div className="px-4 py-3">
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#555]">{label}</p>
      {value == null ? (
        <p className="mt-2 text-sm text-[#aaa]">{note ?? "Not available yet"}</p>
      ) : (
        <>
          <p className="mt-1 flex items-baseline gap-2 text-2xl font-semibold sm:text-3xl" style={{ fontFamily: "var(--font-display)" }}>
            {fmt(value)}
            {d != null && <span className="text-xs font-bold" style={{ color: d < 0 ? "#E0433A" : "#1F9D55", fontFamily: "inherit" }}>{d < 0 ? "↓" : "↑"} {Math.abs(d)}%</span>}
          </p>
          {perDay ? <p className="text-xs text-muted">Avg. per day: <b className="text-foreground">{value / perDay < 1 && value > 0 ? "<1" : Math.round(value / perDay).toLocaleString("en-NG")}</b></p> : null}
          {prev != null && <p className="text-[11px] text-[#999]">Before: {fmt(prev)}</p>}
        </>
      )}
    </div>
  );
}
