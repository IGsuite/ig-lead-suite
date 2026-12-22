import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceReport,leadResults,reportDay,validReportRange,UNASSIGNED_PROGRAM,type ReportFilter} from '../src/lib/performance-report';
import type {Brand,Campaign,LeadSendEvent,Reply,CostEntry} from '../src/lib/types';
const campaign=(id:string,brandId:string,programs:string[]=[])=>({id,brandId,programs,name:id,channel:'email',status:'paused'} as Campaign);
const send=(id:string,campaignId='heloc',entityId='abstract',sentAt='2026-12-22T14:00:00Z')=>({id,leadId:'l1',campaignId,entityId,sentAt,channel:'email',messageFingerprint:'test'} as LeadSendEvent);
const reply=(id:string,leadId='l1',sentiment='interested',campaignId='heloc',brandId='abstract')=>({id,leadId,sentiment,campaignId,brandId,channel:'email',createdAt:'2026-12-22T16:00:00Z'} as Reply);
const base={brands:[{id:'abstract'},{id:'dental'}] as Brand[],campaigns:[campaign('heloc','abstract',['HELOC']),campaign('joint','abstract',['SBA','Credit']),campaign('general','dental')],sendEvents:[send('s1'),send('s1'),send('s2','joint')],replies:[reply('r1'),reply('r1'),reply('r2'),reply('r3','l2','neutral')],costEntries:[{brandId:'abstract',amountCents:500,incurredAt:'2026-12-22',category:'email'},{brandId:null,amountCents:100,incurredAt:'2026-12-22',category:'other'}] as CostEntry[]};
const filters:ReportFilter={entity:'all',program:'all',campaign:'all',channel:'all',start:'2026-12-22',end:'2026-12-22'};
test('reports deduplicate events, distinguish messages from contacts and do not infer applications',()=>{
 const before=JSON.stringify(base),r=performanceReport(base,filters);
 assert.equal(r.sends.length,2);assert.equal(r.replies.length,3);assert.equal(r.respondingContacts,2);assert.equal(r.interested,1);
 assert.equal(r.rows.find(x=>x.id==='heloc')?.replies,3);assert.equal(r.spend,500);assert.equal(r.programs.find(p=>p.program==='SBA + Credit')?.sends,1);
 assert.equal(JSON.stringify(base),before);assert.equal('applications' in r,false);
});
test('filters isolate company, channel, campaign and canonical program including unassigned',()=>{
 assert.equal(performanceReport(base,{...filters,entity:'dental'}).sends.length,0);
 assert.equal(performanceReport(base,{...filters,program:'HELOC'}).rows.length,1);
 assert.equal(performanceReport(base,{...filters,program:'SBA'}).rows[0].id,'joint');
 assert.equal(performanceReport(base,{...filters,program:UNASSIGNED_PROGRAM}).rows[0].id,'general');
 assert.equal(performanceReport(base,{...filters,campaign:'heloc'}).sends.length,1);
 assert.equal(performanceReport(base,{...filters,channel:'sms'}).rows.length,0);
 assert.equal(performanceReport(base,{...filters,program:'HELOC'}).spend,null);
});
test('foreign companies and mismatched campaign ownership/channel are never attributed',()=>{
 const data={...base,campaigns:[...base.campaigns,campaign('private','hidden')],sendEvents:[send('foreign','private','hidden'),send('wrong','heloc','dental'),{...send('sms'),channel:'sms' as const}],replies:[reply('wrong','l1','interested','heloc','dental'),reply('private','l1','interested','private','hidden')]};
 const r=performanceReport(data,filters);assert.equal(r.rows.length,3);assert.equal(r.sends.length,0);assert.equal(r.replies.length,0);
});
test('date boundaries use New York time, validate calendar dates and reject unbounded requests',()=>{
 assert.equal(reportDay('2026-12-22T03:00:00Z'),'2026-12-21');assert.equal(reportDay('bad'),'');
 const r=performanceReport({...base,sendEvents:[send('before','heloc','abstract','2026-12-22T04:59:59Z'),send('start','heloc','abstract','2026-12-22T05:00:00Z'),send('last','heloc','abstract','2026-12-23T04:59:59Z'),send('after','heloc','abstract','2026-12-23T05:00:00Z')]},filters);
 assert.equal(r.sends.length,2);assert.equal(r.trend[0].sends,2);
 assert.equal(validReportRange('2026-02-30','2026-03-02'),false);assert.equal(validReportRange('2026-12-23','2026-12-22'),false);assert.equal(validReportRange('2020-01-01','2026-12-22'),false);
});
test('lead results include reply-only campaigns and keep other leads and companies out',()=>{
 const result=leadResults(base.campaigns,[send('s1'),{...send('s2'),leadId:'other'}],[reply('r1'),reply('r2','other'),reply('r3','l1','neutral','joint'),reply('private','l1','interested','private','hidden')],'l1');
 assert.equal(result.rows.length,2);assert.equal(result.events.length,3);assert.equal(result.rows.find(r=>r.id==='joint')?.sends,0);
});
test('history capacity is exposed instead of presenting capped retrieval as complete',()=>{
 assert.equal(performanceReport({...base,sendEvents:Array.from({length:20000},(_,i)=>send(String(i)))},filters).historyMayBeLimited,true);
});
