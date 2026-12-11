import Foundation

/// Who may join a team-only event. Display only: the server (setRsvpV1) refuses outsiders on its own.
public enum DIPTeamAccess {
    /// True when the event is limited to teams, the member is on none of them, has not already joined, and is not an
    /// organizer or admin (who may join any event in their company).
    public static func isOutside(eventTeamIDs: [String], memberTeamIDs: [String], isJoined: Bool, bypassesTeams: Bool) -> Bool {
        guard !eventTeamIDs.isEmpty, !isJoined, !bypassesTeams else { return false }
        return Set(eventTeamIDs).isDisjoint(with: memberTeamIDs)
    }
}
