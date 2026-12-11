/** The `audience` entry of an event for the whole company (team ids are `team_<hash>`, so they never collide with it). */
export const AUDIENCE_ALL = "all";

/**
 * Server-owned `audience` of an event: ["all"] when it targets no teams, else its teamIds. Security Rules let a member read
 * an event whose audience shares an entry with ["all"] + their users/{uid}.teamIds, and the app's feed filters
 * `audience array-contains-any` on that same list (docs/contracts: Event.audience).
 */
export function eventAudience(teamIds: readonly string[] | undefined): string[] {
  return teamIds && teamIds.length > 0 ? [...teamIds] : [AUDIENCE_ALL];
}
