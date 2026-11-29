import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import type { Actor } from "@/lib/auth/authorization";
import type { Database } from "@/lib/database/client";
import { companies, companyExports, companySearchResults } from "@/lib/database/schema";
import type { CompanySearchCriteria } from "./criteria-schema";
import { GOOD_EMAIL_STATUSES, listRunContacts, touchContacts, type RunContactView } from "./contacts";
import { getRun, publicCompany } from "./service";

/**
 * Text that a spreadsheet could execute (a formula) is prefixed with a quote. Stricter than the CSV export:
 * leading whitespace and full-width signs (＝＋－＠) are caught too, because company text comes from third parties.
 */
const FORMULA_START = /^[\s]*[=+\-@\t\r＝＋－＠|]/u;
export function safeCellText(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  return FORMULA_START.test(value) ? `'${value}` : value;
}

type ExportCompany = ReturnType<typeof publicCompany> & {
  matchedKeywords: string[];
  reasons: string[];
  aiVerdict: string | null;
};

interface Column {
  header: string;
  width: number;
  value: (c: ExportCompany, searchName: string) => string | number | null;
}

const sizeRange = (n: number | null) => {
  if (n === null) return null;
  const bands = [10, 50, 200, 500, 1000, 5000, 10000];
  const lower = [1, 11, 51, 201, 501, 1001, 5001];
  const i = bands.findIndex((b) => n <= b);
  return i === -1 ? "10,001+" : `${lower[i]}-${bands[i]}`;
};

const COLUMNS: Column[] = [
  { header: "Company Name", width: 32, value: (c) => safeCellText(c.name) },
  {
    header: "Website",
    width: 30,
    value: (c) => safeCellText(c.websiteUrl ?? (c.domain ? `https://${c.domain}` : null)),
  },
  { header: "Industry", width: 28, value: (c) => safeCellText(c.industry) },
  { header: "Description", width: 60, value: (c) => safeCellText(c.shortDescription) },
  { header: "Employee Count", width: 15, value: (c) => c.estimatedEmployees },
  { header: "Company Size", width: 14, value: (c) => sizeRange(c.estimatedEmployees) },
  { header: "Revenue (USD)", width: 16, value: (c) => c.annualRevenue },
  { header: "Founded", width: 10, value: (c) => c.foundedYear },
  { header: "Country", width: 16, value: (c) => safeCellText(c.country) },
  { header: "State", width: 16, value: (c) => safeCellText(c.state) },
  { header: "City", width: 16, value: (c) => safeCellText(c.city) },
  { header: "LinkedIn URL", width: 36, value: (c) => safeCellText(c.linkedinUrl) },
  { header: "Technologies", width: 30, value: (c) => safeCellText(c.technologies.join(", ")) },
  { header: "Keywords", width: 36, value: (c) => safeCellText(c.keywords.slice(0, 30).join(", ")) },
  { header: "Matched Keywords", width: 24, value: (c) => safeCellText(c.matchedKeywords.join(", ")) },
  { header: "Search Category", width: 24, value: (_c, name) => safeCellText(name) },
  { header: "Apollo Company ID", width: 26, value: (c) => c.apolloId },
];

function addCompanySheet(
  book: ExcelJS.Workbook,
  title: string,
  rows: ExportCompany[],
  searchName: string,
  withReasons = false,
  withAi = false,
) {
  const sheet = book.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
  // With the AI check on, its verdict sits right after the keywords it confirmed.
  const base = withAi
    ? COLUMNS.flatMap((col) =>
        col.header === "Matched Keywords"
          ? [
              col,
              {
                header: "AI Verdict",
                width: 50,
                value: (c: ExportCompany) => safeCellText(c.aiVerdict),
              },
            ]
          : [col],
      )
    : COLUMNS;
  const columns = withReasons
    ? [
        ...base,
        {
          header: "Why Not Relevant",
          width: 50,
          value: (c: ExportCompany) => safeCellText(c.reasons.join("; ")),
        },
      ]
    : base;
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.header, width: c.width }));
  for (const company of rows) {
    sheet.addRow(Object.fromEntries(columns.map((c) => [c.header, c.value(company, searchName)])));
  }
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF2" } };
  header.alignment = { vertical: "middle" };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  sheet.getColumn("Description").alignment = { wrapText: false };
  return sheet;
}

