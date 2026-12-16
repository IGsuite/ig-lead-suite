import type {Prisma} from '@/generated/prisma/client';
import {decryptAccountPassword} from '@/lib/account-vault';
import {META_BINDINGS,META_CREDENTIAL_KEY} from '@/lib/meta-reporting';
import {TIKTOK_ACCOUNT,TIKTOK_REPORT_KEY} from '@/lib/tiktok-reporting';
import {GOOGLE_REPORT_ACCOUNT,GOOGLE_REPORT_KEY} from '@/lib/google-ads-reporting';
export class IntegrationAssetConflict extends Error {}
type RecordValue={entityId?:string;binding?:{pageId?:string;instagramId?:string;adAccountId?:string;accountId?:string;username?:string};accountId?:string;adAccountId?:string};
export function integrationAssets(key:string,value:RecordValue,entityId:string):string[]{
 if(key===META_CREDENTIAL_KEY){const b=value.binding||(entityId==='abstract'?META_BINDINGS.abstract:{});return [b.pageId&&'page:'+b.pageId,b.instagramId&&'instagram:'+b.instagramId,(value.adAccountId||b.adAccountId)&&'ad:'+(value.adAccountId||b.adAccountId)].filter(Boolean) as string[];}
 if(key===TIKTOK_REPORT_KEY)return ['tiktok:'+(value.binding?.accountId||(entityId==='abstract'?TIKTOK_ACCOUNT:'')),...(value.binding?.username?['username:'+value.binding.username.toLowerCase()]:[])].filter(v=>!v.endsWith(':'));
 if(key===GOOGLE_REPORT_KEY)return ['google:'+(value.accountId||(entityId==='abstract'?GOOGLE_REPORT_ACCOUNT:''))].filter(v=>!v.endsWith(':'));
 return [];
}
/** Caller holds the provider-wide transaction lock; bindings cannot race across companies. */
export async function assertIntegrationAssetsAvailable(tx:Prisma.TransactionClient,entityId:string,key:string,value:RecordValue){
 const selected=new Set(integrationAssets(key,value,entityId));
 if(entityId!=='abstract'&&integrationAssets(key,{},'abstract').some(id=>selected.has(id)))throw new IntegrationAssetConflict('This account is already reserved for another company.');
 const others=await tx.companyAccountCredential.findMany({where:{key,entityId:{not:entityId}},select:{entityId:true,encryptedValue:true}});
 for(const row of others){const saved=JSON.parse(decryptAccountPassword(row.encryptedValue,row.entityId,key)) as RecordValue;if(integrationAssets(key,saved,row.entityId).some(id=>selected.has(id)))throw new IntegrationAssetConflict('This account is already assigned to another company.');}
}
