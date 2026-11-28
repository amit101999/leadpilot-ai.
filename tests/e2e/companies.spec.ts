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

  // The list shows the run's result against its target.
  await page.goto("/companies");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("5 / 5");
});
