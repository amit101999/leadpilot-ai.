import "dotenv/config";
import { describe, expect, it } from "vitest";
import { ApolloClient } from "@/modules/apollo/client";
import { toApolloSearchParams } from "@/modules/company-search/apollo-params";
import { companySearchCriteriaSchema } from "@/modules/company-search/criteria-schema";

/**
 * Opt-in checks against the real Apollo API with APOLLO_API_KEY from .env:
 *
 *   LIVE_TESTS=1 npx vitest run --project live tests/live/apollo.test.ts
 *
 * "connection" is free. "search and enrich" spends about 2 credits: one search page (per_page 1) and the
 * enrichment of one company. "contacts" spends 1 credit (one revealed person; the people search is free).
 */
const live = process.env.LIVE_TESTS === "1" && Boolean(process.env.APOLLO_API_KEY);
const apollo = new ApolloClient({ apiKey: process.env.APOLLO_API_KEY, timeoutMs: 30_000 });

describe.skipIf(!live)("Apollo (live)", () => {
  it("connection: accepts the key without spending credits", async () => {
    expect(await apollo.checkConnection()).toMatchObject({ state: "CONNECTED" });
  });

  it("search and enrich: one company page and one enrichment, with the fields LeadPilot uses", async () => {
    const criteria = companySearchCriteriaSchema.parse({
      apollo: { keywordTags: ["zoho"], locations: ["india"] },
      relevance: { mustMatch: ["zoho"] },
    });
    const { result, meta } = await apollo.searchCompanies(toApolloSearchParams(criteria), 1, 1);
    expect(meta.httpStatus).toBe(200);
    expect(result.totalEntries).toBeGreaterThan(0);
    // The filters were applied: an ignored filter returns Apollo's whole database (tens of millions).
    expect(result.totalEntries).toBeLessThan(100_000);
    const company = result.organizations[0]!;
    expect(company.apolloId).toBeTruthy();
    expect(company.primaryDomain).toBeTruthy();

    const enriched = await apollo.bulkEnrich([company.primaryDomain!]);
    expect(enriched.result).toHaveLength(1);
    const e = enriched.result[0]!;
    // Logged so a human can see which optional fields Apollo returns for this plan.
    console.warn(
      JSON.stringify(
        {
          rateLeft: enriched.meta.rate,
          fields: {
            shortDescription: Boolean(e.shortDescription),
            industry: Boolean(e.industry),
            keywords: e.keywords.length,
            estimatedEmployees: e.estimatedEmployees !== null,
            annualRevenue: e.annualRevenue !== null,
            technologies: e.technologies.length,
            city: Boolean(e.city),
            country: Boolean(e.country),
            linkedinUrl: Boolean(e.linkedinUrl),
          },
        },
        null,
        2,
      ),
    );
    expect(e.name).toBeTruthy();
  });

  it("contacts: free people search at one company, then reveal one person (1 credit)", async () => {
    const search = await apollo.searchPeople(
      {
        q_organization_domains_list: ["zoho.com"],
        person_seniorities: ["founder", "c_suite", "director"],
      },
      3,
    );
    expect(search.meta.httpStatus).toBe(200);
    expect(search.result.people.length).toBeGreaterThan(0);
    const candidate = search.result.people.find((p) => p.hasEmail) ?? search.result.people[0]!;
    expect(candidate.apolloPersonId).toBeTruthy();
    expect(candidate.lastNameObfuscated ?? "").not.toBe("");

    const reveal = await apollo.revealPeople([candidate.apolloPersonId]);
    expect(reveal.result.people).toHaveLength(1);
    const person = reveal.result.people[0]!;
    console.warn("Revealed fields present:", {
      lastName: Boolean(person.lastName),
      email: Boolean(person.email),
      emailStatus: person.emailStatus,
      linkedin: Boolean(person.linkedinUrl),
      title: person.title,
      creditsConsumed: reveal.result.creditsConsumed,
    });
    expect(person.apolloPersonId).toBe(candidate.apolloPersonId);
    expect(reveal.result.creditsConsumed).toBeLessThanOrEqual(1);
  });
});
