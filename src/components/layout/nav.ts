import {
  Activity,
  Bell,
  Briefcase,
  Building2,
  ClipboardList,
  FileText,
  FolderKanban,
  Gauge,
  History,
  LayoutDashboard,
  LayoutTemplate,
  Plug,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/types/domain";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  minRole?: UserRole;
  /** Other path prefixes that count as this item (Usage covers the AI and Apollo pages). */
  alsoActiveOn?: string[];
}

export interface NavGroup {
  /** Shown above the group; the main group has none. */
  label: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/leads", label: "Qualified Leads", icon: Activity },
      { href: "/jobs", label: "All Jobs", icon: Briefcase },
      { href: "/profiles", label: "Search Profiles", icon: SlidersHorizontal },
      { href: "/companies", label: "Company Leads", icon: Building2, minRole: "OPERATOR" },
      { href: "/history", label: "Search History", icon: History, alsoActiveOn: ["/run/"] },
    ],
  },
  {
    label: "Proposals",
    items: [
      { href: "/proposals", label: "Drafts", icon: FileText },
      { href: "/past-projects", label: "Past Projects", icon: FolderKanban },
      { href: "/proposal-templates", label: "Templates", icon: LayoutTemplate },
    ],
  },
  {
    label: "Admin",
    items: [
      {
        href: "/ai-usage",
        label: "Usage",
        icon: Gauge,
        minRole: "OPERATOR",
        alsoActiveOn: ["/apollo-usage"],
      },
      { href: "/notifications", label: "Notifications", icon: Bell },
      { href: "/integrations", label: "Integrations", icon: Plug },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/audit", label: "Audit Logs", icon: ClipboardList, minRole: "ADMIN" },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  const prefixes = [item.href, ...(item.alsoActiveOn ?? [])];
  return prefixes.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
}
