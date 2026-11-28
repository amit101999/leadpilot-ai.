import { describe, expect, it } from "vitest";
import { parseCreditUsage, parseRateLimits } from "@/modules/apollo/parse";
import { usageWarnings, type LiveApolloUsage } from "@/modules/apollo-usage/service";
import { unknownIndustries } from "@/modules/company-search/apollo-industries";
import { companySearchCriteriaSchema } from "@/modules/company-search/criteria-schema";
import { zeroResultHints } from "@/modules/company-search/diagnostics";

describe("Apollo usage parsing", () => {
  it("reads the credit balance per type and the billing cycle", () => {
    const usage = parseCreditUsage({
      credit_usage_stats: {
        lead_credit: { limit: 2550, consumed: 364, left_over: 2186 },
        dialer: { limit: 0, consumed: 0, left_over: 0 },
        broken: { limit: "x" },
      },
      current_credit_cycle: {
        start_date: "2026-11-12T09:26:12.000+00:00",
        end_date: "2026-12-12T09:26:13.000+00:00",
      },
    });
    expect(usage.credits.lead_credit).toEqual({ limit: 2550, consumed: 364, leftOver: 2186 });
    expect(usage.credits.broken).toBeUndefined();
    expect(usage.cycleEnd).toBe("2026-12-12T09:26:13.000+00:00");
  });

  it("turns Apollo's array-style endpoint keys into plain paths", () => {
    const limits = parseRateLimits({
      '["api/v1/mixed_companies", "search"]': {
        day: { limit: 50000, consumed: 13, left_over: 49987 },
        minute: { limit: 200, consumed: 0, left_over: 200 },
      },
      '["api/v1/organizations", "bulk_enrich"]': { minute: { limit: 1000, consumed: 0, left_over: 1000 } },
    });
    expect(Object.keys(limits)).toEqual([
      "api/v1/mixed_companies/search",
      "api/v1/organizations/bulk_enrich",
    ]);
    expect(limits["api/v1/mixed_companies/search"]!.day).toEqual({
      limit: 50000,
      consumed: 13,
      leftOver: 49987,
    });
    expect(limits["api/v1/organizations/bulk_enrich"]!.hour).toBeUndefined();
  });
});

describe("usage warnings", () => {
  const live = (
    lead: { limit: number; consumed: number; leftOver: number },
    dayLeft = 40000,
  ): LiveApolloUsage => ({
    available: true,
    message: null,
    credits: { credits: { lead_credit: lead }, cycleStart: null, cycleEnd: null },
    rateLimits: {
      "api/v1/mixed_companies/search": {
        day: { limit: 50000, consumed: 50000 - dayLeft, leftOver: dayLeft },
      },
    },
  });

  it("stays quiet with plenty left", () => {
    expect(usageWarnings(live({ limit: 2550, consumed: 364, leftOver: 2186 }))).toEqual([]);
  });

  it("warns under 10% of credits and alerts at zero", () => {
    expect(usageWarnings(live({ limit: 1000, consumed: 950, leftOver: 50 }))[0]).toMatchObject({
      level: "warning",
    });
    expect(usageWarnings(live({ limit: 1000, consumed: 1000, leftOver: 0 }))[0]).toMatchObject({
      level: "danger",
    });
  });

  it("warns when a rate-limit window is nearly used up", () => {
    const warnings = usageWarnings(live({ limit: 2550, consumed: 0, leftOver: 2550 }, 1000));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toContain("Company search: 1000 of 50000 requests left this day");
  });
});

describe("zero-result diagnostics", () => {
  // The real search that returned 0 companies on 2026-11-28.
  const theZohoSearch = companySearchCriteriaSchema.parse({
    apollo: {
      keywordTags: ["zoho", "zoho india", "crm", "zoho books", "erp"],
      locations: ["india", "hydrabad", "banglore", "dubai"],
      industries: ["manufacturing", "paint manufacturing", "paint production"],
      employeeRanges: [{ min: 11, max: 50 }],
    },
    relevance: {},
  });

  it("names the industry values Apollo does not know, and the mixed-goal mistake", () => {
    const hints = zeroResultHints(theZohoSearch);
    expect(hints[0]).toContain("manufacturing, paint manufacturing, paint production");
    expect(hints[0]).toContain('"chemicals"');
    expect(hints.join(" ")).toContain("keyword tags + industries + locations + company size");
    expect(hints.join(" ")).toContain("Keyword tags describe the company itself");
  });

  it("knows Apollo's industry names, case-insensitively", () => {
    expect(unknownIndustries(["Chemicals", "information technology & services", "paint production"])).toEqual(
      ["paint production"],
    );
  });
});
