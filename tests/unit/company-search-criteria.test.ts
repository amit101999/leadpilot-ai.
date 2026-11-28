import { describe, expect, it } from "vitest";
import { toApolloSearchParams } from "@/modules/company-search/apollo-params";
import {
  companySearchCriteriaSchema,
  runLimitsSchema,
  suggestedCreditCap,
  type CompanySearchCriteriaInput,
} from "@/modules/company-search/criteria-schema";
import { evaluateRelevance, type RelevanceInput } from "@/modules/company-search/relevance";

const zohoSearch: CompanySearchCriteriaInput = {
  apollo: {
    keywordTags: ["Zoho", "zoho consulting", "zoho"],
    locations: ["India"],
    employeeRanges: [{ min: 11, max: 200 }],
  },
  relevance: { mustMatch: ["zoho", "zoho crm", "zoho creator"], minMatches: 1, exclude: ["staffing"] },
};

describe("company search criteria", () => {
  it("normalises keyword tags and locations to Apollo's lowercase form without duplicates", () => {
    const c = companySearchCriteriaSchema.parse(zohoSearch);
    expect(c.apollo.keywordTags).toEqual(["zoho", "zoho consulting"]);
    expect(c.apollo.locations).toEqual(["india"]);
  });

  it("refuses a search with nothing to narrow it (it would page through Apollo's whole database)", () => {
    const result = companySearchCriteriaSchema.safeParse({ apollo: { locations: ["india"] }, relevance: {} });
    expect(result.success).toBe(false);
  });

  it("requires an ideal-company description when the AI check is on, and rejects unknown AI settings", () => {
    const on = (ai: Record<string, unknown>) =>
      companySearchCriteriaSchema.safeParse({ ...zohoSearch, relevance: { ...zohoSearch.relevance, ai } });
    expect(on({ enabled: true, idealCompany: "" }).success).toBe(false);
    expect(on({ enabled: true, idealCompany: "Certified Zoho partners implementing CRM" }).success).toBe(
      true,
    );
    expect(on({ enabled: true, idealCompany: "Certified Zoho partners", model: "x" }).success).toBe(false);
    expect(companySearchCriteriaSchema.parse(zohoSearch).relevance.ai.enabled).toBe(false); // off by default
  });

  it("rejects an employee range whose maximum is below its minimum", () => {
    const result = companySearchCriteriaSchema.safeParse({
      ...zohoSearch,
      apollo: { ...zohoSearch.apollo, employeeRanges: [{ min: 50, max: 10 }] },
    });
    expect(result.success).toBe(false);
  });
});

describe("run limits and credit estimate", () => {
  it("suggests search pages plus enrichment for twice the requested count", () => {
    expect(suggestedCreditCap(50)).toBe(1 + 100); // 100 candidates: 1 page + 100 enrichments
    expect(suggestedCreditCap(100)).toBe(2 + 200);
  });

  it("refuses a credit cap too low to search and enrich anything", () => {
    expect(runLimitsSchema.safeParse({ maxResults: 50, maxCredits: 1 }).success).toBe(false);
    expect(runLimitsSchema.safeParse({ maxResults: 50, maxCredits: 2 }).success).toBe(true);
    expect(runLimitsSchema.safeParse({ maxResults: 1001, maxCredits: 5000 }).success).toBe(false);
  });
});

