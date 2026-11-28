import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dispatched: string[] = [];
vi.mock("@/modules/company-search/executor", async (orig) => {
  const real = await orig<typeof import("@/modules/company-search/executor")>();
  return { ...real, dispatchCompanySearch: (id: string) => dispatched.push(id) };
});

import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { GET as exportRoute } from "@/app/api/company-search-runs/[id]/export.xlsx/route";
import { GET as runRoute } from "@/app/api/company-search-runs/[id]/route";
import { GET as resultsRoute } from "@/app/api/company-search-runs/[id]/results/route";
import { POST as startRunRoute } from "@/app/api/company-searches/[id]/runs/route";
import { POST as createSearchRoute, GET as listSearchesRoute } from "@/app/api/company-searches/route";
import { getDb } from "@/lib/database/client";
import {
  aiCalls,
  apolloCalls,
  companyExports,
  companySearchResults,
  companySearchRuns,
} from "@/lib/database/schema";
import { ApolloError } from "@/modules/apollo/types";
import { COMPANY_FIT_PROMPT_VERSION } from "@/modules/company-search/ai-check";
import { recoverCompanySearchRuns } from "@/modules/company-search/executor";
import { runCompanySearch } from "@/modules/company-search/runner";
import {
  createSearch,
  getRun,
  listResults,
  pauseRun,
  previewSearch,
  resumeRun,
  startRun,
  stopRun,
  type SearchInput,
} from "@/modules/company-search/service";
import { getApolloUsage, getLiveApolloUsage } from "@/modules/apollo-usage/service";
import { getProviders, type Providers } from "@/modules/providers";
import { FakeApollo, fakeCompanies } from "../fakes/fake-apollo";
import { FakeCompanyAi } from "../fakes/fake-company-ai";
import { BASE_URL, call, createUser } from "./helpers";

const zoho: SearchInput = {
  name: "Zoho consulting",
  criteria: {
    apollo: { keywordTags: ["zoho"], locations: ["india"] },
    relevance: { mustMatch: ["zoho"], minMatches: 1, exclude: [] },
  },
  defaultMaxResults: 10,
};

let apollo: FakeApollo;
let providers: Providers;
beforeEach(() => {
  dispatched.length = 0;
  // 2 of every 3 fake companies are real Zoho partners; the third is a generic IT firm.
  apollo = new FakeApollo(fakeCompanies(250, "zoho", `t${randomUUID().slice(0, 6)}-`));
  providers = { ...getProviders(), companies: apollo };
});

async function operator() {
  const user = await createUser("OPERATOR");
  return { user, actor: { id: user.id, role: user.role } };
}

async function newRun(input: SearchInput = zoho, limits: { maxResults?: number; maxCredits?: number } = {}) {
  const { actor } = await operator();
  const search = await createSearch(getDb(), actor, input);
  const { run } = await startRun(getDb(), actor, search.id, { idempotencyKey: randomUUID(), ...limits });
  return { actor, search, run };
}

async function execute(runId: string) {
  return runCompanySearch(getDb(), providers, runId);
}

