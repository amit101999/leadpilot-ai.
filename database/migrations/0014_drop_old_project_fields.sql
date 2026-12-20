ALTER TABLE "past_projects" ALTER COLUMN "description" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "past_projects" DROP COLUMN "problem";--> statement-breakpoint
ALTER TABLE "past_projects" DROP COLUMN "solution";--> statement-breakpoint
ALTER TABLE "past_projects" DROP COLUMN "outcomes";--> statement-breakpoint
ALTER TABLE "past_projects" DROP COLUMN "duration";--> statement-breakpoint
ALTER TABLE "past_projects" DROP COLUMN "tags";--> statement-breakpoint
ALTER TABLE "proposal_templates" DROP COLUMN "signature";