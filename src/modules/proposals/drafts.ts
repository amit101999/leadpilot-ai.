import { and, asc, cosineDistance, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { requireRole, type Actor } from "@/lib/auth/authorization";
import type { Database } from "@/lib/database/client";
import {
  draftMessages,
  draftStatus,
  draftVersions,
  pastProjects,
  projectEmbeddings,
  proposalDrafts,
  type DraftContent,
  type RetrievedProject,
} from "@/lib/database/schema";
import { env } from "@/lib/configuration/env";
import { AppError, notFound } from "@/lib/http/errors";
import { childLogger } from "@/lib/logging/logger";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { AiProviderError } from "@/modules/ai/evaluator";
import { recordAiCall, statusForError } from "@/modules/ai/usage-ledger";
import { recordAudit, userActor } from "@/modules/audit/service";
import { getJobDetail, listJobs } from "@/modules/jobs/queries";
import type { AiCallPurpose, DraftKind, DraftSourceType, DraftStatus } from "@/types/domain";
import { assertWithinBudget } from "./budget";
import type { ProposalAi } from "./openai-client";
import { indexProjects, type PastProject } from "./projects";
import {
  buildDraftMessage,
  buildRefineMessage,
  DRAFT_OUTPUT_SCHEMA,
  DRAFT_PROMPT_VERSION,
  draftInstructions,
  parseDraftOutput,
  type ChatTurn,
  type ParsedDraft,
} from "./prompts";
import { draftKindSchema, loadTemplate } from "./templates";

/** Refine messages per draft; past this, start a new draft. */
export const MAX_REFINEMENTS = 20;
/** Earlier chat messages re-sent with each refine request. */
const HISTORY_MESSAGES = 5;
/** Attempts per write: the first, plus one retry for an unusable answer or a transient provider error. */
const WRITE_ATTEMPTS = 2;

export const createDraftSchema = z.discriminatedUnion("sourceType", [
  z.object({
    sourceType: z.literal("JOB"),
    kind: draftKindSchema,
    jobId: z.uuid({ message: "Pick a saved job" }),
  }),
  z.object({
    sourceType: z.enum(["JOB_DESCRIPTION", "BUSINESS_INFO"]),
    kind: draftKindSchema,
    sourceTitle: z.string().trim().max(200).optional(),
    sourceText: z
      .string()
      .trim()
      .min(20, "Paste at least 20 characters")
      .max(20_000, "Keep it under 20,000 characters"),
  }),
]);

export const draftListQuery = z.object({ status: z.enum(draftStatus.enumValues).optional() });

export const refineSchema = z.object({ message: z.string().trim().min(2).max(2000) });
export const statusSchema = z.object({ status: z.enum(draftStatus.enumValues) });

type DraftRow = typeof proposalDrafts.$inferSelect;

// ---------------------------------------------------------------------------
// Reads (all signed-in users; drafts are shared)
// ---------------------------------------------------------------------------

export async function listDrafts(db: Database, actor: Actor, filter: { status?: DraftStatus } = {}) {
  requireRole(actor, "VIEWER");
  const rows = await db.execute(sql`
    select d.id, d.kind, d.status, d.source_type, d.source_title, d.job_id, d.created_at, d.updated_at,
           d.refinement_count,
           v.content as latest_content, v.version as latest_version,
           coalesce((select sum(c.cost_micro_usd) from ai_calls c where c.draft_id = d.id), 0)::text as cost
    from proposal_drafts d
    left join lateral (
      select content, version from draft_versions where draft_id = d.id order by version desc limit 1
    ) v on true
    ${filter.status ? sql`where d.status = ${filter.status}` : sql``}
    order by d.created_at desc
    limit 200`);
  return rows.map((r) => ({
    id: String(r.id),
    kind: r.kind as DraftKind,
    status: r.status as DraftStatus,
    sourceType: r.source_type as DraftSourceType,
    sourceTitle: r.source_title === null ? null : String(r.source_title),
    jobId: r.job_id === null ? null : String(r.job_id),
    createdAt: r.created_at as Date | string,
    latestVersion: r.latest_version === null ? null : Number(r.latest_version),
    preview: r.latest_content ? (r.latest_content as DraftContent).body.slice(0, 160) : null,
    costMicroUsd: BigInt(String(r.cost)),
  }));
}

export async function getDraft(db: Database, actor: Actor, id: string) {
  requireRole(actor, "VIEWER");
  const draft = await loadDraft(db, id);
  const versions = await db
    .select()
    .from(draftVersions)
    .where(eq(draftVersions.draftId, id))
    .orderBy(asc(draftVersions.version));
  const messages = await db
    .select()
    .from(draftMessages)
    .where(eq(draftMessages.draftId, id))
    .orderBy(asc(draftMessages.createdAt));
  const [cost] = await db.execute(sql`
    select coalesce(sum(cost_micro_usd), 0)::text as cost, count(*)::int as calls,
           count(*) filter (where cost_micro_usd is null and input_tokens is not null)::int as unpriced
    from ai_calls where draft_id = ${id}`);
  return {
    draft,
    versions,
    messages,
    cost: {
      costMicroUsd: BigInt(String(cost?.cost ?? "0")),
      calls: Number(cost?.calls ?? 0),
      unpricedCalls: Number(cost?.unpriced ?? 0),
    },
    maxRefinements: MAX_REFINEMENTS,
  };
}

/** Drafts written from one saved job, newest first (the job page's Proposals panel). */
export async function listDraftsForJob(db: Database, actor: Actor, jobId: string) {
  requireRole(actor, "VIEWER");
  return db
    .select({
      id: proposalDrafts.id,
      kind: proposalDrafts.kind,
      status: proposalDrafts.status,
      createdAt: proposalDrafts.createdAt,
    })
    .from(proposalDrafts)
    .where(eq(proposalDrafts.jobId, jobId))
    .orderBy(desc(proposalDrafts.createdAt));
}

/**
 * Saved jobs to draft from, found by title (or Upwork id). Same visibility as All Jobs, so a non-admin only sees
 * jobs found by their own profiles.
 */
export async function searchJobsForDraft(db: Database, actor: Actor, search: string) {
  requireRole(actor, "OPERATOR");
  const { items } = await listJobs(db, actor, {
    offset: 0,
    pageSize: 10,
    search: search || undefined,
    sort: "firstSeen",
    sortDir: "desc",
  });
  return items.map((j) => ({ id: j.id, title: j.title, firstSeenAt: j.firstSeenAt, score: j.score }));
}

async function loadDraft(db: Database, id: string): Promise<DraftRow> {
  const [row] = await db.select().from(proposalDrafts).where(eq(proposalDrafts.id, id)).limit(1);
  if (!row) throw notFound("Draft");
  return row;
}

// ---------------------------------------------------------------------------
// Generate
// ---------------------------------------------------------------------------

/**
 * Creates the draft row first (so every AI call can be linked to it), then writes version 1. When writing fails
 * the draft stays with no version and the page offers "Try again", which calls generateVersionOne again.
 */
export async function createDraft(
  db: Database,
  ai: ProposalAi,
  actor: Actor,
  body: unknown,
  requestId: string,
) {
  requireRole(actor, "OPERATOR");
  const input = createDraftSchema.parse(body);
  await preflight(db, ai, actor);
  await assertHasProjects(db);

  let sourceTitle: string | null = null;
  let sourceText = "";
  let jobId: string | null = null;
  if (input.sourceType === "JOB") {
    jobId = input.jobId;
    // Same visibility as the job page; the text is copied so later job updates never change this draft.
    const { job } = await getJobDetail(db, actor, input.jobId);
    sourceTitle = String(job.title);
    sourceText = String(job.description ?? "").slice(0, 20_000);
    if (sourceText.trim().length < 20) {
      throw new AppError("VALIDATION_ERROR", "This job has no description to write from");
    }
  } else {
    sourceTitle = input.sourceTitle || null;
    sourceText = input.sourceText;
  }

  const draft = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(proposalDrafts)
      .values({
        kind: input.kind,
        sourceType: input.sourceType,
        jobId,
        sourceTitle,
        sourceText,
        createdBy: actor.id,
      })
      .returning();
    await recordAudit(tx, {
      actor: userActor(actor.id),
      action: "proposal_draft.create",
      entityType: "proposal_draft",
      entityId: row!.id,
      after: { kind: row!.kind, sourceType: row!.sourceType, jobId: row!.jobId },
      requestId,
    });
    return row!;
  });

  const result = await writeVersionOne(db, ai, draft, requestId);
  return { draftId: draft.id, error: result.error };
}