describe("company search runner", () => {
  it("stops at exactly the requested number of relevant companies, filtering out generic IT firms", async () => {
    const { actor, run } = await newRun(zoho, { maxResults: 10 });
    const done = await execute(run.id);

    expect(done).toMatchObject({ status: "COMPLETED", stopReason: "TARGET_REACHED", relevantCount: 10 });
    expect(done!.irrelevantCount).toBeGreaterThan(0); // generic IT firms judged and rejected
    // One search page plus enrichment in batches no larger than what was still needed.
    expect(done!.searchCredits).toBe(1);
    expect(done!.enrichCredits).toBe(done!.relevantCount + done!.irrelevantCount);
    expect(done!.enrichCredits).toBeLessThan(20);
    expect(apollo.credits).toBe(done!.searchCredits + done!.enrichCredits);

    const relevant = await listResults(getDb(), actor, run.id, { status: "RELEVANT" });
    expect(relevant.total).toBe(10);
    expect(relevant.items.every((c) => c.matchedKeywords.includes("zoho"))).toBe(true);
    const irrelevant = await listResults(getDb(), actor, run.id, { status: "IRRELEVANT" });
    expect(irrelevant.items[0]!.name).toContain("Generic");
    expect(irrelevant.items[0]!.reasons[0]).toContain("Mentions none of");
  });

  it("never spends more than the credit cap", async () => {
    const { run } = await newRun(zoho, { maxResults: 100, maxCredits: 25 });
    const done = await execute(run.id);
    expect(done).toMatchObject({ status: "COMPLETED", stopReason: "CREDIT_CAP" });
    expect(done!.searchCredits + done!.enrichCredits).toBeLessThanOrEqual(25);
    expect(apollo.credits).toBeLessThanOrEqual(25);
    expect(done!.relevantCount).toBeLessThan(100);
  });

  it("pages through Apollo and ends as EXHAUSTED when fewer companies exist than requested", async () => {
    apollo = new FakeApollo(fakeCompanies(150, "zoho", `x${randomUUID().slice(0, 6)}-`));
    providers = { ...getProviders(), companies: apollo };
    const { run } = await newRun(zoho, { maxResults: 500, maxCredits: 1000 });
    const done = await execute(run.id);
    expect(done).toMatchObject({ status: "COMPLETED", stopReason: "EXHAUSTED", nextPage: null });
    expect(done!.searchCredits).toBe(2); // 150 companies = 2 pages of 100
    expect(done!.relevantCount + done!.irrelevantCount).toBe(150);
    expect(apollo.calls.filter((c) => c.endpoint === "search").map((c) => c.page)).toEqual([1, 2]);
  });

  it("re-runs exclude earlier finds and reuse cached enrichment for free", async () => {
    const { actor, search, run } = await newRun(zoho, { maxResults: 5 });
    await execute(run.id);
    const firstDomains = (await listResults(getDb(), actor, run.id, { status: "ALL" })).items.map(
      (c) => c.domain,
    );

    const { run: second } = await startRun(getDb(), actor, search.id, {
      idempotencyKey: randomUUID(),
      maxResults: 5,
    });
    await execute(second.id);
    const lastSearch = apollo.calls.filter((c) => c.endpoint === "search").at(-1)!;
    expect(lastSearch.params!["not_organization_websites_list"]).toEqual(
      expect.arrayContaining(firstDomains),
    );
    const secondDomains = (await listResults(getDb(), actor, second.id, { status: "ALL" })).items.map(
      (c) => c.domain,
    );
    expect(secondDomains.some((d) => firstDomains.includes(d))).toBe(false);
  });

  it("reuses enrichment done in the last 90 days instead of buying it again", async () => {
    const { run } = await newRun(zoho, { maxResults: 5 });
    const first = await execute(run.id);
    // A different search finding the same companies pays only for its search page.
    const { run: other } = await newRun({ ...zoho, name: "Zoho again" }, { maxResults: 5 });
    const done = await execute(other.id);
    expect(first!.enrichCredits).toBeGreaterThan(0);
    expect(done!.enrichCredits).toBe(0);
    expect(done!.cacheReusedCount).toBeGreaterThan(0);
    expect(done!.relevantCount).toBe(5);
  });

  it("records every Apollo call with its credits and never stores the key", async () => {
    const { run } = await newRun(zoho, { maxResults: 3 });
    await execute(run.id);
    const calls = await getDb().select().from(apolloCalls).where(eq(apolloCalls.runId, run.id));
    expect(calls.map((c) => c.endpoint)).toContain("/mixed_companies/search");
    expect(calls.reduce((sum, c) => sum + c.credits, 0)).toBe(apollo.credits);
    expect(JSON.stringify(calls)).not.toMatch(/api[_-]?key/i);
  });
});

