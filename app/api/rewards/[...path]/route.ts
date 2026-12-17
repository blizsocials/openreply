import { createHash, randomBytes } from "node:crypto";
import { getCurrentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import {config,entry} from "./campaign-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };
const mint=()=>randomBytes(18).toString("base64url");
type State = { revision: number; state: string; customer_page: unknown; client_note: string | null };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const token = /^[A-Za-z0-9_-]{43}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const reply = (status: number, data: unknown) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" },
});
const unavailable = () => reply(404, { error: "This campaign or link is unavailable." });
const conflict = () => reply(409, { error: "This revision has changed. Refresh and try again." });
const enabled = () => process.env.REWARDS_ENABLE_WAITLIST === "true";
const trial = () => process.env.REWARDS_STAFF_TRIAL === "true";
const clean = (value: unknown, limit: number) => typeof value === "string" && value.trim().length <= limit ? value.trim() : "";
async function body(request: Request, limit=8192) {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const data: unknown = JSON.parse(text + decoder.decode());
    return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
  } catch { return null; }
}
async function workspace() {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  if(trial()){
    const [owner]=await prisma.$queryRaw<{workspace_id:string}[]>`
      WITH eligible AS (
        SELECT w.id AS workspace_id FROM public."Workspace" w
        JOIN public."User" u ON u.id=w."ownerId"
        JOIN public."WorkspaceMember" m ON m."workspaceId"=w.id AND m."userId"=u.id
        WHERE u.id=${userId} AND lower(u.email)='blizsocials@gmail.com' AND m.role='OWNER'
      ) SELECT workspace_id FROM eligible WHERE (SELECT count(*) FROM eligible)=1
    `;
    if(!owner)return null;
    return prisma.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${owner.workspace_id}))`;
      await tx.$executeRaw`INSERT INTO rewards.staff(workspace_id,user_id)
        SELECT ${owner.workspace_id},${userId} WHERE EXISTS(SELECT 1 FROM public."WorkspaceMember"
          WHERE "workspaceId"=${owner.workspace_id} AND "userId"=${userId} AND role='OWNER')
        ON CONFLICT DO NOTHING`;
      await tx.$executeRaw`INSERT INTO rewards.clients(id,workspace_id,name)
        SELECT 'bd2bea56-877a-4c20-8bde-f0163a328c81'::uuid,${owner.workspace_id},'Rewards test client'
        WHERE rewards.can_manage(${owner.workspace_id},${userId}) ON CONFLICT DO NOTHING`;
      return {userId,id:owner.workspace_id};
    });
  }
  // Refuse ambiguous access until the caller can supply an explicit workspace selection.
  const grants = await prisma.$queryRaw<{ workspace_id: string }[]>`
    SELECT workspace_id FROM rewards.staff WHERE user_id = ${userId} LIMIT 2
  `;
  return grants.length === 1 ? { userId, id: grants[0].workspace_id } : null;
}
export async function GET(_request: Request, context: RouteContext) {
  if (!enabled()) return unavailable();
  const [area, key, extra] = await context.params.then(p => p.path);
  if (extra) return unavailable();
  if (trial() && (area === "review" || area === "customer") && !(await workspace())) return unavailable();
  if (area === "staff" && !key) {
    const access = await workspace();
    if (!access) return reply(403, { error: "Rewards staff access required." });
    const clients = await prisma.$queryRaw`SELECT id, name FROM rewards.clients
      WHERE workspace_id = ${access.id} AND rewards.can_manage(${access.id},${access.userId})
      AND (NOT ${trial()} OR id='bd2bea56-877a-4c20-8bde-f0163a328c81'::uuid) ORDER BY name`;
    const campaigns = await prisma.$queryRaw`SELECT c.id, c.client_id, c.title, r.revision, r.state, r.client_note, p.public_key
      FROM rewards.campaigns c JOIN LATERAL (SELECT revision,state,client_note FROM rewards.revisions
        WHERE campaign_id=c.id ORDER BY revision DESC LIMIT 1) r ON true
      LEFT JOIN rewards.publications p ON p.campaign_id=c.id
      WHERE c.workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId}) ORDER BY c.title`;
    const entries=await prisma.$queryRaw`SELECT e.id,e.campaign_id,e.revision,e.email,e.state,e.proof,e.feedback,e.purchase_total::text AS purchase_total
      FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id
      WHERE c.workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId})
      ORDER BY e.created_at DESC LIMIT 250`;
    return reply(200, { clients, campaigns, entries });
  }
  if (area === "review" && key && token.test(key)) {
    const [review] = await prisma.$queryRaw<{ title:string; name:string; revision:number; customer_page:unknown }[]>`
      SELECT c.title, cl.name, r.revision, r.customer_page FROM rewards.revisions r
      JOIN rewards.campaigns c ON c.id=r.campaign_id
      JOIN rewards.clients cl ON cl.id=c.client_id AND cl.workspace_id=c.workspace_id
      WHERE r.review_hash=${hash(key)} AND r.state='in_review' AND r.review_expires_at > clock_timestamp()
    `;
    return review ? reply(200, review) : unavailable();
  }
  if (area === "customer" && key && uuid.test(key)) {
    const [page] = await prisma.$queryRaw<{ name:string; customer_page:unknown }[]>`
      SELECT cl.name, r.customer_page FROM rewards.publications p
      JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
      JOIN rewards.campaigns c ON c.id=p.campaign_id
      JOIN rewards.clients cl ON cl.id=c.client_id AND cl.workspace_id=c.workspace_id
      WHERE p.public_key=${key}::uuid AND r.state='approved'
    `;
    return page ? reply(200, page) : unavailable();
  }
  return unavailable();
}
export async function POST(request: Request, context: RouteContext) {
  if (!enabled()) return unavailable();
  const origin = process.env.REWARDS_APP_ORIGIN;
  if (!origin || request.headers.get("origin") !== origin) return reply(403, { error: "Unrecognized origin." });
  const [area, key, action, extra] = await context.params.then(p => p.path);
  if (extra) return unavailable();
  if (trial() && (area === "review" || area === "customer") && !(await workspace())) return unavailable();
  const acceptsArt=area==="staff"&&(key==="draft"||action==="revise");
  const writeAccess=area==="staff"?await workspace():null;
  if(area==="staff"&&!writeAccess)return reply(403,{error:"Rewards staff access required."});
  const input = await body(request,acceptsArt?720000:8192);
  if (!input) return reply(400, { error: "Expected a small JSON request." });
  if (area === "review" && key && token.test(key) && !action) {
    const approve = input.decision === "approve", note = clean(input.note,2000);
    if (!approve && (input.decision !== "changes" || !note)) return reply(400, {error:"Choose a decision and include feedback when requesting changes."});
    const [result] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT rewards.decide(${hash(key)},${approve},${note}) AS ok`;
    return result?.ok ? reply(200,{ approved:approve }) : unavailable();
  }
  if (area === "customer" && key && uuid.test(key) && !action) {
    const email = clean(input.email,254).toLowerCase();
    if(trial()&&!email.endsWith("@example.com"))return reply(400,{error:"Use an @example.com address during staff testing."});
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400,{error:"Enter a valid email address."});
    return prisma.$transaction(async tx=>{
      const [page]=await tx.$queryRaw<{campaign_id:string;revision:number;customer_page:Record<string,unknown>}[]>`SELECT p.campaign_id,p.revision,r.customer_page FROM rewards.publications p
          JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
          WHERE p.public_key=${key}::uuid AND r.state='approved' FOR SHARE OF p`;
      if(!page)return unavailable();
      const rules=config(page.customer_page);
      if(!rules)return unavailable();
      const result=entry(rules,input);
      if(!result)return reply(400,{error:"Complete the campaign entry and check its eligibility rules."});
      const code=result.state==="issued"?mint():null;
      const dedupe=rules.type==="Loyalty"?result.proof.toLowerCase():email;
      const inserted=await tx.$queryRaw<{id:string}[]>`
        INSERT INTO rewards.entries(campaign_id,revision,email,dedupe_key,proof,feedback,purchase_total,state,reward,code_hash,expires_at)
        VALUES(${page.campaign_id}::uuid,${page.revision},${email},${dedupe},${result.proof||null},${result.feedback||null},${result.total},${result.state},${result.reward||null},${code?hash(code):null},${code?new Date(Date.now()+rules.days*86400000):null})
        ON CONFLICT DO NOTHING RETURNING id`;
      if(!inserted.length)return conflict();
      return reply(200,{joined:true,state:result.state,...(code?{code,reward:result.reward}: {})});
    });
  }
  if (area !== "staff") return unavailable();
  const access = writeAccess;
  if (!access) return reply(403, { error: "Rewards staff access required." });
  if (key === "draft" && !action) {
    const client=clean(input.clientId,36), rules=config(input);
    if(trial()&&client!=="bd2bea56-877a-4c20-8bde-f0163a328c81")return unavailable();
    if (!uuid.test(client) || !rules) return reply(400, {error:"Pick a client and provide a campaign title and description."});
    const {title}=rules; const page=JSON.stringify(rules);
    const [created] = await prisma.$queryRaw<{campaign_id:string}[]>`
      WITH campaign AS (
       INSERT INTO rewards.campaigns(workspace_id,client_id,title)
       SELECT workspace_id,id,${title} FROM rewards.clients WHERE id=${client}::uuid
       AND workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId})
       RETURNING id
      ) INSERT INTO rewards.revisions(campaign_id,revision,customer_page)
        SELECT id,1,${page}::jsonb FROM campaign RETURNING campaign_id
    `;
    return created ? reply(201,{campaignId:created.campaign_id, revision:1}) : unavailable();
  }
  if (!key || !uuid.test(key)) return unavailable();
  return prisma.$transaction(async tx => {
    const [locked] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM rewards.campaigns WHERE id=${key}::uuid
      AND workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId}) FOR UPDATE`;
    if (!locked) return unavailable();
    const [latest] = await tx.$queryRaw<State[]>`SELECT revision,state,customer_page,client_note FROM rewards.revisions
      WHERE campaign_id=${key}::uuid ORDER BY revision DESC LIMIT 1 FOR UPDATE`;
    if (!latest || input.revision !== latest.revision) return conflict();
    if(action==="redeem"){
      const code=clean(input.code,120);
      const [redeemed]=await tx.$queryRaw<{ok:boolean}[]>`SELECT rewards.redeem(${access.id},${access.userId},${key}::uuid,${hash(code)}) AS ok`;
      return redeemed?.ok?reply(200,{redeemed:true}):conflict();
    }
    if(action==="verify"){
      const id=clean(input.entryId,36);
      if(!uuid.test(id))return unavailable();
      const [row]=await tx.$queryRaw<{email:string;state:string;revision:number;customer_page:Record<string,unknown>}[]>`
        SELECT e.email,e.state,e.revision,r.customer_page FROM rewards.entries e JOIN rewards.revisions r
        ON r.campaign_id=e.campaign_id AND r.revision=e.revision
        WHERE e.campaign_id=${key}::uuid AND e.id=${id}::uuid FOR UPDATE OF e`;
      if(!row)return unavailable();
      const rules=config(row.customer_page);if(!rules)return conflict();
      if(rules.type==="Event"&&row.state==="registered"){
        await tx.$executeRaw`UPDATE rewards.entries SET state='checked_in' WHERE id=${id}::uuid`;
        return reply(200,{checkedIn:true});
      }
      if(row.state!=="pending"||!["Loyalty","Referral"].includes(rules.type))return conflict();
      if(rules.type==="Loyalty"){
        const [count]=await tx.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM rewards.entries
          WHERE campaign_id=${key}::uuid AND revision=${row.revision} AND email=${row.email}
          AND state IN ('counted','issued','redeemed')`;
        if((count.n+1)%rules.stamps!==0){
          await tx.$executeRaw`UPDATE rewards.entries SET state='counted' WHERE id=${id}::uuid`;
          return reply(200,{stampRecorded:true});
        }
      }
      const code=mint();
      const expires=new Date(Date.now()+rules.days*86400000);
      await tx.$executeRaw`UPDATE rewards.entries SET state='issued',code_hash=${hash(code)},expires_at=${expires} WHERE id=${id}::uuid`;
      return reply(200,{code,reward:rules.reward});
    }
    if (action === "revise") {
      const rules=config({...latest.customer_page as Record<string,unknown>,...input});
      if (!rules) return reply(400,{error:"Provide a campaign title and description."});
      const {title}=rules; const page=JSON.stringify(rules);
      await tx.$executeRaw`UPDATE rewards.revisions SET state='draft',review_hash=NULL,review_expires_at=NULL
        WHERE campaign_id=${key}::uuid AND state='in_review'`;
      await tx.$executeRaw`INSERT INTO rewards.revisions(campaign_id,revision,customer_page)
        VALUES(${key}::uuid,${latest.revision+1},${page}::jsonb)`;
      await tx.$executeRaw`UPDATE rewards.campaigns SET title=${title} WHERE id=${key}::uuid`;
      return reply(201,{revision:latest.revision+1});
    }
    if (action === "review") {
      if (!["draft","in_review","changes_requested"].includes(latest.state)) return conflict();
      const secret = randomBytes(32).toString("base64url");
      await tx.$executeRaw`UPDATE rewards.revisions SET state='in_review',review_hash=${hash(secret)},
        review_expires_at=clock_timestamp()+interval '48 hours',client_note=NULL,decision_at=NULL
        WHERE campaign_id=${key}::uuid AND revision=${latest.revision}`;
      return reply(201,{reviewPath:"/rewards-review/"+secret});
    }
    if (action === "publish") {
      const [published] = await tx.$queryRaw<{key:string|null}[]>`SELECT rewards.publish(${access.id},${access.userId},
        ${key}::uuid,${latest.revision}) AS key`;
      return published?.key ? reply(200,{customerPath:"/rewards-campaign/"+published.key}) : conflict();
    }
    return unavailable();
  });
}

