import { sql } from "drizzle-orm";
import { env } from "@/lib/configuration/env";
import type { DbExecutor } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";

/** The ai_calls purposes that count against the Proposal Studio cap. */
export const PROPOSAL_PURPOSES = ["PROJECT_EMBEDDING", "SOURCE_EMBEDDING", "DRAFT", "REFINE"] as const;

const purposeList = sql.join(
  PROPOSAL_PURPOSES.map((p) => sql`${p}`),
  sql`, `,
);

/** Cap in micro-USD from AI_DRAFT_MONTHLY_CAP_USD (whole cents are enough precision for a cap). */
export function monthlyCapMicroUsd(): bigint {
  return BigInt(Math.round(env().AI_DRAFT_MONTHLY_CAP_USD * 100)) * 10_000n;
}

/** Proposal Studio spend in the current UTC calendar month, in micro-USD. Unpriced calls count as zero. */
export async function monthSpendMicroUsd(db: DbExecutor): Promise<bigint> {
  const [row] = await db.execute(sql`
    select coalesce(sum(cost_micro_usd), 0)::text as cost from ai_calls
    where provider <> 'mock'
      and purpose in (${purposeList})
      and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'`);
  return BigInt(String(row?.cost ?? "0"));
}

export async function getBudget(db: DbExecutor) {
  const spent = await monthSpendMicroUsd(db);
  const cap = monthlyCapMicroUsd();
  return { spentMicroUsd: spent, capMicroUsd: cap, exceeded: spent >= cap };
}

/**
 * Blocks a new Proposal Studio call once this month's spend has reached the cap. Checked before each call, so
 * calls already in flight can overshoot the cap by at most their own cost.
 */
export async function assertWithinBudget(db: DbExecutor): Promise<void> {
  const budget = await getBudget(db);
  if (budget.exceeded) {
    throw new AppError(
      "BUDGET_EXCEEDED",
      `This month's Proposal Studio AI budget ($${env().AI_DRAFT_MONTHLY_CAP_USD}) is used up. ` +
        "Raise AI_DRAFT_MONTHLY_CAP_USD or wait for next month.",
    );
  }
}
