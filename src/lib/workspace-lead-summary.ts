import { getPrisma } from "@/lib/db";
import { mapLead } from "@/lib/mappers";
import { workspaceLead } from "@/lib/workspace-data";
import type { PlatformData } from "@/lib/types";
import type { Prisma } from "@/generated/prisma/client";

/** Exact company totals; the small contact context returned to the UI is never used as a total. */
export async function attachWorkspaceLeadSummary<T extends PlatformData>(data: T, entityId: string): Promise<T> {
  const db = getPrisma();
  const where: Prisma.LeadWhereInput = { OR: [{offeredEntityIds:{has:entityId}}, {convertedEntityId:entityId}, {replies:{some:{brandId:entityId}}}, {sendEvents:{some:{entityId}}}] };
  const [total, fresh, suppressed, offered, conversions, recent] = await Promise.all([
    db.lead.count({where}),
    db.lead.count({where:{AND:[where,{optedOut:false,offeredEntityIds:{isEmpty:true}}]}}),
    db.lead.count({where:{AND:[where,{optedOut:true}]}}),
    db.lead.count({where:{offeredEntityIds:{has:entityId}}}),
    db.lead.count({where:{convertedEntityId:entityId}}),
    db.lead.findMany({where,select:{id:true},orderBy:[{createdAt:"desc"},{id:"desc"}],take:100}),
  ]);
  const context = await db.lead.findMany({where:{AND:[where,{id:{in:[...new Set([...recent.map(lead=>lead.id),...data.replies.map(reply=>reply.leadId)])]}}]}});
  return {...data,leads:context.map(row=>workspaceLead(mapLead(row),entityId)),leadSummary:{total,fresh,suppressed,sources:[],groups:[],packages:[],byBrand:{[entityId]:{offered,open:Math.max(0,total-offered),conversions}},rollups:[]}};
}
