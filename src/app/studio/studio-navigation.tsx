"use client";

import { Bell, CalendarDays, CalendarCheck, Clock3, CreditCard, Layers3, Settings2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { NavigationDrawer } from "@/components/navigation-drawer";
import { AppearanceControl } from "@/components/appearance";
import { Button } from "@/components/ui/button";
import { House, LogOut } from "lucide-react";

const destinations = [
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "bookings", label: "Bookings", icon: CalendarCheck },
  { id: "availability", label: "Availability", icon: Clock3 },
  { id: "offers", label: "Session offers", icon: Layers3 },
  { id: "reminders", label: "Reminders", icon: Bell },
  { id: "billing", label: "Payments & policies", icon: CreditCard },
  { id: "workspace", label: "Workspace settings", icon: Settings2 },
] as const;

export function useStudioNavigation(hasWorkspace: boolean, owner: boolean, onboarding = false) {
  const section = useSearchParams().get("section");
  const links = destinations.filter(item => item.id === "workspace" || (hasWorkspace && (item.id !== "billing" || owner)));
  return { links, active: links.find(item => item.id === (section ?? (onboarding ? "availability" : null))) ?? links[0] };
}

export function StudioNavigation({ navigation, workspace, switcher, onSignOut }: { navigation: ReturnType<typeof useStudioNavigation>; workspace?: string; switcher: React.ReactNode; onSignOut: () => Promise<void> }) {
  const links = <nav aria-label="Studio sections">{navigation.links.map(({ id, label, icon: Icon }) =>
    <Link key={id} href={"/studio?section=" + id} scroll={false} aria-current={navigation.active.id === id ? "page" : undefined}>
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />{label}
    </Link>)}</nav>;
  const menu = <>
    <Link href="/" className="wordmark rail-brand"><span className="brand-mark" aria-hidden="true">K</span>Kairos Sessions</Link>
    {switcher || <p className="rail-workspace">Getting started</p>}
    {links}
    <div className="rail-tools">
      <nav aria-label="Site navigation"><Link href="/"><House size={18} aria-hidden="true" />Home</Link></nav>
      <AppearanceControl />
      <Button variant="outline" onClick={onSignOut}><LogOut size={17} aria-hidden="true" /> Sign out</Button>
    </div>
  </>;
  return <aside className="studio-sidebar">
    <div className="rail-content">{menu}</div>
    <div className="compact-nav"><NavigationDrawer label="Studio menu" desktopWidth={760}>{menu}</NavigationDrawer>
      <strong>{workspace || "Mentor studio"}</strong><AppearanceControl /></div>
  </aside>;
}
