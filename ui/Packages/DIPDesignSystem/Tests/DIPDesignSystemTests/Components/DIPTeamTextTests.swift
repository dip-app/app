import XCTest

@testable import DIPDesignSystem

/// Team chip text in the development language (English).
final class DIPTeamTextTests: XCTestCase {
    func testChipLabelNamesOneTwoOrFirstAndCount() {
        XCTAssertEqual(DIPTeamText.label(teamNames: ["Design"]), "Design")
        XCTAssertEqual(DIPTeamText.label(teamNames: ["Design", "Platform"]), "Design + Platform")
        XCTAssertEqual(DIPTeamText.label(teamNames: ["Design", "Platform", "Ops"]), "Design +2")
        XCTAssertEqual(DIPTeamText.label(teamNames: ["Design", "Platform", "Ops", "Sales"]), "Design +3")
    }

    func testChipLabelFallsBackToTeamWithoutNames() {
        XCTAssertEqual(DIPTeamText.label(teamNames: []), "Team")
        XCTAssertEqual(DIPTeamText.label(teamNames: ["", "  "]), "Team")
        XCTAssertEqual(DIPTeamText.label(teamNames: [" ", "Design"]), "Design")
    }

    func testSpokenLabel() {
        XCTAssertEqual(DIPTeamText.accessibilityLabel(teamNames: ["Design"]), "For team Design")
        XCTAssertEqual(DIPTeamText.accessibilityLabel(teamNames: []), "Team event")
        let several = DIPTeamText.accessibilityLabel(teamNames: ["Design", "Platform"])
        XCTAssertTrue(several.hasPrefix("For teams "))
        XCTAssertTrue(several.contains("Design"))
        XCTAssertTrue(several.contains("Platform"))
    }
}
