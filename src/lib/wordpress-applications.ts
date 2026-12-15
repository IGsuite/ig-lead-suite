import { createSign } from 'node:crypto';

export const APPLICATIONS_PATH = '/igf-marketing/v1/applications';
export type WebsiteApplication = {
  id: number; reference: string; program: string; status: string;
  test: boolean; submittedAt: string | null; updatedAt: string;
  notification: 'not_sent' | 'queued' | 'failed' | 'uncertain';
};
export type ApplicationFeed = { applications: WebsiteApplication[]; page: number; hasMore: boolean; checkedAt: string };
const statuses = new Set(['draft','received','documents','submitted','review','underwriting','approved','options','funded','completed','closed']);
export function applicationSigningText(timestamp: string, page: number) {
  return `GET\n${APPLICATIONS_PATH}\nabstract\n${timestamp}\n${page}`;
}
export function parseApplicationFeed(value: unknown): ApplicationFeed {
  const v = value as Partial<ApplicationFeed> | null;
  if (!v || !Array.isArray(v.applications) || v.applications.length > 50 || !Number.isInteger(v.page) || !v.page || typeof v.hasMore !== 'boolean') throw Error('Invalid website response');
  const applications = v.applications.map(a => {
    if (!a || !Number.isSafeInteger(a.id) || a.id < 1 || a.reference !== `ACG-${a.id}` || typeof a.program !== 'string' || a.program.length > 150 || !statuses.has(a.status) || typeof a.test !== 'boolean' || typeof a.updatedAt !== 'string' || !Number.isFinite(Date.parse(a.updatedAt)) || (a.submittedAt !== null && (typeof a.submittedAt !== 'string' || !Number.isFinite(Date.parse(a.submittedAt)))) || !['not_sent','queued','failed','uncertain'].includes(a.notification)) throw Error('Invalid application record');
    // Explicit projection: no contact, financial, document or account fields cross this boundary.
    return {id:a.id,reference:a.reference,program:a.program,status:a.status,test:a.test,submittedAt:a.submittedAt,updatedAt:a.updatedAt,notification:a.notification};
  });
  return {applications,page:v.page,hasMore:v.hasMore,checkedAt:new Date().toISOString()};
}
export async function readWebsiteApplications(page = 1): Promise<ApplicationFeed> {
  const key = process.env.ABSTRACT_APPLICATIONS_SIGNING_KEY;
  if (!key) throw Error('Application connection needs activation');
  const timestamp = String(Math.floor(Date.now()/1000));
  const signature = createSign('RSA-SHA256').update(applicationSigningText(timestamp,page)).sign(key,'base64');
  const response = await fetch(`https://abstractcapitalgroup.com/wp-json${APPLICATIONS_PATH}?page=${page}`,{
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'x-igf-time':timestamp,'x-igf-signature':signature,'Accept':'application/json'},
  });
  if (!response.ok) throw Error('Application connection unavailable');
  const text = await response.text(); if(text.length > 100000) throw Error('Invalid website response');
  const feed = parseApplicationFeed(JSON.parse(text));
  if(feed.page !== page) throw Error('Invalid website page');
  return feed;
}
