import XCTest
@testable import DIPCore

final class TeamAccessTests: XCTestCase {
    func testEveryoneEventIsNeverOutside() {
        XCTAssertFalse(DIPTeamAccess.isOutside(eventTeamIDs: [], memberTeamIDs: [], isJoined: false, bypassesTeams: false))
    }
    func testMemberOfAnyListedTeamIsInside() {
        XCTAssertFalse(DIPTeamAccess.isOutside(eventTeamIDs: ["design", "growth"], memberTeamIDs: ["growth"], isJoined: false, bypassesTeams: false))
    }
    func testNonMemberIsOutside() {
        XCTAssertTrue(DIPTeamAccess.isOutside(eventTeamIDs: ["design"], memberTeamIDs: ["platform"], isJoined: false, bypassesTeams: false))
        XCTAssertTrue(DIPTeamAccess.isOutside(eventTeamIDs: ["design"], memberTeamIDs: [], isJoined: false, bypassesTeams: false))
    }
    func testJoinedMemberAndOrganizersAreNeverOutside() {
        XCTAssertFalse(DIPTeamAccess.isOutside(eventTeamIDs: ["design"], memberTeamIDs: [], isJoined: true, bypassesTeams: false))
        XCTAssertFalse(DIPTeamAccess.isOutside(eventTeamIDs: ["design"], memberTeamIDs: [], isJoined: false, bypassesTeams: true))
    }
}