/** "Try again" on a draft whose first generation failed. */
export async function retryDraft(db: Database, ai: ProposalAi, actor: Actor, id: string, requestId: string) {
  requireRole(actor, "OPERATOR");
  const draft = await loadDraft(db, id);
  const [existing] = await db
    .select({ id: draftVersions.id })
    .from(draftVersions)
    .where(eq(draftVersions.draftId, id))
    .limit(1);
  if (existing)
    throw new AppError("INVALID_STATE", "This draft already has a version; use the chat to change it");
  await preflight(db, ai, actor);
  const result = await writeVersionOne(db, ai, draft, requestId);
  return { draftId: id, error: result.error };
}

async function assertHasProjects(db: Database) {
  const [any] = await db.select({ id: pastProjects.id }).from(pastProjects).limit(1);
  if (!any) throw new AppError("INVALID_STATE", "Add at least one past project before generating a draft");
}

async function preflight(db: Database, ai: ProposalAi, actor: Actor) {
  const config = ai.checkConfiguration();
  if (!config.configured) throw new AppError("AI_UNAVAILABLE", `OpenAI is not configured: ${config.message}`);
  await enforceRateLimit(db, RATE_LIMITS.proposalAi, `user:${actor.id}`);
  await assertWithinBudget(db);
}

async function writeVersionOne(
  db: Database,
  ai: ProposalAi,
  draft: DraftRow,
  requestId: string,
): Promise<{ error: string | null }> {
  const log = childLogger({ request_id: requestId, draft_id: draft.id });
  try {
    const projects = await retrieveProjects(db, ai, draft, requestId);
    const retrieved = projects.map((p) => ({
      projectId: p.project.id,
      title: p.project.title,
      similarity: p.similarity,
    }));
    await db
      .update(proposalDrafts)
      .set({ retrieved, updatedAt: new Date() })
      .where(eq(proposalDrafts.id, draft.id));

    const template = await loadTemplate(db, draft.kind);
    const allowed = projects.map((p) => p.project);
    const input = buildDraftMessage({
      kind: draft.kind,
      template,
      projects: allowed,
      sourceType: draft.sourceType,
      sourceTitle: draft.sourceTitle,
      sourceText: draft.sourceText,
    });
    const written = await writeWithRetry(db, ai, {
      draft,
      purpose: "DRAFT",
      instructions: draftInstructions(false),
      input,
      allowed,
      requestId,
    });
    await db.insert(draftVersions).values({
      draftId: draft.id,
      version: 1,
      content: written.parsed.content,
      model: written.model,
      promptVersion: DRAFT_PROMPT_VERSION,
    });
    return { error: null };
  } catch (error) {
    const message = error instanceof AppError ? error.message : sanitizeErrorMessage(error);
    log.warn({ error: message }, "Draft generation failed");
    return { error: message };
  }
}

