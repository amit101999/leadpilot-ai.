"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MetricStrip } from "@/components/dashboard/metric-strip";
import { ContactsPanel } from "./contacts-panel";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { ApiError, apiFetch } from "@/lib/http/client";
import { isSafeLinkHref } from "@/lib/security/url";
import { formatCount } from "@/lib/ui/format";
import { usePolling } from "@/lib/ui/use-polling";

export interface RunView {
  id: string;
  searchId: string;
  searchName: string;
  status: "QUEUED" | "RUNNING" | "PAUSED" | "COMPLETED" | "STOPPED" | "FAILED";
  stopReason: string | null;
  error: string | null;
  maxResults: number;
  maxCredits: number;
  creditsUsed: number;
  searchCredits: number;
  enrichCredits: number;
  discoveredCount: number;
  duplicateCount: number;
  enrichedCount: number;
  cacheReusedCount: number;
  relevantCount: number;
  irrelevantCount: number;
  pauseRequestedAt: string | null;
  stopRequestedAt: string | null;
}

interface ResultItem {
  companyId: string;
  name: string | null;
  domain: string | null;
  websiteUrl: string | null;
  linkedinUrl: string | null;
  shortDescription: string | null;
  industry: string | null;
  estimatedEmployees: number | null;
  country: string | null;
  city: string | null;
  matchedKeywords: string[];
  reasons: string[];
  aiVerdict: string | null;
  aiScore: number | null;
  status: "RELEVANT" | "IRRELEVANT";
}

const ACTIVE = new Set(["QUEUED", "RUNNING"]);
const STOP_REASONS: Record<string, string> = {
  TARGET_REACHED: "Collected the requested number of companies.",
  CREDIT_CAP: "Stopped at the credit cap.",
  EXHAUSTED: "Apollo has no more companies matching these filters.",
  STOPPED: "Stopped by you.",
  ERROR: "Failed.",
};

