import { wakePendingImports } from "@/lib/bulk-import";
import { isNeonConfigured } from "@/lib/db";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { wakeDispatcher } from "@/lib/dispatch-scheduler";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Scheduler is not configured" }, { status: 503 });
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [dispatch,imports]=await Promise.allSettled([wakeDispatcher(),isNeonConfigured()?wakePendingImports():Promise.resolve({scheduled:0})]);
  if(dispatch.status==='rejected')return NextResponse.json({error:'Scheduler wake failed',imports:imports.status==='fulfilled'?imports.value:{error:'Import wake failed'}},{status:503});
  return NextResponse.json({...dispatch.value,imports:imports.status==='fulfilled'?imports.value:{error:'Import wake failed'}});
}
