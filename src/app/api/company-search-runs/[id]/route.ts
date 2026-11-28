import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { getRun, toRunView } from "@/modules/company-search/service";

/** Progress of one run (polled by the run page). */
export const GET = userRoute("OPERATOR", async ({ db, actor, params }) => {
  const { run, search } = await getRun(db, actor, uuidParam.parse(params.id));
  return { ...toRunView(run), searchName: search.name };
});
