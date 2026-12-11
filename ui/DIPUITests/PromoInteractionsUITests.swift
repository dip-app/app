import XCTest

/// Promo interactions in Debug mock-member mode: the unlocked challenge reward and its code, the invite toast, and
/// the heart on album photo tiles.
final class PromoInteractionsUITests: XCTestCase {
    override func setUp() { continueAfterFailure = false }

    private func launch(_ arguments: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--mock-member"] + arguments
        app.launch()
        app.skipOnboardingTourIfShown()
        return app
    }

    func testUnlockedChallengeRewardShowsItsCode() {
        let app = launch(["--screen=rewards"])
        let unlocked = app.descendants(matching: .any)["rewards.challenge.unlocked"]
        XCTAssertTrue(unlocked.waitForExistence(timeout: 20), "the challenge reward is marked Unlocked")
        let show = app.buttons["rewards.challenge.showCode"]
        XCTAssertTrue(show.exists)
        show.tap()
        let code = app.descendants(matching: .any)["rewards.code.value"]
        XCTAssertTrue(code.waitForExistence(timeout: 5), "Show code opens the code sheet")
        XCTAssertTrue(app.descendants(matching: .any)["rewards.code.trademark"].exists, "the sheet carries the brand disclaimer")
        XCTAssertTrue(app.descendants(matching: .any)["rewards.code.redeemed"].waitForExistence(timeout: 5), "opening the code redeems the reward and dates it")
        // Copy code is the sheet's main action: the shared bottom-bar pill, which turns into "Copied".
        let copy = app.buttons["rewards.code.copy"]
        XCTAssertTrue(copy.isHittable, "Copy code sits in the bottom bar, in view")
        copy.tap()
        let copied = expectation(for: NSPredicate(format: "label CONTAINS 'Copied'"), evaluatedWith: copy)
        wait(for: [copied], timeout: 5)
        app.buttons["rewards.code.close"].tap()
        XCTAssertTrue(code.waitForNonExistence(timeout: 5))
        // Redeemed for the session: the tag changes and Show code still opens the same code.
        XCTAssertTrue(app.descendants(matching: .any)["rewards.challenge.redeemed"].waitForExistence(timeout: 5), "the card now reads Redeemed")
        XCTAssertFalse(unlocked.exists, "instead of Unlocked")
        XCTAssertTrue(show.exists, "Show code stays on the redeemed reward")
    }

    func testSendingAnInviteShowsTheSentToast() {
        let app = launch(["--screen=invite-picker"])
        let search = app.textFields["invite.search"]
        XCTAssertTrue(search.waitForExistence(timeout: 20), "invite sheet did not open")
        search.tap()
        search.typeText("pr")
        let send = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'invite.send.'")).firstMatch
        XCTAssertTrue(send.waitForExistence(timeout: 10), "a coworker can be invited")
        send.tap()
        let toast = app.descendants(matching: .any)["invite.toast"]
        XCTAssertTrue(toast.waitForExistence(timeout: 10), "the sent toast drops in")
        XCTAssertTrue(toast.waitForNonExistence(timeout: 8), "the toast leaves by itself")
    }

    /// Two invites in quick succession share one toast that names both people.
    func testQuickInvitesShareOneToast() {
        let app = launch(["--screen=invite-picker"])
        let search = app.textFields["invite.search"]
        XCTAssertTrue(search.waitForExistence(timeout: 20), "invite sheet did not open")
        search.tap()
        search.typeText("pr") // Priya and Prisha
        let sends = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'invite.send.'"))
        XCTAssertTrue(sends.element(boundBy: 1).waitForExistence(timeout: 10), "two coworkers can be invited")
        let first = app.buttons[sends.element(boundBy: 0).identifier]
        let second = app.buttons[sends.element(boundBy: 1).identifier]
        first.tap()
        second.tap()
        let toast = app.descendants(matching: .any)["invite.toast"]
        XCTAssertTrue(toast.waitForExistence(timeout: 10), "the sent toast drops in")
        let both = NSPredicate(format: "label CONTAINS ' and '")
        XCTAssertEqual(XCTWaiter.wait(for: [expectation(for: both, evaluatedWith: toast)], timeout: 5), .completed,
                       "one toast names both people, not \(toast.label)")
    }

    func testAlbumTileHeartTogglesTheMembersHeart() {
        let app = launch(["--screen=chat"])
        XCTAssertTrue(app.descendants(matching: .any)["event.chat.messages"].waitForExistence(timeout: 20))
        let photo = app.descendants(matching: .any)["event.chat.photo.priya-raman_0"]
        XCTAssertTrue(photo.waitForExistence(timeout: 10))
        photo.tap() // opens the album at that photo
        let close = app.buttons["album.photo.close"]
        if close.waitForExistence(timeout: 10) { close.tap() }
        let heart = app.buttons["album.photo.priya-raman_0.heart"]
        XCTAssertTrue(heart.waitForExistence(timeout: 10), "album tiles carry a heart")
        XCTAssertEqual(heart.label, "Heart")
        heart.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "identifier == 'album.photo.priya-raman_0.heart' AND label == 'Remove heart'")).firstMatch.waitForExistence(timeout: 5))
        heart.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "identifier == 'album.photo.priya-raman_0.heart' AND label == 'Heart'")).firstMatch.waitForExistence(timeout: 5))
    }
}
