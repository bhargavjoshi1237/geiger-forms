"use client";

import { Topbar as SuiteTopbar } from "@geiger/ui/topbar";
import { SidebarTrigger } from "@geiger/ui/sidebar";
import { ProfileDropdown } from "@/components/layout/profile-dropdown";
import { formNav } from "@/components/internal/sidebar/sidebar_nav";
import { NotificationsBell } from "./dialogue/notifications_bell";
import { SupabaseActivityLine } from "./supabase_activity_line";

const assetPrefix = process.env.NEXT_PUBLIC_ASSET_PREFIX || "";

// Sidebar nav in the CommandPalette's `{ title, icon, subItems }` shape; each entry keeps its view `id`.
const SEARCH_NAV = formNav.map((node) =>
  node.children
    ? { title: node.group, icon: node.Icon, subItems: node.children.map((child) => ({ id: child.id, title: child.title, icon: child.Icon })) }
    : { id: node.id, title: node.title, icon: node.Icon },
);

// Shared suite topbar (logo, ⌘K search palette, help, notifications, profile), matching geiger-events.
export function Topbar({ onViewChange = () => {} }) {
  return (
    <SuiteTopbar
      label="Forms"
      logoSrc={`${assetPrefix}/logo1.svg`}
      homeHref={assetPrefix || "/"}
      searchPlaceholder="Search Forms..."
      searchNav={SEARCH_NAV}
      searchRecentsKey="geiger:forms:search-recents"
      onSearchSelect={(item) => item?.id && onViewChange(item.id)}
      sidebarTrigger={<SidebarTrigger className="md:hidden -ml-2 text-foreground" />}
      notifications={<NotificationsBell />}
      profile={<ProfileDropdown />}
      activity={<SupabaseActivityLine />}
    />
  );
}
