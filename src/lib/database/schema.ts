import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums. Values are mirrored as TypeScript unions in src/types/domain.ts.
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", ["ADMIN", "OPERATOR", "VIEWER"]);
export const userStatus = pgEnum("user_status", ["ACTIVE", "DISABLED"]);

export const runStatus = pgEnum("run_status", [
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
  "CANCELLED",
  "BLOCKED_SOURCE",
]);

export const runStage = pgEnum("run_stage", [
  "SOURCE_CHECK",
  "DISCOVERY",
  "HARD_FILTERS",
  "AI_EVALUATION",
  "SELECTION",
  "NOTIFICATION",
  "FINALIZATION",
]);

export const stageStatus = pgEnum("stage_status", ["PENDING", "RUNNING", "COMPLETED", "FAILED", "SKIPPED"]);

export const jobProcessingStatus = pgEnum("job_processing_status", [
  "NEW",
  "FILTERED_OUT",
  "PENDING_AI",
  "QUALIFIED",
  "REJECTED",
  "NEEDS_REVIEW",
  "AI_ERROR",
  "SOURCE_ERROR",
]);

export const budgetType = pgEnum("budget_type", ["FIXED", "HOURLY", "UNKNOWN"]);

export const qualificationDecision = pgEnum("qualification_decision", [
  "QUALIFIED",
  "REJECTED",
  "NEEDS_REVIEW",
  "AI_ERROR",
]);

/** Hot: alerted at once. Warm: kept as a lead, not alerted. Cold: scored below the Warm bar. */
export const leadTier = pgEnum("lead_tier", ["HOT", "WARM", "COLD"]);

export const companySearchRunStatus = pgEnum("company_search_run_status", [
  "QUEUED",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
  "STOPPED",
  "FAILED",
]);

export const companyResultStatus = pgEnum("company_result_status", ["RELEVANT", "IRRELEVANT"]);

/** Progress of a run's contact work: free people search ("finding"), then paid reveals ("revealing"). */
export const contactJobStatus = pgEnum("contact_job_status", [
  "IDLE",
  "FINDING",
  "FOUND",
  "REVEALING",
  "DONE",
  "FAILED",
]);

export const suppressionKind = pgEnum("suppression_kind", ["EMAIL", "DOMAIN"]);

export const aiCallStatus = pgEnum("ai_call_status", [
  "SUCCESS",
  "INVALID_OUTPUT",
  "TIMEOUT",
  "RATE_LIMIT",
  "PROVIDER_ERROR",
]);

/** What an AI call was for. Rows from before the column existed are JOB_EVALUATION or COMPANY_CHECK. */
export const aiCallPurpose = pgEnum("ai_call_purpose", [
  "JOB_EVALUATION",
  "COMPANY_CHECK",
  "PROJECT_EMBEDDING",
  "SOURCE_EMBEDDING",
  "DRAFT",
  "REFINE",
]);

/** Proposal Studio output types. */
export const draftKind = pgEnum("draft_kind", ["UPWORK_PROPOSAL", "COLD_EMAIL", "DIRECT_MESSAGE"]);

/** Set by hand on the draft page. */
export const draftStatus = pgEnum("draft_status", [
  "DRAFT",
  "SENT",
  "RESPONDED",
  "NO_RESPONSE",
  "CONVERTED",
  "REJECTED",
]);

/** What a draft was written from: a saved job, a pasted job description, or pasted notes about a business. */
export const draftSourceType = pgEnum("draft_source_type", ["JOB", "JOB_DESCRIPTION", "BUSINESS_INFO"]);

export const draftMessageRole = pgEnum("draft_message_role", ["USER", "ASSISTANT"]);

/** Alerts are sent by e-mail. */
export const notificationChannel = pgEnum("notification_channel", ["EMAIL"]);

export const stagedJobStatus = pgEnum("staged_job_status", ["PENDING", "CONSUMED"]);

export const notificationStatus = pgEnum("notification_status", [
  "RESERVED",
  "SENDING",
  "SENT",
  "FAILED_RETRYABLE",
  "FAILED_PERMANENT",
  "UNCERTAIN",
  "CANCELLED",
]);

export const integrationState = pgEnum("integration_state", [
  "CONNECTED",
  "CONFIGURED",
  "NOT_CONFIGURED",
  "NOT_AUTHORIZED",
  "UNAVAILABLE",
  "MOCK",
]);

export const auditActorType = pgEnum("audit_actor_type", ["USER", "SYSTEM", "EXECUTOR", "WEBHOOK"]);

