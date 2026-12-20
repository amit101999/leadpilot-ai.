-- Fresh start for Proposal Studio data (requested 2026-12-20): every past project, embedding and draft (with its
-- versions and chat) is deleted. Templates and the ai_calls cost history are kept; their links are cleared first.
-- Not TRUNCATE: TRUNCATE ... CASCADE would also empty ai_calls, which references both tables.
UPDATE "ai_calls" SET "draft_id" = NULL WHERE "draft_id" IS NOT NULL;--> statement-breakpoint
UPDATE "ai_calls" SET "past_project_id" = NULL WHERE "past_project_id" IS NOT NULL;--> statement-breakpoint
DELETE FROM "proposal_drafts";--> statement-breakpoint
-- The no-delete guard is lifted for this one cleanup only and restored straight after.
ALTER TABLE "past_projects" DISABLE TRIGGER "past_projects_no_delete_trg";--> statement-breakpoint
DELETE FROM "past_projects";--> statement-breakpoint
ALTER TABLE "past_projects" ENABLE TRIGGER "past_projects_no_delete_trg";--> statement-breakpoint
CREATE TYPE "public"."draft_source_type" AS ENUM('JOB', 'JOB_DESCRIPTION', 'BUSINESS_INFO');--> statement-breakpoint
ALTER TABLE "proposal_drafts" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "proposal_drafts" ALTER COLUMN "status" SET DEFAULT 'DRAFT'::text;--> statement-breakpoint
DROP TYPE "public"."draft_status";--> statement-breakpoint
CREATE TYPE "public"."draft_status" AS ENUM('DRAFT', 'SENT', 'RESPONDED', 'NO_RESPONSE', 'CONVERTED', 'REJECTED');--> statement-breakpoint
ALTER TABLE "proposal_drafts" ALTER COLUMN "status" SET DEFAULT 'DRAFT'::"public"."draft_status";--> statement-breakpoint
ALTER TABLE "proposal_drafts" ALTER COLUMN "status" SET DATA TYPE "public"."draft_status" USING "status"::"public"."draft_status";--> statement-breakpoint
ALTER TABLE "proposal_drafts" ADD COLUMN "source_type" "draft_source_type" NOT NULL;