import { after } from "next/server";
import { and, asc, eq, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { z } from "zod";
import { requireRole, type Actor } from "@/lib/auth/authorization";
import { getDb, type Database } from "@/lib/database/client";
import {
  companies,
  companyContacts,
  companyRunContacts,
  companySearchResults,
  companySearchRuns,
  contactSuppressions,
} from "@/lib/database/schema";
import { AppError, notFound } from "@/lib/http/errors";
import { logger } from "@/lib/logging/logger";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { recordAudit, userActor } from "@/modules/audit/service";
import type { ApolloRevealedPerson } from "@/modules/apollo/people";
import { getProviders, type Providers } from "@/modules/providers";
import type { SuppressionKind } from "@/types/domain";
import { companySearchCriteriaSchema } from "./criteria-schema";
import { recordApolloCall } from "./runner";
import { getRun } from "./service";

/** People unused this long are deleted (retention for personal data). */
export const CONTACT_RETENTION_MONTHS = 12;
/** A find/reveal job not heard from in this long was interrupted (restart, sleep). */
const STALE_JOB_MINUTES = 10;
/** Upper bound for one reveal request, whatever the client sends. */
export const MAX_REVEAL_PER_REQUEST = 500;
const REVEAL_BATCH = 10;

type ContactRow = typeof companyContacts.$inferSelect;
type RunRow = typeof companySearchRuns.$inferSelect;

// ---------------------------------------------------------------------------
// Do-not-contact list
// ---------------------------------------------------------------------------

export const suppressionInputSchema = z.object({
  value: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(320)
    .transform((v) =>
      v
        .replace(/^@/, "")
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/.*$/, ""),
    )
    .refine((v) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(v) || /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v), {
      message: "Enter an e-mail address or a domain such as example.com",
    }),
  reason: z.string().trim().max(300).nullable().default(null),
});

function kindOf(value: string): SuppressionKind {
  return value.includes("@") ? "EMAIL" : "DOMAIN";
}

export async function listSuppressions(db: Database, actor: Actor) {
  requireRole(actor, "OPERATOR");
  return db
    .select()
    .from(contactSuppressions)
    .where(eq(contactSuppressions.ownerUserId, actor.id))
    .orderBy(asc(contactSuppressions.value));
}

export async function addSuppression(db: Database, actor: Actor, input: unknown) {
  requireRole(actor, "OPERATOR");
  const { value, reason } = suppressionInputSchema.parse(input);
  const [row] = await db
    .insert(contactSuppressions)
    .values({ ownerUserId: actor.id, kind: kindOf(value), value, reason })
    .onConflictDoUpdate({
      target: [contactSuppressions.ownerUserId, contactSuppressions.value],
      set: { reason: sql`coalesce(excluded.reason, ${contactSuppressions.reason})` },
    })
    .returning();
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "contact.suppress",
    entityType: "contact_suppression",
    entityId: row!.id,
    after: { kind: row!.kind },
  });
  return row!;
}

export async function removeSuppression(db: Database, actor: Actor, id: string) {
  requireRole(actor, "OPERATOR");
  const [row] = await db
    .delete(contactSuppressions)
    .where(and(eq(contactSuppressions.id, id), eq(contactSuppressions.ownerUserId, actor.id)))
    .returning({ id: contactSuppressions.id });
  if (!row) throw notFound("Do-not-contact entry");
  return { id: row.id };
}

async function suppressedFor(db: Database, ownerUserId: string) {
  const rows = await db
    .select({ kind: contactSuppressions.kind, value: contactSuppressions.value })
    .from(contactSuppressions)
    .where(eq(contactSuppressions.ownerUserId, ownerUserId));
  return {
    emails: new Set(rows.filter((r) => r.kind === "EMAIL").map((r) => r.value)),
    domains: new Set(rows.filter((r) => r.kind === "DOMAIN").map((r) => r.value)),
  };
}

function isSuppressed(
  list: { emails: Set<string>; domains: Set<string> },
  email: string | null,
  companyDomain: string | null,
) {
  if (companyDomain && list.domains.has(companyDomain)) return true;
  if (!email) return false;
  return list.emails.has(email) || list.domains.has(email.split("@")[1] ?? "");
}

// ---------------------------------------------------------------------------
// Jobs: find (free) and reveal (paid)
// ---------------------------------------------------------------------------

