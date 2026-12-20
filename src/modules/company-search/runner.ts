import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { env } from "@/lib/configuration/env";
import type { Database } from "@/lib/database/client";
import { apolloCalls, companies, companySearchResults, companySearchRuns } from "@/lib/database/schema";
import { logger } from "@/lib/logging/logger";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { ApolloError, APOLLO_ENRICH_BATCH, APOLLO_SEARCH_MAX_PAGES } from "@/modules/apollo/types";
import type { ApolloCallMeta, ApolloEnrichedOrganization, ApolloOrganization } from "@/modules/apollo/types";
import type { Providers } from "@/modules/providers";
import { AiProviderError } from "@/modules/ai/evaluator";
import { recordAiCall, statusForError } from "@/modules/ai/usage-ledger";
import { MAX_EXCLUDED_DOMAINS, toApolloSearchParams } from "./apollo-params";
import { COMPANY_FIT_PROMPT_VERSION, parseCompanyFit, type CompanyFit } from "./ai-check";
import { companySearchCriteriaSchema, type CompanySearchCriteria } from "./criteria-schema";
import { evaluateRelevance } from "./relevance";

type RunRow = typeof companySearchRuns.$inferSelect;
type CompanyRow = typeof companies.$inferSelect;

/** Enrichment newer than this is reused for free instead of buying it again. */
export const ENRICHMENT_REUSE_DAYS = 90;
const PER_PAGE = 100;

export type StopReason = "TARGET_REACHED" | "CREDIT_CAP" | "EXHAUSTED" | "STOPPED" | "ERROR";

interface RunnerOptions {
  executorId?: string;
}

/**
 * Drives one company search run until it finishes, pauses or loses its lease.
 *
 * Credit safety, in order of the checks below:
 * - a search page (1 credit) is bought only if the run still needs companies and has a credit left;
 * - its companies are saved as `pending_company_ids` in the same update that advances the cursor, so a crash
 *   never buys the same page twice;
 * - enrichment (1 credit per company) is bought in batches no larger than the relevant companies still needed,
 *   never beyond the cap, and skipped for companies enriched in the last 90 days;
 * - the run stops the moment it holds `max_results` relevant companies.
 * Pause and stop requests are honoured between batches; every write that changes the run checks the lease.
 */
export async function runCompanySearch(
  db: Database,
  providers: Providers,
  runId: string,
  options: RunnerOptions = {},
): Promise<RunRow | null> {
  const executorId = options.executorId ?? `company-search:${crypto.randomUUID()}`;
  let run = await acquire(db, runId, executorId);
  if (!run) return null;
  const log = logger.child({ company_run_id: runId, executor: executorId });
  const criteria = companySearchCriteriaSchema.parse(run.criteriaSnapshot);

  try {
    for (;;) {
      run = await renew(db, runId, executorId);
      if (!run) return null; // lease lost: another executor drives the run
      const control = await honourControls(db, run, executorId);
      if (control) return control;

      if (run.relevantCount >= run.maxResults)
        return finish(db, run, executorId, "COMPLETED", "TARGET_REACHED");
      const pending = pendingIds(run);
      if (pending.length > 0) {
        const outcome = await processBatch(db, providers, run, criteria, pending, executorId);
        if (outcome) return outcome;
        continue;
      }
      if (run.nextPage === null || run.nextPage > APOLLO_SEARCH_MAX_PAGES) {
        return finish(db, run, executorId, "COMPLETED", "EXHAUSTED");
      }
      if (creditsUsed(run) + 1 > run.maxCredits)
        return finish(db, run, executorId, "COMPLETED", "CREDIT_CAP");
      await searchPage(db, providers, run, criteria, executorId);
    }
  } catch (error) {
    log.warn({ err: sanitizeErrorMessage(error) }, "Company search run interrupted");
    const transient =
      error instanceof ApolloError &&
      (error.kind === "RATE_LIMIT" || error.kind === "TIMEOUT" || error.kind === "PROVIDER");
    const message = sanitizeErrorMessage(error);
    // Transient Apollo trouble pauses the run (Resume continues it); anything else ends it.
    return transient
      ? pause(db, runId, executorId, message)
      : finish(db, await loadRun(db, runId), executorId, "FAILED", "ERROR", message);
  }
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

async function searchPage(
  db: Database,
  providers: Providers,
  run: RunRow,
  criteria: CompanySearchCriteria,
  executorId: string,
): Promise<void> {
  const page = run.nextPage ?? 1;
  // Exclude companies earlier runs of this search already hold, so Apollo never returns (or charges for) them.
  // This run's own finds are not excluded: that would shift Apollo's pages under the cursor.
  const earlier = await db
    .selectDistinct({ domain: companies.domain })
    .from(companySearchResults)
    .innerJoin(companies, eq(companies.id, companySearchResults.companyId))
    .where(
      and(
        eq(companySearchResults.searchId, run.searchId),
        ne(companySearchResults.runId, run.id),
        sql`${companies.domain} is not null`,
      ),
    )
    .limit(MAX_EXCLUDED_DOMAINS);
  const params = toApolloSearchParams(criteria, earlier.map((e) => e.domain!).filter(Boolean));

  let response;
  try {
    response = await providers.companies.searchCompanies(params, page, PER_PAGE);
  } catch (error) {
    await recordApolloCall(db, run.id, "/mixed_companies/search", null, 0, 0, error);
    throw error;
  }
  const { result, meta } = response;
  await recordApolloCall(db, run.id, meta.endpoint, meta, result.organizations.length, 1, null);

  const ids: string[] = [];
  for (const org of result.organizations) ids.push(await upsertSearchedCompany(db, org));
  const unique = [...new Set(ids)];
  const exhausted = result.organizations.length === 0 || page >= result.totalPages;

  await db
    .update(companySearchRuns)
    .set({
      nextPage: exhausted ? null : page + 1,
      searchCredits: sql`${companySearchRuns.searchCredits} + 1`,
      discoveredCount: sql`${companySearchRuns.discoveredCount} + ${unique.length}`,
      pendingCompanyIds: unique,
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.leaseOwner, executorId)));
}

