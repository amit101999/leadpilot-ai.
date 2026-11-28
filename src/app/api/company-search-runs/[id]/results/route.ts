import { parseQuery, userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { listResults, resultsQuerySchema } from "@/modules/company-search/service";

/** ?status=RELEVANT|IRRELEVANT|ALL&page=&pageSize= */
export const GET = userRoute("OPERATOR", async ({ req, db, actor, params }) =>
  listResults(db, actor, uuidParam.parse(params.id), parseQuery(req, resultsQuerySchema)),
);