describe("optional AI relevance check", () => {
  /** 12 companies that all mention Zoho; only every second one is a certified partner. */
  function zohoMentioners() {
    const tag = randomUUID().slice(0, 6);
    return Array.from({ length: 12 }, (_, i) => ({
      id: `ai-${tag}-${i}`,
      name: `Zoho Mention ${i}`,
      domain: `ai-${tag}-${i}.example`,
      description:
        i % 2 === 0
          ? "Certified Zoho CRM implementation partner."
          : "Web agency that blogs about Zoho tools.",
      industry: "information technology & services",
      keywords: ["zoho"],
    }));
  }
  const withAi: SearchInput = {
    ...zoho,
    criteria: {
      ...zoho.criteria,
      relevance: {
        ...zoho.criteria.relevance,
        ai: { enabled: true, idealCompany: "Certified Zoho partners that implement Zoho CRM" },
      },
    },
  };

  it("rejects keyword matches the AI judges a poor fit, and records every AI call", async () => {
    const ai = new FakeCompanyAi();
    apollo = new FakeApollo(zohoMentioners());
    providers = { ...getProviders(), companies: apollo, companyAi: ai };
    const { actor, run } = await newRun(withAi, { maxResults: 3 });
    const done = await execute(run.id);

    expect(done).toMatchObject({ status: "COMPLETED", stopReason: "TARGET_REACHED", relevantCount: 3 });
    const relevant = await listResults(getDb(), actor, run.id, { status: "RELEVANT" });
    expect(relevant.items.every((c) => c.aiScore === 90)).toBe(true);
    const rejected = await listResults(getDb(), actor, run.id, { status: "IRRELEVANT" });
    expect(rejected.items.length).toBeGreaterThan(0);
    expect(rejected.items[0]!.reasons.join(" ")).toContain("AI check: No sign of the requested service.");
    // Only keyword-relevant companies reach the AI; each check is one ledger row.
    const ledger = await getDb()
      .select()
      .from(aiCalls)
      .where(eq(aiCalls.promptVersion, COMPANY_FIT_PROMPT_VERSION));
    expect(ledger.length).toBeGreaterThanOrEqual(ai.calls.length);
    expect(ai.calls[0]!.idealCompany).toContain("Certified Zoho partners");
  });

  it("keeps the keyword verdict when the AI check fails, and says so", async () => {
    const ai = new FakeCompanyAi();
    ai.failNext(100);
    apollo = new FakeApollo(zohoMentioners());
    providers = { ...getProviders(), companies: apollo, companyAi: ai };
    const { actor, run } = await newRun(withAi, { maxResults: 3 });
    expect(await execute(run.id)).toMatchObject({ status: "COMPLETED", relevantCount: 3 });
    const relevant = await listResults(getDb(), actor, run.id, { status: "RELEVANT" });
    expect(relevant.items[0]!.aiVerdict).toContain("AI check failed");
  });

  it("makes no AI calls when the check is off", async () => {
    const ai = new FakeCompanyAi();
    apollo = new FakeApollo(zohoMentioners());
    providers = { ...getProviders(), companies: apollo, companyAi: ai };
    const { run } = await newRun(zoho, { maxResults: 3 });
    await execute(run.id);
    expect(ai.calls).toHaveLength(0);
  });
});

