import XCTest

/// Activity chat in Debug mock-member mode with the chat-photos fixture: photos sit in the conversation, a double
/// tap hearts a message (and a second one takes it back), and the long-press menu offers both reactions.
final class ChatReactionsUITests: XCTestCase {
    override func setUp() { continueAfterFailure = false }

    private func openChat() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["--mock-member", "--screen=chat"]
        app.launch()
        app.skipOnboardingTourIfShown()
        XCTAssertTrue(app.descendants(matching: .any)["event.chat.messages"].waitForExistence(timeout: 20), "chat sheet did not open")
        return app
    }

    func testPhotosShowInTheConversationWithTheirReactions() {
        let app = openChat()
        let photo = app.descendants(matching: .any)["event.chat.photo.elissa-woode_0"]
        XCTAssertTrue(photo.waitForExistence(timeout: 10), "the member's photo is in the chat")
        XCTAssertTrue(app.buttons["event.chat.photo.elissa-woode_0.reaction.heart"].exists, "the photo shows its hearts")
        XCTAssertTrue(app.descendants(matching: .any)["event.chat.typing"].exists, "a coworker is typing")
    }

    func testDoubleTapHeartsAMessageAndASecondDoubleTapRemovesIt() {
        let app = openChat()
        let message = app.descendants(matching: .any)["event.chat.message.m1"]
        XCTAssertTrue(message.waitForExistence(timeout: 10))
        let heart = app.buttons["event.chat.message.m1.reaction.heart"]
        XCTAssertFalse(heart.exists, "no reaction yet")
        message.doubleTap()
        XCTAssertTrue(heart.waitForExistence(timeout: 5), "double tap puts a heart on the message")
        message.doubleTap()
        XCTAssertTrue(heart.waitForNonExistence(timeout: 5), "a second double tap takes the heart back")
    }

    func testLongPressOffersHeartAndThumbsUp() {
        let app = openChat()
        let message = app.descendants(matching: .any)["event.chat.message.m1"]
        XCTAssertTrue(message.waitForExistence(timeout: 10))
        message.press(forDuration: 1.0)
        let thumbs = app.buttons["Thumbs up"]
        XCTAssertTrue(thumbs.waitForExistence(timeout: 5), "long press opens the reaction menu")
        XCTAssertTrue(app.buttons["Heart"].exists)
        thumbs.tap()
        XCTAssertTrue(app.buttons["event.chat.message.m1.reaction.thumbs_up"].waitForExistence(timeout: 5))
    }
}
