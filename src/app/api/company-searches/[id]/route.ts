import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { getSearch, updateSearch } from "@/modules/company-search/service";

export const GET = userRoute("OPERATOR", async ({ db, actor, params }) =>
  getSearch(db, actor, uuidParam.parse(params.id)),
);

/** Replaces the search's settings. Runs already started keep the criteria they started with. */
export const PUT = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return updateSearch(db, actor, uuidParam.parse(params.id), body, requestId);
});
