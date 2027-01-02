import { createHash, randomBytes } from "node:crypto";
import { getCurrentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { isOver, makeCode, readCode,config,contact,entry} from "./campaign-rules";
import { upsertContact } from "@/lib/growth/contacts";
import { generate, aiReady } from "@/lib/growth/ai";
const TEST_CLIENT="bd2bea56-877a-4c20-8bde-f0163a328c81";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };
const refMint=()=>randomBytes(6).toString("base64url");
const slugify=(t:string)=>t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,30)||"link";
const shortId=()=>Array.from(randomBytes(5),b=>"abcdefghjkmnpqrstuvwxyz23456789"[b%31]).join("");
const SOLD=["confirmed","redeemed","checked_in"];
const firstAndInitial=(n:string|null)=>{const w=String(n||"Ambassador").trim().split(/\s+/);return w.length>1?`${w[0]} ${w[w.length-1][0].toUpperCase()}.`:w[0]};
const csvCell=(v:unknown)=>{const t=v===null||v===undefined?"":typeof v==="object"?JSON.stringify(v):String(v);return /[",\n]/.test(t)||/^[=+\-@]/.test(t)?'"'+(/^[=+\-@]/.test(t)?"'":"")+t.replaceAll('"','""')+'"':t};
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
  if (area === "ambassador" && key && /^[A-Za-z0-9_-]{6,16}$/.test(key) && !extra) {
    const [me] = await prisma.$queryRaw<{id:string;label:string;slug:string;workspace_id:string;source_campaign_id:string|null;client:string|null;payout_per_sale:number}[]>`
      SELECT l.id,l.label,l.slug,l.workspace_id,l.source_campaign_id,cl.name AS client,l.payout_per_sale FROM rewards.links l LEFT JOIN rewards.clients cl ON cl.id=l.client_id
      WHERE l.ref_code=${key} AND NOT l.archived`;
    if (!me) return unavailable();
    const [s] = await prisma.$queryRaw<{clicks:number;week_clicks:number;signups:number;week_signups:number;sales:number;week_sales:number}[]>`SELECT
      (SELECT coalesce(sum(n),0) FROM rewards.link_clicks WHERE link_id=${me.id}::uuid)::int AS clicks,
      (SELECT coalesce(sum(n),0) FROM rewards.link_clicks WHERE link_id=${me.id}::uuid AND day>(now() AT TIME ZONE 'Africa/Lagos')::date-7)::int AS week_clicks,
      (SELECT count(*) FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id WHERE c.workspace_id=${me.workspace_id} AND e.referred_by=${key})::int AS signups,
      (SELECT count(*) FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id WHERE c.workspace_id=${me.workspace_id} AND e.referred_by=${key} AND e.created_at>now()-interval '7 days')::int AS week_signups,
      (SELECT count(*) FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id WHERE c.workspace_id=${me.workspace_id} AND e.referred_by=${key} AND e.state = ANY(${SOLD}))::int AS sales,
      (SELECT count(*) FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id WHERE c.workspace_id=${me.workspace_id} AND e.referred_by=${key} AND e.state = ANY(${SOLD}) AND e.created_at>now()-interval '7 days')::int AS week_sales`;
    const board = me.source_campaign_id ? await prisma.$queryRaw<{label:string;ref_code:string;n:number}[]>`SELECT l.label,l.ref_code,
      (SELECT count(*) FROM rewards.entries e WHERE e.referred_by=l.ref_code)::int AS n FROM rewards.links l
      WHERE l.source_campaign_id=${me.source_campaign_id}::uuid AND NOT l.archived ORDER BY n DESC, l.created_at LIMIT 50` : [];
    const [src] = me.source_campaign_id ? await prisma.$queryRaw<{customer_page:Record<string,unknown>;title:string}[]>`SELECT r.customer_page,c.title FROM rewards.revisions r JOIN rewards.campaigns c ON c.id=r.campaign_id
      WHERE r.campaign_id=${me.source_campaign_id}::uuid ORDER BY r.revision DESC LIMIT 1` : [];
    type Row={label:string;ref_code:string;n:number};
    const rank = (board as Row[]).findIndex((b:Row)=>b.ref_code===key)+1;
    return reply(200, { name: me.label, client: me.client, program: src?.title||"", design: src?.customer_page||{}, link: "/go/"+me.slug, stats: s, rank,
      leaderboard: (board as Row[]).slice(0,5).map((b:Row,i:number)=>({ rank:i+1, name: b.ref_code===key?"You":firstAndInitial(b.label), n:b.n, me:b.ref_code===key })), payout: me.payout_per_sale });
  }
  if (area === "staff" && key === "links" && !extra) {
    const access = await workspace();
    if (!access) return reply(403, { error: "Rewards staff access required." });
    const links = await prisma.$queryRaw<Record<string,unknown>[]>`SELECT l.id,l.slug,l.label,l.channel,l.target,l.client_id,l.campaign_id,cl.name AS client,l.payout_per_sale,l.paid_total,l.created_at,
      (SELECT coalesce(sum(n),0) FROM rewards.link_clicks WHERE link_id=l.id)::int AS clicks,
      (SELECT count(*) FROM rewards.entries e WHERE e.referred_by=coalesce(l.ref_code,l.slug))::int AS signups,
      (SELECT count(*) FROM rewards.entries e WHERE e.referred_by=coalesce(l.ref_code,l.slug) AND e.state = ANY(${SOLD}))::int AS sales,
      (SELECT coalesce(sum(e.purchase_total),0) FROM rewards.entries e WHERE e.referred_by=coalesce(l.ref_code,l.slug) AND e.state = ANY(${SOLD}))::text AS revenue
      FROM rewards.links l LEFT JOIN rewards.clients cl ON cl.id=l.client_id WHERE l.workspace_id=${access.id} AND NOT l.archived ORDER BY l.created_at DESC LIMIT 500`;
    const days = await prisma.$queryRaw<{day:string;n:number}[]>`SELECT to_char(d,'YYYY-MM-DD') AS day,
      coalesce((SELECT sum(k.n) FROM rewards.link_clicks k JOIN rewards.links l ON l.id=k.link_id WHERE l.workspace_id=${access.id} AND k.day=d::date),0)::int AS n
      FROM generate_series((now() AT TIME ZONE 'Africa/Lagos')::date-13,(now() AT TIME ZONE 'Africa/Lagos')::date,interval '1 day') d ORDER BY d`;
    return reply(200, { links, days });
  }
  if (area === "staff" && key && uuid.test(key) && (extra === "stats" || extra === "export" || extra === "page" || extra === "people")) {
    const access = await workspace();
    if (!access) return reply(403, { error: "Rewards staff access required." });
    const [owned] = await prisma.$queryRaw<{title:string}[]>`SELECT title FROM rewards.campaigns WHERE id=${key}::uuid
      AND workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId})`;
    if (!owned) return unavailable();
    if (extra === "page") {
      const [latest] = await prisma.$queryRaw<{ customer_page: unknown; name: string }[]>`SELECT r.customer_page, cl.name FROM rewards.revisions r
        JOIN rewards.campaigns c ON c.id=r.campaign_id JOIN rewards.clients cl ON cl.id=c.client_id
        WHERE r.campaign_id=${key}::uuid ORDER BY r.revision DESC LIMIT 1`;
      return latest ? reply(200, { name: latest.name, customer_page: latest.customer_page }) : unavailable();
    }
    if (extra === "people") {
      const people = await prisma.$queryRaw`SELECT e.id,e.campaign_id,e.revision,CASE WHEN e.email LIKE 'tel:%' THEN '' ELSE e.email END AS email,e.state,e.proof,e.feedback,e.purchase_total::text AS purchase_total,e.name,e.phone,e.company,e.answers,e.reward,e.ref_code,e.referred_by,e.created_at,e.expires_at
        FROM rewards.entries e WHERE e.campaign_id=${key}::uuid ORDER BY e.created_at DESC LIMIT 1000`;
      return reply(200, { people });
    }
    if (extra === "export") {
      const rows = await prisma.$queryRaw<Record<string,unknown>[]>`SELECT created_at,name,CASE WHEN email LIKE 'tel:%' THEN '' ELSE email END AS email,phone,company,state,reward,proof AS order_ref,purchase_total::text AS amount,feedback,answers,ref_code,referred_by
        FROM rewards.entries WHERE campaign_id=${key}::uuid ORDER BY created_at`;
      const cols=["created_at","name","email","phone","company","state","reward","order_ref","amount","feedback","answers","ref_code","referred_by"];
      const csv=[cols.join(","),...rows.map((r:Record<string,unknown>)=>cols.map(c=>csvCell(r[c] instanceof Date?(r[c] as Date).toISOString():r[c])).join(","))].join("\r\n");
      const file=owned.title.replace(/[^A-Za-z0-9]+/g,"-").slice(0,60)||"campaign";
      return new Response("\ufeff"+csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="${file}-leads.csv"`,"Cache-Control":"no-store"}});
    }
    const [totals] = await prisma.$queryRaw<Record<string,number>[]>`SELECT
      (SELECT coalesce(sum(n),0)::int FROM rewards.views WHERE campaign_id=${key}::uuid) AS views,
      count(*) FILTER (WHERE state<>'advocate' AND dedupe_key NOT LIKE 'reward:%')::int AS entries,
      count(*) FILTER (WHERE dedupe_key NOT LIKE 'reward:%' AND (phone IS NOT NULL OR email NOT LIKE 'tel:%'))::int AS leads,
      count(*) FILTER (WHERE state IN ('issued','redeemed'))::int AS rewards,
      count(*) FILTER (WHERE state='redeemed')::int AS redeemed,
      count(*) FILTER (WHERE state IN ('pending','registered'))::int AS waiting,
      count(*) FILTER (WHERE state='advocate')::int AS advocates,
      count(*) FILTER (WHERE state='confirmed')::int AS referred_sales,
      coalesce(sum(purchase_total) FILTER (WHERE state IN ('redeemed','confirmed','counted') OR (state='issued' AND proof IS NOT NULL)),0)::bigint::text AS revenue
      FROM rewards.entries WHERE campaign_id=${key}::uuid`;
    const days = await prisma.$queryRaw<{day:string;views:number;entries:number}[]>`SELECT to_char(d,'YYYY-MM-DD') AS day,
      coalesce((SELECT n FROM rewards.views WHERE campaign_id=${key}::uuid AND day=d::date),0)::int AS views,
      (SELECT count(*) FROM rewards.entries WHERE campaign_id=${key}::uuid AND state<>'advocate' AND dedupe_key NOT LIKE 'reward:%' AND (created_at AT TIME ZONE 'Africa/Lagos')::date=d::date)::int AS entries
      FROM generate_series((now() AT TIME ZONE 'Africa/Lagos')::date-6,(now() AT TIME ZONE 'Africa/Lagos')::date,interval '1 day') d ORDER BY d`;
    const prizes = await prisma.$queryRaw<{reward:string;n:number}[]>`SELECT reward,count(*)::int AS n FROM rewards.entries
      WHERE campaign_id=${key}::uuid AND reward IS NOT NULL AND state IN ('issued','redeemed') GROUP BY reward ORDER BY n DESC`;
    const advocates = await prisma.$queryRaw<{name:string|null;contact:string;sales:number}[]>`SELECT a.name,coalesce(a.phone,a.email) AS contact,
      (SELECT count(*) FROM rewards.entries r WHERE r.campaign_id=a.campaign_id AND r.referred_by=a.ref_code AND r.state='confirmed')::int AS sales
      FROM rewards.entries a WHERE a.campaign_id=${key}::uuid AND a.state='advocate' ORDER BY sales DESC LIMIT 20`;
    return reply(200, { totals, days, prizes, advocates });
  }
  if (extra) return unavailable();
  if (area === "staff" && !key) {
    const access = await workspace();
    if (!access) return reply(403, { error: "Rewards staff access required." });
    const clients = await prisma.$queryRaw`SELECT id, name, instagram_account_id FROM rewards.clients
      WHERE workspace_id = ${access.id} AND rewards.can_manage(${access.id},${access.userId}) ORDER BY name`;
    const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId: access.id }, select: { id: true, username: true, name: true }, orderBy: { username: "asc" } });
    const found = await prisma.$queryRaw<Record<string, unknown>[]>`SELECT c.id, c.client_id, c.title, r.revision, r.state, r.client_note, p.public_key,
        (SELECT count(*) FROM rewards.entries e WHERE e.campaign_id=c.id AND e.dedupe_key NOT LIKE 'reward:%')::int AS people,
        (SELECT count(*) FROM rewards.entries e WHERE e.campaign_id=c.id AND e.state IN ('pending','registered'))::int AS waiting,
        (SELECT jsonb_build_object('closed',v.customer_page->'closed','endsOn',v.customer_page->'endsOn') FROM rewards.revisions v WHERE v.campaign_id=c.id AND v.revision=p.revision) AS run
      FROM rewards.campaigns c JOIN LATERAL (SELECT revision,state,client_note FROM rewards.revisions
        WHERE campaign_id=c.id ORDER BY revision DESC LIMIT 1) r ON true
      LEFT JOIN rewards.publications p ON p.campaign_id=c.id
      WHERE c.workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId}) ORDER BY c.title`;
    const campaigns = found.map(({ run, ...c }) => ({ ...c, over: !!run && isOver(run), ends_on: (run as { endsOn?: string } | null)?.endsOn ?? null, closed: (run as { closed?: boolean } | null)?.closed === true }));
    const entries=await prisma.$queryRaw`SELECT e.id,e.campaign_id,e.revision,CASE WHEN e.email LIKE 'tel:%' THEN '' ELSE e.email END AS email,e.state,e.proof,e.feedback,e.purchase_total::text AS purchase_total,e.name,e.phone,e.company,e.answers,e.reward,e.ref_code,e.referred_by,e.created_at
      FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id
      WHERE c.workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId})
      ORDER BY (e.state IN ('pending','registered')) DESC, e.created_at DESC LIMIT 250`;
    return reply(200, { clients, campaigns, entries, accounts, aiReady: aiReady() });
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
    const [page] = await prisma.$queryRaw<{ name:string; customer_page:unknown; campaign_id:string }[]>`
      SELECT cl.name, r.customer_page, p.campaign_id FROM rewards.publications p
      JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
      JOIN rewards.campaigns c ON c.id=p.campaign_id
      JOIN rewards.clients cl ON cl.id=c.client_id AND cl.workspace_id=c.workspace_id
      WHERE p.public_key=${key}::uuid AND r.state='approved'
    `;
    if (!page) return unavailable();
    if (isOver(page.customer_page)) return reply(200, { name: page.name, customer_page: page.customer_page, over: true });
    await prisma.$executeRaw`INSERT INTO rewards.views(campaign_id,day,n) VALUES(${page.campaign_id}::uuid,(now() AT TIME ZONE 'Africa/Lagos')::date,1)
      ON CONFLICT (campaign_id,day) DO UPDATE SET n=rewards.views.n+1`.catch(()=>undefined);
    return reply(200, { name: page.name, customer_page: page.customer_page });
  }
  return unavailable();
}
export async function POST(request: Request, context: RouteContext) {
  if (!enabled()) return unavailable();
  const origin = process.env.REWARDS_APP_ORIGIN;
  if (!origin || request.headers.get("origin") !== origin) return reply(403, { error: "Unrecognized origin." });
  const [area, key, action, extra] = await context.params.then(p => p.path);
  if (extra) return unavailable();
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
  if (area === "staff" && key === "links" && !action && writeAccess) {
    if (input.id) {
      if (!uuid.test(String(input.id))) return reply(400,{error:"Unknown link."});
      if (input.archive) { await prisma.$executeRaw`UPDATE rewards.links SET archived=true WHERE id=${String(input.id)}::uuid AND workspace_id=${writeAccess.id}`; return reply(200,{archived:true}); }
      const amount=Math.max(0,Math.min(100000000,Math.round(Number(input.paid)||0)));
      await prisma.$executeRaw`UPDATE rewards.links SET paid_total=paid_total+${amount} WHERE id=${String(input.id)}::uuid AND workspace_id=${writeAccess.id}`;
      return reply(200,{paid:amount});
    }
    const label=clean(input.label,80), channel=clean(input.channel,40)||"Other";
    if (!label) return reply(400,{error:"Give the link a name, like the person or the post."});
    const clientId=clean(input.clientId,36), campaignKey=clean(input.campaignKey,36), url=clean(input.url,600);
    let target="", campaignId:string|null=null;
    if (campaignKey && uuid.test(campaignKey)) {
      const [pub]=await prisma.$queryRaw<{campaign_id:string}[]>`SELECT p.campaign_id FROM rewards.publications p JOIN rewards.campaigns c ON c.id=p.campaign_id WHERE p.public_key=${campaignKey}::uuid AND c.workspace_id=${writeAccess.id}`;
      if (!pub) return reply(400,{error:"That campaign is not published yet."});
      campaignId=pub.campaign_id;
    } else if (/^https:\/\/[^\s]{4,590}$/.test(url)) target=url;
    else return reply(400,{error:"Choose a published campaign or paste a link that starts with https://"});
    if (clientId && !uuid.test(clientId)) return reply(400,{error:"Unknown client."});
    const slug=slugify(clean(input.slug,30)||label)+"-"+shortId();
    if (campaignId) target="/rewards-campaign/"+campaignKey+"?ref="+slug;
    const payout=Math.max(0,Math.min(100000000,Math.round(Number(input.payout)||0)));
    await prisma.$executeRaw`INSERT INTO rewards.links(workspace_id,client_id,slug,label,channel,target,campaign_id,payout_per_sale)
      VALUES(${writeAccess.id},${clientId||null}::uuid,${slug},${label},${channel},${target},${campaignId}::uuid,${payout})`;
    return reply(201,{slug,path:"/go/"+slug});
  }
  if (area === "customer" && key && uuid.test(key) && !action) {
    let email = clean(input.email,254).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400,{error:"Enter a valid email address."});
    return prisma.$transaction(async tx=>{
      const [page]=await tx.$queryRaw<{campaign_id:string;revision:number;customer_page:Record<string,unknown>;client_id:string;workspace_id:string;instagram_account_id:string|null;title:string}[]>`SELECT p.campaign_id,p.revision,r.customer_page,c.client_id,c.workspace_id,cl.instagram_account_id,c.title FROM rewards.publications p
          JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
          JOIN rewards.campaigns c ON c.id=p.campaign_id JOIN rewards.clients cl ON cl.id=c.client_id
          WHERE p.public_key=${key}::uuid AND r.state='approved' FOR SHARE OF p`;
      if(!page)return unavailable();
      if(isOver(page.customer_page))return reply(410,{error:"This one has ended. Follow us so you catch the next one."});
      if(page.client_id===TEST_CLIENT&&!email.endsWith("@example.com"))return reply(400,{error:"Use an @example.com address on the test client."});
      const rules=config(page.customer_page);
      if(!rules)return unavailable();
      const person=contact(rules,input);
      if(!person)return reply(400,{error:"Fill in every detail the campaign asks for, including a valid phone number."});
      if(!email&&!person.phone)return reply(400,{error:"Enter your email address or phone number."});
      if(!email)email="tel:"+person.phone;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${page.campaign_id}))`;
      const identity=person.phone||email;
      const [seen]=await tx.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM rewards.entries WHERE campaign_id=${page.campaign_id}::uuid
        AND (email=${email} OR (${person.phone||null}::text IS NOT NULL AND phone=${person.phone||null}))`;
      if(rules.eligibility!=="everyone"){
        const [history]=await tx.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM rewards.entries e JOIN rewards.campaigns c ON c.id=e.campaign_id
          WHERE c.client_id=${page.client_id}::uuid AND e.campaign_id<>${page.campaign_id}::uuid
          AND (e.email=${email} OR (${person.phone||null}::text IS NOT NULL AND e.phone=${person.phone||null}))`;
        if(rules.eligibility==="new"&&history.n>0)return reply(403,{error:"This offer is for new customers only."});
        if(rules.eligibility==="returning"&&history.n===0)return reply(403,{error:"This offer is for our returning customers. Use the number or email you used with us before."});
      }
      const ref=clean(input.ref,48);
      const referred=rules.type==="Advocates"&&!!ref;
      let attributed:string|null=null;
      if(ref&&!referred){const [link]=await tx.$queryRaw<{code:string}[]>`SELECT coalesce(ref_code,slug) AS code FROM rewards.links WHERE workspace_id=${page.workspace_id} AND (ref_code=${ref} OR slug=${ref}) AND NOT archived LIMIT 1`;attributed=link?.code||null}
      if(referred){
        const [advocate]=await tx.$queryRaw<{email:string}[]>`SELECT email FROM rewards.entries WHERE campaign_id=${page.campaign_id}::uuid AND ref_code=${ref} AND state='advocate'`;
        if(!advocate)return reply(400,{error:"This referral link is no longer valid."});
        if(advocate.email===email)return reply(400,{error:"You cannot refer yourself."});
      }
      const limit=rules.type==="Loyalty"||referred?1000:rules.type==="Advocates"?1:rules.perPerson;
      if(seen.n>=limit)return reply(409,{error:limit===1?"You have already taken part in this campaign.":"You have used all your entries for this campaign."});
      const issuedCounts=await tx.$queryRaw<{reward:string;n:number}[]>`SELECT reward,count(*)::int AS n FROM rewards.entries
        WHERE campaign_id=${page.campaign_id}::uuid AND reward IS NOT NULL AND state IN ('issued','redeemed') GROUP BY reward`;
      const used=new Map<string,number>(issuedCounts.map((r:{reward:string;n:number})=>[r.reward,r.n] as [string,number]));
      const available=rules.options.map((o,i)=>rules.stock[i]===null||(used.get(o)||0)<(rules.stock[i] as number));
      const result=entry(rules,input,available);
      if(!result)return reply(400,{error:rules.options.length&&!available.some(Boolean)?"All the prizes for this campaign have been claimed.":"Complete the campaign entry and check its eligibility rules."});
      const state=referred?"pending":result.state;
      const reward=referred?null:result.reward;
      const code=state==="issued"?makeCode():null;
      const refCode=state==="advocate"?refMint():null;
      const dedupe=rules.type==="Loyalty"?result.proof.toLowerCase():identity+"#"+(seen.n+1);
      const inserted=await tx.$queryRaw<{id:string}[]>`
        INSERT INTO rewards.entries(campaign_id,revision,email,dedupe_key,proof,feedback,purchase_total,state,reward,code_hash,expires_at,name,phone,company,answers,ref_code,referred_by)
        VALUES(${page.campaign_id}::uuid,${page.revision},${email},${dedupe},${result.proof||null},${result.feedback||null},${result.total},${state},${reward||null},${code?hash(code):null},${code?new Date(Date.now()+rules.days*86400000):null},
          ${person.name||null},${person.phone||null},${person.company||null},${Object.keys(person.answers).length?JSON.stringify(person.answers):null}::jsonb,${refCode},${referred?ref:attributed})
        ON CONFLICT DO NOTHING RETURNING id`;
      if(!inserted.length)return conflict();
      let ambassadorPath:string|undefined;
      if(refCode){
        const targetKey=typeof (rules as Record<string,unknown>).target==="string"?String((rules as Record<string,unknown>).target):key;
        const [tgt]=await tx.$queryRaw<{campaign_id:string}[]>`SELECT campaign_id FROM rewards.publications WHERE public_key=${targetKey}::uuid`;
        const payout=Number(String(rules.reward||"").replace(/[^0-9]/g,"").slice(0,9))||0;
        await tx.$executeRaw`INSERT INTO rewards.links(workspace_id,client_id,slug,label,channel,target,campaign_id,ref_code,source_campaign_id,payout_per_sale)
          VALUES(${page.workspace_id},${page.client_id}::uuid,${slugify(person.name||"ambassador")+"-"+shortId()},${(person.name||"Ambassador").slice(0,80)},'Ambassador',
          ${"/rewards-campaign/"+targetKey+"?ref="+refCode},${tgt?.campaign_id||page.campaign_id}::uuid,${refCode},${page.campaign_id}::uuid,${payout})`;
        ambassadorPath="/rewards-ambassador/"+refCode;
      }
      if(page.client_id!==TEST_CLIENT)await upsertContact({workspaceId:page.workspace_id,instagramAccountId:page.instagram_account_id,name:person.name,
        email:email.startsWith("tel:")?null:email,phone:person.phone||null,tags:["rewards",page.title.slice(0,40)],source:"rewards",whatsappOptIn:!!person.phone,
        activity:{kind:"rewards",summary:`${page.title}: ${state==="issued"?"won "+reward:state}`}}).catch(()=>undefined);
      return reply(200,{joined:true,state,...(code?{code,reward}:{}),...(refCode?{refCode,ambassadorPath}:{})});
    });
  }
  if (area !== "staff") return unavailable();
  const access = writeAccess;
  if (!access) return reply(403, { error: "Rewards staff access required." });
  if (key === "draft" && !action) {
    const client=clean(input.clientId,36), rules=config(input);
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
  if (key === "client" && !action) {
    const name = clean(input.name,160), account = clean(input.instagramAccountId,40);
    if (!name) return reply(400,{error:"Enter the client's name."});
    if (account && !(await prisma.instagramAccount.findFirst({ where: { id: account, workspaceId: access.id }, select: { id: true } }))) return unavailable();
    const [made] = await prisma.$queryRaw<{id:string}[]>`INSERT INTO rewards.clients(workspace_id,name,instagram_account_id)
      SELECT ${access.id},${name},${account||null} WHERE rewards.can_manage(${access.id},${access.userId}) RETURNING id`;
    return made ? reply(201,{clientId:made.id}) : unavailable();
  }
  if (key === "suggest" && !action) {
    const brief = clean(input.brief,600), goal = clean(input.goal,40), client = clean(input.client,160);
    if (!brief) return reply(400,{error:"Describe the business and what you want the campaign to do."});
    if (!aiReady()) return reply(503,{error:"Add GEMINI_API_KEY in Vercel to use the AI campaign builder."});
    const text = await generate(`Design one customer reward campaign for a Nigerian business${client?" called "+client:""}.
Goal: ${goal||"get leads"}. Brief: ${brief}
Choose the single best type from: Waitlist, Event, Offer, Spin wheel, Mystery box, Quiz, Reward menu, Feedback, Referral, Loyalty, Advocates.
Prizes must be affordable for the business: mostly small common prizes, one or two rare valuable ones with low stock. Prices in naira only if the brief gives them, otherwise use percentages or free items.
Reply with JSON only: {"type":string,"title":string (max 60 chars, punchy),"copy":string (max 220 chars, warm, says exactly what the customer does and gets),"reward":string (for Offer, Feedback, Referral, Loyalty, Advocates),"prizes":[{"name":string,"rarity":"common"|"uncommon"|"rare"|"very rare","stock":number|null}] (3 to 6, for wheel, box, menu or quiz),"question":string (quiz only),"answers":[string] (quiz only, same length as prizes),"fields":[string] (0 to 2 short questions worth asking these customers),"perPerson":number,"days":number,"redeemNote":string (max 160 chars),"why":string (one sentence on why this will work)}`, { json: true, temperature: 0.9, timeoutMs: 40000 });
    try { return reply(200, JSON.parse(text)); } catch { return reply(502,{error:"The AI answer was not usable. Try again."}); }
  }
  if (key === "coupon") {
    const code = readCode(clean(input.code,120));
    if (!code) return reply(400,{error:"Enter the claim code."});
    const [found] = await prisma.$queryRaw<{id:string;title:string;client:string;reward:string|null;state:string;expires_at:Date|null;name:string|null;phone:string|null}[]>`
      SELECT e.id,c.title,cl.name AS client,e.reward,e.state,e.expires_at,e.name,e.phone FROM rewards.entries e
      JOIN rewards.campaigns c ON c.id=e.campaign_id JOIN rewards.clients cl ON cl.id=c.client_id
      WHERE e.code_hash=${hash(code)} AND c.workspace_id=${access.id} AND rewards.can_manage(${access.id},${access.userId})`;
    if (!found) return reply(404,{error:"No reward matches this code."});
    const expired = !found.expires_at || found.expires_at.getTime() < Date.now();
    if (action === "redeem") {
      if (found.state !== "issued" || expired) return reply(409,{error:found.state==="redeemed"?"This code was already used.":"This code has expired."});
      const amount = Number(input.amount ?? 0);
      if (!Number.isSafeInteger(amount) || amount < 0) return reply(400,{error:"Enter the sale amount as a whole number, or leave it blank."});
      const done = await prisma.$executeRaw`UPDATE rewards.entries SET state='redeemed', purchase_total=GREATEST(purchase_total,${amount}) WHERE id=${found.id}::uuid AND state='issued'`;
      return done ? reply(200,{redeemed:true,reward:found.reward}) : reply(409,{error:"This code was already used."});
    }
    if (action) return unavailable();
    return reply(200,{reward:found.reward,campaign:found.title,client:found.client,customer:found.name,phone:found.phone,
      status:found.state==="redeemed"?"used":expired?"expired":"valid",expires:found.expires_at});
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
      const code=readCode(clean(input.code,120));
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
      if(rules.type==="Advocates"&&row.state==="pending"){
        const [referral]=await tx.$queryRaw<{referred_by:string|null}[]>`SELECT referred_by FROM rewards.entries WHERE id=${id}::uuid`;
        const [advocate]=await tx.$queryRaw<{email:string;phone:string|null;name:string|null}[]>`SELECT email,phone,name FROM rewards.entries
          WHERE campaign_id=${key}::uuid AND ref_code=${referral?.referred_by||""} AND state='advocate'`;
        if(!advocate)return conflict();
        await tx.$executeRaw`UPDATE rewards.entries SET state='confirmed',confirmed_at=now() WHERE id=${id}::uuid`;
        const code=makeCode();
        await tx.$executeRaw`INSERT INTO rewards.entries(campaign_id,revision,email,dedupe_key,state,reward,code_hash,expires_at,name,phone)
          VALUES(${key}::uuid,${row.revision},${advocate.email},${"reward:"+id},'issued',${rules.reward},${hash(code)},${new Date(Date.now()+rules.days*86400000)},${advocate.name},${advocate.phone})`;
        return reply(200,{code,reward:rules.reward,advocate:advocate.name||advocate.phone||advocate.email});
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
      const code=makeCode();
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
    if (action === "end") {
      const [changed] = await tx.$queryRaw<{campaign_id:string}[]>`UPDATE rewards.revisions r SET customer_page=CASE WHEN ${input.open === true} THEN r.customer_page-'closed' ELSE r.customer_page||'{"closed":true}'::jsonb END
        FROM rewards.publications p WHERE p.campaign_id=r.campaign_id AND p.revision=r.revision AND r.campaign_id=${key}::uuid RETURNING r.campaign_id`;
      return changed ? reply(200,{ended:input.open!==true}) : conflict();
    }
    if (action === "publish") {
      const [published] = await tx.$queryRaw<{key:string|null}[]>`SELECT rewards.publish(${access.id},${access.userId},
        ${key}::uuid,${latest.revision}) AS key`;
      return published?.key ? reply(200,{customerPath:"/rewards-campaign/"+published.key}) : conflict();
    }
    return unavailable();
  });
}

