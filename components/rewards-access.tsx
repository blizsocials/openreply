"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {CampaignArtwork,PrizeWheel,TemplateArtwork,samples} from "./rewards-design";
import {TypographyEditor,defaultsFor,pageAppearance,pageLayout,pageTypography,type CampaignDesign} from "./rewards-typography";
import "./rewards-design.css";
import { RewardsStage, type StagePage } from "./rewards-stage";

type Campaign = {id:string;client_id:string;title:string;revision:number;state:string;client_note:string|null;public_key:string|null};
const types=["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty","Advocates"];
type Entry={id:string;campaign_id:string;revision:number;email:string;state:string;proof:string|null;feedback:string|null;purchase_total:string;name?:string|null;phone?:string|null;company?:string|null;answers?:Record<string,string>|null;reward?:string|null;ref_code?:string|null;referred_by?:string|null;created_at?:string};
type Stats={totals:Record<string,number>;days:{day:string;views:number;entries:number}[];prizes:{reward:string;n:number}[];advocates:{name:string|null;contact:string;sales:number}[]};
const rarity:Record<string,number>={common:50,uncommon:25,rare:10,"very rare":3};
function prizeLines(text:string){const rows=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>l.split("|").map(x=>x.trim()));const odds=rows.some(r=>r[1]);return{options:rows.map(r=>r[0]),weights:rows.map(r=>odds?(rarity[(r[1]||"common").toLowerCase()]||Math.max(1,Math.min(1000,Math.round(Number(r[1])||50)))):1),stock:rows.map(r=>r[2]&&/^\d+$/.test(r[2])?Number(r[2]):null)}}
const who=(e:Entry)=>[e.name,e.phone?"+"+e.phone:"",e.email].filter(Boolean).join(" · ");
type Portfolio = {clients:{id:string;name:string;instagram_account_id?:string|null}[];campaigns:Campaign[];entries:Entry[];accounts?:{id:string;username:string;name:string|null}[];aiReady?:boolean};
type Suggestion={type:string;title:string;copy:string;reward?:string;prizes?:{name:string;rarity:string;stock:number|null}[];question?:string;answers?:string[];fields?:string[];perPerson?:number;days?:number;redeemNote?:string;why?:string};
const LOOKS:[string,string,string][]=[["showcase","Showcase","stage lights, metal and marquee bulbs"],["velvet","Velvet","leather, cream and gold inlay"],["pop","Pop","cream, bold numbers, bright button"],["neon","Neon","glass, glow and gradients"],["editorial","Editorial","gallery ticket, serif type"],["reveal","Reveal","opening gift box with coupons"],["classic","Classic","simple and clean"],["premium","Premium","full art-directed page"]];
const PREMIUM=["chest","gala","movewheel","service","pass","saas","cinema","gift","eventhero","ambassador","ugc"];
const lookOf=(x:{skin?:string}|object)=>{const k="skin" in x&&typeof x.skin==="string"?x.skin:"showcase";return PREMIUM.includes(k)?"premium":k};
const PREMIUM_NAMES:[string,string][]=[["chest","Mystery chest"],["gala","Gala tickets"],["movewheel","Game-show wheel"],["service","Service wheel"],["pass","Phone pass"],["saas","Product waitlist"],["cinema","Ticket picker"],["gift","Gift offer"],["eventhero","Event booking"],["ambassador","Ambassador sign-up"],["ugc","UGC creator call"]];
const SLOT_HELP:Record<string,string>={chest:"Campaign artwork replaces the chest.",gala:"Campaign artwork, image 2 and image 3 are the three ticket photos.",movewheel:"Campaign artwork replaces the boxes, image 2 the van.",service:"The wheel icons are built in.",pass:"Campaign artwork replaces the backpack.",saas:"Campaign artwork replaces the laptop and phone.",cinema:"Campaign artwork, image 2 and image 3 are the three ticket photos.",gift:"Campaign artwork replaces the gift box, image 2 the coupon.",eventhero:"Campaign artwork is the full background photo.",ambassador:"No photos needed; the gold seal uses the brand initial, or your logo.",ugc:"Campaign artwork, image 2 and image 3 fill the three video tiles."};
const DESIGN_GUIDE:Record<string,string>={chest:"Mystery chest: the headline shows in big letters, the description under it, and the first three prizes as cards with their rarity. The timer counts down to midnight.",gala:"Gala tickets: the badge is the small line on top, the headline splits over two lines, the description is the date and venue line. Add up to three tickets below.",movewheel:"Game-show wheel: badge top right, headline and description at the top, prizes on the wheel (up to 8 read best). Extra questions become the boxes under the wheel.",service:"Service wheel: headline in script, prizes on the wheel. Prize names with SEO, ads, brand, website, design, PR, content or UGC get matching gold icons.",pass:"Phone pass: the longest word in the headline gets the pink highlight. Benefit ticks and badge text show on the left; one extra question shows in the form.",saas:"Product waitlist: the second half of the headline turns italic orange. Feature points and questions are set below.",cinema:"Ticket picker: badge is the date (for example Fri 24). Each ticket line is Name | details | price.",gift:"Gift offer: the reward is printed on the coupon (first word big). Badge is the pill at the top.",eventhero:"Event booking: campaign artwork is the full background photo. Tickets show in the Ticket type dropdown; extra questions become form boxes.",ambassador:"Ambassador sign-up: use the Advocates campaign type. The badge is the small line on top, the headline splits over two lines, perks are the three boxes, and tiers unlock as ambassadors bring sign-ups. Each person who joins gets their own tracking link and page automatically.",ugc:"UGC creator call: the badge word is highlighted in the headline (for example the product name). Points label the three video tiles, and the facts are the four boxes: pay, deadline, videos and spots."};
const SWATCHES=["#6b1424","#3b1d2a","#2a1b8a","#0f1f4a","#1239a8","#4a2410","#1b3428","#151311","#ff6a1a","#f4efe6"];
const rgb=(h:string)=>[1,3,5].map(i=>parseInt((/^#[0-9a-f]{6}$/i.test(h)?h:"#000000").slice(i,i+2),16));
const swatchOf=(h:string)=>{const c=rgb(h);return SWATCHES.reduce((best,sw)=>{const a=rgb(sw),b=rgb(best);const d=(x:number[])=>x.reduce((t,v,i)=>t+(v-c[i])**2,0);return d(a)<d(b)?sw:best},SWATCHES[0])};
const goals=[["Get leads","Collect names and WhatsApp numbers"],["Drive sales","Turn browsers into buyers"],["Bring customers back","Repeat purchases and loyalty"],["Get referrals","Customers bring customers"],["Launch buzz","Build a waitlist before launch"],["Fill an event","RSVPs and check-ins"]];
type CampaignPage = {name:string;revision?:number;customer_page:CampaignDesign & {title:string;copy:string;type:string;question?:string;options?:string[];answers?:string[];reward?:string|number;days?:number;collect?:string[];fields?:string[];phoneRequired?:boolean;eligibility?:string;redeem?:string;redeemNote?:string;perPerson?:number;whatsapp?:string;color?:string;accent?:string;gradientEnd?:string;sampleId?:string;artwork?:string}};
type Mode = {mode:"staff"} | {mode:"review"|"customer";linkKey:string};
const api="/api/rewards";
const inDays=(n:number)=>new Date(Date.now()+n*86400000);
const card="rounded-2xl border bg-white p-6";
const field="mb-4 mt-1 block w-full rounded-lg border p-3";
const button="my-2 mr-2 rounded-lg bg-amber-300 px-4 py-3 font-semibold text-black disabled:opacity-50";

async function request<T>(path:string, data?:Record<string,unknown>):Promise<T> {
  const response=await fetch(api+path,data===undefined?{cache:"no-store"}:{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),
  });
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||"The request could not be completed.");
  return result;
}
function readableInk(hex?:string){if(!hex)return "#fff";const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>151?"#18120d":"#fff"}
const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong.";

export default function RewardsAccess(props:Mode){
 return <><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Allura&family=Anton&family=Archivo+Black&family=Arvo&family=Bebas+Neue&family=Bevan&family=Bitter&family=Bodoni+Moda&family=Bricolage+Grotesque&family=Caveat&family=Cormorant+Garamond&family=DM+Sans&family=DM+Serif+Display&family=Dancing+Script&family=Fira+Code&family=IBM+Plex+Mono&family=Instrument+Serif&family=Inter&family=JetBrains+Mono&family=Libre+Baskerville&family=Lora&family=Manrope&family=Montserrat&family=Nunito+Sans&family=Oswald&family=Outfit&family=Pacifico&family=Playfair+Display&family=Poppins&family=Roboto+Mono&family=Roboto+Slab&family=Sacramento&family=Space+Grotesk&family=Space+Mono&family=Work+Sans&family=Zilla+Slab&display=swap" />{props.mode==="staff"?<Staff/>:<div key={props.linkKey}><External mode={props.mode} linkKey={props.linkKey}/></div>}</>;
}
function Staff(){
 const [portfolio,setPortfolio]=useState<Portfolio|null>(null);
 const [selected,setSelected]=useState("");
 const [kind,setKind]=useState("Waitlist");
 const [selectedSample,setSelectedSample]=useState<typeof samples[number]|null>(null);
 const [look,setLook]=useState<CampaignDesign>({});
 const [skin,setSkin]=useState("showcase");
 const [sampleType,setSampleType]=useState("");const [sampleLook,setSampleLook]=useState("");const [more,setMore]=useState(false);const [swatch,setSwatch]=useState("");const [addingClient,setAddingClient]=useState(false);
 const gallery=[...samples,...(sampleLook==="classic"?samples.filter(x=>!("preview" in x)).map(x=>({...x,id:x.id+"-classic",skin:"classic"})):[])] as typeof samples;
 const [view,setView]=useState("Campaigns");
 const [showQa,setShowQa]=useState(false);
 const [sampleDemo,setSampleDemo]=useState<typeof samples[number]|null>(null);
 const [campaignId,setCampaignId]=useState("");
 const [query,setQuery]=useState("");
 const searchable=(value:string)=>value.toLowerCase().includes(query.trim().toLowerCase());
 const qaCampaign=(title:string)=>/^QA(?: |$)/.test(title);
 const visible=(portfolio?.campaigns||[]).filter(c=>(showQa||!qaCampaign(c.title))&&(!selected||c.client_id===selected)&&searchable(c.title+" "+(portfolio?.clients.find(client=>client.id===c.client_id)?.name||"")));
 const picked=visible.find(c=>c.id===campaignId);
 const currentEntries=(portfolio?.entries||[]).filter(e=>e.campaign_id===picked?.id);
 const [colour,setColour]=useState("#252044");
 const [accent,setAccent]=useState("#ffd701");
 const [gradient,setGradient]=useState("");
 const [artwork,setArtwork]=useState("");
 const [artReading,setArtReading]=useState(false);
 const [error,setError]=useState("");
 function uploadArtwork(file:File|undefined){
  if(!file)return;
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>500000){setError("Choose a PNG, JPG or WebP under 500 KB.");return}
  setError("");setArtReading(true);
  const reader=new FileReader();
  reader.onload=()=>{setArtwork(String(reader.result));setArtReading(false)};
  reader.onerror=()=>{setError("Artwork could not be read.");setArtReading(false)};
  reader.readAsDataURL(file);
 }
 const [issued,setIssued]=useState("");
 const [stats,setStats]=useState<Stats|null>(null);
 const [goal,setGoal]=useState("Get leads");
 const [idea,setIdea]=useState<Suggestion|null>(null);
 const [formKey,setFormKey]=useState(0);
 const [coupon,setCoupon]=useState<{code:string;result:Record<string,unknown>}|null>(null);
 useEffect(()=>{void Promise.resolve().then(()=>setStats(null));if(view==="Report"&&campaignId)void request<Stats>("/staff/"+campaignId+"/stats").then(setStats).catch(e=>setError(message(e)))},[view,campaignId]);
 const [brandName,setBrandName]=useState("");const [badge,setBadge]=useState("");const [logo,setLogo]=useState("");const [art2,setArt2]=useState("");const [art3,setArt3]=useState("");
 function readImage(file:File|undefined,max:number,done:(v:string)=>void){if(!file)return;if(!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(file.type)||file.size>max){setError(`Choose a PNG, JPG, WebP${max<300000?" or SVG":""} under ${Math.round(max/1000)} KB.`);return}const r=new FileReader();r.onload=()=>done(String(r.result));r.readAsDataURL(file)}
 function applySample(sample:typeof samples[number]){const raw="skin" in sample&&typeof sample.skin==="string"?sample.skin:"showcase";setSelectedSample(sample);setSkin(raw);setKind(sample.type);setLook(defaultsFor(sample.id.replace(/-classic$/,"")));setColour(sample.color);setAccent(sample.accent);setGradient(sample.gradientEnd);setArtwork("");setArt2("");setArt3("");setLogo("");setBrandName("");setBadge("badge" in sample&&typeof sample.badge==="string"?sample.badge:"");setView("Setup")}
 const [busy,setBusy]=useState(false);
 const [review,setReview]=useState<{campaignId:string;path:string}|null>(null);
 const refresh=()=>request<Portfolio>("/staff").then(setPortfolio);
 useEffect(()=>{
  const id=new URLSearchParams(window.location.search).get("campaign");
  if(id)void Promise.resolve().then(()=>{setCampaignId(id);setShowQa(true);setView("Customer page")});
 },[]);
 useEffect(()=>{void request<Portfolio>("/staff").then(setPortfolio).catch(e=>setError(message(e)))},[]);
 async function run(work:()=>Promise<void>){
  setBusy(true);setError("");
  try{await work();await refresh()}catch(e){setError(message(e))}finally{setBusy(false)}
 }
 const lines=(data:FormData,k:string)=>String(data.get(k)||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const draftPayload=(data:FormData)=>({clientId:data.get("clientId"),title:data.get("title"),copy:data.get("copy"),...look,color:colour,accent,gradientEnd:gradient,artwork,art2,art3,logo,brandName,badge,tiers:String(data.get("tiers")||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean),sampleId:selectedSample?.id.replace(/-classic$/,""),skin,type:kind,reward:data.get("reward"),days:data.get("days")||30,stamps:data.get("stamps")||5,minimum:data.get("minimum")||0,question:data.get("question"),...prizeLines(String(data.get("options")||"")),collect:data.getAll("collect"),phoneRequired:data.get("phoneRequired")==="on",fields:String(data.get("fields")||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean),perPerson:Number(data.get("perPerson")||1),eligibility:data.get("eligibility"),redeem:data.get("redeem"),redeemNote:data.get("redeemNote"),whatsapp:data.get("whatsapp")||"",countries:String(data.get("countries")||"").split(/[ ,]+/).filter(Boolean),answers:String(data.get("answers")||"").split(/\r?\n/ ).filter(Boolean),points:lines(data,"points"),faq:lines(data,"faq"),facts:lines(data,"facts"),target:data.get("target")||""});
 const formRef=useRef<HTMLFormElement>(null);
 const [prev,setPrev]=useState<StagePage|null>(null);
 const [showPrev,setShowPrev]=useState(false);
 const refreshPreview=useCallback(()=>{const form=formRef.current;if(!form)return;const p=draftPayload(new FormData(form)) as Record<string,unknown>;const client=portfolio?.clients.find(c=>c.id===p.clientId);
  setPrev({name:String(p.brandName||client?.name||selectedSample?.brand||"Your brand"),customer_page:{...p,title:String(p.title||"Your headline"),copy:String(p.copy||"A short line about the offer."),reward:p.reward?String(p.reward):undefined,tiers:(p.tiers as string[]).join("\n"),points:(p.points as string[]).join("\n")||undefined,faq:(p.faq as string[]).join("\n")||undefined,facts:(p.facts as string[]).join("\n")||undefined} as unknown as StagePage["customer_page"]});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[portfolio,selectedSample,look,colour,accent,gradient,artwork,art2,art3,logo,brandName,badge,skin,kind]);
 useEffect(()=>{if(view!=="Setup")return;const t=requestAnimationFrame(refreshPreview);return()=>cancelAnimationFrame(t)},[view,refreshPreview,formKey]);
 const previewSubmit=async()=>{await new Promise(r=>setTimeout(r,300));const o=(prev?.customer_page.options||[]) as string[];return ["Spin wheel","Mystery box","Reward menu","Quiz","Offer"].includes(kind)?{code:"PREVIEW1",reward:kind==="Offer"?String(prev?.customer_page.reward||"Your reward"):o[0]||"Your prize"}:{state:kind==="Event"?"registered":"joined"}};
 return <div className="mx-auto grid max-w-6xl gap-5">
  <header className="reward-hero"><p className="reward-kicker">Blizsocials Automations / Rewards</p><h1>Rewards Studio</h1><p>Create a campaign, preview the customer page and test the reward.</p><div className="reward-hero-meta"><span>{samples.length} templates</span><span>Staff test workspace</span><a href="/rewards">Back to Rewards Studio</a></div></header>
  <nav aria-label="Rewards views" className="flex flex-wrap gap-2">{["Campaigns","Setup","Customer page","Up next","Activity","Report","Links","Verify coupon"].map(tab=><button key={tab} type="button" aria-pressed={view===tab} className={view===tab?"rounded-xl bg-[#ffd701] px-4 py-3 font-semibold text-black":"rounded-xl border border-border bg-white px-4 py-3"} onClick={()=>{if(view==="Campaigns"&&tab!=="Campaigns"){setSelected("");setQuery("")}setView(tab);setSampleDemo(null);setError("")}}>{tab}</button>)}</nav>
  {error&&<p role="alert">{error}</p>}
  {portfolio&&<>{view==="Campaigns"&&<><section aria-labelledby="rewards-library" className="rt-lib">
    <div className="rt-head"><div><h2 className="rt-title" id="rewards-library">Templates</h2><p className="rt-sub">Hand-picked designs for client campaigns. Try one, or make it theirs.</p></div></div>
    <div className="rt-chips" role="tablist">{["Featured",...types].map(t=><button key={t} type="button" role="tab" aria-selected={(t==="Featured"&&!sampleType)||sampleType===t} className="rt-chip" onClick={()=>{setSampleType(t==="Featured"?"":t);if(t!=="Featured")setMore(true)}}>{t}</button>)}</div>
    {!more&&<div className="rt-bento">{samples.filter(x=>"featured" in x&&x.featured).slice(0,5).map((sample,i)=><TemplateCard key={sample.id} sample={sample} big={i===0} onTry={()=>{setSampleDemo(sample);setView("Customer page")}} onUse={()=>applySample(sample)}/>)}</div>}
    {!more?<button type="button" className="rt-more" onClick={()=>setMore(true)}>More styles<i>{samples.length} in all</i></button>:
    <div className="rt-cat"><aside className="rt-rail">
     <p className="rt-grp">Campaign</p><button type="button" className="rt-opt" aria-pressed={!sampleType} onClick={()=>setSampleType("")}>All<span>{samples.length}</span></button>{types.map(t=>{const n=samples.filter(x=>x.type===t).length;return n?<button key={t} type="button" className="rt-opt" aria-pressed={sampleType===t} onClick={()=>setSampleType(t)}>{t}<span>{n}</span></button>:null})}
     <p className="rt-grp">Look</p><button type="button" className="rt-opt" aria-pressed={!sampleLook} onClick={()=>setSampleLook("")}>All looks</button>{LOOKS.map(([v,l])=><button key={v} type="button" className="rt-opt" aria-pressed={sampleLook===v} onClick={()=>setSampleLook(v)}>{l}</button>)}
     <p className="rt-grp">Colour</p><div className="rt-sw"><button type="button" aria-label="All colours" aria-pressed={!swatch} className="rt-swb rt-all" onClick={()=>setSwatch("")}/>{SWATCHES.map(c=><button key={c} type="button" aria-label={"Colour "+c} aria-pressed={swatch===c} className="rt-swb" style={{background:c}} onClick={()=>setSwatch(c)}/>)}</div>
     <button type="button" className="rt-opt rt-back" onClick={()=>{setMore(false);setSampleType("");setSampleLook("");setSwatch("")}}>Back to featured</button>
    </aside><div><div className="rt-bar"><h3>{sampleType||"All templates"}</h3><span>{gallery.filter(sample=>(!sampleType||sample.type===sampleType)&&(!sampleLook||lookOf(sample)===sampleLook)&&(!swatch||swatchOf(sample.color)===swatch)).length} templates</span></div>
     <div className="rt-grid">{gallery.filter(sample=>(!sampleType||sample.type===sampleType)&&(!sampleLook||lookOf(sample)===sampleLook)&&(!swatch||swatchOf(sample.color)===swatch)).map(sample=><TemplateCard key={sample.id} sample={sample} onTry={()=>{setSampleDemo(sample);setView("Customer page")}} onUse={()=>applySample(sample)}/>)}</div></div></div>}
  </section><button type="button" className={button} onClick={()=>{setSelectedSample(null);setKind("Waitlist");setLook({});setArtwork("");setView("Setup")}}>New campaign</button>
  </>}{view==="Setup"&&<section className={card+" grid gap-4"}><div><p className="reward-kicker">Step 1</p><h2 className="reward-heading text-3xl">What should this campaign achieve?</h2></div>
   <div className="grid gap-2 sm:grid-cols-3">{goals.map(([g,d])=><button key={g} type="button" aria-pressed={goal===g} onClick={()=>setGoal(g)} className={"rounded-xl border p-4 text-left "+(goal===g?"border-black bg-[#ffd701] text-black":"border-border bg-white")}><strong>{g}</strong><p className="text-sm">{d}</p></button>)}</div>
   <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{const s=await request<Suggestion>("/staff/suggest",{brief:data.get("brief"),goal,client:portfolio.clients.find(c=>c.id===data.get("forClient"))?.name});setIdea(s);setKind(s.type&&types.includes(s.type)?s.type:"Offer");setSelectedSample(null);setFormKey(k=>k+1)})}} className="grid gap-2 rounded-xl bg-[#f6f3ea] p-4 text-black"><p className="reward-kicker">Step 2 · Let AI build it</p><label>In one or two sentences, describe the business and the offer<textarea name="brief" required maxLength={600} className={field} placeholder="Ada's Kitchen sells small chops in Lekki. Weekend orders are slow; she can give free drinks and up to 10% off."/></label><label>For client<select name="forClient" className={field}><option value="">Any</option>{portfolio.clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button disabled={busy||portfolio.aiReady===false} className={button}>{busy?"Designing…":"Design my campaign"}</button>{portfolio.aiReady===false&&<p className="text-sm">Add GEMINI_API_KEY in Vercel to switch this on.</p>}{idea?.why&&<p className="text-sm"><b>Why this works:</b> {idea.why}</p>}</form>
   <details className="rounded-xl border p-4"><summary className="font-semibold">Add a client for Rewards</summary><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{await request("/staff/client",{name:data.get("name"),instagramAccountId:data.get("account")});(e.target as HTMLFormElement).reset()})}}><label>Client name<input name="name" required maxLength={160} className={field}/></label><label>Their Instagram account in Automations (leads go to their Contacts)<select name="account" className={field}><option value="">Not linked</option>{(portfolio.accounts||[]).map(a=><option key={a.id} value={a.id}>@{a.username}</option>)}</select></label><button disabled={busy} className={button}>Add client</button></form></details>
  <form ref={formRef} onInput={()=>requestAnimationFrame(refreshPreview)} onChange={()=>requestAnimationFrame(refreshPreview)} key={(selectedSample?.id||"blank")+formKey} className="rs-setup" onSubmit={event=>{
   event.preventDefault();const data=new FormData(event.currentTarget);
   void run(async()=>{const created=await request<{campaignId:string}>("/staff/draft",draftPayload(data));setCampaignId(created.campaignId);setView("Customer page")});
  }}><div className="rs-fields">
   <label>Client<select name="clientId" required className={field}><option value="">Choose a client</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
   <label>Campaign type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
   <p className="reward-kicker">Step 3 · Check and adjust</p>
   {PREMIUM.includes(skin)&&<p className="rs-note">{DESIGN_GUIDE[skin]}</p>}
   {["pass","saas","ambassador","ugc"].includes(skin)&&<label>{skin==="pass"?"Benefit ticks under the headline, one per line (up to 3)":skin==="ambassador"?"The three perk boxes, one per line":skin==="ugc"?"Labels on the three video tiles, one per line":"Feature points under the sign-up box, one per line (up to 3)"}<textarea name="points" className={field} rows={3} defaultValue={selectedSample&&"points" in selectedSample?String(selectedSample.points):skin==="pass"?"Priority access before launch\nFounding price, kept for life\nEarly updates from the team":skin==="ambassador"?"Your own tracking link\nReward tiers to unlock\nFeatured on our page":skin==="ugc"?"Hook ideas\nUnboxing\nDay in my shop":"Sales\nInventory\nInvoices"}/></label>}
   {skin==="ugc"&&<label>Brief facts, one per line: <code>Label | value</code><textarea name="facts" className={field} rows={4} defaultValue={selectedSample&&"facts" in selectedSample?String(selectedSample.facts):"Pay per video | ₦25,000\nApply by | Fri 9 Jan\nVideos | 2 reels, 30 to 45s\nSpots | 8 creators"}/></label>}
   {skin==="saas"&&<label>Questions shown at the bottom, one per line (up to 3)<textarea name="faq" className={field} rows={3} defaultValue={"What does it do?\nWhen do you launch?\nIs it really free?"}/></label>}
   {skin==="ambassador"&&<><label>Tiers, one per line: <code>Name | how many sign-ups</code><textarea name="tiers" className={field} rows={3} defaultValue={selectedSample&&"tiers" in selectedSample?selectedSample.tiers:"Bronze | 5 sign-ups\nSilver | 20 sign-ups\nGold | 50 sign-ups"}/></label><label>Which campaign do ambassadors promote?<select name="target" className={field} defaultValue=""><option value="">This ambassador page itself</option>{portfolio.campaigns.filter(c=>c.public_key).map(c=><option key={c.id} value={c.public_key||""}>{c.title}</option>)}</select></label></>}
   {["gala","cinema","eventhero"].includes(skin)&&<label>Ticket options, one per line: <code>Name | details | price</code><textarea name="tiers" className={field} defaultValue={selectedSample&&"tiers" in selectedSample?selectedSample.tiers:undefined}/></label>}
   <label>Campaign title<input name="title" required maxLength={160} defaultValue={idea?.title??selectedSample?.title} className={field}/></label>
   <label>Customer description<textarea name="copy" required maxLength={700} defaultValue={idea?.copy??selectedSample?.benefit} className={field}/></label>
   {["Offer","Feedback","Referral","Loyalty","Advocates"].includes(kind)&&<label>{kind==="Advocates"?"Reward for the advocate per confirmed sale":"Reward"}<input name="reward" className={field} required maxLength={160} defaultValue={idea?.reward??(selectedSample && "reward" in selectedSample?String(selectedSample.reward):selectedSample?.benefit)}/></label>}
   {["Spin wheel","Mystery box","Reward menu","Quiz"].includes(kind)&&<label>Reward options, one per line. Add odds and stock like this: <code>Free delivery | rare | 20</code> (odds: common, uncommon, rare, very rare; stock is how many can be won, leave blank for no limit)<textarea name="options" className={field} required defaultValue={idea?.prizes?idea.prizes.map(p=>[p.name,p.rarity,p.stock??""].join(" | ")).join("\n"):selectedSample ? ("prizes" in selectedSample?(selectedSample.prizes??"").split("\n").map(line=>selectedSample.type==="Quiz"?line.split("|").at(-1)?.trim():line.trim()).join("\n"):"choices" in selectedSample?selectedSample.choices:"") : undefined}/></label>}
   {kind==="Quiz"&&<><label>Question<input name="question" className={field} required defaultValue={idea?.question??(selectedSample ? "question" in selectedSample ? selectedSample.question : "" : "")}/></label><label>Answers in reward order, one per line<textarea name="answers" className={field} required defaultValue={idea?.answers?.join("\n")??(selectedSample ? "prizes" in selectedSample ? (selectedSample.prizes??"").split("\n").map(line=>line.split("|")[0].trim()).join("\n") : "" : "")}/></label></>}
   {kind==="Referral"&&<label>Minimum paid order amount<input name="minimum" type="number" min="1" defaultValue={selectedSample && "min" in selectedSample?selectedSample.min:100} className={field} required/></label>}
   {kind==="Loyalty"&&<label>Stamps required<input name="stamps" type="number" min="2" max="30" defaultValue={selectedSample && "stamps" in selectedSample?selectedSample.stamps:5} className={field}/></label>}
   {!["Waitlist","Event"].includes(kind)&&<label>Reward expiry in days<input name="days" type="number" min="1" max="365" defaultValue={idea?.days??(selectedSample && "days" in selectedSample?selectedSample.days:30)} className={field}/></label>}
   <fieldset className="my-4 rounded-xl border p-4"><legend className="px-1 font-semibold">Customer details to collect</legend><p className="text-sm">Email is always optional when phone is collected. Phone numbers become WhatsApp-ready leads.</p>
    <div className="my-2 flex flex-wrap gap-4">{[["name","Full name"],["phone","Phone / WhatsApp"],["company","Business name"]].map(([v,l])=><label key={v} className="flex items-center gap-2"><input type="checkbox" name="collect" value={v} defaultChecked={selectedSample&&"collect" in selectedSample?(selectedSample.collect as string[]).includes(v):v!=="company"}/>{l}</label>)}<label className="flex items-center gap-2"><input type="checkbox" name="phoneRequired" defaultChecked/>Phone is required</label></div>
    <label>Extra questions, one per line (up to 4). End a question with (optional) to let customers skip it<textarea name="fields" className={field} defaultValue={idea?.fields?.join("\n")??(selectedSample&&"fields" in selectedSample?selectedSample.fields?.join("\n"):undefined)} placeholder={"Which area of Lagos are you in?\nHow did you hear about us?"}/></label>
    <div className="grid gap-3 sm:grid-cols-3"><label>Entries per person<input name="perPerson" type="number" min="1" max="20" defaultValue={idea?.perPerson??1} className={field}/></label>
    <label>Who can take part<select name="eligibility" className={field}><option value="everyone">Everyone</option><option value="new">New customers only</option><option value="returning">Returning customers only</option></select></label>
    <label>How prizes are redeemed<select name="redeem" className={field}><option value="online">Online (code at checkout)</option><option value="instore">In store (show the code)</option><option value="both">Both</option></select></label></div>
    <label>Client&apos;s WhatsApp number (winners get a button to claim on WhatsApp)<input name="whatsapp" type="tel" className={field} placeholder="0803 123 4567"/></label>
    <label>Only phone numbers from these country codes (optional, comma separated, e.g. 234)<input name="countries" className={field} placeholder="234"/></label>
    <label>Redemption instructions shown to the customer<input name="redeemNote" maxLength={240} defaultValue={idea?.redeemNote} className={field} placeholder="Show this code at our Ikeja store or send it to us on WhatsApp"/></label></fieldset>
   <label className="block">Look<select className={field} value={skin} onChange={e=>setSkin(e.target.value)}>{LOOKS.filter(([v])=>v!=="premium").map(([v,l,d])=><option key={v} value={v}>{l}: {d}</option>)}<optgroup label="Premium designs">{PREMIUM_NAMES.map(([v,l])=><option key={v} value={v}>Premium: {l}</option>)}</optgroup></select></label>
   <fieldset className="my-4 rounded-xl border p-4"><legend className="px-1 font-semibold">Brand and images (all optional)</legend>
    <div className="grid gap-3 sm:grid-cols-2"><label>Brand name shown on the page<input className={field} maxLength={60} value={brandName} onChange={e=>setBrandName(e.target.value)} placeholder="Leave empty to use the client name"/></label><label>Small badge text<input className={field} maxLength={30} value={badge} onChange={e=>setBadge(e.target.value)} placeholder="Moving season, Fri 24, Launching soon"/></label></div>
    <label>Logo (PNG, JPG, WebP or SVG under 200 KB)<input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={e=>readImage(e.target.files?.[0],200000,setLogo)}/></label>
    {logo&&<p className="flex items-center gap-3"><img src={logo} alt="Logo preview" className="h-10 w-auto rounded bg-neutral-200 p-1"/><button type="button" className="underline" onClick={()=>setLogo("")}>Remove logo</button></p>}
    {PREMIUM.includes(skin)&&<p className="text-sm">This design has image slots. {SLOT_HELP[skin]} Leave a slot empty to keep the design&apos;s own art.</p>}
    {PREMIUM.includes(skin)&&<div className="grid gap-3 sm:grid-cols-2"><label>Image 2<input className={field} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>readImage(e.target.files?.[0],500000,setArt2)}/></label><label>Image 3<input className={field} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>readImage(e.target.files?.[0],500000,setArt3)}/></label></div>}
    {(art2||art3)&&<button type="button" className="underline" onClick={()=>{setArt2("");setArt3("")}}>Remove images 2 and 3</button>}
   </fieldset>
   <div className="my-4 grid gap-3 sm:grid-cols-3"><label>Brand background<input className={field} type="color" value={colour} onChange={e=>setColour(e.target.value)}/></label><label>Button colour<input className={field} type="color" value={accent} onChange={e=>setAccent(e.target.value)}/></label><label>Gradient end colour<input className={field} type="color" value={gradient||colour} onChange={e=>setGradient(e.target.value)}/></label></div>
   <label>Campaign artwork (image 1)<input className={field} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadArtwork(e.target.files?.[0])}/></label>
   {artwork&&<div className="my-4 max-w-md overflow-hidden rounded-xl"><CampaignArtwork uploaded={artwork}/><button type="button" className={button} onClick={()=>setArtwork("")}>Remove uploaded artwork</button></div>}
   <TypographyEditor draft={{...look,intro:selectedSample?.intro,benefit:selectedSample?.benefit}} update={change=>setLook(previous=>({...previous,...change}))}/>
   </div>
   <aside className="rs-prev" data-open={showPrev} aria-label="Live preview of the customer page"><div className="rs-prev-head"><b>Live preview</b><span>Updates as you type</span><button type="button" className="rs-close" onClick={()=>setShowPrev(false)}>Done</button></div>{prev?<RewardsStage key={String(prev.customer_page.skin)+kind} page={prev} submit={previewSubmit} demo compact/>:<p className="p-4">Fill in the form to see the page.</p>}</aside>
   <div className="rs-bar"><button type="button" className="rs-pbtn" onClick={()=>{refreshPreview();setShowPrev(true)}}>See preview</button><button disabled={busy||artReading||!portfolio.clients.length} className={button+" rs-create"}>Create campaign draft</button></div>
  </form></section>}
  {view==="Links"&&<LinksView portfolio={portfolio}/>}
  {view==="Up next"&&<section className={card}><h2 className="reward-heading text-3xl">Up next</h2><p>Stamps, purchases, referred sales and event check-ins waiting for you, oldest first.</p>
   {issued&&<p role="status" className="my-3 rounded-lg bg-amber-100 p-3 text-black">{issued}</p>}
   {(()=>{const queue=portfolio.entries.filter(e=>["pending","registered"].includes(e.state)).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));return queue.length?queue.map(row=>{const c=portfolio.campaigns.find(x=>x.id===row.campaign_id);if(!c)return null;return <div key={row.id} className="mt-3 rounded-xl border border-border p-4"><p className="font-semibold">{c.title}</p><p>{who(row)||"Customer"}{row.proof?" · Order "+row.proof:""}{Number(row.purchase_total)?" · "+row.purchase_total:""}{row.referred_by?" · referred by "+row.referred_by:""}</p>
    <button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{const result=await request<{code?:string;advocate?:string}>("/staff/"+c.id+"/verify",{revision:c.revision,entryId:row.id});setIssued(result.code?"Send this claim code privately"+(result.advocate?" to "+result.advocate:"")+": "+result.code:"Done. "+(row.state==="registered"?"Checked in.":"Stamp recorded."))})}>{row.state==="registered"?"Check in":row.referred_by?"Confirm referred sale":"Approve"}</button></div>}):<p className="mt-4">You&apos;re all caught up. Nothing is waiting for approval.</p>})()}
  </section>}
  {view==="Verify coupon"&&<section className={card}><h2 className="reward-heading text-3xl">Verify a coupon</h2><p>Type the claim code the customer shows you. Check it first, then mark it used.</p>
   <form onSubmit={e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get("code")||"").trim();void run(async()=>{const result=await request<Record<string,unknown>>("/staff/coupon",{code});setCoupon({code,result})})}}><label>Claim code<input name="code" required autoComplete="off" className={field}/></label><button disabled={busy} className={button}>Check code</button></form>
   {coupon&&<div className={"mt-4 rounded-xl border-2 p-4 "+(coupon.result.status==="valid"?"border-green-600":"border-red-600")}><p className="text-xl font-bold">{coupon.result.status==="valid"?"Valid":coupon.result.status==="used"?"Already used":coupon.result.status==="redeemed"?"Redeemed":"Expired"}</p><p>{String(coupon.result.reward||"")}</p><p className="text-sm">{String(coupon.result.client||"")} · {String(coupon.result.campaign||"")}{coupon.result.customer?" · "+String(coupon.result.customer):""}</p>
    {coupon.result.status==="valid"&&<label>Sale amount in naira (optional, shows in the client&apos;s results)<input id="sale-amount" type="number" min="0" inputMode="numeric" className={field}/></label>}{coupon.result.status==="valid"&&<button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{await request("/staff/coupon/redeem",{code:coupon.code,amount:Number((document.getElementById("sale-amount") as HTMLInputElement|null)?.value||0)});setCoupon({code:coupon.code,result:{...coupon.result,status:"redeemed"}})})}>Mark as used</button>}</div>}
  </section>}
  {view==="Customer page"&&sampleDemo&&<External key={sampleDemo.id} mode="customer" linkKey="" sampleDemo={sampleDemo}/>}
  {!sampleDemo&&(view==="Campaigns"||view==="Customer page"||view==="Activity"||view==="Report")&&<section className={card}><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="reward-heading text-3xl">{view==="Campaigns"?"Client campaigns":view}</h2>{view==="Campaigns"&&<p className="text-sm text-muted">Only your real clients from the dashboard.</p>}</div>{view==="Campaigns"&&<button type="button" className={button} onClick={()=>setAddingClient(v=>!v)}>+ Add client</button>}</div>
  {view==="Campaigns"&&addingClient&&<form className="my-3 grid gap-2 rounded-xl border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{await request("/staff/client",{name:data.get("name"),instagramAccountId:data.get("account")});setAddingClient(false)})}}><label>Client name<input name="name" required maxLength={160} className={field}/></label><label>Their Instagram account (optional)<select name="account" className={field}><option value="">Not linked</option>{(portfolio.accounts||[]).map(a=><option key={a.id} value={a.id}>@{a.username}</option>)}</select></label><button disabled={busy} className={button}>Add client</button></form>}
  <label>Filter by client<select aria-label="Filter portfolio by client" className={field} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">All clients</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
  {view==="Campaigns"&&<label>Find a client or campaign<input className={field} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
  <label className="mb-4 flex items-center gap-2"><input type="checkbox" checked={showQa} onChange={e=>setShowQa(e.target.checked)}/> Show QA test campaigns</label>
  {view!=="Campaigns"&&<label>Campaign<select className={field} value={campaignId} onChange={e=>{setCampaignId(e.target.value);setIssued("")}}><option value="">Choose a campaign</option>{visible.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
  {!visible.length&&view!=="Campaigns"&&<p className="text-sm text-muted">Choose a template above or create a campaign to begin.</p>}
  {view==="Report"&&picked&&!stats&&<p>Loading results…</p>}
  {view==="Report"&&picked&&stats&&<div className="grid gap-4">
   <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">{[["Page views",stats.totals.views],["Entries",stats.totals.entries],["Leads with contact",stats.totals.leads],["Conversion",stats.totals.views?Math.round(stats.totals.entries/stats.totals.views*100)+"%":"–"],["Rewards given",stats.totals.rewards],["Redeemed",stats.totals.redeemed],["Waiting for you",stats.totals.waiting],["Referred sales",stats.totals.referred_sales],["Sales from this campaign","₦"+Number(stats.totals.revenue||0).toLocaleString("en-NG")]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-border p-4"><p className="text-sm">{label}</p><strong className="text-2xl">{value}</strong></div>)}</div>
   <div className="rounded-xl border border-border p-4"><p className="mb-3 font-semibold">Last 7 days</p><div className="flex h-40 items-end gap-2">{stats.days.map(d=>{const max=Math.max(1,...stats.days.map(x=>Math.max(x.views,x.entries)));return <div key={d.day} className="flex flex-1 flex-col items-center gap-1"><div className="flex w-full flex-1 items-end justify-center gap-1"><div title={d.views+" views"} className="w-1/3 rounded-t bg-[#252044]" style={{height:(d.views/max*100)+"%"}}/><div title={d.entries+" entries"} className="w-1/3 rounded-t bg-[#ffd701]" style={{height:(d.entries/max*100)+"%"}}/></div><span className="text-xs">{new Date(d.day+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short"})}</span></div>})}</div><p className="mt-2 text-xs">Dark bars are page views, yellow bars are entries.</p></div>
   {!!stats.prizes.length&&<div className="rounded-xl border border-border p-4"><p className="mb-2 font-semibold">Prizes given</p>{stats.prizes.map(p=><p key={p.reward}>{p.reward}: <b>{p.n}</b></p>)}</div>}
   {!!stats.advocates.length&&<div className="rounded-xl border border-border p-4"><p className="mb-2 font-semibold">Top advocates</p>{stats.advocates.map((a,i)=><p key={i}>{a.name||a.contact}: <b>{a.sales}</b> confirmed sales</p>)}</div>}
   <div className="flex flex-wrap gap-2"><a className={button} href={api+"/staff/"+picked.id+"/export"}>Download leads (CSV)</a>{picked.public_key&&<a className={button} target="_blank" href={"/rewards-poster/"+picked.public_key}>Printable QR poster</a>}</div>
  </div>}
  {view==="Campaigns"&&<div className="mt-5 grid gap-3 sm:grid-cols-2">
   {view==="Campaigns"&&!selected&&(portfolio.accounts||[]).filter(a=>!portfolio.clients.some(c=>c.instagram_account_id===a.id)).map(a=>{const nice=(a.name||a.username).split(/[|•\-–]/)[0].trim().slice(0,60)||a.username;return <div key={a.id} className="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-white p-5"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#ffd701] font-bold text-black">{nice[0]?.toUpperCase()}</span><div><strong>{nice}</strong><p className="text-sm">@{a.username} · not in Rewards yet</p></div><button type="button" disabled={busy} className="ml-auto rounded-full bg-black px-3 py-1 text-sm font-semibold text-white" onClick={()=>void run(async()=>{await request("/staff/client",{name:nice,instagramAccountId:a.id})})}>Add</button></div>})}
   {portfolio.clients.filter(client=>(!selected||client.id===selected)&&searchable(client.name)&&!visible.some(c=>c.client_id===client.id)).map(client=><div key={client.id} className="flex items-center gap-3 rounded-2xl border border-border bg-white p-5"><span className="grid h-10 w-10 place-items-center rounded-full bg-black font-bold text-white">{client.name[0]?.toUpperCase()}</span><div><strong>{client.name}</strong><p className="text-sm">No campaign yet</p></div><button type="button" className="ml-auto rounded-full bg-[#f3f0ea] px-3 py-1 text-sm font-semibold" onClick={()=>{setSelectedSample(null);setView("Setup")}}>Start one</button></div>)}
   {visible.map(c=><button key={c.id} type="button" className="rounded-2xl border border-border bg-white p-5 text-left" onClick={()=>{setCampaignId(c.id);setView("Customer page")}}><strong>{c.title}</strong><p>{portfolio.clients.find(client=>client.id===c.client_id)?.name} · Revision {c.revision} · {c.state.replaceAll("_"," ")}</p></button>)}
  </div>}
  {(view==="Customer page"||view==="Activity")&&(picked?[picked]:[]).map(c=><article key={c.id} className="mt-4 border-t pt-4">
    <h3 className="text-lg font-semibold">{c.title}</h3><p>Revision {c.revision} · {c.state.replaceAll("_"," ")}</p>{view==="Customer page"&&<DraftPreview key={c.id+":"+c.revision} id={c.id}/>}
    {c.client_note&&<p>Client feedback: {c.client_note}</p>}
    {view==="Customer page"&&["draft","in_review","changes_requested"].includes(c.state)&&<button disabled={busy} className={button} onClick={()=>void run(async()=>{
      const result=await request<{reviewPath:string}>("/staff/"+c.id+"/review",{revision:c.revision});
      setReview({campaignId:c.id,path:result.reviewPath});
    })}>Generate private review link</button>}
    {review?.campaignId===c.id&&c.state==="in_review"&&<label>Private review link<input readOnly value={new URL(review.path,window.location.origin).href} className={field} onFocus={e=>e.currentTarget.select()}/></label>}
    {view==="Customer page"&&c.state==="approved"&&<button disabled={busy} className={button} onClick={()=>void run(async()=>{await request("/staff/"+c.id+"/publish",{revision:c.revision})})}>Publish approved campaign</button>}
    {view==="Customer page"&&c.public_key&&<a className={button} href={"/rewards-campaign/"+c.public_key}>Open customer page</a>}
    {issued&&<p role="status">{issued}</p>}
    {view==="Activity"&&<details open><summary>Activity and redemption</summary>
    {portfolio.entries.filter(entry=>entry.campaign_id===c.id).map(row=><div className="mt-3 border-t pt-3" key={row.id}><p><b>{who(row)||"Customer"}</b> · {row.state}{row.reward?" · "+row.reward:""}</p>{row.company&&<p>{row.company}</p>}{row.answers&&Object.entries(row.answers).map(([q,a])=><p key={q} className="text-sm">{q}: {a}</p>)}{row.ref_code&&<p className="text-sm">Advocate link: {new URL("/rewards-campaign/"+c.public_key+"?ref="+row.ref_code,window.location.origin).href}</p>}{row.referred_by&&<p className="text-sm">Referred by code {row.referred_by}</p>}{row.proof&&<p>Order {row.proof} · {row.purchase_total}</p>}{row.feedback&&<p>{row.feedback}</p>}
    {["pending","registered"].includes(row.state)&&<button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{const result=await request<{code?:string}>("/staff/"+c.id+"/verify",{revision:c.revision,entryId:row.id});setIssued(result.code?"Send this claim code privately"+((result as {advocate?:string}).advocate?" to "+(result as {advocate?:string}).advocate:"")+": "+result.code:"Activity verified.")})}>{row.state==="registered"?"Check in":row.referred_by?"Confirm referred sale":"Verify purchase"}</button>}</div>)}
    <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{await request("/staff/"+c.id+"/redeem",{revision:c.revision,code:data.get("code")});setIssued("Reward redeemed.")})}}><label>Claim code<input required name="code" className={field}/></label><button disabled={busy} className={button}>Redeem code</button></form>
    </details>}
    {view==="Customer page"&&<details className="mt-2"><summary>Prepare a new revision</summary><form onSubmit={e=>{
      e.preventDefault();const data=new FormData(e.currentTarget);
      void run(async()=>{await request("/staff/"+c.id+"/revise",{revision:c.revision,title:data.get("title"),copy:data.get("copy")});setReview(null)});
    }}><label>Campaign title<input className={field} name="title" required maxLength={160} defaultValue={c.title}/></label><label>New customer description<textarea className={field} name="copy" required maxLength={700}/></label><button className={button} disabled={busy}>Save new revision</button></form></details>}
  </article>)}</section>}</>}
 </div>;
}
type LinkRow={id:string;slug:string;label:string;channel:string;client:string|null;payout_per_sale:number;paid_total:number;clicks:number;signups:number;sales:number;revenue:string};
const naira=(n:number)=>"₦"+Math.round(n).toLocaleString("en-NG");
const CHANNEL_TONE:Record<string,[string,string]>={Ambassador:["#fff3c4","#7a5a00"],Instagram:["#fde8f1","#a3215e"],"Instagram bio":["#f3f0ea","#3a3833"],WhatsApp:["#e3f6e8","#17602e"],"WhatsApp list":["#e3f6e8","#17602e"],TikTok:["#e9eefc","#1f3f9a"],Creator:["#efe8ff","#5b3df0"],X:["#eee","#222"],Email:["#e8f4ff","#0b5a9a"],Other:["#f3f0ea","#3a3833"]};
function LinksView({portfolio}:{portfolio:Portfolio}){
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
function DraftPreview({id}:{id:string}){
 const [page,setPage]=useState<StagePage|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;void request<StagePage>("/staff/"+id+"/page").then(p=>{if(live)setPage(p)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[id]);
 if(failed)return <p className="my-3 text-sm">The preview could not load. Refresh to try again.</p>;
 if(!page)return <p className="my-3 text-sm">Loading the customer page…</p>;
 const o=(page.customer_page.options||[]) as string[];const type=String(page.customer_page.type||"");
 const fake=async()=>{await new Promise(r=>setTimeout(r,300));return ["Spin wheel","Mystery box","Reward menu","Quiz","Offer"].includes(type)?{code:"PREVIEW1",reward:type==="Offer"?String(page.customer_page.reward||"Your reward"):o[0]||"Your prize"}:{state:type==="Event"?"registered":"joined"}};
 return <div className="my-4 max-w-[560px]"><p className="mb-2 text-sm font-semibold">This is exactly what customers will see. Entries here are a preview and are not saved.</p><RewardsStage page={page} submit={fake} demo compact/></div>
}
function TemplateCard({sample,big,onTry,onUse}:{sample:typeof samples[number];big?:boolean;onTry:()=>void;onUse:()=>void}){
 return <article className={"rt-card"+(big?" big":"")} style={{background:sample.color}}>
  {"preview" in sample?<img src={sample.preview} alt={`${sample.title} preview`} loading="lazy"/>:<TemplateArtwork campaign={sample}/>}
  <div className="rt-cap"><div><b>{sample.title}</b><span>{sample.brand} · {sample.type}</span></div><em>{LOOKS.find(([v])=>v===lookOf(sample))?.[1]}</em></div>
  <div className="rt-act"><button type="button" className="rt-use" onClick={onUse}>Use this template</button><button type="button" className="rt-try" onClick={onTry}>Preview</button></div>
 </article>
}
function External({mode,linkKey,sampleDemo}:{mode:"review"|"customer";linkKey:string;sampleDemo?:typeof samples[number]}){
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


