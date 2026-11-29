import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { companySearchCriteriaSchema } from "@/modules/company-search/criteria-schema";
import { buildCompanyWorkbook, safeCellText } from "@/modules/company-search/export-xlsx";

const criteria = companySearchCriteriaSchema.parse({
  apollo: { keywordTags: ["zoho"], locations: ["india"] },
  relevance: { mustMatch: ["zoho"] },
});

function company(over: Record<string, unknown> = {}) {
  return {
    companyId: "c1",
    apolloId: "org1",
    name: "Zoho Partner Ltd",
    domain: "zp.example",
    websiteUrl: "http://www.zp.example",
    linkedinUrl: null,
    shortDescription: "Certified Zoho consulting partner.",
    industry: "information technology & services",
    keywords: ["zoho"],
    technologies: [],
    estimatedEmployees: 45,
    annualRevenue: null,
    foundedYear: 2015,
    country: "India",
    state: null,
    city: "Pune",
    enrichedAt: new Date(),
    matchedKeywords: ["zoho"],
    reasons: ["Matches: zoho"],
    aiVerdict: null,
    ...over,
  };
}

const run = {
  id: "run-1",
  status: "COMPLETED",
  stopReason: "TARGET_REACHED",
  maxResults: 2,
  maxCredits: 5,
  searchCredits: 1,
  enrichCredits: 3,
  relevantCount: 2,
  irrelevantCount: 1,
  createdAt: new Date("2026-11-28T10:00:00Z"),
  finishedAt: new Date("2026-11-28T10:01:00Z"),
};

async function read(buffer: Buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as unknown as ArrayBuffer);
  return book;
}

describe("company Excel export", () => {
  it("writes one row per company under a bold, frozen, filterable header", async () => {
    const book = await read(
      await buildCompanyWorkbook({
        searchName: "Zoho consulting",
        criteria,
        run,
        relevant: [
          company(),
          company({ companyId: "c2", apolloId: "org2", name: "Second", estimatedEmployees: null }),
        ],
      }),
    );
    const sheet = book.getWorksheet("Companies")!;
    const header = (sheet.getRow(1).values as unknown[]).slice(1);
    expect(header).toEqual([
      "Company Name",
      "Website",
      "Industry",
      "Description",
      "Employee Count",
      "Company Size",
      "Revenue (USD)",
      "Founded",
      "Country",
      "State",
      "City",
      "LinkedIn URL",
      "Technologies",
      "Keywords",
      "Matched Keywords",
      "Search Category",
      "Apollo Company ID",
    ]);
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(sheet.autoFilter).toBeTruthy();
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell("A2").value).toBe("Zoho Partner Ltd");
    expect(sheet.getCell("E2").value).toBe(45);
    expect(sheet.getCell("F2").value).toBe("11-50");
    expect(sheet.getCell("P2").value).toBe("Zoho consulting");
    // Missing values stay empty instead of showing "null" or 0.
    expect(sheet.getCell("E3").value).toBeNull();
    expect(sheet.getCell("G2").value).toBeNull();
  });

  it("records the frozen criteria and credits on a Search sheet, and adds rejects only on request", async () => {
    const without = await read(
      await buildCompanyWorkbook({ searchName: "S", criteria, run, relevant: [company()] }),
    );
    expect(without.getWorksheet("Not relevant")).toBeUndefined();
    const meta = without.getWorksheet("Search")!;
    const values = new Map<string, unknown>();
    meta.eachRow((row) => values.set(String(row.getCell(1).value), row.getCell(2).value));
    expect(values.get("Keyword tags")).toBe("zoho");
    expect(values.get("HQ locations")).toBe("india");
    expect(values.get("Credits used (enrichment)")).toBe(3);

    const withRejects = await read(
      await buildCompanyWorkbook({
        searchName: "S",
        criteria,
        run,
        relevant: [company()],
        irrelevant: [company({ name: "Generic IT", reasons: ["Mentions none of: zoho"] })],
      }),
    );
    const rejects = withRejects.getWorksheet("Not relevant")!;
    expect(rejects.getCell("A2").value).toBe("Generic IT");
    expect(rejects.getRow(2).getCell(18).value).toBe("Mentions none of: zoho");
  });

  it("adds the AI verdict next to the matched keywords when the search used the AI check", async () => {
    const withAi = companySearchCriteriaSchema.parse({
      apollo: { keywordTags: ["zoho"] },
      relevance: { mustMatch: ["zoho"], ai: { enabled: true, idealCompany: "Certified Zoho partners" } },
    });
    const book = await read(
      await buildCompanyWorkbook({
        searchName: "S",
        criteria: withAi,
        run,
        relevant: [company({ aiVerdict: "Certified partner for the requested platform." })],
      }),
    );
    const sheet = book.getWorksheet("Companies")!;
    const header = (sheet.getRow(1).values as unknown[]).slice(1);
    expect(header.indexOf("AI Verdict")).toBe(header.indexOf("Matched Keywords") + 1);
    expect(sheet.getRow(2).getCell(header.indexOf("AI Verdict") + 1).value).toBe(
      "Certified partner for the requested platform.",
    );
  });

  it("neutralises text a spreadsheet could run as a formula", async () => {
    expect(safeCellText('=HYPERLINK("http://evil")')).toBe('\'=HYPERLINK("http://evil")');
    expect(safeCellText("  +cmd")).toBe("'  +cmd");
    expect(safeCellText("＝1+1")).toBe("'＝1+1");
    expect(safeCellText("Normal Co")).toBe("Normal Co");
    expect(safeCellText("")).toBeNull();
    const book = await read(
      await buildCompanyWorkbook({
        searchName: "S",
        criteria,
        run,
        relevant: [company({ name: "@SUM(A1)" })],
      }),
    );
    expect(book.getWorksheet("Companies")!.getCell("A2").value).toBe("'@SUM(A1)");
  });

  it("adds a Contacts sheet with source and retrieval date, and escapes formula-like values", async () => {
    const contact = {
      contactId: "k1",
      companyId: "c1",
      companyName: "Zoho Partner Ltd",
      companyDomain: "zp.example",
      firstName: "Asha",
      lastName: '=HYPERLINK("x")',
      revealed: true,
      title: "CEO",
      seniority: "c_suite",
      hasEmail: true,
      email: "asha@zp.example",
      emailStatus: "verified",
      linkedinUrl: "http://www.linkedin.com/in/asha",
      city: "Pune",
      country: "India",
      revealedAt: new Date("2026-11-29T10:00:00Z"),
      rank: 1,
    };
    const book = await read(
      await buildCompanyWorkbook({
        searchName: "S",
        criteria,
        run,
        relevant: [company()],
        contacts: [contact],
      }),
    );
    const sheet = book.getWorksheet("Contacts")!;
    const header = (sheet.getRow(1).values as unknown[]).slice(1);
    expect(header).toContain("Email");
    const row = new Map(header.map((h, i) => [h, sheet.getRow(2).getCell(i + 1).value]));
    expect(row.get("Email")).toBe("asha@zp.example");
    expect(row.get("Source")).toBe("Apollo.io");
    expect(row.get("Retrieved On")).toBe("2026-11-29");
    expect(String(row.get("Last Name")).startsWith("=")).toBe(false);

    const none = await read(
      await buildCompanyWorkbook({ searchName: "S", criteria, run, relevant: [company()] }),
    );
    expect(none.getWorksheet("Contacts")).toBeUndefined();
  });
});
