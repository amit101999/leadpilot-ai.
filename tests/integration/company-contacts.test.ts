import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/company-search/executor", async (orig) => {
  const real = await orig<typeof import("@/modules/company-search/executor")>();
  return { ...real, dispatchCompanySearch: () => undefined };
});

import { getDb } from "@/lib/database/client";
import { apolloCalls, companyContacts, companySearchRuns } from "@/lib/database/schema";
import {
  addSuppression,
  deleteContact,
  listRunContacts,
  purgeStaleContacts,
  recoverContactJobs,
  startFindContacts,
  startRevealContacts,
} from "@/modules/company-search/contacts";
import { exportRunWorkbook } from "@/modules/company-search/export-xlsx";
import { runCompanySearch } from "@/modules/company-search/runner";
import { createSearch, startRun, type SearchInput } from "@/modules/company-search/service";
import { getProviders, type Providers } from "@/modules/providers";
import { FakeApollo, fakeCompanies } from "../fakes/fake-apollo";
import { createUser } from "./helpers";

const zoho: SearchInput = {
  name: "Zoho partners",
  criteria: {
    apollo: { keywordTags: ["zoho"] },
    relevance: { mustMatch: ["zoho"] },
    contacts: { seniorities: ["founder", "c_suite", "director"], perCompany: 2 },
  },
  defaultMaxResults: 4,
};

let apollo: FakeApollo;
let providers: Providers;
beforeEach(() => {
  apollo = new FakeApollo(fakeCompanies(30, "zoho", `c${randomUUID().slice(0, 6)}-`));
  providers = { ...getProviders(), companies: apollo };
});

async function finishedRun(input: SearchInput = zoho) {
  const user = await createUser("OPERATOR");
  const actor = { id: user.id, role: user.role };
  const search = await createSearch(getDb(), actor, input);
  const { run } = await startRun(getDb(), actor, search.id, { idempotencyKey: randomUUID(), maxResults: 4 });
  await runCompanySearch(getDb(), providers, run.id);
  return { actor, runId: run.id };
}

/** Background jobs run after the call returns; wait until the run's contact status settles. */
async function settled(runId: string) {
  for (let i = 0; i < 100; i++) {
    const [run] = await getDb().select().from(companySearchRuns).where(eq(companySearchRuns.id, runId));
    if (!["FINDING", "REVEALING"].includes(run!.contactsStatus)) return run!;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("contact job did not finish");
}

describe("finding contacts (free)", () => {
  it("finds the configured people at each relevant company without revealing emails or spending credits", async () => {
    const { actor, runId } = await finishedRun();
    const creditsBefore = apollo.credits;
    await startFindContacts(getDb(), actor, runId, providers);
    const run = await settled(runId);

    expect(run).toMatchObject({ contactsStatus: "FOUND", contactsFound: 8, contactCredits: 0 }); // 4 companies × 2
    expect(apollo.credits).toBe(creditsBefore);
    const people = await listRunContacts(getDb(), actor, runId);
    expect(people).toHaveLength(8);
    expect(people.every((p) => !p.revealed && p.email === null)).toBe(true);
    expect(people[0]).toMatchObject({
      firstName: "Asha",
      lastName: "R***o",
      title: "Chief Executive Officer",
    });
    expect(people.map((p) => p.title)).not.toContain("Sales Manager"); // not in the chosen seniorities
  });

  it("allows only one contact job per run at a time", async () => {
    const { actor, runId } = await finishedRun();
    await getDb()
      .update(companySearchRuns)
      .set({ contactsStatus: "FINDING", contactsUpdatedAt: new Date() })
      .where(eq(companySearchRuns.id, runId));
    await expect(startFindContacts(getDb(), actor, runId, providers)).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
  });
});

describe("revealing contacts (paid)", () => {
  it("reveals full names and work emails, never more people than the credits allowed, and records the charge", async () => {
    const { actor, runId } = await finishedRun();
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);

    const started = await startRevealContacts(getDb(), actor, runId, { maxCredits: 3 }, providers);
    expect(started.people).toBe(3);
    const run = await settled(runId);
    expect(run).toMatchObject({ contactsStatus: "DONE", contactsRevealed: 3, contactCredits: 3 });

    const people = await listRunContacts(getDb(), actor, runId);
    const revealed = people.filter((p) => p.revealed);
    expect(revealed).toHaveLength(3);
    expect(revealed[0]).toMatchObject({ lastName: "Rao", emailStatus: "verified" });
    expect(revealed[0]!.email).toMatch(/^asha\.rao@/);
    const ledger = await getDb()
      .select()
      .from(apolloCalls)
      .where(eq(apolloCalls.endpoint, "/people/bulk_match"));
    expect(ledger.reduce((sum, c) => sum + (c.runId === runId ? c.credits : 0), 0)).toBe(3);
  });

  it("reveals only the people picked", async () => {
    const { actor, runId } = await finishedRun();
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);
    const picked = (await listRunContacts(getDb(), actor, runId)).slice(1, 2).map((p) => p.contactId);
    await startRevealContacts(getDb(), actor, runId, { contactIds: picked, maxCredits: 10 }, providers);
    await settled(runId);
    const people = await listRunContacts(getDb(), actor, runId);
    expect(people.filter((p) => p.revealed).map((p) => p.contactId)).toEqual(picked);
  });

  it("refuses when there is nobody left to reveal", async () => {
    const { actor, runId } = await finishedRun();
    await expect(
      startRevealContacts(getDb(), actor, runId, { maxCredits: 5 }, providers),
    ).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
  });
});

