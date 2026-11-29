/**
 * Apollo people data, as the live API returns it (verified 2026-11-28):
 * - POST /mixed_people/api_search (free) returns `people[]` with id, first_name, last_name_obfuscated ("Kr***i"),
 *   title, has_email, has_direct_phone ("Yes"/...), and `total_entries`. No email, phone or full name.
 * - POST /people/bulk_match with `details: [{ id }]` (up to 10) returns `matches[]` (null for no match) with the full
 *   name, work `email` and `email_status` ("verified", ...), linkedin_url, seniority, departments, location and
 *   organization_id, plus the `credits_consumed` Apollo charged. Personal emails and phones are not requested.
 */

export interface ApolloPersonCandidate {
  apolloPersonId: string;
  firstName: string | null;
  lastNameObfuscated: string | null;
  title: string | null;
  hasEmail: boolean;
  hasDirectPhone: boolean;
  raw: Record<string, unknown>;
}

export interface ApolloRevealedPerson {
  apolloPersonId: string;
  firstName: string | null;
  lastName: string | null;
  title: string | null;
  seniority: string | null;
  departments: string[];
  email: string | null;
  /** Apollo's label, e.g. "verified", "likely to engage", "unverified", "unavailable". */
  emailStatus: string | null;
  linkedinUrl: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  organizationId: string | null;
  raw: Record<string, unknown>;
}

/** Seniority values Apollo's people search accepts (`person_seniorities`). */
export const APOLLO_SENIORITIES = [
  "owner",
  "founder",
  "c_suite",
  "partner",
  "vp",
  "head",
  "director",
  "manager",
  "senior",
  "entry",
] as const;
export type ApolloSeniority = (typeof APOLLO_SENIORITIES)[number];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function str(v: unknown, max = 500): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t.slice(0, max);
}

/** Only well-formed addresses are kept; Apollo sometimes sends placeholders for unavailable emails. */
function email(v: unknown): string | null {
  const e = str(v, 320)?.toLowerCase() ?? null;
  return e && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) && !e.startsWith("email_not_unlocked") ? e : null;
}

export function parsePeopleSearch(body: unknown): { people: ApolloPersonCandidate[]; totalEntries: number } {
  const json = isObject(body) ? body : {};
  const people = (Array.isArray(json.people) ? json.people : [])
    .filter(isObject)
    .map((p): ApolloPersonCandidate | null => {
      const id = str(p.id, 100);
      if (!id) return null;
      return {
        apolloPersonId: id,
        firstName: str(p.first_name, 100),
        lastNameObfuscated: str(p.last_name_obfuscated, 100),
        title: str(p.title, 300),
        hasEmail: p.has_email === true,
        hasDirectPhone:
          typeof p.has_direct_phone === "string"
            ? /^yes$/i.test(p.has_direct_phone)
            : p.has_direct_phone === true,
        raw: p,
      };
    })
    .filter((p): p is ApolloPersonCandidate => p !== null);
  const pagination = isObject(json.pagination) ? json.pagination : {};
  const total =
    typeof json.total_entries === "number"
      ? json.total_entries
      : Number(pagination.total_entries ?? people.length);
  return { people, totalEntries: Number.isFinite(total) ? total : people.length };
}

export function parsePeopleReveal(body: unknown): {
  people: ApolloRevealedPerson[];
  creditsConsumed: number | null;
} {
  const json = isObject(body) ? body : {};
  const people = (Array.isArray(json.matches) ? json.matches : [])
    .filter(isObject)
    .map((m): ApolloRevealedPerson | null => {
      const id = str(m.id, 100);
      if (!id) return null;
      const org = isObject(m.organization) ? m.organization : {};
      return {
        apolloPersonId: id,
        firstName: str(m.first_name, 100),
        lastName: str(m.last_name, 100),
        title: str(m.title, 300),
        seniority: str(m.seniority, 50),
        departments: Array.isArray(m.departments)
          ? m.departments.filter((d): d is string => typeof d === "string").slice(0, 10)
          : [],
        email: email(m.email),
        emailStatus: str(m.email_status, 50),
        linkedinUrl: str(m.linkedin_url, 500),
        city: str(m.city, 200),
        state: str(m.state, 200),
        country: str(m.country, 200),
        organizationId: str(m.organization_id, 100) ?? str(org.id, 100),
        raw: m,
      };
    })
    .filter((p): p is ApolloRevealedPerson => p !== null);
  const credits = typeof json.credits_consumed === "number" ? json.credits_consumed : null;
  return { people, creditsConsumed: credits };
}