/** Live run progress (polls while active), run controls and the results table. */
export function RunProgress({ initial, zeroHints }: { initial: RunView; zeroHints: string[] }) {
  const { data } = usePolling<RunView>(`/api/company-search-runs/${initial.id}`, {
    initial,
    isDone: (r) => !ACTIVE.has(r.status),
  });
  const [override, setOverride] = useState<RunView | null>(null);
  const run = override && override.status !== data?.status ? override : (data ?? initial);
  const [busy, setBusy] = useState(false);

  async function control(action: "pause" | "resume" | "stop") {
    setBusy(true);
    try {
      const next = await apiFetch<RunView>(`/api/company-search-runs/${run.id}/${action}`, {
        method: "POST",
      });
      setOverride({ ...run, ...next });
      if (action === "resume") window.location.reload(); // restart polling for the resumed run
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  const active = ACTIVE.has(run.status);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={run.status} />
        <p className="text-sm text-muted" role="status">
          {active
            ? run.stopRequestedAt
              ? "Stopping after the current batch…"
              : run.pauseRequestedAt
                ? "Pausing after the current batch…"
                : `Searching… ${run.relevantCount} of ${run.maxResults} relevant companies so far.`
            : run.status === "PAUSED"
              ? (run.error ?? "Paused. Resume to continue where it stopped.")
              : (run.error ?? STOP_REASONS[run.stopReason ?? ""] ?? "")}
        </p>
        <div className="ml-auto flex gap-2">
          {run.status === "RUNNING" && !run.pauseRequestedAt && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => control("pause")}>
              Pause
            </Button>
          )}
          {run.status === "PAUSED" && (
            <Button size="sm" disabled={busy} onClick={() => control("resume")}>
              Resume
            </Button>
          )}
          {(active || run.status === "PAUSED") && !run.stopRequestedAt && (
            <Button size="sm" variant="danger" disabled={busy} onClick={() => control("stop")}>
              Stop
            </Button>
          )}
          {!active && run.relevantCount > 0 && (
            <Button size="sm" asChild>
              <a href={`/api/company-search-runs/${run.id}/export.xlsx`}>Download Excel</a>
            </Button>
          )}
        </div>
      </div>

      {!active && run.stopReason === "EXHAUSTED" && run.discoveredCount === 0 && (
        <div role="alert" className="rounded-panel border border-line bg-warning-soft px-4 py-3 text-[13px]">
          <p className="font-medium">
            Apollo found 0 companies for this search&apos;s filters, so nothing could be checked. It used{" "}
            {run.creditsUsed} credit{run.creditsUsed === 1 ? "" : "s"}.
          </p>
          {zeroHints.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-muted">
              {zeroHints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-muted">
            Edit the search and use <strong>Test filters</strong> (1 credit) to check the count before running
            again.
          </p>
        </div>
      )}

      <MetricStrip
        label="Run progress"
        metrics={[
          { label: "Relevant", value: run.relevantCount, hint: `Target ${run.maxResults}` },
          { label: "Not relevant", value: run.irrelevantCount },
          { label: "Found by search", value: run.discoveredCount },
          { label: "Duplicates skipped", value: run.duplicateCount },
          { label: "Enriched", value: run.enrichedCount },
          { label: "Reused (no cost)", value: run.cacheReusedCount },
          {
            label: "Credits used",
            value: run.creditsUsed,
            display: `${formatCount(run.creditsUsed)} / ${formatCount(run.maxCredits)}`,
            hint: `${run.searchCredits} search, ${run.enrichCredits} enrichment`,
          },
          { label: "Target", value: run.maxResults },
        ]}
      />

      <ResultsTable runId={run.id} refreshKey={`${run.relevantCount}-${run.irrelevantCount}`} />

      {run.relevantCount > 0 && (
        <ContactsPanel runId={run.id} runFinished={run.status === "COMPLETED" || run.status === "STOPPED"} />
      )}
    </div>
  );
}

function ResultsTable({ runId, refreshKey }: { runId: string; refreshKey: string }) {
  const [tab, setTab] = useState<"RELEVANT" | "IRRELEVANT">("RELEVANT");
  const [items, setItems] = useState<ResultItem[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ items: ResultItem[]; total: number }>(
      `/api/company-search-runs/${runId}/results?status=${tab}&pageSize=200`,
    )
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setTotal(page.total);
      })
      .catch(() => {
        // Keep the last list; progress polling shows connection problems.
      });
    return () => {
      cancelled = true;
    };
  }, [runId, tab, refreshKey]);

  return (
    <Panel
      id="results"
      title="Companies"
      description={total > items.length ? `Showing the first ${items.length} of ${total}.` : undefined}
      actions={
        <div
          role="tablist"
          aria-label="Result type"
          className="flex rounded-control border border-line p-0.5"
        >
          {(["RELEVANT", "IRRELEVANT"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-[5px] px-3 py-1 text-[13px] font-medium ${tab === t ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
            >
              {t === "RELEVANT" ? "Relevant" : "Not relevant"}
            </button>
          ))}
        </div>
      }
    >
      {items.length === 0 ? (
        <EmptyState title={tab === "RELEVANT" ? "No relevant companies yet" : "No rejected companies"} />
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">
              {tab === "RELEVANT" ? "Relevant" : "Not relevant"} companies
            </caption>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-2 font-medium">
                  Company
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Location
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Employees
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  {tab === "RELEVANT" ? "Matched" : "Why not"}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.companyId} className="border-b border-line align-top last:border-0">
                  <td className="max-w-md px-4 py-2">
                    <div className="flex items-center gap-2 font-medium">
                      {c.name ?? c.domain ?? "Unnamed company"}
                      {c.websiteUrl && isSafeLinkHref(c.websiteUrl) && (
                        <a
                          href={c.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted hover:text-ink"
                          aria-label={`Website of ${c.name ?? c.domain}`}
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                    </div>
                    {c.shortDescription && (
                      <p className="mt-0.5 line-clamp-2 text-muted">{c.shortDescription}</p>
                    )}
                  </td>
                  <td className="px-4 py-2 text-muted">
                    {[c.city, c.country].filter(Boolean).join(", ") || "–"}
                  </td>
                  <td className="tabular px-4 py-2 text-right">{formatCount(c.estimatedEmployees)}</td>
                  <td className="px-4 py-2 text-muted">
                    {tab === "RELEVANT"
                      ? c.matchedKeywords.join(", ") || "Apollo filters"
                      : c.reasons.join("; ")}
                    {c.aiVerdict && (
                      <p className="mt-0.5">
                        AI{c.aiScore !== null ? ` (${c.aiScore}/100)` : ""}: {c.aiVerdict}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