/**
 * Judges the next pending companies. The batch is no larger than the relevant companies still needed (and at
 * most 10, Apollo's bulk limit), so enrichment never buys far more than the run asked for.
 */
async function processBatch(
  db: Database,
  providers: Providers,
  run: RunRow,
  criteria: CompanySearchCriteria,
  pending: string[],
  executorId: string,
): Promise<RunRow | null> {
  const needed = run.maxResults - run.relevantCount;
  const size = Math.max(1, Math.min(APOLLO_ENRICH_BATCH, needed));
  const batchIds = pending.slice(0, size);
  const rows = await db.select().from(companies).where(inArray(companies.id, batchIds));
  const byId = new Map(rows.map((r) => [r.id, r]));

  // Companies this run already judged (Apollo can repeat a company across pages) are duplicates.
  const seen = await db
    .select({ companyId: companySearchResults.companyId })
    .from(companySearchResults)
    .where(and(eq(companySearchResults.runId, run.id), inArray(companySearchResults.companyId, batchIds)));
  const seenIds = new Set(seen.map((s) => s.companyId));
  const fresh = batchIds.map((id) => byId.get(id)).filter((c): c is CompanyRow => !!c && !seenIds.has(c.id));
  const duplicates = batchIds.length - fresh.length;

  const cutoff = Date.now() - ENRICHMENT_REUSE_DAYS * 86_400_000;
  const reusable = (c: CompanyRow) => c.enrichedAt !== null && c.enrichedAt.getTime() >= cutoff;
  const creditsLeft = run.maxCredits - creditsUsed(run);
  const wanted = fresh.filter((c) => !reusable(c) && c.domain);
  // Never spend past the cap: enrich only what the remaining credits cover.
  const toEnrich = wanted.slice(0, Math.max(0, creditsLeft));
  const unaffordable = new Set(wanted.slice(toEnrich.length).map((c) => c.id));

  let enrichCredits = 0;
  if (toEnrich.length > 0) {
    let response;
    try {
      response = await providers.companies.bulkEnrich(toEnrich.map((c) => c.domain!));
    } catch (error) {
      await recordApolloCall(db, run.id, "/organizations/bulk_enrich", null, 0, 0, error);
      throw error;
    }
    enrichCredits = response.result.length;
    await recordApolloCall(
      db,
      run.id,
      response.meta.endpoint,
      response.meta,
      response.result.length,
      enrichCredits,
      null,
    );
    const idByDomain = new Map(toEnrich.map((c) => [c.domain!, c.id]));
    for (const enriched of response.result) {
      const companyId =
        (enriched.primaryDomain && idByDomain.get(enriched.primaryDomain)) ??
        toEnrich.find((c) => c.apolloId === enriched.apolloId)?.id;
      if (!companyId) continue; // Apollo answered for a company we did not ask about
      const updated = await applyEnrichment(db, companyId, enriched);
      if (updated) byId.set(updated.id, updated);
    }
  }

  // The companies the cap left unpaid stay pending; the run ends on CREDIT_CAP once nothing else is affordable.
  const judged = fresh.filter((c) => !unaffordable.has(c.id));
  let relevantAdded = 0;
  let irrelevantAdded = 0;
  let rank = run.relevantCount + run.irrelevantCount;
  for (const original of judged) {
    if (run.relevantCount + relevantAdded >= run.maxResults) break;
    const company = byId.get(original.id) ?? original;
    const verdict = evaluateRelevance(
      {
        name: company.name,
        shortDescription: company.shortDescription,
        seoDescription: company.seoDescription,
        industry: company.industry,
        keywords: (company.keywords as string[]) ?? [],
        technologies: (company.technologies as string[]) ?? [],
      },
      criteria.relevance,
    );
    let relevant = verdict.relevant;
    const reasons = company.enrichedAt
      ? [...verdict.reasons]
      : [...verdict.reasons, "Not enriched by Apollo"];
    let aiVerdict: string | null = null;
    let aiScore: number | null = null;
    // The optional AI check only looks at companies the keyword check already accepted.
    if (relevant && criteria.relevance.ai.enabled) {
      const ai = await checkWithAi(db, providers, company, criteria.relevance.ai.idealCompany);
      if (ai.fit) {
        aiScore = ai.fit.score;
        aiVerdict = ai.fit.reason;
        if (!ai.fit.fit) {
          relevant = false;
          reasons.push(`AI check: ${ai.fit.reason}`);
        }
      } else {
        // A failed AI check never hides a company the keyword check accepted; the result says so.
        aiVerdict = `AI check failed: ${ai.error}`;
      }
    }
    rank += 1;
    const inserted = await db
      .insert(companySearchResults)
      .values({
        runId: run.id,
        searchId: run.searchId,
        companyId: company.id,
        status: relevant ? "RELEVANT" : "IRRELEVANT",
        matchedKeywords: verdict.matchedKeywords,
        reasons,
        aiVerdict,
        aiScore,
        rank,
      })
      .onConflictDoNothing({ target: [companySearchResults.runId, companySearchResults.companyId] })
      .returning({ id: companySearchResults.id });
    if (inserted.length === 0) continue;
    if (relevant) relevantAdded += 1;
    else irrelevantAdded += 1;
  }

  const handled = new Set([
    ...judged.map((c) => c.id),
    ...batchIds.filter((id) => seenIds.has(id) || !byId.has(id)),
  ]);
  const remaining = pending.filter((id) => !handled.has(id));
  const reused = judged.filter((c) => reusable(c) && !toEnrich.includes(c)).length;
  const [updated] = await db
    .update(companySearchRuns)
    .set({
      pendingCompanyIds: remaining,
      enrichCredits: sql`${companySearchRuns.enrichCredits} + ${enrichCredits}`,
      enrichedCount: sql`${companySearchRuns.enrichedCount} + ${enrichCredits}`,
      cacheReusedCount: sql`${companySearchRuns.cacheReusedCount} + ${reused}`,
      relevantCount: sql`${companySearchRuns.relevantCount} + ${relevantAdded}`,
      irrelevantCount: sql`${companySearchRuns.irrelevantCount} + ${irrelevantAdded}`,
      duplicateCount: sql`${companySearchRuns.duplicateCount} + ${duplicates}`,
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.leaseOwner, executorId)))
    .returning();
  if (!updated) return null;
  if (unaffordable.size > 0 && updated.relevantCount < updated.maxResults) {
    return finish(db, updated, executorId, "COMPLETED", "CREDIT_CAP");
  }
  return null;
}