describe("personal-data safeguards", () => {
  it("never looks up, shows or reveals people at a do-not-contact domain or address", async () => {
    const { actor, runId } = await finishedRun();
    const companies = [
      ...new Set(apollo.calls.filter((c) => c.endpoint === "enrich").flatMap((c) => c.domains ?? [])),
    ];
    await addSuppression(getDb(), actor, { value: companies[0]! });
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);
    const people = await listRunContacts(getDb(), actor, runId);
    expect(people.some((p) => p.companyDomain === companies[0])).toBe(false);

    await startRevealContacts(getDb(), actor, runId, { maxCredits: 1 }, providers);
    await settled(runId);
    const first = (await listRunContacts(getDb(), actor, runId)).find((p) => p.revealed)!;
    await addSuppression(getDb(), actor, { value: first.email! });
    expect((await listRunContacts(getDb(), actor, runId)).some((p) => p.contactId === first.contactId)).toBe(
      false,
    );
  });

  it("deletes a person on request, only through a run the user can see", async () => {
    const { actor, runId } = await finishedRun();
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);
    const person = (await listRunContacts(getDb(), actor, runId))[0]!;
    const stranger = await createUser("OPERATOR");
    await expect(
      deleteContact(getDb(), { id: stranger.id, role: stranger.role }, runId, person.contactId),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await deleteContact(getDb(), actor, runId, person.contactId);
    const left = await getDb().select().from(companyContacts).where(eq(companyContacts.id, person.contactId));
    expect(left).toHaveLength(0);
  });

  it("deletes people unused for 12 months, and marks interrupted jobs instead of leaving them busy", async () => {
    const { actor, runId } = await finishedRun();
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);
    const person = (await listRunContacts(getDb(), actor, runId))[0]!;
    await getDb()
      .update(companyContacts)
      .set({ lastUsedAt: new Date(Date.now() - 400 * 86_400_000) })
      .where(eq(companyContacts.id, person.contactId));
    expect(await purgeStaleContacts(getDb())).toBeGreaterThanOrEqual(1);

    await getDb()
      .update(companySearchRuns)
      .set({ contactsStatus: "REVEALING", contactsUpdatedAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(companySearchRuns.id, runId));
    expect(await recoverContactJobs(getDb())).toBeGreaterThanOrEqual(1);
    const [run] = await getDb().select().from(companySearchRuns).where(eq(companySearchRuns.id, runId));
    expect(run).toMatchObject({
      contactsStatus: "FAILED",
      contactsError: expect.stringContaining("Interrupted"),
    });
  });
});

describe("exporting contacts", () => {
  it("adds revealed people to the Excel file, never anyone on the do-not-contact list", async () => {
    const { actor, runId } = await finishedRun();
    await startFindContacts(getDb(), actor, runId, providers);
    await settled(runId);
    await startRevealContacts(getDb(), actor, runId, { maxCredits: 3 }, providers);
    await settled(runId);
    const revealed = (await listRunContacts(getDb(), actor, runId)).filter((p) => p.revealed);
    await addSuppression(getDb(), actor, { value: revealed[0]!.email! });

    const { buffer } = await exportRunWorkbook(getDb(), actor, runId, { includeIrrelevant: false });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = book.getWorksheet("Contacts")!;
    const emails: unknown[] = [];
    sheet.eachRow((row, n) => n > 1 && emails.push(row.getCell(7).value));
    expect(emails).toHaveLength(2);
    expect(emails).not.toContain(revealed[0]!.email);
  });
});
