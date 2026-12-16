import { NextResponse } from "next/server";
import { companyGoogleReportSchema,googleReportCompany,GOOGLE_REPORT_ACCOUNT,validGoogleReportAccess,validateGoogleReportTime } from "@/lib/google-ads-reporting";
import { changeGoogleReportConfig } from "@/lib/google-ads-report-store";
export const runtime="nodejs";
export async function POST(request:Request) {
  const entityId=googleReportCompany(request.headers.get("authorization"));if(!entityId)return NextResponse.json({error:"Unauthorized"},{status:403});
  const raw=await request.text();if(Buffer.byteLength(raw)>100_000)return NextResponse.json({error:"Too large"},{status:413});
  let report;try{report=companyGoogleReportSchema.parse(JSON.parse(raw));if(!validateGoogleReportTime(report))throw Error();}catch{return NextResponse.json({error:"Invalid report"},{status:400});}
  try{
    await changeGoogleReportConfig((config)=>{
      if(!config||report.accountId!==(config.accountId||GOOGLE_REPORT_ACCOUNT)||!validGoogleReportAccess(request.headers.get("authorization"),config))throw Error("denied");
      if(config.receivedAt&&Date.now()-Date.parse(config.receivedAt)<60_000)throw Error("rate");
      if(config.report&&Date.parse(report.collectedAt)<=Date.parse(config.report.collectedAt))throw Error("old");
      return {...config,report,receivedAt:new Date().toISOString()};
    },"Google Ads report bridge",undefined,entityId);
    return NextResponse.json({accepted:true},{headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({error:"Report not accepted. Check access, expiry and last report time."},{status:403});}
}
