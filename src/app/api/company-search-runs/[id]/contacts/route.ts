import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { listRunContacts } from "@/modules/company-search/contacts";
import { getRun } from "@/modules/company-search/service";

/** The run's people (masked until revealed) and the state of its contact job. */
export const GET = userRoute("OPERATOR", async ({ db, actor, params }) => {
  const runId = uuidParam.parse(params.id);
  const [{ run }, people] = await Promise.all([getRun(db, actor, runId), listRunContacts(db, actor, runId)]);
  return {
    status: run.contactsStatus,
    error: run.contactsError,
    found: run.contactsFound,
    revealed: run.contactsRevealed,
    credits: run.contactCredits,
    people,
  };
});