export type ExportContact = RunContactView;

/** One row per revealed person, with the source and date for anyone who asks where the data came from. */
function addContactsSheet(book: ExcelJS.Workbook, contacts: ExportContact[]) {
  const sheet = book.addWorksheet("Contacts", { views: [{ state: "frozen", ySplit: 1 }] });
  const columns: { header: string; width: number; value: (c: ExportContact) => string | null }[] = [
    { header: "Company Name", width: 30, value: (c) => safeCellText(c.companyName) },
    { header: "Company Website", width: 26, value: (c) => safeCellText(c.companyDomain) },
    { header: "First Name", width: 16, value: (c) => safeCellText(c.firstName) },
    { header: "Last Name", width: 18, value: (c) => safeCellText(c.lastName) },
    { header: "Job Title", width: 32, value: (c) => safeCellText(c.title) },
    { header: "Seniority", width: 14, value: (c) => safeCellText(c.seniority) },
    { header: "Email", width: 32, value: (c) => safeCellText(c.email) },
    { header: "Email Status", width: 16, value: (c) => safeCellText(c.emailStatus) },
    { header: "LinkedIn URL", width: 36, value: (c) => safeCellText(c.linkedinUrl) },
    { header: "City", width: 16, value: (c) => safeCellText(c.city) },
    { header: "Country", width: 16, value: (c) => safeCellText(c.country) },
    { header: "Source", width: 14, value: () => "Apollo.io" },
    {
      header: "Retrieved On",
      width: 14,
      value: (c) => (c.revealedAt ? new Date(c.revealedAt).toISOString().slice(0, 10) : null),
    },
  ];
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.header, width: c.width }));
  for (const contact of contacts)
    sheet.addRow(Object.fromEntries(columns.map((c) => [c.header, c.value(contact)])));
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF2" } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

/**
 * Builds the workbook for one run: "Companies" (relevant, one row per company, header frozen, filters on),
 * "Search" (the frozen criteria and what the run spent) and, optionally, "Not relevant" with the reasons.
 */
