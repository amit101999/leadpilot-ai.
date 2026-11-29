import { ApolloError, type ApolloCallMeta, type ApolloConnection } from "@/modules/apollo/types";
import type {
  ApolloCreditUsage,
  ApolloEnrichedOrganization,
  ApolloRateLimits,
  ApolloSearchParams,
  CompanyDataProvider,
} from "@/modules/apollo/types";

type FakeEndpoint = "search" | "enrich" | "people" | "reveal";

/** A company the fake knows about: what search returns, plus what enrichment adds. */
export interface FakeCompany {
  id: string;
  name: string;
  domain: string;
  description?: string;
  industry?: string;
  keywords?: string[];
  technologies?: string[];
  employees?: number;
  country?: string;
  city?: string;
}

/** Builds n companies; every third one is a generic IT firm without the topic in its text. */
export function fakeCompanies(n: number, topic = "zoho", prefix = "co"): FakeCompany[] {
  return Array.from({ length: n }, (_, i) => {
    const relevant = i % 3 !== 2;
    return {
      id: `${prefix}${i + 1}`,
      name: `${relevant ? "Topic" : "Generic"} Partners ${i + 1}`,
      domain: `${prefix}${i + 1}.example`,
      description: relevant
        ? `Certified ${topic} consulting and implementation partner.`
        : "Custom software development and IT outsourcing.",
      industry: "information technology & services",
      keywords: relevant ? [topic, `${topic} consulting`] : ["software development"],
      technologies: [],
      employees: 10 + i,
      country: "India",
      city: "Pune",
    };
  });
}

/**
 * Test double for Apollo with the real API's behaviour where it matters: keyword-tag filtering, the domain
 * exclusion list, pagination with a total, and credits (1 per search page, 1 per enriched company).
 * `failNext` scripts errors for the next calls to an endpoint.
 */
export class FakeApollo implements CompanyDataProvider {
  readonly id = "apollo";
  readonly isMock = true;
  readonly calls: { endpoint: string; page?: number; domains?: string[]; params?: ApolloSearchParams }[] = [];
  credits = 0;
  private failures: { endpoint: FakeEndpoint; error: ApolloError }[] = [];

  constructor(private readonly companies: FakeCompany[] = fakeCompanies(30)) {}

  failNext(endpoint: FakeEndpoint, error: ApolloError, times = 1): void {
    for (let i = 0; i < times; i++) this.failures.push({ endpoint, error });
  }

  checkConfiguration() {
    return { configured: true, message: "Fake Apollo (tests only)" };
  }

  async checkConnection(): Promise<ApolloConnection> {
    return { state: "MOCK", message: "Fake Apollo: no external calls are made" };
  }

  /** A fake 1,000-credit cycle; `consumed` follows what this fake has charged. */
  async getCreditUsage(): Promise<ApolloCreditUsage> {
    if (this.usageUnavailable)
      throw new ApolloError("Usage stats not in this key's scope", "NOT_AUTHORIZED", 403);
    return {
      credits: { lead_credit: { limit: 1000, consumed: this.credits, leftOver: 1000 - this.credits } },
      cycleStart: "2026-11-12T00:00:00.000Z",
      cycleEnd: "2026-12-12T00:00:00.000Z",
    };
  }

  async getRateLimits(endpoints: string[]): Promise<ApolloRateLimits> {
    if (this.usageUnavailable)
      throw new ApolloError("Usage stats not in this key's scope", "NOT_AUTHORIZED", 403);
    const window = (limit: number) => ({ limit, consumed: 0, leftOver: limit });
    return Object.fromEntries(
      endpoints.map((e) => [e, { minute: window(200), hour: window(6000), day: window(50000) }]),
    );
  }

  /** Three people per known company: a CEO and a director with emails, a manager without one. */
  private peopleOf(domain: string) {
    const slug = domain.split(".")[0]!;
    return [
      {
        id: `${slug}-p1`,
        first: "Asha",
        last: "Rao",
        title: "Chief Executive Officer",
        seniority: "c_suite",
        hasEmail: true,
        status: "verified",
      },
      {
        id: `${slug}-p2`,
        first: "Vikram",
        last: "Shah",
        title: "Director of Operations",
        seniority: "director",
        hasEmail: true,
        status: "likely to engage",
      },
      {
        id: `${slug}-p3`,
        first: "Meera",
        last: "Iyer",
        title: "Sales Manager",
        seniority: "manager",
        hasEmail: false,
        status: "unavailable",
      },
    ].map((p) => ({ ...p, domain }));
  }

