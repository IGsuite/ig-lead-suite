import {integrationCompany,integrationCompanyNames,canManageIntegration} from "@/lib/integration-companies";
import {IntegrationAssetConflict} from "@/lib/integration-asset-isolation";
import { NextResponse } from "next/server";
import {directRead,directAction} from '@/lib/tiktok-direct-api';
import { z } from "zod";
import { requireApiSession } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";
import { canAccessEntity } from "@/lib/acl";
import { isNeonConfigured } from "@/lib/db";
import { accountVaultConfigured } from "@/lib/account-vault";
import { fetchTiktokReport, publicTiktokState, TiktokReportError,tiktokBindingSchema,tiktokBindingFor } from "@/lib/tiktok-reporting";
import { readTiktokReport, saveTiktokReport, TiktokRecordChanged } from "@/lib/tiktok-report-store";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store, private", Pragma: "no-cache" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers }); }
export async function GET(request: Request) {
  const denied = await requireApiSession(); if (denied) return denied;
  const session = await getSession(), entityId = new URL(request.url).searchParams.get("entityId");
  if (!entityId || !canAccessEntity(session, entityId)) return json({ error: "Choose a company you can access." }, 403);
  if (!integrationCompany.safeParse(entityId).success) return json({ supported: false, state: "needs_setup", snapshot: null });
  if (!isNeonConfigured()) return json({ error: "The CRM database is required." }, 503);
  if(new URL(request.url).searchParams.get('source')==='direct'){
    if(entityId!=='abstract')return json({error:'This direct connection belongs only to Abstract.'},403);
    try{return await directRead(session);}catch{return json({error:'Direct reporting storage is not ready. The owner must finish setup.'},503);}
  }
  try {
    const { row, stored } = await readTiktokReport(integrationCompany.parse(entityId));
    return json({ supported: true, entityId,company:integrationCompanyNames[integrationCompany.parse(entityId)],binding:stored?tiktokBindingFor(stored):null,isAdmin: canManageIntegration(session,entityId), vaultConfigured: accountVaultConfigured(), ...publicTiktokState(stored, row?.revision ?? 0) });
  } catch { return json({ error: "Protected TikTok reporting storage could not be opened." }, 503); }
}
const input = z.discriminatedUnion("action", [
  z.object({ entityId: integrationCompany, action: z.literal("connect"), revision: z.number().int().min(0), apiKey: z.string().trim().min(8).max(512), binding:tiktokBindingSchema.optional(),approvedScope: z.enum(["abstract_tiktok_reporting_daily","company_tiktok_reporting_daily"]) }).strict(),
  z.object({ entityId: integrationCompany, action: z.enum(["refresh", "disconnect"]), revision: z.number().int().min(0) }).strict(),
]);
export async function POST(request: Request) {
  const denied = await requireApiSession(); if (denied) return denied;
  const session = await getSession();
  if (!session || request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Owner access on this website is required." }, 403);
  const raw = await request.text(); if (Buffer.byteLength(raw) > 5000) return json({ error: "Connection request is too large." }, 413);
  try{const candidate=JSON.parse(raw);if(typeof candidate.action==='string'&&candidate.action.endsWith('_direct'))return directAction(request,candidate,session);}catch{}
  let body; try { body = input.parse(JSON.parse(raw)); } catch { return json({ error: "Check the connection fields and reporting approval." }, 400); }
  if(body.action==="connect"&&body.entityId!=="abstract"&&body.approvedScope!=="company_tiktok_reporting_daily")return json({error:"Approve reporting for the selected company."},400);
  if(!canManageIntegration(session,body.entityId,true))return json({error:"Owner access to this company required."},403);
  if (!isNeonConfigured() || !accountVaultConfigured()) return json({ error: "Protected account storage is required." }, 503);
  try {
    const { row, stored } = await readTiktokReport(body.entityId), actor = session?.email || "Local owner";
    if ((row?.revision ?? 0) !== body.revision) throw new TiktokRecordChanged();
    if (body.action !== "connect" && (!stored || stored.revoked)) return json({ error: "Connect TikTok reporting first." }, 400);
    if (body.action === "disconnect") {
      await saveTiktokReport({ ...stored!, apiKey: "", revoked: true }, body.revision, actor, "TikTok reporting disconnected locally. Stored Windsor key cleared; revoke access in Windsor separately.");
    } else {
      const binding=body.action==='connect'?tiktokBindingFor({entityId:body.entityId,binding:body.binding}):tiktokBindingFor(stored!);
      const apiKey = body.action === "connect" ? body.apiKey : stored!.apiKey;
      let snapshot;
      try { snapshot = await fetchTiktokReport(apiKey,fetch,new Date(),binding); }
      catch (error) {
        if (body.action === "refresh") await saveTiktokReport({ ...stored!, lastFailureAt: new Date().toISOString() }, body.revision, actor, "TikTok report refresh failed. The previous dated report is retained.");
        throw error;
      }
      await saveTiktokReport({ entityId: body.entityId,binding, apiKey, revoked: false, snapshot }, body.revision, actor, "Company TikTok report verified and saved. Daily reporting checks enabled; posting, advertising and message sending remain disabled.");
    }
    const current = await readTiktokReport(body.entityId);
    return json(publicTiktokState(current.stored, current.row?.revision ?? 0));
  } catch (error) {
    if(error instanceof IntegrationAssetConflict)return json({error:error.message},409);
    if (error instanceof TiktokRecordChanged) return json({ error: "The connection changed. Reload before saving." }, 409);
    if (error instanceof TiktokReportError) return json({ error: error.message }, 422);
    return json({ error: "TikTok reporting could not save. Check protected storage." }, 503);
  }
}
