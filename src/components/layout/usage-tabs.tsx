import Link from "next/link";
import { cn } from "@/lib/ui/cn";

const TABS = [
  { key: "ai", href: "/ai-usage", label: "AI (OpenAI)" },
  { key: "apollo", href: "/apollo-usage", label: "Apollo credits" },
] as const;

/** Switches between the two usage pages, which share the single "Usage" navigation item. */
export function UsageTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Usage" className="flex gap-1 border-b border-line">
      {TABS.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm text-muted transition-colors hover:text-ink",
              active ? "border-accent font-medium text-ink" : "border-transparent",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
