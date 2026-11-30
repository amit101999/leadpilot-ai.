import type { Metadata } from "next";
import { UsageTabs } from "@/components/layout/usage-tabs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MetricStrip } from "@/components/dashboard/metric-strip";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";
import { q } from "@/lib/validation/common";
import { parseSearchParams, type RawSearchParams } from "@/lib/validation/search-params";
import type { ApolloAllowance } from "@/modules/apollo/types";
import {
  APOLLO_USAGE_RANGES,
  endpointLabel,
  getApolloUsage,
  getLiveApolloUsage,
  usageWarnings,
} from "@/modules/apollo-usage/service";
import { getProviders } from "@/modules/providers";
import { z } from "zod";

export const metadata: Metadata = { title: "Apollo Usage" };

const query = z.object({ days: q.enumOf(APOLLO_USAGE_RANGES) });

const CREDIT_LABELS: Record<string, string> = {
  lead_credit: "Credits (search, enrichment, email reveals)",
  direct_dial_credit: "Direct dial / mobile",
  export_credit: "Exports",
  ai_credit: "Apollo AI",
  power_up_credit: "Power-ups",
  conversation_credit: "Conversations",
  inbound_website_visitor_credit: "Website visitors (inbound)",
  contact_website_visitor_credit: "Website visitors (contacts)",
  web_search_record_credit: "Web search records",
  broadcast_credit: "Broadcasts",
  dialer: "Dialer (minutes)",
};

/** Used / limit with a bar; turns amber under 10% left and red when nothing is left. */
function Allowance({ label, a }: { label: string; a: ApolloAllowance }) {
  const used = a.limit > 0 ? Math.min(100, Math.round((a.consumed / a.limit) * 100)) : 0;
  const share = a.limit > 0 ? a.leftOver / a.limit : 1;
  const tone = a.leftOver <= 0 ? "bg-danger" : share < 0.1 ? "bg-warning" : "bg-accent";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="tabular text-muted">
          <span className="text-ink">{formatCount(a.leftOver)}</span> left of {formatCount(a.limit)} (
          {formatCount(a.consumed)} used)
        </span>
      </div>
      <div
        className="mt-1 h-2 overflow-hidden rounded-full bg-sunken"
        role="meter"
        aria-label={`${label}: ${used}% used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={used}
      >
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${used}%` }} />
      </div>
    </div>
  );
}

