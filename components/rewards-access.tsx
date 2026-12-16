"use client";

import { useEffect, useState } from "react";

type Campaign = {id:string;client_id:string;title:string;revision:number;state:string;client_note:string|null;public_key:string|null};
const types=["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty"];
type Entry={id:string;campaign_id:string;revision:number;email:string;state:string;proof:string|null;feedback:string|null;purchase_total:string};
type Portfolio = {clients:{id:string;name:string}[];campaigns:Campaign[];entries:Entry[]};
type CampaignPage = {name:string;revision?:number;customer_page:{title:string;copy:string;type:string;question?:string;options?:string[];answers?:string[]}};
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
const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong.";

export default function RewardsAccess(props:Mode){
 return props.mode==="staff"?<Staff/>:<External key={props.linkKey} mode={props.mode} linkKey={props.linkKey}/>;
}
function Staff(){
 const [portfolio,setPortfolio]=useState<Portfolio|null>(null);
 const [selected,setSelected]=useState("");
 const [kind,setKind]=useState("Waitlist");
 const [issued,setIssued]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [review,setReview]=useState<{campaignId:string;path:string}|null>(null);
 const refresh=()=>request<Portfolio>("/staff").then(setPortfolio);
 useEffect(()=>{void request<Portfolio>("/staff").then(setPortfolio).catch(e=>setError(message(e)))},[]);
 async function run(work:()=>Promise<void>){
  setBusy(true);setError("");
  try{await work();await refresh()}catch(e){setError(message(e))}finally{setBusy(false)}
 }
 return <div className="mx-auto grid max-w-4xl gap-5">
  <header><p>Automations</p><h1 className="text-4xl font-bold">Rewards Studio</h1><p>Staff campaign workspace</p></header>
  {error&&<p role="alert">{error}</p>}
  {portfolio&&<><form className={card} onSubmit={event=>{
   event.preventDefault();const data=new FormData(event.currentTarget);
   void run(async()=>{await request("/staff/draft",{clientId:data.get("clientId"),title:data.get("title"),copy:data.get("copy"),type:kind,reward:data.get("reward"),days:data.get("days")||30,stamps:data.get("stamps")||5,minimum:data.get("minimum")||0,question:data.get("question"),options:String(data.get("options")||"").split(/\r?\n/).filter(Boolean),answers:String(data.get("answers")||"").split(/\r?\n/).filter(Boolean)})});
  }}>
   <label>Client<select name="clientId" required className={field}><option value="">Choose a client</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
   <label>Campaign type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
   <label>Campaign title<input name="title" required maxLength={160} className={field}/></label>
   <label>Customer description<textarea name="copy" required maxLength={700} className={field}/></label>
   {["Offer","Feedback","Referral","Loyalty"].includes(kind)&&<label>Reward<input name="reward" className={field} required maxLength={160}/></label>}
   {["Spin wheel","Mystery box","Reward menu","Quiz"].includes(kind)&&<label>Reward options, one per line<textarea name="options" className={field} required/></label>}
   {kind==="Quiz"&&<><label>Question<input name="question" className={field} required/></label><label>Answers in reward order, one per line<textarea name="answers" className={field} required/></label></>}
   {kind==="Referral"&&<label>Minimum paid order amount<input name="minimum" type="number" min="1" className={field} required/></label>}
   {kind==="Loyalty"&&<label>Stamps required<input name="stamps" type="number" min="2" max="30" defaultValue="5" className={field}/></label>}
   {!["Waitlist","Event"].includes(kind)&&<label>Reward expiry in days<input name="days" type="number" min="1" max="365" defaultValue="30" className={field}/></label>}
   <button disabled={busy||!portfolio.clients.length} className={button}>Create campaign draft</button>
  </form>
  <section className={card}><h2 className="text-xl font-semibold">Campaigns</h2><label>Filter by client<select className={field} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">All clients</option>{portfolio.clients.map(client=><option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
  {portfolio.campaigns.filter(c=>!selected||c.client_id===selected).map(c=><article key={c.id} className="mt-4 border-t pt-4">
    <h3 className="text-lg font-semibold">{c.title}</h3><p>Revision {c.revision} · {c.state.replaceAll("_"," ")}</p>
    {c.client_note&&<p>Client feedback: {c.client_note}</p>}
    {["draft","in_review","changes_requested"].includes(c.state)&&<button disabled={busy} className={button} onClick={()=>void run(async()=>{
      const result=await request<{reviewPath:string}>("/staff/"+c.id+"/review",{revision:c.revision});
      setReview({campaignId:c.id,path:result.reviewPath});
    })}>Generate private review link</button>}
    {review?.campaignId===c.id&&c.state==="in_review"&&<label>Private review link<input readOnly value={new URL(review.path,window.location.origin).href} className={field} onFocus={e=>e.currentTarget.select()}/></label>}
    {c.state==="approved"&&<button disabled={busy} className={button} onClick={()=>void run(async()=>{await request("/staff/"+c.id+"/publish",{revision:c.revision})})}>Publish approved campaign</button>}
    {c.public_key&&<a className={button} href={"/rewards-campaign/"+c.public_key}>Open customer page</a>}
    {issued&&<p role="status">{issued}</p>}
    <details><summary>Activity and redemption</summary>
    {portfolio.entries.filter(entry=>entry.campaign_id===c.id).map(row=><div className="mt-3 border-t pt-3" key={row.id}><p>{row.email} · {row.state}</p>{row.proof&&<p>Order {row.proof} · {row.purchase_total}</p>}{row.feedback&&<p>{row.feedback}</p>}
    {["pending","registered"].includes(row.state)&&<button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{const result=await request<{code?:string}>("/staff/"+c.id+"/verify",{revision:c.revision,entryId:row.id});setIssued(result.code?"Send this claim code privately: "+result.code:"Activity verified.")})}>{row.state==="registered"?"Check in":"Verify purchase"}</button>}</div>)}
    <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{await request("/staff/"+c.id+"/redeem",{revision:c.revision,code:data.get("code")});setIssued("Reward redeemed.")})}}><label>Claim code<input required name="code" className={field}/></label><button disabled={busy} className={button}>Redeem code</button></form>
    </details>
    <details className="mt-2"><summary>Prepare a new revision</summary><form onSubmit={e=>{
      e.preventDefault();const data=new FormData(e.currentTarget);
      void run(async()=>{await request("/staff/"+c.id+"/revise",{revision:c.revision,title:data.get("title"),copy:data.get("copy")});setReview(null)});
    }}><label>Campaign title<input className={field} name="title" required maxLength={160} defaultValue={c.title}/></label><label>New customer description<textarea className={field} name="copy" required maxLength={700}/></label><button className={button} disabled={busy}>Save new revision</button></form></details>
  </article>)}</section></>}
 </div>;
}
function External({mode,linkKey}:{mode:"review"|"customer";linkKey:string}){
 const [page,setPage]=useState<CampaignPage|null>(null);
 const [error,setError]=useState("");
 const [done,setDone]=useState("");
 const [busy,setBusy]=useState(false);
 const route="/"+mode+"/"+linkKey;
 useEffect(()=>{void request<CampaignPage>(route).then(setPage).catch(e=>setError(message(e)))},[route]);
 return <main className="mx-auto max-w-xl p-5 sm:p-10"><section className={card}>
  <p>{mode==="review"?"Private client review":page?.customer_page.type||"Customer campaign"}</p>
  {page&&<><h1 className="my-3 text-4xl font-bold">{page.customer_page.title}</h1><p>{page.name}{page.revision?" · Revision "+page.revision:""}</p><p className="my-4">{page.customer_page.copy}</p></>}
  {error&&<p role="alert">{error}</p>}
  {done&&<p role="status">{done}</p>}
  {page&&!done&&<form onSubmit={async e=>{
   e.preventDefault();const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
   const data=new FormData(e.currentTarget);
   setBusy(true);setError("");
   try{
    const result=await request<{code?:string;reward?:string;state?:string}>(route,mode==="review"?{decision:submitter?.value,note:data.get("note")}:{email:data.get("email"),order:data.get("order"),total:data.get("total"),feedback:data.get("feedback"),choice:data.has("choice")?Number(data.get("choice")):undefined});
    setDone(mode==="customer"?result.code?"Your reward: "+result.reward+". Claim code: "+result.code:result.state==="pending"?"Submitted for verification.":result.state==="joined"?"You’re on the launch list.":"You’re registered.":submitter?.value==="approve"?"Approval recorded.":"Changes requested.");
   }catch(e){setError(message(e))}finally{setBusy(false)}
  }}>
   {mode==="review"?<><label>Feedback<textarea name="note" maxLength={2000} className={field}/></label><button disabled={busy} value="approve" className={button}>Approve this version</button><button disabled={busy} value="changes" className={button}>Request changes</button></>:<>{["Quiz","Reward menu"].includes(page.customer_page.type)&&<label>{page.customer_page.question||"Choose a reward"}<select className={field} name="choice" required><option value="">Select an option</option>{(page.customer_page.type==="Quiz"?page.customer_page.answers:page.customer_page.options)?.map((x,i)=><option key={i} value={i}>{x}</option>)}</select></label>}
    {["Referral","Loyalty"].includes(page.customer_page.type)&&<label>Order reference<input name="order" required className={field}/></label>}
    {page.customer_page.type==="Referral"&&<label>Paid order amount<input name="total" type="number" min="1" required className={field}/></label>}
    {page.customer_page.type==="Feedback"&&<label>Private feedback<textarea name="feedback" required maxLength={1000} className={field}/></label>}
    <label>Email<input className={field} name="email" type="email" required maxLength={254}/></label><button disabled={busy} className={button}>{({"Waitlist":"Join waitlist","Event":"RSVP","Spin wheel":"Spin","Mystery box":"Open box","Quiz":"See my reward","Referral":"Submit order","Loyalty":"Request a stamp","Feedback":"Send feedback"} as Record<string,string>)[page.customer_page.type]||"Claim reward"}</button></>}
  </form>}
 </section></main>;
}