/** A "Fetch jobs" click: REQUESTED until the agent first reports in, then FETCHING, then DONE or FAILED. */
export const fetchRequestStatus = pgEnum("fetch_request_status", ["REQUESTED", "FETCHING", "DONE", "FAILED"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name"),
    passwordHash: text("password_hash").notNull(),
    role: userRole("role").notNull().default("OPERATOR"),
    status: userStatus("status").notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sessions_token_hash_uq").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const notificationRecipients = pgTable(
  "notification_recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    label: text("label").notNull(),
    channel: notificationChannel("channel").notNull().default("EMAIL"),
    /** E-mail address. Never copied into notifications or logs. */
    email: text("email").notNull(),
    optInConfirmedAt: timestamp("opt_in_confirmed_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("recipients_owner_email_uq").on(t.ownerUserId, t.channel, sql`lower(${t.email})`)],
);

export const searchProfiles = pgTable(
  "search_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    /** Monotonic version counter; also the optimistic-locking token. */
    currentVersion: integer("current_version").notNull().default(1),
    configuration: jsonb("configuration").notNull(),
    /**
     * The owner's one active profile: the only one the Upwork sync fetches jobs for, and the one
     * pre-selected for runs. Inactive profiles can still be run by hand. Archived profiles are never active.
     */
    active: boolean("active").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("profiles_owner_idx").on(t.ownerUserId),
    uniqueIndex("profiles_one_active_per_owner_uq")
      .on(t.ownerUserId)
      .where(sql`${t.active} = true`),
  ],
);

export const profileVersions = pgTable(
  "profile_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => searchProfiles.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    configuration: jsonb("configuration").notNull(),
    changeNote: text("change_note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("profile_versions_profile_version_uq").on(t.profileId, t.versionNumber)],
);

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => searchProfiles.id, { onDelete: "restrict" }),
    profileVersionId: uuid("profile_version_id")
      .notNull()
      .references(() => profileVersions.id, { onDelete: "restrict" }),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    status: runStatus("status").notNull().default("QUEUED"),
    executor: text("executor").notNull(),
    sourceProvider: text("source_provider").notNull(),
    /** Immutable copy of profile configuration + provider/prompt versions. */
    configurationSnapshot: jsonb("configuration_snapshot").notNull(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
    externalExecutionId: text("external_execution_id"),
    sourceCount: integer("source_count").notNull().default(0),
    hardFilterPassCount: integer("hard_filter_pass_count").notNull().default(0),
    aiEvaluatedCount: integer("ai_evaluated_count").notNull().default(0),
    qualifiedCount: integer("qualified_count").notNull().default(0),
    rejectedCount: integer("rejected_count").notNull().default(0),
    notifiedCount: integer("notified_count").notNull().default(0),
    failedNotificationCount: integer("failed_notification_count").notNull().default(0),
    warnings: jsonb("warnings")
      .notNull()
      .default(sql`'[]'::jsonb`),
    errorSummary: jsonb("error_summary"),
    summaryNotification: jsonb("summary_notification"),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("runs_requester_idempotency_uq").on(t.requestedBy, t.idempotencyKey),
    uniqueIndex("runs_one_active_per_profile_uq")
      .on(t.profileId)
      .where(sql`${t.status} in ('QUEUED', 'RUNNING')`),
    index("runs_profile_created_idx").on(t.profileId, t.createdAt),
    index("runs_status_idx").on(t.status),
    index("runs_created_idx").on(t.createdAt),
  ],
);

export const runStages = pgTable(
  "run_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    stage: runStage("stage").notNull(),
    status: stageStatus("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    metrics: jsonb("metrics")
      .notNull()
      .default(sql`'{}'::jsonb`),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("run_stages_run_stage_uq").on(t.runId, t.stage)],
);

/**
 * One row per client of a job source, keyed by the source's stable client id. Refreshed whenever a
 * job-detail call returns the client. The jsonb lists hold third-party text (reviews, contract titles):
 * shown in the UI as plain text, never sent to the AI model.
 */