describe("run control", () => {
  it("pauses on a transient Apollo failure and continues on resume without buying the page twice", async () => {
    const { actor, run } = await newRun(zoho, { maxResults: 10 });
    apollo.failNext(
      "enrich",
      new ApolloError("Apollo rate limit reached; try again later", "RATE_LIMIT", 429),
    );
    const paused = await execute(run.id);
    expect(paused).toMatchObject({ status: "PAUSED", error: expect.stringContaining("rate limit") });
    expect(paused!.searchCredits).toBe(1);

    await resumeRun(getDb(), actor, run.id);
    expect(dispatched).toContain(run.id);
    const done = await execute(run.id);
    expect(done).toMatchObject({ status: "COMPLETED", relevantCount: 10, searchCredits: 1 });
  });

  it("fails on a rejected key", async () => {
    const { run } = await newRun();
    apollo.failNext("search", new ApolloError("Apollo rejected the API key", "NOT_AUTHORIZED", 401));
    expect(await execute(run.id)).toMatchObject({ status: "FAILED", stopReason: "ERROR" });
  });

  it("pauses a queued run at once and stops a paused one, keeping its results", async () => {
    const { actor, run } = await newRun();
    expect(await pauseRun(getDb(), actor, run.id)).toMatchObject({ status: "PAUSED" });
    expect(await execute(run.id)).toBeNull(); // a paused run is not picked up
    expect(await stopRun(getDb(), actor, run.id)).toMatchObject({ status: "STOPPED", stopReason: "STOPPED" });
    await expect(resumeRun(getDb(), actor, run.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("honours a stop requested while the run is running", async () => {
    const { actor, run } = await newRun(zoho, { maxResults: 50 });
    await getDb()
      .update(companySearchRuns)
      .set({ status: "RUNNING" })
      .where(eq(companySearchRuns.id, run.id));
    await stopRun(getDb(), actor, run.id);
    expect(await execute(run.id)).toMatchObject({ status: "STOPPED", relevantCount: 0 });
    expect(apollo.calls).toHaveLength(0);
  });

  it("allows one active run per search and returns the same run for a repeated key", async () => {
    const { actor } = await operator();
    const search = await createSearch(getDb(), actor, zoho);
    const key = randomUUID();
    const a = await startRun(getDb(), actor, search.id, { idempotencyKey: key });
    const b = await startRun(getDb(), actor, search.id, { idempotencyKey: key });
    expect(b).toMatchObject({ created: false, run: { id: a.run.id } });
    await expect(startRun(getDb(), actor, search.id, { idempotencyKey: randomUUID() })).rejects.toMatchObject(
      {
        code: "RUN_ALREADY_ACTIVE",
      },
    );
  });

  it("recovers runs whose lease expired (restart or sleep) without anyone pressing Resume", async () => {
    const { run } = await newRun();
    await getDb()
      .update(companySearchRuns)
      .set({ status: "RUNNING", leaseOwner: "dead-process", leaseExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(companySearchRuns.id, run.id));
    const recovered: string[] = [];
    expect(await recoverCompanySearchRuns(getDb(), (id) => recovered.push(id))).toBeGreaterThanOrEqual(1);
    expect(recovered).toContain(run.id);
    expect(await execute(run.id)).toMatchObject({ status: "COMPLETED" }); // the expired lease is taken over
  });
});

describe("company search API", () => {
  it("creates a search, rejects invalid criteria, and starts a run idempotently", async () => {
    const { user } = await operator();
    const created = await call(createSearchRoute, { method: "POST", user, body: zoho });
    expect(created.status).toBe(201);
    const searchId = created.json.data.id as string;
    expect(created.json.data.defaultMaxCredits).toBe(21); // suggested cap for 10 results

    const invalid = await call(createSearchRoute, {
      method: "POST",
      user,
      body: { name: "Too broad", criteria: { apollo: { locations: ["india"] }, relevance: {} } },
    });
    expect(invalid.status).toBe(400);

    const noKey = await call(startRunRoute, { method: "POST", user, params: { id: searchId }, body: {} });
    expect(noKey.json.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    const key = randomUUID();
    const start = () =>
      call(startRunRoute, {
        method: "POST",
        user,
        params: { id: searchId },
        body: { maxResults: 5 },
        headers: { "idempotency-key": key },
      });
    const first = await start();
    const again = await start();
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.json.data.id).toBe(first.json.data.id);
    expect(first.json.data).toMatchObject({ maxResults: 5, maxCredits: 11, creditsUsed: 0 });
    expect(first.json.data.leaseOwner).toBeUndefined(); // internals are not exposed

    await runCompanySearch(getDb(), providers, first.json.data.id);
    const progress = await call(runRoute, { user, params: { id: first.json.data.id } });
    expect(progress.json.data).toMatchObject({
      status: "COMPLETED",
      relevantCount: 5,
      searchName: "Zoho consulting",
    });
    const results = await call(resultsRoute, {
      user,
      params: { id: first.json.data.id },
      path: "/api/test?status=RELEVANT&pageSize=2",
    });
    expect(results.json.data).toMatchObject({ total: 5, pageSize: 2 });
    expect(results.json.data.items).toHaveLength(2);
    expect(results.json.data.items[0]).not.toHaveProperty("rawEnrichment");
  });

  it("exports the run's actual relevant companies to Excel and records the export", async () => {
    const { user } = await operator();
    const actor = { id: user.id, role: user.role };
    const search = await createSearch(getDb(), actor, zoho);
    const { run } = await startRun(getDb(), actor, search.id, {
      idempotencyKey: randomUUID(),
      maxResults: 4,
    });
    await runCompanySearch(getDb(), providers, run.id);

    const req = new NextRequest(
      new URL(`/api/company-search-runs/${run.id}/export.xlsx?irrelevant=1`, BASE_URL),
      {
        headers: { cookie: user.cookie },
      },
    );
    const res = await exportRoute(req, { params: Promise.resolve({ id: run.id }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    expect(res.headers.get("content-disposition")).toMatch(
      /companies-zoho-consulting-\d{4}-\d{2}-\d{2}\.xlsx/,
    );
    expect(res.headers.get("x-export-rows")).toBe("4");

    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await res.arrayBuffer());
    const sheet = book.getWorksheet("Companies")!;
    expect(sheet.rowCount).toBe(5); // header + 4 companies
    const stored = await listResults(getDb(), actor, run.id, { status: "RELEVANT" });
    expect(sheet.getCell("A2").value).toBe(stored.items[0]!.name);
    expect(book.getWorksheet("Not relevant")).toBeDefined();

    const exports = await getDb().select().from(companyExports).where(eq(companyExports.runId, run.id));
    expect(exports).toHaveLength(1);
    expect(exports[0]).toMatchObject({ rowCount: 4, userId: user.id });
  });

  it("refuses viewers", async () => {
    const viewer = await createUser("VIEWER");
    expect((await call(createSearchRoute, { method: "POST", user: viewer, body: zoho })).status).toBe(403);
    expect((await call(listSearchesRoute, { user: viewer })).status).toBe(403);
  });
});

describe("test filters and Apollo usage", () => {
  it("reports Apollo's match count for unsaved filters and records the 1-credit call", async () => {
    const { actor } = await operator();
    const result = await previewSearch(getDb(), actor, providers, { criteria: zoho.criteria });
    expect(result.totalEntries).toBeGreaterThan(0);
    expect(result.sample.length).toBeGreaterThan(0);
    expect(result).toMatchObject({ hints: [], creditsUsed: 1 });
    const ledger = await getDb().select().from(apolloCalls).where(isNull(apolloCalls.runId));
    expect(ledger.some((c) => c.credits === 1 && c.endpoint === "/mixed_companies/search")).toBe(true);
  });

  it("explains a zero-result filter set instead of only saying zero", async () => {
    const { actor } = await operator();
    providers = { ...getProviders(), companies: new FakeApollo([]) };
    const result = await previewSearch(getDb(), actor, providers, {
      criteria: {
        ...zoho.criteria,
        apollo: { ...zoho.criteria.apollo, industries: ["paint manufacturing"] },
      },
    });
    expect(result.totalEntries).toBe(0);
    expect(result.hints.join(" ")).toContain("paint manufacturing");
  });

  it("shows each user the Apollo spend of their own searches; admins also see filter tests", async () => {
    const { actor: owner, run } = await newRun(zoho, { maxResults: 3 });
    await execute(run.id);
    const mine = await getApolloUsage(getDb(), owner, "30");
    expect(mine.totals.credits).toBe(apollo.credits);
    expect(mine.bySearch[0]).toMatchObject({ name: "Zoho consulting", runs: 1 });

    const { actor: stranger } = await operator();
    expect((await getApolloUsage(getDb(), stranger, "30")).totals.calls).toBe(0);

    const admin = await createUser("ADMIN");
    await previewSearch(getDb(), { id: admin.id, role: admin.role }, providers, { criteria: zoho.criteria });
    const all = await getApolloUsage(getDb(), { id: admin.id, role: admin.role }, "30");
    expect(all.bySearch.some((s) => s.searchId === null)).toBe(true); // filter tests belong to no search

    const viewer = await createUser("VIEWER");
    await expect(getApolloUsage(getDb(), { id: viewer.id, role: viewer.role }, "30")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("reads the live credit balance and rate limits, and explains when the key cannot", async () => {
    const live = await getLiveApolloUsage(providers);
    expect(live).toMatchObject({ available: true, message: null });
    expect(live.credits!.credits.lead_credit!.limit).toBe(1000);
    expect(Object.keys(live.rateLimits!)).toContain("api/v1/mixed_companies/search");

    apollo.usageUnavailable = true;
    const blocked = await getLiveApolloUsage(providers);
    expect(blocked.available).toBe(false);
    expect(blocked.message).toContain("usage endpoints in its scope");
  });
});

describe("access", () => {
  it("hides other users' searches and runs, and refuses viewers", async () => {
    const { run } = await newRun();
    const { actor: stranger } = await operator();
    await expect(getRun(getDb(), stranger, run.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const viewer = await createUser("VIEWER");
    await expect(createSearch(getDb(), { id: viewer.id, role: viewer.role }, zoho)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const results = await getDb()
      .select()
      .from(companySearchResults)
      .where(eq(companySearchResults.runId, run.id));
    expect(results).toHaveLength(0);
  });
});
