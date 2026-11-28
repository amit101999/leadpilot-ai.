import { sql, type SQL } from "drizzle-orm";
import { ownerFilter, requireRole, type Actor } from "@/lib/auth/authorization";
import type { Database } from "@/lib/database/client";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import {
  APOLLO_TRACKED_ENDPOINTS,
  type ApolloAllowance,
  type ApolloCreditUsage,
  type ApolloRateLimits,
} from "@/modules/apollo/types";
import type { Providers } from "@/modules/providers";

export const APOLLO_USAGE_RANGES = ["7", "30", "90"] as const;
export type ApolloUsageRange = (typeof APOLLO_USAGE_RANGES)[number];

/** Warn when less than this share of an allowance is left. */
export const LOW_SHARE = 0.1;

/**
 * Calls in the window, scoped like searches: admins see every call (including test-filter previews, which
 * belong to no run), other users only calls made by runs of their own searches.
 */
function visibleCalls(actor: Actor, days: number): SQL {
  const owner = ownerFilter(actor);
  const since = sql`c.created_at >= now() - make_interval(days => ${days}::int)`;
  return owner
    ? sql`select c.*, s.name as search_name, s.id as search_id from apollo_calls c
          join company_search_runs r on r.id = c.run_id
          join company_searches s on s.id = r.search_id
          where ${since} and s.owner_user_id = ${owner}`
    : sql`select c.*, s.name as search_name, s.id as search_id from apollo_calls c
          left join company_search_runs r on r.id = c.run_id
          left join company_searches s on s.id = r.search_id
          where ${since}`;
}

type Row = Record<string, unknown>;
const int = (row: Row | undefined, key: string) => Number(row?.[key] ?? 0);
const nullableInt = (row: Row, key: string) => (row[key] === null ? null : Number(row[key]));

export interface LiveApolloUsage {
  available: boolean;
  message: string | null;
  credits: ApolloCreditUsage | null;
  rateLimits: ApolloRateLimits | null;
}

/** Account-wide figures straight from Apollo (free calls). Never throws: failures become a message. */
export async function getLiveApolloUsage(providers: Providers): Promise<LiveApolloUsage> {
  const apollo = providers.companies;
  const config = apollo.checkConfiguration();
  if (!config.configured)
    return { available: false, message: config.message, credits: null, rateLimits: null };
  const [credits, rateLimits] = await Promise.allSettled([
    apollo.getCreditUsage(),
    apollo.getRateLimits([...APOLLO_TRACKED_ENDPOINTS]),
  ]);
  const value = <T>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  const failure = [credits, rateLimits].find((r) => r.status === "rejected") as
    PromiseRejectedResult | undefined;
  return {
    available: credits.status === "fulfilled" || rateLimits.status === "fulfilled",
    message: failure
      ? `Apollo did not return ${credits.status === "rejected" ? "the credit balance" : "the rate limits"}: ${sanitizeErrorMessage(failure.reason)}. The key may need the usage endpoints in its scope (or a master key).`
      : null,
    credits: value(credits),
    rateLimits: value(rateLimits),
  };
}

export interface UsageWarning {
  level: "warning" | "danger";
  message: string;
}

/** Plain-language warnings for a low credit balance or a nearly used-up rate-limit window. */
export function usageWarnings(live: LiveApolloUsage): UsageWarning[] {
  const warnings: UsageWarning[] = [];
  const lead = live.credits?.credits.lead_credit;
  if (lead && lead.limit > 0) {
    if (lead.leftOver <= 0)
      warnings.push({
        level: "danger",
        message: "No Apollo credits left this cycle: searches and enrichment will fail until it renews.",
      });
    else if (lead.leftOver / lead.limit < LOW_SHARE) {
      warnings.push({
        level: "warning",
        message: `Only ${lead.leftOver} of ${lead.limit} Apollo credits left this cycle.`,
      });
    }
  }
  for (const [endpoint, windows] of Object.entries(live.rateLimits ?? {})) {
    for (const [name, a] of Object.entries(windows) as [string, ApolloAllowance | undefined][]) {
      if (!a || a.limit <= 0) continue;
      if (a.leftOver / a.limit < LOW_SHARE) {
        warnings.push({
          level: a.leftOver <= 0 ? "danger" : "warning",
          message: `${endpointLabel(endpoint)}: ${a.leftOver} of ${a.limit} requests left this ${name}.`,
        });
      }
    }
  }
  return warnings;
}

