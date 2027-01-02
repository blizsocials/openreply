import { randomInt } from "node:crypto";
export const campaignTypes = ["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty","Advocates"] as const;
type Kind = typeof campaignTypes[number];
export const trimmed = (value:unknown,max:number) => typeof value==="string" && value.trim().length<=max ? value.trim() : "";
const LETTERS="23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** Ten letters and numbers a person can read out in a shop: no 0, O, 1, I or L to mix up. */
export const makeCode=()=>{const c=Array.from({length:10},()=>LETTERS[randomInt(LETTERS.length)]).join("");return c.slice(0,5)+"-"+c.slice(5)};
/** However they type it (small letters, spaces, no dash), it is the same code. Older, longer codes stay as they are. */
export const readCode=(t:string)=>{const c=t.toUpperCase().replace(/[^A-Z0-9]/g,"");return c.length===10?c.slice(0,5)+"-"+c.slice(5):t.trim()};
/** A campaign stops taking people when staff end it or after its last day, Lagos time. Codes already won still work. */
export function isOver(page:unknown,now=Date.now()){const p=(page??{}) as {closed?:unknown;endsOn?:unknown};
 return p.closed===true||(typeof p.endsOn==="string"&&new Date(now+3600000).toISOString().slice(0,10)>p.endsOn)}
