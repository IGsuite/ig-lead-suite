import test from "node:test";
import assert from "node:assert/strict";
import {fetchMetaOrganic,matchOrganicObservations,retainOrganicEvidence,metaOrganicNeedsAttention,type ProviderPost} from "../src/lib/meta-organic";
import {META_BINDINGS,type MetaStored} from "../src/lib/meta-reporting";
const b=META_BINDINGS.abstract,now=new Date("2026-12-22T20:00:00Z");
const stored={entityId:"abstract",accessToken:"synthetic-access-token-".repeat(3),appSecret:"a".repeat(32),adAccountId:b.adAccountId,revoked:false,snapshot:{checkedAt:now.toISOString(),expiresAt:"2026-12-26T00:00:00Z",page:{id:b.pageId,name:"Fixture"},instagram:{id:b.instagramId,username:"fixture"},adAccount:null,report:null,permissions:[]}} as MetaStored;
function fixture(options:{failure?:string;wrongPage?:boolean;next?:boolean}={}){
 const paths:string[]=[];
 const fetcher=(async(input:URL|string|Request,init?:RequestInit)=>{
  const url=new URL(String(input)); paths.push(url.pathname);
  assert.equal(url.origin,"https://graph.facebook.com");assert.equal(init?.method,"GET");assert.equal(init?.redirect,"error");assert.equal(url.searchParams.has("access_token"),false);
  if(options.failure&&url.pathname.endsWith(options.failure))return Response.json({error:{message:stored.accessToken+stored.appSecret}},{status:403});
  if(url.pathname.endsWith("/debug_token"))return Response.json({data:{is_valid:true,app_id:b.appId,expires_at:now.getTime()/1000+86400,scopes:["pages_read_engagement","ads_read","instagram_basic","instagram_manage_insights"]}});
  if(url.pathname.endsWith(`/act_${b.adAccountId}/insights`))return Response.json({data:[]});
  if(url.pathname.endsWith(`/act_${b.adAccountId}`))return Response.json({id:`act_${b.adAccountId}`,name:"Fixture ads",currency:"USD",account_status:1});
  if(url.searchParams.get("fields")==="access_token")return Response.json({access_token:"synthetic-page-token-".repeat(3)});
  if(url.searchParams.get("fields")?.startsWith("instagram_business_account"))return Response.json({instagram_business_account:{id:b.instagramId,username:"fixture"}});
  if(url.pathname.endsWith("/published_posts"))return Response.json({data:[{id:`${options.wrongPage?"999999999":b.pageId}_11`,message:"Same caption",created_time:"2026-12-21T14:30:00+0000",is_published:true,permalink_url:`https://www.facebook.com/${b.pageId}/posts/11`}],...(options.next?{paging:{next:"https://evil.invalid/secret"}}:{})});
  if(url.pathname.endsWith("/scheduled_posts"))return Response.json({data:[{id:`${b.pageId}_22`,message:"Tomorrow",scheduled_publish_time:Date.parse("2026-12-23T14:30:00Z")/1000,is_published:false}]});
  if(url.pathname.endsWith("/media"))return Response.json({data:[{id:"17890000000000001",caption:"IG copy",timestamp:"2026-12-21T14:30:00+0000",permalink:"https://www.instagram.com/p/fixture/",like_count:4,comments_count:2}]});
  if(url.pathname.endsWith("/17890000000000001/insights"))return Response.json({data:[{name:"views",values:[{value:123}]},{name:"reach",values:[]}]});
  if(url.pathname.endsWith(`/${b.pageId}_11`))return Response.json({id:`${b.pageId}_11`,reactions:{summary:{total_count:5}},comments:{summary:{total_count:3}}});
  assert.equal(url.pathname,`/v26.0/${b.pageId}`);return Response.json({id:b.pageId,name:"Fixture"});
 }) as typeof fetch;
 return {fetcher,paths};
}
test("direct Meta reads scoped schedules, published statuses and real metrics without following pagination",async()=>{
 const f=fixture({next:true}),result=await fetchMetaOrganic(stored,f.fetcher,now);
 assert.equal(result.facebook.state,"verified");assert.equal(result.facebook.posts[0].metrics.likes,5);assert.equal(result.facebook.posts[0].metrics.shares,null);
 assert.equal(result.facebookScheduled.posts[0].scheduledAt,"2026-12-23T14:30:00.000Z");assert.equal(result.facebookScheduled.posts[0].status,"scheduled");
 assert.equal(result.instagram.posts[0].metrics.views,123);assert.equal(result.instagram.posts[0].metrics.reach,null);
 assert.equal(result.facebook.truncated,true);assert.equal(f.paths.some(p=>p.includes("evil")),false);
 assert.equal(JSON.stringify(result).includes(stored.accessToken),false);assert.equal(JSON.stringify(result).includes(stored.appSecret),false);
});
test("failed sections preserve dated data but never claim a fresh successful check",async()=>{
 const previous=await fetchMetaOrganic(stored,fixture().fetcher,now);
 const later=new Date(now.getTime()+3600000),next=await fetchMetaOrganic(stored,fixture({failure:"/media"}).fetcher,later);
 const retained=retainOrganicEvidence(next,previous);
 assert.equal(retained.instagram.state,"error");assert.equal(retained.instagram.lastSuccessfulAt,now.toISOString());assert.equal(retained.instagram.checkedAt,later.toISOString());
 assert.equal(retained.instagram.posts.length,1);assert.equal(retained.facebook.state,"verified");
 assert.equal(retainOrganicEvidence({...next,entityId:"ahava"},previous).instagram.posts.length,0);
 assert.equal(retainOrganicEvidence({...next,pageId:"999999999"},previous).instagram.posts.length,0);
});