export function endpointLabel(endpoint: string): string {
  if (endpoint.includes("mixed_companies/search")) return "Company search";
  if (endpoint.includes("bulk_enrich")) return "Company enrichment";
  if (endpoint.includes("usage_stats")) return "Usage stats";
  return endpoint;
}

/** LeadPilot's own Apollo usage from the apollo_calls ledger. Credits are what Apollo charged for each call. */
export async function getApolloUsage(db: Database, actor: Actor, range: ApolloUsageRange) {
  requireRole(actor, "OPERATOR");
  const days = Number(range);
  const calls = visibleCalls(actor, days);

  const [totals] = await db.execute(sql`
    select count(*)::int as calls,
           count(*) filter (where not ok)::int as failed,
           coalesce(sum(credits), 0)::int as credits,
           coalesce(sum(credits) filter (where endpoint like '%mixed_companies%'), 0)::int as search_credits,
           coalesce(sum(credits) filter (where endpoint like '%bulk_enrich%'), 0)::int as enrich_credits,
           coalesce(sum(records), 0)::int as records,
           count(*) filter (where http_status = 429)::int as rate_limited,
           round(avg(latency_ms))::int as avg_latency
    from (${calls}) c`);

  const daily = await db.execute(sql`
    select to_char(d, 'YYYY-MM-DD') as day,
           count(c.id)::int as calls,
           coalesce(sum(c.credits), 0)::int as credits,
           count(c.id) filter (where not c.ok)::int as failed
    from generate_series(
      (now() at time zone 'utc')::date - ${days - 1}::int,
      (now() at time zone 'utc')::date,
      interval '1 day'
    ) d
    left join (${calls}) c on (c.created_at at time zone 'utc')::date = d::date
    group by d order by d`);

  const byEndpoint = await db.execute(sql`
    select endpoint, count(*)::int as calls, count(*) filter (where not ok)::int as failed,
           coalesce(sum(credits), 0)::int as credits, coalesce(sum(records), 0)::int as records,
           round(avg(latency_ms))::int as avg_latency
    from (${calls}) c group by endpoint order by sum(credits) desc, count(*) desc`);

  const bySearch = await db.execute(sql`
    select search_id, search_name, count(distinct run_id)::int as runs, count(*)::int as calls,
           coalesce(sum(credits), 0)::int as credits
    from (${calls}) c group by search_id, search_name order by sum(credits) desc`);

  const recent = await db.execute(sql`
    select id, created_at, endpoint, ok, http_status, credits, records, latency_ms, attempts, error,
           minute_left, hour_left, day_left, run_id, search_name
    from (${calls}) c order by created_at desc limit 25`);

  return {
    range,
    totals: {
      calls: int(totals, "calls"),
      failed: int(totals, "failed"),
      credits: int(totals, "credits"),
      searchCredits: int(totals, "search_credits"),
      enrichCredits: int(totals, "enrich_credits"),
      records: int(totals, "records"),
      rateLimited: int(totals, "rate_limited"),
      avgLatencyMs: totals?.avg_latency == null ? null : Number(totals.avg_latency),
    },
    daily: daily.map((r) => ({
      day: String(r.day),
      calls: int(r, "calls"),
      credits: int(r, "credits"),
      failed: int(r, "failed"),
    })),
    byEndpoint: byEndpoint.map((r) => ({
      endpoint: String(r.endpoint),
      calls: int(r, "calls"),
      failed: int(r, "failed"),
      credits: int(r, "credits"),
      records: int(r, "records"),
      avgLatencyMs: int(r, "avg_latency"),
    })),
    bySearch: bySearch.map((r) => ({
      searchId: r.search_id === null ? null : String(r.search_id),
      name: r.search_name === null ? null : String(r.search_name),
      runs: int(r, "runs"),
      calls: int(r, "calls"),
      credits: int(r, "credits"),
    })),
    recent: recent.map((r) => ({
      id: String(r.id),
      createdAt: r.created_at as Date | string,
      endpoint: String(r.endpoint),
      ok: Boolean(r.ok),
      httpStatus: nullableInt(r, "http_status"),
      credits: int(r, "credits"),
      records: int(r, "records"),
      latencyMs: int(r, "latency_ms"),
      attempts: int(r, "attempts"),
      error: r.error === null ? null : String(r.error),
      minuteLeft: nullableInt(r, "minute_left"),
      dayLeft: nullableInt(r, "day_left"),
      runId: r.run_id === null ? null : String(r.run_id),
      searchName: r.search_name === null ? null : String(r.search_name),
    })),
  };
}