/** These are saved as lines of text, so an edit of a saved page brings them back that way. */
const listOf = (v:unknown):unknown[] => Array.isArray(v)?v:typeof v==="string"?v.split("\n"):[];
export function config(input:Record<string,unknown>) {
 const type=input.type===undefined?"Waitlist":input.type as Kind;
 const title=trimmed(input.title,160), copy=trimmed(input.copy,700);
 const days=Number(input.days??30), stamps=Number(input.stamps??5);
 const minimum=Number(input.minimum??0), reward=trimmed(input.reward,160), question=trimmed(input.question,200);
 const options=Array.isArray(input.options)?input.options.map(x=>trimmed(x,160)):[];
 const answers=Array.isArray(input.answers)?input.answers.map(x=>trimmed(x,160)):[];
 if(!campaignTypes.includes(type)||!title||!copy||!Number.isInteger(days)||days<1||days>365)return null;
 if(["Offer","Feedback","Referral","Loyalty","Advocates"].includes(type)&&!reward)return null;
 if(["Spin wheel","Mystery box","Quiz","Reward menu"].includes(type)&&
   (options.length<2||options.length>8||options.some(x=>!x)))return null;
 if(type==="Quiz"&&(!question||answers.length!==options.length||answers.some(x=>!x)||new Set(answers).size!==answers.length))return null;
 if(type==="Loyalty"&&(!Number.isInteger(stamps)||stamps<2||stamps>30))return null;
 if(type==="Referral"&&(!Number.isSafeInteger(minimum)||minimum<1))return null;
 const n=options.length;
 const weights=Array.isArray(input.weights)&&input.weights.length===n?input.weights.map(Number):options.map(()=>1);
 if(weights.some(w=>!Number.isInteger(w)||w<1||w>1000))return null;
 const stock=Array.isArray(input.stock)&&input.stock.length===n?input.stock.map(x=>x===null||x===""?null:Number(x)):options.map(()=>null);
 if(stock.some(x=>x!==null&&(!Number.isInteger(x)||x<0||x>1000000)))return null;
 const collect=Array.isArray(input.collect)?[...new Set(input.collect.filter((x):x is string=>["name","phone","company"].includes(String(x))))]:[];
 const fields=Array.isArray(input.fields)?input.fields.map(x=>trimmed(x,60)).filter(Boolean).slice(0,4):[];
 const phoneRequired=input.phoneRequired===true&&collect.includes("phone");
 const perPerson=Number(input.perPerson??1);
 if(!Number.isInteger(perPerson)||perPerson<1||perPerson>20)return null;
 const eligibility=["everyone","new","returning"].includes(String(input.eligibility))?String(input.eligibility):"everyone";
 const redeem=["online","instore","both"].includes(String(input.redeem))?String(input.redeem):"online";
 const redeemNote=trimmed(input.redeemNote,240);
 let whatsapp=String(input.whatsapp??"").replace(/\D/g,"");if(whatsapp.startsWith("0")&&whatsapp.length===11)whatsapp="234"+whatsapp.slice(1);if(whatsapp&&!/^[0-9]{10,15}$/.test(whatsapp))return null;
 const countries=Array.isArray(input.countries)?[...new Set(input.countries.map(x=>String(x).replace(/\D/g,"")).filter(x=>/^[1-9][0-9]{0,2}$/.test(x)))].slice(0,5):[];
 const design:Record<string,string|number|boolean>={};
 for(const [field,allowed] of Object.entries({layout:["split","banner","poster","action","quiet"],finish:["paper","night","soft","clean"],alignment:["left","center"],density:["compact","balanced","spacious"],artFocus:["top","center","bottom"],skin:["classic","showcase","velvet","pop","neon","editorial","reveal","chest","gala","movewheel","service","pass","saas","cinema","gift","eventhero","ambassador","ugc"]})){
   const value=trimmed(input[field],32);if(allowed.includes(value))design[field]=value;
 }
 for(const field of ["headingFont","bodyFont"]){const value=trimmed(input[field],50);if(/^[a-zA-Z0-9 -]+$/.test(value))design[field]=value}
 for(const [field,min,max] of [["headingSize",26,76],["bodySize",14,24]] as const){const value=Number(input[field]);if(Number.isInteger(value)&&value>=min&&value<=max)design[field]=value}
 for(const field of ["color","accent","gradientEnd"]){const value=trimmed(input[field],7);if(/^#[0-9a-f]{6}$/i.test(value))design[field]=value}
 for(const field of ["hideArtwork","hideBrandLabel"])if(typeof input[field]==="boolean")design[field]=input[field];
 const tiers=listOf(input.tiers).map(x=>trimmed(x,160)).filter(Boolean).slice(0,6);
 if(tiers.length)design.tiers=tiers.join("\n");
 const brandName=trimmed(input.brandName,60);if(brandName)design.brandName=brandName;
 const badge=trimmed(input.badge,30);if(badge)design.badge=badge;
 const endsOn=trimmed(input.endsOn,10);if(/^\d{4}-\d{2}-\d{2}$/.test(endsOn)&&!Number.isNaN(Date.parse(endsOn)))design.endsOn=endsOn;
 const target=trimmed(input.target,36);if(target&&/^[0-9a-f-]{36}$/i.test(target))design.target=target.toLowerCase();
 for(const key of ["points","faq","facts"]){const list=listOf(input[key]).map(x=>trimmed(x,90)).filter(Boolean).slice(0,6);if(list.length)design[key]=list.join("\n")}
 const logo=trimmed(input.logo,280000);
 if(logo){const m=logo.match(/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/);if(!m||logo.length>270000)return null;design.logo=logo}
 for(const slot of ["art2","art3"]){const v=trimmed(input[slot],700000);if(!v)continue;const m=v.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);if(!m||Buffer.from(m[2],"base64").length>500000)return null;design[slot]=v}
 const art=trimmed(input.artwork,700000);
 if(art){
   const match=art.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
   if(!match||match[2].length%4!==0)return null;
   const bytes=Buffer.from(match[2],"base64");
   if(bytes.length>500000)return null;
   const kind=match[1];
   const valid=kind==="png"?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
     kind==="jpeg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:
     bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP";
   if(!valid)return null;
   design.artwork=art;
 }
 const sampleId=trimmed(input.sampleId,24);if(/^demo-[a-z]+$/.test(sampleId))design.sampleId=sampleId;
 return {type,title,copy,days,stamps,minimum,reward,question,options,answers,weights,stock,collect,fields,phoneRequired,perPerson,eligibility,redeem,redeemNote,countries,whatsapp,...design};
}
export function contact(page:NonNullable<ReturnType<typeof config>>,input:Record<string,unknown>){
 const name=page.collect.includes("name")?trimmed(input.name,120):"";
 const company=page.collect.includes("company")?trimmed(input.company,160):"";
 let phone=page.collect.includes("phone")?String(input.phone??"").replace(/\D/g,""):"";
 if(phone.startsWith("0")&&phone.length===11)phone="234"+phone.slice(1);
 if(phone&&!/^[0-9]{7,15}$/.test(phone))return null;
 if((page.phoneRequired||page.countries.length)&&!phone)return null;
 if(phone&&page.countries.length&&!page.countries.some(c=>phone.startsWith(c)))return null;
 if(page.collect.includes("name")&&!name)return null;
 const raw=input.answers&&typeof input.answers==="object"&&!Array.isArray(input.answers)?input.answers as Record<string,unknown>:{};
 const answers:Record<string,string>={};
 for(const label of page.fields){const value=trimmed(raw[label],300);if(!value&&!/\(optional\)\s*$/i.test(label))return null;if(value)answers[label]=value}
 return {name,company,phone,answers};
}
export function pick(options:string[],weights:number[],available:boolean[]){
 const pool=options.map((_,i)=>i).filter(i=>available[i]);
 if(!pool.length)return -1;
 const total=pool.reduce((sum,i)=>sum+weights[i],0);
 let roll=randomInt(total);
 for(const i of pool){roll-=weights[i];if(roll<0)return i}
 return pool[pool.length-1];
}
export function entry(page:NonNullable<ReturnType<typeof config>>,input:Record<string,unknown>,available:boolean[]=page.options.map(()=>true)){
 const proof=trimmed(input.order,100), feedback=trimmed(input.feedback,1000);
 if(page.type==="Feedback"&&!feedback)return null;
 if(["Referral","Loyalty"].includes(page.type)&&!proof)return null;
 const total=page.type==="Referral"?Number(input.total??0):0;
 if(page.type==="Referral"&&(!Number.isSafeInteger(total)||total<page.minimum))return null;
 let reward=page.reward;
 if(["Spin wheel","Mystery box"].includes(page.type)){const index=pick(page.options,page.weights,available);if(index<0)return null;reward=page.options[index]}
 if(["Quiz","Reward menu"].includes(page.type)){
  const index=input.choice;
  if(typeof index!=="number"||!Number.isInteger(index)||!page.options[index]||!available[index])return null;
  reward=page.options[index];
 }
 const state=page.type==="Advocates"?"advocate":page.type==="Event"?"registered":page.type==="Waitlist"?"joined":
   ["Referral","Loyalty"].includes(page.type)?"pending":"issued";
 return {state,reward,proof,feedback,total};
}

