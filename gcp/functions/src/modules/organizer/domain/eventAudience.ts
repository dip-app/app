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

/** Roles that may join and manage every event of their company, whatever its teams. */
const ORGANIZER_ROLES: ReadonlySet<unknown> = new Set(["admin", "organizer"]);

/**
 * The stored `audience` of an event document: a missing field is the whole company (legacy events). A malformed field
 * yields [] so it never widens who may act on the event (organizers still may).
 */
export function storedAudience(event: Record<string, unknown>): string[] {
  const value = event.audience;
  if (value === undefined || value === null) return [AUDIENCE_ALL];
  return Array.isArray(value) && value.every(entry => typeof entry === "string") ? [...value] : [];
}

/**
 * Whether a member may join (and invite to) an event: organizers and admins always; anyone else when the event's
 * audience contains "all" or one of their `users/{uid}.teamIds`. The same audience test the member feed rule applies
 * (gcp/firestore.rules); opening an event directly is open to the whole company.
 */
export function memberInAudience(event: Record<string, unknown>, member: Record<string, unknown> | null | undefined): boolean {
  if (!member) return false;
  if (ORGANIZER_ROLES.has(member.role)) return true;
  const audience = storedAudience(event);
  if (audience.includes(AUDIENCE_ALL)) return true;
  const teams = Array.isArray(member.teamIds) ? member.teamIds : [];
  return teams.some(team => typeof team === "string" && audience.includes(team));
}

/** Copy for EVENT_NOT_FOR_TEAM (errors.eventNotForTeam). */
export const EVENT_NOT_FOR_TEAM_MESSAGE = "This event is only for some teams.";
