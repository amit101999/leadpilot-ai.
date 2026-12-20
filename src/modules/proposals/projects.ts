import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole, type Actor } from "@/lib/auth/authorization";
import type { Database } from "@/lib/database/client";
import { pastProjects, projectEmbeddings } from "@/lib/database/schema";
import { notFound } from "@/lib/http/errors";
import { childLogger } from "@/lib/logging/logger";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { AiProviderError } from "@/modules/ai/evaluator";
import { recordAiCall, statusForError } from "@/modules/ai/usage-ledger";
import { recordAudit, userActor } from "@/modules/audit/service";
import { assertWithinBudget } from "./budget";
import type { ProposalAi } from "./openai-client";

export type PastProject = typeof pastProjects.$inferSelect;
export type IndexState = "INDEXED" | "STALE" | "NOT_INDEXED";

const EMBED_PROMPT_VERSION = "project-embedding-v1";

const shortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null));

const tagList = z
  .array(z.string().trim().min(1).max(80))
  .max(30)
  .default([])
  .transform((items) => [...new Set(items)]);

const httpUrl = z
  .url()
  .max(500)
  .refine((v) => ["http:", "https:"].includes(new URL(v).protocol), "must start with http:// or https://");

export const projectInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  industry: shortText(120),
  problem: z.string().trim().min(1).max(4000),
  solution: z.string().trim().min(1).max(4000),
  outcomes: shortText(2000),
  duration: shortText(80),
  stack: tagList,
  tags: tagList,
  links: z.array(httpUrl).max(10).default([]),
});
export type ProjectInput = z.input<typeof projectInputSchema>;

