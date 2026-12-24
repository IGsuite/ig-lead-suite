import {integrationCompany} from "@/lib/integration-companies";
import { getPrisma } from "@/lib/db";
import { decryptAccountPassword, encryptAccountPassword } from "@/lib/account-vault";
import { META_CREDENTIAL_KEY, metaStoredSchema, verifyMetaReporting } from "@/lib/meta-reporting";
import { GOOGLE_REPORT_KEY, googleReportConfigSchema } from "@/lib/google-ads-reporting";
import { N8N_CREDENTIAL_KEY, n8nConfigSchema } from "@/lib/n8n-connection";
import { TIKTOK_REPORT_KEY, tiktokStoredSchema,tiktokBindingFor, fetchTiktokReport } from "@/lib/tiktok-reporting";
import { companyEmailReadiness, companySmsReadiness } from "@/lib/go-live-providers";
import { credentialHealth, reportHealth, connectionEventChange, DAY, type ConnectionFinding } from "@/lib/connection-health";
import {syncMetaOrganic} from "@/lib/meta-organic-store";
import {syncDirectTiktok,readDirectPublic} from '@/lib/tiktok-direct-store';
import {renewAbstractMeta} from '@/lib/meta-token-renewal';
import {organicDeliveryFindings} from '@/lib/organic-delivery';

/** Only existing company mappings and fixed read-only provider endpoints are used.
 * Authorized existing Meta/TikTok access may renew. No login passwords or dispatch functions are used. */
