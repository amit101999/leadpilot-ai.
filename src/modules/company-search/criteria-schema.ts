import { z } from "zod";
import { APOLLO_SENIORITIES } from "@/modules/apollo/people";

/** Decision-makers by default: the people who usually choose a vendor. */
export const DEFAULT_SENIORITIES = ["owner", "founder", "c_suite", "director"] as const;

/**
 * What a company search looks for. Everything is user data stored on the search (company_searches.criteria) and
 * frozen into each run, so new categories ("Zoho consulting", "ERP implementation", ...) need no code change.
 *
 * `apollo` narrows Apollo's own search (cheap: 1 credit per 100 results). `relevance` is checked on the enriched
 * description, keywords and technologies, so "an IT company" is not assumed to be "a Zoho consultancy".
 */
const term = z.string().trim().min(1).max(100);
const termList = (max: number) =>
  z
    .array(term)
    .max(max)
    .default([])
    .transform((items) => [...new Set(items)]);
const lowerList = (max: number) =>
  termList(max).transform((items) => [...new Set(items.map((i) => i.toLowerCase()))]);

export const employeeRangeSchema = z
  .object({ min: z.number().int().min(1).max(10_000_000), max: z.number().int().min(1).max(10_000_000) })
  .refine((r) => r.max >= r.min, { message: "The maximum must be at least the minimum" });

export const companySearchCriteriaSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    apollo: z.object({
      /** Apollo keyword tags (any of them). The main lever: "zoho", "erp consulting", "web development". */
      keywordTags: lowerList(50),
      excludeKeywordTags: lowerList(150),
      nameContains: z
        .string()
        .trim()
        .max(100)
        .nullable()
        .default(null)
        .transform((v) => (v ? v : null)),
      /** Exact Apollo industry names, lowercase, e.g. "information technology & services". */
      industries: lowerList(50),
      /** HQ locations: countries, US states, cities or postal codes, e.g. "india", "texas", "london". */
      locations: lowerList(50),
      excludeLocations: lowerList(50),
      employeeRanges: z.array(employeeRangeSchema).max(10).default([]),
      revenueMin: z.number().int().min(0).nullable().default(null),
      revenueMax: z.number().int().min(0).nullable().default(null),
      /** Apollo technology ids, e.g. "zoho_crm", "salesforce". */
      technologies: lowerList(50),
      naicsCodes: termList(50),
      sicCodes: termList(50),
    }),
    /**
     * Who to look for at each relevant company (Apollo people search, free). Revealing their work email costs
     * 1 credit per person and is a separate, explicit step.
     */
    contacts: z
      .object({
        /** Job titles, e.g. "ceo", "founder", "it head". With similarTitles, close variants match too. */
        titles: lowerList(50),
        seniorities: z
          .array(z.enum(APOLLO_SENIORITIES))
          .max(APOLLO_SENIORITIES.length)
          .default([...DEFAULT_SENIORITIES]),
        similarTitles: z.boolean().default(true),
        perCompany: z.number().int().min(1).max(5).default(2),
      })
      .strict()
      .default({ titles: [], seniorities: [...DEFAULT_SENIORITIES], similarTitles: true, perCompany: 2 }),
    relevance: z
      .object({
        /** Terms checked with whole-word matching in name, descriptions, keywords and technologies. */
        mustMatch: termList(50),
        /** How many different mustMatch terms a company needs (capped at the number of terms). */
        minMatches: z.number().int().min(0).max(50).default(1),
        /** Any of these in the same text makes the company irrelevant (e.g. "staffing", "recruitment"). */
        exclude: termList(100),
        /**
         * Optional AI check, off by default. It runs only for companies that already passed the keyword check,
         * so it never pays for obvious misses; its cost appears on the AI Usage page.
         */
        ai: z
          .object({
            enabled: z.boolean().default(false),
            /** Plain-language description of a good match, e.g. "Certified Zoho partners that implement CRM". */
            idealCompany: z.string().trim().max(2000).default(""),
          })
          .strict()
          .default({ enabled: false, idealCompany: "" }),
      })
      .strict(),
  })
  .superRefine((c, ctx) => {
    const a = c.apollo;
    const narrowed =
      a.keywordTags.length > 0 ||
      a.nameContains !== null ||
      a.industries.length > 0 ||
      a.technologies.length > 0 ||
      a.naicsCodes.length > 0 ||
      a.sicCodes.length > 0;
    if (!narrowed) {
      ctx.addIssue({
        code: "custom",
        path: ["apollo", "keywordTags"],
        message:
          "Add at least one keyword tag, name, industry, technology or industry code to narrow the search",
      });
    }
    if (a.revenueMin !== null && a.revenueMax !== null && a.revenueMax < a.revenueMin) {
      ctx.addIssue({
        code: "custom",
        path: ["apollo", "revenueMax"],
        message: "Must be at least the minimum",
      });
    }
    if (c.relevance.ai.enabled && c.relevance.ai.idealCompany.length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["relevance", "ai", "idealCompany"],
        message: "Describe the ideal company (at least 10 characters) to use the AI check",
      });
    }
  });

export type CompanySearchCriteria = z.output<typeof companySearchCriteriaSchema>;
export type CompanySearchCriteriaInput = z.input<typeof companySearchCriteriaSchema>;

/** Run limits: how many relevant companies to collect, and the most credits a run may spend. */
export const MAX_RESULTS_LIMIT = 1000;
export const MAX_CREDITS_LIMIT = 5000;
export const runLimitsSchema = z
  .object({
    maxResults: z.number().int().min(1).max(MAX_RESULTS_LIMIT),
    maxCredits: z.number().int().min(1).max(MAX_CREDITS_LIMIT),
  })
  .refine((l) => l.maxCredits >= searchPagesFor(l.maxResults) + 1, {
    path: ["maxCredits"],
    message: "The credit cap is too low to search and enrich even one company",
  });
export type RunLimits = z.output<typeof runLimitsSchema>;

/** Search pages needed to see `candidates` companies at 100 per page. */
export function searchPagesFor(candidates: number): number {
  return Math.max(1, Math.ceil(candidates / 100));
}

/**
 * Suggested credit cap for N relevant companies: the search pages for 2N candidates plus enriching up to 2N of
 * them (some candidates will not be relevant). The run stops as soon as N are found, so it usually spends less.
 */
export function suggestedCreditCap(maxResults: number): number {
  const candidates = maxResults * 2;
  return Math.min(MAX_CREDITS_LIMIT, searchPagesFor(candidates) + candidates);
}
