"use client";

import { useEffect, useState } from "react";
import {CampaignArtwork,PrizeWheel,TemplateArtwork,samples} from "./rewards-design";
import {TypographyEditor,defaultsFor,pageAppearance,pageLayout,pageTypography,type CampaignDesign} from "./rewards-typography";
import "./rewards-design.css";

type Campaign = {id:string;client_id:string;title:string;revision:number;state:string;client_note:string|null;public_key:string|null};
const types=["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty"];
type Entry={id:string;campaign_id:string;revision:number;email:string;state:string;proof:string|null;feedback:string|null;purchase_total:string};
type Portfolio = {clients:{id:string;name:string}[];campaigns:Campaign[];entries:Entry[]};
type CampaignPage = {name:string;revision?:number;customer_page:CampaignDesign & {title:string;copy:string;type:string;question?:string;options?:string[];answers?:string[];color?:string;accent?:string;gradientEnd?:string;sampleId?:string;artwork?:string}};
type Mode = {mode:"staff"} | {mode:"review"|"customer";linkKey:string};
const api="/api/rewards";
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
 const [sampleType,setSampleType]=useState("");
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
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [review,setReview]=useState<{campaignId:string;path:string}|null>(null);
 const refresh=()=>request<Portfolio>("/staff").then(setPortfolio);
 useEffect(()=>{
  const id=new URLSearchParams(window.location.search).get("campaign");
  if(id){setCampaignId(id);setShowQa(true);setView("Customer page")}
 },[]);
 useEffect(()=>{void request<Portfolio>("/staff").then(setPortfolio).catch(e=>setError(message(e)))},[]);
 async function run(work:()=>Promise<void>){
  setBusy(true);setError("");
  try{await work();await refresh()}catch(e){setError(message(e))}finally{setBusy(false)}
 }
 return <div className="mx-auto grid max-w-6xl gap-5">
  <header className="reward-hero"><p className="reward-kicker">Blizsocials Automations / Rewards</p><h1>Rewards Studio</h1><p>Create a campaign, preview the customer page and test the reward.</p><div className="reward-hero-meta"><span>10 ready-to-use templates</span><span>Staff test workspace</span><a href="/rewards">Back to Rewards Studio</a></div></header>
  <nav aria-label="Rewards views" className="flex flex-wrap gap-2">{["Campaigns","Setup","Customer page","Activity","Report"].map(tab=><button key={tab} type="button" aria-pressed={view===tab} className={view===tab?"rounded-xl bg-[#ffd701] px-4 py-3 font-semibold text-black":"rounded-xl border border-border bg-white px-4 py-3"} onClick={()=>{if(view==="Campaigns"&&tab!=="Campaigns"){setSelected("");setQuery("")}setView(tab);setSampleDemo(null);setError("")}}>{tab}</button>)}</nav>
  {error&&<p role="alert">{error}</p>}
  {portfolio&&<>{view==="Campaigns"&&<><section aria-labelledby="rewards-library">
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="reward-heading text-3xl" id="rewards-library">Ready to try</h2><p>Choose a design to start a staff test draft.</p></div>
    <label>Filter samples<select aria-label="Filter samples" className={field} value={sampleType} onChange={e=>setSampleType(e.target.value)}><option value="">All</option>{types.map(t=><option key={t}>{t}</option>)}</select></label></div>
    <div className="reward-samples">{samples.filter(sample=>!sampleType||sample.type===sampleType).map(sample=><article key={sample.id} className="reward-sample" style={{background:sample.color}}>
     <TemplateArtwork campaign={sample}/><div className="reward-sample-body"><p className="reward-kicker">{sample.brand} / {sample.type}</p><h3>{sample.title}</h3><p>{sample.benefit}</p>
     {"step" in sample&&<dl className="reward-sample-facts"><div><dt>Customer action</dt><dd>{sample.step}</dd></div><div><dt>What they get</dt><dd>{sample.perk}</dd></div></dl>}
     <div className="reward-sample-actions"><button type="button" className="rounded-xl px-4 py-3 font-semibold text-black" style={{background:sample.accent}} onClick={()=>{setSampleDemo(sample);setView("Customer page")}}>Try sample</button><button type="button" className={button} style={{background:sample.accent}} onClick={()=>{setSelectedSample(sample);setKind(sample.type);setLook(defaultsFor(sample.id));setColour(sample.color);setAccent(sample.accent);setGradient(sample.gradientEnd);setArtwork("");setView("Setup")}}>Use this template</button></div></div>
    </article>)}</div>
  </section><button type="button" className={button} onClick={()=>{setSelectedSample(null);setKind("Waitlist");setLook({});setArtwork("");setView("Setup")}}>New campaign</button>
  </>}{view==="Setup"&&<form key={selectedSample?.id||"blank"} className={card} onSubmit={event=>{
   event.preventDefault();const data=new FormData(event.currentTarget);
   void run(async()=>{const created=await request<{campaignId:string}>("/staff/draft",{clientId:data.get("clientId"),title:data.get("title"),copy:data.get("copy"),...look,color:colour,accent,gradientEnd:gradient,artwork,sampleId:selectedSample?.id,type:kind,reward:data.get("reward"),days:data.get("days")||30,stamps:data.get("stamps")||5,minimum:data.get("minimum")||0,question:data.get("question"),options:String(data.get("options")||"").split(/\r?\n/).filter(Boolean),answers:String(data.get("answers")||"").split(/\r?\n/ ).filter(Boolean)});setCampaignId(created.campaignId);setView("Customer page")});
  }}>
   <label>Client<select name="clientId" required className={field}><option value="">Choose a client</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
   <label>Campaign type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
   <label>Campaign title<input name="title" required maxLength={160} defaultValue={selectedSample?.title} className={field}/></label>
   <label>Customer description<textarea name="copy" required maxLength={700} defaultValue={selectedSample?.benefit} className={field}/></label>
   {["Offer","Feedback","Referral","Loyalty"].includes(kind)&&<label>Reward<input name="reward" className={field} required maxLength={160} defaultValue={selectedSample && "reward" in selectedSample?String(selectedSample.reward):selectedSample?.benefit}/></label>}
   {["Spin wheel","Mystery box","Reward menu","Quiz"].includes(kind)&&<label>Reward options, one per line<textarea name="options" className={field} required defaultValue={selectedSample ? ("prizes" in selectedSample?(selectedSample.prizes??"").split("\n").map(line=>line.split("|").at(-1)?.trim()).join("\n"):"choices" in selectedSample?selectedSample.choices:"") : undefined}/></label>}
   {kind==="Quiz"&&<><label>Question<input name="question" className={field} required defaultValue={selectedSample ? "question" in selectedSample ? selectedSample.question : "" : ""}/></label><label>Answers in reward order, one per line<textarea name="answers" className={field} required defaultValue={selectedSample ? "prizes" in selectedSample ? (selectedSample.prizes??"").split("\n").map(line=>line.split("|")[0].trim()).join("\n") : "" : ""}/></label></>}
   {kind==="Referral"&&<label>Minimum paid order amount<input name="minimum" type="number" min="1" defaultValue={selectedSample && "min" in selectedSample?selectedSample.min:100} className={field} required/></label>}
   {kind==="Loyalty"&&<label>Stamps required<input name="stamps" type="number" min="2" max="30" defaultValue={selectedSample && "stamps" in selectedSample?selectedSample.stamps:5} className={field}/></label>}
   {!["Waitlist","Event"].includes(kind)&&<label>Reward expiry in days<input name="days" type="number" min="1" max="365" defaultValue={selectedSample && "days" in selectedSample?selectedSample.days:30} className={field}/></label>}
   <div className="my-4 grid gap-3 sm:grid-cols-3"><label>Brand background<input className={field} type="color" value={colour} onChange={e=>setColour(e.target.value)}/></label><label>Button colour<input className={field} type="color" value={accent} onChange={e=>setAccent(e.target.value)}/></label><label>Gradient end colour<input className={field} type="color" value={gradient||colour} onChange={e=>setGradient(e.target.value)}/></label></div>
   <label>Campaign artwork<input className={field} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadArtwork(e.target.files?.[0])}/></label>
   {artwork&&<div className="my-4 max-w-md overflow-hidden rounded-xl"><CampaignArtwork uploaded={artwork}/><button type="button" className={button} onClick={()=>setArtwork("")}>Remove uploaded artwork</button></div>}
   <TypographyEditor draft={{...look,intro:selectedSample?.intro,benefit:selectedSample?.benefit}} update={change=>setLook(previous=>({...previous,...change}))}/>
   <button disabled={busy||artReading||!portfolio.clients.length} className={button}>Create campaign draft</button>
  </form>}
  {view==="Customer page"&&sampleDemo&&<External key={sampleDemo.id} mode="customer" linkKey="" sampleDemo={sampleDemo}/>}
  {!sampleDemo&&(view==="Campaigns"||view==="Customer page"||view==="Activity"||view==="Report")&&<section className={card}><h2 className="reward-heading text-3xl">{view==="Campaigns"?"Campaign portfolio":view}</h2><label>Filter portfolio by client<select aria-label="Filter portfolio by client" className={field} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">All clients</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}{view==="Campaigns"&&samples.map(sample=><option key={sample.id} value={sample.id}>{sample.brand}</option>)}</select></label>
  {view==="Campaigns"&&<label>Find a client or campaign<input className={field} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
  <label className="mb-4 flex items-center gap-2"><input type="checkbox" checked={showQa} onChange={e=>setShowQa(e.target.checked)}/> Show QA test campaigns</label>
  {view!=="Campaigns"&&<label>Campaign<select className={field} value={campaignId} onChange={e=>{setCampaignId(e.target.value);setIssued("")}}><option value="">Choose a campaign</option>{visible.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
  {!visible.length&&view!=="Campaigns"&&<p className="text-sm text-muted">Choose a template above or create a campaign to begin.</p>}
  {view==="Report"&&picked&&<div className="grid gap-3 sm:grid-cols-3">{[["Entries",currentEntries.length],["Issued or redeemed",currentEntries.filter(e=>["issued","redeemed"].includes(e.state)).length],["Redeemed",currentEntries.filter(e=>e.state==="redeemed").length]].map(([label,value])=><div key={label} className="rounded-xl border border-border p-4"><p>{label}</p><strong className="text-2xl">{value}</strong></div>)}</div>}
  {view==="Campaigns"&&<div className="mt-5 grid gap-3 sm:grid-cols-2">
   {samples.filter(sample=>(!selected||sample.id===selected)&&searchable(sample.title+" "+sample.brand)).map(sample=><button key={sample.id} type="button" className="rounded-2xl border border-border bg-white p-5 text-left" onClick={()=>{setSampleDemo(sample);setView("Customer page")}}><strong>{sample.title}</strong><p>{sample.brand} · {sample.type} · Sample</p></button>)}
   {visible.map(c=><button key={c.id} type="button" className="rounded-2xl border border-border bg-white p-5 text-left" onClick={()=>{setCampaignId(c.id);setView("Customer page")}}><strong>{c.title}</strong><p>{portfolio.clients.find(client=>client.id===c.client_id)?.name} · Revision {c.revision} · {c.state.replaceAll("_"," ")}</p></button>)}
  </div>}
  {(view==="Customer page"||view==="Activity")&&(picked?[picked]:[]).map(c=><article key={c.id} className="mt-4 border-t pt-4">
    <h3 className="text-lg font-semibold">{c.title}</h3><p>Revision {c.revision} · {c.state.replaceAll("_"," ")}</p>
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
    {portfolio.entries.filter(entry=>entry.campaign_id===c.id).map(row=><div className="mt-3 border-t pt-3" key={row.id}><p>{row.email} · {row.state}</p>{row.proof&&<p>Order {row.proof} · {row.purchase_total}</p>}{row.feedback&&<p>{row.feedback}</p>}
    {["pending","registered"].includes(row.state)&&<button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{const result=await request<{code?:string}>("/staff/"+c.id+"/verify",{revision:c.revision,entryId:row.id});setIssued(result.code?"Send this claim code privately: "+result.code:"Activity verified.")})}>{row.state==="registered"?"Check in":"Verify purchase"}</button>}</div>)}
    <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{await request("/staff/"+c.id+"/redeem",{revision:c.revision,code:data.get("code")});setIssued("Reward redeemed.")})}}><label>Claim code<input required name="code" className={field}/></label><button disabled={busy} className={button}>Redeem code</button></form>
    </details>}
    {view==="Customer page"&&<details className="mt-2"><summary>Prepare a new revision</summary><form onSubmit={e=>{
      e.preventDefault();const data=new FormData(e.currentTarget);
      void run(async()=>{await request("/staff/"+c.id+"/revise",{revision:c.revision,title:data.get("title"),copy:data.get("copy")});setReview(null)});
    }}><label>Campaign title<input className={field} name="title" required maxLength={160} defaultValue={c.title}/></label><label>New customer description<textarea className={field} name="copy" required maxLength={700}/></label><button className={button} disabled={busy}>Save new revision</button></form></details>}
  </article>)}</section>}</>}
 </div>;
}
function External({mode,linkKey,sampleDemo}:{mode:"review"|"customer";linkKey:string;sampleDemo?:typeof samples[number]}){
 const [page,setPage]=useState<CampaignPage|null>(()=>sampleDemo?{
  name:sampleDemo.brand,
  customer_page:{...defaultsFor(sampleDemo.id),...sampleDemo,title:sampleDemo.intro,copy:sampleDemo.benefit,sampleId:sampleDemo.id,
   options:"prizes" in sampleDemo?(sampleDemo.prizes||"").split("\n").map(p=>p.split("|").at(-1)?.trim()||""):"choices" in sampleDemo?(sampleDemo.choices||"").split("\n"):[],
   answers:"prizes" in sampleDemo?(sampleDemo.prizes||"").split("\n").map(p=>p.split("|")[0].trim()):[]}
 }:null);
 const [error,setError]=useState("");
 const [done,setDone]=useState("");
 const [busy,setBusy]=useState(false);
 const [rotation,setRotation]=useState(0);
 const [spinning,setSpinning]=useState(false);
 const [winner,setWinner]=useState<number|null>(null);
 const [boxOpen,setBoxOpen]=useState(false);
 const route="/"+mode+"/"+linkKey;
 useEffect(()=>{if(!sampleDemo)void request<CampaignPage>(route).then(setPage).catch(e=>setError(message(e)))},[route,sampleDemo]);
 const design=page?.customer_page;
 const sample=samples.find(candidate=>candidate.id===design?.sampleId);
 return <main className="mx-auto max-w-6xl p-5 sm:p-10"><section className="reward-landing" data-layout={pageLayout(design||{})} {...pageAppearance(design||{})} style={pageTypography(design||{})}><div className="reward-landing-grid">
  <div className="reward-story" style={{background:design?.gradientEnd?"linear-gradient(135deg,"+design.color+","+design.gradientEnd+")":design?.color||"#27203d",color:readableInk(design?.color)}}>{!design?.hideArtwork&&(design?.artwork?<CampaignArtwork uploaded={design.artwork}/>:sample?<TemplateArtwork campaign={sample}/>:null)}<div className="reward-story-copy"><p className="reward-kicker">{mode==="review"?"Private client review":page?.customer_page.type||"Customer campaign"}</p>
  {page&&<><h1 className="reward-brand-title">{page.customer_page.title}</h1>{!design?.hideBrandLabel&&<p>{page.name}{page.revision?" · Revision "+page.revision:""}</p>}<p className="my-4">{page.customer_page.copy}</p></>}
  </div></div><div className="reward-play">{sampleDemo&&<p className="reward-kicker">Sample · no live entry</p>}<h2 className="reward-game-title">{mode==="review"?"Review this campaign":"Take part"}</h2>
  {error&&<p role="alert">{error}</p>}
  {mode==="customer"&&design?.type==="Spin wheel"&&<PrizeWheel prizes={design.options||[]} rotation={rotation} spinning={spinning} winner={winner}/>}
  {mode==="customer"&&design?.type==="Mystery box"&&<div className="reward-box" data-open={boxOpen}><div className="reward-box-object" aria-hidden="true"><div className="reward-box-lid"/></div><p>{boxOpen?"Reward revealed":"Sealed mystery box"}</p></div>}
  {done&&<p role="status" className="reward-receipt">{done}</p>}
  {page&&!done&&<form onSubmit={async e=>{
   e.preventDefault();const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
   const data=new FormData(e.currentTarget);
   setBusy(true);setError("");
   try{
    const choice=Number(data.get("choice"));
    const demoReward=design?.options?.length?design.options[["Quiz","Reward menu"].includes(design.type)?choice:Math.floor(Math.random()*design.options.length)]:"Sample perk";
    const result:{code?:string;reward?:string;state?:string}=sampleDemo?(design?.type==="Waitlist"?{state:"joined"}:design?.type==="Event"?{state:"registered"}:design && ["Referral","Loyalty"].includes(design.type)?{state:"pending"}:{code:"DEMO-ONLY",reward:demoReward}):await request<{code?:string;reward?:string;state?:string}>(route,mode==="review"?{decision:submitter?.value,note:data.get("note")}:{email:data.get("email"),order:data.get("order"),total:data.get("total"),feedback:data.get("feedback"),choice:data.has("choice")?Number(data.get("choice")):undefined});
    if(mode==="customer"&&result.code){
      const delay=matchMedia("(prefers-reduced-motion: reduce)").matches?0:1200;
      if(design?.type==="Spin wheel"&&design.options?.length){
        const index=design.options.indexOf(result.reward||"");
        if(index>=0){setSpinning(true);setRotation(1800-(index+.5)*360/design.options.length);
         if(delay)await new Promise(resolve=>setTimeout(resolve,delay));setWinner(index);setSpinning(false);}
      }else if(design?.type==="Mystery box"){setBoxOpen(true);if(delay)await new Promise(resolve=>setTimeout(resolve,700))}
    }
    setDone(mode==="customer"?result.code?"Your reward: "+result.reward+". Claim code: "+result.code:result.state==="pending"?"Submitted for verification.":result.state==="joined"?"You’re on the launch list.":"You’re registered.":submitter?.value==="approve"?"Approval recorded.":"Changes requested.");
   }catch(e){setError(message(e))}finally{setBusy(false)}
  }}>
   {mode==="review"?<><label>Feedback<textarea name="note" maxLength={2000} className={field}/></label><button disabled={busy} value="approve" className={button}>Approve this version</button><button disabled={busy} value="changes" className={button}>Request changes</button></>:<>{["Quiz","Reward menu"].includes(page.customer_page.type)&&<label>{page.customer_page.question||"Choose a reward"}<select className={field} name="choice" required><option value="">Select an option</option>{(page.customer_page.type==="Quiz"?page.customer_page.answers:page.customer_page.options)?.map((x,i)=><option key={i} value={i}>{x}</option>)}</select></label>}
    {["Referral","Loyalty"].includes(page.customer_page.type)&&<label>Order reference<input name="order" required className={field}/></label>}
    {page.customer_page.type==="Referral"&&<label>Paid order amount<input name="total" type="number" min="1" required className={field}/></label>}
    {page.customer_page.type==="Feedback"&&<label>Private feedback<textarea name="feedback" required maxLength={1000} className={field}/></label>}
    <label>Email<input className={field} name="email" type="email" required maxLength={254} defaultValue={sampleDemo?"reader@example.com":undefined}/></label><button disabled={busy} className={button}>{({"Waitlist":"Join waitlist","Event":"RSVP","Spin wheel":"Spin","Mystery box":"Open box","Quiz":"See my reward","Referral":"Submit order","Loyalty":"Request a stamp","Feedback":"Send feedback"} as Record<string,string>)[page.customer_page.type]||"Claim reward"}</button></>}
  </form>}
 </div></div></section></main>;
}


