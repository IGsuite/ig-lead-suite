import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
import type {SessionPayload} from './auth';
export function canLaunchAbstract(session:SessionPayload|null,entityId:string){return entityId!=='abstract'||(session?.workspace?session.workspace.owner&&session.workspace.canWrite:session?.role==='admin');}
export const promotionDigest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function sealPromotion(value:unknown,key:string){if(key.length<32)throw Error('Promotion signing is unavailable.');const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+createHmac('sha256',key).update('abstract-promotion:'+body).digest('base64url');}
export function openPromotion<T>(token:string,key:string,now=Date.now()):T{
 if(key.length<32||token.length>50000)throw Error('Invalid promotion preview.');
 const [body,signature,...rest]=token.split('.'),expected=createHmac('sha256',key).update('abstract-promotion:'+body).digest(),actual=Buffer.from(signature||'','base64url');
 if(rest.length||actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('Invalid promotion preview.');
 const value=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));
 if(!Number.isFinite(value.expiresAt)||value.expiresAt<=now||value.expiresAt>now+16*60_000)throw Error('Promotion preview expired.');
 return value as T;
}
export function requirePromotionOwner(actor:{owner:boolean;canWrite:boolean}|null){if(!actor?.owner||!actor.canWrite)throw Error('Only Issac can approve and send promotions.');}
