import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { updateProject } from "@/modules/proposals/projects";
import { getProviders } from "@/modules/providers";

/** Replaces the project's fields and re-embeds it when its text changed. There is no DELETE by design. */
export const PATCH = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return updateProject(db, getProviders().proposalAi, actor, uuidParam.parse(params.id), body, requestId);
});
