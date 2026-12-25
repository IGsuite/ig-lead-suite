import {test} from "node:test";
import assert from "node:assert/strict";
import {filterMarketingPlan,marketingPlanItems,organicMarketingPlanItems,type CalendarOrganicPost} from "../src/lib/calendar-overview";
import type {CalendarEntry} from "../src/lib/marketing-calendar";
import type {SocialCampaign} from "../src/lib/types";

const brands=[{id:"abstract",shortName:"Abstract"},{id:"ahava",shortName:"Ahava"}];
const entry={id:"day1",brandId:"abstract",product:"HELOC",date:"2026-10-21",startTime:"09:00",endTime:"20:00",timezone:"America/New_York",channel:"email",status:"draft",snapshot:{name:"HELOC day",programs:["HELOC"],volume:250,sourceFilter:"__audience_not_selected__",subject:"HELOC options"}} as CalendarEntry;
const social={id:"social1",entityId:"ahava",platform:"meta",name:"Fall social plan",status:"draft",objective:"Business growth",scheduleStart:"2026-09-28",scheduleEnd:"2026-10-04",creativeTemplateId:"tpl1"} as SocialCampaign;
test("calendar overview combines email, text and social date ranges without inventing publication or unscheduled dates",()=>{
  const items=marketingPlanItems(brands,[entry,{...entry,id:"sms1",channel:"sms",brandId:"ahava"}],[social,{...social,id:"no-date",scheduleStart:null},{...social,id:"backwards",scheduleEnd:"2026-09-01"},{...social,id:"invalid",scheduleStart:"2026-02-30"}],[{id:"tpl1",programs:["Term Loans"]}]);
  assert.equal(items.length,3);assert.equal(items.filter(i=>i.planningOnly).length,1);
  assert.equal(items[0].startDate,"2026-09-28");assert.equal(items[0].endDate,"2026-10-04");assert.deepEqual(items[0].programs,["Term Loans"]);
  assert.equal(items.find(i=>i.id==="day1")?.status,"draft");assert.match(items.find(i=>i.id==="day1")!.detail,/not selected/);
  assert.match(items.find(i=>i.id==="day1")!.href,/month=2026-10/);
  assert.equal(filterMarketingPlan(items,{month:"2026-10",brandId:"all",kind:"all",program:"all"}).length,3);
  assert.equal(filterMarketingPlan(items,{month:"2026-11",brandId:"all",kind:"all",program:"all"}).length,0);
  assert.equal(filterMarketingPlan(items,{month:"2026-10",brandId:"ahava",kind:"social",program:"Term Loans"}).length,1);
  assert.equal(filterMarketingPlan(items,{month:"2026-10",brandId:"abstract",kind:"email",program:"HELOC"}).length,1);
  assert.equal(filterMarketingPlan(items,{month:"2026-10",brandId:"abstract",kind:"sms",program:"all"}).length,0);
});

test('social observations retain platform, New York time and evidence without promoting plans to schedules',()=>{
 const original:CalendarOrganicPost={id:'post1',platform:'instagram',program:'HELOC',campaign:'Your equity',caption:'Use equity for your next opportunity.',status:'scheduled',scheduledAt:'2027-01-02T00:30:00Z',publishedAt:null,observedAt:'2026-12-24T09:00:00Z',evidence:'manual_provider_review',freshness:{stale:false,verification:'manual_provider_review'}};
 const before=JSON.stringify(original);
 const rows=organicMarketingPlanItems(brands[0],[original,{...original,id:'fb',platform:'facebook'},{...original,id:'li',platform:'linkedin'},{...original,id:'tt',platform:'tiktok'},{...original,id:'nodate',scheduledAt:null},{...original,id:'bad',scheduledAt:'not a date'},{...original,id:'unknown',platform:'other'}]);
 assert.equal(rows.length,4);assert.equal(rows[0].startDate,'2027-01-01');assert.match(rows[0].time,/07:30 PM New York/);assert.equal(rows[0].kind,'instagram');assert.equal(rows[0].status,'scheduled');assert.match(rows[0].detail,/Manual provider review/);assert.ok(rows[0].detail.includes(original.caption));assert.equal(JSON.stringify(original),before);
 const filters={month:'2027-01',brandId:'abstract',kind:'social',program:'all'};
 assert.equal(filterMarketingPlan(rows,filters).length,4);
 for(const kind of ['instagram','facebook','linkedin','tiktok'])assert.equal(filterMarketingPlan(rows,{...filters,kind}).length,1);
 assert.equal(filterMarketingPlan(rows,{...filters,brandId:'ahava'}).length,0);
 assert.equal(filterMarketingPlan(rows,{...filters,kind:'meta'}).length,0);
 const cancelled=organicMarketingPlanItems(brands[0],[{...original,status:'cancelled',freshness:{stale:true,verification:'manual_provider_review'}}])[0];
 assert.equal(cancelled.status,'cancelled · recheck due');
});
test("overview excludes companies absent from the accessible company catalog and leaves source records unchanged",()=>{
 const before=JSON.stringify({entry,social});
 const items=marketingPlanItems([brands[0]],[entry,{...entry,id:"private",brandId:"other"}],[social],[]);
 assert.equal(items.length,1);assert.equal(items[0].company,"Abstract");assert.equal(JSON.stringify({entry,social}),before);
});

test('a manually verified LinkedIn publication stays at its planned slot without claiming a publication timestamp',()=>{
 const post:CalendarOrganicPost={id:'li',platform:'linkedin',program:'Education',campaign:'Compare offers',caption:'Approved caption',status:'published',scheduledAt:'2026-12-24T23:30:00Z',publishedAt:null,providerPostId:'7541972451875028995',permalink:'https://www.linkedin.com/feed/update/urn:li:activity:7542008721330196480/',observedAt:'2026-12-25T00:55:00Z',evidence:'manual_provider_review',freshness:{stale:false,verification:'manual_provider_review',publicationAttention:'unconfirmed'}};
 const before=JSON.stringify(post),items=organicMarketingPlanItems(brands[0],[post]);
 assert.equal(items.length,1);assert.equal(items[0].startDate,'2026-12-24');
 assert.match(items[0].time,/06:30 PM New York · original scheduled slot/);
 assert.equal(items[0].status,'published · manually verified');
 assert.match(items[0].detail,/Exact publication time was not supplied/);
 assert.match(items[0].detail,/not automatic reporting/);
 assert.doesNotMatch(items[0].detail,/Publication is more than/);
 assert.equal(JSON.stringify(post),before);
 assert.equal(organicMarketingPlanItems(brands[0],[{...post,permalink:null}]).length,0);
});
