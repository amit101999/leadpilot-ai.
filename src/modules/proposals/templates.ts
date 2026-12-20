import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole, type Actor } from "@/lib/auth/authorization";
import type { Database, DbExecutor } from "@/lib/database/client";
import { draftKind, proposalTemplates } from "@/lib/database/schema";
import { notFound } from "@/lib/http/errors";
import { recordAudit, userActor } from "@/modules/audit/service";
import type { DraftKind, DraftSourceType } from "@/types/domain";

export type ProposalTemplate = typeof proposalTemplates.$inferSelect;

export const draftKindSchema = z.enum(draftKind.enumValues);

export const KIND_LABELS: Record<DraftKind, string> = {
  UPWORK_PROPOSAL: "Upwork proposal",
  COLD_EMAIL: "Cold e-mail",
  DIRECT_MESSAGE: "LinkedIn / direct message",
};

export const SOURCE_LABELS: Record<DraftSourceType, string> = {
  JOB: "Saved job",
  JOB_DESCRIPTION: "Pasted job description",
  BUSINESS_INFO: "Business info",
};

export const templateInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    instructions: z.string().trim().min(20).max(6000),
    example: z
      .string()
      .trim()
      .max(6000)
      .nullable()
      .default(null)
      .transform((v) => v || null),
    minWords: z.number().int().min(10).max(1000),
    maxWords: z.number().int().min(10).max(1000),
  })
  .refine((t) => t.maxWords >= t.minWords, { path: ["maxWords"], message: "must be at least the minimum" });

/** Templates are seeded by migration 0012, one per kind, so every kind always has one. */
export async function listTemplates(db: Database, actor: Actor): Promise<ProposalTemplate[]> {
  requireRole(actor, "VIEWER");
  return db.select().from(proposalTemplates).orderBy(asc(proposalTemplates.kind));
}

export async function loadTemplate(db: DbExecutor, kind: DraftKind): Promise<ProposalTemplate> {
  const [row] = await db.select().from(proposalTemplates).where(eq(proposalTemplates.kind, kind)).limit(1);
  if (!row) throw notFound("Template");
  return row;
}

export async function updateTemplate(
  db: Database,
  actor: Actor,
  kind: DraftKind,
  body: unknown,
  requestId: string,
): Promise<ProposalTemplate> {
  requireRole(actor, "OPERATOR");
  const input = templateInputSchema.parse(body);
  return db.transaction(async (tx) => {
    const before = await loadTemplate(tx, kind);
    const [row] = await tx
      .update(proposalTemplates)
      .set({ ...input, updatedBy: actor.id, updatedAt: new Date() })
      .where(eq(proposalTemplates.kind, kind))
      .returning();
    await recordAudit(tx, {
      actor: userActor(actor.id),
      action: "proposal_template.update",
      entityType: "proposal_template",
      entityId: null,
      before: { kind, name: before.name, minWords: before.minWords, maxWords: before.maxWords },
      after: { kind, name: row!.name, minWords: row!.minWords, maxWords: row!.maxWords },
      requestId,
    });
    return row!;
  });
}
