import test from 'node:test';
import assert from 'node:assert/strict';
import {bucketReportTrend} from '../src/lib/report-chart-data';

test('weekly buckets start Monday, cross years and keep partial-period totals',()=>{
 const data=[{day:'2026-12-31',sends:5,replies:1},{day:'2027-01-03',sends:2,replies:0},{day:'2027-01-04',sends:3,replies:2}];
 const before=JSON.stringify(data),weeks=bucketReportTrend(data,'week');
 assert.deepEqual(weeks.map(w=>[w.day,w.sends,w.replies,w.firstDay,w.lastDay]),[['2026-12-28',7,1,'2026-12-31','2027-01-03'],['2027-01-04',3,2,'2027-01-04','2027-01-04']]);
 assert.equal(JSON.stringify(data),before);
});
test('calendar months preserve totals, empty days and year boundaries',()=>{
 const data=[{day:'2026-12-31',sends:5,replies:1},{day:'2027-01-01',sends:0,replies:0},{day:'2027-01-31',sends:7,replies:3}];
 const months=bucketReportTrend(data,'month');
 assert.deepEqual(months.map(m=>[m.label,m.sends,m.replies]),[['Dec 2026',5,1],['Jan 2027',7,3]]);
 assert.equal(bucketReportTrend(data,'day').length,3);
 assert.deepEqual(bucketReportTrend([],'month'),[]);
});
test('week boundaries stay stable across daylight-saving dates',()=>{
 const weeks=bucketReportTrend([{day:'2026-03-08',sends:2,replies:1},{day:'2026-03-09',sends:4,replies:0}],'week');
 assert.deepEqual(weeks.map(w=>w.day),['2026-03-02','2026-03-09']);
 assert.equal(weeks.reduce((n,w)=>n+w.sends,0),6);
});
