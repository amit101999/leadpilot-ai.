import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, FitLevelBadge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { ClientCard } from "@/components/jobs/client-card";
import { Facts, known } from "@/components/ui/facts";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { isSafeLinkHref } from "@/lib/security/url";
import { formatMoney, shortId } from "@/lib/ui/format";
import { uuidParam } from "@/lib/validation/common";
import { getJobDetail } from "@/modules/jobs/queries";

export const metadata: Metadata = { title: "Job details" };

interface Job {
  id: string;
  source: string;
  sourceJobId: string;
  title: string;
  description: string;
  jobUrl: string | null;
  budgetType: string;
  budgetAmount: string | null;
  budgetMax: string | null;
  hourlyMin: string | null;
  hourlyMax: string | null;
  currency: string | null;
  paymentVerified: boolean | null;
  clientRating: string | null;
  clientHires: number | null;
  clientTotalSpent: string | null;
  clientCountry: string | null;
  skills: string[];
  category: string | null;
  postedAt: Date | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  subcategory: string | null;
  experienceLevel: string | null;
  duration: string | null;
  workload: string | null;
  personsToHire: number | null;
  proposalsTier: string | null;
  connectsCost: number | null;
  featured: boolean | null;
  invitesSent: number | null;
  interviewing: number | null;
  offersMade: number | null;
  hiresMade: number | null;
  workflowStatus: string | null;
  preferredQualifications: Record<string, string | number | boolean | null> | null;
  detailsFetchedAt: Date | null;
  sourceMetadata?: Record<string, unknown> | null;
}

