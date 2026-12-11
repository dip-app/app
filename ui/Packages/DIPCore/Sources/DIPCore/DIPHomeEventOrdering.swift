import Foundation

/// Home's event order once team-only events are in the list: events the member joined and events starting very soon
/// stay at the front, then team-only events, then everything else. Stable within each group; nothing is hidden.
public enum DIPHomeEventOrdering {
    /// An event starting within this long from now counts as "very soon" and keeps its place at the front.
    public static let verySoonWindow: TimeInterval = 24 * 60 * 60

    /// True when `startTime` is known and falls within the next `verySoonWindow`.
    public static func isVerySoon(_ startTime: Date?, now: Date) -> Bool {
        guard let startTime else { return false }
        let lead = startTime.timeIntervalSince(now)
        return lead >= 0 && lead <= verySoonWindow
    }

    /// Groups `events` (joined or very soon, then team-only, then the rest), keeping their incoming relative order
    /// within each group. With no team-only event in the list the order is returned unchanged.
    public static func ordered(_ events: [DIPEventSummary], joinedIDs: Set<String>, now: Date) -> [DIPEventSummary] {
        guard events.contains(where: \.isTeamOnly) else { return events }
        var front: [DIPEventSummary] = []
        var team: [DIPEventSummary] = []
        var rest: [DIPEventSummary] = []
        for event in events {
            if joinedIDs.contains(event.id) || isVerySoon(event.startTime, now: now) {
                front.append(event)
            } else if event.isTeamOnly {
                team.append(event)
            } else {
                rest.append(event)
            }
        }
        return front + team + rest
    }

    /// Calendar fit runs first and the grouping second, so fit order (free, then busy, then conflicting) still holds
    /// inside each group.
    public static func ordered(
        _ events: [DIPEventSummary], joinedIDs: Set<String>, overlaps: DIPCalendarOverlaps, now: Date
    ) -> [DIPEventSummary] {
        ordered(DIPCalendarFit.prioritized(events, id: { $0.id }, overlaps: overlaps), joinedIDs: joinedIDs, now: now)
    }
}
