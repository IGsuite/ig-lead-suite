import test from 'node:test';
import assert from 'node:assert/strict';
import {sealPromotion,openPromotion,promotionDigest,requirePromotionOwner,canLaunchAbstract} from '../src/lib/approved-promotion-proof';
import {publishApprovedPhoto,promotionGraph} from '../src/lib/approved-promotion-provider';
import {promotionContent} from '../src/lib/approved-promotion-contract';
const key='synthetic-only-not-a-live-key-1234567890',now=Date.parse('2026-12-29T12:00:00Z');
test('approval preview binds exact content and expires; tampering never opens it',()=>{
 const value={purpose:'delivery_preview',content:{text:'Owner-reviewed copy',channel:'facebook'},expiresAt:now+600000},token=sealPromotion(value,key);
 assert.deepEqual(openPromotion(token,key,now),value);
 assert.throws(()=>openPromotion(token,key+'other',now));
 assert.throws(()=>openPromotion(token.replace(token[20],token[20]==='a'?'b':'a'),key,now));
 assert.throws(()=>openPromotion(token,key,now+600000));
 assert.notEqual(promotionDigest(value),promotionDigest({...value,content:{...value.content,text:'Changed copy'}}));
});
test('staff, view-only owners, other-company content and oversized email volumes cannot send',()=>{
 assert.throws(()=>requirePromotionOwner({owner:false,canWrite:true}));assert.throws(()=>requirePromotionOwner({owner:true,canWrite:false}));assert.throws(()=>requirePromotionOwner(null));requirePromotionOwner({owner:true,canWrite:true});
 const content={companyId:'abstract-capital-group',channel:'email',title:'Example',text:'Example copy',subject:'Subject',assetId:null,audienceTemplateId:'example',volume:1,sourceTaskId:null};
 assert(promotionContent.safeParse(content).success);assert(!promotionContent.safeParse({...content,companyId:'bankable-credit'}).success);assert(!promotionContent.safeParse({...content,volume:101}).success);assert(!promotionContent.safeParse({...content,channel:'tiktok'}).success);
 const member={userId:'synthetic',email:'staff@example.invalid',role:'member' as const,allowedEntityIds:['abstract'],exp:now+1000};
 assert.equal(canLaunchAbstract(member,'abstract'),false);assert.equal(canLaunchAbstract({...member,workspace:{owner:true,canWrite:true,entityId:'abstract'}},'abstract'),true);assert.equal(canLaunchAbstract({...member,workspace:{owner:true,canWrite:false,entityId:'abstract'}},'abstract'),false);assert.equal(canLaunchAbstract(member,'another-company'),true);
});
const input={channel:'instagram' as const,pageId:'102579522502024',instagramId:'17841451098883230',token:'synthetic',secret:'synthetic',text:'Unsent fixture caption',photo:new Uint8Array([1,2,3]),mediaUrl:'https://www.igleadsuite.com/api/creatives/promotions/media?proof=synthetic'};
const response=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
test('Instagram publishes only after its recorded container is confirmed ready, once',async()=>{
 const calls:{path:string;method:string}[]=[],phases:string[]=[];
 const fetcher:typeof fetch=async(url,init)=>{const path=new URL(String(url)).pathname,method=init?.method||'GET';calls.push({path,method});if(path.endsWith('/media'))return response({id:'123456789'});if(method==='GET')return response({status_code:'FINISHED'});return response({id:'987654321'});};
 const result=await publishApprovedPhoto(input,async id=>{phases.push(id);},fetcher,async()=>{});
 assert.equal(result.providerPostId,'987654321');assert.deepEqual(phases,['123456789']);assert.deepEqual(calls.map(c=>c.method),['POST','GET','POST']);assert.equal(calls.filter(c=>c.path.endsWith('/media_publish')).length,1);
});
test('pending processing and provider errors never trigger a publish retry',async()=>{
 let published=0,reads=0;
 const pending:typeof fetch=async(url,init)=>{const path=new URL(String(url)).pathname;if(path.endsWith('/media'))return response({id:'123456789'});if(init?.method==='GET'){reads++;return response({status_code:'IN_PROGRESS'});}published++;return response({id:'987654321'});};
 await assert.rejects(publishApprovedPhoto(input,async()=>{},pending,async()=>{}));assert.equal(reads,6);assert.equal(published,0);
 const failed:typeof fetch=async(url,init)=>{const path=new URL(String(url)).pathname;if(path.endsWith('/media'))return response({id:'123456789'});if(init?.method==='GET')return response({status_code:'FINISHED'});published++;return response({error:{message:'SECRET PROVIDER BODY'}},503);};
 await assert.rejects(publishApprovedPhoto(input,async()=>{},failed,async()=>{}),e=>e instanceof Error&&!e.message.includes('SECRET'));assert.equal(published,1);
});
test('Facebook requires a post ID, restricts the endpoint, and uploads only the selected photo',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async(url,init)=>{calls++;assert.equal(new URL(String(url)).pathname,'/v26.0/102579522502024/photos');assert.equal(init?.method,'POST');assert(init?.body instanceof FormData);assert.equal(init.body.get('message'),input.text);assert.equal(init.body.get('published'),'true');assert(init.body.get('source') instanceof Blob);return response({id:'123456789',post_id:'102579522502024_987654321'});};
 const result=await publishApprovedPhoto({...input,channel:'facebook'},async()=>assert.fail('Facebook has no Instagram container'),fetcher);assert.equal(result.providerPostId,'102579522502024_987654321');assert.equal(calls,1);
 await assert.rejects(promotionGraph('me/accounts',input.token,input.secret,'POST',{},fetcher));
 await assert.rejects(publishApprovedPhoto({...input,channel:'facebook'},async()=>{},async()=>response({id:'123456789'})));
});
