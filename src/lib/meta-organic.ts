import { createHmac } from "node:crypto";
import { z } from "zod";
import { verifyMetaReporting, metaBindingSchema, metaSnapshotSchema, type MetaStored } from "./meta-reporting";

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
const id = z.string().regex(/^\d+(?:_\d+)?$/).max(100);
const date = z.iso.datetime();
export const providerPostSchema = z.object({
  id, platform: z.enum(["facebook", "instagram"]), accountId: z.string().regex(/^\d+$/),
  caption: z.string().max(10000), status: z.enum(["scheduled", "published"]),
  scheduledAt: date.nullable(), publishedAt: date.nullable(), permalink: z.string().nullable(),
  metrics: z.object({ likes: count, comments: count, shares: count, views: count, reach: count, uniqueViewers: count.optional() }),
  metricsCheckedAt: date.nullable(),
});
export type ProviderPost = z.infer<typeof providerPostSchema>;
export const providerSectionSchema = z.object({
  state: z.enum(["verified", "needs_access", "error", "stale"]), checkedAt: date,
  lastSuccessfulAt: date.nullable(), truncated: z.boolean(), detail: z.string().max(500),
  metricsUnavailable: z.number().int().nonnegative().max(10).optional(),
  posts: z.array(providerPostSchema).max(200),
});
export const metaOrganicSchema = z.object({
  entityId: z.string(), checkedAt: date, source: z.literal("meta_direct"), pageId: z.string().regex(/^\d+$/), instagramId: z.string().regex(/^\d+$/).nullable(), instagramInsightsAccess:z.boolean(), facebookInsightsAccess:z.boolean().optional(),
  connection:z.object({binding:metaBindingSchema,snapshot:metaSnapshotSchema,revoked:z.boolean(),lastFailureAt:date.optional()}).optional(),
  facebook: providerSectionSchema, facebookScheduled: providerSectionSchema,
  instagram: providerSectionSchema,
});
export type MetaOrganicReport = z.infer<typeof metaOrganicSchema>;
export const META_ORGANIC_KEY = "internal_meta_organic_snapshot_v1";

class OrganicReadError extends Error { constructor() { super("Meta could not complete this read. Check company permissions and token expiry."); } }
const emptyMetrics = () => ({ likes: null, comments: null, shares: null, views: null, reach: null, uniqueViewers: null });
const timestamp = (value: unknown): string | null => {
  const millis = typeof value === "number" ? value * 1000 : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(millis) && millis > 0 ? new Date(millis).toISOString() : null;
};
function permalink(value: unknown, platform: "facebook" | "instagram") {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 2000) throw new OrganicReadError();
  const url = new URL(value);
  const hosts = platform === "facebook" ? ["facebook.com", "www.facebook.com", "m.facebook.com", "fb.watch"] : ["instagram.com", "www.instagram.com"];
  if (url.protocol !== "https:" || !hosts.includes(url.hostname) || url.username || url.password || url.port) throw new OrganicReadError();
  return url.href;
}
const metric = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const pageSchema = z.object({data: z.array(z.record(z.string(), z.unknown())).max(100), paging: z.object({next: z.string().optional()}).optional()});

/** Fixed Graph origin/version, GET only, bounded bodies, no redirects or provider-error disclosure. */
async function read(path: string, token: string, secret: string, parameters: Record<string, string>, fetcher: typeof fetch) {
  if (!/^\d+(?:_\d+)?(?:\/(?:published_posts|scheduled_posts|media|insights))?$/.test(path)) throw new OrganicReadError();
  const url = new URL(path, "https://graph.facebook.com/v26.0/");
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  url.searchParams.set("appsecret_proof", createHmac("sha256", secret).update(token).digest("hex"));
  try {
    const response = await fetcher(url, {method:"GET", headers:{Authorization:`Bearer ${token}`, Accept:"application/json"}, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(12000)});
    if (!response.ok || !response.body) throw new OrganicReadError();
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    try { while (true) { const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > 1_000_000) { await reader.cancel(); throw new OrganicReadError(); } chunks.push(value); } }
    finally { reader.releaseLock(); }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (data.error) throw new OrganicReadError();
    return data;
  } catch { throw new OrganicReadError(); }
}

