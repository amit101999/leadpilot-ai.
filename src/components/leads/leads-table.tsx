"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/ui/copy-button";
import { DataTable, type PageMeta } from "@/components/table/data-table";
import { ExportLink, FilterBar, SearchFilter, SelectFilter } from "@/components/table/filters";
import { Badge, StatusBadge, statusLabel } from "@/components/ui/badge";
import { ScoreMeter } from "@/components/ui/score-meter";
import { EmptyState } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { isSafeLinkHref } from "@/lib/security/url";
import { formatMoney } from "@/lib/ui/format";

export interface LeadRow {
  id: string;
  title: string;
  jobUrl: string | null;
  budgetType: string;
  budgetAmount: string | null;
  budgetMax: string | null;
  currency: string | null;
  paymentVerified: boolean | null;
  firstSeenAt: Date | string | null;
  evaluatedAt: Date | string | null;
  runId: string;
  profileName: string;
  score: number | null;
  tier: "HOT" | "WARM" | "COLD" | null;
  fitScore: number | null;
  potentialScore: number | null;
  potentialReasons: string[];
  decisionReasons: string[];
  decision: string;
  notificationStatus: string | null;
}

const PAYMENT: Record<string, { tone: "success" | "danger" | "neutral"; label: string }> = {
  true: { tone: "success", label: "Verified" },
  false: { tone: "danger", label: "Not verified" },
  null: { tone: "neutral", label: "Unknown" },
};

/** Hover text for the Status badge: the stored decision reason, or what the tier means. */
function statusExplanation(lead: LeadRow): string | undefined {
  if (lead.decisionReasons[0]) return lead.decisionReasons[0];
  if (lead.tier === "HOT")
    return "Hot lead: the score is at or above the profile's AI min score, so an alert is sent.";
  if (lead.tier === "WARM")
    return "Warm lead: the score is just below the profile's AI min score; kept, no alert.";
  return undefined;
}

const columns: ColumnDef<LeadRow, unknown>[] = [
  {
    id: "title",
    header: "Job",
    cell: ({ row }) => {
      const lead = row.original;
      return (
        <div className="min-w-56 max-w-md">
          <div className="flex items-start gap-1.5">
            <Link
              href={`/jobs/${lead.id}`}
              className="font-medium text-ink hover:text-accent hover:underline"
            >
              {lead.title}
            </Link>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-muted">
            <Badge tone="info" className="max-w-56 truncate" title={lead.profileName}>
              {lead.profileName}
            </Badge>
            {isSafeLinkHref(lead.jobUrl) && (
              <>
                <a
                  href={lead.jobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-ink"
                  aria-label={`Open job posting: ${lead.title}`}
                >
                  <ExternalLink className="size-3.5" />
                  Open
                </a>
                <CopyButton value={lead.jobUrl} label="Copy job link" />
              </>
            )}
          </div>
        </div>
      );
    },
  },
  {
    id: "budget",
    header: "Budget",
    meta: { sortKey: "budget", align: "right" },
    cell: ({ row }) => (
      <div className="tabular whitespace-nowrap">
        {formatMoney(row.original.budgetAmount, row.original.currency)}
        <div className="text-muted">
          {row.original.budgetType === "FIXED"
            ? "Fixed"
            : row.original.budgetType === "HOURLY"
              ? "Hourly"
              : "Unknown"}
        </div>
      </div>
    ),
  },
  {
    id: "payment",
    header: "Payment",
    cell: ({ row }) => {
      const p = PAYMENT[String(row.original.paymentVerified)] ?? PAYMENT.null!;
      return <Badge tone={p.tone}>{p.label}</Badge>;
    },
  },
  {
    id: "score",
    header: "Lead score",
    meta: { sortKey: "score", align: "right" },
    cell: ({ row }) => (
      <div className="flex flex-col items-end gap-1">
        <ScoreMeter score={row.original.score} />
        {row.original.fitScore !== null && row.original.potentialScore !== null && (
          <span className="text-xs whitespace-nowrap text-muted">
            Fit {row.original.fitScore}, potential {row.original.potentialScore}
          </span>
        )}
      </div>
    ),
  },
  {
    id: "decision",
    header: "Status",
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        <span title={statusExplanation(row.original)} className="cursor-help">
          <StatusBadge status={row.original.tier ?? row.original.decision} />
        </span>
        {row.original.potentialReasons.length > 0 && (
          <span
            className="line-clamp-1 max-w-48 text-xs text-muted"
            title={row.original.potentialReasons.join(", ")}
          >
            {row.original.potentialReasons[0]}
          </span>
        )}
      </div>
    ),
  },
  {
    id: "found",
    header: "Found",
    meta: { sortKey: "firstSeen" },
    cell: ({ row }) => (
      <div className="whitespace-nowrap">
        <Time value={row.original.firstSeenAt} />
      </div>
    ),
  },
  {
    id: "alert",
    header: "Alert",
    cell: ({ row }) =>
      row.original.notificationStatus ? (
        <StatusBadge status={row.original.notificationStatus} />
      ) : (
        <span className="whitespace-nowrap text-muted">Not sent</span>
      ),
  },
];

const DECISIONS = ["NEEDS_REVIEW", "REJECTED", "AI_ERROR"];

export function LeadsTable({
  rows,
  meta,
  profiles,
  exportUrl,
}: {
  rows: LeadRow[];
  meta: PageMeta;
  profiles: Array<{ value: string; label: string }>;
  exportUrl: string;
}) {
  return (
    <>
      <FilterBar filterKeys={["search", "profileId", "decision", "fitLevel", "skill"]}>
        <SearchFilter param="search" label="Search" placeholder="Job title or source ID" />
        <SelectFilter param="profileId" label="Profile" options={profiles} allLabel="All profiles" />
        <SelectFilter
          param="decision"
          label="Status"
          allLabel="Qualified"
          options={[
            ...DECISIONS.map((d) => ({ value: d, label: statusLabel(d) })),
            { value: "any", label: "Any status" },
          ]}
        />
        <SearchFilter param="skill" label="Skill" placeholder="e.g. React" />
        <SelectFilter
          param="fitLevel"
          label="Fit level"
          allLabel="Any"
          options={[
            { value: "BEST_FIT", label: "Best fit (75-100)" },
            { value: "GOOD,BEST_FIT", label: "Good or better (50-100)" },
            { value: "GOOD", label: "Good (50-74)" },
            { value: "DECENT", label: "Decent (25-49)" },
            { value: "BAD", label: "Bad (0-24)" },
          ]}
        />
        <div className="ml-auto self-end">
          <ExportLink href={exportUrl} />
        </div>
      </FilterBar>
      <DataTable
        columns={columns}
        data={rows}
        meta={meta}
        caption="Qualified leads"
        defaultSort={{ key: "score", dir: "desc" }}
        empty={
          <EmptyState title="No leads match these filters">
            Leads appear after a run finds jobs that pass every rule and reach the minimum AI score.
          </EmptyState>
        }
      />
    </>
  );
}
