"use client";

import { suiteFetch as fetch } from "@/lib/suite-url";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Bell,
  ClipboardList,
  FerrisWheel,
  Inbox,
  LayoutDashboard,
  Images,
  ListChecks,
  LogIn,
  LogOut,
  Megaphone,
  Settings,
  Share2,
  Sparkles,
  ShieldOff,
  UserCog,
  Users,
} from "lucide-react";
import { useClientPathname } from "@/hooks/use-client-pathname";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/brand";
import { cn } from "@/lib/utils";
import {CompanyLogo,useCompanyAppearance} from "./company-appearance";
import {companyHref} from "@/lib/company-appearance";

const nav = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/alerts", label: "Alerts & Tasks", icon: Bell },
  { href: "/alerts/applications", label: "Applications", icon: ClipboardList },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/social", label: "Social Media", icon: Share2 },
  { href: "/social/studio", label: "Marketing AI Studio", icon: Sparkles },
  { href: "/creatives", label: "Ads", icon: Images },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/autopilot", label: "Autopilot", icon: FerrisWheel },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/brands", label: "Entities", icon: Building2 },
  { href: "/setup", label: "Go live", icon: ListChecks },
  { href: "/opt-outs", label: "Opt-outs", icon: ShieldOff },
  { href: "/users", label: "Users", icon: UserCog },
  { href: "/company-setup", label: "Company setup", icon: ClipboardList },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppSidebar() {
  const pathname = useClientPathname();
  const {company}=useCompanyAppearance();
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionRole, setSessionRole] = useState<string | null>(null);
  const [workspaceEntity, setWorkspaceEntity] = useState<string | null | undefined>(undefined);
  const embedded = !!process.env.NEXT_PUBLIC_WORKSPACE_BASE;

  useEffect(() => {
    void fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((json: { user?: { email?: string; role?:string; workspace?:{entityId:string|null} } | null }) => {
        setSessionEmail(json.user?.email || null);
        setSessionRole(json.user?.role || null);
        setWorkspaceEntity(json.user?.workspace?.entityId);
      })
      .catch(() => undefined);
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <aside className="flex h-full w-64 flex-col border-r border-[color:var(--ink-border)] bg-[color:var(--panel)]">
      <div className="company-sidebar-identity border-b border-[color:var(--ink-border)] px-5 py-5">
        <Link href="/dashboard" className="block">
          <div className="font-[family-name:var(--font-display)] text-xl leading-tight tracking-tight text-[color:var(--ink)] sm:text-2xl">
            <CompanyLogo/>{company?.name||PRODUCT_NAME}
          </div>
          <p className="mt-1 text-xs text-[color:var(--ink-muted)]">
            {company?PRODUCT_NAME:PRODUCT_TAGLINE}
          </p>
        </Link>
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {nav.filter(item=>{
          if(item.href==='/social/studio'&&company?.id&&company.id!=='abstract')return false;
          if(item.href === "/alerts/applications" && embedded && workspaceEntity !== null && workspaceEntity !== "abstract")return false;
          if(embedded && ["/users","/settings","/company-setup"].includes(item.href))return false;
          if(embedded && workspaceEntity !== null && ["/autopilot","/opt-outs"].includes(item.href))return false;
          return sessionRole!=="setup"||["/alerts","/company-setup"].includes(item.href);
        }).map((item) => {
          const active =
            pathname === item.href || (item.href !== "/alerts" && pathname.startsWith(`${item.href}/`));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={companyHref(item.href,company?.id)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                active
                  ? "bg-[color:var(--primary)] text-[color:var(--primary-foreground)]"
                  : "text-[color:var(--ink-soft)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--ink)]",
              )}
            >
              <Icon className="size-4 shrink-0" />
              {embedded && item.href === "/leads" ? (workspaceEntity === null ? "Shared leads" : "Company leads") : item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-[color:var(--ink-border)] p-4 text-xs text-[color:var(--ink-muted)]">
        {sessionEmail ? (
          <div className="mb-2 space-y-2">
            <div className="truncate text-[color:var(--ink-soft)]">
              {sessionEmail}
            </div>
            {!embedded && <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-2 text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]"
            >
              <LogOut className="size-3.5" /> Sign out
            </button>}
          </div>
        ) : (
          <Link
            href="/login"
            className="mb-2 flex items-center gap-2 text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]"
          >
            <LogIn className="size-3.5" /> Sign in
          </Link>
        )}
        Upload once · verify · rotate · never mix brands.
      </div>
    </aside>
  );
}
