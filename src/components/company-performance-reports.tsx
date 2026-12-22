'use client';
import Link from 'next/link';
import {Suspense,useEffect,useMemo,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {usePlatform} from '@/hooks/use-platform';
import {suiteFetch} from '@/lib/suite-url';
import {performanceReport,reportDay,UNASSIGNED_PROGRAM,validReportRange} from '@/lib/performance-report';
import {LoadingPanel,ErrorPanel} from '@/components/state-panels';
import LegacyReports from '@/app/(app)/reports/reports-view.min.js';
import './company-performance-reports.css';
// Explicitly scoped global classes: this project's Tailwind Turbopack loader does not export CSS-module mappings.
const styles = {
  "card": "company-report-card",
  "tabs": "company-report-tabs",
  "workspace": "company-report-workspace",
  "notice": "company-report-notice",
  "header": "company-report-header",
  "eyebrow": "company-report-eyebrow",
  "actions": "company-report-actions",
  "filters": "company-report-filters",
  "meta": "company-report-meta",
  "panel": "company-report-panel",
  "companyGrid": "company-report-companyGrid",
  "metrics": "company-report-metrics",
  "caption": "company-report-caption",
  "tableScroll": "company-report-tableScroll",
  "empty": "company-report-empty",
  "legend": "company-report-legend",
  "lower": "company-report-lower",
  "barRow": "company-report-barRow",
  "cost": "company-report-cost",
  "status": "company-report-status",
  "chart": "company-report-chart"
  ,"summary": "company-report-summary"
  ,"outcomes": "company-report-outcomes"
} as const;

const reportColors=['#3b82f6','#8b5cf6','#14b8a6','#f59e0b','#ec4899'];
const number=(n:number)=>n.toLocaleString('en-US');
const currency=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
function dateOffset(value:string,days:number){return new Date(Date.parse(value)+days*86400000).toISOString().slice(0,10);}
function csvValue(value:unknown){const s=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';}
function Metric({label,value,note}:{label:string;value:string;note:string}){return <article className={styles.card}><p>{label}</p><strong>{value}</strong><small>{note}</small></article>;}

function ConnectionCard({entity,platform,label}:{entity:string;platform:string;label:string}){
 const [state,setState]=useState<{entity:string;state:string;checkedAt?:string}|null>(null);
 const endpoint=platform==='tiktok'?'tiktok-report':platform==='google-ads'?'google-ads-report':'meta';
 useEffect(()=>{const controller=new AbortController();void suiteFetch(`/api/integrations/${endpoint}?entityId=${encodeURIComponent(entity)}`,{cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const d=await r.json();if(!controller.signal.aborted)setState({entity,state:d.state||'Check connection',checkedAt:d.snapshot?.checkedAt||d.receivedAt});}).catch(()=>{if(!controller.signal.aborted)setState({entity,state:'Connection not available'});});return()=>controller.abort();},[entity,endpoint]);
 const current=state?.entity===entity?state:null;
 return <article className={styles.card}><h3>{label}</h3><p>{current?current.state.replaceAll('_',' '):'Checking saved connection…'}</p><small>{current?.checkedAt?`Last report / check: ${new Date(current.checkedAt).toLocaleString()}`:'No fresh report confirmed'}</small><Link href={`/social?entity=${encodeURIComponent(entity)}&platform=${platform==='meta'?'meta_reporting':platform==='tiktok'?'tiktok_reporting':'google_ads'}`}>Open connection and dated report →</Link></article>;
}

function ReportsWorkspace(){
 const query=useSearchParams();
 const {data,loading,error,refresh,loadedAt}=usePlatform({omitLeads:true});
 const today=reportDay(new Date().toISOString());
 const [entity,setEntity]=useState(query.get('entity')||'all'),[program,setProgram]=useState('all'),[campaign,setCampaign]=useState(query.get('campaign')||'all');
 const [channel,setChannel]=useState(query.get('channel')||'all'),[start,setStart]=useState(dateOffset(today,-29)),[end,setEnd]=useState(today);
 const [view,setView]=useState(query.get('tab')&&query.get('tab')!=='performance'?'advanced':'overview');
 const [group,setGroup]=useState<'campaign'|'company'|'program'>('campaign');
 const [search,setSearch]=useState('');
 const [showAllPrograms,setShowAllPrograms]=useState(false),[showAllCampaigns,setShowAllCampaigns]=useState(false);
 const rangeValid=validReportRange(start,end);
 const result=useMemo(()=>data&&rangeValid?performanceReport(data,{entity,program,campaign,channel,start,end}):null,[data,rangeValid,entity,program,campaign,channel,start,end]);
 if(loading&&!data)return <LoadingPanel label="Loading company reports…"/>;
 if(error)return <ErrorPanel message={error} onRetry={refresh}/>;
 if(!data)return null;
 const selectedBrand=data.brands.find(b=>b.id===entity);
 const programs=[...new Set((entity==='all'?data.brands:selectedBrand?[selectedBrand]:[]).flatMap(b=>b.programs))].sort();
 const campaigns=data.campaigns.filter(c=>(entity==='all'||c.brandId===entity)&&(channel==='all'||c.channel===channel)&&(program==='all'||(program===UNASSIGNED_PROGRAM?!c.programs?.length:c.programs?.includes(program))));
 const resetCompany=(value:string)=>{setEntity(value);setProgram('all');setCampaign('all');};
 const onlyMessageChannel=['all','email','sms'].includes(channel);
 const replyLeads=result?[...new Map([...result.replies].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)).map(r=>[`${r.brandId}:${r.leadId}`,r])).values()].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).filter(r=>!search||`${r.leadId} ${r.sentiment}`.toLowerCase().includes(search.toLowerCase())):[];
 const companies=data.brands.map(b=>({id:b.id,name:b.name,sends:result?.rows.filter(r=>r.brandId===b.id).reduce((n,r)=>n+r.sends,0)||0,replies:result?.rows.filter(r=>r.brandId===b.id).reduce((n,r)=>n+r.replies,0)||0,interested:new Set(result?.replies.filter(r=>r.brandId===b.id&&r.sentiment==='interested').map(r=>r.leadId)).size})).filter(b=>entity==='all'||b.id===entity);
 function exportCsv(){if(!result)return;const columns=['Company','Campaign','Programs','Channel','Status','Recorded sends','Replies','Responding contacts','Interested contacts','Opt-outs','Start date','End date'];const rows=result.rows.map(r=>[data!.brands.find(b=>b.id===r.brandId)?.name,r.name,r.programs.join(' + '),r.channel,r.status,r.sends,r.replies,r.respondingContacts,r.interested,r.optOuts,start,end]);const blob=new Blob(['\uFEFF'+[columns,...rows].map(r=>r.map(csvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`marketing-results-${start}-${end}.csv`;a.click();URL.revokeObjectURL(url);}
 const nav=<nav className={styles.tabs} aria-label="Report views">{[['overview','Performance overview'],['social','Social & SEO'],['leads','Lead results'],['advanced','Detailed reports & costs']].map(([id,label])=><button key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}</nav>;
 if(view==='advanced')return <div className={styles.workspace}>{nav}<p className={styles.notice}>Detailed reports retain their own company/channel filters and existing cost tools.</p><LegacyReports/></div>;
 return <main className={styles.workspace}><header className={styles.header}><div><p className={styles.eyebrow}>{selectedBrand?.name||'All accessible companies'}</p><h1>Marketing performance</h1><p>Understand which programs, campaigns and messages bring people closer to becoming clients.</p></div><div className={styles.actions}><button disabled={loading} onClick={()=>void refresh()}>{loading?'Refreshing…':'Refresh reports'}</button><button disabled={!result||!onlyMessageChannel} onClick={exportCsv}>Export campaign CSV</button></div></header>{nav}
 <section className={styles.filters} aria-label="Report filters"><label>Company<select value={entity} onChange={e=>resetCompany(e.target.value)}><option value="all">All accessible companies</option>{data.brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Program / service<select value={program} onChange={e=>{setProgram(e.target.value);setCampaign('all');}}><option value="all">All programs / services</option><option value={UNASSIGNED_PROGRAM}>General / unassigned</option>{programs.map(p=><option key={p}>{p}</option>)}</select></label><label>Channel<select value={channel} onChange={e=>{setChannel(e.target.value);setCampaign('all');}}>{[['all','All channels'],['email','Email'],['sms','Text / SMS'],['meta','Facebook & Instagram'],['tiktok','TikTok'],['google_ads','Google Ads'],['seo','SEO'],['linkedin','LinkedIn']].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Campaign<select value={campaign} onChange={e=>setCampaign(e.target.value)}><option value="all">All message campaigns</option>{campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>From<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Through<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></section>
 <div className={styles.meta}><span>Dates use New York time · {loadedAt?`Loaded ${new Date(loadedAt).toLocaleString()}`:'Loading'}</span><button onClick={()=>{setStart(dateOffset(today,-29));setEnd(today);}}>Last 30 days</button></div>
 {!rangeValid&&<p role="alert" className={styles.notice}>Choose a valid date range of up to 366 days; the end must follow the start.</p>}
 {result?.historyMayBeLimited&&<p role="alert" className={styles.notice}>Send history has reached the platform’s 20,000-record retrieval limit. Send totals and the trend may be incomplete. Do not use this view as a complete delivery or billing total.</p>}
 {(view==='social'||!onlyMessageChannel)?<section className={styles.panel}><h2>Social, search and website reporting</h2><p>Provider reports keep their own date ranges. Account totals are not assigned to a program or creative without a verified mapping.</p>{entity==='all'?<div className={styles.companyGrid}>{data.brands.map(b=><button key={b.id} onClick={()=>resetCompany(b.id)}><strong>{b.name}</strong><span>Open this company’s connections and reports →</span></button>)}</div>:<><div className={styles.metrics}><ConnectionCard entity={entity} platform="meta" label="Facebook & Instagram"/><ConnectionCard entity={entity} platform="tiktok" label="TikTok"/><ConnectionCard entity={entity} platform="google-ads" label="Google Ads"/><article className={styles.card}><h3>SEO & Analytics</h3><p>Review website traffic, search and audit data separately.</p><Link href={`/social?entity=${encodeURIComponent(entity)}&platform=seo`}>Open company SEO workspace →</Link></article></div><p className={styles.notice}>Post-level creative comparisons, LinkedIn reporting and application attribution are not available in this unified view yet. A saved profile link or plan is not proof of a working reporting connection.</p></>}</section>:result&&<>
 <section className={styles.metrics} aria-label="Message performance totals"><Metric label="Recorded sends" value={number(result.sends.length)} note="Email and SMS send events"/><Metric label="Incoming replies" value={number(result.replies.length)} note={`${number(result.respondingContacts)} responding contacts`}/><Metric label="Interested contacts" value={number(result.interested)} note="Recorded as interested in their reply"/><Metric label="Opt-out replies" value={number(result.replies.filter(r=>r.sentiment==='opt_out').length)} note="Opt-out responses in this period"/></section>
 <div className={styles.summary}><span><b>{number(result.rows.length)}</b> campaigns in view</span><span><b>{number(result.sends.filter(s=>s.channel==='email').length)}</b> email sends</span><span><b>{number(result.sends.filter(s=>s.channel==='sms').length)}</b> SMS sends</span><span>Applications <b>Not attributed</b></span></div>
 <p className={styles.caption}>These cards cover email and SMS only. Social reach, website visits and conversions are not combined into message totals. Replies are counted by reply date; they may follow sends outside this range.</p>
 {view==='leads'?<section className={styles.panel}><div className={styles.header}><div><h2>Responding leads</h2><p>Open a lead to see its company and campaign results.</p></div><label>Find lead / response<input aria-label="Find lead or response" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Lead ID or interested"/></label></div><div className={styles.tableScroll}><table><thead><tr><th>Lead</th><th>Company</th><th>Campaign</th><th>Response</th><th>Last reply</th></tr></thead><tbody>{replyLeads.slice(0,100).map(r=><tr key={`${r.brandId}:${r.leadId}`}><td><Link href={`/leads/${encodeURIComponent(r.leadId)}`}>Open contact · {r.leadId.slice(-8)}</Link></td><td>{data.brands.find(b=>b.id===r.brandId)?.shortName}</td><td><button onClick={()=>{setCampaign(r.campaignId);setView('overview');}}>{data.campaigns.find(c=>c.id===r.campaignId)?.name}</button></td><td>{r.sentiment.replaceAll('_',' ')}</td><td>{reportDay(r.createdAt)}</td></tr>)}</tbody></table></div>{!replyLeads.length&&<p className={styles.empty}>No recorded replies match these filters.</p>}{replyLeads.length>100&&<p>Showing the first 100 contacts. Narrow the date or campaign filter.</p>}</section>:<>
 <div className={styles.lower}><section className={styles.panel}><div className={styles.header}><div><p className={styles.eyebrow}>Daily activity</p><h2>Message volume</h2></div><span className={styles.legend}>● Sends <em>● Replies</em></span></div><ActivityChart trend={result.trend}/></section><section className={styles.panel}><p className={styles.eyebrow}>Program breakdown</p><h2>Where activity is happening</h2><p>Recorded sends and replies for each program.</p>{result.programs.length?(showAllPrograms?result.programs:result.programs.filter(p=>p.sends>0||p.replies>0).slice(0,4)).map((p,index)=><button className={styles.barRow} key={p.program} onClick={()=>{setProgram(p.program.includes(' + ')?'all':p.program==='General / unassigned'?UNASSIGNED_PROGRAM:p.program);setGroup('program');}}><span>{p.program}<small>{number(p.sends)} sends</small></span><div><i style={{width:`${p.sends/Math.max(1,...result.programs.map(x=>x.sends))*100}%`,background:reportColors[index%reportColors.length]}}/></div><strong>{number(p.replies)}<small>replies</small></strong></button>):<p className={styles.empty}>No message campaigns in this selection.</p>}<button className="company-report-expand" aria-expanded={showAllPrograms} onClick={()=>setShowAllPrograms(!showAllPrograms)}>{showAllPrograms?'Show activity only':`View all ${result.programs.length} programs`}</button><p className={styles.caption}>Multi-program campaigns stay together to avoid double counting.</p></section></div>
 <div className="company-report-chartGrid"><section className="company-report-colorPanel"><p className={styles.eyebrow}>Channel comparison</p><h2>Where messages went</h2><p>Recorded sends by channel in this selection.</p><ComparisonBars rows={[{label:"Email",value:result.sends.filter(s=>s.channel==="email").length,color:"#3b82f6"},{label:"Text / SMS",value:result.sends.filter(s=>s.channel==="sms").length,color:"#8b5cf6"}]}/></section><section className="company-report-colorPanel"><p className={styles.eyebrow}>Response breakdown</p><h2>What people replied</h2><p>Reply events by their recorded classification.</p><ComparisonBars rows={[{label:"Interested",value:result.replies.filter(r=>r.sentiment==="interested").length,color:"#14b8a6"},{label:"Other replies",value:result.replies.filter(r=>!["interested","opt_out"].includes(r.sentiment)).length,color:"#8b5cf6"},{label:"Opt-out",value:result.replies.filter(r=>r.sentiment==="opt_out").length,color:"#f59e0b"}]}/></section></div>
 <section className={styles.outcomes}><div><p className={styles.eyebrow}>Cost ledger</p><strong>{result.spend===null?'Not attributed':currency(result.spend)}</strong><p>{result.spend===null?'No program or campaign cost mapping.':'Company-assigned entries; shared costs excluded.'}</p></div><div><p className={styles.eyebrow}>Application tracking</p><strong>Not connected</strong><p>Website applications are not attributed to campaigns yet.</p></div><div><p className={styles.eyebrow}>Funded outcomes</p><strong>Not available</strong><p>Application costs and funding results need confirmed outcome data.</p></div></section>
 <section className={styles.panel}><div className={styles.header}><div><h2>Compare results</h2><p>Observed activity, not a statistically established winner. Click a campaign or company to drill down.</p></div><label>Group by<select value={group} onChange={e=>setGroup(e.target.value as typeof group)}><option value="campaign">Campaign</option><option value="company">Company</option><option value="program">Program / service</option></select></label></div><div className={styles.tableScroll}><table><thead><tr><th>{group==='campaign'?'Company / campaign':group==='company'?'Company':'Program / service'}</th>{group==='campaign'&&<><th>Program</th><th>Channel</th><th>Status</th></>}<th>Recorded sends</th><th>Replies</th><th>Interested contacts</th></tr></thead><tbody>{group==='campaign'?(showAllCampaigns?result.rows:result.rows.slice(0,10)).map(r=><tr key={r.id}><td><small>{data.brands.find(b=>b.id===r.brandId)?.name}</small><button onClick={()=>setCampaign(r.id)}>{r.name}</button></td><td>{r.programs.join(' + ')||'General / unassigned'}</td><td>{r.channel.toUpperCase()}</td><td><span className={styles.status}>{r.status}</span></td><td><span className="company-report-tableVolume"><b>{number(r.sends)}</b><i aria-hidden="true" style={{width:`${r.sends/Math.max(1,...result.rows.map(row=>row.sends))*100}%`}}/></span></td><td><button onClick={()=>{setCampaign(r.id);setView('leads');}}>{number(r.replies)}</button></td><td>{number(r.interested)}</td></tr>):group==='company'?companies.map(b=><tr key={b.id}><td><button onClick={()=>resetCompany(b.id)}>{b.name}</button></td><td>{number(b.sends)}</td><td>{number(b.replies)}</td><td>{number(b.interested)}</td></tr>):result.programs.map(p=><tr key={p.program}><td>{p.program}</td><td>{number(p.sends)}</td><td>{number(p.replies)}</td><td>{number(p.interested)} campaign contacts*</td></tr>)}</tbody></table></div>{group==='campaign'&&result.rows.length>10&&<button className="company-report-expand" aria-expanded={showAllCampaigns} onClick={()=>setShowAllCampaigns(!showAllCampaigns)}>{showAllCampaigns?'Show first 10 campaigns':`View all ${result.rows.length} campaigns`}</button>}{!result.rows.length&&<p className={styles.empty}>No campaigns match this selection. Choose another company, program or channel.</p>}{group==='program'&&<p className={styles.caption}>* A contact responding to multiple campaigns can appear in more than one campaign total.</p>}</section>
 </>}
 </>}
 <footer className={styles.caption}>This report is read-only. It does not launch, pause, schedule or change any ads or campaigns. Provider delivery confirmation and website attribution remain separate from recorded message activity.</footer>
 </main>;
}

function ComparisonBars({rows}:{rows:Array<{label:string;value:number;color:string}>}){
 const max=Math.max(1,...rows.map(row=>row.value));
 return <div className="company-report-comparisonBars">{rows.map(row=><div key={row.label}><div className="company-report-barLabel"><span><i aria-hidden="true" style={{background:row.color}}/>{row.label}</span><strong>{number(row.value)}</strong></div><div className="company-report-barTrack" aria-hidden="true"><i style={{background:row.color,width:`${row.value/max*100}%`}}/></div></div>)}</div>;
}

function ActivityChart({trend}:{trend:Array<{day:string;sends:number;replies:number}>}){
 const max=Math.max(1,...trend.map(d=>d.sends));
 const slot=900/Math.max(1,trend.length),width=Math.min(26,slot*.62);
 return <div className={styles.chart}><svg viewBox="0 0 960 190" role="img" aria-label="Daily recorded sends, with reply counts above days that received replies"><title>Daily message activity. Bars show sends; green markers show reply counts.</title><defs><linearGradient id="company-report-send-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b82f6"/><stop offset="100%" stopColor="#93c5fd"/></linearGradient></defs><text x="12" y="20" fill="#7a8798" fontSize="11">Peak {number(Math.max(0,...trend.map(d=>d.sends)))} sends / day</text>{trend.map((d,i)=>{const x=30+i*slot+(slot-width)/2,h=d.sends/max*105;return <g key={d.day}><rect x={x} y={145-h} width={width} height={h} rx="3" fill="url(#company-report-send-gradient)"><title>{d.day}: {number(d.sends)} recorded sends, {number(d.replies)} replies</title></rect>{d.replies>0&&<><circle cx={x+width/2} cy={Math.max(26,130-h)} r="4" fill="#218575"/><text x={x+width/2} y={Math.max(16,120-h)} textAnchor="middle" fontSize="11" fill="#218575">{d.replies}</text></>}</g>;})}<text x="30" y="178" fontSize="11" fill="#7a8798">{trend[0]?.day}</text><text x="930" y="178" textAnchor="end" fontSize="11" fill="#7a8798">{trend.at(-1)?.day}</text></svg><details><summary>View daily numbers</summary><table><thead><tr><th>Date</th><th>Sends</th><th>Replies</th></tr></thead><tbody>{trend.map(d=><tr key={d.day}><td>{d.day}</td><td>{d.sends}</td><td>{d.replies}</td></tr>)}</tbody></table></details></div>;
}
export default function CompanyPerformanceReports(){return <Suspense fallback={<LoadingPanel label="Loading report filters…"/>}><ReportsWorkspace/></Suspense>;}
