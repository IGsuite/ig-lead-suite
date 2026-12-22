"use client";
import { ThemeProvider, useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import {CompanyAppearanceProvider} from './company-appearance';
const subscribe = () => () => {};
export function ThemePreferencesProvider({ children }: { children: React.ReactNode }) {
  return <ThemeProvider attribute="class" defaultTheme="company" themes={['company','light','charcoal','dark']} enableSystem storageKey={process.env.NEXT_PUBLIC_WORKSPACE_BASE?'igf-display-theme':'ig-lead-suite-theme'} disableTransitionOnChange><CompanyAppearanceProvider>{children}</CompanyAppearanceProvider></ThemeProvider>;
}
export function ThemePreference() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return <label className="flex items-center gap-2 text-xs text-[color:var(--ink-muted)]"><span>Appearance</span><select aria-label="Appearance" value={mounted ? theme || "company" : "company"} disabled={!mounted} onChange={event => setTheme(event.target.value)} className="rounded-lg border border-[color:var(--ink-border)] bg-[color:var(--panel)] px-2 py-2 text-[color:var(--ink)]"><option value="company">Company color (default)</option><option value="light">White</option><option value="charcoal">Charcoal</option><option value="dark">Dark</option><option value="system">Follow device</option></select></label>;
}