export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(),
    sourceClientId: text("source_client_id").notNull(),
    country: text("country"),
    state: text("state"),
    timezone: text("timezone"),
    paymentVerified: boolean("payment_verified"),
    rating: numeric("rating", { precision: 3, scale: 2 }),
    reviewsCount: integer("reviews_count"),
    totalSpent: numeric("total_spent", { precision: 14, scale: 2 }),
    totalHires: integer("total_hires"),
    jobsWithHires: integer("jobs_with_hires"),
    activeContracts: integer("active_contracts"),
    hoursTotal: numeric("hours_total", { precision: 12, scale: 2 }),
    jobsPosted: integer("jobs_posted"),
    openJobs: integer("open_jobs"),
    hireRatePercent: integer("hire_rate_percent"),
    recentReviews: jsonb("recent_reviews")
      .notNull()
      .default(sql`'[]'::jsonb`),
    workHistory: jsonb("work_history")
      .notNull()
      .default(sql`'{"open":[],"closed":[]}'::jsonb`),
    otherOpenJobs: jsonb("other_open_jobs")
      .notNull()
      .default(sql`'[]'::jsonb`),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clients_source_client_uq").on(t.source, t.sourceClientId)],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(),
    sourceJobId: text("source_job_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    jobUrl: text("job_url"),
    budgetType: budgetType("budget_type").notNull().default("UNKNOWN"),
    /** Fixed budget or lower bound of a range (conservative eligibility value). */
    budgetAmount: numeric("budget_amount", { precision: 14, scale: 2 }),
    budgetMax: numeric("budget_max", { precision: 14, scale: 2 }),
    hourlyMin: numeric("hourly_min", { precision: 14, scale: 2 }),
    hourlyMax: numeric("hourly_max", { precision: 14, scale: 2 }),
    currency: text("currency"),
    /** null = unknown. Never inferred from other client signals. */
    paymentVerified: boolean("payment_verified"),
    clientRating: numeric("client_rating", { precision: 3, scale: 2 }),
    clientHires: integer("client_hires"),
    clientTotalSpent: numeric("client_total_spent", { precision: 14, scale: 2 }),
    clientCountry: text("client_country"),
    skills: jsonb("skills")
      .notNull()
      .default(sql`'[]'::jsonb`),
    category: text("category"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    /** Set once a job-detail call identified the client; kept when later imports lack details. */
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    subcategory: text("subcategory"),
    experienceLevel: text("experience_level"),
    duration: text("duration"),
    workload: text("workload"),
    personsToHire: integer("persons_to_hire"),
    proposalsTier: text("proposals_tier"),
    connectsCost: integer("connects_cost"),
    featured: boolean("featured"),
    /** This posting's hiring funnel, as last seen. */
    invitesSent: integer("invites_sent"),
    interviewing: integer("interviewing"),
    offersMade: integer("offers_made"),
    hiresMade: integer("hires_made"),
    workflowStatus: text("workflow_status"),
    preferredQualifications: jsonb("preferred_qualifications"),
    detailsFetchedAt: timestamp("details_fetched_at", { withTimezone: true }),
    sourceMetadata: jsonb("source_metadata")
      .notNull()
      .default(sql`'{}'::jsonb`),
    contentHash: text("content_hash").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("jobs_source_source_job_id_uq").on(t.source, t.sourceJobId),
    index("jobs_first_seen_idx").on(t.firstSeenAt),
    index("jobs_client_idx").on(t.clientId),
  ],
);

export const runJobs = pgTable(
  "run_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "restrict" }),
    processingStatus: jobProcessingStatus("processing_status").notNull().default("NEW"),
    hardCheckResults: jsonb("hard_check_results")
      .notNull()
      .default(sql`'[]'::jsonb`),
    rejectionReasons: jsonb("rejection_reasons")
      .notNull()
      .default(sql`'[]'::jsonb`),
    previouslySeen: boolean("previously_seen").notNull().default(false),
    passedHardFilters: boolean("passed_hard_filters").notNull().default(false),
    aiAttempts: integer("ai_attempts").notNull().default(0),
    rank: integer("rank"),
    /** Why a qualified job was or was not notified in this run (limit reached, claimed elsewhere, disabled...). */
    notificationNote: text("notification_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("run_jobs_run_job_uq").on(t.runId, t.jobId),
    index("run_jobs_run_status_idx").on(t.runId, t.processingStatus),
    index("run_jobs_job_idx").on(t.jobId),
  ],
);

