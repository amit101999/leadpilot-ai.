import { Badge, type BadgeTone } from "@/components/ui/badge";
import { groupRuleChecks, type CheckVerdict, type StoredCheck } from "@/modules/qualification/rule-groups";

const VERDICT: Record<CheckVerdict, { tone: BadgeTone; label: string }> = {
  PASS: { tone: "success", label: "Pass" },
  FAIL: { tone: "danger", label: "Fail" },
  REVIEW: { tone: "warning", label: "Review" },
  SOFT: { tone: "warning", label: "Lowers score" },
  UNKNOWN: { tone: "neutral", label: "Unknown" },
};

/** One-line summary of why a job has no AI assessment. */
function summaryFor(status: string, reasons: string[]): string {
  if (reasons.some((r) => r.startsWith("Not evaluated:")))
    return "This job passed the rules but was not scored by AI: the profile's per-run AI limit was reached.";
  if (status === "FILTERED_OUT")
    return "This job was rejected by the profile's rules, so it was not sent to AI scoring.";
  if (status === "NEEDS_REVIEW")
    return "The rules could not decide on this job (missing data), so it was set aside for review instead of AI scoring.";
  return "This job has no AI assessment. These are the profile's rule results for it.";
}

/**
 * Assessment for a job the AI did not score: the run's decision and every rule result, grouped like the AI
 * dimension cards. Built only from the stored rule results, so it costs nothing and works for old runs.
 */
export function RuleAssessment({
  status,
  reasons,
  checks,
}: {
  status: string;
  reasons: string[];
  checks: StoredCheck[];
}) {
  const groups = groupRuleChecks(checks);
  return (
    <div className="flex flex-col gap-4 px-4 py-4 text-sm">
      <p>{summaryFor(status, reasons)}</p>
      {reasons.length > 0 && (
        <div>
          <h3 className="font-medium">Decision</h3>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {groups.length === 0 ? (
        <p className="text-muted">No rule results were recorded for this job.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {groups.map((group) => {
            const percent = Math.round((group.passed / group.total) * 100);
            return (
              <li key={group.key} className="rounded-control border border-line p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{group.label}</span>
                  <span className="tabular font-semibold">
                    {group.passed}/{group.total} passed
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-sunken" aria-hidden>
                  <div className="h-1.5 rounded-full bg-accent" style={{ width: `${percent}%` }} />
                </div>
                <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
                  {group.checks.map((check) => (
                    <li key={check.rule} className="flex items-start justify-between gap-3">
                      <span>{check.message}</span>
                      <Badge tone={VERDICT[check.verdict].tone}>{VERDICT[check.verdict].label}</Badge>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
