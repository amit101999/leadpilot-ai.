import type {
  ApolloAllowance,
  ApolloCreditUsage,
  ApolloEnrichedOrganization,
  ApolloOrganization,
  ApolloRateLimits,
  ApolloSearchPage,
} from "./types";

/**
 * Lenient readers for Apollo JSON. Apollo omits or nulls fields freely, so every reader returns null or []
 * instead of throwing; only an object without an id is dropped.
 */
type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function str(v: unknown, max = 5000): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t.slice(0, max);
}

function int(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function strings(v: unknown, max = 200): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const item of v) {
    const s = str(isObject(item) ? (item.name ?? item.uid) : item, 200);
    if (s) out.add(s);
    if (out.size >= max) break;
  }
  return [...out];
}

/** "www.Example.com/" or "https://example.com/path" → "example.com". */
export function normalizeDomain(value: unknown): string | null {
  const s = str(value, 500);
  if (!s) return null;
  const host = s
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return host && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : null;
}

export function parseOrganization(value: unknown): ApolloOrganization | null {
  if (!isObject(value)) return null;
  // Saved accounts carry their own `id` and the Apollo company id in `organization_id`; net-new organizations
  // have only `id`. The company id is what de-duplicates across searches.
  const apolloId = str(value.organization_id ?? value.id, 100);
  if (!apolloId) return null;
  return {
    apolloId,
    name: str(value.name, 300),
    websiteUrl: str(value.website_url, 500),
    primaryDomain: normalizeDomain(value.primary_domain) ?? normalizeDomain(value.website_url),
    linkedinUrl: str(value.linkedin_url, 500),
    phone:
      str(value.phone, 50) ?? (isObject(value.primary_phone) ? str(value.primary_phone.number, 50) : null),
    foundedYear: int(value.founded_year),
    naicsCodes: strings(value.naics_codes, 20),
    sicCodes: strings(value.sic_codes, 20),
    raw: value,
  };
}

export function parseEnrichedOrganization(value: unknown): ApolloEnrichedOrganization | null {
  const base = parseOrganization(value);
  if (!base || !isObject(value)) return null;
  const technologies = strings(value.technology_names, 200);
  return {
    ...base,
    shortDescription: str(value.short_description),
    seoDescription: str(value.seo_description),
    industry: str(value.industry, 200),
    keywords: strings(value.keywords, 200),
    estimatedEmployees: int(value.estimated_num_employees),
    // Live enrichment returns revenue as `organization_revenue` (verified 2026-11-28); `annual_revenue` is a fallback.
    annualRevenue: int(value.organization_revenue) ?? int(value.annual_revenue),
    technologies: technologies.length > 0 ? technologies : strings(value.current_technologies, 200),
    city: str(value.city, 200),
    state: str(value.state, 200),
    country: str(value.country, 200),
  };
}

export function parseSearchPage(body: unknown): ApolloSearchPage {
  const json = isObject(body) ? body : {};
  const pagination = isObject(json.pagination) ? json.pagination : {};
  // Apollo returns companies already saved in the workspace under `accounts` and net-new ones under
  // `organizations` (verified live 2026-11-28); a page can hold either or both.
  const seen = new Set<string>();
  const organizations = [
    ...(Array.isArray(json.accounts) ? json.accounts : []),
    ...(Array.isArray(json.organizations) ? json.organizations : []),
  ]
    .map(parseOrganization)
    .filter(
      (o): o is ApolloOrganization => o !== null && !seen.has(o.apolloId) && Boolean(seen.add(o.apolloId)),
    );
  return {
    organizations,
    page: int(pagination.page) ?? 1,
    totalEntries: int(pagination.total_entries) ?? organizations.length,
    totalPages: int(pagination.total_pages) ?? 1,
  };
}

export function parseBulkEnrichment(body: unknown): ApolloEnrichedOrganization[] {
  const json = isObject(body) ? body : {};
  return (Array.isArray(json.organizations) ? json.organizations : [])
    .map(parseEnrichedOrganization)
    .filter((o): o is ApolloEnrichedOrganization => o !== null);
}

function allowance(value: unknown): ApolloAllowance | undefined {
  if (!isObject(value)) return undefined;
  const limit = typeof value.limit === "number" ? value.limit : null;
  const consumed = typeof value.consumed === "number" ? value.consumed : null;
  const leftOver = typeof value.left_over === "number" ? value.left_over : null;
  if (limit === null || consumed === null || leftOver === null) return undefined;
  return { limit, consumed, leftOver };
}

export function parseCreditUsage(body: unknown): ApolloCreditUsage {
  const json = isObject(body) ? body : {};
  const stats = isObject(json.credit_usage_stats) ? json.credit_usage_stats : {};
  const credits: Record<string, ApolloAllowance> = {};
  for (const [type, value] of Object.entries(stats)) {
    const a = allowance(value);
    if (a) credits[type] = a;
  }
  const cycle = isObject(json.current_credit_cycle) ? json.current_credit_cycle : {};
  return { credits, cycleStart: str(cycle.start_date, 40), cycleEnd: str(cycle.end_date, 40) };
}

/** Apollo keys rate limits as '["api/v1/mixed_companies", "search"]'; turned back into a plain path. */
export function parseRateLimits(body: unknown): ApolloRateLimits {
  const json = isObject(body) ? body : {};
  const out: ApolloRateLimits = {};
  for (const [key, value] of Object.entries(json)) {
    if (!isObject(value)) continue;
    let path = key;
    try {
      const parts = JSON.parse(key) as unknown;
      if (Array.isArray(parts) && parts.every((p) => typeof p === "string")) path = parts.join("/");
    } catch {
      // Not the array form: keep the key as it is.
    }
    out[path] = { minute: allowance(value.minute), hour: allowance(value.hour), day: allowance(value.day) };
  }
  return out;
}

/** Apollo's error text, preferring the stable `error_details` format. Never echoes request data. */
export function apolloErrorMessage(body: unknown): string | null {
  if (!isObject(body)) return null;
  if (isObject(body.error_details)) return str(body.error_details.message, 300);
  return str(body.error, 300) ?? str(body.message, 300);
}

/** Seconds to wait from a 429: the retry-after header, else error_details suggestions, else 60. */
export function retryAfterSeconds(header: string | null, body: unknown): number {
  const fromHeader = header ? Number(header) : NaN;
  if (Number.isFinite(fromHeader) && fromHeader >= 0) return fromHeader;
  if (isObject(body) && isObject(body.error_details) && Array.isArray(body.error_details.suggestions)) {
    for (const s of body.error_details.suggestions) {
      const n = isObject(s) ? int(s.retry_after_seconds) : null;
      if (n !== null) return n;
    }
  }
  return 60;
}
