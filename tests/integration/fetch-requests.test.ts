import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/runs/executor", () => ({ dispatchRun: vi.fn(async () => ({ ok: true })) }));

import { GET as importContext } from "@/app/api/import/context/route";
import { POST as commitJobs } from "@/app/api/import/jobs/route";
import { POST as syncStatus } from "@/app/api/import/sync-status/route";
import { POST as createToken } from "@/app/api/import-tokens/route";
import { GET as fetchState, POST as fetchJobs } from "@/app/api/profiles/[id]/fetch/route";
import { POST as createProfile } from "@/app/api/profiles/route";
import { resetEnvCache } from "@/lib/configuration/env";
import { getDb } from "@/lib/database/client";
import { fetchRequests, syncState, users } from "@/lib/database/schema";
import { envAdminEmail } from "@/modules/auth/env-admin";
import { defaultProfileConfig } from "@/modules/profiles/config-schema";
import { getProviders } from "@/modules/providers";
import type { FakeRoutineTrigger } from "../fakes/fake-routine";
import { call, createUser, type TestUser } from "./helpers";

const routine = () => getProviders().routine as FakeRoutineTrigger;
const FETCH_ENV = [
  "CLAUDE_ROUTINE_FIRE_URL",
  "CLAUDE_ROUTINE_FIRE_TOKEN",
  "UPWORK_FETCH_OWNER_EMAIL",
] as const;

/** Sets up the button for `owner` (the routine's owner), or turns it off with null. */
function setUpFetching(owner: TestUser | null) {
  for (const name of FETCH_ENV) delete process.env[name];
  if (owner) {
    process.env.CLAUDE_ROUTINE_FIRE_URL = "https://api.anthropic.com/v1/claude_code/routines/trig_test/fire";
    process.env.CLAUDE_ROUTINE_FIRE_TOKEN = "test-token";
    process.env.UPWORK_FETCH_OWNER_EMAIL = owner.email;
  }
  resetEnvCache();
}

async function newProfile(user: TestUser) {
  const config = defaultProfileConfig(null);
  config.ai.minScore = 0;
  config.leads.softRules = false;
  const res = await call(createProfile, {
    method: "POST",
    user,
    body: { name: `Fetch ${randomUUID().slice(0, 6)}`, configuration: config },
  });
  expect(res.status).toBe(200);
  return res.json.data.id as string;
}

async function newToken(user: TestUser) {
  const res = await call(createToken, { method: "POST", user, body: { name: "routine" } });
  return { authorization: `Bearer ${res.json.data.token as string}` };
}

const click = (user: TestUser, profileId: string) =>
  call(fetchJobs, { method: "POST", user, params: { id: profileId }, body: {} });
const state = (user: TestUser, profileId: string) => call(fetchState, { user, params: { id: profileId } });
const context = (bearer: Record<string, string>, query = "scheduled=true") =>
  call(importContext, { headers: bearer, path: `/api/import/context?${query}` });

function upworkJob() {
  const id = `21188${Math.floor(Math.random() * 1e12)}`;
  return {
    id,
    title: "React and Node.js dashboard with Zoho CRM API integration",
    description:
      "We need a React and Node.js developer to build a dashboard that syncs deals from Zoho CRM through its REST API.",
    url: `https://www.upwork.com/jobs/~02${id}`,
    job_type: "fixed",
    budget: "900.00",
    skills: ["React", "Node.js", "Zoho CRM"],
    published_date: new Date(Date.now() - 10 * 60_000).toISOString(),
    client: {
      country: "United States",
      rating: 4.8,
      total_spent: "$23,575.22",
      verification_status: "VERIFIED",
    },
  };
}