describe("toApolloSearchParams", () => {
  it("maps every filter to Apollo's documented parameter names", () => {
    const c = companySearchCriteriaSchema.parse({
      apollo: {
        keywordTags: ["erp consulting"],
        excludeKeywordTags: ["staffing"],
        nameContains: "solutions",
        industries: ["Information Technology & Services"],
        locations: ["india"],
        excludeLocations: ["pakistan"],
        employeeRanges: [
          { min: 1, max: 10 },
          { min: 11, max: 50 },
        ],
        revenueMin: 100000,
        revenueMax: 5000000,
        technologies: ["zoho_crm"],
        naicsCodes: ["5415"],
        sicCodes: ["7372"],
      },
      relevance: {},
    });
    expect(toApolloSearchParams(c, ["done.example", "done.example"])).toEqual({
      q_organization_keyword_tags: ["erp consulting"],
      q_not_organization_keyword_tags: ["staffing"],
      q_organization_name: "solutions",
      organization_industries: ["information technology & services"],
      organization_locations: ["india"],
      organization_not_locations: ["pakistan"],
      organization_num_employees_ranges: ["1,10", "11,50"],
      revenue_range: { min: 100000, max: 5000000 },
      currently_using_any_of_technology_uids: ["zoho_crm"],
      organization_naics_codes: ["5415"],
      organization_sic_codes: ["7372"],
      not_organization_websites_list: ["done.example"],
    });
  });

  it("uses plain JSON names, never the query-string [] form Apollo ignores in a body", () => {
    const c = companySearchCriteriaSchema.parse({
      apollo: { keywordTags: ["zoho"], revenueMin: 5 },
      relevance: {},
    });
    const params = toApolloSearchParams(c, ["a.example"]);
    expect(Object.keys(params).some((k) => k.includes("["))).toBe(false);
    expect(params.revenue_range).toEqual({ min: 5 });
  });

  it("leaves out filters that are not set", () => {
    const c = companySearchCriteriaSchema.parse({ apollo: { keywordTags: ["zoho"] }, relevance: {} });
    expect(toApolloSearchParams(c)).toEqual({ q_organization_keyword_tags: ["zoho"] });
  });
});

describe("evaluateRelevance", () => {
  const rules = companySearchCriteriaSchema.parse(zohoSearch).relevance;
  const company = (over: Partial<RelevanceInput>): RelevanceInput => ({
    name: null,
    shortDescription: null,
    seoDescription: null,
    industry: null,
    keywords: [],
    technologies: [],
    ...over,
  });

  it("accepts a company that really offers Zoho services", () => {
    const verdict = evaluateRelevance(
      company({
        name: "Cloud Partners",
        shortDescription: "Certified Zoho CRM and Zoho Creator implementation.",
      }),
      rules,
    );
    expect(verdict.relevant).toBe(true);
    expect(verdict.matchedKeywords).toEqual(["zoho", "zoho crm", "zoho creator"]);
  });

  it("does not treat a generic IT company as a Zoho consultancy because of its industry", () => {
    const verdict = evaluateRelevance(
      company({
        name: "Acme IT",
        industry: "information technology & services",
        shortDescription: "Custom software development and IT outsourcing.",
        keywords: ["software development", "it services"],
      }),
      rules,
    );
    expect(verdict.relevant).toBe(false);
    expect(verdict.reasons[0]).toContain("Mentions none of");
  });

  it("matches whole words only, and finds terms in keywords and technologies", () => {
    expect(evaluateRelevance(company({ shortDescription: "We build zohoish widgets" }), rules).relevant).toBe(
      false,
    );
    expect(evaluateRelevance(company({ technologies: ["Zoho CRM"] }), rules).relevant).toBe(true);
  });

  it("rejects a company that mentions an excluded term", () => {
    const verdict = evaluateRelevance(
      company({ shortDescription: "Zoho staffing and recruitment agency" }),
      rules,
    );
    expect(verdict).toMatchObject({ relevant: false, excludedBy: ["staffing"] });
  });

  it("requires the configured number of different terms", () => {
    const strict = { ...rules, minMatches: 2 };
    expect(evaluateRelevance(company({ shortDescription: "Zoho partner" }), strict).relevant).toBe(false);
    expect(
      evaluateRelevance(company({ shortDescription: "Zoho partner for Zoho CRM" }), strict).relevant,
    ).toBe(true);
  });

  it("lets the Apollo filters decide when no must-match terms are set", () => {
    const open = { ...rules, mustMatch: [], exclude: [] };
    expect(evaluateRelevance(company({ name: "Anything" }), open).relevant).toBe(true);
  });
});
