import {draftFingerprint} from '../src/lib/campaign-draft';
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { Pool } from "pg";
import { getPrisma } from "../src/lib/db";
import { ensureSeeded } from "../src/lib/neon-store-seed";
import { enqueueCampaign, dispatchQueuedSends } from "../src/lib/send-queue";
import { createCampaign, setCampaignStatus } from "../src/lib/neon-store-ops";
import { ensureEmailCampaign } from "../src/lib/providers/campaign-setup";
import { mapCampaign, mapEntity } from "../src/lib/mappers";
import { POST as emailWebhook } from "../src/app/api/webhooks/email/route";
import { processWebhook } from "../src/lib/webhook-security";
import { reserveInboxSend, finishInboxSend, saveInbound } from "../src/lib/inbox-store";
import { subscribeAbstractSms, withdrawSmsConsent, ConsentLimitError } from "../src/lib/sms-consent-store";
import { hasSmsMarketingConsent, readSmsConsents } from "../src/lib/sms-consent";
import { mapLead } from "../src/lib/mappers";
import { saveCalendarDrafts, changeCalendarEntries, scheduleCalendarRuns, calendarRunAllowed } from "../src/lib/marketing-calendar-store";
import { calendarClock } from "../src/lib/marketing-calendar";
import { updateDraftAudience } from "../src/lib/campaign-audience";
import { AUDIENCE_NOT_SELECTED, matchesAudienceFilter } from "../src/lib/audience-filters";
import {saveManualPackage} from "../src/lib/manual-package-store";
import {manualPackageSource,matchesLeadSource} from "../src/lib/manual-packages";
import {calendarUsedContacts} from "../src/lib/calendar-audience";
import {selectLeadsForSend} from "../src/lib/rotation-select";
import {audienceContactKey} from "../src/lib/audience-filters";

