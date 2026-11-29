import {
  apolloErrorMessage,
  parseBulkEnrichment,
  parseCreditUsage,
  parseRateLimits,
  parseSearchPage,
  retryAfterSeconds,
} from "./parse";
import { parsePeopleReveal, parsePeopleSearch } from "./people";
import {
  APOLLO_ENRICH_BATCH,
  APOLLO_SEARCH_MAX_PER_PAGE,
  ApolloError,
  type ApolloCallMeta,
  type ApolloConnection,
  type ApolloRateInfo,
  type ApolloSearchParams,
  type CompanyDataProvider,
} from "./types";

const BASE_URL = "https://api.apollo.io/api/v1";
const MAX_ATTEMPTS = 3;
/** Never wait longer than this for one retry; a longer window (hour/day limit) fails the call instead. */
const MAX_RETRY_WAIT_MS = 65_000;

interface ClientOptions {
  apiKey: string | undefined;
  timeoutMs: number;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Apollo REST client (https://docs.apollo.io). The key travels only in the x-api-key header from the server and
 * never appears in errors or logs. Each call is bounded: at most 3 attempts, retrying only rate limits (waiting
 * Apollo's retry-after) and transient failures (5xx, timeouts, network).
 */
export class ApolloClient implements CompanyDataProvider {
  readonly id = "apollo";
  readonly isMock = false;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: ClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  checkConfiguration() {
    return this.options.apiKey
      ? { configured: true, message: "Apollo API key is set" }
      : { configured: false, message: "APOLLO_API_KEY is not set" };
  }

  async checkConnection(): Promise<ApolloConnection> {
    if (!this.options.apiKey) return { state: "NOT_CONFIGURED", message: "APOLLO_API_KEY is not set" };
    try {
      const { body } = await this.request("GET", "/auth/health");
      const loggedIn = (body as { is_logged_in?: unknown } | null)?.is_logged_in;
      if (loggedIn === false)
        return { state: "NOT_AUTHORIZED", message: "Apollo did not accept the API key" };
      return { state: "CONNECTED", message: "Apollo API key accepted" };
    } catch (error) {
      if (error instanceof ApolloError && error.kind === "NOT_AUTHORIZED") {
        return { state: "NOT_AUTHORIZED", message: "Apollo rejected the API key" };
      }
      return { state: "UNAVAILABLE", message: "Apollo could not be reached" };
    }
  }

  async searchCompanies(params: ApolloSearchParams, page: number, perPage: number) {
    const size = Math.min(Math.max(1, Math.floor(perPage)), APOLLO_SEARCH_MAX_PER_PAGE);
    const { body, meta } = await this.request("POST", "/mixed_companies/search", {
      ...params,
      page: Math.max(1, Math.floor(page)),
      per_page: size,
    });
    return { result: parseSearchPage(body), meta };
  }

  /** Team credit balance for the billing cycle. Free. */
  async getCreditUsage() {
    const { body } = await this.request("POST", "/usage_stats/credit_usage_stats");
    return parseCreditUsage(body);
  }

  /** Rate limits and current usage for the given endpoints. Free. */
  async getRateLimits(endpoints: string[]) {
    const { body } = await this.request("POST", "/usage_stats/api_usage_stats", { endpoints });
    return parseRateLimits(body);
  }

  /** Free. Plain JSON filter names (person_titles, person_seniorities, q_organization_domains_list, ...). */
  async searchPeople(params: Record<string, string | number | boolean | string[]>, perPage: number) {
    const { body, meta } = await this.request("POST", "/mixed_people/api_search", {
      ...params,
      page: 1,
      per_page: Math.min(Math.max(1, Math.floor(perPage)), 100),
    });
    return { result: parsePeopleSearch(body), meta };
  }

  /** 1 credit per matched person (Apollo reports the exact charge). Never asks for personal emails or phones. */
  async revealPeople(personIds: string[]) {
    const ids = [...new Set(personIds)].slice(0, 10);
    const { body, meta } = await this.request("POST", "/people/bulk_match", {
      details: ids.map((id) => ({ id })),
      reveal_personal_emails: false,
      reveal_phone_number: false,
    });
    return { result: parsePeopleReveal(body), meta };
  }

  async bulkEnrich(domains: string[]) {
    const unique = [...new Set(domains)].slice(0, APOLLO_ENRICH_BATCH);
    if (unique.length === 0) {
      return {
        result: [],
        meta: {
          endpoint: "/organizations/bulk_enrich",
          httpStatus: 0,
          latencyMs: 0,
          attempts: 0,
          rate: noRate(),
        },
      };
    }
    const query = unique.map((d) => `domains[]=${encodeURIComponent(d)}`).join("&");
    const { body, meta } = await this.request("POST", `/organizations/bulk_enrich?${query}`);
    return { result: parseBulkEnrichment(body), meta };
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    payload?: unknown,
  ): Promise<{ body: unknown; meta: ApolloCallMeta }> {
    if (!this.options.apiKey) throw new ApolloError("APOLLO_API_KEY is not set", "NOT_CONFIGURED");
    const endpoint = path.split("?")[0]!;
    const started = performance.now();
    let attempts = 0;
    for (;;) {
      attempts += 1;
      let response: Response;
      try {
        response = await this.fetchImpl(`${BASE_URL}${path}`, {
          method,
          headers: {
            "x-api-key": this.options.apiKey,
            "content-type": "application/json",
            accept: "application/json",
            "cache-control": "no-cache",
          },
          body: payload === undefined ? undefined : JSON.stringify(payload),
          signal: AbortSignal.timeout(this.options.timeoutMs),
          redirect: "error",
        });
      } catch (error) {
        const timedOut =
          error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        if (attempts < MAX_ATTEMPTS) {
          await this.sleep(1000 * 2 ** (attempts - 1));
          continue;
        }
        throw new ApolloError(
          timedOut ? "Apollo request timed out" : "Apollo could not be reached",
          timedOut ? "TIMEOUT" : "PROVIDER",
        );
      }

      const body = await readJson(response);
      const meta: ApolloCallMeta = {
        endpoint,
        httpStatus: response.status,
        latencyMs: Math.round(performance.now() - started),
        attempts,
        rate: readRate(response.headers),
      };
      if (response.ok) return { body, meta };

      const status = response.status;
      if (status === 429) {
        const waitMs = retryAfterSeconds(response.headers.get("retry-after"), body) * 1000;
        if (attempts < MAX_ATTEMPTS && waitMs <= MAX_RETRY_WAIT_MS) {
          await this.sleep(waitMs);
          continue;
        }
        throw new ApolloError("Apollo rate limit reached; try again later", "RATE_LIMIT", status);
      }
      if (status >= 500 && attempts < MAX_ATTEMPTS) {
        await this.sleep(1000 * 2 ** (attempts - 1));
        continue;
      }
      const detail = apolloErrorMessage(body);
      if (status === 401 || status === 403) {
        throw new ApolloError(detail ?? "Apollo rejected the API key", "NOT_AUTHORIZED", status);
      }
      if (status >= 400 && status < 500) {
        throw new ApolloError(
          detail ?? `Apollo refused the request (status ${status})`,
          "INVALID_REQUEST",
          status,
        );
      }
      throw new ApolloError(`Apollo API error (status ${status})`, "PROVIDER", status);
    }
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function headerInt(headers: Headers, name: string): number | null {
  const value = headers.get(name);
  if (value === null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readRate(headers: Headers): ApolloRateInfo {
  return {
    minuteLeft: headerInt(headers, "x-minute-requests-left"),
    hourLeft: headerInt(headers, "x-hourly-requests-left"),
    dayLeft: headerInt(headers, "x-24-hour-requests-left"),
  };
}

function noRate(): ApolloRateInfo {
  return { minuteLeft: null, hourLeft: null, dayLeft: null };
}
