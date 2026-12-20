import { z } from "zod";
import { parseQuery, userRoute } from "@/lib/http/api";
import { searchJobsForDraft } from "@/modules/proposals/drafts";

const query = z.object({ search: z.string().trim().max(200).optional().default("") });

/** Saved jobs to start a draft from (newest 10, or those matching `search` by title or Upwork id). */
export const GET = userRoute("OPERATOR", async ({ req, db, actor }) => {
  const { search } = parseQuery(req, query);
  return searchJobsForDraft(db, actor, search);
});