/**
 * One AI fit check (at most 2 attempts when the model's answer is malformed). Every attempt is recorded in the
 * ai_calls ledger, so the cost appears on the AI Usage page. Never throws.
 */
async function checkWithAi(
  db: Database,
  providers: Providers,
  company: CompanyRow,
  idealCompany: string,
): Promise<{ fit: CompanyFit; error?: undefined } | { fit?: undefined; error: string }> {
  const checker = providers.companyAi;
  const input = {
    idealCompany,
    company: {
      name: company.name,
      domain: company.domain,
      industry: company.industry,
      description: [company.shortDescription, company.seoDescription].filter(Boolean).join("\n") || null,
      keywords: (company.keywords as string[]) ?? [],
      technologies: (company.technologies as string[]) ?? [],
      employees: company.estimatedEmployees,
      country: company.country,
    },
  };
  const base = {
    runId: null,
    jobId: null,
    profileId: null,
    purpose: "COMPANY_CHECK" as const,
    provider: checker.id,
    configuredModel: checker.model,
    promptVersion: COMPANY_FIT_PROMPT_VERSION,
  };
  let lastError = "no answer";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = performance.now();
    try {
      const { output, usage } = await checker.check(input);
      const fit = parseCompanyFit(output);
      await recordAiCall(
        db,
        {
          ...base,
          attempt,
          status: fit ? "SUCCESS" : "INVALID_OUTPUT",
          httpStatus: null,
          latencyMs: performance.now() - started,
          usage,
        },
        logger,
      );
      if (fit) return { fit };
      lastError = "the model's answer was not valid";
    } catch (error) {
      lastError = sanitizeErrorMessage(error);
      const notConfigured = error instanceof AiProviderError && error.kind === "NOT_CONFIGURED";
      if (!notConfigured) {
        await recordAiCall(
          db,
          { ...base, ...statusForError(error), attempt, latencyMs: performance.now() - started, usage: null },
          logger,
        );
      }
      return { error: lastError }; // transport errors are not retried here: the next company tries again
    }
  }
  return { error: lastError };
}

