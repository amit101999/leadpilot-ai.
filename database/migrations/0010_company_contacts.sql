CREATE TYPE "public"."contact_job_status" AS ENUM('IDLE', 'FINDING', 'FOUND', 'REVEALING', 'DONE', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."suppression_kind" AS ENUM('EMAIL', 'DOMAIN');--> statement-breakpoint
CREATE TABLE "company_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"apollo_person_id" text NOT NULL,
	"company_id" uuid NOT NULL,
	"first_name" text,
	"last_name" text,
	"last_name_obfuscated" text,
	"title" text,
	"seniority" text,
	"departments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"has_email" boolean DEFAULT false NOT NULL,
	"has_direct_phone" boolean DEFAULT false NOT NULL,
	"email" text,
	"email_status" text,
	"linkedin_url" text,
	"city" text,
	"state" text,
	"country" text,
	"raw_search" jsonb,
	"raw_reveal" jsonb,
	"revealed_at" timestamp with time zone,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_run_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_suppressions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"kind" "suppression_kind" NOT NULL,
	"value" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contacts_status" "contact_job_status" DEFAULT 'IDLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contacts_found" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contacts_revealed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contact_credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contacts_error" text;--> statement-breakpoint
ALTER TABLE "company_search_runs" ADD COLUMN "contacts_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_contacts" ADD CONSTRAINT "company_contacts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_run_contacts" ADD CONSTRAINT "company_run_contacts_run_id_company_search_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."company_search_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_run_contacts" ADD CONSTRAINT "company_run_contacts_contact_id_company_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."company_contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_run_contacts" ADD CONSTRAINT "company_run_contacts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_suppressions" ADD CONSTRAINT "contact_suppressions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_contacts_person_uq" ON "company_contacts" USING btree ("apollo_person_id");--> statement-breakpoint
CREATE INDEX "company_contacts_company_idx" ON "company_contacts" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "company_contacts_email_idx" ON "company_contacts" USING btree ("email");--> statement-breakpoint
CREATE INDEX "company_contacts_last_used_idx" ON "company_contacts" USING btree ("last_used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "company_run_contacts_uq" ON "company_run_contacts" USING btree ("run_id","contact_id");--> statement-breakpoint
CREATE INDEX "company_run_contacts_contact_idx" ON "company_run_contacts" USING btree ("contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_suppressions_owner_value_uq" ON "contact_suppressions" USING btree ("owner_user_id","value");