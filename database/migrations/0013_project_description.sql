ALTER TABLE "past_projects" ADD COLUMN "description" text;--> statement-breakpoint
-- One free-text description replaces problem / solution / outcomes / duration / tags. Existing projects keep all
-- their text: it is combined here, before 0014 drops the old columns.
UPDATE "past_projects" SET "description" = concat_ws(E'\n\n',
  "problem",
  "solution",
  CASE WHEN "outcomes" IS NOT NULL AND "outcomes" <> '' THEN 'Results: ' || "outcomes" END,
  CASE WHEN "duration" IS NOT NULL AND "duration" <> '' THEN 'Duration: ' || "duration" END,
  CASE WHEN jsonb_array_length("tags") > 0
    THEN 'Tags: ' || (SELECT string_agg(t, ', ') FROM jsonb_array_elements_text("tags") AS t) END
);--> statement-breakpoint
-- The template signature field is removed; a signature already saved moves into the instructions.
UPDATE "proposal_templates"
SET "instructions" = "instructions" || E'\n\nEnd the message with this signature:\n' || "signature"
WHERE "signature" IS NOT NULL AND "signature" <> '';
