'use client';
import {useState} from 'react';
import {bucketReportTrend,type ReportInterval,type ReportTrendDay} from '@/lib/report-chart-data';

const number=(value:number)=>value.toLocaleString('en-US');
type BreakdownRow={label:string;value:number;color:string};

export function ReportBreakdown({rows}:{rows:BreakdownRow[]}){
 const [view,setView]=useState<'circle'|'bars'>('circle');
 const total=rows.reduce((sum,row)=>sum+row.value,0),max=Math.max(1,...rows.map(row=>row.value));
 const segments=rows.map((row,index)=>({...row,start:total?rows.slice(0,index).reduce((sum,previous)=>sum+previous.value,0)/total*100:0,length:total?row.value/total*100:0}));
 return <><div className="company-report-viewSwitch" aria-label="Breakdown chart style">{(['circle','bars'] as const).map(option=><button key={option} aria-pressed={view===option} onClick={()=>setView(option)}>{option==='circle'?'Circle':'Bars'}</button>)}</div><div className={view==='circle'?'company-report-donutLayout':'company-report-comparisonBars'}>
 {view==='circle'&&<svg className="company-report-donut" viewBox="0 0 160 160" role="img" aria-label={`Breakdown of ${number(total)} recorded events`}><circle cx="80" cy="80" r="59" fill="none" stroke="#e7ecf4" strokeWidth="16"/>{segments.filter(row=>row.value>0).map(row=><circle key={row.label} cx="80" cy="80" r="59" fill="none" pathLength="100" stroke={row.color} strokeWidth="16" strokeDasharray={`${row.length} ${100-row.length}`} strokeDashoffset={-row.start} transform="rotate(-90 80 80)"><title>{row.label}: {number(row.value)}</title></circle>)}<text x="80" y="80" textAnchor="middle" fill="#34465d" fontSize="26" fontWeight="600">{number(total)}</text><text x="80" y="101" textAnchor="middle" fill="#7a8798" fontSize="10">{total?'recorded events':'No activity'}</text></svg>}
 <div className="company-report-comparisonBars">{rows.map(row=><div key={row.label}><div className="company-report-barLabel"><span><i aria-hidden="true" style={{background:row.color}}/>{row.label}</span><strong>{number(row.value)}</strong></div>{view==='bars'&&<div className="company-report-barTrack" aria-hidden="true"><i style={{background:row.color,width:`${row.value/max*100}%`}}/></div>}</div>)}</div></div></>;
}

export function ReportTrendChart({trend,interval,onIntervalChange}:{trend:ReportTrendDay[];interval:ReportInterval;onIntervalChange:(value:ReportInterval)=>void}){
 const [view,setView]=useState<'trend'|'bars'>('trend'),[metric,setMetric]=useState<'sends'|'replies'>('sends');
 const buckets=bucketReportTrend(trend,interval),max=Math.max(1,...buckets.map(day=>day[metric]));
 const ticks=[...new Set([0,Math.ceil(max/2),max])];
 const color=metric==='sends'?'#3b82f6':'#8b5cf6';
 const x=(index:number)=>50+(index/Math.max(1,buckets.length-1))*850;
 const y=(value:number)=>180-value/max*140;
 const points=buckets.map((day,index)=>`${x(index)},${y(day[metric])}`).join(' ');
 const fill=buckets.length>1?`M ${x(0)} 180 L ${points.split(' ').join(' L ')} L ${x(buckets.length-1)} 180 Z`:'';
 const slot=850/Math.max(1,buckets.length),barWidth=Math.min(40,slot*.65);
 return <div className="company-report-chart">
 <div className="company-report-chartControls"><div className="company-report-viewSwitch" aria-label="Trend time grouping">{(['day','week','month'] as const).map(option=><button key={option} aria-pressed={interval===option} onClick={()=>onIntervalChange(option)}>{option==='day'?'Daily':option==='week'?'Weekly':'Monthly'}</button>)}</div><div className="company-report-viewSwitch" aria-label="Activity chart style">{(['trend','bars'] as const).map(option=><button key={option} aria-pressed={view===option} onClick={()=>setView(option)}>{option==='trend'?'Trend':'Bars'}</button>)}</div><label>Measure<select value={metric} onChange={event=>setMetric(event.target.value as typeof metric)}><option value="sends">Recorded sends</option><option value="replies">Incoming replies</option></select></label></div>
 <p className="company-report-caption">{interval==='week'?'Monday-start weeks. ':''}Only dates in your selected range are included; the first and last periods may be partial.</p>
 <svg viewBox="0 0 960 230" role="img" aria-label={`${interval==='day'?'Daily':interval==='week'?'Weekly':'Monthly'} ${metric==='sends'?'recorded sends':'incoming replies'} shown as ${view}`}><title>{metric==='sends'?'Recorded sends':'Incoming replies'} by {interval}</title>{ticks.map(tick=><g key={tick}><line x1="50" x2="930" y1={y(tick)} y2={y(tick)} stroke="#eef1f6"/><text x="38" y={y(tick)+4} textAnchor="end" fill="#7a8798" fontSize="11">{number(tick)}</text></g>)}{view==='trend'?<><path d={fill} fill={color} opacity=".10"/><polyline points={points} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round"/>{buckets.map((day,index)=><circle key={day.day} cx={x(index)} cy={y(day[metric])} r={buckets.length>90?2:4} fill="white" stroke={color} strokeWidth="2"><title>{day.label} ({day.firstDay} to {day.lastDay}): {number(day[metric])} {metric}</title></circle>)}</>:buckets.map((day,index)=><rect key={day.day} x={50+index*slot+(slot-barWidth)/2} y={y(day[metric])} width={barWidth} height={180-y(day[metric])} rx="3" fill={color}><title>{day.label} ({day.firstDay} to {day.lastDay}): {number(day[metric])} {metric}</title></rect>)}{buckets.map((day,index)=>(index%Math.max(1,Math.ceil(buckets.length/6))===0||index===buckets.length-1)&&<text key={day.day} x={view==='trend'?x(index):50+index*slot+slot/2} y="213" textAnchor={index===0?'start':index===buckets.length-1?'end':'middle'} fill="#7a8798" fontSize="10">{day.label}</text>)}</svg>
 <details><summary>View period numbers</summary><table><thead><tr><th>Period</th><th>Included dates</th><th>Sends</th><th>Replies</th></tr></thead><tbody>{buckets.map(day=><tr key={day.day}><td>{day.label}</td><td>{day.firstDay} – {day.lastDay}</td><td>{number(day.sends)}</td><td>{number(day.replies)}</td></tr>)}</tbody></table></details></div>;
}
