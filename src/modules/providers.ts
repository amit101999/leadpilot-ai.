import { env } from "@/lib/configuration/env";
import type { AiEvaluator } from "@/modules/ai/evaluator";
import { ApolloClient } from "@/modules/apollo/client";
import type { CompanyDataProvider } from "@/modules/apollo/types";
import { OpenAiCompanyChecker, type CompanyAiChecker } from "@/modules/company-search/ai-check";
import { OpenAiEvaluator } from "@/modules/ai/openai-evaluator";
import { OpenAiProposalAi, type ProposalAi } from "@/modules/proposals/openai-client";
import { ClaudeRoutineTrigger, type RoutineTrigger } from "@/modules/fetch-requests/routine-trigger";
import { ImportJobSourceProvider } from "@/modules/job-sources/import-provider";
import type { JobSourceProvider } from "@/modules/job-sources/types";
import { BrevoEmailProvider } from "@/modules/notifications/brevo-email";
import type { EmailProvider } from "@/modules/notifications/email-provider";
import { SmtpEmailProvider } from "@/modules/notifications/smtp-email";

/**
 * External integrations behind interfaces. Business logic receives a Providers object and never
 * constructs clients itself. Jobs come only from the Upwork sync (import), scores from OpenAI, e-mail
 * from SMTP or Brevo. A provider that is not configured reports NOT_CONFIGURED instead of pretending to work.
 */
export interface Providers {
  jobSource: JobSourceProvider;
  ai: AiEvaluator;
  email: EmailProvider;
  /** Company discovery (Apollo.io). */
  companies: CompanyDataProvider;
  /** Optional AI relevance check for Company Leads (same OpenAI settings as job scoring). */
  companyAi: CompanyAiChecker;
  /** Proposal Studio: embeddings and draft writing (OpenAI; draft model falls back to OPENAI_MODEL). */
  proposalAi: ProposalAi;
  /** Starts the Claude cloud routine that fetches Upwork jobs ("Fetch jobs" button). */
  routine: RoutineTrigger;
}

let cached: Providers | undefined;
export function getProviders(): Providers {
  if (cached) return cached;
  const config = env();
  cached = {
    jobSource: new ImportJobSourceProvider(),
    ai: new OpenAiEvaluator(config.OPENAI_API_KEY, config.OPENAI_MODEL, config.OPENAI_TIMEOUT_MS),
    email: createEmailProvider(config),
    companies: new ApolloClient({ apiKey: config.APOLLO_API_KEY, timeoutMs: config.APOLLO_TIMEOUT_MS }),
    companyAi: new OpenAiCompanyChecker(config.OPENAI_API_KEY, config.OPENAI_MODEL, config.OPENAI_TIMEOUT_MS),
    proposalAi: new OpenAiProposalAi(
      config.OPENAI_API_KEY,
      config.OPENAI_DRAFT_MODEL ?? config.OPENAI_MODEL,
      config.OPENAI_EMBEDDING_MODEL,
      config.OPENAI_DRAFT_TIMEOUT_MS,
    ),
    routine: new ClaudeRoutineTrigger({
      fireUrl: config.CLAUDE_ROUTINE_FIRE_URL,
      token: config.CLAUDE_ROUTINE_FIRE_TOKEN,
      timeoutMs: config.CLAUDE_ROUTINE_TIMEOUT_MS,
    }),
  };
  return cached;
}

function createEmailProvider(config: ReturnType<typeof env>): EmailProvider {
  if (config.EMAIL_PROVIDER === "brevo") {
    return new BrevoEmailProvider({
      apiKey: config.BREVO_API_KEY,
      from: config.EMAIL_FROM,
      timeoutMs: config.BREVO_TIMEOUT_MS,
    });
  }
  return new SmtpEmailProvider({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    user: config.SMTP_USER,
    password: config.SMTP_PASSWORD,
    from: config.EMAIL_FROM,
    timeoutMs: config.SMTP_TIMEOUT_MS,
  });
}
