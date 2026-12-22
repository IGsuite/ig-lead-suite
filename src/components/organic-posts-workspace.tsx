"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { suiteFetch } from "@/lib/suite-url";
import { useCompanyIdentity } from "@/components/company-appearance";

type Feed = { generatedAt:string; truncated:boolean; providerReconciliationEnabled:boolean; posts:Array<{id:string;platform:string;program:string;campaign:string;caption:string;status:string;scheduledAt:string|null;observedAt:string;freshness:{stale:boolean;verification:string}}>; alerts:Array<{id:string;kind:string}> };

export function OrganicPostsWorkspace({entityId}:{entityId:string}) {
  useCompanyIdentity(entityId);
  const [data,setData]=useState<Feed|null>(null),[error,setError]=useState("");
  useEffect(()=>{
    let alive=true;const controller=new AbortController();let running=false;
    async function refresh(){if(running)return;running=true;try{const response=await suiteFetch(`/api/organic-posts?entityId=${encodeURIComponent(entityId)}`,{cache:"no-store",signal:controller.signal});const body=await response.json();if(!response.ok)throw Error(body.error||"Unable to load organic posts");if(alive){setData(body);setError("");}}catch(e){if(alive)setError(e instanceof Error?e.message:"Unable to refresh");}finally{running=false;}}
    void refresh();const timer=setInterval(()=>void refresh(),60_000);return()=>{alive=false;controller.abort();clearInterval(timer);};
  },[entityId]);
  return <section className="space-y-5">
    <header><h1 className="text-2xl font-semibold">Organic posts & schedules</h1><p>Company records refresh every minute here and in the connected workspace. Times shown in New York.</p></header>
    <p className="rounded-lg border p-4">This register records observed schedules. Automatic provider reconciliation is not connected yet. It never publishes posts or activates paid ads.</p>
    {error&&<p role="alert" className="rounded-lg border p-4">{error}{data?" Previously loaded records below may be out of date.":""}</p>}
    {data&&<><p>Last loaded: {new Date(data.generatedAt).toLocaleString()} · {data.alerts.length} attention items. <Link href="/alerts" className="underline">Open alerts</Link> · <Link href={`/reports?brandId=${encodeURIComponent(entityId)}`} className="underline">Open reports</Link></p>
      {data.truncated&&<p role="alert">Only the first 500 posts are shown. This is not a complete company export.</p>}
      {!data.posts.length?<p>No organic observations recorded. Creative uploads and native provider schedules do not populate this register automatically.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Platform","Program / campaign","Publication time","Status","Evidence","Wording"].map(t=><th key={t} className="border-b p-3">{t}</th>)}</tr></thead><tbody>{data.posts.map(p=><tr key={p.id}><td className="border-b p-3">{p.platform}</td><td className="border-b p-3">{p.program}<br/>{p.campaign}</td><td className="border-b p-3">{p.scheduledAt?new Date(p.scheduledAt).toLocaleString("en-US",{timeZone:"America/New_York"}):"Not scheduled"}</td><td className="border-b p-3">{p.status}</td><td className="border-b p-3">{p.freshness.verification}{p.freshness.stale?" · Recheck due":""}</td><td className="border-b p-3"><details><summary>View caption</summary><p className="max-w-lg whitespace-pre-wrap">{p.caption}</p></details></td></tr>)}</tbody></table></div>}</>}
    {!data&&!error&&<p role="status">Loading company posts…</p>}
  </section>;
}
