import { createHash } from "node:crypto";
import { emailKey, phoneKey } from "@/lib/bulk-csv";
export type BusinessIdentity = { id?: string; email?: string | null; phone?: string | null; firstName?: string | null; lastName?: string | null; businessName?: string | null; ein?: string | null; businessAddress?: string | null; postalCode?: string | null };
export const einKey = (v?: string | null) => { const n=(v||"").replace(/\D/g,""); return n.length===9 && !/^0+$/.test(n) ? n : ""; };
export const businessKey = (v?: string | null) => (v||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\b(llc|inc|incorporated|corp|corporation|ltd|limited)\b/g," ").replace(/ +/g," ").trim();
export function addressBlock(a?: string | null, zip?: string | null) { const n=a?.trim().match(/^\d+/)?.[0], z=zip?.match(/^\d{5}/)?.[0];return n&&z?`${n}:${z}`:""; }
export function addressKey(v?: string | null) {const aliases:Record<string,string>={street:"st",road:"rd",avenue:"ave",boulevard:"blvd",drive:"dr",lane:"ln",court:"ct",suite:"unit",apartment:"unit",apt:"unit"};return (v||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(Boolean).map(x=>aliases[x]||x).join(" ");}
export function identityFingerprint(row: BusinessIdentity) {return createHash("sha256").update(JSON.stringify([emailKey(row.email),phoneKey(row.phone),businessKey(row.firstName),businessKey(row.lastName),businessKey(row.businessName),einKey(row.ein),addressKey(row.businessAddress),(row.postalCode||"").slice(0,5)])).digest("hex");}
export function duplicateReasons(row:BusinessIdentity, old:BusinessIdentity):string[] {
 const reasons:string[]=[];
 if(einKey(row.ein)&&einKey(row.ein)===einKey(old.ein))reasons.push("Same EIN");
 const name=businessKey(row.businessName);if(name.length>=4&&!['unknown','no name','none','test'].includes(name)&&name===businessKey(old.businessName))reasons.push("Matching business name");
 const a=addressKey(row.businessAddress),b=addressKey(old.businessAddress);
 if(a&&b&&a===b)reasons.push("Matching street address");
 else if(addressBlock(row.businessAddress,row.postalCode)&&addressBlock(row.businessAddress,row.postalCode)===addressBlock(old.businessAddress,old.postalCode)) {
  const x=new Set(a.split(' ')),y=new Set(b.split(' '));const overlap=[...x].filter(t=>y.has(t)).length;
  if(overlap/Math.max(x.size,y.size)>=0.6)reasons.push("Similar address in the same ZIP code");
 }
 return reasons;
}

export function contactConflicts(row:BusinessIdentity, old:BusinessIdentity) {
 const fields:[string,string,string][]=[['EIN',einKey(row.ein),einKey(old.ein)],['business name',businessKey(row.businessName),businessKey(old.businessName)],['address',addressKey(row.businessAddress),addressKey(old.businessAddress)],['contact name',businessKey([row.firstName,row.lastName].filter(Boolean).join(' ')),businessKey([old.firstName,old.lastName].filter(Boolean).join(' '))]];
 return fields.filter(([,a,b])=>a&&b&&a!==b).map(([name])=>'Shared email/phone with different '+name);
}
