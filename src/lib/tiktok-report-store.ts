import { type IntegrationCompany } from "@/lib/integration-companies";
import {assertIntegrationAssetsAvailable} from "@/lib/integration-asset-isolation";
import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/db";
import { decryptAccountPassword, encryptAccountPassword } from "@/lib/account-vault";
import { TIKTOK_REPORT_KEY, tiktokStoredSchema, type TiktokStored,tiktokBindingFor } from "@/lib/tiktok-reporting";
export class TiktokRecordChanged extends Error {}
export async function readTiktokReport(entityId:IntegrationCompany="abstract") {
  const row = await getPrisma().companyAccountCredential.findUnique({ where: { entityId_key: { entityId, key: TIKTOK_REPORT_KEY } } });
  const stored=row?tiktokStoredSchema.parse(JSON.parse(decryptAccountPassword(row.encryptedValue,entityId,TIKTOK_REPORT_KEY))):null;
  if(stored){if(stored.entityId!==entityId)throw Error('Wrong company connection');tiktokBindingFor(stored);}return {row,stored};
}
export async function saveTiktokReport(stored: TiktokStored, revision: number, actor: string, message: string) {
  const next = tiktokStoredSchema.parse(stored),entityId=next.entityId;
  const binding=tiktokBindingFor(next);if(next.snapshot&&(next.snapshot.accountId!==binding.accountId||next.snapshot.username.toLowerCase()!==binding.username.toLowerCase()))throw Error('Wrong company report');
  return getPrisma().$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"tiktok-report:all-companies"}))::text`;
    const where = { entityId_key: { entityId, key: TIKTOK_REPORT_KEY } };
    const old = await tx.companyAccountCredential.findUnique({ where, select: { revision: true } });
    if ((old?.revision ?? 0) !== revision) throw new TiktokRecordChanged();
    await assertIntegrationAssetsAvailable(tx,entityId,TIKTOK_REPORT_KEY,{...next,binding});
    const encryptedValue = encryptAccountPassword(JSON.stringify(next), entityId, TIKTOK_REPORT_KEY);
    await tx.companyAccountCredential.upsert({ where, create: { id: randomUUID(), entityId, key: TIKTOK_REPORT_KEY, encryptedValue, updatedBy: actor }, update: { encryptedValue, revision: { increment: 1 }, updatedBy: actor } });
    await tx.companySetupEvent.create({ data: { id: randomUUID(), entityId, itemKey: "tiktok", message } });
  });
}