/**
 * Brings project embeddings up to date, embeds the source text, and returns the top-K projects by cosine
 * similarity. Exact search (no vector index): fine for hundreds of projects; see docs/proposals.md.
 */
async function retrieveProjects(db: Database, ai: ProposalAi, draft: DraftRow, requestId: string) {
  const all = await db.select().from(pastProjects);
  if (all.length === 0) {
    throw new AppError("INVALID_STATE", "Add at least one past project before generating a draft");
  }
  const indexing = await indexProjects(db, ai, all, requestId);
  if (indexing.error) {
    // Older embeddings may still be usable; only stop when nothing at all is indexed.
    const [any] = await db.select({ id: projectEmbeddings.projectId }).from(projectEmbeddings).limit(1);
    if (!any) throw new AppError("AI_UNAVAILABLE", `Past projects could not be indexed: ${indexing.error}`);
  }

  const vector = await embedSource(db, ai, draft, requestId);
  const distance = cosineDistance(projectEmbeddings.embedding, vector);
  const rows = await db
    .select({ project: pastProjects, distance })
    .from(projectEmbeddings)
    .innerJoin(pastProjects, eq(pastProjects.id, projectEmbeddings.projectId))
    .where(eq(projectEmbeddings.model, ai.embeddingModel))
    .orderBy(distance)
    .limit(env().PROPOSAL_TOP_K);
  return rows.map((r) => ({ project: r.project, similarity: Math.max(0, 1 - Number(r.distance)) }));
}

