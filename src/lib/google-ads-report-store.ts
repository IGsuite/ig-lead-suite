import { integrationCompany, type IntegrationCompany } from "@/lib/integration-companies";
import {assertIntegrationAssetsAvailable} from "@/lib/integration-asset-isolation";
import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/db";
import { decryptAccountPassword, encryptAccountPassword } from "@/lib/account-vault";
import { GOOGLE_REPORT_KEY, googleReportConfigSchema, type GoogleReportConfig } from "@/lib/google-ads-reporting";
export async function readGoogleReportConfig(entityId:IntegrationCompany="abstract") {
  const row=await getPrisma().companyAccountCredential.findUnique({where:{entityId_key:{entityId,key:GOOGLE_REPORT_KEY}}});
  integrationCompany.parse(entityId);const config=row?googleReportConfigSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,GOOGLE_REPORT_KEY))):null;
  if(config&&(config.entityId||'abstract')!==entityId)throw Error('Wrong company report record');return {row,config};
}
export async function changeGoogleReportConfig(change:(config:GoogleReportConfig|null,revision:number)=>GoogleReportConfig,actor:string,message?:string,entityId:IntegrationCompany="abstract") {
  return getPrisma().$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"google-report:all-companies"}))::text`;
    const where={entityId_key:{entityId,key:GOOGLE_REPORT_KEY}};
    const old=await tx.companyAccountCredential.findUnique({where});
    const config=old?googleReportConfigSchema.parse(JSON.parse(decryptAccountPassword(old.encryptedValue,entityId,GOOGLE_REPORT_KEY))):null;
    if(config&&(config.entityId||"abstract")!==entityId)throw Error("Wrong company report record");
    const next=googleReportConfigSchema.parse(change(config,old?.revision??0));
    if((next.entityId||"abstract")!==entityId)throw Error("Wrong company report record");
    await assertIntegrationAssetsAvailable(tx,entityId,GOOGLE_REPORT_KEY,next);
    const encryptedValue=encryptAccountPassword(JSON.stringify(next),entityId,GOOGLE_REPORT_KEY);
    const saved=await tx.companyAccountCredential.upsert({where,create:{id:randomUUID(),entityId,key:GOOGLE_REPORT_KEY,encryptedValue,updatedBy:actor},update:{encryptedValue,revision:{increment:1},updatedBy:actor}});
    if(message)await tx.companySetupEvent.create({data:{id:randomUUID(),entityId,itemKey:"google_ads",message}});
    return {config:next,revision:saved.revision};
  });
}