test('a denied Facebook comments field does not hide permitted reactions and shares',async()=>{
 const base=fixture(),calls:string[]=[];
 const fetcher=(async(input,init)=>{
  const url=new URL(String(input)),fields=url.searchParams.get('fields')||'';
  if(url.pathname.endsWith(`/${b.pageId}_11`)){
   calls.push(fields);
   if(fields.includes('comments'))return Response.json({error:{message:'private provider error'}},{status:403});
   if(fields.includes('reactions'))return Response.json({id:`${b.pageId}_11`,reactions:{summary:{total_count:7}}});
   return Response.json({id:`${b.pageId}_11`,shares:{count:2}});
  }
  return base.fetcher(input,init);
 }) as typeof fetch;
 const result=await fetchMetaOrganic(stored,fetcher,now),post=result.facebook.posts[0];
 assert.equal(post.metrics.likes,7);assert.equal(post.metrics.comments,null);assert.equal(post.metrics.shares,2);
 assert.equal(post.metricsCheckedAt,now.toISOString());assert.equal(calls.length,4);
 assert.equal(result.facebook.metricsUnavailable,0);assert.equal(metaOrganicNeedsAttention(result),false);
 assert.equal(JSON.stringify(result).includes('private provider error'),false);
});

test('all denied Facebook metric reads raise attention without erasing verified publication or inventing zeroes',async()=>{
 const result=await fetchMetaOrganic(stored,fixture({failure:`/${b.pageId}_11`}).fetcher,now);
 assert.equal(result.facebook.state,'verified');assert.equal(result.facebook.posts[0].status,'published');
 assert.equal(result.facebook.posts[0].metricsCheckedAt,null);
 assert.ok(Object.values(result.facebook.posts[0].metrics).every(v=>v===null));
 assert.equal(result.facebook.metricsUnavailable,1);assert.equal(metaOrganicNeedsAttention(result),true);
 assert.match(result.facebook.detail,/performance reads are unavailable/);
 assert.equal(JSON.stringify(result).includes(stored.accessToken),false);
});

test('Facebook Page Insights reads real views and unique viewers without mislabeling them as Instagram reach',async()=>{
 const base=fixture({failure:`/${b.pageId}_11`}),paths:string[]=[];
 const fetcher=(async(input,init)=>{
  const url=new URL(String(input));paths.push(url.pathname);
  if(url.pathname.endsWith('/debug_token')){const data=await (await base.fetcher(input,init)).json();data.data.scopes.push('read_insights');return Response.json(data);}
  if(url.pathname.endsWith(`/${b.pageId}_11/insights`)){
   assert.equal(init?.method,'GET');assert.equal(url.searchParams.get('period'),'lifetime');
   return Response.json({data:[{name:'post_media_view',values:[{value:14}]},{name:'post_total_media_view_unique',values:[{value:8}]},{name:'post_reactions_by_type_total',values:[{value:{like:2,love:1}}]}]});
  }
  return base.fetcher(input,init);
 }) as typeof fetch;
 const report=await fetchMetaOrganic(stored,fetcher,now),post=report.facebook.posts[0];
 assert.equal(report.facebookInsightsAccess,true);assert.equal(post.metrics.views,14);assert.equal(post.metrics.uniqueViewers,8);
 assert.equal(post.metrics.reach,null);assert.equal(post.metrics.likes,3);assert.equal(post.metrics.comments,null);
 assert.equal(post.metricsCheckedAt,now.toISOString());assert.equal(report.facebook.metricsUnavailable,0);
 assert.equal(paths.filter(p=>p===`/v26.0/${b.pageId}_11`).length,1);
 assert.equal(metaOrganicNeedsAttention(report),false);
});

