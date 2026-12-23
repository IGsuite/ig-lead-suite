import {randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {z} from 'zod';
import type {SessionPayload} from './auth';
import {canManageIntegration} from './integration-companies';
import {accountVaultConfigured,encryptAccountPassword,decryptAccountPassword} from './account-vault';
import {readDirectConfig,saveDirectConfig,readDirectPublic,syncDirectTiktok} from './tiktok-direct-store';
import {TIKTOK_REDIRECT,TIKTOK_SCOPES,directClientKeySchema,exchangeDirectToken,fetchDirectReport,validateDirectPending} from './tiktok-direct';
import {getPrisma} from './db';
const cookieName='abstract_tiktok_oauth';
const headers={'Cache-Control':'no-store, private',Pragma:'no-cache'};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
export async function directRead(session:SessionPayload|null){
 const state=await readDirectPublic();const owner=!!session&&!session.workspace&&canManageIntegration(session,'abstract')&&accountVaultConfigured();
 const source=owner?await readDirectConfig():null;
 return json({...state,owner,revision:source?.row?.revision??0,configured:!!source?.config,clientKey:source?.config?.clientKey??'',mode:source?.config?.mode??'sandbox',authorized:!!source?.config?.token&&!source.config.revoked,callbackUrl:TIKTOK_REDIRECT});
}
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('configure_direct'),entityId:z.literal('abstract'),revision:z.number().int().min(0),clientKey:directClientKeySchema,clientSecret:z.string().min(8).max(2048),mode:z.enum(['sandbox','production']),approved:z.literal(true)}).strict(),
 z.object({action:z.enum(['start_direct','refresh_direct','disconnect_direct']),entityId:z.literal('abstract'),revision:z.number().int().min(0),approved:z.literal(true)}).strict()
]);
export async function directAction(request:Request,raw:unknown,session:SessionPayload|null){
 if(!session||session.workspace||process.env.COMMAND_CENTER_ONLY==='true'||!canManageIntegration(session,'abstract',true)||!accountVaultConfigured()||request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Open Abstract’s owner setup in native Lead Suite.'},403);
 try{const body=input.parse(raw),{row,config}=await readDirectConfig();if((row?.revision??0)!==body.revision)return json({error:'Connection changed. Reload before continuing.'},409);
 if(body.action==='configure_direct'){await saveDirectConfig({entityId:'abstract',username:'abstractcapitalgroup',clientKey:body.clientKey,clientSecret:body.clientSecret,mode:body.mode,token:null,revoked:false},body.revision,session.email);return json({saved:true});}
 if(!config||config.revoked)return json({error:'Save this company’s app configuration first.'},400);
 if(body.action==='start_direct'){
 const state=randomBytes(32).toString('base64url');const value=encryptAccountPassword(JSON.stringify({state,userId:session.userId,revision:row!.revision,exp:Date.now()+600000}),'abstract','tiktok-oauth-state');
 (await cookies()).set(cookieName,value,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api/integrations/tiktok-direct/callback',maxAge:600});
 const url=new URL('https://www.tiktok.com/v2/auth/authorize/');url.search=new URLSearchParams({client_key:config.clientKey,scope:TIKTOK_SCOPES.join(','),response_type:'code',redirect_uri:TIKTOK_REDIRECT,state}).toString();return json({authorizationUrl:url.href});
 }
 if(body.action==='disconnect_direct'){const saved=await saveDirectConfig({...config,token:null,revoked:true},body.revision,session.email);await getPrisma().tiktokOrganicSnapshot.updateMany({where:{entityId:'abstract'},data:{state:'disconnected',sourceRevision:saved.revision}});return json({disconnected:true});}
 await syncDirectTiktok(session.email);return directRead(session);
 }catch(error){return json({error:error instanceof z.ZodError?'Check the app environment, Client key and Client secret. Copy the app credentials from TikTok’s developer portal; do not use your TikTok password.':'Direct TikTok setup could not complete. Check the fields, app approval and protected storage.'},422);}
}
export async function directCallback(request:Request,session:SessionPayload|null){
 const jar=await cookies(),saved=jar.get(cookieName)?.value;jar.delete({name:cookieName,path:'/api/integrations/tiktok-direct/callback'});
 const finish=(result:string)=>NextResponse.redirect('https://www.igleadsuite.com/social?entity=abstract&platform=tiktok_reporting&direct='+result,{headers});
 try{
 if(!session||session.workspace||!canManageIntegration(session,'abstract',true)||!saved)throw Error('Owner session required');
 const url=new URL(request.url),{row,config}=await readDirectConfig();if(!config||config.revoked||!row||url.searchParams.has('error'))throw Error('Connection unavailable');
 validateDirectPending(JSON.parse(decryptAccountPassword(saved,'abstract','tiktok-oauth-state')),{state:url.searchParams.get('state'),userId:session.userId,revision:row.revision});
 const code=z.string().min(1).max(2048).parse(url.searchParams.get('code'));
 const token=await exchangeDirectToken(config,{code}),next={...config,token};await fetchDirectReport(next,[]); // Verify exact company before accepting credentials.
 await saveDirectConfig(next,row.revision,session.email);await syncDirectTiktok(session.email);return finish('checked');
 }catch{return finish('not_connected');}
}
