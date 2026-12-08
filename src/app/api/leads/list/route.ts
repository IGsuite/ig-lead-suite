import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { isNeonConfigured } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { workspaceLead } from "@/lib/workspace-data";
import { listLeads } from "@/lib/lead-list";
export async function GET(request: Request) {
  const denied = await requireApiSession(); if (denied) return denied;
  if (!isNeonConfigured()) return NextResponse.json({ error: "Database pagination is not available in local demo mode" }, { status: 400 });
  try {
    const q = new URL(request.url).searchParams;
    const entityId = (await getSession())?.workspace?.entityId || undefined;
    const result = await listLeads({entityId, query:q.get("q")||"", group:q.get("group")||"all", source:q.get("source")||"all", folder:q.get("folder")||"all", cursor:q.get("cursor")||undefined });
    return NextResponse.json(entityId ? {...result,leads:result.leads.map(lead=>workspaceLead(lead,entityId)),groups:[],packages:[]} : result);
  } catch { return NextResponse.json({ error: "Unable to load lead page" }, { status: 400 }); }
}
