import type {
  aiCallPurpose,
  aiCallStatus,
  budgetType,
  companyResultStatus,
  companySearchRunStatus,
  contactJobStatus,
  draftKind,
  draftSourceType,
  draftStatus,
  fetchRequestStatus,
  suppressionKind,
  integrationState,
  jobProcessingStatus,
  notificationStatus,
  qualificationDecision,
  runStage,
  runStatus,
  userRole,
} from "@/lib/database/schema";

export type UserRole = (typeof userRole.enumValues)[number];
export type RunStatus = (typeof runStatus.enumValues)[number];
export type RunStage = (typeof runStage.enumValues)[number];
export type JobProcessingStatus = (typeof jobProcessingStatus.enumValues)[number];
export type BudgetType = (typeof budgetType.enumValues)[number];
export type QualificationDecision = (typeof qualificationDecision.enumValues)[number];
export type NotificationStatus = (typeof notificationStatus.enumValues)[number];
export type IntegrationState = (typeof integrationState.enumValues)[number];
export type AiCallStatus = (typeof aiCallStatus.enumValues)[number];
export type AiCallPurpose = (typeof aiCallPurpose.enumValues)[number];
export type DraftKind = (typeof draftKind.enumValues)[number];
export type DraftStatus = (typeof draftStatus.enumValues)[number];
export type DraftSourceType = (typeof draftSourceType.enumValues)[number];
export type CompanySearchRunStatus = (typeof companySearchRunStatus.enumValues)[number];
export type CompanyResultStatus = (typeof companyResultStatus.enumValues)[number];
export type FetchRequestStatus = (typeof fetchRequestStatus.enumValues)[number];

export const RUN_STAGES: readonly RunStage[] = [
  "SOURCE_CHECK",
  "DISCOVERY",
  "HARD_FILTERS",
  "AI_EVALUATION",
  "SELECTION",
  "NOTIFICATION",
  "FINALIZATION",
];
export type ContactJobStatus = (typeof contactJobStatus.enumValues)[number];
export type SuppressionKind = (typeof suppressionKind.enumValues)[number];