export async function buildCompanyWorkbook(input: {
  searchName: string;
  criteria: CompanySearchCriteria;
  run: {
    id: string;
    status: string;
    stopReason: string | null;
    maxResults: number;
    maxCredits: number;
    searchCredits: number;
    enrichCredits: number;
    relevantCount: number;
    irrelevantCount: number;
    createdAt: Date;
    finishedAt: Date | null;
  };
  relevant: ExportCompany[];
  irrelevant?: ExportCompany[];
  /** Revealed people to list on a Contacts sheet (already filtered for do-not-contact and email status). */
  contacts?: ExportContact[];
}): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.creator = "LeadPilot";
  book.created = new Date();
  const withAi = Boolean(input.criteria.relevance.ai?.enabled);
  addCompanySheet(book, "Companies", input.relevant, input.searchName, false, withAi);

  const meta = book.addWorksheet("Search");
  meta.columns = [
    { header: "Setting", key: "k", width: 30 },
    { header: "Value", key: "v", width: 80 },
  ];
  meta.getRow(1).font = { bold: true };
  const a = input.criteria.apollo;
  const r = input.criteria.relevance;
  const list = (v: string[]) => safeCellText(v.join(", ")) ?? "";
  const rows: [string, string | number][] = [
    ["Search", safeCellText(input.searchName) ?? ""],
    ["Run ID", input.run.id],
    ["Status", `${input.run.status}${input.run.stopReason ? ` (${input.run.stopReason})` : ""}`],
    ["Started", input.run.createdAt.toISOString()],
    ["Finished", input.run.finishedAt?.toISOString() ?? ""],
    ["Requested companies", input.run.maxResults],
    ["Relevant found", input.run.relevantCount],
    ["Not relevant", input.run.irrelevantCount],
    ["Credit cap", input.run.maxCredits],
    ["Credits used (search)", input.run.searchCredits],
    ["Credits used (enrichment)", input.run.enrichCredits],
    ["Keyword tags", list(a.keywordTags)],
    ["Excluded tags", list(a.excludeKeywordTags)],
    ["Name contains", safeCellText(a.nameContains) ?? ""],
    ["Industries", list(a.industries)],
    ["HQ locations", list(a.locations)],
    ["Excluded locations", list(a.excludeLocations)],
    ["Employee ranges", a.employeeRanges.map((e) => `${e.min}-${e.max}`).join(", ")],
    [
      "Revenue range",
      a.revenueMin === null && a.revenueMax === null ? "" : `${a.revenueMin ?? 0} - ${a.revenueMax ?? "any"}`,
    ],
    ["Technologies", list(a.technologies)],
    ["Must mention", list(r.mustMatch)],
    ["At least", r.minMatches],
    ["Irrelevant if it mentions", list(r.exclude)],
    ["AI check", r.ai?.enabled ? (safeCellText(`On: ${r.ai.idealCompany}`) ?? "On") : "Off"],
  ];
  for (const [k, v] of rows) meta.addRow({ k, v });

  if (input.irrelevant) {
    addCompanySheet(book, "Not relevant", input.irrelevant, input.searchName, true, withAi);
  }
  if (input.contacts) addContactsSheet(book, input.contacts);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Loads one run's results (owner-scoped), builds the workbook and records the export. */
export async function exportRunWorkbook(
  db: Database,
  actor: Actor,
  runId: string,
  options: { includeIrrelevant: boolean; allEmailStatuses?: boolean },
) {
  const { run, search } = await getRun(db, actor, runId);
  const rows = await db
    .select({ result: companySearchResults, company: companies })
    .from(companySearchResults)
    .innerJoin(companies, eq(companies.id, companySearchResults.companyId))
    .where(eq(companySearchResults.runId, run.id))
    .orderBy(asc(companySearchResults.rank));
  const toExport = (r: (typeof rows)[number]): ExportCompany => ({
    ...publicCompany(r.company),
    matchedKeywords: r.result.matchedKeywords as string[],
    reasons: r.result.reasons as string[],
    aiVerdict: r.result.aiVerdict,
  });
  // One row per company (also across Apollo duplicates by domain).
  const seen = new Set<string>();
  const unique = rows.filter((r) => {
    const key = r.company.domain ?? r.company.apolloId;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const relevant = unique.filter((r) => r.result.status === "RELEVANT").map(toExport);
  const irrelevant = unique.filter((r) => r.result.status === "IRRELEVANT").map(toExport);
  const criteria = run.criteriaSnapshot as CompanySearchCriteria;
  // Revealed people with an email, minus the do-not-contact list; by default only emails Apollo rates as good.
  const exportedContacts: ExportContact[] = (await listRunContacts(db, actor, run.id))
    .filter((c) => c.revealed && c.email)
    .filter((c) => options.allEmailStatuses || GOOD_EMAIL_STATUSES.has((c.emailStatus ?? "").toLowerCase()));
  const buffer = await buildCompanyWorkbook({
    searchName: search.name,
    criteria,
    run,
    relevant,
    irrelevant: options.includeIrrelevant ? irrelevant : undefined,
    contacts: exportedContacts.length > 0 ? exportedContacts : undefined,
  });
  await touchContacts(
    db,
    exportedContacts.map((c) => c.contactId),
  );
  await db.insert(companyExports).values({
    runId: run.id,
    userId: actor.id,
    rowCount: relevant.length,
    criteriaSnapshot: criteria,
  });
  const slug =
    search.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "search";
  return {
    buffer,
    rows: relevant.length,
    filename: `companies-${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`,
  };
}
