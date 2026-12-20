import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { setDraftStatus } from "@/modules/proposals/drafts";

/** Body: { status: "DRAFT" | "SENT" | "WON" | "LOST" }, set by hand. */
export const PATCH = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return setDraftStatus(db, actor, uuidParam.parse(params.id), body, requestId);
});
