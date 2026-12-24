import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allowedEmailAttachmentUrl,readEmailConversation,readEmailAttachment,emailHistoryFailureMessage,InboxProviderError} from '../src/lib/providers/inbox';
import type {Reply,Brand} from '../src/lib/types';

test('history diagnostics expose controlled reasons but never raw private request errors',()=>{
 assert.match(emailHistoryFailureMessage(new InboxProviderError('Email conversation lookup failed (429)')),/lookup failed \(429\)/);
 assert.ok(!emailHistoryFailureMessage(new Error('https://private.invalid?api_key=fixture-secret')).includes('fixture-secret'));
});
test('attachment downloads never accept arbitrary hosts, local endpoints, credentials or insecure protocols',()=>{
 for(const url of ['http://server.smartlead.ai/file','https://127.0.0.1/file','https://server.smartlead.ai.evil.invalid/file','https://user:secret@server.smartlead.ai/file','https://server.smartlead.ai:444/file','file:///etc/passwd','https://metadata.google.internal/file'])assert.equal(allowedEmailAttachmentUrl(url),null);
 assert.ok(allowedEmailAttachmentUrl('https://example-bucket.s3.amazonaws.com/file?signature=example'));
});
test('full history keeps HTML and attachment metadata only after verifying company, lead and original mailbox',async()=>{
 const old=global.fetch,key=process.env.SMARTLEAD_API_KEY;process.env.SMARTLEAD_API_KEY='fixture';
 const brand={id:'fixture',domain:'fixture.invalid',phoneNumbers:[]} as unknown as Brand;
 const reply={brandId:'fixture',from:'client@example.invalid',providerContext:{campaignId:'123',mailbox:'info@fixture.invalid'}} as Reply;
 let wrong=false,quoted=false,extraRecipient=false,downloads=0;
 global.fetch=async(url,options)=>{
  const value=String(url);assert.notEqual(options?.method,'POST');
  if(value.includes('/leads/?'))return Response.json({id:9,email:reply.from,lead_campaign_data:[{campaign_id:123}]});
  if(value.includes('message-history')){assert.ok(value.includes('show_plain_text_response=false'));return Response.json({from:'info@fixture.invalid',to:reply.from,history:[{id:'765',type:'REPLY',from:wrong?'stranger@another.invalid':quoted?`${reply.from} "${reply.from}"`:reply.from,to:extraRecipient?'info@fixture.invalid, stranger@another.invalid':'info@fixture.invalid',email_body:'<p>Complete original</p><img src="https://example.invalid/image">',secret:'must not project',attachments:[{filename:'quote.pdf',url:'https://example-bucket.s3.amazonaws.com/quote.pdf'}]}]});}
  if(value.includes('email-accounts'))return Response.json([{from_email:'info@fixture.invalid'}]);
  if(value.startsWith('https://example-bucket.s3.amazonaws.com/')){downloads++;assert.equal(options?.redirect,'error');return new Response('%PDF-fixture');}
  throw Error('Unexpected URL');
 };
 try{const read=await readEmailConversation(reply,brand);assert.equal(read.mailbox,'info@fixture.invalid');assert.match(read.messages[0].html,/Complete original/);assert.equal(read.messages[0].attachments[0].filename,'quote.pdf');assert.ok(!JSON.stringify(read).includes('must not project'));assert.ok(!JSON.stringify(read).includes('s3.amazonaws.com'));const file=await readEmailAttachment(reply,brand,'765',0);assert.equal(file.bytes.toString(),'%PDF-fixture');assert.equal(downloads,1);quoted=true;assert.equal((await readEmailConversation(reply,brand)).messages[0].from,reply.from);extraRecipient=true;await assert.rejects(readEmailConversation(reply,brand),/different conversation/);extraRecipient=false;wrong=true;await assert.rejects(readEmailConversation(reply,brand),/different conversation/);await assert.rejects(readEmailAttachment(reply,brand,'765',0));assert.equal(downloads,1);}finally{global.fetch=old;if(key===undefined)delete process.env.SMARTLEAD_API_KEY;else process.env.SMARTLEAD_API_KEY=key;}
});