export const qualifications = pgTable(
  "qualifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "restrict" }),
    /**
     * Lead score computed by the backend (AI fit blended with Potential, plus any priority-country bonus); null when
     * the AI output was invalid. Before 2026-11-26 it was the AI fit score alone.
     */
    score: integer("score"),
    /** The weighted AI fit score (0-100); null for rows from before lead grading. */
    fitScore: integer("fit_score"),
    /** The rule-based Potential score (0-100): competition, client, budget fit, long-term work. */
    potentialScore: integer("potential_score"),
    tier: leadTier("tier"),
    modelReportedScore: integer("model_reported_score"),
    dimensionScores: jsonb("dimension_scores"),
    decision: qualificationDecision("decision").notNull(),
    decisionReasons: jsonb("decision_reasons")
      .notNull()
      .default(sql`'[]'::jsonb`),
    promptVersion: text("prompt_version").notNull(),
    rubricVersion: text("rubric_version").notNull(),
    modelIdentifier: text("model_identifier").notNull(),
    inputHash: text("input_hash").notNull(),
    evidence: jsonb("evidence")
      .notNull()
      .default(sql`'{}'::jsonb`),
    riskFlags: jsonb("risk_flags")
      .notNull()
      .default(sql`'[]'::jsonb`),
    missingInformation: jsonb("missing_information")
      .notNull()
      .default(sql`'[]'::jsonb`),
    attempts: integer("attempts").notNull().default(1),
    error: text("error"),
    evaluatedAt: timestamp("evaluated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("qualifications_run_job_uq").on(t.runId, t.jobId),
    index("qualifications_job_idx").on(t.jobId),
    check("qualifications_score_range_chk", sql`${t.score} is null or (${t.score} between 0 and 100)`),
    check("qualifications_fit_range_chk", sql`${t.fitScore} is null or (${t.fitScore} between 0 and 100)`),
    check(
      "qualifications_potential_range_chk",
      sql`${t.potentialScore} is null or (${t.potentialScore} between 0 and 100)`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "restrict" }),
    /** Run that currently owns the claim. Earlier claims are preserved in notification_attempts. */
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "restrict" }),
    /** recipient_ref: opaque recipient id; the address stays in notification_recipients. */
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => notificationRecipients.id, { onDelete: "restrict" }),
    channel: notificationChannel("channel").notNull().default("EMAIL"),
    status: notificationStatus("status").notNull().default("RESERVED"),
    providerMessageId: text("provider_message_id"),
    attempts: integer("attempts").notNull().default(0),
    idempotencyKey: text("idempotency_key").notNull(),
    messagePreview: text("message_preview").notNull(),
    payload: jsonb("payload").notNull(),
    reservedAt: timestamp("reserved_at", { withTimezone: true }).notNull().defaultNow(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One claim per job/channel/recipient, ever. Re-claims only update terminal-failure rows.
    uniqueIndex("notifications_job_channel_recipient_uq").on(t.jobId, t.channel, t.recipientId),
    uniqueIndex("notifications_idempotency_key_uq").on(t.idempotencyKey),
    uniqueIndex("notifications_provider_message_id_uq")
      .on(t.providerMessageId)
      .where(sql`${t.providerMessageId} is not null`),
    index("notifications_run_status_idx").on(t.runId, t.status),
    index("notifications_status_idx").on(t.status),
  ],
);

export const notificationAttempts = pgTable(
  "notification_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "restrict" }),
    attemptNumber: integer("attempt_number").notNull(),
    outcome: notificationStatus("outcome").notNull(),
    httpStatus: integer("http_status"),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    manual: boolean("manual").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("notification_attempts_notification_idx").on(t.notificationId)],
);

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    actorType: auditActorType("actor_type").notNull().default("USER"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    beforeState: jsonb("before_state"),
    afterState: jsonb("after_state"),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_logs_created_idx").on(t.createdAt),
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
    index("audit_logs_user_idx").on(t.userId),
  ],
);

/**
 * One row per AI model call (each retry attempt is its own row), for usage and
 * cost reporting. Insert-only. Stores no prompt or job text. Foreign keys are
 * SET NULL so spend history survives if a run, job or profile is removed.
 */
export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => agentRuns.id, { onDelete: "set null" }),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
    profileId: uuid("profile_id").references(() => searchProfiles.id, { onDelete: "set null" }),
    purpose: aiCallPurpose("purpose").notNull().default("JOB_EVALUATION"),
    /** Proposal Studio links: the draft a DRAFT/REFINE/SOURCE_EMBEDDING call served, or the embedded project. */
    draftId: uuid("draft_id").references(() => proposalDrafts.id, { onDelete: "set null" }),
    pastProjectId: uuid("past_project_id").references(() => pastProjects.id, { onDelete: "set null" }),
    /** Evaluator id: "openai" or "mock". Reports exclude mock rows. */
    provider: text("provider").notNull(),
    /** Snapshot reported by the provider, or the configured model when the call failed. */
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    attempt: integer("attempt").notNull(),
    status: aiCallStatus("status").notNull(),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms").notNull(),
    inputTokens: integer("input_tokens"),
    cachedInputTokens: integer("cached_input_tokens"),
    outputTokens: integer("output_tokens"),
    reasoningTokens: integer("reasoning_tokens"),
    /** Estimated cost in millionths of a USD; null when the model has no known price or no usage was reported. */
    costMicroUsd: bigint("cost_micro_usd", { mode: "bigint" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("ai_calls_created_idx").on(t.createdAt),
    index("ai_calls_run_idx").on(t.runId),
    index("ai_calls_purpose_created_idx").on(t.purpose, t.createdAt),
    index("ai_calls_draft_idx").on(t.draftId),
    check("ai_calls_attempt_chk", sql`${t.attempt} >= 1`),
    check("ai_calls_latency_chk", sql`${t.latencyMs} >= 0`),
  ],
);

