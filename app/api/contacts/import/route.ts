import { NextRequest } from "next/server";
import { parseCsv, upsertContact } from "@/lib/growth/contacts";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// POST { csv, instagramAccountId, tags[], emailConsent, whatsappOptIn }
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    const rows = parseCsv(String(b.csv ?? ""));
    if (!rows.length) return bad("The file has no rows");
    if (rows.length > 20000) return bad("Import up to 20,000 rows at a time");
    // Consent needs a record of where it came from (Nigeria's NDPA), so a
    // bought or scraped list can't be marked as agreed by ticking a box.
    const consentSource = String(b.consentSource ?? "").trim().slice(0, 200);
    if (b.emailConsent && consentSource.length < 4) return bad("Say where these people agreed to emails (for example: website signup form)");
    let n = 0;
    for (const r of rows) {
      const name = r.name || [r.first_name, r.last_name].filter(Boolean).join(" ");
      if (!name && !r.email && !r.phone && !r.whatsapp) continue;
      await upsertContact({
        workspaceId: ws, instagramAccountId: b.instagramAccountId || null, name, email: r.email, phone: r.phone || r.whatsapp,
        instagramUsername: r.instagram?.replace(/^@/, "") || null, tags: [...(b.tags ?? []), ...(r.tags ? r.tags.split(/[;|]/) : [])],
        source: "import", emailConsent: !!b.emailConsent, whatsappOptIn: !!b.whatsappOptIn,
        activity: { kind: "import", summary: b.emailConsent ? `Imported from a spreadsheet; email consent: ${consentSource}` : "Imported from a spreadsheet" },
      });
      n++;
    }
    return ok({ imported: n });
  });
}
