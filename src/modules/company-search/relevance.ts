import { containsTerm, normalizeText, type SearchableJob } from "@/modules/qualification/keyword-matching";
import type { CompanySearchCriteria } from "./criteria-schema";

/** The enriched text a company is judged on. Search-only fields (name, domain) are too thin on their own. */
export interface RelevanceInput {
  name: string | null;
  shortDescription: string | null;
  seoDescription: string | null;
  industry: string | null;
  keywords: string[];
  technologies: string[];
}

export interface RelevanceVerdict {
  relevant: boolean;
  matchedKeywords: string[];
  excludedBy: string[];
  reasons: string[];
}

/**
 * Whole-word keyword relevance, with the same matcher the job filters use: "erp" does not match inside
 * "enterprise", and "zoho" must really be mentioned. A company is relevant when it mentions at least
 * `minMatches` different must-match terms and none of the exclude terms. With no must-match terms the Apollo
 * filters alone decide, which the UI points out.
 */
export function evaluateRelevance(
  company: RelevanceInput,
  rules: CompanySearchCriteria["relevance"],
): RelevanceVerdict {
  const searchable: SearchableJob = {
    title: normalizeText(company.name ?? ""),
    description: normalizeText(
      [company.shortDescription, company.seoDescription, company.industry].filter(Boolean).join(" \n "),
    ),
    skills: [...company.keywords, ...company.technologies].map(normalizeText),
  };
  const matchedKeywords = rules.mustMatch.filter((t) => containsTerm(searchable, t));
  const excludedBy = rules.exclude.filter((t) => containsTerm(searchable, t));
  const needed = Math.min(rules.minMatches, rules.mustMatch.length);
  const reasons: string[] = [];

  if (excludedBy.length > 0) reasons.push(`Mentions excluded terms: ${excludedBy.join(", ")}`);
  if (matchedKeywords.length < needed) {
    reasons.push(
      matchedKeywords.length === 0
        ? `Mentions none of: ${rules.mustMatch.join(", ")}`
        : `Mentions ${matchedKeywords.length} of the ${needed} required terms (${matchedKeywords.join(", ")})`,
    );
  }
  const hasText = Boolean(company.shortDescription || company.seoDescription || company.keywords.length > 0);
  if (needed > 0 && !hasText) reasons.push("Apollo has no description or keywords for this company");

  const relevant = excludedBy.length === 0 && matchedKeywords.length >= needed;
  if (relevant) {
    reasons.push(
      matchedKeywords.length > 0 ? `Matches: ${matchedKeywords.join(", ")}` : "Matches the Apollo filters",
    );
  }
  return { relevant, matchedKeywords, excludedBy, reasons };
}
