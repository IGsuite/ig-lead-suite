import test from 'node:test';
import assert from 'node:assert/strict';
import {companyEmailReadiness} from '../src/lib/go-live-providers';

test('mailbox and tracking checks fail independently and never retain a stale healthy result',async t=>{
 const keys=['SMARTLEAD_API_KEY','INSTANTLY_API_KEY','SMARTLEAD_CAMPAIGN_ABSTRACT','PUBLIC_APP_URL','EMAIL_WEBHOOK_SECRET'] as const;
 const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 const requests:string[]=[];
 let accountStatus=200,hookStatus=200,foreign=false;
 t.mock.method(globalThis,'fetch',async(input:string|URL|Request,init?:RequestInit)=>{
  const url=String(input);requests.push(url);assert.equal(init?.method||'GET','GET');
  if(url.includes('/email-accounts?'))return Response.json([{from_email:foreign?'info@another-company.example':'info@abstractcapitalgroup.com',is_smtp_success:true,is_imap_success:true}],{status:accountStatus});
  assert.match(url,/\/webhooks\?/);
  return Response.json([{webhook_url:'https://crm.example/api/webhooks/email?token=fixture-secret'}],{status:hookStatus});
 });
 try{
  process.env.SMARTLEAD_API_KEY='fixture-key';delete process.env.INSTANTLY_API_KEY;
  process.env.SMARTLEAD_CAMPAIGN_ABSTRACT='fixture-health-unique';
  process.env.PUBLIC_APP_URL='https://crm.example';process.env.EMAIL_WEBHOOK_SECRET='fixture-secret';
  const brand={id:'abstract',domain:'abstractcapitalgroup.com',phoneNumbers:[]};
  const state=(checks:Awaited<ReturnType<typeof companyEmailReadiness>>,id:string)=>checks.find(check=>check.id===id)?.state;
  hookStatus=404;
  let checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-sender'),'active');assert.equal(state(checks,'email-tracking'),'pending');
  accountStatus=503;hookStatus=200;
  checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-sender'),'needs_attention');assert.equal(state(checks,'email-tracking'),'pending');
  accountStatus=200;foreign=true;
  checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-sender'),'needs_attention');assert.equal(state(checks,'email-tracking'),'pending');
  foreign=false;
  checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-sender'),'active');assert.equal(state(checks,'email-tracking'),'active');
  for(const status of [401,403,404,429,503]){
   accountStatus=status;hookStatus=status;
   checks=await companyEmailReadiness(brand);
   assert.equal(state(checks,'email-sender'),'needs_attention');assert.equal(state(checks,'email-tracking'),'pending');
   for(const check of checks.filter(check=>['email-sender','email-tracking'].includes(check.id))){
    assert.match(check.detail,new RegExp(`HTTP ${status}`));
    assert.doesNotMatch(check.detail,/fixture-key|fixture-secret|api_key=|server\.smartlead/);
   }
  }
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('network failure https://provider.example/?api_key=fixture-key');});
  checks=await companyEmailReadiness(brand);
  assert.match(checks.find(check=>check.id==='email-sender')!.detail,/could not be reached/);
  assert.doesNotMatch(JSON.stringify(checks),/fixture-key|provider\.example/);
  const before=requests.length;delete process.env.SMARTLEAD_CAMPAIGN_ABSTRACT;
  checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-tracking'),'not_connected');assert.equal(requests.length,before);
  delete process.env.SMARTLEAD_API_KEY;
  checks=await companyEmailReadiness(brand);
  assert.equal(state(checks,'email-tracking'),'not_connected');assert.equal(requests.length,before);
 }finally{for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}}
});
