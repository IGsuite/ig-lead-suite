import type { SessionPayload } from "@/lib/auth";
import { isAdminSession } from "@/lib/acl";
import { einKey,type BusinessIdentity } from "@/lib/lead-duplicates";
export function canReviewLeadDuplicates(session:SessionPayload|null) {return !!session&&!session.workspace&&isAdminSession(session);}
export function publicDuplicateIdentity(row:BusinessIdentity) {return {id:row.id,businessName:row.businessName||'',firstName:row.firstName||'',lastName:row.lastName||'',email:row.email||'',phone:row.phone||'',einLast4:einKey(row.ein).slice(-4),businessAddress:row.businessAddress||'',postalCode:row.postalCode||''};}
