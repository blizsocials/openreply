import { NextRequest, NextResponse } from "next/server";
import { sendLeadToAcademy, type AcademyChannelLead } from "@/lib/academy/intake";
import { generate, generateFromYoutube } from "@/lib/growth/ai";
import { sendEmail } from "@/lib/notify/email";
import { cleanPublishedVideos } from "@/lib/publishing/clean-videos";
import { fromWorker, type WebJob } from "@/lib/ops/ask-web";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Only our own worker can use this: see lib/ops/ask-web.ts. */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!fromWorker(req.headers.get("x-bliz-at"), req.headers.get("x-bliz-sign"), body)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const { job, data: d } = JSON.parse(body) as { job: WebJob; data: Record<string, unknown> };
    const o = (d.opts ?? {}) as { deadlineMs?: number; timeoutMs?: number };
    const data = job === "ai" ? await generate(String(d.prompt), { ...o, deadlineMs: Math.min(o.deadlineMs ?? 50_000, 50_000) })
      : job === "watch" ? await generateFromYoutube(String(d.url), String(d.prompt), { timeoutMs: Math.min(o.timeoutMs ?? 50_000, 50_000) })
      : job === "email" ? (await sendEmail(d.to as string[], String(d.subject), String(d.text), d.html as string | undefined), true)
      : job === "academy" ? await sendLeadToAcademy(d.lead as AcademyChannelLead)
      : job === "clean" ? await cleanPublishedVideos()
      : null;
    return NextResponse.json({ success: true, data });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "That did not work." });
  }
}