  async searchPeople(params: Record<string, string | number | boolean | string[]>, perPage: number) {
    this.calls.push({ endpoint: "people-search", params: params as ApolloSearchParams });
    this.throwIfScripted("people");
    const domains = (params.q_organization_domains_list as string[] | undefined) ?? [];
    const seniorities = (params.person_seniorities as string[] | undefined) ?? [];
    const titles = ((params.person_titles as string[] | undefined) ?? []).map((t) => t.toLowerCase());
    const matching = domains
      .flatMap((d) => (this.companies.some((c) => c.domain === d) ? this.peopleOf(d) : []))
      .filter((p) => seniorities.length === 0 || seniorities.includes(p.seniority))
      .filter((p) => titles.length === 0 || titles.some((t) => p.title.toLowerCase().includes(t)));
    return {
      result: {
        people: matching.slice(0, perPage).map((p) => ({
          apolloPersonId: p.id,
          firstName: p.first,
          lastNameObfuscated: `${p.last[0]}***${p.last.at(-1)}`,
          title: p.title,
          hasEmail: p.hasEmail,
          hasDirectPhone: false,
          raw: { id: p.id },
        })),
        totalEntries: matching.length,
      },
      meta: this.meta("/mixed_people/api_search"),
    };
  }

  /** Charges 1 credit per matched person, like Apollo, and reports it as credits_consumed. */
  async revealPeople(personIds: string[]) {
    this.calls.push({ endpoint: "people-reveal", domains: personIds });
    this.throwIfScripted("reveal");
    const all = this.companies.flatMap((c) => this.peopleOf(c.domain));
    const found = all.filter((p) => personIds.includes(p.id));
    this.credits += found.length;
    return {
      result: {
        people: found.map((p) => ({
          apolloPersonId: p.id,
          firstName: p.first,
          lastName: p.last,
          title: p.title,
          seniority: p.seniority,
          departments: [],
          email: p.hasEmail ? `${p.first}.${p.last}@${p.domain}`.toLowerCase() : null,
          emailStatus: p.status,
          linkedinUrl: `http://www.linkedin.com/in/${p.id}`,
          city: "Pune",
          state: null,
          country: "India",
          organizationId: null,
          raw: { id: p.id },
        })),
        creditsConsumed: found.length,
      },
      meta: this.meta("/people/bulk_match"),
    };
  }

  /** Simulates a key whose scope lacks the usage endpoints. */
  usageUnavailable = false;

  async searchCompanies(params: ApolloSearchParams, page: number, perPage: number) {
    this.calls.push({ endpoint: "search", page, params });
    this.throwIfScripted("search");
    this.credits += 1;
    const tags = (params["q_organization_keyword_tags"] as string[] | undefined) ?? [];
    const excluded = new Set((params["not_organization_websites_list"] as string[] | undefined) ?? []);
    const matching = this.companies.filter(
      (c) =>
        !excluded.has(c.domain) &&
        (tags.length === 0 ||
          tags.some((t) =>
            `${c.name} ${c.description ?? ""} ${(c.keywords ?? []).join(" ")}`.toLowerCase().includes(t),
          ) ||
          // Apollo's tag search is broad: generic IT firms come back too and must be filtered by relevance.
          c.industry === "information technology & services"),
    );
    const size = Math.min(perPage, 100);
    const slice = matching.slice((page - 1) * size, page * size);
    return {
      result: {
        organizations: slice.map((c) => ({
          apolloId: c.id,
          name: c.name,
          websiteUrl: `http://www.${c.domain}`,
          primaryDomain: c.domain,
          linkedinUrl: `http://www.linkedin.com/company/${c.id}`,
          phone: null,
          foundedYear: 2015,
          naicsCodes: [],
          sicCodes: [],
          raw: { id: c.id, name: c.name, primary_domain: c.domain },
        })),
        page,
        totalEntries: matching.length,
        totalPages: Math.max(1, Math.ceil(matching.length / size)),
      },
      meta: this.meta("/mixed_companies/search"),
    };
  }

  async bulkEnrich(domains: string[]) {
    this.calls.push({ endpoint: "enrich", domains });
    this.throwIfScripted("enrich");
    const found = this.companies.filter((c) => domains.includes(c.domain));
    this.credits += found.length;
    const result: ApolloEnrichedOrganization[] = found.map((c) => ({
      apolloId: c.id,
      name: c.name,
      websiteUrl: `http://www.${c.domain}`,
      primaryDomain: c.domain,
      linkedinUrl: `http://www.linkedin.com/company/${c.id}`,
      phone: null,
      foundedYear: 2015,
      naicsCodes: [],
      sicCodes: [],
      raw: { id: c.id, short_description: c.description ?? null },
      shortDescription: c.description ?? null,
      seoDescription: null,
      industry: c.industry ?? null,
      keywords: c.keywords ?? [],
      estimatedEmployees: c.employees ?? null,
      annualRevenue: null,
      technologies: c.technologies ?? [],
      city: c.city ?? null,
      state: null,
      country: c.country ?? null,
    }));
    return { result, meta: this.meta("/organizations/bulk_enrich") };
  }

  private throwIfScripted(endpoint: FakeEndpoint): void {
    const index = this.failures.findIndex((f) => f.endpoint === endpoint);
    if (index >= 0) {
      const [failure] = this.failures.splice(index, 1);
      throw failure!.error;
    }
  }

  private meta(endpoint: string): ApolloCallMeta {
    return {
      endpoint,
      httpStatus: 200,
      latencyMs: 1,
      attempts: 1,
      rate: { minuteLeft: 100, hourLeft: 1000, dayLeft: 10000 },
    };
  }
}
