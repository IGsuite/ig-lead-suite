'use client';
import Link from 'next/link';
import {useState} from 'react';
import {leadResults} from '@/lib/performance-report';
import type {Brand,Campaign,LeadSendEvent,Reply} from '@/lib/types';

export function LeadPerformanceResults({leadId,brands,campaigns,sendEvents,replies}:{leadId:string;brands:Brand[];campaigns:Campaign[];sendEvents:LeadSendEvent[];replies:Reply[]}){
 const [entity,setEntity]=useState('all');
 const allowed=new Set(brands.map(b=>b.id));
 const selected=campaigns.filter(c=>allowed.has(c.brandId)&&(entity==='all'||c.brandId===entity));
 const {rows,events}=leadResults(selected,sendEvents,replies,leadId);
 return <section className="mb-6 rounded-2xl border border-[color:var(--ink-border)] bg-[color:var(--panel)] p-5">
  <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">Marketing results</h2><p className="mt-1 text-sm text-[color:var(--ink-muted)]">Recorded contact activity by company, program and campaign.</p></div><label className="text-sm">Company <select className="ml-2 rounded-lg border bg-[color:var(--panel)] p-2" value={entity} onChange={e=>setEntity(e.target.value)}><option value="all">All accessible companies</option>{brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label></div>
  {!rows.length?<p className="mt-5 text-sm">No campaign activity recorded for this lead in this company scope.</p>:<div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Company / campaign</th><th className="p-2">Program</th><th className="p-2">Channel</th><th className="p-2">Sends</th><th className="p-2">Replies</th><th className="p-2">Interested</th></tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-b"><td className="p-2"><p>{brands.find(b=>b.id===r.brandId)?.shortName}</p><Link className="text-blue-600 underline" href={`/reports?entity=${encodeURIComponent(r.brandId)}&campaign=${encodeURIComponent(r.id)}`}>{r.name}</Link></td><td className="p-2">{r.programs.join(' + ')||'General / unassigned'}</td><td className="p-2 uppercase">{r.channel}</td><td className="p-2">{r.sends}</td><td className="p-2">{r.replies}</td><td className="p-2">{r.interested?'Yes':'Not recorded'}</td></tr>)}</tbody></table></div>}
  <details className="mt-5"><summary className="cursor-pointer text-sm font-medium">Activity timeline ({events.length})</summary><ol className="mt-4 max-h-80 space-y-3 overflow-y-auto">{events.map(e=><li key={e.id} className="border-l-2 border-blue-300 pl-3 text-sm"><p className="font-medium">{e.label} · {e.channel.toUpperCase()}</p><p>{campaigns.find(c=>c.id===e.campaignId)?.name}</p><time className="text-xs text-[color:var(--ink-muted)]">{new Date(e.at).toLocaleString('en-US',{timeZone:'America/New_York'})} New York</time></li>)}</ol></details>
  <p className="mt-4 text-xs text-[color:var(--ink-muted)]">A recorded send is not proof of delivery. This timeline uses the platform’s recent send history; older sends may be unavailable. Website applications and funding are not inferred from replies or the lead status. Application-to-lead attribution is not connected here yet.</p>
 </section>;
}