/** The exact text that is embedded. Changing this changes every hash, so all projects re-embed once. */
export function embeddingText(p: PastProject): string {
  return [
    `Project: ${p.title}`,
    p.industry ? `Industry: ${p.industry}` : null,
    `Problem: ${p.problem}`,
    `Solution: ${p.solution}`,
    p.outcomes ? `Outcomes: ${p.outcomes}` : null,
    p.stack.length ? `Stack: ${p.stack.join(", ")}` : null,
    p.tags.length ? `Tags: ${p.tags.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function contentHash(p: PastProject, model: string): string {
  return createHash("sha256")
    .update(`${model}\n${embeddingText(p)}`)
    .digest("hex");
}

/** All projects, oldest first, with whether their embedding matches their current text. */
export async function listProjects(db: Database, actor: Actor, embeddingModel: string) {
  requireRole(actor, "VIEWER");
  const rows = await db
    .select({ project: pastProjects, hash: projectEmbeddings.contentHash })
    .from(pastProjects)
    .leftJoin(projectEmbeddings, eq(projectEmbeddings.projectId, pastProjects.id))
    .orderBy(asc(pastProjects.createdAt));
  return rows.map(({ project, hash }) => ({
    ...project,
    indexState: indexStateOf(project, hash, embeddingModel),
  }));
}

function indexStateOf(project: PastProject, hash: string | null, model: string): IndexState {
  if (!hash) return "NOT_INDEXED";
  return hash === contentHash(project, model) ? "INDEXED" : "STALE";
}

export async function getProject(db: Database, actor: Actor, id: string): Promise<PastProject> {
  requireRole(actor, "VIEWER");
  const [row] = await db.select().from(pastProjects).where(eq(pastProjects.id, id)).limit(1);
  if (!row) throw notFound("Past project");
  return row;
}

/** Creates a project, then embeds it. The save stands even if embedding fails; it is retried before drafting. */
export async function createProject(
  db: Database,
  ai: ProposalAi,
  actor: Actor,
  body: unknown,
  requestId: string,
) {
  requireRole(actor, "OPERATOR");
  const input = projectInputSchema.parse(body);
  const project = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(pastProjects)
      .values({ ...input, createdBy: actor.id, updatedBy: actor.id })
      .returning();
    await recordAudit(tx, {
      actor: userActor(actor.id),
      action: "past_project.create",
      entityType: "past_project",
      entityId: row!.id,
      after: { title: row!.title },
      requestId,
    });
    return row!;
  });
  const indexing = await indexProjects(db, ai, [project], requestId);
  return { project, indexError: indexing.error };
}

export async function updateProject(
  db: Database,
  ai: ProposalAi,
  actor: Actor,
  id: string,
  body: unknown,
  requestId: string,
) {
  requireRole(actor, "OPERATOR");
  const input = projectInputSchema.parse(body);
  const project = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(pastProjects).where(eq(pastProjects.id, id)).for("update");
    if (!before) throw notFound("Past project");
    const [row] = await tx
      .update(pastProjects)
      .set({ ...input, updatedBy: actor.id, updatedAt: new Date() })
      .where(eq(pastProjects.id, id))
      .returning();
    await recordAudit(tx, {
      actor: userActor(actor.id),
      action: "past_project.update",
      entityType: "past_project",
      entityId: id,
      before: { title: before.title },
      after: { title: row!.title },
      requestId,
    });
    return row!;
  });
  const indexing = await indexProjects(db, ai, [project], requestId);
  return { project, indexError: indexing.error };
}

/**
 * Embeds every given project whose stored embedding is missing or out of date, in one OpenAI call.
 * Never throws: returns the error message instead, so a save or a draft can decide what it means.
 */
export async function indexProjects(
  db: Database,
  ai: ProposalAi,
  projects: PastProject[],
  requestId: string,
): Promise<{ embedded: number; error: string | null }> {
  if (projects.length === 0) return { embedded: 0, error: null };
  const model = ai.embeddingModel;
  const existing = await db.select().from(projectEmbeddings);
  const hashes = new Map(existing.map((e) => [e.projectId, e.contentHash]));
  const pending = projects.filter((p) => hashes.get(p.id) !== contentHash(p, model));
  if (pending.length === 0) return { embedded: 0, error: null };

  const log = childLogger({ request_id: requestId });
  const started = performance.now();
  try {
    await assertWithinBudget(db);
    const { vectors, usage } = await ai.embed(pending.map(embeddingText));
    await db.transaction(async (tx) => {
      for (const [i, project] of pending.entries()) {
        const values = { model, contentHash: contentHash(project, model), embedding: vectors[i]! };
        await tx
          .insert(projectEmbeddings)
          .values({ projectId: project.id, ...values })
          .onConflictDoUpdate({
            target: projectEmbeddings.projectId,
            set: { ...values, updatedAt: new Date() },
          });
      }
    });
    await recordAiCall(
      db,
      {
        ...ledgerBase(ai, pending),
        attempt: 1,
        status: "SUCCESS",
        httpStatus: null,
        latencyMs: performance.now() - started,
        usage,
      },
      log,
    );
    return { embedded: pending.length, error: null };
  } catch (error) {
    if (error instanceof AiProviderError && error.kind !== "NOT_CONFIGURED") {
      await recordAiCall(
        db,
        {
          ...ledgerBase(ai, pending),
          ...statusForError(error),
          attempt: 1,
          latencyMs: performance.now() - started,
          usage: null,
        },
        log,
      );
    }
    const message = sanitizeErrorMessage(error);
    log.warn({ projects: pending.length, error: message }, "Past project embedding failed");
    return { embedded: 0, error: message };
  }
}

/** One ledger row per embedding call; linked to the project when only one was embedded. */
function ledgerBase(ai: ProposalAi, pending: PastProject[]) {
  return {
    runId: null,
    jobId: null,
    profileId: null,
    purpose: "PROJECT_EMBEDDING" as const,
    pastProjectId: pending.length === 1 ? pending[0]!.id : null,
    provider: ai.id,
    configuredModel: ai.embeddingModel,
    promptVersion: EMBED_PROMPT_VERSION,
  };
}

/** Embeds every project that needs it (used before drafting and by the "Index now" button). */
export async function indexAllProjects(db: Database, ai: ProposalAi, actor: Actor, requestId: string) {
  requireRole(actor, "OPERATOR");
  const all = await db.select().from(pastProjects);
  return indexProjects(db, ai, all, requestId);
}