export async function monitorConnections(now = new Date()) {
  let directState='not_connected';
  try{await syncDirectTiktok();directState=(await readDirectPublic()).state;}catch{directState='unavailable';}
  const db = getPrisma();
  const companies = await db.entity.findMany({select: {id:true,domain:true,phoneNumbers:true}});
  const findings: ConnectionFinding[] = [];
  if(!['not_connected','unavailable'].includes(directState))findings.push({entityId:'abstract',key:'tiktok_direct',itemKey:'tiktok',title:'Direct TikTok reporting',state:directState==='verified'?'healthy':'action_needed',detail:directState==='verified'?'Abstract public videos and engagement results passed a direct read. Exact public video IDs reconcile saved schedules.':'Direct reporting is not production-verified. Open Abstract TikTok reporting for setup or dated results.'});
  for (const company of companies) {
    const entityId = company.id;
    const add = (key:string,itemKey:string,title:string,health:Pick<ConnectionFinding,"state"|"detail">) => findings.push({entityId,key,itemKey,title,...health});
    const rows = await db.companyAccountCredential.findMany({where:{entityId,key:{in:[META_CREDENTIAL_KEY,GOOGLE_REPORT_KEY,N8N_CREDENTIAL_KEY,TIKTOK_REPORT_KEY]}},select:{id:true,key:true,encryptedValue:true,revision:true}});
    for (const row of rows) {
      if (row.key === TIKTOK_REPORT_KEY) {
        if(entityId==='abstract'&&directState==='verified'){add('tiktok','tiktok','TikTok reporting',{state:'healthy',detail:'Abstract direct TikTok reads are verified; the legacy Windsor connection is not used for these results.'});continue;}
        try {
          integrationCompany.parse(entityId);
          const config = tiktokStoredSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,row.key)));
          if(config.entityId!==entityId)throw Error("Wrong company record");
          let next = config;
          let health: Pick<ConnectionFinding,"state"|"detail">;
          if (config.revoked) health = {state:"action_needed",detail:"TikTok reporting is disconnected locally. Reconnect in Social media → TikTok reporting when ready."};
          else {
            try {
              const snapshot = await fetchTiktokReport(config.apiKey,fetch,now,tiktokBindingFor(config));
              const {lastFailureAt: _previousFailure,...retained}=config;void _previousFailure;
              next = {...retained,revoked:false,snapshot};
              health = {state:"healthy",detail:"The selected company's TikTok account passed a live read check. Recent account totals were saved; advertising remains disabled."};
            } catch {
              next = {...config,lastFailureAt:now.toISOString()};
              health = {state:"action_needed",detail:"TikTok reporting could not refresh through Windsor. Check access, the selected account and plan limits. The last dated report is retained."};
            }
            const saved = await db.companyAccountCredential.updateMany({where:{id:row.id,revision:row.revision},data:{encryptedValue:encryptAccountPassword(JSON.stringify(next),entityId,row.key),revision:{increment:1},updatedBy:"connection-monitor"}});
            if (!saved.count) continue;
          }
          add("tiktok","tiktok","TikTok reporting",health);
        } catch { add("tiktok","tiktok","TikTok reporting",{state:"action_needed",detail:"The protected TikTok record cannot be read or belongs to an unsupported company."}); }
        continue;
      }
      const kind = row.key === META_CREDENTIAL_KEY ? "meta" : row.key === GOOGLE_REPORT_KEY ? "google" : "n8n";
      const item = kind === "meta" ? "facebook" : kind === "google" ? "google_ads" : "n8n";
      const title = kind === "meta" ? "Meta reporting" : kind === "google" ? "Google Ads reports" : "n8n notice access";
      try {
        const raw: unknown = JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,row.key));
        if (kind === "meta") {
          // Each record retains its own verified company assets.
          integrationCompany.parse(entityId);
          let config = metaStoredSchema.parse(raw);if(config.entityId!==entityId)throw Error("Wrong company record");
          let sourceRevision=row.revision;
          if(entityId==='abstract'&&!config.revoked){
            const renewal=await renewAbstractMeta(config,fetch,now);
            if(renewal.attempted){
              const saved=await db.companyAccountCredential.updateMany({where:{id:row.id,revision:sourceRevision},data:{encryptedValue:encryptAccountPassword(JSON.stringify(renewal.config),entityId,row.key),revision:{increment:1},updatedBy:'connection-monitor'}});
              if(!saved.count)continue;sourceRevision++;config=renewal.config;
            }
            add('meta_renewal','facebook','Automatic Meta access renewal',{state:renewal.failed?'warning':'healthy',detail:renewal.failed?'Automatic renewal needs attention. Existing valid access is retained; the monitor retries after one day. Reconnect if Meta requires account verification.':'Automatic renewal is enabled for Abstract’s existing reporting permissions. Access is renewed before expiry; no publishing or messaging permissions are added.'});
          }
          let health = credentialHealth({...config,expiresAt:config.snapshot.expiresAt},now);
          if (health.state !== "action_needed") {
            try {
              const snapshot = await verifyMetaReporting(config,fetch,now);
              const {lastFailureAt: _failure, ...retained} = config;
              void _failure;
              // CAS prevents a concurrent disconnect or replacement from being overwritten.
              const saved = await db.companyAccountCredential.updateMany({where:{id:row.id,revision:sourceRevision},data:{encryptedValue:encryptAccountPassword(JSON.stringify({...retained,snapshot}),entityId,row.key),revision:{increment:1},updatedBy:"connection-monitor"}});
              if (!saved.count) continue;
              if (health.state === "healthy") health = {state:"healthy",detail:"The expected company Page and configured reporting assets passed a live read check."};
            } catch {
              const saved=await db.companyAccountCredential.updateMany({where:{id:row.id,revision:sourceRevision},data:{encryptedValue:encryptAccountPassword(JSON.stringify({...config,lastFailureAt:now.toISOString()}),entityId,row.key),revision:{increment:1},updatedBy:"connection-monitor"}});
              if(!saved.count)continue;
              health = {state:"action_needed",detail:"Meta could not verify reporting access. Review the selected company assets, permissions and credential; a temporary provider outage is also possible."};
            }
          }
          add(kind,item,title,health);
          try{await syncMetaOrganic(entityId,"connection-monitor",now);}catch{add("organic","facebook","Direct organic posts and results",{state:"action_needed",detail:"Direct Meta post checks could not save. Review Organic calendar and the company connection."});}
        } else if (kind === "google") {
          integrationCompany.parse(entityId);
          const config = googleReportConfigSchema.parse(raw);if((config.entityId||"abstract")!==entityId)throw Error("Wrong company record");const validity = credentialHealth(config,now);
          add(kind,item,title,validity.state === "healthy" ? reportHealth(config,now) : validity);
        } else {
          const config = n8nConfigSchema.parse(raw), health = credentialHealth(config,now);
          const tested = await db.companySetupEvent.findFirst({where:{entityId,id:{startsWith:`n8n:${entityId}:connection_test:`},createdAt:{gte:new Date(config.issuedAt)}},select:{id:true}});
          // Event-driven workflows can legitimately be idle. No invented heartbeat timeout.
          add(kind,item,title,health.state !== "healthy" ? health : !tested ? {state:"action_needed",detail:"A notice key exists but its connection test has not reached Lead Suite."} : {...health,detail:"The tested workflow-notice key is valid. This check does not prove that idle n8n workflows are running."});
        }
      } catch { add(kind,item,title,{state:"action_needed",detail:"The protected connection record cannot be read or does not match a supported company. Ask the owner to repair the connection."}); }
    }
    // Removing a credential must not silently remove a previously monitored connection.
    const oldConnections = await db.companySetupEvent.findMany({where:{entityId,id:{in:[`connection:${entityId}:meta`,`connection:${entityId}:google`,`connection:${entityId}:n8n`,`connection:${entityId}:tiktok`]}},select:{id:true}});
    for (const old of oldConnections) {
      const key=old.id.split(":").at(-1)!;
      if (!findings.some(f=>f.entityId===entityId&&f.key===key)) add(key,key==="meta"?"facebook":key==="google"?"google_ads":key==="tiktok"?"tiktok":"n8n","Stored connection",{state:"action_needed",detail:"A previously monitored connection record is missing. Reconnect this company."});
    }
    const setup = await db.companySetupItem.findMany({where:{entityId,key:{in:["email","sms"]}},select:{key:true,status:true}});
    for (const channel of ["email","sms"] as const) {
      const item = setup.find(s=>s.key===channel);
      if (!item || ["not_started","not_applicable"].includes(item.status)) continue;
      const checks = channel === "email" ? await companyEmailReadiness(company) : await companySmsReadiness(company,companies);
      for (const check of checks.filter(c=>["email-sender","email-tracking","sms-sender"].includes(c.id))) {
        add(check.id,channel,check.title,{state:check.state === "active" ? "healthy" : "action_needed",detail:check.detail});
      }
      // Sending switches and paused campaigns are deliberately not disconnection alarms.
    }
    const seo = await db.seoProject.findUnique({where:{entityId}});
    if (seo) {
      const broken = seo.automaticSync && (!process.env.AHREFS_API_KEY?.trim() || !!seo.syncError || !seo.lastCheckedAt || now.getTime()-seo.lastCheckedAt.getTime()>2*DAY);
      add("seo","ahrefs","SEO report feed",{state: !seo.automaticSync || broken ? "action_needed" : "healthy",detail:!seo.automaticSync ? "Reports are manual snapshots. Automatic SEO reporting is not connected." : broken ? "Automatic SEO reporting has no recent successful check. Review provider access and scheduled sync." : "Automatic SEO reporting has a successful recent check."});
    }
    if(entityId==='abstract'){
      const posts=await db.organicPost.findMany({where:{entityId,platform:{in:['instagram','facebook','linkedin']},status:{in:['scheduled','published','failed','unknown']},scheduledAt:{gte:new Date(now.getTime()-30*DAY)}},select:{platform:true,status:true,scheduledAt:true}});
      findings.push(...organicDeliveryFindings(entityId,posts,now));
    }
    await db.$transaction(async tx=>{
      for (const finding of findings.filter(f=>f.entityId===entityId)) {
        const id=`connection:${entityId}:${finding.key}`;
        const old=await tx.companySetupEvent.findUnique({where:{id},select:{message:true,acknowledgedAt:true}});
        const change=connectionEventChange(finding,old,now);
        if(change)await tx.companySetupEvent.upsert({where:{id},create:{id,entityId,itemKey:finding.itemKey,...change},update:change});
      }
      const heartbeat={entityId,itemKey:"website",message:"Connection monitor completed. Checks cover supported configured connectors only; saved links and passwords are not live checks.",acknowledgedAt:now,createdAt:now};
      await tx.companySetupEvent.upsert({where:{id:`connection-monitor:${entityId}`},create:{id:`connection-monitor:${entityId}`,...heartbeat},update:heartbeat});
    });
  }
  return {companies:companies.length,checks:findings.length,needsAttention:findings.filter(f=>f.state!=="healthy").length,sendsPerformed:false};
}
