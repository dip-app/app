import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Team-scoped planning (Dipbot and interest counts for a subset of teams). Pure rules; no Firebase imports.
 *
 * Stored aggregates (companies/{c}/tagStats) are company-wide, so a team-scoped request recomputes the member metrics at
 * request time from the member documents: only active members of the company whose `teamIds` share at least one of the
 * requested teams count. An empty or missing team list means the whole company and changes nothing.
 */

/** Most teams one event, or one team-scoped Dipbot request, can target. */
export const MAX_SCOPE_TEAMS = 10;

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Optional `teamIds` of a request: unique ids, at most MAX_SCOPE_TEAMS. */
export const TeamIdsSchema = z.array(z.string().regex(ID)).max(MAX_SCOPE_TEAMS)
  .refine(ids => new Set(ids).size === ids.length).optional();

export interface TeamScope {
  /** Requested team ids, in request order; empty means the whole company. */
  teamIds: string[];
  /** Team names, same order as `teamIds` (resolved from the team documents). */
  teamNames: string[];
}

export const COMPANY_WIDE: TeamScope = Object.freeze({ teamIds: [], teamNames: [] }) as TeamScope;

export const isTeamScoped = (scope: TeamScope | undefined): scope is TeamScope => (scope?.teamIds.length ?? 0) > 0;

/**
 * Suffix for per-scope server documents (caches, charge keys): empty for the whole company, so company-wide documents and
 * keys stay exactly as before; otherwise a digest of the sorted ids, so the order of the request never matters.
 */
export function teamScopeKey(teamIds: readonly string[]): string {
  if (teamIds.length === 0) return "";
  const digest = createHash("sha256").update([...new Set(teamIds)].sort().join(",")).digest("hex").slice(0, 20);
  return `t${digest}`;
}

/** A team name as plain prompt data: one line, no control characters, at most 80 characters. */
export function promptTeamName(name: string): string {
  return name.normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** One sentence for the model: whom the plan is for. Null for the whole company. */
export function teamPlanningLine(scope: TeamScope | undefined): string | null {
  if (!isTeamScoped(scope)) return null;
  const names = scope.teamNames.map(promptTeamName).filter(Boolean);
  if (names.length === 0) return null;
  return `Planning for team${names.length === 1 ? "" : "s"}: ${names.join(", ")}. Member interests and member counts describe ${names.length === 1 ? "this team" : "these teams"} only, so suggest events that suit ${names.length === 1 ? "it" : "them"}.`;
}

export interface TeamMemberStats {
  /** Active members of the company in at least one of the teams. */
  memberCount: number;
  /** Interested members per tag id among them (tags nobody picked are absent). */
  counts: Map<string, number>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Active means not deactivated and not still invited (a missing status is active, as everywhere else). */
function isActiveMember(doc: Record<string, unknown>): boolean {
  return doc.status === undefined || doc.status === null || doc.status === "active";
}

/** Counts the members of `teamIds` and their interests from member documents of one company. Other companies never count. */
export function countTeamMembers(docs: readonly unknown[], companyId: string, teamIds: readonly string[]): TeamMemberStats {
  const wanted = new Set(teamIds);
  const counts = new Map<string, number>();
  let memberCount = 0;
  for (const doc of docs) {
    if (!isRecord(doc) || doc.companyId !== companyId || !isActiveMember(doc)) continue;
    const teams = Array.isArray(doc.teamIds) ? doc.teamIds : [];
    if (!teams.some(id => typeof id === "string" && wanted.has(id))) continue;
    memberCount += 1;
    const tags = new Set(Array.isArray(doc.interestTagIds) ? doc.interestTagIds.filter((id): id is string => typeof id === "string") : []);
    for (const tagId of tags) counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
  }
  return { memberCount, counts };
}
