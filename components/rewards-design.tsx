import { useId } from "react";

export const samples = [
  {id:"demo-ember",brand:"Ember Coffee",title:"The Espresso Edit",intro:"Your next coffee comes with a perk.",benefit:"Spin once to reveal a reward for your next coffee order.",type:"Spin wheel",color:"#26140f",gradientEnd:"#66311d",accent:"#f5c889",days:14,prizes:"Free espresso\n10% off\nFree pastry\nDouble points\n15% off\nFree delivery",artIndex:0,terms:"One sample spin per email. Use the issued code within 14 days."},
  {id:"demo-rouge",brand:"Maison Rouge",title:"The Ribbon Room",intro:"A little something, wrapped for you.",benefit:"Open a box to reveal a perk for your next gift order.",type:"Mystery box",color:"#3b1025",gradientEnd:"#762244",accent:"#ffcee0",days:21,prizes:"Complimentary gift wrap\n15% off your order\nFree delivery",artIndex:1,terms:"One sample box per email. Use the issued code within 21 days."},
  {id:"demo-vale",brand:"Vale Botanics",title:"Find Your Ritual",intro:"Find a routine you’ll look forward to.",benefit:"Pick the finish you want. We’ll match you with a sample reward.",type:"Quiz",color:"#1b3428",gradientEnd:"#3f5844",accent:"#d8e4b1",days:30,question:"How do you want your skin to feel?",prizes:"Soft and comfortable | 15% off the Hydration Set\nFresh and light | Free Daily Cleanser mini\nCalm and cared for | 10% off the Barrier Set",artIndex:2,terms:"One sample result per email. Use the issued code within 30 days."},
  {id:"demo-paper",brand:"Paper & Thread",title:"The City Between Us",intro:"Be first in line for The City Between Us.",benefit:"Join the reader list for preorder news, an excerpt and launch details.",type:"Waitlist",color:"#252044",gradientEnd:"#4d3569",accent:"#f3d2a5",visual:"book",photoIndex:0,goal:"Collect early readers",step:"Email signup",perk:"Preview excerpt and preorder news",mark:"THE CITY BETWEEN US",descriptor:"A NOVEL BY NORA REED",terms:"Join with a sample email. No payment is collected at signup."},
  {id:"demo-still",brand:"Stillwell Studio",title:"Bring a Friend",intro:"Good company makes for better weekends.",benefit:"Give a friend 10% off their first class pack. Earn ₦2,000 when their purchase is approved.",type:"Referral",color:"#203b35",gradientEnd:"#396153",accent:"#d7eaa5",visual:"referral",photoIndex:1,goal:"Win more first purchases",step:"Paid order approval",perk:"₦2,000 referrer reward",mark:"10% OFF",descriptor:"FOR THEIR FIRST CLASS PACK",reward:2000,min:20000,first:true,days:30,terms:"First paid orders of ₦20,000 or more. The team verifies the order before issuing your reward."},
  {id:"demo-market",brand:"Sunday Market",title:"Your First Basket",intro:"A little extra for your first basket.",benefit:"Claim 15% off your first pantry order.",type:"Offer",color:"#422416",gradientEnd:"#6b3e25",accent:"#ffd58d",visual:"offer",photoIndex:2,goal:"Convert first-time shoppers",step:"Instant coupon",perk:"15% off the first order",mark:"15% OFF",descriptor:"YOUR FIRST PANTRY ORDER",days:7,terms:"One sample coupon per email. Redeem within seven days."},
  {id:"demo-rooftop",brand:"Studio North",title:"Rooftop Sessions",intro:"Save a seat at Rooftop Sessions.",benefit:"RSVP for an evening of live acoustic sets and conversation.",type:"Event",color:"#1e2945",gradientEnd:"#384c77",accent:"#e3d9ff",visual:"event",photoIndex:3,goal:"Build a guest list",step:"RSVP and check-in",perk:"Track attendance",mark:"ROOFTOP SESSIONS",descriptor:"LIVE ACOUSTIC SETS",terms:"One sample RSVP per email. Use Activity to check the attendee in."},
  {id:"demo-bakery",brand:"Little Batch Bakery",title:"The Saturday Stamp Card",intro:"Two visits. One treat on us.",benefit:"Collect a verified stamp on each purchase. Two stamps unlock a complimentary pastry.",type:"Loyalty",color:"#472632",gradientEnd:"#763f4a",accent:"#ffdbbd",visual:"loyalty",photoIndex:4,goal:"Bring customers back",step:"Verify two visits",perk:"Complimentary pastry",mark:"2 STAMPS",descriptor:"ONE COMPLIMENTARY PASTRY",stamps:2,days:30,terms:"Use the same sample email and two different purchase references. The team checks each purchase."},
  {id:"demo-gift",brand:"Form & Field",title:"Pick Your Perk",intro:"Choose what makes your order better.",benefit:"Pick one of three perks for your next homeware order.",type:"Reward menu",color:"#2a3431",gradientEnd:"#52604e",accent:"#e3e8b9",visual:"menu",photoIndex:5,goal:"Let customers pick their perk",step:"Three reward options",perk:"One coupon per customer",mark:"YOUR CHOICE",descriptor:"THREE PERKS, ONE COUPON",choices:"Free delivery\nComplimentary gift wrap\n10% off your order",days:21,terms:"One perk per sample email. Redeem within 21 days."},
  {id:"demo-table",brand:"The Courtyard",title:"Tell Us How It Went",intro:"What made your visit memorable?",benefit:"Share private feedback and receive a complimentary side on your next visit.",type:"Feedback",color:"#412525",gradientEnd:"#713c37",accent:"#f4cfae",visual:"feedback",photoIndex:6,goal:"Learn from each visit",step:"Private feedback",perk:"A perk for any response",mark:"THANK YOU",descriptor:"A PERK FOR HONEST FEEDBACK",days:14,terms:"The perk is available regardless of what you say. Feedback is recorded in this preview browser."},
];