async function embedSource(
  db: Database,
  ai: ProposalAi,
  draft: DraftRow,
  requestId: string,
): Promise<number[]> {
  const log = childLogger({ request_id: requestId, draft_id: draft.id });
  const base = ledgerBase(ai, draft, "SOURCE_EMBEDDING", ai.embeddingModel);
  const started = performance.now();
  const text = [draft.sourceTitle, draft.sourceText].filter(Boolean).join("\n\n").slice(0, 12_000);
  try {
    const { vectors, usage } = await ai.embed([text]);
    await recordAiCall(
      db,
      {
        ...base,
        attempt: 1,
        status: "SUCCESS",
        httpStatus: null,
        latencyMs: performance.now() - started,
        usage,
      },
      log,
    );
    return vectors[0]!;
  } catch (error) {
    if (error instanceof AiProviderError && error.kind !== "NOT_CONFIGURED") {
      await recordAiCall(
        db,
        {
          ...base,
          ...statusForError(error),
          attempt: 1,
          latencyMs: performance.now() - started,
          usage: null,
        },
        log,
      );
    }
    throw new AppError(
      "AI_UNAVAILABLE",
      `The job text could not be embedded: ${sanitizeErrorMessage(error)}`,
    );
  }
}

function ledgerBase(ai: ProposalAi, draft: DraftRow, purpose: AiCallPurpose, model: string) {
  return {
    runId: null,
    jobId: draft.jobId,
    profileId: null,
    purpose,
    draftId: draft.id,
    provider: ai.id,
    configuredModel: model,
    promptVersion: DRAFT_PROMPT_VERSION,
  };
}

/**
 * Calls the model up to WRITE_ATTEMPTS times. An unusable answer (bad JSON or an invented project) and transient
 * errors are retried once; a refused request is not. Every attempt is one ledger row.
 */
async function writeWithRetry(
  db: Database,
  ai: ProposalAi,
  args: {
    draft: DraftRow;
    purpose: "DRAFT" | "REFINE";
    instructions: string;
    input: string;
    allowed: PastProject[];
    requestId: string;
  },
): Promise<{ parsed: ParsedDraft; model: string }> {
  const log = childLogger({ request_id: args.requestId, draft_id: args.draft.id });
  const base = ledgerBase(ai, args.draft, args.purpose, ai.draftModel);
  let lastError = "the model's answer was not usable";
  for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt++) {
    const started = performance.now();
    try {
      const { output, usage } = await ai.write({
        instructions: args.instructions,
        input: args.input,
        schemaName: "proposal_draft",
        schema: DRAFT_OUTPUT_SCHEMA,
      });
      const parsed = parseDraftOutput(output, args.draft.kind, args.allowed);
      await recordAiCall(
        db,
        {
          ...base,
          attempt,
          status: parsed ? "SUCCESS" : "INVALID_OUTPUT",
          httpStatus: null,
          latencyMs: performance.now() - started,
          usage,
        },
        log,
      );
      if (parsed) return { parsed, model: usage?.model || ai.draftModel };
      lastError = "the model's answer was not usable (bad format or a project that is not in the library)";
    } catch (error) {
      const providerError = error instanceof AiProviderError ? error : null;
      if (providerError?.kind !== "NOT_CONFIGURED") {
        await recordAiCall(
          db,
          { ...base, ...statusForError(error), attempt, latencyMs: performance.now() - started, usage: null },
          log,
        );
      }
      lastError = sanitizeErrorMessage(error);
      if (!providerError || providerError.kind === "REJECTED" || providerError.kind === "NOT_CONFIGURED")
        break;
    }
  }
  throw new AppError("AI_UNAVAILABLE", `The draft could not be written: ${lastError}. Please try again.`);
}

// ---------------------------------------------------------------------------
// Refine
// ---------------------------------------------------------------------------

/**
 * One chat turn: the request, the current version and the last few messages go to the model; the answer becomes
 * the next version. The user's message, the reply and the version are saved together only when writing worked,
 * so a failed turn leaves no half-finished chat entry (the page keeps the typed text for a retry).
 */
