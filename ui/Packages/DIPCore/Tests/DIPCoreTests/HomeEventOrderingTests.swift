import DIPCore
import Foundation
import XCTest

/// Home ordering with team-only events: joined and very-soon events first, then team events, then the rest; stable.
final class HomeEventOrderingTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func event(_ id: String, team: Bool = false, inHours hours: Double? = 72) -> DIPEventSummary {
        DIPEventSummary(
            id: id, title: id, locality: "", image: .asset("event"),
            teamIDs: team ? ["team-\(id)"] : [], teamNames: team ? ["Team \(id)"] : [],
            startTime: hours.map { now.addingTimeInterval($0 * 3600) })
    }

    private func ids(_ events: [DIPEventSummary], joined: Set<String> = [], overlaps: DIPCalendarOverlaps? = nil) -> [String] {
        if let overlaps {
            return DIPHomeEventOrdering.ordered(events, joinedIDs: joined, overlaps: overlaps, now: now).map(\.id)
        }
        return DIPHomeEventOrdering.ordered(events, joinedIDs: joined, now: now).map(\.id)
    }

    func testTeamEventsComeBeforeOtherEvents() {
        let events = [event("a"), event("b", team: true), event("c"), event("d", team: true)]
        XCTAssertEqual(ids(events), ["b", "d", "a", "c"])
    }

    func testJoinedEventsStayAheadOfTeamEvents() {
        let events = [event("a"), event("b", team: true), event("c"), event("d")]
        XCTAssertEqual(ids(events, joined: ["d"]), ["d", "b", "a", "c"])
        XCTAssertEqual(ids(events, joined: ["c", "a"]), ["a", "c", "b", "d"])
    }

    func testJoinedTeamEventCountsAsJoined() {
        let events = [event("a"), event("b", team: true), event("c", team: true)]
        XCTAssertEqual(ids(events, joined: ["c"]), ["c", "b", "a"])
    }

    func testVerySoonEventsStayAheadOfTeamEvents() {
        let events = [event("a"), event("b", team: true), event("c", inHours: 3), event("d", inHours: 30)]
        XCTAssertEqual(ids(events), ["c", "b", "a", "d"])
    }

    func testVerySoonWindowBoundaries() {
        let window = DIPHomeEventOrdering.verySoonWindow
        XCTAssertEqual(window, 24 * 60 * 60)
        XCTAssertTrue(DIPHomeEventOrdering.isVerySoon(now, now: now))
        XCTAssertTrue(DIPHomeEventOrdering.isVerySoon(now.addingTimeInterval(window), now: now))
        XCTAssertFalse(DIPHomeEventOrdering.isVerySoon(now.addingTimeInterval(window + 1), now: now))
        XCTAssertFalse(DIPHomeEventOrdering.isVerySoon(now.addingTimeInterval(-60), now: now))
        XCTAssertFalse(DIPHomeEventOrdering.isVerySoon(nil, now: now))
    }

    func testEventsWithoutStartTimeAreNotVerySoon() {
        let events = [event("a", inHours: nil), event("b", team: true, inHours: nil)]
        XCTAssertEqual(ids(events), ["b", "a"])
    }

    func testOrderIsStableWithinEachGroup() {
        let events = [
            event("r1"), event("t1", team: true), event("s1", inHours: 1), event("r2"),
            event("t2", team: true), event("j1"), event("s2", inHours: 20), event("t3", team: true), event("r3")
        ]
        XCTAssertEqual(ids(events, joined: ["j1"]), ["s1", "j1", "s2", "t1", "t2", "t3", "r1", "r2", "r3"])
    }

    func testNothingChangesWithoutTeamEvents() {
        let events = [event("a"), event("b", inHours: 2), event("c"), event("d", inHours: 5)]
        XCTAssertEqual(ids(events, joined: ["c"]), ["a", "b", "c", "d"])
        XCTAssertEqual(ids([]), [])
    }

    func testCalendarFitStillAppliesWithinGroups() {
        let events = [event("a"), event("b", team: true), event("c"), event("d", team: true), event("e", team: true)]
        let overlaps = DIPCalendarOverlaps(dip: ["b"], personal: ["a"])
        XCTAssertEqual(ids(events, overlaps: overlaps), ["d", "e", "b", "c", "a"])
        XCTAssertEqual(ids(events, overlaps: DIPCalendarOverlaps.none), ["b", "d", "e", "a", "c"])
    }

    func testCalendarFitAloneWithoutTeamEvents() {
        let events = [event("a"), event("b"), event("c")]
        let overlaps = DIPCalendarOverlaps(dip: ["a"])
        XCTAssertEqual(ids(events, joined: ["c"], overlaps: overlaps), ["b", "c", "a"])
    }
}