/** No stored login passwords are opened and no provider publishing endpoints are called. */
export async function fetchMetaOrganic(stored: MetaStored, fetcher: typeof fetch = fetch, now = new Date()): Promise<MetaOrganicReport> {
  if (stored.revoked) throw new OrganicReadError();
  const originalFetch=fetcher,deadline=AbortSignal.timeout(50_000);
  fetcher=(input,init)=>originalFetch(input,{...init,signal:AbortSignal.any([deadline,...(init?.signal?[init.signal]:[])])});
  // Organic ownership requires Page/Instagram verification, not another ad-report pull.
  const verified = await verifyMetaReporting({...stored,adAccountId:undefined}, fetcher, now);
  const checkedAt = now.toISOString(), pageId = verified.page.id;
  const failure = (detail: string, state: "error" | "needs_access" = "error") => ({state,checkedAt,lastSuccessfulAt:null,truncated:false,detail,posts:[]});
  const success = (posts: ProviderPost[], truncated: boolean, detail: string) => ({state:"verified" as const,checkedAt,lastSuccessfulAt:checkedAt,truncated,detail,posts});
  let pageToken: string | null = null;
  try {
    const tokenResponse = await read(pageId, stored.accessToken, stored.appSecret, {fields:"access_token"}, fetcher);
    if (typeof tokenResponse.access_token === "string" && tokenResponse.access_token.length >= 20 && tokenResponse.access_token.length <= 8000) pageToken = tokenResponse.access_token;
  } catch { /* Published reads may work with existing company access even when a Page token is unavailable. */ }
  const token = pageToken || stored.accessToken;
  async function facebook(scheduled: boolean) {
    if (scheduled && !pageToken) return failure("Facebook scheduled-post reads require the company's Page access token. Existing manual schedules are retained.", "needs_access");
    try {
      const result = pageSchema.parse(await read(`${pageId}/${scheduled ? "scheduled_posts" : "published_posts"}`,token,stored.appSecret,{fields:"id,message,created_time,scheduled_publish_time,is_published,permalink_url",limit:"100"},fetcher));
      const posts = result.data.map(row => {
        const postId = id.parse(row.id); if (!postId.startsWith(pageId+"_")) throw new OrganicReadError();
        const publishedAt = scheduled ? null : timestamp(row.created_time), scheduledAt = timestamp(row.scheduled_publish_time);
        if (scheduled ? !scheduledAt || row.is_published === true : !publishedAt || row.is_published === false) throw new OrganicReadError();
        return providerPostSchema.parse({id:postId,platform:"facebook",accountId:pageId,caption:row.message ?? "",status:scheduled?"scheduled":"published",scheduledAt,publishedAt,permalink:permalink(row.permalink_url,"facebook"),metrics:emptyMetrics(),metricsCheckedAt:null});
      });
      if (!scheduled) await metrics(posts, token);
      const missing=scheduled?0:posts.slice(0,10).filter(p=>!p.metricsCheckedAt).length;
      return {...success(posts,!!result.paging?.next,scheduled?"Facebook returned these scheduled posts. A missing post is not proof of cancellation.":`Published Facebook posts; performance reads cover up to 10 recent posts. ${missing?`${missing} performance reads are unavailable; review Page read access. `:''}${verified.permissions.includes('read_insights')?'Page Insights reads views, unique media viewers and reactions. Unique viewers are not Instagram reach.':'Facebook Page Insights needs read_insights access.'} Missing values stay unavailable.`),metricsUnavailable:missing};
    } catch { return failure(scheduled?"Facebook did not permit scheduled-post reads. No schedules were changed.":"Facebook published posts could not refresh. Review the company's Page read access."); }
  }
  async function metrics(posts: ProviderPost[], accessToken: string) {
    const selected = posts.slice(0,10);
    // Three bounded requests at a time. Missing metrics are not zero activity.
    for (let offset=0;offset<selected.length;offset+=3) await Promise.all(selected.slice(offset,offset+3).map(async post => {
      try {
        if (post.platform === "facebook") {
          if(verified.permissions.includes('read_insights')){
            const names=['post_media_view','post_total_media_view_unique','post_reactions_by_type_total'];
            const collectInsights=(data:unknown)=>{
              for(const row of pageSchema.parse(data).data){
                if(typeof row.id==='string'&&!row.id.startsWith(post.id+'/'))continue;
                const value=(row.values as Array<{value:unknown}>|undefined)?.[0]?.value??(row.total_value as {value:unknown}|undefined)?.value;
                if(row.name==='post_media_view')post.metrics.views=metric(value)??post.metrics.views;
                if(row.name==='post_total_media_view_unique')post.metrics.uniqueViewers=metric(value)??post.metrics.uniqueViewers;
                if(row.name==='post_reactions_by_type_total'&&value&&typeof value==='object'&&!Array.isArray(value)){
                  const counts=Object.values(value);if(counts.length&&counts.every(v=>metric(v)!==null))post.metrics.likes=metric(counts.reduce<number>((sum,n)=>sum+(n as number),0))??post.metrics.likes;
                }
              }
            };
            try{collectInsights(await read(`${post.id}/insights`,accessToken,stored.appSecret,{metric:names.join(','),period:'lifetime'},fetcher));}
            catch{for(const name of names){try{collectInsights(await read(`${post.id}/insights`,accessToken,stored.appSecret,{metric:name,period:'lifetime'},fetcher));}catch{/* One unsupported metric does not erase other results. */}}}
          }
          const collect=(row:Record<string,unknown>)=>{
            if(row.id!==post.id)return;
            const value=row as {reactions?:{summary?:{total_count?:unknown}};comments?:{summary?:{total_count?:unknown}};shares?:{count?:unknown}};
            post.metrics.likes=metric(value.reactions?.summary?.total_count)??post.metrics.likes;
            post.metrics.comments=metric(value.comments?.summary?.total_count)??post.metrics.comments;
            post.metrics.shares=metric(value.shares?.count)??post.metrics.shares;
          };
          try{collect(await read(post.id,accessToken,stored.appSecret,{fields:"id,reactions.limit(0).summary(true),comments.limit(0).summary(true),shares"},fetcher));}
          catch{
            // A denied comments edge must not suppress permitted reaction/share counts.
            // Fixed fields and the original exact post ID; never fall back to another account.
            if(Object.values(post.metrics).every(v=>v===null))for(const field of ['reactions.limit(0).summary(true)','comments.limit(0).summary(true)','shares']){
              try{collect(await read(post.id,accessToken,stored.appSecret,{fields:`id,${field}`},fetcher));}catch{/* Preserve other permitted counts. */}
            }
          }
          if(Object.values(post.metrics).every(v=>v===null))return;
        } else {
          if (!verified.permissions.includes("instagram_manage_insights")) return;
          const result = pageSchema.parse(await read(`${post.id}/insights`,stored.accessToken,stored.appSecret,{metric:"views,reach,saved,shares"},fetcher));
          for (const row of result.data) { const value = metric((row.values as Array<{value:unknown}>|undefined)?.[0]?.value ?? (row.total_value as {value:unknown}|undefined)?.value); if (row.name === "views" || row.name === "reach" || row.name === "shares") post.metrics[row.name] = value; }
        }
        post.metricsCheckedAt = checkedAt;
      } catch { /* Base post identity/status stays valid when a metric is unsupported or denied. */ }
    }));
  }
  async function instagram() {
    if (!verified.instagram || !verified.permissions.includes("instagram_basic")) return failure("Instagram account read access is not verified for this company.","needs_access");
    const accountId = verified.instagram.id;
    try {
      const result = pageSchema.parse(await read(`${accountId}/media`,stored.accessToken,stored.appSecret,{fields:"id,caption,timestamp,permalink,like_count,comments_count",limit:"25"},fetcher));
      const posts = result.data.map(row => {
        const publishedAt = timestamp(row.timestamp); if (!publishedAt) throw new OrganicReadError();
        return providerPostSchema.parse({id:id.parse(row.id),platform:"instagram",accountId,caption:row.caption??"",status:"published",scheduledAt:null,publishedAt,permalink:permalink(row.permalink,"instagram"),metrics:{...emptyMetrics(),likes:metric(row.like_count),comments:metric(row.comments_count)},metricsCheckedAt:checkedAt});
      });
      await metrics(posts, stored.accessToken);
      return success(posts,!!result.paging?.next,verified.permissions.includes("instagram_manage_insights")?"Instagram returns published media here. Native future schedules are not confirmed by this feed. Detailed insights are checked for up to 10 posts; missing values are unavailable.":"Published media and basic engagement only. This company needs instagram_manage_insights read permission for reach and views. Native future schedules are not available from this feed.");
    } catch { return failure("Instagram media could not refresh. Review the linked account and read permissions."); }
  }
  const [published,scheduled,ig] = await Promise.all([facebook(false),facebook(true),instagram()]);
  return metaOrganicSchema.parse({entityId:stored.entityId,checkedAt,source:"meta_direct",pageId,instagramId:verified.instagram?.id??null,instagramInsightsAccess:verified.permissions.includes("instagram_manage_insights"),facebookInsightsAccess:verified.permissions.includes('read_insights'),facebook:published,facebookScheduled:scheduled,instagram:ig});
}