function dispatch(work: () => Promise<void>) {
  const run = async () => {
    try {
      await work();
    } catch (error) {
      logger.error({ err: sanitizeErrorMessage(error) }, "Contact job crashed");
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

/**
 * Claims the run's contact slot for one job. Only one find or reveal job per run at a time; a job silent for
 * STALE_JOB_MINUTES counts as interrupted and can be replaced.
 */
async function claim(db: Database, runId: string, status: "FINDING" | "REVEALING") {
  const [row] = await db
    .update(companySearchRuns)
    .set({ contactsStatus: status, contactsError: null, contactsUpdatedAt: new Date() })
    .where(
      and(
        eq(companySearchRuns.id, runId),
        or(
          notInArray(companySearchRuns.contactsStatus, ["FINDING", "REVEALING"]),
          lt(companySearchRuns.contactsUpdatedAt, sql`now() - make_interval(mins => ${STALE_JOB_MINUTES})`),
        ),
      ),
    )
    .returning();
  if (!row) throw new AppError("INVALID_STATE", "Contacts are already being found or revealed for this run");
  return row;
}

async function heartbeat(
  db: Database,
  runId: string,
  changes: PgUpdateSetSource<typeof companySearchRuns> = {},
) {
  await db
    .update(companySearchRuns)
    .set({ ...changes, contactsUpdatedAt: new Date() })
    .where(eq(companySearchRuns.id, runId));
}

/** Starts the free people search for every relevant company of a finished run. */
export async function startFindContacts(db: Database, actor: Actor, runId: string, providers?: Providers) {
  requireRole(actor, "OPERATOR");
  const { run, search } = await getRun(db, actor, runId);
  if (!["COMPLETED", "STOPPED"].includes(run.status)) {
    throw new AppError("INVALID_STATE", "Contacts can be found once the run has finished");
  }
  if (run.relevantCount === 0) throw new AppError("INVALID_STATE", "This run has no relevant companies");
  const claimed = await claim(db, run.id, "FINDING");
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_contacts.find",
    entityType: "company_search_run",
    entityId: run.id,
  });
  dispatch(() => findContacts(getDb(), providers ?? getProviders(), claimed, search.ownerUserId));
  return claimed;
}

export async function findContacts(db: Database, providers: Providers, run: RunRow, ownerUserId: string) {
  await purgeStaleContacts(db);
  const criteria = companySearchCriteriaSchema.parse(run.criteriaSnapshot).contacts;
  const suppressed = await suppressedFor(db, ownerUserId);
  const targets = await db
    .select({ companyId: companies.id, domain: companies.domain })
    .from(companySearchResults)
    .innerJoin(companies, eq(companies.id, companySearchResults.companyId))
    .where(and(eq(companySearchResults.runId, run.id), eq(companySearchResults.status, "RELEVANT")))
    .orderBy(asc(companySearchResults.rank));

  let found = 0;
  let rank = 0;
  try {
    for (const target of targets) {
      if (!target.domain || suppressed.domains.has(target.domain)) continue;
      const params: Record<string, string | number | boolean | string[]> = {
        q_organization_domains_list: [target.domain],
      };
      if (criteria.seniorities.length > 0) params.person_seniorities = criteria.seniorities;
      if (criteria.titles.length > 0) {
        params.person_titles = criteria.titles;
        params.include_similar_titles = criteria.similarTitles;
      }
      let response;
      try {
        response = await providers.companies.searchPeople(params, criteria.perCompany);
      } catch (error) {
        await recordApolloCall(db, run.id, "/mixed_people/api_search", null, 0, 0, error);
        throw error;
      }
      await recordApolloCall(
        db,
        run.id,
        response.meta.endpoint,
        response.meta,
        response.result.people.length,
        0,
        null,
      );
      for (const person of response.result.people.slice(0, criteria.perCompany)) {
        const [contact] = await db
          .insert(companyContacts)
          .values({
            apolloPersonId: person.apolloPersonId,
            companyId: target.companyId,
            firstName: person.firstName,
            lastNameObfuscated: person.lastNameObfuscated,
            title: person.title,
            hasEmail: person.hasEmail,
            hasDirectPhone: person.hasDirectPhone,
            rawSearch: person.raw,
          })
          .onConflictDoUpdate({
            target: companyContacts.apolloPersonId,
            // Search fields refresh; revealed details (email, full name) are kept.
            set: {
              title: sql`coalesce(excluded.title, ${companyContacts.title})`,
              hasEmail: sql`excluded.has_email`,
              hasDirectPhone: sql`excluded.has_direct_phone`,
              rawSearch: sql`excluded.raw_search`,
              lastUsedAt: new Date(),
              updatedAt: new Date(),
            },
          })
          .returning({ id: companyContacts.id });
        rank += 1;
        const linked = await db
          .insert(companyRunContacts)
          .values({ runId: run.id, contactId: contact!.id, companyId: target.companyId, rank })
          .onConflictDoNothing()
          .returning({ id: companyRunContacts.id });
        if (linked.length > 0) found += 1;
      }
      await heartbeat(db, run.id, {
        contactsFound: sql`${companySearchRuns.contactsFound} + ${found}`,
      });
      found = 0;
    }
    await heartbeat(db, run.id, { contactsStatus: "FOUND" });
  } catch (error) {
    await heartbeat(db, run.id, {
      contactsStatus: "FAILED",
      contactsError: `Finding contacts stopped: ${sanitizeErrorMessage(error)}. Start it again to continue.`,
    });
  }
}

export const revealInputSchema = z.object({
  /** Run-contact ids to reveal; omitted = every unrevealed person Apollo has an email for. */
  contactIds: z.array(z.uuid()).max(MAX_REVEAL_PER_REQUEST).optional(),
  /** The most credits this reveal may spend (1 per person); the UI shows it before the click. */
  maxCredits: z.number().int().min(1).max(MAX_REVEAL_PER_REQUEST),
});

/** People of this run that a reveal would pay for: not revealed yet, Apollo has an email, not suppressed. */
async function revealable(db: Database, runId: string, ownerUserId: string, contactIds?: string[]) {
  const suppressed = await suppressedFor(db, ownerUserId);
  const rows = await db
    .select({ contact: companyContacts, domain: companies.domain, rank: companyRunContacts.rank })
    .from(companyRunContacts)
    .innerJoin(companyContacts, eq(companyContacts.id, companyRunContacts.contactId))
    .innerJoin(companies, eq(companies.id, companyRunContacts.companyId))
    .where(
      and(
        eq(companyRunContacts.runId, runId),
        isNull(companyContacts.revealedAt),
        eq(companyContacts.hasEmail, true),
        contactIds && contactIds.length > 0 ? inArray(companyContacts.id, contactIds) : undefined,
      ),
    )
    .orderBy(asc(companyRunContacts.rank));
  return rows.filter((r) => !isSuppressed(suppressed, null, r.domain)).map((r) => r.contact);
}

export async function startRevealContacts(
  db: Database,
  actor: Actor,
  runId: string,
  input: unknown,
  providers?: Providers,
) {
  requireRole(actor, "OPERATOR");
  const { run, search } = await getRun(db, actor, runId);
  const { contactIds, maxCredits } = revealInputSchema.parse(input);
  const people = (await revealable(db, run.id, search.ownerUserId, contactIds)).slice(0, maxCredits);
  if (people.length === 0) throw new AppError("INVALID_STATE", "Nobody left to reveal for this run");
  const claimed = await claim(db, run.id, "REVEALING");
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_contacts.reveal",
    entityType: "company_search_run",
    entityId: run.id,
    after: { people: people.length, maxCredits },
  });
  dispatch(() => revealContacts(getDb(), providers ?? getProviders(), claimed, people));
  return { run: claimed, people: people.length, maxCredits: people.length };
}

