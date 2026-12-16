import { integrationCompany, integrationCompanyNames, type IntegrationCompany } from "@/lib/integration-companies";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const GOOGLE_REPORT_KEY = "internal_google_ads_reports_v1";
export const GOOGLE_REPORT_ACCOUNT = "4209975325";
const metric = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s);
export const companyGoogleReportSchema = z.object({
  accountId: z.string().regex(/^\d{10}$/), collectedAt: z.iso.datetime(),
  dateStart: day, dateEnd: day, currency: z.literal("USD"), timeZone: z.string().min(1).max(100),
  campaigns: z.array(z.object({
    id: z.string().regex(/^\d{1,30}$/), name: z.string().max(300), status: z.enum(["ENABLED", "PAUSED", "REMOVED"]),
    impressions: metric.int(), clicks: metric.int(), costMicros: metric, conversions: metric,
  }).strict()).max(200),
}).strict().superRefine((v,ctx) => {
  const duration = Date.parse(v.dateEnd) - Date.parse(v.dateStart);
  if (duration < 0 || duration > 31 * 86400_000) ctx.addIssue({code:"custom",message:"Invalid reporting period"});
  if(new Set(v.campaigns.map(c=>c.id)).size!==v.campaigns.length) ctx.addIssue({code:"custom",message:"Duplicate campaigns"});
});
export const googleReportSchema=companyGoogleReportSchema.refine(r=>r.accountId===GOOGLE_REPORT_ACCOUNT,{message:"Wrong company account"});
export type GoogleReport = z.infer<typeof companyGoogleReportSchema>;
export const googleReportConfigSchema = z.object({
  hash:z.string().regex(/^[a-f0-9]{64}$/), issuedAt:z.iso.datetime(), expiresAt:z.iso.datetime(), revoked:z.boolean(),
  entityId:integrationCompany.optional(),accountId:z.string().regex(/^\d{10}$/).optional(),
  report:companyGoogleReportSchema.nullable(), receivedAt:z.iso.datetime().nullable(),
}).strict().superRefine((config,ctx)=>{const entity=config.entityId||'abstract',account=config.accountId||(entity==='abstract'?GOOGLE_REPORT_ACCOUNT:'');if(!/^\d{10}$/.test(account)||(entity==='abstract'&&account!==GOOGLE_REPORT_ACCOUNT)||(entity!=='abstract'&&account===GOOGLE_REPORT_ACCOUNT)||config.report&&config.report.accountId!==account)ctx.addIssue({code:'custom',message:'Wrong company report account'});});
export type GoogleReportConfig = z.infer<typeof googleReportConfigSchema>;
export function newGoogleReportAccess(now=new Date(),entityId:IntegrationCompany="abstract",accountId=GOOGLE_REPORT_ACCOUNT) {
  if(!/^\d{10}$/.test(accountId)||(entityId!=="abstract"&&accountId===GOOGLE_REPORT_ACCOUNT)||(entityId==="abstract"&&accountId!==GOOGLE_REPORT_ACCOUNT))throw Error("Choose this company's own Google Ads account.");
  const token=`suite_gads.${entityId}.${randomBytes(32).toString("base64url")}`;
  const config:GoogleReportConfig={entityId,accountId,hash:createHash("sha256").update(token).digest("hex"),issuedAt:now.toISOString(),expiresAt:new Date(now.getTime()+90*86400_000).toISOString(),revoked:false,report:null,receivedAt:null};
  return {token,config};
}
export function validGoogleReportAccess(authorization:string|null,config:GoogleReportConfig,now=new Date()) {
  if(config.revoked||Date.parse(config.expiresAt)<=now.getTime())return false;
  const token=/^Bearer (suite_gads\.(?:abstract|takemore|venture)\.[A-Za-z0-9_-]{43})$/.exec(authorization||"")?.[1];
  if(googleReportCompany(authorization)!==(config.entityId||"abstract"))return false;
  return !!token&&timingSafeEqual(createHash("sha256").update(token).digest(),Buffer.from(config.hash,"hex"));
}
export function googleReportCompany(authorization:string|null):IntegrationCompany|null {const id=/^Bearer suite_gads\.(abstract|takemore|venture)\.[A-Za-z0-9_-]{43}$/.exec(authorization||'')?.[1];return id?integrationCompany.parse(id):null;}
export function validateGoogleReportTime(report:GoogleReport,now=new Date()) {
  const age=now.getTime()-Date.parse(report.collectedAt);
  return age>=-300_000&&age<=3600_000&&Date.parse(report.dateEnd)<=now.getTime()+86400_000;
}
export function publicGoogleReport(config:GoogleReportConfig|null,revision:number,now=new Date()) {
  return {revision,accountId:config?.accountId||(config?.entityId&&config.entityId!=="abstract"?null:GOOGLE_REPORT_ACCOUNT),expiresAt:config?.expiresAt,receivedAt:config?.receivedAt,
    state:!config?"not_connected":config.revoked?"revoked":Date.parse(config.expiresAt)<=now.getTime()?"expired":!config.receivedAt?"awaiting_report":now.getTime()-Date.parse(config.receivedAt)>2*86400_000?"stale":"receiving_reports",
    report:config?.revoked?null:config?.report??null,adChangesEnabled:false};
}
/** Fixed destination and account; AdsApp is used only for report reads. No mutation calls. */
export function googleAdsReportScript(token:string,accountId=GOOGLE_REPORT_ACCOUNT) {
  const entityId=googleReportCompany(`Bearer ${token}`);if(!entityId||!/^\d{10}$/.test(accountId)||(entityId!=="abstract"&&accountId===GOOGLE_REPORT_ACCOUNT)||(entityId==="abstract"&&accountId!==GOOGLE_REPORT_ACCOUNT))throw Error("Invalid report key or company account");
  const company=integrationCompanyNames[entityId];
  return `// ${company} — Google Ads reporting only. No ad or budget changes.
// Install in customer ${accountId}. Schedule daily. Key expires after 90 days.
function main() {
  var account = AdsApp.currentAccount();
  if (account.getCustomerId().replace(/-/g, '') !== '${accountId}') throw new Error('Wrong company account');
  if (account.getCurrencyCode() !== 'USD') throw new Error('Unexpected account currency');
  var rows = AdsApp.search('SELECT campaign.id, campaign.name, campaign.status, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS');
  var campaigns = [];
  while (rows.hasNext()) {
    if (campaigns.length >= 200) throw new Error('Report exceeds 200 campaigns; no partial report sent');
    var row = rows.next();
    campaigns.push({id:String(row.campaign.id),name:row.campaign.name,status:row.campaign.status,impressions:Number(row.metrics.impressions||0),clicks:Number(row.metrics.clicks||0),costMicros:Number(row.metrics.costMicros||0),conversions:Number(row.metrics.conversions||0)});
  }
  var zone = account.getTimeZone();
  // LAST_30_DAYS includes the 30 days before today, excluding today.
  var end = new Date(Date.now()-86400000), start = new Date(Date.now()-30*86400000);
  var payload = {accountId:'${accountId}',collectedAt:new Date().toISOString(),dateStart:Utilities.formatDate(start,zone,'yyyy-MM-dd'),dateEnd:Utilities.formatDate(end,zone,'yyyy-MM-dd'),currency:'USD',timeZone:zone,campaigns:campaigns};
  var response = UrlFetchApp.fetch('https://www.igleadsuite.com/api/webhooks/google-ads-report',{method:'post',contentType:'application/json',headers:{Authorization:${JSON.stringify(`Bearer ${token}`)}},payload:JSON.stringify(payload),followRedirects:false,muteHttpExceptions:true});
  if(response.getResponseCode()!==200) throw new Error('Lead Suite report was not accepted. Status '+response.getResponseCode());
  Logger.log('Company report accepted by Lead Suite. No ads or budgets changed.');
}
`;
}
