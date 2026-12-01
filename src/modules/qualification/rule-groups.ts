import type { CheckEffect, CheckOutcome, HardRule } from "./hard-filters";

/** A rule result as stored in run_jobs.hard_check_results (older rows may lack `effect` or `soft`). */
export interface StoredCheck {
  rule: string;
  outcome: string;
  message: string;
  effect?: string;
  soft?: boolean;
}

/** How one check reads to the user. */
export type CheckVerdict = "PASS" | "FAIL" | "REVIEW" | "SOFT" | "UNKNOWN";

export interface RuleGroupCheck {
  rule: string;
  message: string;
  verdict: CheckVerdict;
}

export interface RuleGroup {
  key: string;
  label: string;
  checks: RuleGroupCheck[];
  passed: number;
  /** Checks that ran (not-applicable ones are left out). */
  total: number;
}

const GROUPS: Array<{ key: string; label: string; rules: HardRule[] }> = [
  { key: "budget", label: "Budget and job type", rules: ["JOB_TYPE", "CURRENCY", "BUDGET"] },
  {
    key: "client",
    label: "Client",
    rules: [
      "PAYMENT_VERIFIED",
      "CLIENT_RATING",
      "CLIENT_HIRES",
      "CLIENT_SPEND",
      "CLIENT_LOCATION",
      "CLIENT_HIRE_RATE",
      "ALREADY_HIRED",
    ],
  },
  { key: "competition", label: "Competition", rules: ["PROPOSALS", "INTERVIEWING", "INVITES"] },
  {
    key: "skills",
    label: "Skills and keywords",
    rules: [
      "CATEGORY",
      "REQUIRED_SKILLS",
      "INCLUDE_KEYWORDS",
      "EXCLUDE_KEYWORDS",
      "REQUIRED_COMBINATIONS",
      "KEYWORD_COVERAGE",
    ],
  },
  {
    key: "data",
    label: "Job data and source",
    rules: [
      "SOURCE_AUTHORIZED",
      "STABLE_IDENTIFIER",
      "VALID_URL",
      "DATA_SUFFICIENCY",
      "NOT_PREVIOUSLY_NOTIFIED",
    ],
  },
];

function verdictOf(check: StoredCheck): CheckVerdict | null {
  const outcome = check.outcome as CheckOutcome;
  const effect = check.effect as CheckEffect | undefined;
  if (outcome === "NOT_APPLICABLE") return null;
  if (outcome === "PASS") return "PASS";
  if (check.soft && effect === "CONTINUE") return "SOFT";
  if (effect === "REVIEW") return "REVIEW";
  if (outcome === "FAIL") return "FAIL";
  // UNKNOWN that did not stop the job (policy "continue"), or an old row without an effect.
  return effect === "REJECT" ? "FAIL" : "UNKNOWN";
}

/** Groups a job's stored rule results into display sections; empty groups are dropped. */
export function groupRuleChecks(checks: StoredCheck[]): RuleGroup[] {
  const known = new Set<string>(GROUPS.flatMap((g) => g.rules));
  const groups = GROUPS.map((g) => ({ key: g.key, label: g.label, rules: g.rules as string[] }));
  const leftover = checks.filter((c) => !known.has(c.rule)).map((c) => c.rule);
  if (leftover.length > 0) groups.push({ key: "other", label: "Other rules", rules: leftover });

  return groups
    .map(({ key, label, rules }) => {
      const groupChecks = checks
        .filter((c) => rules.includes(c.rule))
        .flatMap((c) => {
          const verdict = verdictOf(c);
          return verdict ? [{ rule: c.rule, message: c.message, verdict }] : [];
        });
      return {
        key,
        label,
        checks: groupChecks,
        passed: groupChecks.filter((c) => c.verdict === "PASS").length,
        total: groupChecks.length,
      };
    })
    .filter((g) => g.total > 0);
}
