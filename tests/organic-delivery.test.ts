import test from 'node:test';
import assert from 'node:assert/strict';
import {organicDeliveryFindings,publicationAttention,organicResults} from '../src/lib/organic-delivery';
import {organicFreshness} from '../src/lib/organic-posts';
import {organicMarketingPlanItems} from '../src/lib/calendar-overview';
import type {MetaOrganicReport} from '../src/lib/meta-organic';
const now=new Date('2026-12-25T15:00:00Z'),due='2026-12-25T14:30:00Z';
test('publication checks distinguish overdue confirmation from failure without changing the observation',()=>{
 const p={status:'scheduled',scheduledAt:due};
 assert.equal(publicationAttention(p,now.getTime()-1),null);
 assert.equal(publicationAttention(p,now.getTime()),'unconfirmed');
 assert.equal(publicationAttention({...p,status:'published'},now.getTime()),null);
 assert.equal(publicationAttention({...p,status:'cancelled'},now.getTime()),null);
 assert.equal(publicationAttention({...p,status:'failed'},now.getTime()),'failed');
 assert.equal(publicationAttention({...p,scheduledAt:'invalid'},now.getTime()),null);
 const f=organicFreshness({...p,evidence:'manual_provider_review',observedAt:now},now.getTime());
 assert.equal(f.needsAttention,true);assert.equal(f.publicationAttention,'unconfirmed');assert.equal(p.status,'scheduled');
});
test('alerts group multiple posts by company/platform, exclude holds, and recover after confirmation',()=>{
 const posts=[{platform:'instagram',status:'scheduled',scheduledAt:due},{platform:'instagram',status:'failed',scheduledAt:due},{platform:'linkedin',status:'scheduled',scheduledAt:due},{platform:'tiktok',status:'failed',scheduledAt:due}];
 const f=organicDeliveryFindings('abstract',posts,now);assert.equal(f.length,2);assert.ok(f.every(x=>x.entityId==='abstract'));assert.equal(f[0].state,'action_needed');assert.equal(f[1].state,'warning');assert.match(f[0].detail,/1 recorded failures; 1 posts need/);
 assert.equal(organicDeliveryFindings('abstract',posts.map(p=>({...p,status:'published'})),now)[0].state,'healthy');
 assert.equal(organicDeliveryFindings('abstract',[{...posts[0],status:'cancelled'}],now).length,0);
});
test('results join requires an exact scoped provider identity, and dated/unknown metrics remain explicit',()=>{
 const post={platform:'instagram',accountId:'123',providerPostId:'456'};
 const p={id:'456',platform:'instagram',accountId:'123',status:'published',metrics:{likes:0,comments:1,shares:null,views:50,reach:null},metricsCheckedAt:now.toISOString()};
 const report={instagram:{state:'verified',posts:[p]},facebook:{state:'verified',posts:[]}} as unknown as MetaOrganicReport;
 const provider={automaticRefreshEnabled:true,report};
 assert.equal(organicResults({...post,providerPostId:null},provider),null);
 assert.equal(organicResults({...post,accountId:'foreign'},provider),null);
 assert.equal(organicResults({...post,platform:'linkedin'},provider),null);
 const results=organicResults(post,provider)!;assert.equal(results.metrics.likes,0);assert.equal(results.metrics.shares,null);assert.equal(results.dated,false);
 assert.equal(organicResults(post,{...provider,automaticRefreshEnabled:false})?.dated,true);
 report.instagram.posts.push(report.instagram.posts[0]);assert.equal(organicResults(post,provider),null);
 const calendar=organicMarketingPlanItems({id:'abstract',shortName:'Abstract'},[{id:'x',...post,program:'',campaign:'Post',caption:'Caption',status:'scheduled',scheduledAt:due,publishedAt:null,observedAt:now.toISOString(),evidence:'manual_provider_review',freshness:{stale:false,verification:'manual_provider_review',publicationAttention:'unconfirmed'},results}]);
 assert.match(calendar[0].status,/awaiting publication confirmation/);assert.match(calendar[0].detail,/likes: 0/);assert.match(calendar[0].detail,/shares: unavailable/);assert.match(calendar[0].detail,/not a confirmed failure/);
});
