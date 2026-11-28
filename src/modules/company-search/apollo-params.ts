import type { ApolloSearchParams } from "@/modules/apollo/types";
import type { CompanySearchCriteria } from "./criteria-schema";

/** Apollo accepts up to 1,000 domains in a domain list; the same bound keeps exclusion requests small. */
export const MAX_EXCLUDED_DOMAINS = 1000;

/**
 * Maps saved criteria to the JSON body of POST /mixed_companies/search.
 *
 * Apollo's docs list the filters in query-string form (`q_organization_keyword_tags[]`, `revenue_range[min]`).
 * In a JSON body the names must be plain (`q_organization_keyword_tags`) and ranges nested objects: with the
 * bracketed names Apollo silently ignores the filter and returns its whole database (verified live 2026-11-28:
 * "zoho" matched 27 million companies with brackets, 1,081 in India without).
 * `excludeDomains` (companies this search already holds) go into not_organization_websites_list so Apollo never
 * returns, and never charges for, a company the search already has.
 */
export function toApolloSearchParams(
  criteria: CompanySearchCriteria,
  excludeDomains: string[] = [],
): ApolloSearchParams {
  const a = criteria.apollo;
  const params: ApolloSearchParams = {};
  const set = (key: string, values: string[]) => {
    if (values.length > 0) params[key] = values;
  };
  set("q_organization_keyword_tags", a.keywordTags);
  set("q_not_organization_keyword_tags", a.excludeKeywordTags);
  set("organization_industries", a.industries);
  set("organization_locations", a.locations);
  set("organization_not_locations", a.excludeLocations);
  set(
    "organization_num_employees_ranges",
    a.employeeRanges.map((r) => `${r.min},${r.max}`),
  );
  set("currently_using_any_of_technology_uids", a.technologies);
  set("organization_naics_codes", a.naicsCodes);
  set("organization_sic_codes", a.sicCodes);
  set("not_organization_websites_list", [...new Set(excludeDomains)].slice(0, MAX_EXCLUDED_DOMAINS));
  if (a.nameContains) params.q_organization_name = a.nameContains;
  if (a.revenueMin !== null || a.revenueMax !== null) {
    params.revenue_range = {
      ...(a.revenueMin !== null ? { min: a.revenueMin } : {}),
      ...(a.revenueMax !== null ? { max: a.revenueMax } : {}),
    };
  }
  return params;
}