export const integrationStatus = pgTable("integration_status", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull().unique(),
  status: integrationState("status").notNull(),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  sanitizedError: text("sanitized_error"),
  /** Non-secret metadata only (mode, capabilities, versions). */
  metadata: jsonb("metadata")
    .notNull()
    .default(sql`'{}'::jsonb`),
  updatedAt: updatedAt(),
});

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

// ---------------------------------------------------------------------------
// Job import (external agents such as the Claude + Upwork MCP bridge)
// ---------------------------------------------------------------------------

/** Long-lived per-user tokens for machine imports. Only an HMAC of the token is stored. */
export const importTokens = pgTable(
  "import_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("import_tokens_hash_uq").on(t.tokenHash), index("import_tokens_user_idx").on(t.userId)],
);

/** One accepted import request (a "commit" from the agent). */
export const importBatches = pgTable(
  "import_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => searchProfiles.id, { onDelete: "restrict" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    origin: text("origin").notNull(),
    received: integer("received").notNull(),
    accepted: integer("accepted").notNull(),
    invalid: integer("invalid").notNull(),
    /** Run started for this batch; null when the jobs were queued behind an active run. */
    runId: uuid("run_id").references(() => agentRuns.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("import_batches_profile_created_idx").on(t.profileId, t.createdAt)],
);

/** Imported jobs waiting for (PENDING) or taken by (CONSUMED) a run's discovery stage. */
export const stagedJobs = pgTable(
  "staged_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => searchProfiles.id, { onDelete: "restrict" }),
    source: text("source").notNull(),
    sourceJobId: text("source_job_id").notNull(),
    /** A NormalizedJob, already validated by the import endpoint. */
    payload: jsonb("payload").notNull(),
    status: stagedJobStatus("status").notNull().default("PENDING"),
    consumedRunId: uuid("consumed_run_id").references(() => agentRuns.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // A job waits at most once per profile; a re-import while pending refreshes its payload.
    uniqueIndex("staged_jobs_pending_uq")
      .on(t.profileId, t.source, t.sourceJobId)
      .where(sql`${t.status} = 'PENDING'`),
    index("staged_jobs_profile_status_idx").on(t.profileId, t.status),
  ],
);

/** When each profile was last synced by the import agent, for the "due" schedule. */
export const syncState = pgTable("sync_state", {
  profileId: uuid("profile_id")
    .primaryKey()
    .references(() => searchProfiles.id, { onDelete: "cascade" }),
  /** Last sync attempt (any status); drives the "due" schedule. */
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  /** End of the last successfully scanned window; the next sync scans from here. Never moved by a failed sync. */
  windowEnd: timestamp("window_end", { withTimezone: true }),
  lastStatus: text("last_status"),
  lastError: text("last_error"),
  updatedAt: updatedAt(),
});

/**
 * "Fetch jobs" requests: a user asked the Upwork sync agent to fetch one profile now (any of their
 * profiles, active or not). At most one open (REQUESTED or FETCHING) request per profile.
 */
export const fetchRequests = pgTable(
  "fetch_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => searchProfiles.id, { onDelete: "cascade" }),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    status: fetchRequestStatus("status").notNull().default("REQUESTED"),
    /** When the cloud routine accepted the start call; null when it failed (the hourly run picks it up). */
    firedAt: timestamp("fired_at", { withTimezone: true }),
    /** Why the start call failed, sanitized. */
    fireError: text("fire_error"),
    /** Link to the routine's session on claude.ai, as returned by the start call. */
    sessionUrl: text("session_url"),
    /** The agent's first call for this request. */
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** The newest run started for the profile while the request was open. */
    runId: uuid("run_id").references(() => agentRuns.id, { onDelete: "set null" }),
    /** Sanitized reason for FAILED, or the agent's note for a partial fetch. */
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // A second click while one is open is refused by the database, even for two clicks at the same moment.
    uniqueIndex("fetch_requests_one_open_per_profile_uq")
      .on(t.profileId)
      .where(sql`${t.status} in ('REQUESTED', 'FETCHING')`),
    index("fetch_requests_profile_created_idx").on(t.profileId, t.createdAt),
  ],
);

