import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DailyChart } from "@/components/dashboard/daily-chart";
import { MetricStrip } from "@/components/dashboard/metric-strip";
import { FetchLauncher } from "@/components/profiles/fetch-launcher";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, Panel } from "@/components/ui/panel";
import { ScoreMeter } from "@/components/ui/score-meter";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { isSafeLinkHref } from "@/lib/security/url";
import { formatCount, formatMicroUsd, formatMoney, shortId } from "@/lib/ui/format";
import { getAiSpendSummary } from "@/modules/ai-usage/service";
import { getDashboard } from "@/modules/dashboard/service";
import { fetchStates } from "@/modules/fetch-requests/service";
import { listProfiles } from "@/modules/profiles/service";
import { getProviders } from "@/modules/providers";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { actor } = await requireUser();
  const db = getDb();
  const [data, profiles, aiSpend] = await Promise.all([
    getDashboard(db, actor, getProviders()),
    listProfiles(db, actor),
    getAiSpendSummary(db, actor, "30"),
  ]);
  // "Fetch jobs" works on your own profiles that are not archived, the active one first.
  const fetchable = profiles
    .filter((p) => !p.archivedAt && p.ownerUserId === actor.id)
    .sort((a, b) => Number(b.active) - Number(a.active));
  const states = await fetchStates(db, getProviders(), actor, fetchable);
  const t = data.totals;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            {formatCount(t.activeProfiles)} active search {t.activeProfiles === 1 ? "profile" : "profiles"}.{" "}
            {data.latestSuccessfulRun ? (
              <>
                Last successful run finished <Time value={data.latestSuccessfulRun.finishedAt} />.
              </>
            ) : (
              "No successful run yet."
            )}
            {aiSpend && (
              <>
                {" "}
                AI spend last 30 days:{" "}
                <Link href="/ai-usage" className="tabular font-medium text-accent hover:underline">
                  {formatMicroUsd(aiSpend.costMicroUsd)} estimated, {formatCount(aiSpend.calls)}{" "}
                  {aiSpend.calls === 1 ? "call" : "calls"}
                </Link>
                .
              </>
            )}
          </p>
        </div>
        {hasRole(actor, "OPERATOR") && (
          <FetchLauncher
            profiles={fetchable.map((p) => ({ id: p.id, name: p.name, active: p.active }))}
            selectedId={fetchable[0]?.id ?? null}
            states={Object.fromEntries(states)}
          />
        )}
      </header>

      <MetricStrip
        label="Totals across all runs"
        metrics={[
          { label: "Runs", value: t.runs },
          {
            label: "Jobs discovered",
            value: t.jobsDiscovered,
            hint: `${t.uniqueJobsDiscovered} unique jobs`,
          },
          { label: "Qualified", value: t.qualified },
          { label: "Alerts sent", value: t.notificationsSent },
          { label: "Alerts failed", value: t.notificationsFailed, tone: "danger" },
        ]}
      />

      <Panel
        id="daily"
        title="Last 30 days"
        description="Qualified leads and e-mail alerts sent per day (UTC)."
      >
        <div className="px-4 py-4">
          <DailyChart data={data.daily} />
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel id="recent-runs" title="Recent runs">
          {data.recentRuns.length === 0 ? (
            <EmptyState title="No runs yet">Runs you start appear here with their results.</EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="tabular w-full text-left text-[13px]">
                <caption className="sr-only">Most recent runs</caption>
                <thead className="text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Run
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Profile
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Qualified
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Sent
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentRuns.map((run) => (
                    <tr key={run.id} className="border-b border-line last:border-0">
                      <td className="px-3 py-2">
                        <Link href={`/run/${run.id}`} className="font-medium text-accent hover:underline">
                          {shortId(run.id)}
                        </Link>
                        <div className="text-muted">
                          <Time value={run.createdAt} />
                        </div>
                      </td>
                      <td className="max-w-40 truncate px-3 py-2">{run.profileName}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="px-3 py-2 text-right">{formatCount(run.qualifiedCount)}</td>
                      <td className="px-3 py-2 text-right">{formatCount(run.notifiedCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel id="recent-leads" title="Recent qualified leads">
          {data.recentLeads.length === 0 ? (
            <EmptyState title="No qualified leads yet">
              Jobs that pass every rule and score at least the profile&apos;s minimum appear here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.recentLeads.map((lead) => (
                <li
                  key={`${lead.runId}-${lead.id}`}
                  className="flex items-start justify-between gap-4 px-4 py-3"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/jobs/${lead.id}`}
                      className="block truncate text-sm font-medium hover:text-accent hover:underline"
                      title={lead.title}
                    >
                      {lead.title}
                    </Link>
                    <p className="tabular text-[13px] text-muted">
                      {formatMoney(lead.budgetAmount, lead.currency)}, {lead.profileName}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <ScoreMeter score={lead.score} />
                    {isSafeLinkHref(lead.jobUrl) && (
                      <a
                        href={lead.jobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted hover:text-ink"
                        aria-label={`Open job posting: ${lead.title}`}
                      >
                        <ExternalLink className="size-4" />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div>
        <Panel
          id="failures"
          title="Recent problems"
          description="Runs that failed, were blocked or finished with errors."
        >
          {data.recentFailures.length === 0 ? (
            <EmptyState title="No problems in recent runs" />
          ) : (
            <ul className="divide-y divide-line">
              {data.recentFailures.map((run) => (
                <li key={run.id} className="flex items-start justify-between gap-4 px-4 py-2.5 text-[13px]">
                  <div className="min-w-0">
                    <Link href={`/run/${run.id}`} className="font-medium text-accent hover:underline">
                      Run {shortId(run.id)}
                    </Link>
                    <p className="truncate text-muted">
                      {run.errorSummary?.message ?? "See the run for details."}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge status={run.status} />
                    <span className="text-muted">
                      <Time value={run.createdAt} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