export function CampaignArtwork({ uploaded, index, className="" }: {uploaded?:string; index?:number; className?:string}) {
  if(uploaded) return <img src={uploaded} alt="" className={"reward-art "+className}/>;
  if(index==null) return null;
  return <div aria-hidden="true" className={"reward-art reward-art-sample "+className} data-art={index}/>;
}

export function TemplateArtwork({ campaign }: {campaign:any}){
 if(campaign.artwork||campaign.artIndex!=null)return <CampaignArtwork uploaded={campaign.artwork} index={campaign.artIndex}/>;
 if(!campaign.visual)return null;
 return <div aria-hidden="true" className="reward-template-art" data-visual={campaign.visual} style={{backgroundColor:campaign.gradientEnd||campaign.color,color:campaign.accent}}>
   {campaign.photoIndex!=null&&<img alt="" className="reward-tile-photo" src="/rewards-assets/rewards-library-photos.jpg" style={{left:-(campaign.photoIndex%4)*100+"%",transform:"translateY(calc(-"+(campaign.photoIndex<4?25:75)+"% + var(--reward-tile-crop, 0%)))"}}/>}
   <div className="reward-template-cover"><span>{campaign.brand}</span><strong>{campaign.mark}</strong><span>{campaign.descriptor}</span></div>
 </div>;
}

const colors=["#5c2b21","#e9ba78","#85412b","#f4dfb7","#583d31","#c98149"];
const inks=["#fff2dc","#26150d","#fff2dc","#26150d","#fff2dc","#26150d"];

export function PrizeWheel({ prizes, rotation, spinning, winner }: {prizes:string[];rotation:number;spinning:boolean;winner:number|null}) {
  const id=useId();
  if(!prizes.length)return null;
  const unit=360/prizes.length;
  const rays=prizes.map((_,i)=>colors[i]+" "+i*unit+"deg "+(i+1)*unit+"deg");
  return <div className="reward-wheel-stage">
    <div className="reward-wheel" aria-label="Prize wheel">
      <div className="reward-wheel-pointer" aria-hidden="true"/>
      <div className={"reward-wheel-disc"+(spinning?" is-spinning":"")} style={{background:"conic-gradient("+rays.join(",")+")",transform:"rotate("+rotation+"deg)"}}>
        {prizes.map((prize,i)=>{
          const angle=(i+.5)*unit;
          return <div key={prize} className="reward-wheel-ray" style={{transform:"rotate("+angle+"deg)"}}>
            <span title={prize} style={{color:inks[i],transform:"rotate("+(angle>180?90:-90)+"deg)"}}>{prize.length>22?prize.slice(0,20)+"…":prize}</span>
          </div>;
        })}
      </div>
      <div className="reward-wheel-hub" aria-hidden="true">✦</div>
    </div>
    <ul className="reward-wheel-key" aria-label="Possible prizes" id={id}>{prizes.map((prize,i)=><li key={prize} data-winner={winner===i}><span aria-hidden="true" style={{background:colors[i]}}/>{prize}{winner===i&&<strong>Won</strong>}</li>)}</ul>
  </div>;
}
