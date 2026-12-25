"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { suiteFetch } from "@/lib/suite-url";
import { useCompanyIdentity } from "@/components/company-appearance";
import type {MetaOrganicReport} from "@/lib/meta-organic";
import {TiktokDirectWorkspace} from './tiktok-direct-workspace';
import {reviewedLinkedInPublication} from '@/lib/linkedin-publication';

type Feed = { generatedAt:string; truncated:boolean; providerReconciliationEnabled:boolean; canRefresh:boolean; provider:{automaticRefreshEnabled:boolean;report:MetaOrganicReport|null;detail:string}; platformReporting?:{linkedin:{automaticRefreshEnabled:boolean;detail:string}}; posts:Array<{id:string;platform:string;program:string;campaign:string;caption:string;status:string;scheduledAt:string|null;publishedAt:string|null;providerPostId:string|null;permalink:string|null;evidence:string;observedAt:string;freshness:{stale:boolean;verification:string}}>; alerts:Array<{id:string;kind:string}> };
const displayDate=(value:string|null)=>value?new Date(value).toLocaleString("en-US",{timeZone:"America/New_York"}):"Not available";
function ProviderResults({report}:{report:MetaOrganicReport}){
 const sections=[["Facebook published",report.facebook],["Facebook scheduled",report.facebookScheduled],["Instagram published",report.instagram]] as const;
 return <div className="space-y-4"><div className="grid gap-3 md:grid-cols-3">{sections.map(([label,s])=><article key={label} className="rounded-lg border p-4"><h2 className="font-semibold">{label} · {s.state.replaceAll("_"," ")}</h2><p className="text-sm">Last successful read: {displayDate(s.lastSuccessfulAt)}</p><p className="text-sm">Latest attempt: {displayDate(s.checkedAt)}</p><p className="mt-2 text-sm">{s.detail}</p>{s.truncated&&<p role="alert" className="mt-2 text-sm">Provider returned additional pages. This is a bounded recent snapshot, not a full export.</p>}</article>)}</div>
  <p className="text-sm">Metrics belong to individual posts and may be delayed. A dash means unavailable. Facebook views count plays/displays; unique media viewers are shown separately from Instagram reach. Reach is not summed across posts. LinkedIn and TikTok use their own reporting connections.</p>
  <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Platform","Status / time","Post","Likes / reactions","Comments","Shares","Views","Reach","Unique viewers (Facebook)"].map(t=><th className="border-b p-3" key={t}>{t}</th>)}</tr></thead><tbody>{sections.flatMap(([label,s])=>s.posts.map(p=><tr key={`${label}:${p.id}`}><td className="border-b p-3">{p.platform}</td><td className="border-b p-3">{p.status}<br/>{displayDate(p.scheduledAt||p.publishedAt)}{s.state!=="verified"?<p>Dated record · {s.state.replaceAll("_"," ")}</p>:null}</td><td className="border-b p-3"><details><summary className="cursor-pointer">View caption</summary><p className="max-w-lg whitespace-pre-wrap">{p.caption||"No caption returned"}</p></details>{p.permalink&&<a className="underline" href={p.permalink} target="_blank" rel="noopener noreferrer">Open provider post</a>}</td>{(["likes","comments","shares","views","reach","uniqueViewers"] as const).map(key=><td className="border-b p-3 tabular-nums" key={key}>{p.metrics[key]?.toLocaleString()??"—"}</td>)}</tr>))}</tbody></table></div>
 </div>;
}

