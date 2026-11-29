import type { CompanySearchCriteria } from "@/modules/company-search/criteria-schema";

/** Employee-range presets (Apollo takes "min,max" strings; "5001+" uses a large upper bound). */
export const EMPLOYEE_PRESETS = [
  { label: "1-10", min: 1, max: 10 },
  { label: "11-50", min: 11, max: 50 },
  { label: "51-200", min: 51, max: 200 },
  { label: "201-500", min: 201, max: 500 },
  { label: "501-1,000", min: 501, max: 1000 },
  { label: "1,001-5,000", min: 1001, max: 5000 },
  { label: "5,001+", min: 5001, max: 10_000_000 },
] as const;

export interface SearchFormValue {
  name: string;
  description: string;
  keywordTags: string[];
  excludeKeywordTags: string[];
  nameContains: string;
  industries: string[];
  locations: string[];
  excludeLocations: string[];
  employeeRanges: { min: number; max: number }[];
  revenueMin: string;
  revenueMax: string;
  technologies: string[];
  mustMatch: string[];
  minMatches: number;
  exclude: string[];
  aiEnabled: boolean;
  idealCompany: string;
  contactTitles: string[];
  contactSeniorities: string[];
  contactSimilarTitles: boolean;
  contactsPerCompany: number;
  defaultMaxResults: number;
}

export const EMPTY_SEARCH: SearchFormValue = {
  name: "",
  description: "",
  keywordTags: [],
  excludeKeywordTags: [],
  nameContains: "",
  industries: [],
  locations: [],
  excludeLocations: [],
  employeeRanges: [],
  revenueMin: "",
  revenueMax: "",
  technologies: [],
  mustMatch: [],
  minMatches: 1,
  exclude: [],
  aiEnabled: false,
  idealCompany: "",
  contactTitles: [],
  contactSeniorities: ["owner", "founder", "c_suite", "director"],
  contactSimilarTitles: true,
  contactsPerCompany: 2,
  defaultMaxResults: 50,
};

/** A saved search as form values (criteria are re-validated by the API on save). */
export function toFormValue(search: {
  name: string;
  description: string | null;
  criteria: unknown;
  defaultMaxResults: number;
}): SearchFormValue {
  const c = search.criteria as CompanySearchCriteria;
  return {
    name: search.name,
    description: search.description ?? "",
    keywordTags: c.apollo.keywordTags,
    excludeKeywordTags: c.apollo.excludeKeywordTags,
    nameContains: c.apollo.nameContains ?? "",
    industries: c.apollo.industries,
    locations: c.apollo.locations,
    excludeLocations: c.apollo.excludeLocations,
    employeeRanges: c.apollo.employeeRanges,
    revenueMin: c.apollo.revenueMin === null ? "" : String(c.apollo.revenueMin),
    revenueMax: c.apollo.revenueMax === null ? "" : String(c.apollo.revenueMax),
    technologies: c.apollo.technologies,
    mustMatch: c.relevance.mustMatch,
    minMatches: c.relevance.minMatches,
    exclude: c.relevance.exclude,
    aiEnabled: c.relevance.ai?.enabled ?? false,
    idealCompany: c.relevance.ai?.idealCompany ?? "",
    contactTitles: c.contacts?.titles ?? [],
    contactSeniorities: c.contacts?.seniorities ?? ["owner", "founder", "c_suite", "director"],
    contactSimilarTitles: c.contacts?.similarTitles ?? true,
    contactsPerCompany: c.contacts?.perCompany ?? 2,
    defaultMaxResults: search.defaultMaxResults,
  };
}
