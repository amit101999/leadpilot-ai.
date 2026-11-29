import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { requireRole, type Actor } from "@/lib/auth/authorization";
import { env } from "@/lib/configuration/env";
import type { Database } from "@/lib/database/client";
import { agentRuns, fetchRequests, users } from "@/lib/database/schema";
import { AppError, forbidden, isUniqueViolation } from "@/lib/http/errors";
import { sanitizeErrorMessage } from "@/lib/security/sanitize";
import { recordAudit, userActor } from "@/modules/audit/service";
import { envAdminEmail } from "@/modules/auth/env-admin";
import { getProfile, parseStoredConfig } from "@/modules/profiles/service";
import type { Providers } from "@/modules/providers";

/** A profile can be fetched at most this often (each fetch costs a Claude routine run). */
export const FETCH_COOLDOWN_MS = 10 * 60_000;
/** An open request the agent never finished is given up after this long. */
export const FETCH_EXPIRY_MS = 2 * 3_600_000;

const OPEN = ["REQUESTED", "FETCHING"] as const;
const ONE_OPEN_INDEX = "fetch_requests_one_open_per_profile_uq";

export type FetchRequestRow = typeof fetchRequests.$inferSelect;

/** What the page needs to show a profile's "Fetch jobs" button. */
export interface FetchState {
  /** False with `reason` when this user cannot fetch (not set up, or not the routine's owner, or a viewer). */
  canFetch: boolean;
  reason: string | null;
  /** The newest request for the profile, if any. */
  latest: FetchView | null;
  /** When the next fetch is allowed (cooldown), or null. */
  nextAllowedAt: Date | null;
}

export interface FetchView {
  id: string;
  status: FetchRequestRow["status"];
  createdAt: Date;
  pickedUpAt: Date | null;
  finishedAt: Date | null;
  firedAt: Date | null;
  fireError: string | null;
  sessionUrl: string | null;
  runId: string | null;
  error: string | null;
}

function toView(row: FetchRequestRow): FetchView {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt,
    pickedUpAt: row.pickedUpAt,
    finishedAt: row.finishedAt,
    firedAt: row.firedAt,
    fireError: row.fireError,
    sessionUrl: row.sessionUrl,
    runId: row.runId,
    error: row.error,
  };
}

/**
 * Whether this actor may use the button at all: the feature must be set up, and the routine can only see the
 * profiles of the user who owns its import token (UPWORK_FETCH_OWNER_EMAIL). Fails closed.
 */
export async function fetchAccess(
  db: Database,
  providers: Providers,
  actor: Actor,
): Promise<{ allowed: boolean; reason: string | null }> {
  const owner = env().UPWORK_FETCH_OWNER_EMAIL;
  if (!owner || !providers.routine.configured) {
    return { allowed: false, reason: "Fetching is not set up" };
  }
  if (actor.role === "VIEWER") return { allowed: false, reason: "Viewers cannot fetch jobs" };
  // A value without "@" is an ADMIN_USERNAME: that login's user row has a reserved env-admin address.
  const ownerEmail = owner.includes("@") ? owner : envAdminEmail(owner);
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, actor.id)).limit(1);
  if (!user || user.email.toLowerCase() !== ownerEmail) {
    return { allowed: false, reason: "Fetching is not set up for your account" };
  }
  return { allowed: true, reason: null };
}

/** Gives up open requests older than FETCH_EXPIRY_MS (optionally for some profiles only). */
export async function expireStaleRequests(
  db: Database,
  now = new Date(),
  profileIds?: string[],
): Promise<void> {
  if (profileIds && profileIds.length === 0) return;
  await db
    .update(fetchRequests)
    .set({
      status: "FAILED",
      error: "Claude did not finish the fetch within 2 hours",
      finishedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        inArray(fetchRequests.status, [...OPEN]),
        lt(fetchRequests.createdAt, new Date(now.getTime() - FETCH_EXPIRY_MS)),
        profileIds ? inArray(fetchRequests.profileId, profileIds) : undefined,
      ),
    );
}

