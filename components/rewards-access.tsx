"use client";

import { ClientReview } from "@/components/rewards/review";
import { useCallback, useEffect, useRef, useState } from "react";
import {CampaignArtwork,PrizeWheel,TemplateArtwork,samples} from "./rewards-design";
import {TypographyEditor,defaultsFor,pageAppearance,pageLayout,pageTypography,type CampaignDesign} from "./rewards-typography";
import "./rewards-design.css";
import { RewardsStage, type StagePage } from "./rewards-stage";

export type Campaign = {id:string;client_id:string;title:string;revision:number;state:string;client_note:string|null;public_key:string|null;people?:number;waiting?:number;over?:boolean;closed?:boolean;ends_on?:string|null};
export const types=["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty","Advocates"];
export type Entry={id:string;campaign_id:string;revision:number;email:string;state:string;proof:string|null;feedback:string|null;purchase_total:string;name?:string|null;phone?:string|null;company?:string|null;answers?:Record<string,string>|null;reward?:string|null;ref_code?:string|null;referred_by?:string|null;created_at?:string;expires_at?:string|null};
export type Stats={totals:Record<string,number>;days:{day:string;views:number;entries:number}[];prizes:{reward:string;n:number}[];advocates:{name:string|null;contact:string;sales:number}[]};
const rarity:Record<string,number>={common:50,uncommon:25,rare:10,"very rare":3};
export function prizeLines(text:string){const rows=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>l.split("|").map(x=>x.trim()));const odds=rows.some(r=>r[1]);return{options:rows.map(r=>r[0]),weights:rows.map(r=>odds?(rarity[(r[1]||"common").toLowerCase()]||Math.max(1,Math.min(1000,Math.round(Number(r[1])||50)))):1),stock:rows.map(r=>r[2]&&/^\d+$/.test(r[2])?Number(r[2]):null)}}
export const who=(e:Entry)=>[e.name,e.phone?"+"+e.phone:"",e.email].filter(Boolean).join(" · ");
export type Portfolio = {clients:{id:string;name:string;instagram_account_id?:string|null}[];campaigns:Campaign[];entries:Entry[];accounts?:{id:string;username:string;name:string|null}[];aiReady?:boolean};
export type Suggestion={type:string;title:string;copy:string;reward?:string;prizes?:{name:string;rarity:string;stock:number|null}[];question?:string;answers?:string[];fields?:string[];perPerson?:number;days?:number;redeemNote?:string;why?:string};
export const LOOKS:[string,string,string][]=[["showcase","Showcase","stage lights, metal and marquee bulbs"],["velvet","Velvet","leather, cream and gold inlay"],["pop","Pop","cream, bold numbers, bright button"],["neon","Neon","glass, glow and gradients"],["editorial","Editorial","gallery ticket, serif type"],["reveal","Reveal","opening gift box with coupons"],["classic","Classic","simple and clean"],["premium","Premium","full art-directed page"]];
export const PREMIUM=["chest","gala","movewheel","service","pass","saas","cinema","gift","eventhero","ambassador","ugc"];
export const lookOf=(x:{skin?:string}|object)=>{const k="skin" in x&&typeof x.skin==="string"?x.skin:"showcase";return PREMIUM.includes(k)?"premium":k};
export const PREMIUM_NAMES:[string,string][]=[["chest","Mystery chest"],["gala","Gala tickets"],["movewheel","Game-show wheel"],["service","Service wheel"],["pass","Phone pass"],["saas","Product waitlist"],["cinema","Ticket picker"],["gift","Gift offer"],["eventhero","Event booking"],["ambassador","Ambassador sign-up"],["ugc","UGC creator call"]];
export const SLOT_HELP:Record<string,string>={chest:"Campaign artwork replaces the chest.",gala:"Campaign artwork, image 2 and image 3 are the three ticket photos.",movewheel:"Campaign artwork replaces the boxes, image 2 the van.",service:"The wheel icons are built in.",pass:"Campaign artwork replaces the backpack.",saas:"Campaign artwork replaces the laptop and phone.",cinema:"Campaign artwork, image 2 and image 3 are the three ticket photos.",gift:"Campaign artwork replaces the gift box, image 2 the coupon.",eventhero:"Campaign artwork is the full background photo.",ambassador:"No photos needed; the gold seal uses the brand initial, or your logo.",ugc:"Campaign artwork, image 2 and image 3 fill the three video tiles."};
export const DESIGN_GUIDE:Record<string,string>={chest:"Mystery chest: the headline shows in big letters, the description under it, and the first three prizes as cards with their rarity. Give it a last day and a clock counts down to it.",gala:"Gala tickets: the badge is the small line on top, the headline splits over two lines, the description is the date and venue line. Add up to three tickets below.",movewheel:"Game-show wheel: badge top right, headline and description at the top, prizes on the wheel (up to 8 read best). Extra questions become the boxes under the wheel.",service:"Service wheel: headline in script, prizes on the wheel. Prize names with SEO, ads, brand, website, design, PR, content or UGC get matching gold icons.",pass:"Phone pass: the longest word in the headline gets the pink highlight. Benefit ticks and badge text show on the left; one extra question shows in the form.",saas:"Product waitlist: the second half of the headline turns italic orange. Feature points and questions are set below.",cinema:"Ticket picker: badge is the date (for example Fri 24). Each ticket line is Name | details | price.",gift:"Gift offer: the reward is printed on the coupon (first word big). Badge is the pill at the top.",eventhero:"Event booking: campaign artwork is the full background photo. Tickets show in the Ticket type dropdown; extra questions become form boxes.",ambassador:"Ambassador sign-up: use the Advocates campaign type. The badge is the small line on top, the headline splits over two lines, perks are the three boxes, and tiers unlock as ambassadors bring sign-ups. Each person who joins gets their own tracking link and page automatically.",ugc:"UGC creator call: the badge word is highlighted in the headline (for example the product name). Points label the three video tiles, and the facts are the four boxes: pay, deadline, videos and spots."};
export const SWATCHES=["#6b1424","#3b1d2a","#2a1b8a","#0f1f4a","#1239a8","#4a2410","#1b3428","#151311","#ff6a1a","#f4efe6"];
const rgb=(h:string)=>[1,3,5].map(i=>parseInt((/^#[0-9a-f]{6}$/i.test(h)?h:"#000000").slice(i,i+2),16));
export const swatchOf=(h:string)=>{const c=rgb(h);return SWATCHES.reduce((best,sw)=>{const a=rgb(sw),b=rgb(best);const d=(x:number[])=>x.reduce((t,v,i)=>t+(v-c[i])**2,0);return d(a)<d(b)?sw:best},SWATCHES[0])};
export const goals=[["Get leads","Collect names and WhatsApp numbers"],["Drive sales","Turn browsers into buyers"],["Bring customers back","Repeat purchases and loyalty"],["Get referrals","Customers bring customers"],["Launch buzz","Build a waitlist before launch"],["Fill an event","RSVPs and check-ins"]];
type CampaignPage = {over?:boolean;name:string;revision?:number;customer_page:CampaignDesign & {title:string;copy:string;type:string;question?:string;options?:string[];answers?:string[];reward?:string|number;days?:number;collect?:string[];fields?:string[];phoneRequired?:boolean;eligibility?:string;redeem?:string;redeemNote?:string;perPerson?:number;whatsapp?:string;color?:string;accent?:string;gradientEnd?:string;sampleId?:string;artwork?:string}};
type Mode = {mode:"review"|"customer";linkKey:string};
const api="/api/rewards";
const inDays=(n:number)=>new Date(Date.now()+n*86400000);
const card="rounded-2xl border bg-white p-6";
const field="mb-4 mt-1 block w-full rounded-lg border p-3";
const button="my-2 mr-2 rounded-lg bg-amber-300 px-4 py-3 font-semibold text-black disabled:opacity-50";

export async function request<T>(path:string, data?:Record<string,unknown>):Promise<T> {
  const response=await fetch(api+path,data===undefined?{cache:"no-store"}:{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),
  });
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||"The request could not be completed.");
  return result;
}
function readableInk(hex?:string){if(!hex)return "#fff";const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>151?"#18120d":"#fff"}
export const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong.";

/** The fonts a campaign page may use. */
export const RewardFonts=()=><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Allura&family=Anton&family=Archivo+Black&family=Arvo&family=Bebas+Neue&family=Bevan&family=Bitter&family=Bodoni+Moda&family=Bricolage+Grotesque&family=Caveat&family=Cormorant+Garamond&family=DM+Sans&family=DM+Serif+Display&family=Dancing+Script&family=Fira+Code&family=IBM+Plex+Mono&family=Instrument+Serif&family=Inter&family=JetBrains+Mono&family=Libre+Baskerville&family=Lora&family=Manrope&family=Montserrat&family=Nunito+Sans&family=Oswald&family=Outfit&family=Pacifico&family=Playfair+Display&family=Poppins&family=Roboto+Mono&family=Roboto+Slab&family=Sacramento&family=Space+Grotesk&family=Space+Mono&family=Work+Sans&family=Zilla+Slab&display=swap" />;

export default function RewardsAccess(props:Mode){
 return <><RewardFonts/><div key={props.linkKey}><External mode={props.mode} linkKey={props.linkKey}/></div></>;
}
export type LinkRow={campaign_id?:string|null;id:string;slug:string;label:string;channel:string;client:string|null;payout_per_sale:number;paid_total:number;clicks:number;signups:number;sales:number;revenue:string};
const naira=(n:number)=>"₦"+Math.round(n).toLocaleString("en-NG");
const CHANNEL_TONE:Record<string,[string,string]>={Ambassador:["#fff3c4","#7a5a00"],Instagram:["#fde8f1","#a3215e"],"Instagram bio":["#f3f0ea","#3a3833"],WhatsApp:["#e3f6e8","#17602e"],"WhatsApp list":["#e3f6e8","#17602e"],TikTok:["#e9eefc","#1f3f9a"],Creator:["#efe8ff","#5b3df0"],X:["#eee","#222"],Email:["#e8f4ff","#0b5a9a"],Other:["#f3f0ea","#3a3833"]};
export function LinksView({portfolio}:{portfolio:Portfolio}){
 const [data,setData]=useState<{links:LinkRow[];days:{day:string;n:number}[]}|null>(null);
 const [err,setErr]=useState("");const [busy,setBusy]=useState(false);const [made,setMade]=useState("");const [client,setClient]=useState("");const [copied,setCopied]=useState("");
 const load=useCallback(()=>request<{links:LinkRow[];days:{day:string;n:number}[]}>("/staff/links").then(setData).catch(e=>setErr(message(e))),[]);
 useEffect(()=>{void load()},[load]);
 const rows=(data?.links||[]).filter(l=>!client||l.client===portfolio.clients.find(c=>c.id===client)?.name);
 const sum=(k:"clicks"|"signups"|"sales")=>rows.reduce((t,l)=>t+Number(l[k]||0),0);
 const due=(l:LinkRow)=>Math.max(0,l.sales*l.payout_per_sale-l.paid_total);
 const totalDue=rows.reduce((t,l)=>t+due(l),0);const people=rows.filter(l=>due(l)>0).length;
 const max=Math.max(1,...(data?.days||[]).map(d=>d.n));
 const pts=(data?.days||[]).map((d,i,a)=>`${(i/(Math.max(1,a.length-1))*100).toFixed(1)},${(100-d.n/max*88-4).toFixed(1)}`).join(" ");
 const published=portfolio.campaigns.filter(c=>c.public_key&&(!client||c.client_id===client));
 async function act(work:()=>Promise<void>){setBusy(true);setErr("");try{await work();await load()}catch(e){setErr(message(e))}finally{setBusy(false)}}
 const origin=typeof window!=="undefined"?window.location.origin:"";
 return <section className="lk">
  <div className="lk-head"><div><h2>Tracking links</h2><p>Every ambassador, creator, post and broadcast, with the clicks, sign-ups and sales each one brings.</p></div>
   <label>Client<select value={client} onChange={e=>setClient(e.target.value)}><option value="">All clients</option>{portfolio.clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
  {err&&<p role="alert" className="lk-err">{err}</p>}
  <div className="lk-kpis"><div><i>Clicks</i><b>{sum("clicks").toLocaleString()}</b><em>last 14 days below</em></div><div><i>Sign-ups</i><b>{sum("signups").toLocaleString()}</b><em>{sum("clicks")?((sum("signups")/sum("clicks"))*100).toFixed(1)+"% of clicks":"No clicks yet"}</em></div><div><i>Confirmed sales</i><b>{sum("sales").toLocaleString()}</b><em>{naira(rows.reduce((t,l)=>t+Number(l.revenue||0),0))} tracked</em></div><div><i>Payouts due</i><b>{naira(totalDue)}</b><em>{people} {people===1?"person":"people"}</em></div></div>
  <div className="lk-chart" aria-label="Clicks over the last 14 days">{data&&<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points={`0,100 ${pts} 100,100`} fill="#ffd70066"/><polyline points={pts} fill="none" stroke="#141414" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/></svg>}</div>
  <form className="lk-new" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const form=e.currentTarget;void act(async()=>{const r=await request<{path:string}>("/staff/links",{label:f.get("label"),channel:f.get("channel"),clientId:client||f.get("clientId")||"",campaignKey:f.get("campaignKey")||"",url:f.get("url")||"",payout:f.get("payout")||0});setMade(origin+r.path);form.reset()})}}>
   <label>Person or post<input name="label" required maxLength={80} placeholder="Tunde, Dec broadcast, Instagram bio"/></label>
   <label>Channel<select name="channel">{Object.keys(CHANNEL_TONE).map(c=><option key={c}>{c}</option>)}</select></label>
   {!client&&<label>Client<select name="clientId"><option value="">No client</option>{portfolio.clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
   <label>Where it points<select name="campaignKey"><option value="">A website link (type it below)</option>{published.map(c=><option key={c.id} value={c.public_key||""}>{c.title}</option>)}</select></label>
   <label>Or website link<input name="url" type="url" placeholder="https://"/></label>
   <label>Payout per sale (₦)<input name="payout" type="number" min="0" inputMode="numeric" placeholder="0"/></label>
   <button disabled={busy}>+ New link</button>
  </form>
  {made&&<p className="lk-made">New link ready: <button type="button" onClick={()=>{void navigator.clipboard?.writeText(made);setCopied(made)}}>{made.replace(/^https?:\/\//,"")} · {copied===made?"Copied":"Copy"}</button></p>}
  {!data?<p>Loading links…</p>:!rows.length?<p className="lk-empty">No links yet. Create one above, or publish an Ambassador campaign: every ambassador who joins gets a link automatically.</p>:
  <div className="lk-table" role="table">
   <div className="lk-tr lk-th" role="row"><span>Who</span><span>Channel</span><span>Clicks</span><span>Sign-ups</span><span>Sales</span><span>Payout</span><span></span></div>
   {rows.map(l=>{const tone=CHANNEL_TONE[l.channel]||CHANNEL_TONE.Other;const d=due(l);const url=origin+"/go/"+l.slug;return <div key={l.id} className="lk-tr" role="row">
    <span className="lk-who"><b>{l.label}</b><small>{l.client||""}{l.client?" · ":""}<button type="button" onClick={()=>{void navigator.clipboard?.writeText(url);setCopied(url)}}>{copied===url?"Copied":"Copy link"}</button></small></span>
    <span><em className="lk-ch" style={{background:tone[0],color:tone[1]}}>{l.channel}</em></span>
    <span data-k="Clicks">{l.clicks}</span><span data-k="Sign-ups">{l.signups}</span><span data-k="Sales">{l.sales}</span>
    <span data-k="Payout" className="lk-pay">{l.payout_per_sale?naira(d):<i>None</i>}{l.payout_per_sale>0&&<small className={d?"due":"paid"}>{d?"Due":"Paid"}</small>}</span>
    <span className="lk-act">{d>0&&<button type="button" disabled={busy} onClick={()=>void act(async()=>{await request("/staff/links",{id:l.id,paid:d})})}>Mark paid</button>}<button type="button" disabled={busy} className="lk-arch" onClick={()=>{if(confirm("Stop this link? It will no longer count clicks."))void act(async()=>{await request("/staff/links",{id:l.id,archive:true})})}}>Stop</button></span>
   </div>})}
  </div>}
 </section>
}
export function DraftPreview({id}:{id:string}){
 const [page,setPage]=useState<StagePage|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;void request<StagePage>("/staff/"+id+"/page").then(p=>{if(live)setPage(p)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[id]);
 if(failed)return <p className="my-3 text-sm">The preview could not load. Refresh to try again.</p>;
 if(!page)return <p className="my-3 text-sm">Loading the customer page…</p>;
 const o=(page.customer_page.options||[]) as string[];const type=String(page.customer_page.type||"");
 const fake=async()=>{await new Promise(r=>setTimeout(r,300));return ["Spin wheel","Mystery box","Reward menu","Quiz","Offer"].includes(type)?{code:"PREVIEW1",reward:type==="Offer"?String(page.customer_page.reward||"Your reward"):o[0]||"Your prize"}:{state:type==="Event"?"registered":"joined"}};
 return <div className="my-4 max-w-[560px]"><p className="mb-2 text-sm font-semibold">This is exactly what customers will see. Entries here are a preview and are not saved.</p><RewardsStage page={page} submit={fake} demo compact/></div>
}
export function TemplateCard({sample,big,onTry,onUse}:{sample:typeof samples[number];big?:boolean;onTry:()=>void;onUse:()=>void}){
 return <article className={"rt-card"+(big?" big":"")} style={{background:sample.color}}>
  {"preview" in sample?<img src={sample.preview} alt={`${sample.title} preview`} loading="lazy"/>:<TemplateArtwork campaign={sample}/>}
  <div className="rt-cap"><div><b>{sample.title}</b><span>{sample.brand} · {sample.type}</span></div><em>{LOOKS.find(([v])=>v===lookOf(sample))?.[1]}</em></div>
  <div className="rt-act"><button type="button" className="rt-use" onClick={onUse}>Use this template</button><button type="button" className="rt-try" onClick={onTry}>Preview</button></div>
 </article>
}
export function External({mode,linkKey,sampleDemo}:{mode:"review"|"customer";linkKey:string;sampleDemo?:typeof samples[number]}){
 const [page,setPage]=useState<CampaignPage|null>(()=>sampleDemo?{
  name:sampleDemo.brand,
  customer_page:{...defaultsFor(sampleDemo.id),...sampleDemo,title:sampleDemo.intro,copy:sampleDemo.benefit,sampleId:sampleDemo.id,
   options:"prizes" in sampleDemo?(sampleDemo.prizes||"").split("\n").map(p=>(sampleDemo.type==="Quiz"?p.split("|")[1]:p.split("|")[0])?.trim()||""):"choices" in sampleDemo?(sampleDemo.choices||"").split("\n"):[],
   weights:"prizes" in sampleDemo&&sampleDemo.type!=="Quiz"?prizeLines(sampleDemo.prizes||"").weights:undefined,
   reward:"reward" in sampleDemo?sampleDemo.reward:"perk" in sampleDemo?sampleDemo.perk:undefined,
   answers:"prizes" in sampleDemo?(sampleDemo.prizes||"").split("\n").map(p=>p.split("|")[0].trim()):[]}
 }:null);
 const [error,setError]=useState("");
 const [done,setDone]=useState("");
 const [busy,setBusy]=useState(false);
 const [rotation,setRotation]=useState(0);
 const [spinning,setSpinning]=useState(false);
 const [winner,setWinner]=useState<number|null>(null);
 const [boxOpen,setBoxOpen]=useState(false);
 const [refLink,setRefLink]=useState("");
 const [winCode,setWinCode]=useState<{code:string;reward:string}|null>(null);
 const [copiedCode,setCopiedCode]=useState(false);
 const [ref,setRef]=useState("");
 useEffect(()=>{void Promise.resolve().then(()=>setRef(new URLSearchParams(window.location.search).get("ref")||""))},[]);
 const route="/"+mode+"/"+linkKey;
 useEffect(()=>{if(!sampleDemo)void request<CampaignPage>(route).then(setPage).catch(e=>setError(message(e)))},[route,sampleDemo]);
 const design=page?.customer_page;
 const sample=samples.find(candidate=>candidate.id===design?.sampleId);
 const headline=({"Spin wheel":"Spin for your reward","Mystery box":"Open your mystery box","Quiz":"Answer and unlock your reward","Reward menu":"Choose your reward","Waitlist":"Join the list first","Event":"Save your spot","Offer":"Claim your offer","Feedback":"Share your thoughts, get a thank-you","Referral":"Submit your order for a reward","Loyalty":"Collect your stamp","Advocates":ref?"You were invited":"Earn rewards for every friend"} as Record<string,string>)[design?.type||""]||"Take part";
 const steps=({"Spin wheel":["Enter your details","Spin the wheel","Show your code to claim"],"Mystery box":["Enter your details","Open the box","Show your code to claim"],"Quiz":["Pick your answer","Enter your details","Get your matching reward"],"Reward menu":["Choose a reward","Enter your details","Show your code to claim"],"Advocates":ref?["Enter your details","Make your purchase","Your friend gets rewarded"]:["Get your personal link","Share it with friends","Earn when they buy"],"Loyalty":["Enter your order","We confirm it","Collect stamps to a reward"],"Referral":["Enter your order","We confirm it","Your reward arrives"]} as Record<string,string[]>)[design?.type||""];
 if(mode==="customer"&&!page&&!error)return <main className="mx-auto max-w-6xl p-5 sm:p-10"><div className="reward-skeleton" aria-label="Loading"><div/><div/><div/></div></main>;
 if(mode==="review"&&page&&!error)return <ClientReview page={page as unknown as StagePage} send={body=>request(route,body)}/>;
 if(mode==="customer"&&page?.over)return <main className="grid min-h-[100dvh] place-items-center bg-[#0E0E0E] p-6 text-center text-white"><div><p className="text-[15px] text-white/70">{page.name}</p><h1 className="mt-3 text-balance text-[34px] font-semibold leading-tight tracking-[-.03em]">This one has ended</h1><p className="mx-auto mt-3 max-w-[34ch] text-[16.5px] leading-relaxed text-white/80">If you already won, your code still works until the date on it.</p>{design?.whatsapp&&<a href={"https://wa.me/"+design.whatsapp} className="mt-7 inline-flex h-12 items-center rounded-xl bg-[#FFD701] px-6 font-semibold text-[#0E0E0E]">Message {page.name}</a>}</div></main>;
 if(mode==="customer"&&page&&(page.customer_page as {skin?:string}).skin!=="classic")return <RewardsStage page={page as unknown as StagePage} demo={!!sampleDemo} submit={async body=>{
  if(!sampleDemo)return request<{code?:string;reward?:string;state?:string;refCode?:string}>(route,body);
  const t=design?.type,o=design?.options||[];
  if(t==="Waitlist")return {state:"joined"};if(t==="Event")return {state:"registered"};
  if(t==="Referral"||t==="Loyalty")return {state:"pending"};if(t==="Advocates")return {state:"advocate",refCode:"DEMO2026"};
  const reward=o.length?o[["Quiz","Reward menu"].includes(t||"")&&typeof body.choice==="number"?body.choice:Math.floor(Math.random()*o.length)]:String(design?.reward||"A thank-you gift");
  return {code:"DEMO-ONLY",reward};
 }}/>;
 return <main className="mx-auto max-w-6xl p-5 sm:p-10"><section className="reward-landing" data-layout={pageLayout(design||{})} {...pageAppearance(design||{})} style={pageTypography(design||{})}><div className="reward-landing-grid">
  <div className="reward-story" data-plain={!design?.artwork&&!sample?"true":undefined} style={{background:design?.gradientEnd?"linear-gradient(135deg,"+design.color+","+design.gradientEnd+")":design?.color||"#27203d",color:readableInk(design?.color)}}>{!design?.hideArtwork&&(design?.artwork?<CampaignArtwork uploaded={design.artwork}/>:sample?<TemplateArtwork campaign={sample}/>:null)}<div className="reward-story-copy"><p className="reward-kicker">{mode==="review"?"Private client review":page?.customer_page.type||"Customer campaign"}</p>
  {page&&<><h1 className="reward-brand-title">{page.customer_page.title}</h1>{!design?.hideBrandLabel&&<p>{page.name}{page.revision?" · Revision "+page.revision:""}</p>}<p className="my-4">{page.customer_page.copy}</p></>}
  </div></div><div className="reward-play">{sampleDemo&&<p className="reward-kicker">Sample · no live entry</p>}<h2 className="reward-game-title">{mode==="review"?"Review this campaign":headline}</h2>
  {mode==="customer"&&!done&&steps&&<ol className="reward-steps">{steps.map((t,i)=><li key={t}><span>{i+1}</span>{t}</li>)}</ol>}
  {error&&<p role="alert">{error}</p>}
  {mode==="customer"&&design?.type==="Spin wheel"&&<PrizeWheel prizes={design.options||[]} rotation={rotation} spinning={spinning} winner={winner}/>}
  {mode==="customer"&&design?.type==="Mystery box"&&<div className="reward-box" data-open={boxOpen}><div className="reward-box-object" aria-hidden="true"><div className="reward-box-lid"/></div><p>{boxOpen?"Reward revealed":"Sealed mystery box"}</p></div>}
  {done&&mode==="customer"&&winCode?<div role="status" className="reward-win"><p className="reward-win-kicker">You won</p><p className="reward-win-prize">{winCode.reward}</p><button type="button" className="reward-win-code" onClick={()=>{void navigator.clipboard?.writeText(winCode.code);setCopiedCode(true)}} aria-label="Copy claim code">{winCode.code}<small>{copiedCode?"Copied":"Tap to copy"}</small></button>{design?.days&&<p className="reward-win-meta">Valid until {inDays(Number(design.days)).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"})}. Screenshot this screen to keep your code.</p>}</div>:done&&<p role="status" className="reward-receipt">{done}</p>}
  {done&&mode==="customer"&&design?.redeemNote&&!refLink&&<p className="reward-receipt">{design.redeemNote}</p>}
  {done&&mode==="customer"&&!refLink&&typeof navigator!=="undefined"&&<button type="button" className="reward-share" onClick={()=>{const url=window.location.origin+window.location.pathname;const text=(design?.title||"")+" from "+(page?.name||"");if(navigator.share)void navigator.share({title:text,url}).catch(()=>undefined);else window.open("https://wa.me/?text="+encodeURIComponent(text+" "+url),"_blank")}}>Tell a friend about this</button>}
  {done&&mode==="customer"&&design?.whatsapp&&winCode&&<a className={button} target="_blank" rel="noopener" href={"https://wa.me/"+design.whatsapp+"?text="+encodeURIComponent("Hi "+(page?.name||"")+", I just won "+winCode.reward+" in your "+(design.title||"")+" campaign. My claim code is "+winCode.code+".")}>Claim on WhatsApp</a>}
  {refLink&&<div className="reward-receipt"><input readOnly value={refLink} className={field} onFocus={e=>e.currentTarget.select()}/><a className={button} target="_blank" rel="noopener" href={"https://wa.me/?text="+encodeURIComponent((design?.title||"")+" "+refLink)}>Share on WhatsApp</a><button type="button" className={button} onClick={()=>void navigator.clipboard?.writeText(refLink)}>Copy link</button></div>}
  {mode==="customer"&&!done&&design?.eligibility&&design.eligibility!=="everyone"&&<p className="text-sm">{design.eligibility==="new"?"For new customers only.":"For returning customers only."}</p>}
  {page&&!done&&<form onSubmit={async e=>{
   e.preventDefault();const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
   const data=new FormData(e.currentTarget);
   setBusy(true);setError("");
   try{
    const choice=Number(data.get("choice"));
    const demoReward=design?.options?.length?design.options[["Quiz","Reward menu"].includes(design.type)?choice:Math.floor(Math.random()*design.options.length)]:"Sample perk";
    const result:{code?:string;reward?:string;state?:string}=sampleDemo?(design?.type==="Waitlist"?{state:"joined"}:design?.type==="Event"?{state:"registered"}:design && ["Referral","Loyalty"].includes(design.type)?{state:"pending"}:{code:"DEMO-ONLY",reward:demoReward}):await request<{code?:string;reward?:string;state?:string}>(route,mode==="review"?{decision:submitter?.value,note:data.get("note")}:{email:data.get("email")||"",name:data.get("name")||"",phone:data.get("phone")||"",company:data.get("company")||"",ref,answers:Object.fromEntries((design?.fields||[]).map((f,i)=>[f,String(data.get("q"+i)||"")])),order:data.get("order"),total:data.get("total"),feedback:data.get("feedback"),choice:data.has("choice")?Number(data.get("choice")):undefined});
    if(mode==="customer"&&result.code){
      const delay=matchMedia("(prefers-reduced-motion: reduce)").matches?0:1200;
      if(design?.type==="Spin wheel"&&design.options?.length){
        const index=design.options.indexOf(result.reward||"");
        if(index>=0){setSpinning(true);setRotation(1800-(index+.5)*360/design.options.length);
         if(delay)await new Promise(resolve=>setTimeout(resolve,delay));setWinner(index);setSpinning(false);}
      }else if(design?.type==="Mystery box"){setBoxOpen(true);if(delay)await new Promise(resolve=>setTimeout(resolve,700))}
    }
    if(result.code&&!sampleDemo)setWinCode({code:result.code,reward:result.reward||""});
    const refCode=(result as {refCode?:string}).refCode;
    if(refCode)setRefLink(window.location.origin+window.location.pathname+"?ref="+refCode);
    setDone(mode==="customer"?refCode?"You’re in. Share your personal link below. Every friend who buys through it earns you: "+(design?.reward||"a reward")+".":ref&&result.state==="pending"?"Thank you! We’ve noted who referred you. Your friend gets their reward once your purchase is confirmed.":result.code?"Your reward: "+result.reward+". Claim code: "+result.code:result.state==="pending"?"Submitted for verification.":result.state==="joined"?"You’re on the launch list.":"You’re registered.":submitter?.value==="approve"?"Approval recorded.":"Changes requested.");
   }catch(e){setError(message(e))}finally{setBusy(false)}
  }}>
   {mode==="review"?<><label>Feedback<textarea name="note" maxLength={2000} className={field}/></label><button disabled={busy} value="approve" className={button}>Approve this version</button><button disabled={busy} value="changes" className={button}>Request changes</button></>:<>{["Quiz","Reward menu"].includes(page.customer_page.type)&&<label>{page.customer_page.question||"Choose a reward"}<select className={field} name="choice" required><option value="">Select an option</option>{(page.customer_page.type==="Quiz"?page.customer_page.answers:page.customer_page.options)?.map((x,i)=><option key={i} value={i}>{x}</option>)}</select></label>}
    {["Referral","Loyalty"].includes(page.customer_page.type)&&<label>Order reference<input name="order" required className={field}/></label>}
    {page.customer_page.type==="Referral"&&<label>Paid order amount<input name="total" type="number" min="1" required className={field}/></label>}
    {page.customer_page.type==="Feedback"&&<label>Private feedback<textarea name="feedback" required maxLength={1000} className={field}/></label>}
    {design?.collect?.includes("name")&&<label>Full name<input className={field} name="name" required maxLength={120} autoComplete="name"/></label>}
    {design?.collect?.includes("phone")&&<label>Phone / WhatsApp number<input className={field} name="phone" type="tel" inputMode="tel" required={!!design.phoneRequired} maxLength={20} autoComplete="tel" placeholder="0803 123 4567"/></label>}
    {design?.collect?.includes("company")&&<label>Business name<input className={field} name="company" maxLength={160} autoComplete="organization"/></label>}
    {(design?.fields||[]).map((f,i)=><label key={i}>{f}<input className={field} name={"q"+i} required maxLength={300}/></label>)}
    <label>Email{design?.collect?.includes("phone")?" (optional)":""}<input className={field} name="email" type="email" required={!design?.collect?.includes("phone")} maxLength={254} defaultValue={sampleDemo?"reader@example.com":undefined}/></label><button disabled={busy} className={button}>{({"Waitlist":"Join waitlist","Event":"RSVP","Spin wheel":"Spin","Mystery box":"Open box","Quiz":"See my reward","Referral":"Submit order","Loyalty":"Request a stamp","Feedback":"Send feedback","Advocates":ref?"Claim my spot":"Get my referral link"} as Record<string,string>)[page.customer_page.type]||"Claim reward"}</button></>}
  </form>}
 </div></div></section>{mode==="customer"&&<footer className="reward-footer"><p>Your details go only to {page?.name||"this business"} and are never sold.</p><a href="https://blizsocials.com/discover?ref=rewards" target="_blank" rel="noopener">Campaign by <b>Blizsocials</b>. Want one for your brand?</a></footer>}</main>;
}