test("migrated outbox persists real outcomes, deduplicates launch/webhooks, and never retries uncertain sends", { timeout: 90000 }, async () => {
  Object.assign(process.env, { NODE_ENV: "production", DATABASE_URL: "postgresql://postgres@127.0.0.1:55439/postgres", SENDING_ENABLED: "true", TELNYX_API_KEY: "test-only" });
  delete process.env.VERCEL;
  const pg = await PGlite.create();
  for (const migration of (await readdir("prisma/migrations")).filter(name => /^\d/.test(name)).sort())
    await pg.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
  const server = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 55439 });
  await server.start();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false, max: 1 });
  (globalThis as unknown as { pgPool: Pool }).pgPool = pool;
  const db = getPrisma();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    await ensureSeeded();
    const programFixture=await createCampaign({brandId:"abstract",programs:["HELOC","SBA 7(a)"],name:"Program fixture",channel:"email",subject:"Fixture",message:"No sending",volume:1,throttlePerHour:1,sourceFilter:"__audience_not_selected__",groupFilter:"all",preferUnoffered:true,preferVerified:true,mode:"own",sendWindowPreset:"any",timezone:"America/New_York",status:"draft"});
    assert.deepEqual(programFixture.programs,["HELOC","SBA 7(a)"]);
    assert.deepEqual((await db.campaign.findUniqueOrThrow({where:{id:programFixture.id}})).programs,["HELOC","SBA 7(a)"]);
    process.env.AUTH_SECRET = "consent-test-secret-only".repeat(2);
    await subscribeAbstractSms("(212) 555-0199", "https://suite.example.invalid/sms/abstract", "test-visitor");
    const signup = await db.lead.findFirstOrThrow({ where: { phone: "+12125550199" } });
    assert.equal(hasSmsMarketingConsent(mapLead(signup), "abstract"), true);
    assert.equal(hasSmsMarketingConsent(mapLead(signup), "ahava"), false);
    assert.equal(readSmsConsents(signup.smsConsents)[0].method, "web_form");
    await withdrawSmsConsent(signup.id, "abstract");
    assert.equal(hasSmsMarketingConsent(mapLead(await db.lead.findUniqueOrThrow({ where: { id: signup.id } })), "abstract"), false);
    await db.lead.update({ where: { id: signup.id }, data: { optedOut: true } });
    await subscribeAbstractSms(signup.phone!, "https://suite.example.invalid/sms/abstract", "test-visitor");
    assert.equal(readSmsConsents((await db.lead.findUniqueOrThrow({ where: { id: signup.id } })).smsConsents).length, 2);
    for (let i = 0; i < 3; i++) await subscribeAbstractSms(signup.phone!, "https://suite.example.invalid/sms/abstract", "test-visitor");
    await assert.rejects(subscribeAbstractSms(signup.phone!, "https://suite.example.invalid/sms/abstract", "test-visitor"), ConsentLimitError);
    await db.platformSettings.update({ where: { id: "default" }, data: { autopilotEnabled: false } });
    await db.entity.update({ where: { id: "abstract" }, data: { phoneNumbers: ["+12125550000"] } });
    await db.campaign.create({ data: { id: "queue-test", brandId: "abstract", name: "Queue test", channel: "sms", message: "Hello", volume: 4, throttlePerHour: 3600000, status: "draft", sendWindowPreset: "any", preferUnoffered: false } });
    for (let i = 0; i < 5; i++) await db.lead.create({ data: { id: `test-${i}`, phone: `+1212555100${i}`, source: "integration-test", groupName: "test", purchaseDate: new Date(), costCents: 0, offeredEntityIds: [], status: "available", phoneStatus: "valid", emailStatus: "unverified",
      smsConsents: i === 4 ? [] : [{ id: `choice-${i}`, brandId: "abstract", phone: `+1212555100${i}`, status: "granted", recordedAt: new Date().toISOString(), sourceUrl: "https://fixture.example.invalid/sms", disclosure: "Fixture SMS marketing opt-in", disclosureVersion: "fixture-v1", method: "web_form" }] } });
    await db.campaign.update({ where: { id: "queue-test" }, data: { sourceFilter: "integration-test" } });
    await enqueueCampaign("queue-test");
    await enqueueCampaign("queue-test");
    assert.equal(await db.sendJob.count(), 4);
    assert.equal((await db.campaign.findUniqueOrThrow({ where: { id: "queue-test" } })).sentCount, 0);
    // Permission withdrawn after queueing must stop the provider call too.
    await db.lead.update({ where: { id: "test-2" }, data: { smsConsents: [] } });
    globalThis.fetch = async (_input, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      if (body.to.endsWith("3")) throw new Error("connection interrupted after provider may have accepted");
      if (body.to.endsWith("0")) await db.deliveryReceipt.create({ data: { providerId: "provider-test-0", status: "delivered" } });
      return new Response(JSON.stringify(body.to.endsWith("1") ? { errors: [{ detail: "Rejected" }] } : { data: { id: "provider-test-0" } }), { status: body.to.endsWith("1") ? 400 : 200 });
    };
    await dispatchQueuedSends();
    const jobs = await db.sendJob.findMany({ orderBy: { leadId: "asc" } });
    assert.deepEqual(jobs.map(j => j.status), ["delivered", "failed", "skipped", "uncertain"]);
    assert.equal(await db.leadSendEvent.count({ where: { campaignId: "queue-test" } }), 1);
    assert.equal((await db.campaign.findUniqueOrThrow({ where: { id: "queue-test" } })).sentCount, 1);
    assert.equal((await db.lead.findUniqueOrThrow({ where: { id: "test-1" } })).status, "available");
    await dispatchQueuedSends();
    assert.equal(calls, 3);
    let applied = 0;
    await processWebhook("test", "raw", "event", async () => { applied++; return true; });
    const duplicate = await processWebhook("test", "raw", "event", async () => { applied++; return true; });
    assert.equal(duplicate.duplicate, true);
    assert.equal(applied, 1);
    await assert.rejects(processWebhook("test", "rollback", "rollback", async () => { throw new Error("rollback"); }));
    assert.equal(await db.webhookReceipt.count({ where: { id: "test:rollback" } }), 0);
    await db.campaign.create({ data: { id: "cancel-test", brandId: "abstract", name: "Cancel test", channel: "sms", message: "Test", volume: 1, throttlePerHour: 60, status: "sending" } });
    await db.sendJob.create({ data: { id: "cancel-job", campaignId: "cancel-test", entityId: "abstract", leadId: "test-1", channel: "sms", payload: {} } });
    await setCampaignStatus("cancel-test", "cancelled");
    assert.equal((await db.sendJob.findUniqueOrThrow({ where: { id: "cancel-job" } })).status, "skipped");
    process.env.EMAIL_WEBHOOK_SECRET = "w".repeat(40);
    process.env.SMARTLEAD_CAMPAIGN_ABSTRACT = "provider-email-test";
    await db.lead.update({ where: { id: "test-1" }, data: { email: "fixture@example.invalid", emailStatus: "valid" } });
    const hook = (event_type: string) => emailWebhook(new Request("https://example.com/api/webhooks/email", { method: "POST", headers: { "x-webhook-secret": process.env.EMAIL_WEBHOOK_SECRET! }, body: JSON.stringify({ event_type, campaign_id: "provider-email-test", lead_email: "fixture@example.invalid" }) }));
    assert.equal((await hook("EMAIL_BOUNCE")).status, 200);
    assert.equal((await db.lead.findUniqueOrThrow({ where: { id: "test-1" } })).emailStatus, "invalid");
    assert.equal((await hook("LEAD_UNSUBSCRIBED")).status, 200);
    assert.equal((await db.lead.findUniqueOrThrow({ where: { id: "test-1" } })).optedOut, true);
    await hook("LEAD_UNSUBSCRIBED");
    assert.equal(await db.optOut.count({ where: { contact: "fixture@example.invalid" } }), 1);
    const replyPayload = JSON.stringify({ event_type: "EMAIL_REPLY", campaign_id: "provider-email-test", to_email: "fixture@example.invalid", from_email: "info@abstractcapitalgroup.com", reply_body: "<p>Test reply</p>", time_replied: "2026-10-20T08:00:00Z" });
    const replyHook = () => emailWebhook(new Request("https://example.com/api/webhooks/email", { method: "POST", headers: { "x-webhook-secret": process.env.EMAIL_WEBHOOK_SECRET! }, body: replyPayload }));
    assert.equal((await replyHook()).status, 200);
    assert.equal((await replyHook()).status, 200);
    const storedReplies = await db.reply.findMany({ where: { from: "fixture@example.invalid" } });
    assert.equal(storedReplies.length, 1);
    assert.equal((storedReplies[0].providerContext as { mailbox: string }).mailbox, "info@abstractcapitalgroup.com");
    assert.equal((await db.lead.findUniqueOrThrow({ where: { id: "test-1" } })).optedOut, true);
    const reservation = { id: "inbox-send-test", replyId: storedReplies[0].id, brandId: "abstract", leadId: "test-1", channel: "sms" as const, body: "Fixture", from: "+12125550000", to: "+12125551001", status: "sending" as const, createdAt: new Date().toISOString() };
    const reserved = await Promise.all([reserveInboxSend(reservation), reserveInboxSend(reservation)]);
    assert.equal(reserved.filter((r) => r.created).length, 1);
    await db.deliveryReceipt.create({ data: { providerId: "early-inbox-receipt", status: "delivered" } });
    assert.equal((await finishInboxSend(reservation.id, { status: "accepted", providerId: "early-inbox-receipt" })).status, "delivered");

    // Campaign setup is independent per draft. It never imports contacts or starts sending.
    Object.assign(process.env, { SMARTLEAD_API_KEY: "setup-test-only", PUBLIC_APP_URL: "https://suite.example.invalid" });
    const brand = mapEntity(await db.entity.findUniqueOrThrow({ where: { id: "abstract" } }));
    const makeEmail = async (id: string) => mapCampaign(await db.campaign.create({ data: {
      id, brandId: "abstract", name: id, channel: "email", subject: "Fixture", message: `Different copy ${id}`,
      volume: 1, throttlePerHour: 15, status: "draft", sendWindowPreset: "custom", sendWindowStart: "09:00", sendWindowEnd: "20:00", timezone: "America/New_York",
    } }));
    let creates = 0, wrongMailbox = false, interruptedCreate = false, mailboxCap = 15;
    const setupCalls: Array<{ path: string; body: Record<string, unknown> }> = [];
    const providerSequences = new Map<string, Array<{ id: number; seq_number: number; subject: string; email_body: string }>>();
    globalThis.fetch = async (input, init) => {
      const path = new URL(String(input)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      assert.ok(!path.endsWith("/leads"));
      assert.notEqual(body.status, "START");
      if (init?.method !== "GET") setupCalls.push({ path, body });
      if (path.endsWith("/status")) assert.equal(init?.method, "POST", "Smartlead status updates require POST; PATCH returns 404");
      if (path.endsWith("/schedule")) {
        assert.equal(typeof body.max_new_leads_per_day, "number", "Smartlead requires the new-lead daily limit");
        assert.ok(!("max_leads_per_day" in body), "Smartlead rejects the old daily-limit field");
        assert.ok(Number(body.min_time_btw_emails)>=3,"Smartlead rejects campaign intervals below three minutes");
      }
      if (path.endsWith("/sequences")) {
        if (init?.method === "GET") return Response.json(providerSequences.get(path) || []);
        assert.ok(!Array.isArray(body) && Array.isArray(body.sequences), "Smartlead requires a sequences wrapper");
        const sequence = body.sequences[0];
        assert.equal(typeof sequence.email_body, "string");
        const existing = providerSequences.get(path)?.[0];
        assert.equal(sequence.id, existing?.id ?? null, "Retries update the existing sequence instead of adding another");
        providerSequences.set(path, [{ ...sequence, id: existing?.id ?? 1000 + providerSequences.size }]);
        return Response.json({ ok: true });
      }
      if (path.endsWith("/email-accounts") && init?.method === "GET") return Response.json([{ id: 10,
        from_email: wrongMailbox ? "info@other-business.invalid" : "info@abstractcapitalgroup.com", is_smtp_success: true, is_imap_success: true, message_per_day: mailboxCap }]);
      if (path.endsWith("/campaigns/provider-email-test")) return Response.json({ scheduler_cron_value: { days: [1, 2, 3, 4, 5] }, max_leads_per_day: 100, min_time_btwn_emails: 10 });
      if (path.endsWith("/campaigns/create")) {
        creates++;
        if (interruptedCreate) throw new Error("Response lost after empty draft creation");
        return Response.json({ id: 900 + creates });
      }
      if (path.endsWith("/webhooks") && init?.method === "GET") return Response.json([]);
      return Response.json({ ok: true });
    };
    const firstEmail = await makeEmail("setup-one");
    const jobsBefore = await db.sendJob.count();
    const simultaneous = await Promise.allSettled([ensureEmailCampaign(firstEmail, brand), ensureEmailCampaign(firstEmail, brand)]);
    assert.ok(simultaneous.some(r => r.status === "fulfilled" && r.value === "901"));
    assert.equal(creates, 1);
    assert.equal(await ensureEmailCampaign(firstEmail, brand), "901");
    const secondEmail = await makeEmail("setup-two");
    assert.equal(await ensureEmailCampaign(secondEmail, brand), "902");
    assert.equal(creates, 2);
    const schedules = setupCalls.filter(c => c.path.endsWith("/schedule"));
    assert.equal(schedules.length, 2);
    assert.equal(schedules[0].body.max_new_leads_per_day, 1);
    assert.equal(schedules[0].body.start_hour, "09:00");
    assert.equal(schedules[0].body.end_hour, "20:00");
    assert.equal(await db.sendJob.count(), jobsBefore);
    await db.emailCampaignSetup.update({ where: { campaignId: firstEmail.id }, data: { state: "failed", error: "Interrupted after saving sequence" } });
    assert.equal(await ensureEmailCampaign(firstEmail, brand), "901");
    assert.equal(creates, 2);
    assert.equal(providerSequences.get("/api/v1/campaigns/901/sequences")?.length, 1);
    await assert.rejects(ensureEmailCampaign({ ...firstEmail, message: "Changed after setup" }, brand), /different saved/);
    wrongMailbox = true;
    await assert.rejects(ensureEmailCampaign(await makeEmail("setup-wrong-brand"), brand), /own verified/);
    assert.equal(creates, 2); wrongMailbox = false;
    interruptedCreate = true;
    const uncertainEmail = await makeEmail("setup-uncertain");
    await assert.rejects(ensureEmailCampaign(uncertainEmail, brand), /reconciliation/);
    await assert.rejects(ensureEmailCampaign(uncertainEmail, brand), /reconciliation/);
    assert.equal(creates, 3);
    assert.equal((await db.emailCampaignSetup.findUniqueOrThrow({ where: { campaignId: uncertainEmail.id } })).state, "uncertain");
    const mappedReply = await emailWebhook(new Request("https://example.com/api/webhooks/email", { method: "POST", headers: { "x-webhook-secret": process.env.EMAIL_WEBHOOK_SECRET! },
      body: JSON.stringify({ event_type: "EMAIL_REPLY", campaign_id: "902", to_email: "fixture@example.invalid", from_email: "info@abstractcapitalgroup.com", reply_body: "A new campaign reply", message_id: "new-campaign-reply" }) }));
    assert.equal(mappedReply.status, 200);
    assert.equal((await db.reply.findFirstOrThrow({ where: { body: "A new campaign reply" } })).campaignId, secondEmail.id);
    const draft = await createCampaign({ ...firstEmail, name: "Save only", status: "scheduled" });
    assert.equal(draft.status, "draft");
    assert.equal(await db.sendJob.count(), jobsBefore);
    process.env.SENDING_ENABLED = "false";
    await assert.rejects(enqueueCampaign(firstEmail.id), /sending is paused/);
    assert.equal(await db.sendJob.count(), jobsBefore);
    assert.equal(creates, 3);
    process.env.SENDING_ENABLED = "true";
    process.env.SENDING_CHANNELS = "email";
    await assert.rejects(enqueueCampaign("queue-test"), /channel/);
    delete process.env.SENDING_CHANNELS;
    interruptedCreate = false;
    const queuedDraft = await makeEmail("setup-queue-ready");
    await db.campaign.update({ where: { id: queuedDraft.id }, data: { sourceFilter: "email-queue-fixture", sendWindowPreset: "any" } });
    await db.lead.create({ data: { id: "email-queue-fixture", email: "buyer@customer.invalid", source: "email-queue-fixture", groupName: "test",
      purchaseDate: new Date(), costCents: 0, offeredEntityIds: [], status: "available", emailStatus: "valid" } });
    const launchedEmail = await enqueueCampaign(queuedDraft.id);
    assert.equal(launchedEmail?.eligibleCount, 1);
    const emailJob = await db.sendJob.findFirstOrThrow({ where: { campaignId: queuedDraft.id } });
    assert.equal((emailJob.payload as { providerCampaignId: string }).providerCampaignId, "904");
    assert.equal(emailJob.status, "queued");
    await enqueueCampaign(queuedDraft.id);
    assert.equal(await db.sendJob.count({ where: { campaignId: queuedDraft.id } }), 1);
    assert.equal(creates, 4);
    assert.ok(setupCalls.every(c => c.body.status !== "START" && !c.path.endsWith("/leads")));
    await db.$executeRaw`INSERT INTO "WorkerLease" (id, owner, "expiresAt") VALUES ('dispatch', 'other-worker', NOW() + interval '1 minute')`;
    assert.equal((await dispatchQueuedSends()).busy, true);
    for (const [index, phone] of ["+12125550188", "(212) 555-0188"].entries()) await db.lead.create({ data: {
      id: `stop-duplicate-${index}`, phone, source: "fixture", groupName: "fixture", purchaseDate: new Date(), costCents: 0, offeredEntityIds: [], status: "available",
    } });
    await saveInbound({ id: "sms-stop-duplicate", brandId: "abstract", channel: "sms", from: "+12125550188", body: "STOP", providerContext: { mailbox: "+12125550000" } });
    assert.equal(await db.lead.count({ where: { id: { startsWith: "stop-duplicate-" }, optedOut: true } }), 2);
    // A saved month never launches. Only enabled, approved, due dated runs can start.
    const day = new Date(calendarClock("America/New_York").date+"T15:00:00Z"); day.setUTCDate(day.getUTCDate()+1);
    const date = day.toISOString().slice(0,10);
    const beforeCalendarJobs = await db.sendJob.count(), beforeCalendarSetups = creates;
    const raw = {brandId:"abstract",product:"HELOC",campaignId:queuedDraft.id,startDate:date,endDate:date,weekdays:[0,1,2,3,4,5,6],startTime:"09:00",endTime:"20:00",timezone:"America/New_York",volume:1,throttlePerHour:15};
    const [entry] = await saveCalendarDrafts(raw);
    assert.equal(entry.status,"draft");
    assert.equal(await db.sendJob.count(),beforeCalendarJobs); assert.equal(creates,beforeCalendarSetups);
    assert.deepEqual(await scheduleCalendarRuns(day),[]);
    await changeCalendarEntries([entry.id],"approve");
    assert.equal(await calendarRunAllowed(entry.runCampaignId,day),false);
    await db.platformSettings.update({where:{id:"default"},data:{calendarEnabled:true}});
    await db.campaign.update({where:{id:queuedDraft.id},data:{message:"Later blueprint edits"}});
    await scheduleCalendarRuns(day); await scheduleCalendarRuns(day);
    assert.equal(await db.campaign.count({where:{id:entry.runCampaignId}}),1);
    assert.equal((await db.campaign.findUniqueOrThrow({where:{id:entry.runCampaignId}})).message,(entry.snapshot as {message:string}).message);
    assert.equal(await calendarRunAllowed(entry.runCampaignId,day),true);
    assert.equal(await db.sendJob.count(),beforeCalendarJobs); assert.equal(creates,beforeCalendarSetups);
    await setCampaignStatus(entry.runCampaignId,"paused");
    assert.equal(await calendarRunAllowed(entry.runCampaignId,day),false);
    assert.equal((await db.campaign.findUniqueOrThrow({where:{id:entry.runCampaignId}})).status,"paused");
    await scheduleCalendarRuns(day);
    assert.equal((await db.campaign.findUniqueOrThrow({where:{id:entry.runCampaignId}})).status,"paused");
    await changeCalendarEntries([entry.id],"pause");
    const [textDay] = await saveCalendarDrafts({...raw,campaignId:"queue-test"});
    process.env.SENDING_CHANNELS = "email";
    await assert.rejects(changeCalendarEntries([textDay.id],"approve"),/channel/);
    assert.equal((await db.marketingCalendarEntry.findUniqueOrThrow({where:{id:textDay.id}})).status,"draft");
    const [late] = await saveCalendarDrafts(raw); await changeCalendarEntries([late.id],"approve");
    const expired = new Date(day);expired.setUTCDate(expired.getUTCDate()+1);
    await scheduleCalendarRuns(expired);
    assert.equal((await db.marketingCalendarEntry.findUniqueOrThrow({where:{id:late.id}})).status,"skipped");
    assert.equal(await db.campaign.count({where:{id:late.runCampaignId}}),0);
    const audienceDraft = await createCampaign({...mapCampaign(await db.campaign.findUniqueOrThrow({where:{id:queuedDraft.id}})),name:"Awaiting lead source",status:"draft",sourceFilter:AUDIENCE_NOT_SELECTED,groupFilter:"all"});
    assert.equal(matchesAudienceFilter(AUDIENCE_NOT_SELECTED,AUDIENCE_NOT_SELECTED),false);
    await assert.rejects(enqueueCampaign(audienceDraft.id),/Choose and save a lead source/);
    assert.equal(await db.emailCampaignSetup.count({where:{campaignId:audienceDraft.id}}),0);
    const jobsBeforeAudience = await db.sendJob.count();
    const [waitingCalendar] = await saveCalendarDrafts({...raw,campaignId:audienceDraft.id,volume:250});
    await assert.rejects(updateDraftAudience(audienceDraft.id,"not-an-existing-source","all"),/existing lead source/);
    const edited = await updateDraftAudience(audienceDraft.id,"email-queue-fixture","all");
    assert.equal(edited.sourceFilter,"email-queue-fixture"); assert.equal(edited.status,"draft");
    const filled = await db.marketingCalendarEntry.findUniqueOrThrow({where:{id:waitingCalendar.id}});
    assert.equal((filled.snapshot as {sourceFilter:string}).sourceFilter,"email-queue-fixture");
    assert.equal((filled.snapshot as {volume:number}).volume,250); assert.equal(filled.status,"draft");
    await changeCalendarEntries([waitingCalendar.id],"approve");
    await assert.rejects(updateDraftAudience(audienceDraft.id,"all","all"),/already approved or started/);
    const approvedSnapshot = await db.marketingCalendarEntry.findUniqueOrThrow({where:{id:waitingCalendar.id}});
    assert.equal((approvedSnapshot.snapshot as {sourceFilter:string}).sourceFilter,"email-queue-fixture"); assert.equal(approvedSnapshot.status,"approved");
    await changeCalendarEntries([waitingCalendar.id],"pause");
    assert.equal(await db.sendJob.count(),jobsBeforeAudience);
    assert.equal(await db.emailCampaignSetup.count({where:{campaignId:audienceDraft.id}}),0);
    await assert.rejects(updateDraftAudience(queuedDraft.id,"all","all"),/untouched drafts/);
    const packageId="41e187b7-b10a-4cf9-aa19-d487c55cb89b";
    const oldManual=await db.lead.create({data:{id:"old-manual-fixture",email:"old-manual@example.invalid",source:"Manual",groupName:"Manual",purchaseDate:new Date(),costCents:0,offeredEntityIds:[],status:"available",emailStatus:"valid"}});
    const packageRows=Array.from({length:10},(_,i)=>({email:`manual-package-${i}@example.invalid`}));
    const packaged=await saveManualPackage({id:packageId,name:"Exactly ten",rows:packageRows});assert.equal(packaged.total,10);
    const retry=await saveManualPackage({id:packageId,name:"Exactly ten",rows:packageRows});assert.equal(retry.created,0);assert.equal(retry.total,10);
    const stored=await db.lead.findMany();assert.equal(stored.map(mapLead).filter(l=>matchesLeadSource(l,manualPackageSource(packageId))).length,10);
    assert.equal(matchesLeadSource(mapLead(oldManual),manualPackageSource(packageId)),false);
    await updateDraftAudience(audienceDraft.id,manualPackageSource(packageId),"all");
    assert.equal((await db.campaign.findUniqueOrThrow({where:{id:audienceDraft.id}})).sourceFilter,manualPackageSource(packageId));
    assert.equal(await db.sendJob.count(),jobsBeforeAudience);

    // Calendar plans persist settings without provisioning or direct launching the parent.
    const poolParent=await createCampaign({...audienceDraft,name:"Pool four-day fixture",mode:"auto",sourceFilter:"all",groupFilter:"cycle",preferVerified:true,preferUnoffered:false});
    assert.equal((await enqueueCampaign(poolParent.id))?.reason,"calendar_only");
    assert.equal(await db.emailCampaignSetup.count({where:{campaignId:poolParent.id}}),0);
    const endDay=new Date(day);endDay.setUTCDate(endDay.getUTCDate()+3);
    const cycleDays=await saveCalendarDrafts({...raw,campaignId:poolParent.id,endDate:endDay.toISOString().slice(0,10),volume:250});
    assert.equal(cycleDays.length,4);
    await updateDraftAudience(poolParent.id,"all","all","auto");
    const cycleSnapshots=await db.marketingCalendarEntry.findMany({where:{campaignId:poolParent.id}});
    assert.ok(cycleSnapshots.every(e=>(e.snapshot as {sourceFilter:string}).sourceFilter==="all"&&(e.snapshot as {preferVerified:boolean}).preferVerified&&e.status==="draft"));
    const cycleRows=Array.from({length:1000},(_,i)=>({id:`cycle-${i}`,email:`cycle-${i}@fixture.invalid`,source:i%2?"CSV A":"CSV B",groupName:"cycle",purchaseDate:new Date(),costCents:0,offeredEntityIds:[],status:"available",emailStatus:"valid"}));
    await db.lead.createMany({data:[...cycleRows,{...cycleRows[0],id:"cycle-alias",email:cycleRows[0].email.toUpperCase(),source:"CSV C"}]});
    const allCycleLeads=(await db.lead.findMany({where:{groupName:"cycle"}})).map(mapLead);
    const consumed=new Set<string>();
    for(const [index,cycleDay]of cycleDays.entries()){
      const excludedContactKeys=await calendarUsedContacts(db,cycleDay.runCampaignId,allCycleLeads,"email");
      assert.equal(excludedContactKeys.size,index*250);
      const picked=selectLeadsForSend({leads:allCycleLeads,sendEvents:[],entityId:"abstract",channel:"email",volume:250,mode:"auto",sourceFilter:"all",groupFilter:"cycle",messageFingerprint:"four-days",excludedContactKeys,poolCursor:index*250});
      assert.equal(picked.selected.length,250);
      await db.sendJob.createMany({data:picked.selected.map(l=>({id:`cycle-job-${index}-${l.id}`,campaignId:cycleDay.runCampaignId,leadId:l.id,entityId:"abstract",channel:"email",status:["accepted","uncertain","queued","delivered"][index],payload:{lead:l} as never}))});
      for(const l of picked.selected){const key=audienceContactKey(l,"email");assert.ok(!consumed.has(key));consumed.add(key);}
    }
    assert.equal(consumed.size,1000);
    assert.equal((await calendarUsedContacts(db,cycleDays[0].runCampaignId,allCycleLeads,"email")).size,1000);
    // A separate program/plan has its own history; uncertain jobs stay consumed in the original plan.
    assert.equal((await calendarUsedContacts(db,waitingCalendar.runCampaignId,allCycleLeads,"email")).size,0);
    // New dated provider schedules use this plan's volume and pace, not an old template's 100/day and 10-minute defaults.
    mailboxCap=250;
    const scheduleFixture=await makeEmail("calendar-schedule-fixture");
    const scheduleParent=await db.campaign.update({where:{id:scheduleFixture.id},data:{volume:250,throttlePerHour:25}});
    const [providerDay]=await saveCalendarDrafts({...raw,campaignId:scheduleFixture.id,volume:250,throttlePerHour:25});
    const providerRun=await db.campaign.create({data:{...scheduleParent,id:providerDay.runCampaignId,mode:"auto"}});
    const providerRunId=await ensureEmailCampaign(mapCampaign(providerRun),brand);
    const datedSchedule=setupCalls.find(c=>c.path===`/api/v1/campaigns/${providerRunId}/schedule`)!.body;
    assert.equal(datedSchedule.max_new_leads_per_day,250);
    assert.equal(datedSchedule.min_time_btw_emails,3);
    assert.deepEqual(datedSchedule.days_of_the_week,[day.getUTCDay()]);
    // Promotion approvals freeze both contact IDs and their reviewed addresses.
    delete process.env.SMARTLEAD_API_KEY;delete process.env.INSTANTLY_API_KEY;
    const promoCampaign=await db.campaign.create({data:{id:'camp-promotion-fixture',brandId:'abstract',name:'Approved email fixture',channel:'email',subject:'Synthetic subject',message:'Synthetic copy',volume:2,throttlePerHour:1,status:'draft',sourceFilter:'promotion-fixture',groupFilter:'all',sendWindowPreset:'any',preferVerified:true,preferUnoffered:false,mode:'own'}});
    for(let i=0;i<2;i++)await db.lead.create({data:{id:'promotion-contact-'+i,email:'reviewed'+i+'@fixture.invalid',source:'promotion-fixture',groupName:'fixture',purchaseDate:new Date(),costCents:0,offeredEntityIds:[],status:'available',phoneStatus:'invalid',emailStatus:'valid'}});
    const approval={expectedFingerprint:await draftFingerprint(mapCampaign(promoCampaign)),leadIds:['promotion-contact-0','promotion-contact-1'],leadEmails:{'promotion-contact-0':'reviewed0@fixture.invalid','promotion-contact-1':'reviewed1@fixture.invalid'}};
    await db.lead.update({where:{id:'promotion-contact-1'},data:{email:'changed@example.invalid'}});
    await enqueueCampaign(promoCampaign.id,approval);
    const promotionJobs=await db.sendJob.findMany({where:{campaignId:promoCampaign.id}});assert.equal(promotionJobs.length,1);assert.equal(promotionJobs[0].leadId,'promotion-contact-0');
    await db.campaign.update({where:{id:promoCampaign.id},data:{message:'Changed after approval'}});
    await assert.rejects(enqueueCampaign(promoCampaign.id,approval),/approved promotion changed/);
    assert.equal(await db.sendJob.count({where:{campaignId:promoCampaign.id}}),1);
  } finally {
    globalThis.fetch = originalFetch;
    await db.$disconnect();
    await pool.end();
    await server.stop();
    await pg.close();
  }
});