/** Failed checks retain dated evidence, never a fresh healthy status. */
export function retainOrganicEvidence(next: MetaOrganicReport, previous: MetaOrganicReport | null): MetaOrganicReport {
  if (!previous || previous.entityId !== next.entityId || previous.pageId !== next.pageId || previous.instagramId !== next.instagramId) return next;
  const merged = {...next};
  for (const key of ["facebook","facebookScheduled","instagram"] as const) if (next[key].state !== "verified") merged[key] = {...next[key],posts:previous[key].posts,lastSuccessfulAt:previous[key].lastSuccessfulAt};
  return metaOrganicSchema.parse(merged);
}

/** Successful publication reads do not establish successful performance reads. */
export function metaOrganicNeedsAttention(report:MetaOrganicReport){
  return [report.facebook,report.facebookScheduled,report.instagram].some(s=>s.state!=='verified')||!report.instagramInsightsAccess||
    (report.facebook.metricsUnavailable??report.facebook.posts.slice(0,10).filter(p=>!p.metricsCheckedAt).length)>0;
}

type ObservationIdentity = {id:string;platform:string;accountId:string;caption:string;scheduledAt:Date|string|null;providerPostId:string|null;status?:string};
/** Exact IDs or unique caption/time identities. A published post may have up to two minutes of provider delivery delay. */
export function matchOrganicObservations(observations: ObservationIdentity[], posts: ProviderPost[]) {
  const normalize = (value:string) => value.replace(/\s+/g,' ').trim().normalize("NFC");
  const candidates = (row:ObservationIdentity) => posts.filter(p=>{
   if(row.status==='cancelled'||row.status==='draft')return false;
   if(p.platform!==row.platform||p.accountId!==row.accountId)return false;
   if(row.providerPostId)return row.providerPostId===p.id;
   if(!row.caption||!normalize(row.caption)||normalize(row.caption)!==normalize(p.caption)||!row.scheduledAt)return false;
   const scheduled=new Date(row.scheduledAt).getTime(),observed=Date.parse(p.scheduledAt||p.publishedAt||'');
   return p.status==='published'?observed>=scheduled&&observed-scheduled<=120_000:scheduled===observed;
  });
  const matches = observations.map(row=>({row,posts:candidates(row)})).filter(x=>x.posts.length===1);
  return matches.filter(x=>matches.filter(y=>y.posts[0].platform===x.posts[0].platform&&y.posts[0].accountId===x.posts[0].accountId&&y.posts[0].id===x.posts[0].id).length===1).map(x=>({observationId:x.row.id,post:x.posts[0]}));
}
