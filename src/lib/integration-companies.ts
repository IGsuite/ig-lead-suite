import { z } from 'zod';
import type { SessionPayload } from '@/lib/auth';
import { canAccessEntity,isAdminSession } from '@/lib/acl';
export const integrationCompany=z.enum(['abstract','takemore','venture','bankable-credit']);
export type IntegrationCompany=z.infer<typeof integrationCompany>;
export const integrationCompanyNames:Record<IntegrationCompany,string>={abstract:'Abstract Capital Group',takemore:'Take More Funding',venture:'Venture Business Capital','bankable-credit':'Bankable Credit'};
/** An owner may configure the company selected in a signed workspace. Staff cannot. */
export function canManageIntegration(session:SessionPayload|null,entityId:string,write=false) {
 if(!session||!integrationCompany.safeParse(entityId).success||!canAccessEntity(session,entityId))return false;
 if(session.workspace)return session.workspace.owner===true&&(!write||session.workspace.canWrite===true);
 return isAdminSession(session);
}
