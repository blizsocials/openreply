"use client";

/** What Rewards is for and the four steps, so somebody new can run a campaign without asking. */

import { samples } from "@/components/rewards-design";
import { Btn } from "@/components/studio/kit";

const SHOW = ["pm-movewheel", "pm-service", "pm-chest"].map((id) => samples.find((s) => s.id === id)).flatMap((s) => (s && "preview" in s && s.preview ? [{ src: s.preview, title: s.title }] : []));
const STEPS = [
  ["Pick a design", "Put in the client's gifts and words."],
  ["Get the client's yes", "Send them the private link."],
  ["Put it live and share it", "Bio, stories, WhatsApp and ads."],
  ["Give the gift", "Check the code, then mark it collected."],
] as const;
const TILT = ["-rotate-[9deg] translate-y-4", "rotate-[7deg] translate-y-5", "z-10 -translate-y-1"], AT = ["left-0", "right-0", "left-1/2 -ml-[86px]"];

export function Intro({ onDesigns, onHide }: { onDesigns: () => void; onHide: () => void }) {
  return <section aria-label="How Rewards works" className="relative overflow-hidden rounded-[24px] bg-[#0E0E0E] text-white">
    <svg aria-hidden="true" viewBox="0 0 600 600" className="pointer-events-none absolute -right-24 -top-40 h-[620px] w-[620px] text-[#FFD701] max-lg:-right-72 max-lg:-top-80">{[40, 80, 120, 160, 200, 240, 280].map((r, i) => <circle key={r} cx="300" cy="300" r={r} fill="none" stroke="currentColor" strokeWidth="1.4" opacity={0.34 - i * 0.04} />)}</svg>
    <div className="relative grid items-center gap-6 p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div><h1 className="text-[36px] font-semibold leading-none tracking-[-.035em] sm:text-[52px]">Rewards Studio</h1><p className="mt-4 max-w-[50ch] text-balance text-[16.5px] leading-relaxed text-white/80">People play for a small gift and leave their number. The client gets new customers, and we can show exactly how many.</p><div className="mt-6 flex flex-wrap gap-2"><Btn skin="yellow" onClick={onDesigns}>Pick a design</Btn><button type="button" onClick={onHide} className="h-11 rounded-xl px-4 text-[14px] font-medium text-white/80 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#FFD701]">I know how it works</button></div></div>
      <div aria-hidden="true" className="relative hidden h-[232px] lg:block">{SHOW.map((s, i) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={s.src} src={s.src} alt="" className={`absolute top-0 h-[215px] w-[172px] rounded-2xl object-cover object-top shadow-[0_18px_40px_rgba(0,0,0,.55)] ring-1 ring-white/15 ${AT[i]} ${TILT[i]}`} />)}</div>
    </div>
    <ol className="relative grid border-t border-white/12 bg-[#0E0E0E]/70 sm:grid-cols-2 xl:grid-cols-4">{STEPS.map(([t, d], i) => <li key={t} className="flex gap-3.5 border-white/12 px-6 py-4 max-sm:border-b max-sm:last:border-0 sm:px-9 xl:border-r xl:px-6 xl:first:pl-9 xl:last:border-0"><span className="text-[20px] font-semibold leading-6 text-[#FFD701]">{i + 1}</span><span><b className="block text-[15px] font-semibold leading-6">{t}</b><span className="text-[14px] leading-snug text-white/70">{d}</span></span></li>)}</ol>
  </section>;
}
