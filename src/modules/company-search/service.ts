import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { ownerFilter, requireRole, type Actor } from "@/lib/auth/authorization";
import type { Database, DbExecutor } from "@/lib/database/client";
import { companies, companySearches, companySearchResults, companySearchRuns } from "@/lib/database/schema";
import { AppError, isUniqueViolation, notFound } from "@/lib/http/errors";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { recordAudit, userActor } from "@/modules/audit/service";
import type { Providers } from "@/modules/providers";
import type { CompanyResultStatus } from "@/types/domain";
import {
  companySearchCriteriaSchema,
  MAX_CREDITS_LIMIT,
  MAX_RESULTS_LIMIT,
  runLimitsSchema,
  suggestedCreditCap,
} from "./criteria-schema";
import { toApolloSearchParams } from "./apollo-params";
import { zeroResultHints } from "./diagnostics";
import { dispatchCompanySearch } from "./executor";
import { recordApolloCall } from "./runner";

type SearchRow = typeof companySearches.$inferSelect;
type RunRow = typeof companySearchRuns.$inferSelect;

export const searchInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000).nullable().default(null),
    criteria: companySearchCriteriaSchema,
    defaultMaxResults: z.number().int().min(1).max(MAX_RESULTS_LIMIT).default(50),
    defaultMaxCredits: z.number().int().min(1).max(MAX_CREDITS_LIMIT).optional(),
  })
  .transform((s) => ({
    ...s,
    defaultMaxCredits: s.defaultMaxCredits ?? suggestedCreditCap(s.defaultMaxResults),
  }));
export type SearchInput = z.input<typeof searchInputSchema>;

export const startRunSchema = z.object({
  maxResults: z.number().int().min(1).max(MAX_RESULTS_LIMIT).optional(),
  maxCredits: z.number().int().min(1).max(MAX_CREDITS_LIMIT).optional(),
});

/** Searches are owned by their creator; admins see all (same rule as search profiles). */
function scope(actor: Actor) {
  const owner = ownerFilter(actor);
  return owner ? eq(companySearches.ownerUserId, owner) : undefined;
}

export async function listSearches(db: Database, actor: Actor, options: { includeArchived?: boolean } = {}) {
  requireRole(actor, "OPERATOR");
  const searches = await db
    .select()
    .from(companySearches)
    .where(and(scope(actor), options.includeArchived ? undefined : isNull(companySearches.archivedAt)))
    .orderBy(desc(companySearches.updatedAt));
  if (searches.length === 0) return [];
  const latest = await db
    .selectDistinctOn([companySearchRuns.searchId])
    .from(companySearchRuns)
    .where(
      inArray(
        companySearchRuns.searchId,
        searches.map((s) => s.id),
      ),
    )
    .orderBy(companySearchRuns.searchId, desc(companySearchRuns.createdAt));
  const bySearch = new Map(latest.map((r) => [r.searchId, r]));
  return searches.map((s) => ({ ...s, latestRun: bySearch.get(s.id) ?? null }));
}

export async function getSearch(db: DbExecutor, actor: Actor, id: string): Promise<SearchRow> {
  requireRole(actor, "OPERATOR");
  const [row] = await db
    .select()
    .from(companySearches)
    .where(and(eq(companySearches.id, id), scope(actor)))
    .limit(1);
  if (!row) throw notFound("Company search");
  return row;
}

export async function createSearch(db: Database, actor: Actor, input: unknown, requestId?: string) {
  requireRole(actor, "OPERATOR");
  const data = searchInputSchema.parse(input);
  const [row] = await db
    .insert(companySearches)
    .values({ ownerUserId: actor.id, ...data })
    .returning();
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_search.create",
    entityType: "company_search",
    entityId: row!.id,
    after: { name: data.name },
    requestId,
  });
  return row!;
}

/** Edits apply to future runs only: each run keeps the criteria it started with. */
export async function updateSearch(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown,
  requestId?: string,
) {
  const current = await getSearch(db, actor, id);
  if (current.archivedAt) throw new AppError("INVALID_STATE", "Restore the search before editing it");
  const data = searchInputSchema.parse(input);
  const [row] = await db
    .update(companySearches)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(companySearches.id, current.id))
    .returning();
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_search.update",
    entityType: "company_search",
    entityId: id,
    before: { name: current.name, criteria: current.criteria },
    after: { name: data.name, criteria: data.criteria },
    requestId,
  });
  return row!;
}

export async function setSearchArchived(db: Database, actor: Actor, id: string, archived: boolean) {
  const current = await getSearch(db, actor, id);
  if (archived) {
    const active = await activeRun(db, current.id);
    if (active) throw new AppError("INVALID_STATE", "Stop the active run before archiving this search");
  }
  const [row] = await db
    .update(companySearches)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(eq(companySearches.id, current.id))
    .returning();
  return row!;
}

