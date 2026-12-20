import { userRoute } from "@/lib/http/api";
import { indexAllProjects } from "@/modules/proposals/projects";
import { getProviders } from "@/modules/providers";

/** Embeds every project that is not indexed or out of date ("Index now"). */
export const POST = userRoute("OPERATOR", async ({ db, actor, requestId }) =>
  indexAllProjects(db, getProviders().proposalAi, actor, requestId),
);