/**
 * The Upwork sync scheduler, one per user: when the agent syncs that user's active profile. It does not
 * change when another profile becomes active. No row = the code default (on, every 4 h, all day, UTC).
 */
export const syncSchedules = pgTable(
  "sync_schedules",
  {
    ownerUserId: uuid("owner_user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    everyHours: integer("every_hours").notNull().default(4),
    activeFrom: text("active_from").notNull().default("00:00"),
    activeTo: text("active_to").notNull().default("23:59"),
    timezone: text("timezone").notNull().default("UTC"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("sync_schedules_every_hours_chk", sql`${t.everyHours} in (1, 2, 3, 4, 6, 8, 12, 24)`),
    check(
      "sync_schedules_clock_chk",
      sql`${t.activeFrom} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${t.activeTo} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Company discovery (Apollo.io)
// ---------------------------------------------------------------------------

/** A saved, editable company search ("Zoho consulting in India"). Criteria are validated by zod on write. */
export const companySearches = pgTable(
  "company_searches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    criteria: jsonb("criteria").notNull(),
    defaultMaxResults: integer("default_max_results").notNull(),
    defaultMaxCredits: integer("default_max_credits").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("company_searches_owner_idx").on(t.ownerUserId, t.archivedAt)],
);

/**
 * One execution of a search. Criteria and limits are frozen at creation; the cursor (next_page) and counters
 * only move forward, so a retried or resumed run never buys a search page twice.
 */
export const companySearchRuns = pgTable(
  "company_search_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    searchId: uuid("search_id")
      .notNull()
      .references(() => companySearches.id, { onDelete: "restrict" }),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    status: companySearchRunStatus("status").notNull().default("QUEUED"),
    criteriaSnapshot: jsonb("criteria_snapshot").notNull(),
    maxResults: integer("max_results").notNull(),
    maxCredits: integer("max_credits").notNull(),
    /** Next Apollo search page to request; null once Apollo has no more results. */
    nextPage: integer("next_page").default(1),
    /**
     * Companies of the last bought search page not yet judged. Saved together with the cursor, so a crash
     * mid-page resumes from here instead of buying the page again.
     */
    pendingCompanyIds: jsonb("pending_company_ids")
      .notNull()
      .default(sql`'[]'::jsonb`),
    discoveredCount: integer("discovered_count").notNull().default(0),
    duplicateCount: integer("duplicate_count").notNull().default(0),
    enrichedCount: integer("enriched_count").notNull().default(0),
    cacheReusedCount: integer("cache_reused_count").notNull().default(0),
    relevantCount: integer("relevant_count").notNull().default(0),
    irrelevantCount: integer("irrelevant_count").notNull().default(0),
    searchCredits: integer("search_credits").notNull().default(0),
    enrichCredits: integer("enrich_credits").notNull().default(0),
    /** Contacts: free people search, then paid reveals (credits counted separately from the company cap). */
    contactsStatus: contactJobStatus("contacts_status").notNull().default("IDLE"),
    contactsFound: integer("contacts_found").notNull().default(0),
    contactsRevealed: integer("contacts_revealed").notNull().default(0),
    contactCredits: integer("contact_credits").notNull().default(0),
    contactsError: text("contacts_error"),
    contactsUpdatedAt: timestamp("contacts_updated_at", { withTimezone: true }),
    /** Why the run ended: TARGET_REACHED, CREDIT_CAP, EXHAUSTED, STOPPED, RATE_LIMITED, ERROR. */
    stopReason: text("stop_reason"),
    pauseRequestedAt: timestamp("pause_requested_at", { withTimezone: true }),
    stopRequestedAt: timestamp("stop_requested_at", { withTimezone: true }),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("company_runs_requester_idempotency_uq").on(t.requestedBy, t.idempotencyKey),
    uniqueIndex("company_runs_one_active_per_search_uq")
      .on(t.searchId)
      .where(sql`${t.status} in ('QUEUED', 'RUNNING', 'PAUSED')`),
    index("company_runs_search_created_idx").on(t.searchId, t.createdAt),
    index("company_runs_status_idx").on(t.status),
    check("company_runs_limits_chk", sql`${t.maxResults} >= 1 and ${t.maxCredits} >= 1`),
  ],
);

/**
 * One row per Apollo organization, shared by every search (its content comes from Apollo, not from users).
 * Enrichment is reused for 90 days, so a company found again costs no credit.
 */
export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    apolloId: text("apollo_id").notNull(),
    name: text("name"),
    domain: text("domain"),
    websiteUrl: text("website_url"),
    linkedinUrl: text("linkedin_url"),
    phone: text("phone"),
    foundedYear: integer("founded_year"),
    shortDescription: text("short_description"),
    seoDescription: text("seo_description"),
    industry: text("industry"),
    keywords: jsonb("keywords")
      .notNull()
      .default(sql`'[]'::jsonb`),
    technologies: jsonb("technologies")
      .notNull()
      .default(sql`'[]'::jsonb`),
    estimatedEmployees: integer("estimated_employees"),
    annualRevenue: bigint("annual_revenue", { mode: "number" }),
    country: text("country"),
    state: text("state"),
    city: text("city"),
    naicsCodes: jsonb("naics_codes")
      .notNull()
      .default(sql`'[]'::jsonb`),
    sicCodes: jsonb("sic_codes")
      .notNull()
      .default(sql`'[]'::jsonb`),
    rawSearch: jsonb("raw_search"),
    rawEnrichment: jsonb("raw_enrichment"),
    enrichedAt: timestamp("enriched_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("companies_apollo_id_uq").on(t.apolloId), index("companies_domain_idx").on(t.domain)],
);

/** Which companies a run found and how they were judged. A company appears at most once per run. */
export const companySearchResults = pgTable(
  "company_search_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => companySearchRuns.id, { onDelete: "cascade" }),
    searchId: uuid("search_id")
      .notNull()
      .references(() => companySearches.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    status: companyResultStatus("status").notNull(),
    matchedKeywords: jsonb("matched_keywords")
      .notNull()
      .default(sql`'[]'::jsonb`),
    reasons: jsonb("reasons")
      .notNull()
      .default(sql`'[]'::jsonb`),
    aiVerdict: text("ai_verdict"),
    aiScore: integer("ai_score"),
    /** Order in which the company was found (1-based) within the run. */
    rank: integer("rank").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("company_results_run_company_uq").on(t.runId, t.companyId),
    index("company_results_search_idx").on(t.searchId, t.status),
    index("company_results_company_idx").on(t.companyId),
    check("company_results_ai_score_chk", sql`${t.aiScore} is null or (${t.aiScore} between 0 and 100)`),
  ],
);

/** Each Excel download, with the criteria it was produced from. */
export const companyExports = pgTable(
  "company_exports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => companySearchRuns.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    rowCount: integer("row_count").notNull(),
    criteriaSnapshot: jsonb("criteria_snapshot").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("company_exports_run_idx").on(t.runId)],
);

/** One row per Apollo API call, for credit and failure tracking. Never holds the key or request data. */
export const apolloCalls = pgTable(
  "apollo_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => companySearchRuns.id, { onDelete: "set null" }),
    endpoint: text("endpoint").notNull(),
    ok: boolean("ok").notNull(),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms").notNull(),
    attempts: integer("attempts").notNull(),
    records: integer("records").notNull().default(0),
    credits: integer("credits").notNull().default(0),
    minuteLeft: integer("minute_left"),
    hourLeft: integer("hour_left"),
    dayLeft: integer("day_left"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("apollo_calls_created_idx").on(t.createdAt), index("apollo_calls_run_idx").on(t.runId)],
);

/**
 * People at found companies, from Apollo (business contact data only: work email, title, LinkedIn; never personal
 * emails or phones). Shared like `companies`, but only reachable through runs the viewer may see. Rows unused for
 * 12 months are deleted (retention), and anyone on the owner's do-not-contact list is never shown or exported.
 */
export const companyContacts = pgTable(
  "company_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    apolloPersonId: text("apollo_person_id").notNull(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    lastNameObfuscated: text("last_name_obfuscated"),
    title: text("title"),
    seniority: text("seniority"),
    departments: jsonb("departments")
      .notNull()
      .default(sql`'[]'::jsonb`),
    hasEmail: boolean("has_email").notNull().default(false),
    hasDirectPhone: boolean("has_direct_phone").notNull().default(false),
    email: text("email"),
    emailStatus: text("email_status"),
    linkedinUrl: text("linkedin_url"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    rawSearch: jsonb("raw_search"),
    rawReveal: jsonb("raw_reveal"),
    revealedAt: timestamp("revealed_at", { withTimezone: true }),
    /** Last time a run found, revealed or exported this person; drives the 12-month retention. */
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("company_contacts_person_uq").on(t.apolloPersonId),
    index("company_contacts_company_idx").on(t.companyId),
    index("company_contacts_email_idx").on(t.email),
    index("company_contacts_last_used_idx").on(t.lastUsedAt),
  ],
);

/** Which people a run found for its relevant companies (a person appears once per run). */
export const companyRunContacts = pgTable(
  "company_run_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => companySearchRuns.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => companyContacts.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("company_run_contacts_uq").on(t.runId, t.contactId),
    index("company_run_contacts_contact_idx").on(t.contactId),
  ],
);

/** Per-owner do-not-contact list: an email address or a whole domain, never shown, revealed or exported. */
export const contactSuppressions = pgTable(
  "contact_suppressions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: suppressionKind("kind").notNull(),
    value: text("value").notNull(),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("contact_suppressions_owner_value_uq").on(t.ownerUserId, t.value)],
);

// ---------------------------------------------------------------------------
// Proposal Studio: past projects, their embeddings, templates and drafts
// ---------------------------------------------------------------------------

/** Dimensions of project and source embeddings (text-embedding-3-* are asked for exactly this many). */
export const EMBEDDING_DIMENSIONS = 1536;

/** Work the team has delivered. Never deleted: drafts cite projects, and history must keep reading correctly. */
export const pastProjects = pgTable("past_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  industry: text("industry"),
  /** Everything about the project in one text: the need, what was built, results. */
  description: text("description").notNull(),
  stack: jsonb("stack")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  links: jsonb("links")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * One embedding per project. content_hash is the hash of the exact text that was embedded, so a project is
 * re-embedded only when that text (or the model) changes. A missing row means "not indexed yet".
 */
export const projectEmbeddings = pgTable("project_embeddings", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => pastProjects.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  contentHash: text("content_hash").notNull(),
  embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
  updatedAt: updatedAt(),
});

/** House style per output type: one editable template per kind, seeded by the migration. */
export const proposalTemplates = pgTable(
  "proposal_templates",
  {
    kind: draftKind("kind").primaryKey(),
    name: text("name").notNull(),
    /** Structure, tone and must-include rules, written for the model. */
    instructions: text("instructions").notNull(),
    /** Optional sample in the house format; the model copies its shape, never its facts. */
    example: text("example"),
    minWords: integer("min_words").notNull(),
    maxWords: integer("max_words").notNull(),
    language: text("language").notNull().default("en"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "proposal_templates_words_chk",
      sql`${t.minWords} >= 10 and ${t.maxWords} >= ${t.minWords} and ${t.maxWords} <= 1000`,
    ),
  ],
);

export interface RetrievedProject {
  projectId: string;
  title: string;
  /** Cosine similarity, 0-1 (higher is closer); null for a project the user named in a refine message. */
  similarity: number | null;
}

/** A draft: its input (copied, so later job edits never change it) and the projects retrieved for it. */
export const proposalDrafts = pgTable(
  "proposal_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: draftKind("kind").notNull(),
    sourceType: draftSourceType("source_type").notNull(),
    status: draftStatus("status").notNull().default("DRAFT"),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
    sourceTitle: text("source_title"),
    sourceText: text("source_text").notNull(),
    /** Projects the model may cite, in rank order. Grows when a refine message names another project. */
    retrieved: jsonb("retrieved")
      .$type<RetrievedProject[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    refinementCount: integer("refinement_count").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("proposal_drafts_created_idx").on(t.createdAt),
    index("proposal_drafts_job_idx").on(t.jobId),
    check("proposal_drafts_refinements_chk", sql`${t.refinementCount} >= 0`),
  ],
);

export interface DraftCitation {
  projectId: string;
  /** Title when the version was written, so the version reads correctly after the project is renamed. */
  title: string;
  reason: string;
}

export interface DraftContent {
  /** E-mail subject line; null for other kinds. */
  subject: string | null;
  body: string;
  questions: string[];
  citations: DraftCitation[];
}

/** Every generated text is a new immutable version: 1 from Generate, then one per refine message. */
export const draftVersions = pgTable(
  "draft_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => proposalDrafts.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: jsonb("content").$type<DraftContent>().notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("draft_versions_draft_version_uq").on(t.draftId, t.version),
    check("draft_versions_version_chk", sql`${t.version} >= 1`),
  ],
);

/** The refine chat under a draft. An assistant message points at the version it produced. */
export const draftMessages = pgTable(
  "draft_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => proposalDrafts.id, { onDelete: "cascade" }),
    role: draftMessageRole("role").notNull(),
    content: text("content").notNull(),
    versionId: uuid("version_id").references(() => draftVersions.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("draft_messages_draft_created_idx").on(t.draftId, t.createdAt)],
);
