import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filenameListName,leadFileError,leadSourceChoices,selectedFileFields } from '../src/lib/lead-upload-form';

test('file picker and drop validation reject partial multiple-file uploads, bad types and oversized workbooks',()=>{
 assert.match(leadFileError([]),/one/);assert.match(leadFileError([{name:'a.csv',size:2},{name:'b.csv',size:2}]),/one/);
 assert.match(leadFileError([{name:'leads.pdf',size:100}]),/CSV or Excel/);assert.match(leadFileError([{name:'empty.csv',size:0}]),/empty/);
 assert.match(leadFileError([{name:'leads.xlsx',size:21*1024*1024}]),/Export/);assert.match(leadFileError([{name:'leads.csv',size:201*1024*1024}]),/Split/);
 for(const name of ['leads.CSV','a.xlsx','a.xls','a.xlsm'])assert.equal(leadFileError([{name,size:1024}]),'');
 assert.equal(leadFileError([{name:'a.csv',size:200*1024*1024}]),'');
});
test('filename defaults never overwrite a user-entered list or category',()=>{
 assert.equal(filenameListName('C:\\exports\\Enablement_January.CSV'),'Enablement January');
 assert.equal(filenameListName('report.csv.backup.csv'),'report.csv.backup');
 assert.equal(filenameListName('a'.repeat(220)+'.csv').length,200);
 assert.deepEqual(selectedFileFields('Enablement_January.csv',undefined,'','',['Enablementdata']),{groupName:'Enablement January',source:'Enablementdata'});
 assert.deepEqual(selectedFileFields('next.xlsx','old.csv','old','Referrals'),{groupName:'next',source:'Referrals'});
 assert.deepEqual(selectedFileFields('next.xlsx','old.csv','My hand-picked group','My vendor'),{groupName:'My hand-picked group',source:'My vendor'});
 assert.equal(leadSourceChoices(['Enablementdata'])[0].value,'Enablementdata');
 assert.equal(selectedFileFields('unknown.csv',undefined,'','').source,'');
});
