import type { SessionPayload } from "@/lib/auth";
import type { Lead, PlatformData } from "@/lib/types";

export function workspaceLead(lead: Lead, entityId: string): Lead {
  return { ...lead, source: "Company contacts", groupName: "Company contacts", purchaseDate: "", costCents: 0, uploadBatchId: undefined, manualPackages: [],
    offeredEntityIds: lead.offeredEntityIds.filter(id => id === entityId), lastEntityId: lead.lastEntityId === entityId ? entityId : null,
    convertedEntityId: lead.convertedEntityId === entityId ? entityId : null, smsConsents: lead.smsConsents?.filter(consent => consent.brandId === entityId) };
}

export function scopeWorkspaceData(data: PlatformData, session: SessionPayload): PlatformData {
  const entityId = session.workspace?.entityId;
  if (!entityId) return data;
  const replies = data.replies.filter(row => row.brandId === entityId), sendEvents = (data.sendEvents || []).filter(row => row.entityId === entityId);
  const contacts = new Set([...replies.map(row => row.leadId), ...sendEvents.map(row => row.leadId)]);
  const leads = data.leads.filter(lead => contacts.has(lead.id) || lead.offeredEntityIds.includes(entityId) || lead.convertedEntityId === entityId).map(lead => workspaceLead(lead, entityId));
  return { ...data, brands: data.brands.filter(row => row.id === entityId), leads, replies, sendEvents,
    campaigns: data.campaigns.filter(row => row.brandId === entityId), uploads: [], providerSpend: [],
    optOuts: data.optOuts.filter(row => row.brandId === entityId), costEntries: data.costEntries.filter(row => row.brandId === entityId),
    messageTemplates: data.messageTemplates.filter(row => row.brandId === entityId), adFolders: data.adFolders.filter(row => row.brandId === entityId), adAssets: data.adAssets.filter(row => row.brandId === entityId),
    socialCampaigns: data.socialCampaigns?.filter(row => row.entityId === entityId), socialConnections: data.socialConnections?.filter(row => row.entityId === entityId),
    rotation: { ...data.rotation, entityOrder: data.rotation.entityOrder.filter(id => id === entityId), quotas: data.rotation.quotas.filter(row => row.entityId === entityId) },
    // Shared pool totals, purchase sources and provider spend belong to the owner view.
    leadSummary: undefined };
}
