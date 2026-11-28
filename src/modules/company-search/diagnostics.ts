import { unknownIndustries } from "./apollo-industries";
import type { CompanySearchCriteria } from "./criteria-schema";

/**
 * Plain-language reasons a search can match no company in Apollo, worked out from the criteria alone (free).
 * Shown when Apollo returns 0, by the run page and by "Test filters".
 */
export function zeroResultHints(criteria: CompanySearchCriteria): string[] {
  const a = criteria.apollo;
  const hints: string[] = [];
  const badIndustries = unknownIndustries(a.industries);
  if (badIndustries.length > 0) {
    hints.push(
      `These industries are not Apollo industry names, so they match nothing: ${badIndustries.join(", ")}. ` +
        `Use Apollo's names from the suggestions (paint and coatings makers are "chemicals").`,
    );
  }
  const groups = [
    a.keywordTags.length > 0 && "keyword tags",
    a.industries.length > 0 && "industries",
    a.locations.length > 0 && "locations",
    a.employeeRanges.length > 0 && "company size",
    a.technologies.length > 0 && "technologies",
    a.nameContains && "name",
    (a.revenueMin !== null || a.revenueMax !== null) && "revenue",
  ].filter(Boolean) as string[];
  if (groups.length > 1) {
    hints.push(
      `A company must match every filter group at once (${groups.join(" + ")}). Remove one group at a time to find the one that empties the search.`,
    );
  }
  if (a.keywordTags.length > 0 && a.industries.length > 0) {
    hints.push(
      'Keyword tags describe the company itself: "zoho" finds Zoho partners and consultants, not companies in another industry that might use Zoho. To find possible customers, search by their industry and leave out your own service keywords.',
    );
  }
  if (a.technologies.length > 0) {
    hints.push(
      "Technologies must be Apollo technology ids (lowercase, underscores), e.g. zoho_crm, google_analytics.",
    );
  }
  if (a.locations.length > 0) {
    hints.push(
      "Check location spelling: Apollo matches city, US state, country or postal code names (e.g. hyderabad, bangalore, bahrain, united arab emirates).",
    );
  }
  return hints;
}
