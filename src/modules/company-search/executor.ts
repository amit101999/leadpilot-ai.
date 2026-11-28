import { after } from "next/server";
import { and, inArray, isNull, lt, or } from "drizzle-orm";
import type { Database } from "@/lib/database/client";
import { getDb } from "@/lib/database/client";
import { companySearchRuns } from "@/lib/database/schema";
import { logger } from "@/lib/logging/logger";
import { getProviders } from "@/modules/providers";
import { runCompanySearch } from "./runner";

/** Runs a company search in this process after the HTTP response is sent (same pattern as runs/executor). */
export function dispatchCompanySearch(runId: string): void {
  const work = async () => {
    try {
      await runCompanySearch(getDb(), getProviders(), runId);
    } catch (error) {
      logger.error({ company_run_id: runId, err: error }, "Company search run crashed");
    }
  };
  try {
    after(work);
  } catch {
    // No request scope (start-up recovery): run in the background.
    void work();
  }
}

/**
 * Start-up recovery: runs that were queued or running when the process stopped (deploy, restart, Render's free
 * plan sleeping) are picked up again once their lease has expired, so nobody has to press Resume.
 */
export async function recoverCompanySearchRuns(
  db: Database,
  dispatch: (runId: string) => void = dispatchCompanySearch,
): Promise<number> {
  const stuck = await db
    .select({ id: companySearchRuns.id })
    .from(companySearchRuns)
    .where(
      and(
        inArray(companySearchRuns.status, ["QUEUED", "RUNNING"]),
        or(isNull(companySearchRuns.leaseExpiresAt), lt(companySearchRuns.leaseExpiresAt, new Date())),
      ),
    )
    .limit(50);
  for (const run of stuck) dispatch(run.id);
  return stuck.length;
}
