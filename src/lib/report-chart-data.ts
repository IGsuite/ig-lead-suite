export type ReportInterval = 'day' | 'week' | 'month';
export type ReportTrendDay = {day:string;sends:number;replies:number};
export type ReportBucket = ReportTrendDay & {label:string;firstDay:string;lastDay:string};

// Input days already use the reporting timezone. Bucket calendar dates in UTC
// so daylight-saving changes cannot move a day into a different week.
export function bucketReportTrend(trend:ReportTrendDay[],interval:ReportInterval):ReportBucket[]{
 const buckets=new Map<string,ReportBucket>();
 const dayLabel=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
 const monthLabel=new Intl.DateTimeFormat('en-US',{month:'short',year:'numeric',timeZone:'UTC'});
 for(const row of trend){
  const date=new Date(`${row.day}T00:00:00Z`);
  if(interval==='week')date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
  if(interval==='month')date.setUTCDate(1);
  const key=date.toISOString().slice(0,10);
  const label=interval==='month'?monthLabel.format(date):interval==='week'?`Week of ${dayLabel.format(date)}`:dayLabel.format(date);
  const bucket=buckets.get(key)||{day:key,label,firstDay:row.day,lastDay:row.day,sends:0,replies:0};
  bucket.sends+=row.sends;bucket.replies+=row.replies;
  if(row.day<bucket.firstDay)bucket.firstDay=row.day;
  if(row.day>bucket.lastDay)bucket.lastDay=row.day;
  buckets.set(key,bucket);
 }
 return [...buckets.values()].sort((a,b)=>a.day.localeCompare(b.day));
}
