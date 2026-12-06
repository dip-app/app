import XCTest

/// The weekly challenge page's "Preview weekly rewards" button in Debug mock-member mode: it opens the weekly rewards sheet, and
/// "See all rewards" goes on to the Rewards tab.
final class WeeklyRewardsPreviewUITests: XCTestCase {
    override func setUp() { continueAfterFailure = false }

    func testPreviewWeeklyRewardsOpensTheSheetAndSeeAllOpensRewards() {
        let app = XCUIApplication()
        app.launchArguments = ["--mock-member"]
        app.launch()
        app.skipOnboardingTourIfShown()

        XCTAssertFalse(app.buttons["challenge.previewRewards"].exists, "Home itself has no rewards preview button")
        let card = app.descendants(matching: .any)["home.challenge"]
        XCTAssertTrue(card.waitForExistence(timeout: 20), "Home shows this week's challenge")
        card.tap()

        let button = app.buttons["challenge.previewRewards"]
        XCTAssertTrue(button.waitForExistence(timeout: 10), "the challenge page shows the Preview weekly rewards button")
        if !button.isHittable { app.swipeUp() }
        button.tap()

        let sheet = app.descendants(matching: .any)["rewards.preview.sheet"]
        XCTAssertTrue(sheet.waitForExistence(timeout: 5), "the button opens the weekly rewards preview")
        XCTAssertTrue(app.descendants(matching: .any)["rewards.preview.points"].exists, "the preview shows the member's points")

        let seeAll = app.buttons["rewards.preview.seeAll"]
        if !seeAll.isHittable { sheet.swipeUp() }
        seeAll.tap()
        XCTAssertTrue(sheet.waitForNonExistence(timeout: 5), "See all rewards closes the preview")
        XCTAssertTrue(app.descendants(matching: .any)["rewards.content"].waitForExistence(timeout: 5), "and opens the Rewards tab")
    }
}
