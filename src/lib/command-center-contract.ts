import {parseAgentWakePath} from './agent-fast-target';
import { createHmac, timingSafeEqual } from "node:crypto";

export const WORKSPACE_BASE = "/marketing/workspace";
export const CONTEXT_HEADER = "x-igf-workspace-context";
/** Native provider credentials are outside the general embedded action surface. */
export function nativeWorkspaceRequestAllowed(path:string,method:string){
  if(method==='POST'&&parseAgentWakePath(path))return true;
  return path === "/api/providers/company-readiness" && method === "GET" || path === '/api/creatives/promotions' && ['GET','POST'].includes(method);
}
export type WorkspaceGrant = {
  v: 1;
  aud: "ig-lead-suite";
  actorId: string;
  email: string;
  owner: boolean;
  canWrite: boolean;
  entityId: string | null;
  method: string;
  path: string;
  exp: number;
};

function key(secret: string | undefined) {
  if (!secret || secret.length < 32) throw new Error("A dedicated workspace key of at least 32 characters is required");
  return secret;
}

export function signWorkspaceGrant(grant: WorkspaceGrant, secret: string | undefined) {
  const body = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return body + "." + createHmac("sha256", key(secret)).update(body).digest("base64url");
}

export function verifyWorkspaceGrant(token: string | null, secret: string | undefined, request?: { method: string; path: string }, now = Date.now()): WorkspaceGrant | null {
  try {
    if (!token || token.length > 4096) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const signature = Buffer.from(parts[1], "base64url");
    const expected = createHmac("sha256", key(secret)).update(parts[0]).digest();
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
    const value = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as WorkspaceGrant;
    if (value.v !== 1 || value.aud !== "ig-lead-suite" || typeof value.actorId !== "string" || !value.actorId || typeof value.email !== "string" || !value.email.includes("@")) return null;
    if (typeof value.owner !== "boolean" || typeof value.canWrite !== "boolean" || (!value.owner && value.entityId === null)) return null;
    if (value.entityId !== null && (typeof value.entityId !== "string" || !/^[a-z0-9_-]{1,100}$/.test(value.entityId))) return null;
    if (!Number.isFinite(value.exp) || value.exp <= now || value.exp > now + 30_000) return null;
    if (typeof value.path !== "string" || !value.path.startsWith("/") || typeof value.method !== "string") return null;
    if (request && (value.method !== request.method || value.path !== request.path)) return null;
    return value;
  } catch { return null; }
}

/** A company workspace uses member ACLs even when its operator is the owner. */
export function workspaceSession(grant: WorkspaceGrant) {
  return {
    userId: grant.actorId,
    email: grant.email,
    role: grant.owner && grant.entityId === null ? "admin" as const : "member" as const,
    allowedEntityIds: grant.entityId ? [grant.entityId] : [],
    exp: grant.exp,
    workspace: { owner: grant.owner, canWrite: grant.canWrite, entityId: grant.entityId },
  };
}

/** Explicit bridge surface. Provider callbacks, sign-in, resets and user/vault management never pass through it. */
export function workspaceRequestAllowed(grant: WorkspaceGrant, path: string, method: string) {
  if (path.includes("\\") || /%(?:2f|5c|2e|25)/i.test(path) || path.includes("//")) return false;
  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(method)) return false;
  if (!["GET", "HEAD"].includes(method) && !grant.canWrite) return false;
  const fastTarget=parseAgentWakePath(path);if(fastTarget)return method==='POST'&&grant.owner&&grant.canWrite&&grant.entityId===fastTarget.companyId;
  if (/^\/(?:_next|email-assets)\//.test(path) || path === "/favicon.ico" || path === "/sample-leads.csv") return ["GET", "HEAD"].includes(method);
  if (!path.startsWith("/api/")) {
    if (/^\/(?:login|users|settings|company-setup|subscriptions)(?:\/|$)/.test(path)) return false;
    if (/^\/(?:autopilot|opt-outs)(?:\/|$)/.test(path)) return grant.owner && grant.entityId === null;
    return /^\/(?:dashboard|leads|campaigns|inbox|calendar|creatives|social|reports|brands|alerts|setup|marketing-workflows)(?:\/|$)/.test(path) || path === "/";
  }
  if (path === "/api/auth/session") return method === "GET";
  if (path === "/api/organic-posts") return method === "GET";
  if (/^\/api\/(?:campaigns|replies|social-campaigns|creatives|ads|brands|marketing-calendar|seo|alerts)(?:\/|$)/.test(path)) return true;
  if (path === "/api/platform") return method === "GET";
  if (path === "/api/providers/status" || path === "/api/providers/company-readiness") return method === "GET";
  if (/^\/api\/integrations\/(?:meta|tiktok-report|google-ads-report|n8n)$/.test(path)) return true;
  if ((path === "/api/leads/list" || (/^\/api\/leads\/[^/]+$/.test(path) && !["/api/leads/upload", "/api/leads/imports", "/api/leads/verify", "/api/leads/manual-packages", "/api/leads/audience"].includes(path))) && method === "GET") return true;
  if (path === "/api/leads/audience") return method === "GET";
  if (/^\/api\/(?:leads|opt-outs|autopilot|rotation)(?:\/|$)/.test(path)) return grant.owner && grant.entityId === null;
  if (path === "/api/costs") return grant.owner && grant.entityId === null;
  if (path === "/api/uploads/config" || path === "/api/uploads/token") return grant.canWrite;
  return false;
}