/** The profile's open request, if any (after expiring stale ones). */
export async function openRequest(db: Database, profileId: string): Promise<FetchRequestRow | null> {
  await expireStaleRequests(db, new Date(), [profileId]);
  const [row] = await db
    .select()
    .from(fetchRequests)
    .where(and(eq(fetchRequests.profileId, profileId), inArray(fetchRequests.status, [...OPEN])))
    .limit(1);
  return row ?? null;
}

/** Open requests of the given profiles, keyed by profile id. */
export async function openRequests(
  db: Database,
  profileIds: string[],
): Promise<Map<string, FetchRequestRow>> {
  if (profileIds.length === 0) return new Map();
  await expireStaleRequests(db, new Date(), profileIds);
  const rows = await db
    .select()
    .from(fetchRequests)
    .where(and(inArray(fetchRequests.profileId, profileIds), inArray(fetchRequests.status, [...OPEN])));
  return new Map(rows.map((r) => [r.profileId, r]));
}

/**
 * "Fetch jobs": records a request for the profile and starts the Claude routine with the profile id. When the
 * start call fails the request stays open, and the routine's next hourly run picks it up.
 */
export async function requestFetch(
  db: Database,
  providers: Providers,
  actor: Actor,
  profileId: string,
  requestId?: string,
): Promise<FetchView> {
  requireRole(actor, "OPERATOR");
  const profile = await getProfile(db, actor, profileId);
  if (profile.ownerUserId !== actor.id) throw forbidden("Only the profile's owner can fetch jobs for it");
  const access = await fetchAccess(db, providers, actor);
  if (!access.allowed) throw new AppError("INVALID_STATE", access.reason ?? "Fetching is not available");
  if (profile.archivedAt) throw new AppError("INVALID_STATE", "Archived profiles cannot fetch jobs");
  if (parseStoredConfig(profile.configuration).search.keywords.length === 0) {
    throw new AppError("INVALID_STATE", "Add search keywords to the profile before fetching jobs");
  }

  const now = new Date();
  if (await openRequest(db, profileId)) {
    throw new AppError("CONFLICT", "A fetch for this profile is already in progress");
  }
  const [last] = await db
    .select({ createdAt: fetchRequests.createdAt })
    .from(fetchRequests)
    .where(
      and(
        eq(fetchRequests.profileId, profileId),
        gte(fetchRequests.createdAt, new Date(now.getTime() - FETCH_COOLDOWN_MS)),
      ),
    )
    .orderBy(desc(fetchRequests.createdAt))
    .limit(1);
  if (last) {
    const minutes = Math.ceil((last.createdAt.getTime() + FETCH_COOLDOWN_MS - now.getTime()) / 60_000);
    throw new AppError("RATE_LIMITED", `This profile was fetched moments ago. Try again in ${minutes} min.`);
  }

  let created: FetchRequestRow;
  try {
    created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(fetchRequests).values({ profileId, requestedBy: actor.id }).returning();
      await recordAudit(tx, {
        actor: userActor(actor.id),
        action: "fetch.request",
        entityType: "search_profile",
        entityId: profileId,
        after: { fetchRequestId: row!.id },
        requestId,
      });
      return row!;
    });
  } catch (error) {
    // Two clicks at the same moment: the database lets only one through.
    if (isUniqueViolation(error, ONE_OPEN_INDEX)) {
      throw new AppError("CONFLICT", "A fetch for this profile is already in progress");
    }
    throw error;
  }

  // Outside the transaction: the request exists even when Claude cannot be reached.
  const outcome = await providers.routine.fire(`profile=${profileId}`);
  const [updated] = await db
    .update(fetchRequests)
    .set(
      outcome.ok
        ? { firedAt: new Date(), sessionUrl: outcome.sessionUrl, updatedAt: new Date() }
        : { fireError: sanitizeErrorMessage(outcome.error), updatedAt: new Date() },
    )
    .where(eq(fetchRequests.id, created.id))
    .returning();
  return toView(updated ?? created);
}

