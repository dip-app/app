import { z } from "zod";
import type { GetTeamInterestCountsResponse } from "../../../generated/models";
import { authorize, requireCaller } from "../../admin/application/context";
import { invalid } from "../../admin/domain/errors";
import { fieldsOf } from "../domain/request";
import { MAX_SCOPE_TEAMS } from "../domain/teamScope";
import type { AiDeps, Caller } from "./ports";
import { resolveTeamScope, teamMemberStats } from "./teamScope";

const RequestSchema = z.strictObject({
  contractVersion: z.literal(1),
  companyId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  teamIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).min(1).max(MAX_SCOPE_TEAMS).refine(ids => new Set(ids).size === ids.length),
});

/**
 * getTeamInterestCountsV1: interested members per catalog tag among the active members of the given teams, for the tag
 * chips of a team-targeted event (the company-wide chips read companies/{c}/tagStats directly). Organizers and admins
 * (`event.manage`), the same people who may read tagStats; the tenant comes from the caller's membership. Read-only: the
 * counts are computed from the member documents on each call and never stored.
 */
export async function getTeamInterestCounts(deps: AiDeps, rawCaller: Caller | null, data: unknown): Promise<GetTeamInterestCountsResponse> {
  const caller = requireCaller(rawCaller);
  const parsed = RequestSchema.safeParse(data);
  if (!parsed.success) throw invalid(fieldsOf(parsed.error));
  const { companyId, teamIds } = parsed.data;
  const scope = await deps.store.runReadOnly(async tx => {
    await authorize(tx, caller, companyId, "event.manage");
    return resolveTeamScope(tx, companyId, teamIds);
  });
  await deps.limiter?.consume(caller.uid);
  const [stats, catalog] = await Promise.all([teamMemberStats(deps.store, companyId, scope.teamIds), deps.catalog.list()]);
  // Catalog tags only (in catalog order), like the stored counts; tags nobody in the teams picked are left out (read as 0).
  const counts = catalog.flatMap(tag => {
    const memberCount = stats.counts.get(tag.id) ?? 0;
    return memberCount > 0 ? [{ tagId: tag.id, memberCount }] : [];
  });
  return { contractVersion: 1, teamIds: scope.teamIds, teamNames: scope.teamNames, memberCount: stats.memberCount, counts };
}
