import type { AdminStore, AdminTransaction } from "../../admin/application/ports";
import { AdminError } from "../../admin/domain/errors";
import { paths } from "../../admin/domain/ops";
import type { SuggestionsStore } from "../../suggestions/application/ports";
import { COMPANY_WIDE, countTeamMembers, type TeamMemberStats, type TeamScope } from "../domain/teamScope";
import type { InterestSource, InterestStat } from "./ports";

/** Member documents read for one team-scoped request (one bounded company scan, only the fields that count). */
export const TEAM_SCAN_LIMIT = 5000;

/**
 * Resolves requested team ids against the company's team catalog inside the caller's read: every id must name an existing,
 * active team of this company (TEAM_NOT_FOUND otherwise, like updateMemberV1). Empty or missing means the whole company.
 */
export async function resolveTeamScope(tx: AdminTransaction, companyId: string, teamIds: readonly string[] | undefined): Promise<TeamScope> {
  if (!teamIds || teamIds.length === 0) return COMPANY_WIDE;
  const docs = await tx.getMany(teamIds.map(id => paths.team(companyId, id)));
  const teamNames = docs.map(team => {
    if (!team || team.archived === true || typeof team.name !== "string") {
      throw new AdminError("invalid-argument", "TEAM_NOT_FOUND", "Choose teams from the catalog.", ["teamIds"]);
    }
    return team.name;
  });
  return { teamIds: [...teamIds], teamNames };
}

/** Exact member metrics of the teams, computed now from the member documents (never stored). */
export async function teamMemberStats(store: AdminStore, companyId: string, teamIds: readonly string[]): Promise<TeamMemberStats> {
  const rows = await store.queryDocs({ collection: "users" }, {
    where: [["companyId", "==", companyId]], select: ["companyId", "status", "teamIds", "interestTagIds"], limit: TEAM_SCAN_LIMIT,
  });
  return countTeamMembers(rows.map(row => row.data), companyId, teamIds);
}

export interface ScopedSources {
  interests: InterestSource;
  /** Active members in scope: the team members, or the company count from `companyCount`. */
  memberCount(companyId: string): Promise<number | null>;
}

/**
 * Interest and member-count sources for a scope. Company-wide returns the stored sources untouched; a team scope computes
 * both from one member scan (memoized for the request), so every Dipbot input describes the same people.
 */
export function scopedSources(store: AdminStore, interests: InterestSource, scope: TeamScope, companyCount?: (companyId: string) => Promise<number | null>): ScopedSources {
  if (scope.teamIds.length === 0) {
    return { interests, memberCount: companyId => (companyCount ? companyCount(companyId) : Promise.resolve(null)) };
  }
  let pending: Promise<TeamMemberStats> | null = null;
  const stats = (companyId: string) => (pending ??= teamMemberStats(store, companyId, scope.teamIds));
  return {
    interests: {
      async countsFor(companyId: string): Promise<InterestStat[] | null> {
        const { counts } = await stats(companyId);
        return [...counts.entries()].map(([tagId, memberCount]) => ({ tagId, memberCount }));
      },
    },
    memberCount: async companyId => (await stats(companyId)).memberCount,
  };
}

/** The company signals store with its member count replaced by the scope's (every other read stays company-wide). */
export function scopedSignals(store: SuggestionsStore, sources: ScopedSources, scope: TeamScope): SuggestionsStore {
  if (scope.teamIds.length === 0) return store;
  const scoped = Object.create(store) as SuggestionsStore;
  scoped.memberCount = companyId => sources.memberCount(companyId);
  return scoped;
}