export default async function ApolloUsagePage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const { days = "30" } = parseSearchParams(query, await searchParams);
  const [data, live] = await Promise.all([
    getApolloUsage(getDb(), actor, days),
    getLiveApolloUsage(getProviders()),
  ]);
  const warnings = usageWarnings(live);
  const t = data.totals;
  const lead = live.credits?.credits.lead_credit;
  const otherCredits = Object.entries(live.credits?.credits ?? {}).filter(
    ([type, a]) => type !== "lead_credit" && a.limit > 0,
  );
  const maxDaily = Math.max(1, ...data.daily.map((d) => d.credits));

  return (
    <div className="flex flex-col gap-6">
      <UsageTabs current="apollo" />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Apollo Usage</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Your Apollo credit balance and rate limits (live from Apollo, free to check), and what LeadPilot
            spent from them. Company search costs 1 credit per page; enrichment 1 credit per company.
          </p>
        </div>
        <nav aria-label="Time range" className="flex rounded-control border border-line bg-surface p-0.5">
          {APOLLO_USAGE_RANGES.map((range) => (
            <Link
              key={range}
              href={`/apollo-usage?days=${range}`}
              aria-current={range === days ? "page" : undefined}
              className={cn(
                "rounded-[5px] px-3 py-1 text-[13px] font-medium text-muted hover:text-ink",
                range === days && "bg-accent-soft text-accent hover:text-accent",
              )}
            >
              {range} days
            </Link>
          ))}
        </nav>
      </header>

      {warnings.map((w) => (
        <p
          key={w.message}
          role="alert"
          className={cn(
            "rounded-panel border border-line px-4 py-3 text-[13px]",
            w.level === "danger" ? "bg-danger-soft" : "bg-warning-soft",
          )}
        >
          {w.message}
        </p>
      ))}

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          id="balance"
          title="Credit balance (Apollo account)"
          description={
            live.credits?.cycleEnd ? (
              <>
                This billing cycle renews <Time value={live.credits.cycleEnd} />. Includes usage outside
                LeadPilot.
              </>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-4 px-4 py-4">
            {!live.available || !live.credits ? (
              <p className="text-[13px] text-muted">
                {live.message ?? "Apollo did not return the credit balance."}
              </p>
            ) : (
              <>
                {lead && <Allowance label={CREDIT_LABELS.lead_credit!} a={lead} />}
                {otherCredits.map(([type, a]) => (
                  <Allowance key={type} label={CREDIT_LABELS[type] ?? type} a={a} />
                ))}
              </>
            )}
          </div>
        </Panel>

        <Panel
          id="limits"
          title="Rate limits (Apollo account)"
          description="Requests per window, shared by every user of the key."
        >
          <div className="flex flex-col gap-4 px-4 py-4">
            {!live.rateLimits ? (
              <p className="text-[13px] text-muted">
                {live.message ?? "Apollo did not return the rate limits."}
              </p>
            ) : (
              Object.entries(live.rateLimits).map(([endpoint, windows]) => (
                <div key={endpoint} className="flex flex-col gap-2">
                  <p className="text-[13px] font-semibold">{endpointLabel(endpoint)}</p>
                  {(["minute", "hour", "day"] as const).map((w) =>
                    windows[w] ? <Allowance key={w} label={`Per ${w}`} a={windows[w]!} /> : null,
                  )}
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      <MetricStrip
        label={`LeadPilot's Apollo usage, last ${days} days`}
        metrics={[
          { label: "Credits spent", value: t.credits },
          { label: "Search credits", value: t.searchCredits },
          { label: "Enrichment credits", value: t.enrichCredits },
          { label: "API calls", value: t.calls },
          { label: "Failed calls", value: t.failed, tone: "danger" },
          { label: "Rate-limited", value: t.rateLimited, tone: "danger" },
          { label: "Companies returned", value: t.records },
          {
            label: "Avg latency",
            value: 0,
            display: t.avgLatencyMs === null ? "–" : `${formatCount(t.avgLatencyMs)} ms`,
          },
        ]}
      />

      <Panel id="daily" title="Credits spent per day" description="UTC days, LeadPilot only.">
        {t.calls === 0 ? (
          <EmptyState title="No Apollo calls in this period" />
        ) : (
          <div className="relative overflow-x-auto px-4 py-3">
            <table className="tabular w-full text-left text-[13px]">
              <caption className="sr-only">Apollo credits and calls per day</caption>
              <thead className="text-muted">
                <tr>
                  <th scope="col" className="w-28 py-1 font-medium">
                    Day
                  </th>
                  <th scope="col" className="py-1 font-medium">
                    Credits
                  </th>
                  <th scope="col" className="w-20 py-1 text-right font-medium">
                    Calls
                  </th>
                  <th scope="col" className="w-20 py-1 text-right font-medium">
                    Failed
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.daily
                  .filter((d) => d.calls > 0)
                  .map((d) => (
                    <tr key={d.day} className="border-t border-line">
                      <td className="py-1">{d.day}</td>
                      <td className="py-1">
                        <div className="flex items-center gap-2">
                          <div
                            className="h-2 rounded-full bg-accent"
                            style={{ width: `${(d.credits / maxDaily) * 60}%` }}
                            aria-hidden
                          />
                          <span>{formatCount(d.credits)}</span>
                        </div>
                      </td>
                      <td className="py-1 text-right">{formatCount(d.calls)}</td>
                      <td className={cn("py-1 text-right", d.failed > 0 && "text-danger")}>
                        {formatCount(d.failed)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="by-endpoint" title="By endpoint">
          {data.byEndpoint.length === 0 ? (
            <EmptyState title="No Apollo calls in this period" />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="tabular w-full text-left text-[13px]">
                <caption className="sr-only">Apollo usage by endpoint</caption>
                <thead className="text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Endpoint
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Calls
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Companies
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Credits
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.byEndpoint.map((e) => (
                    <tr key={e.endpoint} className="border-b border-line last:border-0">
                      <td className="px-4 py-2">
                        <span className="font-medium">{endpointLabel(e.endpoint)}</span>
                        {e.failed > 0 && <div className="text-danger">{formatCount(e.failed)} failed</div>}
                      </td>
                      <td className="px-4 py-2 text-right">{formatCount(e.calls)}</td>
                      <td className="px-4 py-2 text-right">{formatCount(e.records)}</td>
                      <td className="px-4 py-2 text-right">{formatCount(e.credits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel id="by-search" title="By company search">
          {data.bySearch.length === 0 ? (
            <EmptyState title="No Apollo calls in this period" />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="tabular w-full text-left text-[13px]">
                <caption className="sr-only">Apollo usage by company search</caption>
                <thead className="text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Search
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Runs
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Credits
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.bySearch.map((s) => (
                    <tr key={s.searchId ?? "preview"} className="border-b border-line last:border-0">
                      <td className="px-4 py-2">
                        {s.searchId ? (
                          <Link
                            href={`/companies/${s.searchId}`}
                            className="font-medium text-accent hover:underline"
                          >
                            {s.name}
                          </Link>
                        ) : (
                          <span className="text-muted">Filter tests and checks</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">{formatCount(s.runs)}</td>
                      <td className="px-4 py-2 text-right">{formatCount(s.credits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel id="recent" title="Recent Apollo calls" description="The latest 25, newest first.">
        {data.recent.length === 0 ? (
          <EmptyState title="No Apollo calls recorded yet" />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="tabular w-full text-left text-[13px]">
              <caption className="sr-only">Most recent Apollo calls</caption>
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Call
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Result
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Companies
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Credits
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Left today
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((c) => (
                  <tr key={c.id} className="border-b border-line align-top last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap">
                      <Time value={c.createdAt} />
                      {c.runId && (
                        <div>
                          <Link
                            href={`/companies/runs/${c.runId}`}
                            className="text-muted hover:text-accent hover:underline"
                          >
                            {c.searchName ?? "Run"}
                          </Link>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2">{endpointLabel(c.endpoint)}</td>
                    <td className="max-w-xs px-4 py-2">
                      {c.ok ? <Badge tone="success">OK</Badge> : <Badge tone="danger">Failed</Badge>}
                      {c.httpStatus !== null && <span className="ml-1 text-muted">HTTP {c.httpStatus}</span>}
                      {c.attempts > 1 && <span className="ml-1 text-muted">{c.attempts} tries</span>}
                      {c.error && <p className="mt-0.5 text-muted">{c.error}</p>}
                    </td>
                    <td className="px-4 py-2 text-right">{formatCount(c.records)}</td>
                    <td className="px-4 py-2 text-right">{formatCount(c.credits)}</td>
                    <td className="px-4 py-2 text-right">{formatCount(c.dayLeft)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