/** "min_job_success_score" -> "Min job success score". */
const qualificationLabel = (key: string) => {
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
interface CheckResult {
  rule: string;
  outcome: string;
  message: string;
}
interface RunJob {
  runId: string;
  processingStatus: string;
  hardCheckResults: CheckResult[];
  rejectionReasons: string[];
  notificationNote: string | null;
  runCreatedAt: Date;
  runStatus: string;
  profileName: string;
}
interface DimensionDetail {
  evidence: string[];
  explanation: string;
  missing_information: string[];
}
interface Qualification {
  runId: string;
  score: number | null;
  tier: "HOT" | "WARM" | "COLD" | null;
  fitScore: number | null;
  potentialScore: number | null;
  dimensionScores: Record<string, number> | null;
  decision: string;
  decisionReasons: string[];
  promptVersion: string;
  rubricVersion: string;
  modelIdentifier: string;
  evidence: {
    potential?: {
      signals: { competition: number; client: number; budget: number; longTerm: number };
      reasons: string[];
    };
    dimensionDetails?: Record<string, DimensionDetail>;
    skillMatches?: string[];
    scopeSummary?: string;
    positiveSignals?: string[];
    reasoningSummary?: string;
    priorityCountry?: string;
    priorityBonus?: number;
  };
  riskFlags: Array<{ code: string; severity: string; evidence?: string }>;
  missingInformation: string[];
  attempts: number;
  error: string | null;
  evaluatedAt: Date;
}
interface NotificationRow {
  id: string;
  runId: string;
  status: string;
  attempts: number;
  messagePreview: string;
  sentAt: Date | null;
  lastError: string | null;
  recipientLabel: string;
}
interface Attempt {
  notificationId: string;
  attemptNumber: number;
  outcome: string;
  httpStatus: number | null;
  error: string | null;
  manual: boolean;
  startedAt: Date;
}

const DIMENSION_LABELS: Record<string, string> = {
  skill_alignment: "Skill alignment",
  scope_fit: "Scope and service fit",
  description_clarity: "Description clarity",
  client_credibility: "Client credibility",
  overall_relevance: "Overall relevance",
};

const OUTCOME_TONE: Record<string, BadgeTone> = {
  PASS: "success",
  FAIL: "danger",
  UNKNOWN: "warning",
  NOT_APPLICABLE: "neutral",
};
const OUTCOME_LABEL: Record<string, string> = {
  PASS: "Pass",
  FAIL: "Fail",
  UNKNOWN: "Unknown",
  NOT_APPLICABLE: "Not applicable",
};
const SEVERITY_TONE: Record<string, BadgeTone> = { LOW: "neutral", MEDIUM: "warning", HIGH: "danger" };

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  const parsed = uuidParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  let detail;
  try {
    detail = await getJobDetail(getDb(), actor, parsed.data);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  // Rows come from raw SQL (camel-cased); these shapes mirror the jobs, run_jobs, qualifications,
  // notifications and notification_attempts tables.
  const job = detail.job as unknown as Job;
  const runs = detail.runs as unknown as RunJob[];
  const qualifications = detail.qualifications as unknown as Qualification[];
  const notifications = detail.notifications as unknown as NotificationRow[];
  const attempts = detail.attempts as unknown as Attempt[];
  const latestRun = runs[0];
  const latest = qualifications[0];

  const fromUpworkSync = (job.sourceMetadata as { origin?: string } | null)?.origin === "upwork-mcp";
  const preferred = Object.entries(job.preferredQualifications ?? {});
  const budget =
    job.budgetType === "HOURLY"
      ? `${formatMoney(job.hourlyMin, job.currency)}–${formatMoney(job.hourlyMax, job.currency)} per hour`
      : job.budgetMax
        ? `${formatMoney(job.budgetAmount, job.currency)}–${formatMoney(job.budgetMax, job.currency)} (the lower bound is used)`
        : formatMoney(job.budgetAmount, job.currency);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-muted">
          <Link href="/jobs" className="hover:text-ink hover:underline">
            All Jobs
          </Link>
        </p>
        <h1 className="max-w-3xl text-2xl leading-tight font-semibold">{job.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>
            {job.source}, {job.sourceJobId}
          </span>

          {latestRun && <StatusBadge status={latestRun.processingStatus} />}
          {isSafeLinkHref(job.jobUrl) ? (
            <>
              <a
                href={job.jobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
              >
                <ExternalLink className="size-4" />
                Open original posting
              </a>
              <CopyButton value={job.jobUrl} label="Copy job link" />
            </>
          ) : (
            <span>No valid job link from the source</span>
          )}
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel
          id="facts"
          title="Job facts"
          description="As supplied by the job source. Unknown means the source did not say."
        >
          <Facts
            rows={[
              ["Budget", budget],
              [
                "Payment verified",
                job.paymentVerified === null ? "Unknown" : job.paymentVerified ? "Yes" : "No",
              ],
              ["Client rating", job.clientRating ?? "Unknown"],
              ["Client hires", job.clientHires ?? "Unknown"],
              ["Client spend", job.clientTotalSpent ? formatMoney(job.clientTotalSpent, "USD") : "Unknown"],
              ["Client country", job.clientCountry ?? "Unknown"],
              [
                "Skills",
                job.skills.length ? (
                  <span className="flex flex-wrap gap-1">
                    {job.skills.map((s) => (
                      <Badge key={s}>{s}</Badge>
                    ))}
                  </span>
                ) : (
                  "None listed"
                ),
              ],
              ["Category", job.category ?? "Unknown"],
              ["Posted", <Time key="posted" value={job.postedAt} fallback="Unknown" />],
              ["First found", <Time key="first" value={job.firstSeenAt} />],
              ["Last seen", <Time key="last" value={job.lastSeenAt} />],
            ]}
          />
        </Panel>

        <Panel
          id="description"
          title="Description"
          description="Text from the job posting, shown exactly as received."
        >
          <p className="max-h-[28rem] overflow-y-auto px-4 py-4 text-sm whitespace-pre-wrap">
            {job.description || "The source supplied no description."}
          </p>
        </Panel>
      </div>

      {fromUpworkSync && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel
            id="posting"
            title="Posting details"
            description={
              job.detailsFetchedAt
                ? "Imported by the Upwork sync with the posting's full details."
                : "Imported by the Upwork sync from search results only."
            }
          >
            <Facts
              rows={[
                ["Subcategory", known(job.subcategory)],
                ["Experience level", known(job.experienceLevel)],
                ["Expected duration", known(job.duration)],
                ["Workload", known(job.workload)],
                ["Freelancers to hire", known(job.personsToHire)],
                ["Proposals so far", known(job.proposalsTier)],
                ["Invites sent", known(job.invitesSent)],
                ["Interviewing", known(job.interviewing)],
                ["Offers made", known(job.offersMade)],
                ["Hired on this job", known(job.hiresMade)],
                ["Posting status", known(job.workflowStatus)],
                ["Connects to apply", known(job.connectsCost)],
                ["Featured", job.featured === null ? "Unknown" : job.featured ? "Yes" : "No"],
                [
                  "Preferred qualifications",
                  preferred.length ? (
                    <ul className="flex flex-col gap-0.5">
                      {preferred.map(([key, value]) => (
                        <li key={key}>
                          {qualificationLabel(key)}: {String(value)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "None stated"
                  ),
                ],
                ["Details fetched", <Time key="details" value={job.detailsFetchedAt} fallback="Not yet" />],
              ]}
            />
          </Panel>
          <ClientCard client={detail.client} />
        </div>
      )}

      <Panel
        id="assessment"
        title="Lead assessment"
        description={
          latest
            ? "From the latest evaluation. The lead score blends the AI fit score (from the dimension scores and the profile's weights) with the rule-based Potential score."
            : undefined
        }
        actions={
          latest && (
            <>
              <span className="tabular text-xl font-semibold">
                {latest.score ?? "–"}
                <span className="text-sm font-normal text-muted">/100</span>
              </span>
              <FitLevelBadge score={latest.score} />
              <StatusBadge status={latest.tier ?? latest.decision} />
            </>
          )
        }
      >
        {!latest ? (
          <EmptyState title="Not evaluated by AI">
            Jobs that fail a rule are rejected before AI scoring, so they have no assessment.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-4 px-4 py-4 text-sm">
            {latest.error && <p className="text-danger">AI error: {latest.error}</p>}
            {latest.evidence.reasoningSummary && <p>{latest.evidence.reasoningSummary}</p>}
            {latest.fitScore !== null && latest.potentialScore !== null && (
              <div>
                <h3 className="font-medium">Score</h3>
                <p className="tabular text-muted">
                  AI fit {latest.fitScore}/100 · Potential {latest.potentialScore}/100
                  {latest.evidence.potential && (
                    <>
                      {" "}
                      (competition {latest.evidence.potential.signals.competition}/25, client{" "}
                      {latest.evidence.potential.signals.client}/25, budget fit{" "}
                      {latest.evidence.potential.signals.budget}/25, long-term{" "}
                      {latest.evidence.potential.signals.longTerm}/25)
                    </>
                  )}
                </p>
                {latest.evidence.potential && latest.evidence.potential.reasons.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-muted">
                    {latest.evidence.potential.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {latest.evidence.priorityBonus ? (
              <p className="text-muted">
                The score includes a +{latest.evidence.priorityBonus} priority-country bonus (
                {latest.evidence.priorityCountry}).
              </p>
            ) : null}
            {latest.decisionReasons.length > 0 && (
              <div>
                <h3 className="font-medium">Decision</h3>
                <ul className="mt-1 list-disc pl-5 text-muted">
                  {latest.decisionReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {latest.dimensionScores && (
              <ul className="grid gap-4 md:grid-cols-2">
                {Object.entries(DIMENSION_LABELS).map(([key, label]) => {
                  const value = latest.dimensionScores?.[key];
                  const detail = latest.evidence.dimensionDetails?.[key];
                  // Models sometimes repeat the explanation as evidence; show each statement once.
                  const evidence = (detail?.evidence ?? []).filter((e) => e !== detail?.explanation);
                  return (
                    <li key={key} className="rounded-control border border-line p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{label}</span>
                        <span className="tabular font-semibold">{value ?? "–"}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-sunken" aria-hidden>
                        <div className="h-1.5 rounded-full bg-accent" style={{ width: `${value ?? 0}%` }} />
                      </div>
                      {detail?.explanation && <p className="mt-2 text-[13px]">{detail.explanation}</p>}
                      {evidence.length ? (
                        <ul className="mt-1 list-disc pl-5 text-[13px] text-muted">
                          {evidence.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      ) : null}
                      {detail?.missing_information?.length ? (
                        <p className="mt-1 text-[13px] text-warning">
                          Missing: {detail.missing_information.join("; ")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {latest.riskFlags.length > 0 && (
              <div>
                <h3 className="font-medium">Risk flags</h3>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {latest.riskFlags.map((flag) => (
                    <li key={flag.code} className="flex flex-wrap items-start gap-2">
                      <Badge tone={SEVERITY_TONE[flag.severity] ?? "neutral"}>
                        {flag.severity.charAt(0) + flag.severity.slice(1).toLowerCase()}
                      </Badge>
                      <span className="font-medium">{flag.code.replace(/_/g, " ").toLowerCase()}</span>
                      {flag.evidence && <span className="text-muted">{flag.evidence}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {latest.missingInformation.length > 0 && (
              <p className="text-muted">
                Information the AI could not find: {latest.missingInformation.join("; ")}
              </p>
            )}
            <p className="text-[13px] text-muted">
              Model {latest.modelIdentifier}, prompt {latest.promptVersion}, rubric {latest.rubricVersion},{" "}
              {latest.attempts} {latest.attempts === 1 ? "attempt" : "attempts"}, evaluated{" "}
              <Time value={latest.evaluatedAt} />.
            </p>
          </div>
        )}
      </Panel>

      <Panel
        id="checks"
        title="Rule checks"
        description={
          latestRun ? (
            <>
              From run{" "}
              <Link href={`/history/${latestRun.runId}`} className="text-accent hover:underline">
                {shortId(latestRun.runId)}
              </Link>
              . Unknown means the source did not provide the data needed to check the rule.
            </>
          ) : undefined
        }
      >
        {!latestRun || latestRun.hardCheckResults.length === 0 ? (
          <EmptyState title="No rule checks recorded" />
        ) : (
          <ul className="divide-y divide-line">
            {latestRun.hardCheckResults.map((check) => (
              <li key={check.rule} className="flex items-start justify-between gap-4 px-4 py-2.5 text-[13px]">
                <span>{check.message}</span>
                <Badge tone={OUTCOME_TONE[check.outcome] ?? "neutral"}>
                  {OUTCOME_LABEL[check.outcome] ?? check.outcome}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="runs" title="Runs that checked this job">
          <ul className="divide-y divide-line">
            {runs.map((run) => (
              <li key={run.runId} className="flex items-start justify-between gap-4 px-4 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <Link href={`/history/${run.runId}`} className="font-medium text-accent hover:underline">
                    Run {shortId(run.runId)}
                  </Link>
                  <span className="text-muted">
                    , {run.profileName}, <Time value={run.runCreatedAt} />
                  </span>
                  {run.rejectionReasons.length > 0 && (
                    <p className="text-muted">{run.rejectionReasons.join("; ")}</p>
                  )}
                  {run.notificationNote && <p className="text-muted">Alert: {run.notificationNote}</p>}
                </div>
                <StatusBadge status={run.processingStatus} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel id="alerts" title="Alerts" description="Sent means the mail server accepted the e-mail.">
          {notifications.length === 0 ? (
            <EmptyState title="No alert for this job" />
          ) : (
            <ul className="divide-y divide-line">
              {notifications.map((n) => (
                <li key={n.id} className="flex flex-col gap-1 px-4 py-3 text-[13px]">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-medium">To {n.recipientLabel}</span>
                    <StatusBadge status={n.status} />
                  </div>
                  <p className="text-muted">
                    {n.attempts} {n.attempts === 1 ? "attempt" : "attempts"}
                    {n.sentAt && (
                      <>
                        , sent <Time value={n.sentAt} />
                      </>
                    )}
                  </p>
                  {n.lastError && <p className="text-danger">{n.lastError}</p>}
                  <ol className="mt-1 list-decimal pl-5 text-muted">
                    {attempts
                      .filter((a) => a.notificationId === n.id)
                      .map((a) => (
                        <li key={a.attemptNumber}>
                          <Time value={a.startedAt} /> {a.manual ? "manual retry" : "automatic"}:{" "}
                          {OUTCOME_LABEL[a.outcome] ?? a.outcome.replace(/_/g, " ").toLowerCase()}
                          {a.httpStatus ? ` (HTTP ${a.httpStatus})` : ""}
                          {a.error ? `, ${a.error}` : ""}
                        </li>
                      ))}
                  </ol>
                  <details>
                    <summary className="cursor-pointer text-muted hover:text-ink">Message preview</summary>
                    <p className="mt-1 whitespace-pre-wrap">{n.messagePreview}</p>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
