'use client';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {Sparkles,CheckCircle2,Send,Clock3,Image as ImageIcon,FilePenLine} from 'lucide-react';
import {suiteFetch as fetch,suiteUrl} from '@/lib/suite-url';
import {useCompanyIdentity} from './company-appearance';
import {Button} from './ui/button';
import {ErrorPanel,LoadingPanel} from './state-panels';
import type {StudioContent,StudioStatus} from '@/lib/marketing-studio';

type Draft={id:string;content:StudioContent;status:StudioStatus;revision:number;contentVersion:number;approvedBy:string|null;approvedAt:string|null;plannedAt:string|null;reviewNote:string;createdBy:string;updatedBy:string;updatedAt:string;events:{id:string;action:string;actor:string;note:string;createdAt:string}[]};
type Data={drafts:Draft[];assets:{id:string;name:string;mimeType:string}[];owner:boolean;canWrite:boolean;ai:'live'|'demo'};
const labels:Record<StudioStatus,string>={draft:'Draft',in_review:'Awaiting your approval',changes_requested:'Changes requested',approved:'Approved · ready to plan',planned:'On planning calendar'};
const fresh=():StudioContent=>({platform:'instagram',format:'image',intent:'educational',title:'Untitled Abstract post',brief:'',headline:'',caption:'',script:'',visualBrief:'',assetId:null,proposedAt:null});
const field='w-full rounded-xl border border-[color:var(--ink-border)] bg-[color:var(--canvas)] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sky-400';
const pane='rounded-2xl border border-[color:var(--ink-border)] bg-[color:var(--panel)] p-5';
const date=(s:string)=>new Date(s).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'});
function deviceTime(s:string|null){if(!s)return '';const d=new Date(s);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
export function MarketingStudio(){
 useCompanyIdentity('abstract');
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [selected,setSelected]=useState<string|null>(null),[content,setContent]=useState<StudioContent>(fresh),[tab,setTab]=useState('all'),[note,setNote]=useState(''),[variants,setVariants]=useState<StudioContent[]>([]);
 const load=useCallback(async()=>{const r=await fetch('/api/creatives/studio',{cache:'no-store'}),body=await r.json();if(!r.ok)throw Error(body.error||'Studio could not load.');setData(body);setError('');return body as Data;},[]);
 useEffect(()=>{void load().catch(e=>setError(e.message));},[load]);
 const row=data?.drafts.find(d=>d.id===selected),dirty=!!row&&JSON.stringify(row.content)!==JSON.stringify(content);
 function pick(d:Draft){setSelected(d.id);setContent({...d.content});setNote('');setNotice('');setVariants([]);}
 function change<K extends keyof StudioContent>(key:K,value:StudioContent[K]){setContent(c=>({...c,[key]:value}));setNotice('');}
 async function mutate(action:string){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const payload=action==='save'?{action:row?'edit':'create',entityId:'abstract',...(row?{id:row.id,revision:row.revision}:{}),content}:{action,entityId:'abstract',id:row!.id,revision:row!.revision,note};
   const r=await fetch('/api/creatives/studio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),body=await r.json();if(!r.ok)throw Error(body.error||'Unable to save.');
   const next=await load();const saved=next.drafts.find(d=>d.id===body.id);if(saved)pick(saved);
   setNotice(action==='submit'?'Sent to the owner’s approval queue.':action==='approve'?'Approved. Nothing has been scheduled at a provider.':action==='plan'?'Added to the planning calendar. Provider scheduling still needs a publishing connection.':action==='request_changes'?'Changes requested; your note is visible to the writer.':'Draft saved.');
   window.dispatchEvent(new Event('alerts-updated'));
  }catch(e){setError(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}
 }
 async function generate(){
  setBusy(true);setError('');setNotice('');
  try{const r=await fetch('/api/creatives/studio/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entityId:'abstract',brief:content.brief,platform:content.platform,intent:content.intent,format:content.format,count:3})}),body=await r.json();if(!r.ok)throw Error(body.error||'AI drafting is unavailable.');setVariants(body.drafts);setNotice('Three ideas are ready. Choose one to edit and save.');}
  catch(e){setError(e instanceof Error?e.message:'AI drafting is unavailable.');}finally{setBusy(false);}
 }
 if(!data)return error?<ErrorPanel message={error} onRetry={()=>void load().catch(e=>setError(e.message))}/>:<LoadingPanel label="Loading Abstract’s content studio…"/>;
 const currentAsset=data.assets.find(a=>a.id===content.assetId),image=currentAsset?.mimeType.startsWith('image/'),video=currentAsset?.mimeType.startsWith('video/');
 const filtered=data.drafts.filter(d=>tab==='all'||(tab==='in_review'?d.status==='in_review':tab==='ready'?['approved','planned'].includes(d.status):['draft','changes_requested'].includes(d.status)));
 const waiting=data.drafts.filter(d=>d.status==='in_review').length;
 return <div className="mx-auto max-w-7xl space-y-6">
  <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#061b35] via-[#073764] to-[#007cb3] p-6 text-white sm:p-8">
   <div className="flex flex-wrap items-start justify-between gap-5"><div><span className="text-xs uppercase tracking-[.2em] text-sky-200">Abstract Capital Group</span><h1 className="mt-2 text-3xl font-semibold">Marketing AI Studio</h1><p className="mt-3 max-w-2xl text-sm text-sky-100">A new idea, a clear draft, your approval. Keep every post unmistakably Abstract.</p></div><div className="rounded-2xl bg-white p-3"><img src={suiteUrl('/email-assets/company-logos/abstract-wordmark.png')} alt="Abstract Capital Group" className="h-14 w-48 object-contain"/></div></div>
   <div className="mt-6 flex flex-wrap gap-3 text-sm"><span className="rounded-full bg-white/10 px-4 py-2">1 · Create & edit</span><span className="rounded-full bg-white/10 px-4 py-2">2 · Owner approval</span><span className="rounded-full bg-white/10 px-4 py-2">3 · Plan the approved post</span></div>
  </section>
  <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-[color:var(--ink-muted)]">{data.owner?`${waiting} draft${waiting===1?'':'s'} waiting for your approval`:'Your work goes to the owner before it can be planned.'} · Company access follows your own login.</p><div className="flex gap-4 text-sm"><Link className="underline" href="/social?entity=abstract&platform=organic">Posting statuses & results</Link><Link className="underline" href="/calendar?brandId=abstract">Marketing calendar</Link></div></div>
  {error&&<div role="alert" className="rounded-xl border border-red-400/50 p-4 text-sm">{error}</div>}
  {notice&&<div role="status" className="rounded-xl border border-sky-400/50 bg-sky-500/10 p-4 text-sm">{notice}</div>}
  <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
   <section className={pane}><div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-semibold"><FilePenLine className="size-5"/>{row?'Edit content':'Create a draft'}</h2><Button variant="outline" disabled={busy} onClick={()=>{setSelected(null);setContent(fresh());setVariants([]);setNotice('');}}>New draft</Button></div>
    {!data.canWrite?<p className="mt-4 text-sm">You have view access. Ask the owner for content editing access.</p>:null}
    <fieldset disabled={busy||!data.canWrite} className="mt-5 space-y-4 disabled:opacity-70">
     <div className="grid gap-4 sm:grid-cols-3"><label className="grid gap-1 text-sm">Platform<select className={field} value={content.platform} onChange={e=>setContent(c=>({...c,platform:e.target.value as StudioContent['platform'],format:e.target.value==='tiktok'?'reel':c.format}))}><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="tiktok">TikTok</option></select></label><label className="grid gap-1 text-sm">Content mix<select className={field} value={content.intent} onChange={e=>change('intent',e.target.value as StudioContent['intent'])}><option value="educational">Educational</option><option value="motivational">Motivational</option><option value="product">Product / sales</option><option value="humor">Funny / relatable</option></select></label><label className="grid gap-1 text-sm">Format<select className={field} value={content.format} onChange={e=>change('format',e.target.value as StudioContent['format'])}>{content.platform!=='tiktok'&&<><option value="image">Image</option><option value="carousel">Carousel</option></>}<option value="reel">Reel</option></select></label></div>
     <label className="grid gap-1 text-sm">What should we create?<textarea className={field} rows={3} maxLength={2000} value={content.brief} onChange={e=>change('brief',e.target.value)} placeholder="A funny 15-second TikTok about the business owner's never-ending to-do list. Different footage; keep Abstract's navy and blue branding."/></label>
     <Button disabled={busy||content.brief.trim().length<10||data.ai!=='live'} onClick={()=>void generate()}><Sparkles className="mr-2 size-4"/>{busy?'Working…':'Generate 3 ideas'}</Button><p className="text-xs text-[color:var(--ink-muted)]">AI drafts captions, scripts and visual directions. Use company media below; finished video rendering is not connected. {data.ai!=='live'?'AI is not connected; manual drafting is available.':''}</p>
     {variants.length>0&&<div className="space-y-2 rounded-xl bg-[color:var(--panel-hover)] p-3">{variants.map((v,i)=><button className="block w-full rounded-lg border border-[color:var(--ink-border)] p-3 text-left text-sm hover:bg-[color:var(--canvas)]" key={i} onClick={()=>{setSelected(null);setContent(v);setNotice('Idea selected. Edit it, then save the draft.');}}><strong>{v.title}</strong><span className="mt-1 block text-[color:var(--ink-muted)]">{v.headline}</span></button>)}</div>}
     <label className="grid gap-1 text-sm">Internal title<input className={field} maxLength={120} value={content.title} onChange={e=>change('title',e.target.value)}/></label>
     <label className="grid gap-1 text-sm">On-screen headline<input className={field} maxLength={160} value={content.headline} onChange={e=>change('headline',e.target.value)}/></label>
     <label className="grid gap-1 text-sm">Post caption<textarea className={field} rows={5} maxLength={5000} value={content.caption} onChange={e=>change('caption',e.target.value)}/></label>
     <label className="grid gap-1 text-sm">{content.format==='reel'?'Reel script & shot timing':'Slide copy / production notes'}<textarea className={field} rows={5} maxLength={8000} value={content.script} onChange={e=>change('script',e.target.value)}/></label>
     <label className="grid gap-1 text-sm">Unique footage / visual direction<textarea className={field} rows={3} maxLength={3000} value={content.visualBrief} onChange={e=>change('visualBrief',e.target.value)} placeholder="Describe this post's own scene, action and composition. Avoid reusing footage from another post."/></label>
     <label className="grid gap-1 text-sm">Abstract media library<select className={field} value={content.assetId||''} onChange={e=>change('assetId',e.target.value||null)}><option value="">Text artwork / no media selected</option>{data.assets.filter(a=>/^image\/(png|jpeg|webp)$|^video\/(mp4|webm|quicktime)$/.test(a.mimeType)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
     <label className="grid gap-1 text-sm">Proposed time (your device’s time)<input type="datetime-local" className={field} value={deviceTime(content.proposedAt)} onChange={e=>change('proposedAt',e.target.value?new Date(e.target.value).toISOString():null)}/></label>
     {content.proposedAt&&<p className="text-xs text-[color:var(--ink-muted)]">New York: {date(content.proposedAt)}. A proposal does not schedule or publish the post.</p>}
     <div className="flex flex-wrap gap-3"><Button onClick={()=>void mutate('save')} disabled={!content.title.trim()}>{row?'Save changes':'Save draft'}</Button>{row&&['draft','changes_requested'].includes(row.status)&&<Button variant="outline" disabled={dirty} onClick={()=>void mutate('submit')}><Send className="mr-2 size-4"/>Submit to owner</Button>}</div>
     {dirty&&<p className="text-xs">Save your changes before submitting or reviewing. Saving changes removes any previous approval and planned date.</p>}
    </fieldset>
   </section>
   <div className="space-y-5"><section className={pane}><h2 className="mb-4 flex items-center gap-2 text-lg font-semibold"><ImageIcon className="size-5"/>Content preview</h2><div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#071b34] to-[#075c99] p-6 text-white"><p className="text-xs uppercase tracking-widest text-sky-200">{content.intent}</p><h3 className="mt-3 whitespace-pre-wrap text-3xl font-semibold leading-tight">{content.headline||'Your next Abstract story starts here.'}</h3>{image&&<img className="mt-5 max-h-72 w-full rounded-xl object-contain" alt={currentAsset!.name} src={suiteUrl(`/api/ads/assets/${currentAsset!.id}/file`)}/>} {video&&<video className="mt-5 max-h-72 w-full rounded-xl" controls src={suiteUrl(`/api/ads/assets/${currentAsset!.id}/file`)}/>}<p className="mt-6 text-sm text-sky-200">abstractcapitalgroup.com</p></div><p className="mt-4 whitespace-pre-wrap text-sm">{content.caption||'Your caption will appear here.'}</p><p className="mt-3 text-xs text-[color:var(--ink-muted)]">Clean company-color artwork, without an added logo. Review the selected media, all slides and the complete final reel before approval.</p>{row&&!dirty&&<a className="mt-4 inline-block text-sm underline" href={suiteUrl(`/api/creatives/studio/artwork?id=${row.id}`)} download>Download branded headline card (SVG)</a>}</section>
    {row&&<section className={pane}><h2 className="text-lg font-semibold">{labels[row.status]}</h2><p className="mt-2 text-xs text-[color:var(--ink-muted)]">Content version {row.contentVersion} · Updated by {row.updatedBy}</p>{row.reviewNote&&<p className="mt-3 whitespace-pre-wrap rounded-lg bg-[color:var(--panel-hover)] p-3 text-sm">Owner feedback: {row.reviewNote}</p>}
     {data.owner&&data.canWrite&&row.status==='in_review'&&<div className="mt-4 space-y-3"><label className="grid gap-1 text-sm">Feedback to the writer<textarea className={field} rows={3} value={note} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button disabled={busy||dirty} onClick={()=>void mutate('approve')}><CheckCircle2 className="mr-2 size-4"/>Approve this version</Button><Button variant="outline" disabled={busy||dirty||!note.trim()} onClick={()=>void mutate('request_changes')}>Request changes</Button></div></div>}
     {row.approvedBy&&<p className="mt-3 text-sm">Approved by {row.approvedBy}{row.approvedAt?` · ${date(row.approvedAt)}`:''}</p>}
     {data.owner&&data.canWrite&&row.status==='approved'&&<Button className="mt-4" disabled={busy||dirty||!content.proposedAt} onClick={()=>void mutate('plan')}><Clock3 className="mr-2 size-4"/>Add approved post to planning calendar</Button>}
     {row.plannedAt&&<p className="mt-3 text-sm">Planned: {date(row.plannedAt)}. Provider publication is not confirmed.</p>}
     <details className="mt-4 text-sm"><summary className="cursor-pointer">Activity history</summary>{row.events.map(e=><p key={e.id} className="mt-2 border-t border-[color:var(--ink-border)] pt-2">{e.action.replaceAll('_',' ')} · {e.actor}<span className="block text-xs text-[color:var(--ink-muted)]">{date(e.createdAt)}</span>{e.note&&<span className="block">{e.note}</span>}</p>)}</details>
    </section>}
    <p className="px-2 text-xs text-[color:var(--ink-muted)]">Drafts and approvals stay private to the company. No provider credentials or owner account sharing is needed. Planning here does not publish to Instagram, Facebook or TikTok.</p>
   </div>
  </div>
  <section className={pane}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Content library & approvals</h2><Button variant="outline" disabled={busy} onClick={()=>void load().catch(e=>setError(e.message))}>Refresh</Button></div><nav className="my-4 flex flex-wrap gap-2" aria-label="Studio draft filters">{[['all','All content'],['draft','Drafts & changes'],['in_review',data.owner?`Your approvals (${waiting})`:`Waiting for owner (${waiting})`],['ready','Approved & planned']].map(([value,label])=><button key={value} onClick={()=>setTab(value)} aria-pressed={tab===value} className={`rounded-full border border-[color:var(--ink-border)] px-4 py-2 text-sm ${tab===value?'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]':''}`}>{label}</button>)}</nav>
   {filtered.length?<div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{filtered.map(d=><button key={d.id} onClick={()=>pick(d)} className={`rounded-xl border p-4 text-left hover:bg-[color:var(--panel-hover)] ${selected===d.id?'border-sky-400':'border-[color:var(--ink-border)]'}`}><span className="text-xs uppercase text-[color:var(--ink-muted)]">{d.content.platform} · {d.content.format} · {d.content.intent}</span><strong className="mt-2 block">{d.content.title}</strong><span className="mt-2 block text-sm">{d.status==='in_review'&&!data.owner?'Waiting for owner':labels[d.status]}</span><span className="mt-2 block text-xs text-[color:var(--ink-muted)]">By {d.createdBy}</span></button>)}</div>:<p className="py-8 text-sm text-[color:var(--ink-muted)]">No content in this view yet. Start with a brief or write your first draft.</p>}
  </section>
 </div>;
}
