import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/ui/cn";
import { FIT_LEVEL_RANGES, fitLevelOf, type FitLevel } from "@/modules/qualification/fit-level";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-sunken text-muted",
        info: "bg-info-soft text-info",
        accent: "bg-accent-soft text-accent",
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        danger: "bg-danger-soft text-danger",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

/** One mapping from every domain status to a tone and a readable label. */
const STATUS: Record<string, { tone: BadgeTone; label: string }> = {
  // runs
  QUEUED: { tone: "neutral", label: "Queued" },
  RUNNING: { tone: "accent", label: "Running" },
  COMPLETED: { tone: "success", label: "Completed" },
  COMPLETED_WITH_ERRORS: { tone: "warning", label: "Completed with errors" },
  FAILED: { tone: "danger", label: "Failed" },
  CANCELLED: { tone: "neutral", label: "Cancelled" },
  PAUSED: { tone: "warning", label: "Paused" },
  STOPPED: { tone: "neutral", label: "Stopped" },
  BLOCKED_SOURCE: { tone: "danger", label: "Source blocked" },
  // jobs and decisions
  NEW: { tone: "neutral", label: "New" },
  FILTERED_OUT: { tone: "danger", label: "Filtered out" },
  PENDING_AI: { tone: "neutral", label: "Pending AI" },
  QUALIFIED: { tone: "success", label: "Qualified" },
  // lead tiers
  HOT: { tone: "accent", label: "Hot lead" },
  WARM: { tone: "warning", label: "Warm lead" },
  COLD: { tone: "neutral", label: "Cold" },
  REJECTED: { tone: "danger", label: "Rejected" },
  NEEDS_REVIEW: { tone: "warning", label: "Needs review" },
  AI_ERROR: { tone: "danger", label: "AI error" },
  SOURCE_ERROR: { tone: "danger", label: "Source error" },
  // notifications
  RESERVED: { tone: "neutral", label: "Reserved" },
  SENDING: { tone: "accent", label: "Sending" },
  SENT: { tone: "success", label: "Sent" },
  FAILED_RETRYABLE: { tone: "warning", label: "Failed, will retry" },
  FAILED_PERMANENT: { tone: "danger", label: "Failed" },
  UNCERTAIN: { tone: "warning", label: "Delivery unknown" },
  // stages and integrations
  PENDING: { tone: "neutral", label: "Pending" },
  SKIPPED: { tone: "neutral", label: "Skipped" },
  CONNECTED: { tone: "success", label: "Connected" },
  CONFIGURED: { tone: "accent", label: "Configured" },
  NOT_CONFIGURED: { tone: "neutral", label: "Not configured" },
  NOT_AUTHORIZED: { tone: "danger", label: "Not authorized" },
  UNAVAILABLE: { tone: "danger", label: "Unavailable" },
  MOCK: { tone: "warning", label: "Mock" },
  // proposal drafts (SENT and REJECTED are shared with other statuses) and past-project indexing
  DRAFT: { tone: "neutral", label: "Draft" },
  RESPONDED: { tone: "info", label: "Responded" },
  NO_RESPONSE: { tone: "neutral", label: "No response" },
  CONVERTED: { tone: "success", label: "Converted" },
  INDEXED: { tone: "success", label: "Indexed" },
  STALE: { tone: "warning", label: "Needs re-index" },
  NOT_INDEXED: { tone: "warning", label: "Not indexed" },
  // AI calls
  SUCCESS: { tone: "success", label: "Success" },
  INVALID_OUTPUT: { tone: "warning", label: "Invalid output" },
  TIMEOUT: { tone: "danger", label: "Timed out" },
  RATE_LIMIT: { tone: "warning", label: "Rate limited" },
  PROVIDER_ERROR: { tone: "danger", label: "Provider error" },
};

export function statusLabel(status: string): string {
  return STATUS[status]?.label ?? status;
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const entry = STATUS[status] ?? { tone: "neutral" as const, label: status };
  return (
    <Badge tone={entry.tone} className={className}>
      {entry.label}
    </Badge>
  );
}

const FIT_TONES: Record<FitLevel, BadgeTone> = {
  BAD: "danger",
  DECENT: "warning",
  GOOD: "info",
  BEST_FIT: "success",
};

/** Bad / Decent / Good / Best fit for a lead score; nothing when there is no score. */
export function FitLevelBadge({
  score,
  className,
}: {
  score: number | null | undefined;
  className?: string;
}) {
  const level = fitLevelOf(score);
  if (!level) return null;
  const { label, min, max } = FIT_LEVEL_RANGES[level];
  return (
    <Badge tone={FIT_TONES[level]} className={className} title={`Lead score ${min}-${max}`}>
      {label}
    </Badge>
  );
}
