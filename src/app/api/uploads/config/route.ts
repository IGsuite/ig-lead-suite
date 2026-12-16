import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { blobConfigured, uploadPrefix, requireProductionBlob } from "@/lib/uploads";
export async function GET() {
  const denied = await requireApiSession(); if (denied) return denied;
  if(process.env.COMMAND_CENTER_ONLY==='true'&&!blobConfigured())return NextResponse.json({error:'Private lead uploads are not connected to Command Center yet.'},{status:503});
  requireProductionBlob();
  return NextResponse.json({ enabled: blobConfigured(), prefix: await uploadPrefix() });
}
