import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createSign,createVerify} from 'node:crypto';
import {applicationSigningText,parseApplicationFeed} from '../src/lib/wordpress-applications';
import {workspaceRequestAllowed,type WorkspaceGrant} from '../src/lib/command-center-contract';
const record={id:10211,reference:'ACG-10211',program:'Home Equity Line of Credit (HELOC)',status:'submitted',test:true,submittedAt:'2026-12-15T10:00:00Z',updatedAt:'2026-12-15T10:00:00Z',notification:'queued'};
test('application feed projects only approved metadata, excludes private fields',()=>{
 const feed=parseApplicationFeed({applications:[{...record,email:'never@export.invalid',amount:100000,documents:['private']}],page:1,hasMore:false});
 assert.deepEqual(feed.applications,[record]);
 assert.throws(()=>parseApplicationFeed({applications:[{...record,reference:'ACG-222'}],page:1,hasMore:false}));
 assert.throws(()=>parseApplicationFeed({applications:[{...record,status:'auto_approved'}],page:1,hasMore:false}));
 assert.throws(()=>parseApplicationFeed({applications:Array(51).fill(record),page:1,hasMore:false}));
});
test('signatures bind request, company and pagination',()=>{
 const key=generateKeyPairSync('rsa',{modulusLength:2048});
 const text=applicationSigningText('1797330000',1);
 const sig=createSign('RSA-SHA256').update(text).sign(key.privateKey);
 assert.equal(createVerify('RSA-SHA256').update(text).verify(key.publicKey,sig),true);
 for(const changed of [applicationSigningText('1797330000',2),text.replace('abstract','ahava'),text.replace('GET','POST')])assert.equal(createVerify('RSA-SHA256').update(changed).verify(key.publicKey,sig),false);
});
test('existing bridge permits the read-only applications surface without exposing integration settings',()=>{
 const g={owner:false,canWrite:false,entityId:'abstract'} as WorkspaceGrant;
 assert.equal(workspaceRequestAllowed(g,'/alerts/applications','GET'),true);
 assert.equal(workspaceRequestAllowed(g,'/api/alerts/applications','GET'),true);
 assert.equal(workspaceRequestAllowed(g,'/api/alerts/applications','POST'),false);
 assert.equal(workspaceRequestAllowed(g,'/company-setup','GET'),false);
});