export async function revealContacts(db: Database, providers: Providers, run: RunRow, people: ContactRow[]) {
  try {
    for (let i = 0; i < people.length; i += REVEAL_BATCH) {
      const batch = people.slice(i, i + REVEAL_BATCH);
      let response;
      try {
        response = await providers.companies.revealPeople(batch.map((p) => p.apolloPersonId));
      } catch (error) {
        await recordApolloCall(db, run.id, "/people/bulk_match", null, 0, 0, error);
        throw error;
      }
      const { people: revealed, creditsConsumed } = response.result;
      // Apollo reports the exact charge; without it, 1 credit per matched person (its documented price).
      const credits = creditsConsumed ?? revealed.length;
      await recordApolloCall(
        db,
        run.id,
        response.meta.endpoint,
        response.meta,
        revealed.length,
        credits,
        null,
      );
      for (const person of revealed) await applyReveal(db, person);
      await heartbeat(db, run.id, {
        contactsRevealed: sql`${companySearchRuns.contactsRevealed} + ${revealed.length}`,
        contactCredits: sql`${companySearchRuns.contactCredits} + ${credits}`,
      });
    }
    await heartbeat(db, run.id, { contactsStatus: "DONE" });
  } catch (error) {
    await heartbeat(db, run.id, {
      contactsStatus: "FAILED",
      contactsError: `Revealing stopped: ${sanitizeErrorMessage(error)}. People already revealed are kept; reveal the rest again.`,
    });
  }
}

