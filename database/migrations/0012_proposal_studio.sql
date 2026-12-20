-- pgvector: Neon ships it; enabling is idempotent.
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TYPE "public"."ai_call_purpose" AS ENUM('JOB_EVALUATION', 'COMPANY_CHECK', 'PROJECT_EMBEDDING', 'SOURCE_EMBEDDING', 'DRAFT', 'REFINE');--> statement-breakpoint
CREATE TYPE "public"."draft_kind" AS ENUM('UPWORK_PROPOSAL', 'COLD_EMAIL', 'DIRECT_MESSAGE');--> statement-breakpoint
CREATE TYPE "public"."draft_message_role" AS ENUM('USER', 'ASSISTANT');--> statement-breakpoint
CREATE TYPE "public"."draft_status" AS ENUM('DRAFT', 'SENT', 'WON', 'LOST');--> statement-breakpoint
CREATE TABLE "draft_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"draft_id" uuid NOT NULL,
	"role" "draft_message_role" NOT NULL,
	"content" text NOT NULL,
	"version_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "draft_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"draft_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"content" jsonb NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "draft_versions_version_chk" CHECK ("draft_versions"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "past_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"industry" text,
	"problem" text NOT NULL,
	"solution" text NOT NULL,
	"outcomes" text,
	"duration" text,
	"stack" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_embeddings" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"model" text NOT NULL,
	"content_hash" text NOT NULL,
	"embedding" vector(1536) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposal_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "draft_kind" NOT NULL,
	"status" "draft_status" DEFAULT 'DRAFT' NOT NULL,
	"job_id" uuid,
	"source_title" text,
	"source_text" text NOT NULL,
	"retrieved" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refinement_count" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_drafts_refinements_chk" CHECK ("proposal_drafts"."refinement_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "proposal_templates" (
	"kind" "draft_kind" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"instructions" text NOT NULL,
	"example" text,
	"min_words" integer NOT NULL,
	"max_words" integer NOT NULL,
	"signature" text,
	"language" text DEFAULT 'en' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_templates_words_chk" CHECK ("proposal_templates"."min_words" >= 10 and "proposal_templates"."max_words" >= "proposal_templates"."min_words" and "proposal_templates"."max_words" <= 1000)
);
--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "purpose" "ai_call_purpose" DEFAULT 'JOB_EVALUATION' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "draft_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "past_project_id" uuid;--> statement-breakpoint
ALTER TABLE "draft_messages" ADD CONSTRAINT "draft_messages_draft_id_proposal_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."proposal_drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_messages" ADD CONSTRAINT "draft_messages_version_id_draft_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."draft_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_messages" ADD CONSTRAINT "draft_messages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_versions" ADD CONSTRAINT "draft_versions_draft_id_proposal_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."proposal_drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "past_projects" ADD CONSTRAINT "past_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "past_projects" ADD CONSTRAINT "past_projects_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_embeddings" ADD CONSTRAINT "project_embeddings_project_id_past_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."past_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_drafts" ADD CONSTRAINT "proposal_drafts_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_drafts" ADD CONSTRAINT "proposal_drafts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_templates" ADD CONSTRAINT "proposal_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "draft_messages_draft_created_idx" ON "draft_messages" USING btree ("draft_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "draft_versions_draft_version_uq" ON "draft_versions" USING btree ("draft_id","version");--> statement-breakpoint
CREATE INDEX "proposal_drafts_created_idx" ON "proposal_drafts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "proposal_drafts_job_idx" ON "proposal_drafts" USING btree ("job_id");--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_draft_id_proposal_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."proposal_drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_past_project_id_past_projects_id_fk" FOREIGN KEY ("past_project_id") REFERENCES "public"."past_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_purpose_created_idx" ON "ai_calls" USING btree ("purpose","created_at");--> statement-breakpoint
CREATE INDEX "ai_calls_draft_idx" ON "ai_calls" USING btree ("draft_id");--> statement-breakpoint
-- Calls recorded before ai_calls.purpose existed: company relevance checks are the ones with the company-fit prompt.
UPDATE "ai_calls" SET "purpose" = 'COMPANY_CHECK' WHERE "prompt_version" LIKE 'company-fit%';--> statement-breakpoint
-- Past projects are never deleted (drafts cite them). Enforced here so no code path can do it by mistake.
CREATE FUNCTION "past_projects_no_delete"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'past_projects rows cannot be deleted';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "past_projects_no_delete_trg" BEFORE DELETE ON "past_projects"
  FOR EACH ROW EXECUTE FUNCTION "past_projects_no_delete"();--> statement-breakpoint
-- Starter templates; edited later on the Templates page.
INSERT INTO "proposal_templates" ("kind", "name", "instructions", "min_words", "max_words", "signature") VALUES
('UPWORK_PROPOSAL', 'Upwork proposal', 'Structure:
1. Opening line: restate the client''s core problem in their own terms and show you understood it. Never start with "I", "Hi, I am" or "Dear hiring manager".
2. Relevant proof: 1-2 short paragraphs, each tied to one cited past project: what was built and the concrete result.
3. Approach: 3-5 short bullet points on how you would tackle this job.
4. Close: one line inviting a short call, then the signature.
Tone: confident, plain, specific. No buzzwords, no flattery, no generic claims like "I am the perfect fit".', 150, 250, NULL),
('COLD_EMAIL', 'Cold e-mail', 'Write a cold e-mail with a subject line.
Subject: under 8 words, specific to the recipient''s situation, no clickbait, no ALL CAPS.
Body:
1. First line: why you are writing to this company now (from the input text).
2. One proof point from a cited past project, with its concrete result.
3. One-sentence offer: what you could do for them.
4. Soft call to action: a question that is easy to answer with yes or no.
Tone: human and brief, like one professional writing to another. No attachments, no links unless they are in a cited project.', 80, 120, NULL),
('DIRECT_MESSAGE', 'LinkedIn / direct message', 'A short direct message (LinkedIn or similar).
1. One line that shows it is not a mass message (refer to the input text).
2. One line of proof from a cited past project.
3. A light question as the call to action.
No subject line, no greeting formula, no signature block.', 25, 60, NULL);