/** The button's state for one profile: whether it can be used, and the newest request. */
export async function getFetchState(
  db: Database,
  providers: Providers,
  actor: Actor,
  profileId: string,
): Promise<FetchState> {
  const profile = await getProfile(db, actor, profileId);
  const states = await fetchStates(db, providers, actor, [profile]);
  return states.get(profile.id)!;
}

/** Button states for profiles the actor can already see; only the actor's own profiles can be fetched. */
export async function fetchStates(
  db: Database,
  providers: Providers,
  actor: Actor,
  profiles: { id: string; ownerUserId: string; archivedAt?: Date | null }[],
): Promise<Map<string, FetchState>> {
  const result = new Map<string, FetchState>();
  if (profiles.length === 0) return result;
  const profileIds = profiles.map((p) => p.id);
  const now = new Date();
  await expireStaleRequests(db, now, profileIds);
  const access = await fetchAccess(db, providers, actor);
  const rows = await db
    .select()
    .from(fetchRequests)
    .where(inArray(fetchRequests.profileId, profileIds))
    .orderBy(desc(fetchRequests.createdAt));
  const latest = new Map<string, FetchRequestRow>();
  for (const row of rows) if (!latest.has(row.profileId)) latest.set(row.profileId, row);
  for (const profile of profiles) {
    const row = latest.get(profile.id) ?? null;
    const cooldownEnds = row ? row.createdAt.getTime() + FETCH_COOLDOWN_MS : 0;
    const open = row !== null && (OPEN as readonly string[]).includes(row.status);
    const reason = !access.allowed
      ? access.reason
      : profile.ownerUserId !== actor.id
        ? "Only the profile's owner can fetch jobs for it"
        : profile.archivedAt
          ? "Archived profiles cannot fetch jobs"
          : open
            ? "A fetch is already in progress"
            : null;
    result.set(profile.id, {
      canFetch: reason === null,
      reason,
      latest: row ? toView(row) : null,
      nextAllowedAt: cooldownEnds > now.getTime() ? new Date(cooldownEnds) : null,
    });
  }
  return result;
}

/** The agent's first call for a requested profile: REQUESTED becomes FETCHING. */
export async function markPickedUp(db: Database, profileId: string): Promise<void> {
  const now = new Date();
  await db
    .update(fetchRequests)
    .set({ status: "FETCHING", pickedUpAt: now, updatedAt: now })
    .where(and(eq(fetchRequests.profileId, profileId), eq(fetchRequests.status, "REQUESTED")));
}

/**
 * The agent reported the end of a sync for the profile: an open request becomes DONE (OK, PARTIAL) or FAILED
 * (ERROR), linked to the newest run started for the profile since the request.
 */
export async function finishOpenRequest(
  db: Database,
  profileId: string,
  status: "OK" | "PARTIAL" | "ERROR",
  message: string | undefined,
): Promise<void> {
  const request = await openRequest(db, profileId);
  if (!request) return;
  const [run] = await db
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .where(and(eq(agentRuns.profileId, profileId), gte(agentRuns.createdAt, request.createdAt)))
    .orderBy(desc(agentRuns.createdAt))
    .limit(1);
  const now = new Date();
  await db
    .update(fetchRequests)
    .set({
      status: status === "ERROR" ? "FAILED" : "DONE",
      error:
        status === "OK"
          ? null
          : sanitizeErrorMessage(message ?? (status === "ERROR" ? "The fetch failed" : "Partial fetch")),
      runId: run?.id ?? null,
      pickedUpAt: request.pickedUpAt ?? now,
      finishedAt: now,
      updatedAt: now,
    })
    .where(and(eq(fetchRequests.id, request.id), inArray(fetchRequests.status, [...OPEN])));
}
