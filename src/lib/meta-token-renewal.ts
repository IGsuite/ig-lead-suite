import {z} from 'zod';
import {META_BINDINGS,verifyMetaReporting,type MetaStored} from './meta-reporting';

const DAY=86400_000;
export const META_RENEW_BEFORE=7*DAY;

/** Abstract's existing expiring system-user token only. Never request new scopes or revoke the working token. */
export async function renewAbstractMeta(config:MetaStored,fetcher:typeof fetch=fetch,now=new Date()):Promise<{config:MetaStored;attempted:boolean;failed:boolean}>{
 const idle={config,attempted:false,failed:config.renewal?.failed??false};
 if(config.entityId!=='abstract'||config.revoked||!config.accessToken||!config.appSecret)return {...idle,failed:false};
 if(Date.parse(config.snapshot.expiresAt)<=now.getTime())return idle;
 if(config.renewal&&Date.parse(config.renewal.nextAttemptAt)>now.getTime())return idle;
 // The first check validates that renewal is supported; later checks renew in the final week.
 if(config.renewal?.lastSuccessAt&&Date.parse(config.snapshot.expiresAt)>now.getTime()+META_RENEW_BEFORE)return idle;
 const lastAttemptAt=now.toISOString(),nextRetry=new Date(now.getTime()+DAY).toISOString();
 try{
  const url=new URL('https://graph.facebook.com/v26.0/oauth/access_token');
  url.searchParams.set('grant_type','fb_exchange_token');url.searchParams.set('client_id',META_BINDINGS.abstract.appId);
  url.searchParams.set('client_secret',config.appSecret);url.searchParams.set('set_token_expires_in_60_days','true');url.searchParams.set('fb_exchange_token',config.accessToken);
  // Provider requires these query parameters. Never log the URL, response, or raw errors.
  const response=await fetcher(url,{method:'GET',headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok||Number(response.headers.get('content-length'))>16000)throw Error('Renewal unavailable');
  const raw=await response.text();if(raw.length>16000)throw Error('Unexpected response');
  const renewed=z.object({access_token:z.string().min(40).max(8000),token_type:z.string().optional(),expires_in:z.number().positive()}).parse(JSON.parse(raw));
  const snapshot=await verifyMetaReporting({...config,accessToken:renewed.access_token},fetcher,now);
  if(snapshot.expiresAt<=config.snapshot.expiresAt||Date.parse(snapshot.expiresAt)<now.getTime()+14*DAY)throw Error('Authorization needs renewal');
  const oldScopes=[...new Set(config.snapshot.permissions)].sort(),newScopes=[...new Set(snapshot.permissions)].sort();
  if(JSON.stringify(oldScopes)!==JSON.stringify(newScopes))throw Error('Permissions changed');
  const {lastFailureAt:_failure,...retained}=config;void _failure;
  return {attempted:true,failed:false,config:{...retained,accessToken:renewed.access_token,snapshot,renewal:{lastAttemptAt,lastSuccessAt:lastAttemptAt,nextAttemptAt:new Date(Date.parse(snapshot.expiresAt)-META_RENEW_BEFORE).toISOString(),failed:false}}};
 }catch{
  // Retain original access and report. Back off for a day and expose only a generic owner alert.
  return {attempted:true,failed:true,config:{...config,renewal:{lastAttemptAt,...(config.renewal?.lastSuccessAt?{lastSuccessAt:config.renewal.lastSuccessAt}:{}),nextAttemptAt:nextRetry,failed:true}}};
 }
}