describe("Fetch jobs", () => {
  let owner: TestUser;
  let active: string;
  let inactive: string;
  let bearer: Record<string, string>;

  beforeEach(async () => {
    owner = await createUser("OPERATOR");
    active = await newProfile(owner); // the first profile becomes active
    inactive = await newProfile(owner);
    bearer = await newToken(owner);
    setUpFetching(owner);
    routine().reset();
  });

  afterEach(() => setUpFetching(null));

  it("is off, with a reason, until the routine is set up", async () => {
    setUpFetching(null);
    const res = await state(owner, inactive);
    expect(res.json.data).toMatchObject({ canFetch: false, reason: "Fetching is not set up" });
    expect((await click(owner, inactive)).status).toBe(409);
    expect(routine().fired).toHaveLength(0);
  });

  it("starts the routine with the profile id and allows one open fetch per profile", async () => {
    const res = await click(owner, inactive);
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({
      status: "REQUESTED",
      sessionUrl: "https://claude.ai/code/session_test",
    });
    expect(res.json.data.firedAt).not.toBeNull();
    expect(routine().fired).toEqual([`profile=${inactive}`]);

    const again = await click(owner, inactive);
    expect(again.status).toBe(409);
    expect(again.json.error.message).toContain("already in progress");
    expect((await state(owner, inactive)).json.data).toMatchObject({
      canFetch: false,
      latest: { status: "REQUESTED" },
    });
  });

  it("is refused for viewers and for users who do not own the routine", async () => {
    const viewer = await createUser("VIEWER");
    expect((await click(viewer, inactive)).status).toBe(403);

    const other = await createUser("OPERATOR");
    const otherProfile = await newProfile(other);
    const res = await click(other, otherProfile);
    expect(res.status).toBe(409);
    expect(res.json.error.message).toBe("Fetching is not set up for your account");
    expect(routine().fired).toHaveLength(0);
  });

  it("accepts the ADMIN_USERNAME as the owner of the server-managed admin login", async () => {
    // A username ending in "." is a valid ADMIN_USERNAME, but its env-admin address is not a valid e-mail.
    const username = `admin-${randomUUID().slice(0, 6)}.`;
    const admin = await createUser("ADMIN");
    await getDb()
      .update(users)
      .set({ email: envAdminEmail(username) })
      .where(eq(users.id, admin.id));
    const adminProfile = await newProfile(admin);
    process.env.UPWORK_FETCH_OWNER_EMAIL = username.toUpperCase();
    resetEnvCache();

    expect((await click(admin, adminProfile)).status).toBe(200);
    const refused = await click(owner, inactive);
    expect(refused.status).toBe(409);
    expect(refused.json.error.message).toBe("Fetching is not set up for your account");
  });

  it("lists a requested inactive profile for the agent as a manual, longer fetch", async () => {
    await click(owner, inactive);
    const all = (await context(bearer)).json.data.profiles as Array<Record<string, unknown>>;
    expect(all.map((p) => p.id).sort()).toEqual([active, inactive].sort());
    const requested = all.find((p) => p.id === inactive)!;
    expect(requested).toMatchObject({ due: true, pagesPerSearch: 5, reason: null });
    expect(requested.fetchRequestId).toEqual(expect.any(String));
    // Never synced: the last 24 hours.
    const window = requested.window as { from: string; to: string };
    const hours = (Date.parse(window.to) - Date.parse(window.from)) / 3_600_000;
    expect(hours).toBeCloseTo(24, 1);
    expect(all.find((p) => p.id === active)).toMatchObject({ fetchRequestId: null, pagesPerSearch: 2 });

    // A run started by the button asks for its profile only.
    const only = await context(bearer, `scheduled=false&profileId=${inactive}`);
    expect((only.json.data.profiles as { id: string }[]).map((p) => p.id)).toEqual([inactive]);
    const none = await context(bearer, `scheduled=false&profileId=${active}`);
    expect(none.json.data.profiles).toEqual([]);
  });

  it("accepts imports into the requested profile and closes the request with its run", async () => {
    // Without a request an inactive profile is refused.
    const refused = await call(commitJobs, {
      method: "POST",
      headers: bearer,
      body: { profileId: inactive, origin: "upwork-mcp", jobs: [upworkJob()] },
    });
    expect(refused.status).toBe(409);

    await click(owner, inactive);
    const committed = await call(commitJobs, {
      method: "POST",
      headers: bearer,
      body: { profileId: inactive, origin: "upwork-mcp", jobs: [upworkJob()] },
    });
    expect(committed.json.data.status).toBe("STARTED");
    expect((await state(owner, inactive)).json.data.latest.status).toBe("FETCHING");

    const windowEnd = new Date().toISOString();
    const reported = await call(syncStatus, {
      method: "POST",
      headers: bearer,
      body: { profileId: inactive, status: "OK", windowEnd },
    });
    expect(reported.status).toBe(200);

    const after = (await state(owner, inactive)).json.data;
    expect(after.latest).toMatchObject({ status: "DONE", runId: committed.json.data.runId, error: null });
    // The fetch counts as the profile's sync, and the 10-minute pause applies.
    const [sync] = await getDb().select().from(syncState).where(eq(syncState.profileId, inactive));
    expect(sync!.windowEnd!.toISOString()).toBe(windowEnd);
    expect(after.canFetch).toBe(true);
    expect(after.nextAllowedAt).not.toBeNull();
    const tooSoon = await click(owner, inactive);
    expect(tooSoon.status).toBe(429);

    // Back to normal: no open request, so the inactive profile is refused again.
    const late = await call(commitJobs, {
      method: "POST",
      headers: bearer,
      body: { profileId: inactive, origin: "upwork-mcp", jobs: [upworkJob()] },
    });
    expect(late.status).toBe(409);
  });

  it("marks the request failed when the agent reports an error", async () => {
    await click(owner, inactive);
    await call(syncStatus, {
      method: "POST",
      headers: bearer,
      body: { profileId: inactive, status: "ERROR", message: "Upwork search failed" },
    });
    expect((await state(owner, inactive)).json.data.latest).toMatchObject({
      status: "FAILED",
      error: "Upwork search failed",
    });
  });

  it("keeps the request for the hourly run when Claude cannot be started", async () => {
    routine().next = { ok: false, error: "Claude's routine run limit is reached for now" };
    const res = await click(owner, inactive);
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({
      status: "REQUESTED",
      firedAt: null,
      fireError: "Claude's routine run limit is reached for now",
    });
    // Picked up by a scheduled run even when scheduled syncs are switched off.
    const listed = (await context(bearer)).json.data;
    expect(listed.scheduledAllowed).toBe(false);
    expect((listed.profiles as Array<{ id: string; due: boolean }>).find((p) => p.id === inactive)?.due).toBe(
      true,
    );
  });

  it("gives up a request the agent never finished after 2 hours", async () => {
    await click(owner, inactive);
    await getDb()
      .update(fetchRequests)
      .set({ createdAt: new Date(Date.now() - 3 * 3_600_000) })
      .where(eq(fetchRequests.profileId, inactive));
    const res = (await state(owner, inactive)).json.data;
    expect(res.latest).toMatchObject({
      status: "FAILED",
      error: "Claude did not finish the fetch within 2 hours",
    });
    expect(res.canFetch).toBe(true);
    expect(res.nextAllowedAt).toBeNull();
    expect((await click(owner, inactive)).status).toBe(200);
  });
});