async function applyReveal(db: Database, person: ApolloRevealedPerson) {
  await db
    .update(companyContacts)
    .set({
      firstName: person.firstName,
      lastName: person.lastName,
      title: person.title,
      seniority: person.seniority,
      departments: person.departments,
      email: person.email,
      emailStatus: person.emailStatus,
      linkedinUrl: person.linkedinUrl,
      city: person.city,
      state: person.state,
      country: person.country,
      rawReveal: person.raw,
      revealedAt: new Date(),
      lastUsedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(companyContacts.apolloPersonId, person.apolloPersonId));
}

// ---------------------------------------------------------------------------
// Reading, deleting, retention
// ---------------------------------------------------------------------------

/** Emails Apollo marks as safe to send to; the export defaults to these. */
export const GOOD_EMAIL_STATUSES = new Set(["verified", "likely to engage", "likely"]);

export interface RunContactView {
  contactId: string;
  companyId: string;
  companyName: string | null;
  companyDomain: string | null;
  firstName: string | null;
  /** Full last name once revealed, else Apollo's masked form. */
  lastName: string | null;
  revealed: boolean;
  title: string | null;
  seniority: string | null;
  hasEmail: boolean;
  email: string | null;
  emailStatus: string | null;
  linkedinUrl: string | null;
  city: string | null;
  country: string | null;
  revealedAt: Date | null;
  rank: number;
}

/** A run's people, minus anyone on the search owner's do-not-contact list. */
export async function listRunContacts(db: Database, actor: Actor, runId: string): Promise<RunContactView[]> {
  const { run, search } = await getRun(db, actor, runId);
  const suppressed = await suppressedFor(db, search.ownerUserId);
  const rows = await db
    .select({ contact: companyContacts, company: companies, rank: companyRunContacts.rank })
    .from(companyRunContacts)
    .innerJoin(companyContacts, eq(companyContacts.id, companyRunContacts.contactId))
    .innerJoin(companies, eq(companies.id, companyRunContacts.companyId))
    .where(eq(companyRunContacts.runId, run.id))
    .orderBy(asc(companyRunContacts.rank));
  return rows
    .filter((r) => !isSuppressed(suppressed, r.contact.email, r.company.domain))
    .map(({ contact: c, company, rank }) => ({
      contactId: c.id,
      companyId: company.id,
      companyName: company.name,
      companyDomain: company.domain,
      firstName: c.firstName,
      lastName: c.revealedAt ? c.lastName : c.lastNameObfuscated,
      revealed: c.revealedAt !== null,
      title: c.title,
      seniority: c.seniority,
      hasEmail: c.hasEmail,
      email: c.email,
      emailStatus: c.emailStatus,
      linkedinUrl: c.linkedinUrl,
      city: c.city,
      country: c.country,
      revealedAt: c.revealedAt,
      rank,
    }));
}

/** Deletes a person everywhere (e.g. on request). Only through a run the actor can see. */
export async function deleteContact(db: Database, actor: Actor, runId: string, contactId: string) {
  const { run } = await getRun(db, actor, runId);
  const [link] = await db
    .select({ id: companyRunContacts.id })
    .from(companyRunContacts)
    .where(and(eq(companyRunContacts.runId, run.id), eq(companyRunContacts.contactId, contactId)))
    .limit(1);
  if (!link) throw notFound("Contact");
  await db.delete(companyContacts).where(eq(companyContacts.id, contactId));
  await recordAudit(db, {
    actor: userActor(actor.id),
    action: "company_contacts.delete",
    entityType: "company_contact",
    entityId: contactId,
  });
  return { id: contactId };
}

/** Retention: people not found, revealed or exported for CONTACT_RETENTION_MONTHS are deleted. */
export async function purgeStaleContacts(db: Database): Promise<number> {
  const deleted = await db
    .delete(companyContacts)
    .where(lt(companyContacts.lastUsedAt, sql`now() - make_interval(months => ${CONTACT_RETENTION_MONTHS})`))
    .returning({ id: companyContacts.id });
  return deleted.length;
}

/** Start-up: jobs interrupted by a restart are marked so, instead of looking busy forever. */
export async function recoverContactJobs(db: Database): Promise<number> {
  const rows = await db
    .update(companySearchRuns)
    .set({
      contactsStatus: "FAILED",
      contactsError:
        "Interrupted by a restart. Start it again to continue; nothing already found or revealed is lost.",
    })
    .where(
      and(
        inArray(companySearchRuns.contactsStatus, ["FINDING", "REVEALING"]),
        lt(companySearchRuns.contactsUpdatedAt, sql`now() - make_interval(mins => ${STALE_JOB_MINUTES})`),
      ),
    )
    .returning({ id: companySearchRuns.id });
  return rows.length;
}

/** Marks exported people as used now, so retention counts from their last export. */
export async function touchContacts(db: Database, contactIds: string[]) {
  if (contactIds.length === 0) return;
  await db
    .update(companyContacts)
    .set({ lastUsedAt: new Date() })
    .where(inArray(companyContacts.id, contactIds));
}
