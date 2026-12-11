// Saving a member's teams from the Members table (TeamCell): optimistic, through the existing member update
// callable (updateMemberV1 with the row's `revision` as expectedRevision), reverted on failure. No React.

import type { AdminOpsApi } from "./adminApi";
import type { Member } from "./adminTypes";
import { ApiError } from "./contract";

type Rows = (change: (items: Member[]) => Member[]) => void;
const replace = (id: string, next: (m: Member) => Member): ((items: Member[]) => Member[]) => (items) => items.map((m) => (m.id === id ? next(m) : m));

export type TeamSaveOutcome =
  | { kind: "saved"; member: Member }
  /** Someone else changed the member first: the row now shows their latest version (or the original when it can't be read). */
  | { kind: "conflict"; member: Member }
  | { kind: "failed"; error: unknown };

/**
 * Shows the new teams at once, then saves them with the revision the row was loaded at. On success the row takes the
 * server's member (new revision); on a revision conflict it takes the latest member; on any other failure it goes back
 * to what it was. Never throws.
 */
export async function saveMemberTeams(api: Pick<AdminOpsApi, "updateMember" | "getMember">, member: Member, teamIds: string[], rows: Rows): Promise<TeamSaveOutcome> {
  rows(replace(member.id, (m) => ({ ...m, teamIds })));
  try {
    const saved = await api.updateMember(member.id, member.revision, { teamIds });
    rows(replace(member.id, () => saved));
    return { kind: "saved", member: saved };
  } catch (error) {
    const conflict = error instanceof ApiError && (error.code === "aborted" || error.reason === "REVISION_CONFLICT");
    if (conflict) {
      const latest = await api.getMember(member.id).catch(() => member);
      rows(replace(member.id, () => latest));
      return { kind: "conflict", member: latest };
    }
    rows(replace(member.id, (m) => ({ ...m, teamIds: member.teamIds })));
    return { kind: "failed", error };
  }
}
