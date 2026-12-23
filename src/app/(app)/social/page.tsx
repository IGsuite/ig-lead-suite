"use client";
import {useCompanyAppearance} from "@/components/company-appearance";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {CompanyConnectionsWorkspace} from "@/components/company-connections-workspace";
import SocialView from "./social-view.min.js";
import { SearchMarketingWorkspace } from "@/components/search-marketing-workspace";
import { LoadingPanel } from "@/components/state-panels";
import { isSearchPlatform } from "@/lib/marketing-platforms";
import { MetaReportingWorkspace } from "@/components/meta-reporting-workspace";
import { TiktokReportingWorkspace } from "@/components/tiktok-reporting-workspace";
import { OrganicPostsWorkspace } from "@/components/organic-posts-workspace";

function MarketingWorkspace() {
  const params = useSearchParams();
  const {company}=useCompanyAppearance();
  const channel = params.get("platform");
  const entity = params.get("entity") || params.get("brandId") || "";
  const activeChannel = channel === "organic" || channel === "connections" || channel === "meta_reporting" || channel === "tiktok_reporting" ? channel : isSearchPlatform(channel) ? channel : "social";
  return <>
    <nav aria-label="Marketing channels" className="mb-5 flex flex-wrap gap-2">
      {(company?.id||entity)==='abstract'&&<Link className="rounded-md border border-[color:var(--ink-border)] px-4 py-2 text-sm" href="/social/studio?entity=abstract">Marketing AI Studio</Link>}
      {[["connections", "Connections"], ["social", "Social media"], ["organic", "Organic calendar"], ["seo", "SEO"], ["google_ads", "Google Ads"], ["meta_reporting", "Meta reporting"], ["tiktok_reporting", "TikTok reporting"]].map(([id, label]) => <Link key={id} aria-current={activeChannel === id ? "page" : undefined} className="rounded-md border border-[color:var(--ink-border)] px-4 py-2 text-sm aria-[current=page]:bg-[color:var(--ink)] aria-[current=page]:text-[color:var(--panel)]" href={`/social?entity=${encodeURIComponent(company?.id||entity)}${id === "social" ? "" : `&platform=${id}`}`}>{label}</Link>)}
    </nav>
    {channel === "organic" ? <OrganicPostsWorkspace key={entity || "abstract"} entityId={entity || "abstract"}/> : channel === "connections" ? <CompanyConnectionsWorkspace initialEntity={entity}/> : channel === "tiktok_reporting" ? <TiktokReportingWorkspace key={entity || "abstract"} entityId={entity || "abstract"} /> : channel === "meta_reporting" ? <MetaReportingWorkspace key={entity || "abstract"} entityId={entity || "abstract"} /> : isSearchPlatform(channel) ? <SearchMarketingWorkspace key={`${entity}:${channel}`} platform={channel} initialEntity={entity} /> : <SocialView />}
  </>;
}
export default function SocialPage() { return <Suspense fallback={<LoadingPanel />}><MarketingWorkspace /></Suspense>; }