async function activeRun(db: DbExecutor, searchId: string) {
  const [run] = await db
    .select({ id: companySearchRuns.id })
    .from(companySearchRuns)
    .where(
      and(
        eq(companySearchRuns.searchId, searchId),
        inArray(companySearchRuns.status, ["QUEUED", "RUNNING", "PAUSED"]),
      ),
    )
    .limit(1);
  return run ?? null;
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/**
 * Starts a run with frozen criteria and limits. Idempotent per user and key (a double-click returns the same
 * run), and only one run per search can be queued, running or paused at a time.
 */
export async function startRun(
  db: Database,
  actor: Actor,
  searchId: string,
  input: { idempotencyKey: string; maxResults?: number; maxCredits?: number },
  requestId?: string,
): Promise<{ run: RunRow; created: boolean }> {
  const search = await getSearch(db, actor, searchId);
  if (search.archivedAt) throw new AppError("INVALID_STATE", "Archived searches cannot be run");
  const existing = await findByKey(db, actor.id, input.idempotencyKey);
  if (existing) return reuse(existing, searchId);

  const maxResults = input.maxResults ?? search.defaultMaxResults;
  const limits = runLimitsSchema.parse({
    maxResults,
    maxCredits:
      input.maxCredits ?? (input.maxResults ? suggestedCreditCap(maxResults) : search.defaultMaxCredits),
  });
  // Re-validated so a run never starts from criteria saved by an older version of the form.
  const criteria = companySearchCriteriaSchema.parse(search.criteria);

  let run: RunRow;
  try {
    const [inserted] = await db
      .insert(companySearchRuns)
      .values({
        searchId,
        requestedBy: actor.id,
        idempotencyKey: input.idempotencyKey,
        criteriaSnapshot: criteria,
        maxResults: limits.maxResults,
        maxCredits: limits.maxCredits,
      })
      .returning();
    run = inserted!;
  } catch (error) {
    if (isUniqueViolation(error, "company_runs_requester_idempotency_uq")) {
      const winner = await findByKey(db, actor.id, input.idempotencyKey);
      if (winner) return reuse(winner, searchId);
    }
    if (isUniqueViolation(error, "company_runs_one_active_per_search_uq")) {
      throw new AppError("RUN_ALREADY_ACTIVE", "This search already has a queued, running or paused run");
    }
    throw error;
  }
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_search.run",
    entityType: "company_search_run",
    entityId: run.id,
    after: { searchId, maxResults: limits.maxResults, maxCredits: limits.maxCredits },
    requestId,
  });
  dispatchCompanySearch(run.id);
  return { run, created: true };
}

function reuse(run: RunRow, searchId: string) {
  if (run.searchId !== searchId) {
    throw new AppError("CONFLICT", "This Idempotency-Key was already used for a different request");
  }
  return { run, created: false };
}

async function findByKey(db: Database, userId: string, key: string) {
  const [run] = await db
    .select()
    .from(companySearchRuns)
    .where(and(eq(companySearchRuns.requestedBy, userId), eq(companySearchRuns.idempotencyKey, key)))
    .limit(1);
  return run ?? null;
}

/** A run with its search; 404 for runs of searches the actor cannot see. */
export async function getRun(db: DbExecutor, actor: Actor, runId: string) {
  requireRole(actor, "OPERATOR");
  const [row] = await db
    .select({ run: companySearchRuns, search: companySearches })
    .from(companySearchRuns)
    .innerJoin(companySearches, eq(companySearches.id, companySearchRuns.searchId))
    .where(and(eq(companySearchRuns.id, runId), scope(actor)))
    .limit(1);
  if (!row) throw notFound("Company search run");
  return row;
}

/** Progress view without internals (lease owner, pending queue). */
export function toRunView(run: RunRow) {
  const { leaseOwner: _l, pendingCompanyIds: _p, ...rest } = run;
  return { ...rest, creditsUsed: run.searchCredits + run.enrichCredits };
}

export async function listRuns(db: Database, actor: Actor, searchId: string) {
  await getSearch(db, actor, searchId);
  const runs = await db
    .select()
    .from(companySearchRuns)
    .where(eq(companySearchRuns.searchId, searchId))
    .orderBy(desc(companySearchRuns.createdAt))
    .limit(50);
  return runs.map(toRunView);
}

/** Pause takes effect at the next batch; a queued run pauses at once. */
export async function pauseRun(db: Database, actor: Actor, runId: string) {
  const { run } = await getRun(db, actor, runId);
  const [paused] = await db
    .update(companySearchRuns)
    .set({ status: "PAUSED", updatedAt: new Date() })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.status, "QUEUED")))
    .returning();
  if (paused) return toRunView(paused);
  const [requested] = await db
    .update(companySearchRuns)
    .set({
      pauseRequestedAt: sql`coalesce(${companySearchRuns.pauseRequestedAt}, now())`,
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.status, "RUNNING")))
    .returning();
  if (!requested) throw new AppError("INVALID_STATE", `A ${run.status.toLowerCase()} run cannot be paused`);
  return toRunView(requested);
}