export function OrganicPostsWorkspace({entityId}:{entityId:string}) {
  useCompanyIdentity(entityId);
  const [data,setData]=useState<Feed|null>(null),[error,setError]=useState("");
  const [view,setView]=useState<"schedule"|"provider">("schedule"),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let alive=true;const controller=new AbortController();let running=false;
    async function refresh(){if(running)return;running=true;try{const response=await suiteFetch(`/api/organic-posts?entityId=${encodeURIComponent(entityId)}`,{cache:"no-store",signal:controller.signal});const body=await response.json();if(!response.ok)throw Error(body.error||"Unable to load organic posts");if(alive){setData(body);setError("");}}catch(e){if(alive)setError(e instanceof Error?e.message:"Unable to refresh");}finally{running=false;}}
    void refresh();const timer=setInterval(()=>void refresh(),60_000);return()=>{alive=false;controller.abort();clearInterval(timer);};
  },[entityId]);
  async function refreshProvider(){
    if(busy)return;setBusy(true);setError("");
    try{const response=await suiteFetch("/api/organic-posts/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({entityId})});const body=await response.json();if(!response.ok)throw Error(body.error||"Provider refresh failed");const feed=await suiteFetch(`/api/organic-posts?entityId=${encodeURIComponent(entityId)}`,{cache:"no-store"});if(!feed.ok)throw Error("Provider check finished, but the view could not reload");setData(await feed.json());setView("provider");}
    catch(e){setError(e instanceof Error?e.message:"Provider refresh failed");}finally{setBusy(false);}
  }
  return <section className="space-y-5">
    <header><h1 className="text-2xl font-semibold">Organic posts & schedules</h1><p>Company records refresh every minute here and in the connected workspace. Times shown in New York.</p></header>
    <p className="rounded-lg border p-4">Direct Meta reads update supported posts, schedules and results every 15 minutes when company access is configured. Unmatched saved schedules remain manual observations. This workspace never publishes posts or activates paid ads.</p>
    {error&&<p role="alert" className="rounded-lg border p-4">{error}{data?" Previously loaded records below may be out of date.":""}</p>}
    {entityId==='abstract'&&view==='provider'&&<TiktokDirectWorkspace readOnly/>}
    {data&&<><p>Last loaded: {new Date(data.generatedAt).toLocaleString()} · {data.alerts.length} attention items. <Link href="/alerts" className="underline">Open alerts</Link> · <Link href={`/reports?brandId=${encodeURIComponent(entityId)}`} className="underline">Open reports</Link></p>
      <p className="text-sm">{data.provider.detail}</p>
      {data.posts.some(p=>p.platform==='linkedin')&&data.platformReporting?.linkedin&&!data.platformReporting.linkedin.automaticRefreshEnabled&&<p role="status" className="rounded-lg border p-4 text-sm">{data.platformReporting.linkedin.detail}</p>}
      {data.provider.report&&!data.provider.report.instagramInsightsAccess&&<p role="status" className="rounded-lg border p-3 text-sm">Instagram reach and views need additional read permission. Basic engagement can still appear. Review Provider posts & results for the exact connection status.</p>}
      <nav aria-label="Organic views" className="flex flex-wrap gap-3"><button className="rounded-md border px-4 py-2 aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--panel)]" aria-pressed={view==="schedule"} onClick={()=>setView("schedule")}>Saved schedules</button><button className="rounded-md border px-4 py-2 aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--panel)]" aria-pressed={view==="provider"} onClick={()=>setView("provider")}>Provider posts & results</button>{data.canRefresh&&data.provider.automaticRefreshEnabled&&<button className="rounded-md border px-4 py-2" disabled={busy} onClick={()=>void refreshProvider()}>{busy?"Reading provider data…":"Refresh provider data"}</button>}</nav>
      {view==="provider"?(data.provider.report?<ProviderResults report={data.provider.report}/>:<p>No direct provider snapshot is saved yet. Configure the company connection, then wait for its next background check or ask the owner to refresh it.</p>):<>
      {data.truncated&&<p role="alert">Only the first 500 posts are shown. This is not a complete company export.</p>}
      {!data.posts.length?<p>No organic observations recorded. Exact provider identity matching is required before a saved schedule can be updated automatically.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Platform","Program / campaign","Publication / scheduled time","Status","Evidence","Wording"].map(t=><th key={t} className="border-b p-3">{t}</th>)}</tr></thead><tbody>{data.posts.map(p=><tr key={p.id}><td className="border-b p-3">{p.platform}</td><td className="border-b p-3">{p.program}<br/>{p.campaign}</td><td className="border-b p-3">{displayDate(p.publishedAt||p.scheduledAt)}{p.status==="published"&&!p.publishedAt&&<p className="mt-1">Exact publication time unavailable · original scheduled slot</p>}</td><td className="border-b p-3">{p.status}{p.status==="published"&&reviewedLinkedInPublication(p)&&<p>Manually verified</p>}</td><td className="border-b p-3">{p.freshness.verification}{p.freshness.stale?" · Recheck due":""}</td><td className="border-b p-3"><details><summary>View caption</summary><p className="max-w-lg whitespace-pre-wrap">{p.caption}</p></details>{reviewedLinkedInPublication(p)&&<a className="underline" href={p.permalink!} target="_blank" rel="noopener noreferrer">Open LinkedIn post</a>}</td></tr>)}</tbody></table></div>}</>}
      </>}
    {!data&&!error&&<p role="status">Loading company posts…</p>}
  </section>;
}