// ---------------------------------------------------------------------------
// Companies
// ---------------------------------------------------------------------------

async function upsertSearchedCompany(db: Database, org: ApolloOrganization): Promise<string> {
  const values = {
    apolloId: org.apolloId,
    name: org.name,
    domain: org.primaryDomain,
    websiteUrl: org.websiteUrl,
    linkedinUrl: org.linkedinUrl,
    phone: org.phone,
    foundedYear: org.foundedYear,
    naicsCodes: org.naicsCodes,
    sicCodes: org.sicCodes,
    rawSearch: org.raw,
  };
  const [row] = await db
    .insert(companies)
    .values(values)
    .onConflictDoUpdate({
      target: companies.apolloId,
      // Search fields refresh; enrichment-only fields are left as they are.
      set: {
        name: sql`coalesce(excluded.name, ${companies.name})`,
        domain: sql`coalesce(excluded.domain, ${companies.domain})`,
        websiteUrl: sql`coalesce(excluded.website_url, ${companies.websiteUrl})`,
        linkedinUrl: sql`coalesce(excluded.linkedin_url, ${companies.linkedinUrl})`,
        rawSearch: sql`excluded.raw_search`,
        updatedAt: new Date(),
      },
    })
    .returning({ id: companies.id });
  return row!.id;
}

