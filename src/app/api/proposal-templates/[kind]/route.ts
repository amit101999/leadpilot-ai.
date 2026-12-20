import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { draftKindSchema, updateTemplate } from "@/modules/proposals/templates";

/** Replaces the house template for one kind (UPWORK_PROPOSAL, COLD_EMAIL or DIRECT_MESSAGE). */
export const PUT = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return updateTemplate(db, actor, draftKindSchema.parse(params.kind), body, requestId);
});
