import { randomInt } from "node:crypto";
export const campaignTypes = ["Waitlist","Event","Offer","Spin wheel","Mystery box","Quiz","Reward menu","Feedback","Referral","Loyalty"] as const;
type Kind = typeof campaignTypes[number];
export const trimmed = (value:unknown,max:number) => typeof value==="string" && value.trim().length<=max ? value.trim() : "";
export function config(input:Record<string,unknown>) {
 const type=input.type===undefined?"Waitlist":input.type as Kind;
 const title=trimmed(input.title,160), copy=trimmed(input.copy,700);
 const days=Number(input.days??30), stamps=Number(input.stamps??5);
 const minimum=Number(input.minimum??0), reward=trimmed(input.reward,160), question=trimmed(input.question,200);
 const options=Array.isArray(input.options)?input.options.map(x=>trimmed(x,160)):[];
 const answers=Array.isArray(input.answers)?input.answers.map(x=>trimmed(x,160)):[];
 if(!campaignTypes.includes(type)||!title||!copy||!Number.isInteger(days)||days<1||days>365)return null;
 if(["Offer","Feedback","Referral","Loyalty"].includes(type)&&!reward)return null;
 if(["Spin wheel","Mystery box","Quiz","Reward menu"].includes(type)&&
   (options.length<2||options.length>8||options.some(x=>!x)))return null;
 if(type==="Quiz"&&(!question||answers.length!==options.length||answers.some(x=>!x)||new Set(answers).size!==answers.length))return null;
 if(type==="Loyalty"&&(!Number.isInteger(stamps)||stamps<2||stamps>30))return null;
 if(type==="Referral"&&(!Number.isSafeInteger(minimum)||minimum<1))return null;
 const design:Record<string,string|number|boolean>={};
 for(const [field,allowed] of Object.entries({layout:["split","banner","poster","action","quiet"],finish:["paper","night","soft","clean"],alignment:["left","center"],density:["compact","balanced","spacious"],artFocus:["top","center","bottom"]})){
   const value=trimmed(input[field],32);if(allowed.includes(value))design[field]=value;
 }
 for(const field of ["headingFont","bodyFont"]){const value=trimmed(input[field],50);if(/^[a-zA-Z0-9 -]+$/.test(value))design[field]=value}
 for(const [field,min,max] of [["headingSize",26,76],["bodySize",14,24]] as const){const value=Number(input[field]);if(Number.isInteger(value)&&value>=min&&value<=max)design[field]=value}
 for(const field of ["color","accent","gradientEnd"]){const value=trimmed(input[field],7);if(/^#[0-9a-f]{6}$/i.test(value))design[field]=value}
 for(const field of ["hideArtwork","hideBrandLabel"])if(typeof input[field]==="boolean")design[field]=input[field];
 const sampleId=trimmed(input.sampleId,24);if(/^demo-[a-z]+$/.test(sampleId))design.sampleId=sampleId;
 return {type,title,copy,days,stamps,minimum,reward,question,options,answers,...design};
}
export function entry(page:NonNullable<ReturnType<typeof config>>,input:Record<string,unknown>){
 const proof=trimmed(input.order,100), feedback=trimmed(input.feedback,1000);
 if(page.type==="Feedback"&&!feedback)return null;
 if(["Referral","Loyalty"].includes(page.type)&&!proof)return null;
 const total=page.type==="Referral"?Number(input.total??0):0;
 if(page.type==="Referral"&&(!Number.isSafeInteger(total)||total<page.minimum))return null;
 let reward=page.reward;
 if(["Spin wheel","Mystery box"].includes(page.type))reward=page.options[randomInt(page.options.length)];
 if(["Quiz","Reward menu"].includes(page.type)){
  const index=input.choice;
  if(typeof index!=="number"||!Number.isInteger(index)||!page.options[index])return null;
  reward=page.options[index];
 }
 const state=page.type==="Event"?"registered":page.type==="Waitlist"?"joined":
   ["Referral","Loyalty"].includes(page.type)?"pending":"issued";
 return {state,reward,proof,feedback,total};
}