export async function resumeRun(db: Database, actor: Actor, runId: string) {
  const { run } = await getRun(db, actor, runId);
  const [resumed] = await db
    .update(companySearchRuns)
    .set({ status: "QUEUED", pauseRequestedAt: null, error: null, updatedAt: new Date() })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.status, "PAUSED")))
    .returning();
  if (!resumed) throw new AppError("INVALID_STATE", "Only a paused run can be resumed");
  dispatchCompanySearch(resumed.id);
  return toRunView(resumed);
}

/** Stop ends a queued or paused run at once and a running one at its next batch. Results so far are kept. */
export async function stopRun(db: Database, actor: Actor, runId: string) {
  const { run } = await getRun(db, actor, runId);
  const [stopped] = await db
    .update(companySearchRuns)
    .set({
      status: "STOPPED",
      stopReason: "STOPPED",
      pendingCompanyIds: [],
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), inArray(companySearchRuns.status, ["QUEUED", "PAUSED"])))
    .returning();
  if (stopped) return toRunView(stopped);
  const [requested] = await db
    .update(companySearchRuns)
    .set({
      stopRequestedAt: sql`coalesce(${companySearchRuns.stopRequestedAt}, now())`,
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.status, "RUNNING")))
    .returning();
  if (!requested) throw new AppError("INVALID_STATE", `A ${run.status.toLowerCase()} run cannot be stopped`);
  return toRunView(requested);
}

// ---------------------------------------------------------------------------
// Test filters (preview)
// ---------------------------------------------------------------------------

export const previewSchema = z.object({ criteria: companySearchCriteriaSchema });

/**
 * "Test filters": one Apollo search with per_page 1 (1 credit) for unsaved criteria. Returns how many companies
 * Apollo holds for them, a few names, and, when that is 0, the likely reasons. Nothing is stored except the
 * ledger row for the call.
 */
export async function previewSearch(db: Database, actor: Actor, providers: Providers, input: unknown) {
  requireRole(actor, "OPERATOR");
  const { criteria } = previewSchema.parse(input);
  const params = toApolloSearchParams(criteria);
  let response;
  try {
    response = await providers.companies.searchCompanies(params, 1, 3);
  } catch (error) {
    await recordApolloCall(db, null, "/mixed_companies/search", null, 0, 0, error);
    throw new AppError("SOURCE_UNAVAILABLE", sanitizeErrorMessage(error));
  }
  const { result, meta } = response;
  await recordApolloCall(db, null, meta.endpoint, meta, result.organizations.length, 1, null);
  return {
    totalEntries: result.totalEntries,
    sample: result.organizations.slice(0, 3).map((o) => ({ name: o.name, domain: o.primaryDomain })),
    hints: result.totalEntries === 0 ? zeroResultHints(criteria) : [],
    creditsUsed: 1,
  };
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export const resultsQuerySchema = z.object({
  status: z.enum(["RELEVANT", "IRRELEVANT", "ALL"]).default("RELEVANT"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export async function listResults(
  db: Database,
  actor: Actor,
  runId: string,
  query: z.input<typeof resultsQuerySchema>,
) {
  const { run } = await getRun(db, actor, runId);
  const q = resultsQuerySchema.parse(query);
  const where = and(
    eq(companySearchResults.runId, run.id),
    q.status === "ALL" ? undefined : eq(companySearchResults.status, q.status as CompanyResultStatus),
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({ result: companySearchResults, company: companies })
      .from(companySearchResults)
      .innerJoin(companies, eq(companies.id, companySearchResults.companyId))
      .where(where)
      .orderBy(asc(companySearchResults.rank))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(companySearchResults).where(where),
  ]);
  return {
    items: rows.map(({ result, company }) => ({
      ...publicCompany(company),
      status: result.status,
      matchedKeywords: result.matchedKeywords as string[],
      reasons: result.reasons as string[],
      aiVerdict: result.aiVerdict,
      aiScore: result.aiScore,
      rank: result.rank,
    })),
    total: total?.n ?? 0,
    page: q.page,
    pageSize: q.pageSize,
  };
}

/** Normalized company fields for the UI and exports (raw Apollo JSON stays server-side). */
export function publicCompany(c: typeof companies.$inferSelect) {
  return {
    companyId: c.id,
    apolloId: c.apolloId,
    name: c.name,
    domain: c.domain,
    websiteUrl: c.websiteUrl,
    linkedinUrl: c.linkedinUrl,
    shortDescription: c.shortDescription,
    industry: c.industry,
    keywords: (c.keywords as string[]) ?? [],
    technologies: (c.technologies as string[]) ?? [],
    estimatedEmployees: c.estimatedEmployees,
    annualRevenue: c.annualRevenue,
    foundedYear: c.foundedYear,
    country: c.country,
    state: c.state,
    city: c.city,
    enrichedAt: c.enrichedAt,
  };
}
