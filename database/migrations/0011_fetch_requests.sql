CREATE TYPE "public"."fetch_request_status" AS ENUM('REQUESTED', 'FETCHING', 'DONE', 'FAILED');--> statement-breakpoint
CREATE TABLE "fetch_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"requested_by" uuid,
	"status" "fetch_request_status" DEFAULT 'REQUESTED' NOT NULL,
	"fired_at" timestamp with time zone,
	"fire_error" text,
	"session_url" text,
	"picked_up_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"run_id" uuid,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fetch_requests" ADD CONSTRAINT "fetch_requests_profile_id_search_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_requests" ADD CONSTRAINT "fetch_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fetch_requests" ADD CONSTRAINT "fetch_requests_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fetch_requests_one_open_per_profile_uq" ON "fetch_requests" USING btree ("profile_id") WHERE "fetch_requests"."status" in ('REQUESTED', 'FETCHING');--> statement-breakpoint
CREATE INDEX "fetch_requests_profile_created_idx" ON "fetch_requests" USING btree ("profile_id","created_at");