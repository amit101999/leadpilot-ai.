import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { openApp, waitForHydratedForm } from "./helpers";

/**
 * Company Leads end to end on the browser tests' fake Apollo (tests/fakes/fake-apollo.ts): define a search in
 * the form, run it with a small target, watch it finish, and download the Excel file.
 */
test("creates a company search, runs it to its target and downloads the Excel file", async ({ page }) => {
  await openApp(page);
  const name = `E2E Zoho partners ${randomUUID().slice(0, 4)}`;

  await page.goto("/companies/new");
  await waitForHydratedForm(page);
  await page.getByLabel("Name / category", { exact: true }).fill(name);
  const tags = page.getByLabel("Keyword tags", { exact: true });
  await tags.fill("zoho");
  await tags.press("Enter");
  const mustMention = page.getByLabel("Must mention", { exact: true });
  await mustMention.fill("zoho");
  await mustMention.press("Enter");
  await page.getByRole("button", { name: "Create search" }).click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("zoho (at least 1)")).toBeVisible();
  await page.getByLabel("Relevant companies to collect").fill("5");
  await expect(page.getByText(/at most 11 Apollo credits/)).toBeVisible();
  await page.getByRole("button", { name: "Start search" }).click();

  await expect(page).toHaveURL(/\/companies\/runs\//);
  await expect(page.getByText("Collected the requested number of companies.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("table", { name: /Relevant companies/ }).getByRole("row")).toHaveCount(6);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(/^companies-e2e-zoho-partners-.*\.xlsx$/);

  // Contacts: find (free), then reveal one person's work email (1 credit).
  await page.getByRole("button", { name: "Find contacts (free)" }).click();
  const contacts = page.getByRole("table", { name: "Contacts at the relevant companies" });
  await expect(contacts.getByRole("row").nth(1)).toContainText("Chief Executive Officer", {
    timeout: 20_000,
  });
  await contacts.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Reveal 1 selected (1 credit)" }).click();
  await expect(contacts.getByRole("link", { name: /^asha\.rao@/ })).toBeVisible({ timeout: 20_000 });

  // The list shows the run's result against its target.
  await page.goto("/companies");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("5 / 5");
});

test("Apollo Usage shows the live balance and LeadPilot's spend", async ({ page }) => {
  await openApp(page);
  await page.goto("/apollo-usage");
  await expect(page.getByRole("heading", { name: "Apollo Usage" })).toBeVisible();
  // The browser tests' fake Apollo reports a 1,000-credit cycle.
  await expect(page.getByText(/left of 1,000/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rate limits (Apollo account)" })).toBeVisible();
});