export async function refineDraft(
  db: Database,
  ai: ProposalAi,
  actor: Actor,
  id: string,
  body: unknown,
  requestId: string,
) {
  requireRole(actor, "OPERATOR");
  const { message } = refineSchema.parse(body);
  const draft = await loadDraft(db, id);
  if (draft.refinementCount >= MAX_REFINEMENTS) {
    throw new AppError("INVALID_STATE", `This draft reached ${MAX_REFINEMENTS} changes. Start a new draft.`);
  }
  const [current] = await db
    .select()
    .from(draftVersions)
    .where(eq(draftVersions.draftId, id))
    .orderBy(desc(draftVersions.version))
    .limit(1);
  if (!current) throw new AppError("INVALID_STATE", "This draft has no text yet; use Try again first");
  await preflight(db, ai, actor);

  const retrieved = await withNamedProjects(db, draft.retrieved, message);
  const allowed = await projectsById(
    db,
    retrieved.map((r) => r.projectId),
  );
  const history = (
    await db
      .select({ role: draftMessages.role, content: draftMessages.content })
      .from(draftMessages)
      .where(eq(draftMessages.draftId, id))
      .orderBy(desc(draftMessages.createdAt))
      .limit(HISTORY_MESSAGES)
  ).reverse() as ChatTurn[];

  const template = await loadTemplate(db, draft.kind);
  const written = await writeWithRetry(db, ai, {
    draft,
    purpose: "REFINE",
    instructions: draftInstructions(true),
    input: buildRefineMessage({
      kind: draft.kind,
      template,
      projects: allowed,
      sourceType: draft.sourceType,
      sourceTitle: draft.sourceTitle,
      sourceText: draft.sourceText,
      current: current.content,
      history,
      request: message,
    }),
    allowed,
    requestId,
  });

  return db.transaction(async (tx) => {
    // The counter guard makes two simultaneous requests unable to pass the limit; the unique version index
    // turns a lost race on the version number into a 409 instead of a duplicate.
    const [counted] = await tx
      .update(proposalDrafts)
      .set({ refinementCount: sql`${proposalDrafts.refinementCount} + 1`, retrieved, updatedAt: new Date() })
      .where(and(eq(proposalDrafts.id, id), lt(proposalDrafts.refinementCount, MAX_REFINEMENTS)))
      .returning({ count: proposalDrafts.refinementCount });
    if (!counted) throw new AppError("INVALID_STATE", `This draft reached ${MAX_REFINEMENTS} changes.`);
    const [version] = await tx
      .insert(draftVersions)
      .values({
        draftId: id,
        version: current.version + 1,
        content: written.parsed.content,
        model: written.model,
        promptVersion: DRAFT_PROMPT_VERSION,
      })
      .returning();
    // Both timestamps come from one clock, the reply 1 ms later, so the pair always sorts in order.
    const askedAt = new Date();
    await tx.insert(draftMessages).values([
      { draftId: id, role: "USER", content: message, createdBy: actor.id, createdAt: askedAt },
      {
        draftId: id,
        role: "ASSISTANT",
        content: written.parsed.note || `Version ${version!.version} written.`,
        versionId: version!.id,
        createdAt: new Date(askedAt.getTime() + 1),
      },
    ]);
    return { version: version!.version, refinementsLeft: MAX_REFINEMENTS - counted.count };
  });
}

/** A refine message that names a past project by title brings it into the draft's citable set. */
async function withNamedProjects(db: Database, retrieved: RetrievedProject[], message: string) {
  const lower = message.toLowerCase();
  const known = new Set(retrieved.map((r) => r.projectId));
  const all = await db.select({ id: pastProjects.id, title: pastProjects.title }).from(pastProjects);
  const named = all.filter(
    (p) => p.title.length >= 4 && !known.has(p.id) && lower.includes(p.title.toLowerCase()),
  );
  return [...retrieved, ...named.map((p) => ({ projectId: p.id, title: p.title, similarity: null }))];
}

async function projectsById(db: Database, ids: string[]): Promise<PastProject[]> {
  if (ids.length === 0) return [];
  const rows = await db.select().from(pastProjects).where(inArray(pastProjects.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((p): p is PastProject => Boolean(p));
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export async function setDraftStatus(
  db: Database,
  actor: Actor,
  id: string,
  body: unknown,
  requestId: string,
) {
  requireRole(actor, "OPERATOR");
  const { status } = statusSchema.parse(body);
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(proposalDrafts).where(eq(proposalDrafts.id, id)).for("update");
    if (!before) throw notFound("Draft");
    const [row] = await tx
      .update(proposalDrafts)
      .set({ status, updatedAt: new Date() })
      .where(eq(proposalDrafts.id, id))
      .returning();
    await recordAudit(tx, {
      actor: userActor(actor.id),
      action: "proposal_draft.status",
      entityType: "proposal_draft",
      entityId: id,
      before: { status: before.status },
      after: { status },
      requestId,
    });
    return row!;
  });
}