test('unsupported Page metrics remain isolated and no Page insights calls run without the read grant',async()=>{
 const base=fixture({failure:`/${b.pageId}_11`});let insightCalls=0;
 const fetcher=(async(input,init)=>{
  const url=new URL(String(input));
  if(url.pathname.endsWith('/debug_token')){const data=await (await base.fetcher(input,init)).json();data.data.scopes.push('read_insights');return Response.json(data);}
  if(url.pathname.endsWith(`/${b.pageId}_11/insights`)){
   insightCalls++;const name=url.searchParams.get('metric');
   if(name==='post_media_view')return Response.json({data:[{name,values:[{value:0}]}]});
   if(name==='post_total_media_view_unique')return Response.json({data:[{name,id:'999999999_11/post_total_media_view_unique/lifetime',values:[{value:999}]}]});
   return Response.json({error:{message:'private provider response'}},{status:400});
  }
  return base.fetcher(input,init);
 }) as typeof fetch;
 const report=await fetchMetaOrganic(stored,fetcher,now),post=report.facebook.posts[0];
 assert.equal(insightCalls,4);assert.equal(post.metrics.views,0);assert.equal(post.metrics.uniqueViewers,null);
 assert.equal(post.metrics.likes,null);assert.equal(post.metricsCheckedAt,now.toISOString());
 assert.equal(JSON.stringify(report).includes('private provider response'),false);
 const original=fixture();await fetchMetaOrganic(stored,original.fetcher,now);
 assert.equal(original.paths.some(p=>p===`/v26.0/${b.pageId}_11/insights`),false);
});
test("wrong-company Facebook post IDs fail closed and provider errors never escape",async()=>{
 const result=await fetchMetaOrganic(stored,fixture({wrongPage:true}).fetcher,now);
 assert.equal(result.facebook.state,"error");assert.equal(result.facebook.posts.length,0);
 const denied=await fetchMetaOrganic(stored,fixture({failure:"/scheduled_posts"}).fetcher,now);
 assert.equal(denied.facebookScheduled.state,"error");assert.equal(JSON.stringify(denied).includes(stored.accessToken),false);
 await assert.rejects(fetchMetaOrganic({...stored,revoked:true},fixture().fetcher,now));
});
test("matching uses only exact identities and refuses ambiguity, account differences and similar captions",()=>{
 const post={id:`${b.pageId}_22`,platform:"facebook",accountId:b.pageId,caption:"Tomorrow",status:"scheduled",scheduledAt:"2026-12-23T14:30:00.000Z",publishedAt:null,permalink:null,metrics:{likes:null,comments:null,shares:null,reach:null,views:null},metricsCheckedAt:null} as ProviderPost;
 const row={id:"one",platform:"facebook",accountId:b.pageId,caption:"Tomorrow",scheduledAt:new Date(post.scheduledAt!),providerPostId:null};
 assert.equal(matchOrganicObservations([row],[post]).length,1);
 assert.equal(matchOrganicObservations([row,{...row,id:"two"}],[post]).length,0);
 assert.equal(matchOrganicObservations([row],[post,{...post,id:`${b.pageId}_23`}]).length,0);
 for(const changed of [{accountId:"other"},{caption:"tomorrow"},{scheduledAt:new Date("2026-12-23T14:30:01Z")}])assert.equal(matchOrganicObservations([{...row,...changed}],[post]).length,0);
 assert.equal(matchOrganicObservations([{...row,providerPostId:post.id,caption:"Edited copy"}],[post]).length,1);
});

test('published matching tolerates bounded delivery delay but never account, ambiguity, early, late or cancelled records',()=>{
 const row={id:'one',platform:'instagram',accountId:b.instagramId,caption:'Exact copy\n\nApply now.',status:'scheduled',scheduledAt:'2026-12-25T14:30:00Z',providerPostId:null};
 const post={id:'17890000000000001',platform:'instagram',accountId:b.instagramId,caption:'Exact copy Apply now.',status:'published',scheduledAt:null,publishedAt:'2026-12-25T14:30:04.000Z',permalink:null,metrics:{likes:0,comments:0,shares:null,views:null,reach:null},metricsCheckedAt:now.toISOString()} as ProviderPost;
 assert.equal(matchOrganicObservations([row],[post]).length,1);
 for(const p of [{...post,accountId:'999'},{...post,publishedAt:'2026-12-25T14:29:59Z'},{...post,publishedAt:'2026-12-25T14:32:01Z'}])assert.equal(matchOrganicObservations([row],[p]).length,0);
 assert.equal(matchOrganicObservations([row,{...row,id:'two'}],[post]).length,0);
 assert.equal(matchOrganicObservations([row],[post,{...post,id:'17890000000000002'}]).length,0);
 assert.equal(matchOrganicObservations([{...row,status:'cancelled'}],[post]).length,0);
});
