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
}

export const APOLLO_SEARCH_MAX_PER_PAGE = 100;
export const APOLLO_SEARCH_MAX_PAGES = 500;
export const APOLLO_ENRICH_BATCH = 10;
