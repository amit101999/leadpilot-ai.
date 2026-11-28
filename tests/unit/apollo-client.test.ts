import { describe, expect, it, vi } from "vitest";
import { ApolloClient } from "@/modules/apollo/client";
import { normalizeDomain, parseEnrichedOrganization, parseSearchPage } from "@/modules/apollo/parse";
import { ApolloError } from "@/modules/apollo/types";

const KEY = "apollo-test-secret-key";

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? "" : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function client(fetchImpl: typeof fetch, sleep = vi.fn(async () => {})) {
  return { api: new ApolloClient({ apiKey: KEY, timeoutMs: 1000, fetchImpl, sleep }), sleep };
}

const searchBody = {
  pagination: { page: 2, per_page: 100, total_entries: 250, total_pages: 3 },
  organizations: [
    {
      id: "org1",
      name: "Zoho Partner Ltd",
      website_url: "http://www.zp.example",
      primary_domain: "zp.example",
    },
    { name: "no id, dropped" },
  ],
};

describe("ApolloClient.searchCompanies", () => {
  it("posts the filters with page and per_page, authenticating only through x-api-key", async () => {
    const fetchMock = vi.fn(async () => reply(200, searchBody, { "x-minute-requests-left": "42" }));
    const { api } = client(fetchMock as unknown as typeof fetch);
    const { result, meta } = await api.searchCompanies({ q_organization_keyword_tags: ["zoho"] }, 2, 500);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.apollo.io/api/v1/mixed_companies/search");
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(JSON.parse(init.body as string)).toEqual({
      q_organization_keyword_tags: ["zoho"],
      page: 2,
      per_page: 100, // capped at Apollo's maximum
    });
    expect(result).toMatchObject({ page: 2, totalEntries: 250, totalPages: 3 });
    expect(result.organizations).toHaveLength(1);
    expect(result.organizations[0]).toMatchObject({ apolloId: "org1", primaryDomain: "zp.example" });
    expect(meta).toMatchObject({ httpStatus: 200, attempts: 1, rate: { minuteLeft: 42 } });
  });

  it("waits Apollo's retry-after on a 429 and then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        reply(429, { error_details: { code: "USAGE.RATE_LIMIT" } }, { "retry-after": "7" }),
      )
      .mockResolvedValueOnce(reply(200, searchBody));
    const { api, sleep } = client(fetchMock as unknown as typeof fetch);
    const { meta } = await api.searchCompanies({}, 1, 100);
    expect(sleep).toHaveBeenCalledWith(7000);
    expect(meta.attempts).toBe(2);
  });

  it("gives up with RATE_LIMIT when Apollo asks to wait longer than a minute (an hourly or daily limit)", async () => {
    const fetchMock = vi.fn(async () => reply(429, {}, { "retry-after": "3600" }));
    const { api, sleep } = client(fetchMock as unknown as typeof fetch);
    const error = await api.searchCompanies({}, 1, 100).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApolloError);
    expect(error).toMatchObject({ kind: "RATE_LIMIT", httpStatus: 429 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a server error at most three times in total", async () => {
    const fetchMock = vi.fn(async () => reply(503, {}));
    const { api } = client(fetchMock as unknown as typeof fetch);
    await expect(api.searchCompanies({}, 1, 100)).rejects.toMatchObject({
      kind: "PROVIDER",
      httpStatus: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry a rejected key, and never puts the key in the error", async () => {
    const fetchMock = vi.fn(async () => reply(401, { error: "Invalid API key" }));
    const { api } = client(fetchMock as unknown as typeof fetch);
    const error = (await api.searchCompanies({}, 1, 100).catch((e: unknown) => e)) as ApolloError;
    expect(error.kind).toBe("NOT_AUTHORIZED");
    expect(error.message).not.toContain(KEY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses to call Apollo without a key", async () => {
    const fetchMock = vi.fn();
    const api = new ApolloClient({
      apiKey: undefined,
      timeoutMs: 1000,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await expect(api.searchCompanies({}, 1, 100)).rejects.toMatchObject({ kind: "NOT_CONFIGURED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ApolloClient.bulkEnrich", () => {
  it("sends at most 10 unique domains and parses the enriched fields", async () => {
    const fetchMock = vi.fn(async () =>
      reply(200, {
        organizations: [
          {
            id: "org1",
            name: "Zoho Partner Ltd",
            primary_domain: "zp.example",
            short_description: "Certified Zoho consulting partner.",
            industry: "information technology & services",
            keywords: ["zoho", "crm consulting", "zoho"],
            estimated_num_employees: 45,
            city: "Pune",
            country: "India",
            current_technologies: [{ uid: "zoho_crm", name: "Zoho CRM" }],
          },
        ],
      }),
    );
    const { api } = client(fetchMock as unknown as typeof fetch);
    const domains = Array.from({ length: 12 }, (_, i) => `d${i}.example`);
    const { result } = await api.bulkEnrich([...domains, "d0.example"]);

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url.match(/domains%5B%5D|domains\[\]/g)).toHaveLength(10);
    expect(result[0]).toMatchObject({
      apolloId: "org1",
      shortDescription: "Certified Zoho consulting partner.",
      keywords: ["zoho", "crm consulting"],
      estimatedEmployees: 45,
      technologies: ["Zoho CRM"],
      annualRevenue: null, // missing in Apollo's answer, never invented
    });
  });

  it("makes no request for an empty batch", async () => {
    const fetchMock = vi.fn();
    const { api } = client(fetchMock as unknown as typeof fetch);
    expect((await api.bulkEnrich([])).result).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ApolloClient.checkConnection", () => {
  it("maps the free health check to connection states", async () => {
    const check = (fetchImpl: typeof fetch) => client(fetchImpl).api.checkConnection();
    expect(
      (await check((async () => reply(200, { is_logged_in: true })) as unknown as typeof fetch)).state,
    ).toBe("CONNECTED");
    expect(
      (await check((async () => reply(200, { is_logged_in: false })) as unknown as typeof fetch)).state,
    ).toBe("NOT_AUTHORIZED");
    expect((await check((async () => reply(401, {})) as unknown as typeof fetch)).state).toBe(
      "NOT_AUTHORIZED",
    );
  });
});

describe("Apollo parsing", () => {
  it("normalises domains from URLs and rejects junk", () => {
    expect(normalizeDomain("https://www.Example.co.uk/path?q=1")).toBe("example.co.uk");
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain(null)).toBeNull();
  });

  it("reads saved accounts as well as net-new organizations, keyed by the Apollo company id", () => {
    const page = parseSearchPage({
      pagination: { page: 1, total_entries: 2, total_pages: 1 },
      accounts: [
        { id: "acct-1", organization_id: "org-A", name: "Saved Co", primary_domain: "saved.example" },
      ],
      organizations: [
        { id: "org-B", name: "New Co", primary_domain: "new.example" },
        { id: "org-A", name: "Saved Co again" }, // same company in both lists
      ],
    });
    expect(page.organizations.map((o) => o.apolloId)).toEqual(["org-A", "org-B"]);
    expect(page.organizations[0]!.primaryDomain).toBe("saved.example");
  });

  it("reads revenue from organization_revenue, the field live enrichment returns", () => {
    expect(parseEnrichedOrganization({ id: "x", organization_revenue: 2500000 })?.annualRevenue).toBe(
      2500000,
    );
    expect(parseEnrichedOrganization({ id: "x", annual_revenue: 900000 })?.annualRevenue).toBe(900000);
  });

  it("ignores wrong types instead of throwing", () => {
    const org = parseEnrichedOrganization({
      id: "x",
      estimated_num_employees: "abc",
      keywords: "zoho",
      city: 5,
    });
    expect(org).toMatchObject({ estimatedEmployees: null, keywords: [], city: null });
  });
});
