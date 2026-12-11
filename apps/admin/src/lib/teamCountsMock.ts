import { TAGS } from "./catalog";
import type { AiBucket, TeamInterestCounts } from "./adminTypes";

// Deterministic interests for the demo company's members, so team-scoped numbers (the New event tag chips, the Dipbot
// interests step) differ by team in the preview. Each team leans towards a few tags. No network, no randomness.

/** Share of members who like each tag across the company. */
const BASE_SHARE: Record<string, number> = {
  "tag-fitness": 0.62, "tag-outdoors": 0.55, "tag-exploring": 0.35, "tag-food": 0.8, "tag-games": 0.5, "tag-music": 0.45,
  "tag-learning": 0.3, "tag-wellness": 0.25, "tag-arts": 0.2, "tag-volunteering": 0.18,
};
/** What each demo team likes more than the rest (by team id). */
const TEAM_LEANS: Record<string, string[]> = {
  "team-engineering": ["tag-games", "tag-learning"],
  "team-design": ["tag-arts", "tag-exploring"],
  "team-sales": ["tag-food", "tag-fitness"],
  "team-marketing": ["tag-music", "tag-food"],
  "team-people-ops": ["tag-wellness", "tag-volunteering"],
  "team-customer-success": ["tag-outdoors", "tag-wellness"],
};

/** FNV-1a over the text, folded to 0..999. */
function roll(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % 1000;
}

export interface MockTeamMember { id: string; teamIds: string[]; status: string }

/** Whether a demo member likes a tag: the base share, raised for the tags their teams lean towards. */
export function mockLikes(member: MockTeamMember, tagId: string): boolean {
  const lean = member.teamIds.some((team) => TEAM_LEANS[team]?.includes(tagId)) ? 0.35 : 0;
  return roll(`${member.id}|${tagId}`) < Math.min(0.95, (BASE_SHARE[tagId] ?? 0.2) + lean) * 1000;
}

/** getTeamInterestCountsV1 for the demo: active members in any of the teams, each counted once. */
export function mockTeamCounts(members: readonly MockTeamMember[], teamIds: readonly string[]): TeamInterestCounts {
  const wanted = new Set(teamIds);
  const inScope = members.filter((m) => m.status === "active" && m.teamIds.some((id) => wanted.has(id)));
  const counts: Record<string, number> = {};
  for (const tag of TAGS) counts[tag.id] = inScope.filter((m) => mockLikes(m, tag.id)).length;
  return { counts, memberCount: inScope.length };
}

/** The server's privacy floor: fewer than 5 members never shows as a bucket. */
export function bucketOf(count: number): AiBucket | null {
  return count >= 20 ? "20+" : count >= 10 ? "10-19" : count >= 5 ? "5-9" : null;
}

/** The Dipbot interests step for a team scope: tags at or over the floor, most liked first, and the thin ones. */
export function scopedInterests(counts: TeamInterestCounts): { top: { tagId: string; bucket: AiBucket }[]; thin: string[] } {
  const ranked = Object.entries(counts.counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked.flatMap(([tagId, n]) => { const bucket = bucketOf(n); return bucket ? [{ tagId, bucket }] : []; }).slice(0, 6);
  const thin = ranked.filter(([, n]) => n > 0 && bucketOf(n) === null).map(([tagId]) => tagId).slice(0, 4);
  return { top, thin };
}
