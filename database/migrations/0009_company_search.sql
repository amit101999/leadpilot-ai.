CREATE TYPE "public"."company_result_status" AS ENUM('RELEVANT', 'IRRELEVANT');--> statement-breakpoint
CREATE TYPE "public"."company_search_run_status" AS ENUM('QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED', 'FAILED');--> statement-breakpoint
CREATE TABLE "apollo_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid,
	"endpoint" text NOT NULL,
	"ok" boolean NOT NULL,
	"http_status" integer,
	"latency_ms" integer NOT NULL,
	"attempts" integer NOT NULL,
	"records" integer DEFAULT 0 NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"minute_left" integer,
	"hour_left" integer,
	"day_left" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"apollo_id" text NOT NULL,
	"name" text,
	"domain" text,
	"website_url" text,
	"linkedin_url" text,
	"phone" text,
	"founded_year" integer,
	"short_description" text,
	"seo_description" text,
	"industry" text,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"technologies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"estimated_employees" integer,
	"annual_revenue" bigint,
	"country" text,
	"state" text,
	"city" text,
	"naics_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sic_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"raw_search" jsonb,
	"raw_enrichment" jsonb,
	"enriched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"user_id" uuid,
	"row_count" integer NOT NULL,
	"criteria_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_search_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"search_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"status" "company_result_status" NOT NULL,
	"matched_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ai_verdict" text,
	"ai_score" integer,
	"rank" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_results_ai_score_chk" CHECK ("company_search_results"."ai_score" is null or ("company_search_results"."ai_score" between 0 and 100))
);
--> statement-breakpoint
CREATE TABLE "company_search_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"search_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "company_search_run_status" DEFAULT 'QUEUED' NOT NULL,
	"criteria_snapshot" jsonb NOT NULL,
	"max_results" integer NOT NULL,
	"max_credits" integer NOT NULL,
	"next_page" integer DEFAULT 1,
	"pending_company_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"discovered_count" integer DEFAULT 0 NOT NULL,
	"duplicate_count" integer DEFAULT 0 NOT NULL,
	"enriched_count" integer DEFAULT 0 NOT NULL,
	"cache_reused_count" integer DEFAULT 0 NOT NULL,
	"relevant_count" integer DEFAULT 0 NOT NULL,
	"irrelevant_count" integer DEFAULT 0 NOT NULL,
	"search_credits" integer DEFAULT 0 NOT NULL,
	"enrich_credits" integer DEFAULT 0 NOT NULL,
	"stop_reason" text,
	"pause_requested_at" timestamp with time zone,
	"stop_requested_at" timestamp with time zone,
	"lease_owner" text,
	"lease_expires_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_runs_limits_chk" CHECK ("company_search_runs"."max_results" >= 1 and "company_search_runs"."max_credits" >= 1)
);
--> statement-breakpoint
CREATE TABLE "company_searches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"criteria" jsonb NOT NULL,
	"default_max_results" integer NOT NULL,
	"default_max_credits" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "apollo_calls" ADD CONSTRAINT "apollo_calls_run_id_company_search_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."company_search_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_exports" ADD CONSTRAINT "company_exports_run_id_company_search_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."company_search_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_exports" ADD CONSTRAINT "company_exports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_search_results" ADD CONSTRAINT "company_search_results_run_id_company_search_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."company_search_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_search_results" ADD CONSTRAINT "company_search_results_search_id_company_searches_id_fk" FOREIGN KEY ("search_id") REFERENCES "public"."company_searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_search_results" ADD CONSTRAINT "company_search_results_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD CONSTRAINT "company_search_runs_search_id_company_searches_id_fk" FOREIGN KEY ("search_id") REFERENCES "public"."company_searches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD CONSTRAINT "company_search_runs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_searches" ADD CONSTRAINT "company_searches_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apollo_calls_created_idx" ON "apollo_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "apollo_calls_run_idx" ON "apollo_calls" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "companies_apollo_id_uq" ON "companies" USING btree ("apollo_id");--> statement-breakpoint
CREATE INDEX "companies_domain_idx" ON "companies" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "company_exports_run_idx" ON "company_exports" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_results_run_company_uq" ON "company_search_results" USING btree ("run_id","company_id");--> statement-breakpoint
CREATE INDEX "company_results_search_idx" ON "company_search_results" USING btree ("search_id","status");--> statement-breakpoint
CREATE INDEX "company_results_company_idx" ON "company_search_results" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_runs_requester_idempotency_uq" ON "company_search_runs" USING btree ("requested_by","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "company_runs_one_active_per_search_uq" ON "company_search_runs" USING btree ("search_id") WHERE "company_search_runs"."status" in ('QUEUED', 'RUNNING', 'PAUSED');--> statement-breakpoint
CREATE INDEX "company_runs_search_created_idx" ON "company_search_runs" USING btree ("search_id","created_at");--> statement-breakpoint
CREATE INDEX "company_runs_status_idx" ON "company_search_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "company_searches_owner_idx" ON "company_searches" USING btree ("owner_user_id","archived_at");