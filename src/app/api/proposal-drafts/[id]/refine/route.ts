import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { refineDraft } from "@/modules/proposals/drafts";
import { getProviders } from "@/modules/providers";

/** Body: { message }. One chat turn; returns { version, refinementsLeft }. */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return refineDraft(db, getProviders().proposalAi, actor, uuidParam.parse(params.id), body, requestId);
});
