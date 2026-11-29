import type { ApolloPersonCandidate, ApolloRevealedPerson } from "./people";

/**
 * Apollo.io data as LeadPilot uses it. Field names follow Apollo's documented responses
 * (https://docs.apollo.io/reference/organization-search, .../bulk-organization-enrichment); every field is
 * optional there, so the parsers below never assume one is present.
 */

/** A company as the (cheap) organization search returns it. */
export interface ApolloOrganization {
  apolloId: string;
  name: string | null;
  websiteUrl: string | null;
  primaryDomain: string | null;
  linkedinUrl: string | null;
  phone: string | null;
  foundedYear: number | null;
  naicsCodes: string[];
  sicCodes: string[];
  raw: Record<string, unknown>;
}

/** The same company after enrichment (1 credit), with descriptions, industry, size and location. */
export interface ApolloEnrichedOrganization extends ApolloOrganization {
  shortDescription: string | null;
  seoDescription: string | null;
  industry: string | null;
  keywords: string[];
  estimatedEmployees: number | null;
  /** Only when Apollo has it; not part of every enrichment response. */
  annualRevenue: number | null;
  technologies: string[];
  city: string | null;
  state: string | null;
  country: string | null;
}

export interface ApolloSearchPage {
  organizations: ApolloOrganization[];
  page: number;
  totalEntries: number;
  totalPages: number;
}

/** Remaining requests Apollo reported for the endpoint just called (null when it reported none). */
export interface ApolloRateInfo {
  minuteLeft: number | null;
  hourLeft: number | null;
  dayLeft: number | null;
}

export interface ApolloCallMeta {
  endpoint: string;
  httpStatus: number;
  latencyMs: number;
  attempts: number;
  rate: ApolloRateInfo;
}

/** Body fields for POST /mixed_companies/search, already mapped from LeadPilot criteria. */
export type ApolloSearchParams = Record<string, string | number | string[] | Record<string, number>>;

export type ApolloErrorKind =
  "NOT_CONFIGURED" | "NOT_AUTHORIZED" | "RATE_LIMIT" | "TIMEOUT" | "INVALID_REQUEST" | "PROVIDER";

export class ApolloError extends Error {
  constructor(
    message: string,
    readonly kind: ApolloErrorKind,
    readonly httpStatus: number | null = null,
  ) {
    super(message);
    this.name = "ApolloError";
  }
}

export interface ApolloConnection {
  state: "CONNECTED" | "NOT_CONFIGURED" | "NOT_AUTHORIZED" | "UNAVAILABLE" | "MOCK";
  message: string;
}

/** One allowance from Apollo's usage endpoints. `consumed` can exceed `limit` on some plans. */
export interface ApolloAllowance {
  limit: number;
  consumed: number;
  leftOver: number;
}

/** Team credit balance for the current billing cycle (POST /usage_stats/credit_usage_stats, free). */
export interface ApolloCreditUsage {
  /** Keyed by Apollo credit type, e.g. lead_credit (which also funds API search and enrichment). */
  credits: Record<string, ApolloAllowance>;
  cycleStart: string | null;
  cycleEnd: string | null;
}

/** Per-endpoint rate limits (POST /usage_stats/api_usage_stats, free), keyed by path like "api/v1/mixed_companies/search". */
export type ApolloRateLimits = Record<
  string,
  { minute?: ApolloAllowance; hour?: ApolloAllowance; day?: ApolloAllowance }
>;

/** The company data source behind an interface, so tests use a fake and the app the real API. */
export interface CompanyDataProvider {
  readonly id: string;
  readonly isMock: boolean;
  checkConfiguration(): { configured: boolean; message: string };
  /** Free credential check (no credits). */
  checkConnection(): Promise<ApolloConnection>;
  /** One search page: 1 credit whatever its size, so callers ask for 100 per page. */
  searchCompanies(
    params: ApolloSearchParams,
    page: number,
    perPage: number,
  ): Promise<{ result: ApolloSearchPage; meta: ApolloCallMeta }>;
  /** Up to 10 domains per call, 1 credit per company Apollo matches. */
  bulkEnrich(domains: string[]): Promise<{ result: ApolloEnrichedOrganization[]; meta: ApolloCallMeta }>;
  /** Free. May need a key whose scope includes the usage endpoints (or a master key). */
  getCreditUsage(): Promise<ApolloCreditUsage>;
  /** Free. `endpoints` are paths such as "api/v1/mixed_companies/search". */
  getRateLimits(endpoints: string[]): Promise<ApolloRateLimits>;
  /** Free people search at one company. Returns masked names, titles and email/phone availability only. */
  searchPeople(
    params: Record<string, string | number | boolean | string[]>,
    perPage: number,
  ): Promise<{ result: { people: ApolloPersonCandidate[]; totalEntries: number }; meta: ApolloCallMeta }>;
  /** Reveals up to 10 people by Apollo id: full name, work email, LinkedIn. 1 credit per matched person. */
  revealPeople(personIds: string[]): Promise<{
    result: { people: ApolloRevealedPerson[]; creditsConsumed: number | null };
    meta: ApolloCallMeta;
  }>;
}

/** The Apollo endpoints LeadPilot calls, as the usage endpoints name them. */
export const APOLLO_TRACKED_ENDPOINTS = [
  "api/v1/mixed_companies/search",
  "api/v1/organizations/bulk_enrich",
] as const;

export const APOLLO_SEARCH_MAX_PER_PAGE = 100;
export const APOLLO_SEARCH_MAX_PAGES = 500;
export const APOLLO_ENRICH_BATCH = 10;