async function applyEnrichment(
  db: Database,
  companyId: string,
  org: ApolloEnrichedOrganization,
): Promise<CompanyRow | null> {
  const [row] = await db
    .update(companies)
    .set({
      name: org.name ?? undefined,
      websiteUrl: org.websiteUrl ?? undefined,
      linkedinUrl: org.linkedinUrl ?? undefined,
      phone: org.phone ?? undefined,
      foundedYear: org.foundedYear ?? undefined,
      shortDescription: org.shortDescription,
      seoDescription: org.seoDescription,
      industry: org.industry,
      keywords: org.keywords,
      technologies: org.technologies,
      estimatedEmployees: org.estimatedEmployees,
      annualRevenue: org.annualRevenue,
      country: org.country,
      state: org.state,
      city: org.city,
      rawEnrichment: org.raw,
      enrichedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(companies.id, companyId))
    .returning();
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Run state
// ---------------------------------------------------------------------------

function creditsUsed(run: RunRow): number {
  return run.searchCredits + run.enrichCredits;
}

function pendingIds(run: RunRow): string[] {
  return Array.isArray(run.pendingCompanyIds) ? (run.pendingCompanyIds as string[]) : [];
}

async function loadRun(db: Database, runId: string): Promise<RunRow> {
  const [run] = await db.select().from(companySearchRuns).where(eq(companySearchRuns.id, runId)).limit(1);
  if (!run) throw new Error(`Company search run ${runId} not found`);
  return run;
}

const leaseUntil = () => sql`now() + make_interval(secs => ${env().RUN_LEASE_SECONDS})`;

async function acquire(db: Database, runId: string, executorId: string): Promise<RunRow | null> {
  const [run] = await db
    .update(companySearchRuns)
    .set({
      status: "RUNNING",
      leaseOwner: executorId,
      leaseExpiresAt: leaseUntil(),
      startedAt: sql`coalesce(${companySearchRuns.startedAt}, now())`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(companySearchRuns.id, runId),
        inArray(companySearchRuns.status, ["QUEUED", "RUNNING"]),
        sql`(${companySearchRuns.leaseOwner} is null or ${companySearchRuns.leaseOwner} = ${executorId} or ${companySearchRuns.leaseExpiresAt} < now())`,
      ),
    )
    .returning();
  return run ?? null;
}

/** Extends the lease before each step; null when another executor has taken the run over. */
async function renew(db: Database, runId: string, executorId: string): Promise<RunRow | null> {
  const [run] = await db
    .update(companySearchRuns)
    .set({ leaseExpiresAt: leaseUntil() })
    .where(
      and(
        eq(companySearchRuns.id, runId),
        eq(companySearchRuns.leaseOwner, executorId),
        eq(companySearchRuns.status, "RUNNING"),
      ),
    )
    .returning();
  return run ?? null;
}

async function honourControls(db: Database, run: RunRow, executorId: string): Promise<RunRow | null> {
  if (run.stopRequestedAt) return finish(db, run, executorId, "STOPPED", "STOPPED");
  if (run.pauseRequestedAt) return pause(db, run.id, executorId, null);
  return null;
}

async function pause(
  db: Database,
  runId: string,
  executorId: string,
  error: string | null,
): Promise<RunRow | null> {
  const [run] = await db
    .update(companySearchRuns)
    .set({
      status: "PAUSED",
      pauseRequestedAt: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      error,
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, runId), eq(companySearchRuns.leaseOwner, executorId)))
    .returning();
  return run ?? null;
}

async function finish(
  db: Database,
  run: RunRow,
  executorId: string,
  status: "COMPLETED" | "STOPPED" | "FAILED",
  stopReason: StopReason,
  error: string | null = null,
): Promise<RunRow | null> {
  const [done] = await db
    .update(companySearchRuns)
    .set({
      status,
      stopReason,
      error,
      pendingCompanyIds: [],
      leaseOwner: null,
      leaseExpiresAt: null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(companySearchRuns.id, run.id), eq(companySearchRuns.leaseOwner, executorId)))
    .returning();
  return done ?? null;
}

/**
 * Ledger row for every Apollo call (credits, rate headroom, failures). Best-effort: never fails the run.
 * `runId` is null for calls outside a run (the editor's "Test filters").
 */
export async function recordApolloCall(
  db: Database,
  runId: string | null,
  endpoint: string,
  meta: ApolloCallMeta | null,
  records: number,
  credits: number,
  error: unknown,
): Promise<void> {
  try {
    await db.insert(apolloCalls).values({
      runId,
      endpoint,
      ok: error === null,
      httpStatus: meta?.httpStatus ?? (error instanceof ApolloError ? error.httpStatus : null),
      latencyMs: meta?.latencyMs ?? 0,
      attempts: meta?.attempts ?? 0,
      records,
      credits,
      minuteLeft: meta?.rate.minuteLeft ?? null,
      hourLeft: meta?.rate.hourLeft ?? null,
      dayLeft: meta?.rate.dayLeft ?? null,
      error: error === null ? null : sanitizeErrorMessage(error),
    });
  } catch (failure) {
    logger.warn(
      { company_run_id: runId, err: sanitizeErrorMessage(failure) },
      "Failed to record Apollo call",
    );
  }
}
