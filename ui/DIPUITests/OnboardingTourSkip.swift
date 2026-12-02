import XCTest

extension XCUIApplication {
    /// A fresh install (the mock member has no finished tour record) opens on the onboarding tour, which covers the
    /// shell and takes its taps; skip it the way a member would before using the tab bar.
    /// Skip can land on the interests step ("Skip for now"), and the tour draws its own copy of the tab bar, so keep
    /// skipping (bounded) until the tour's title is gone. Does nothing when the tour was already finished.
    func skipOnboardingTourIfShown(file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(buttons["home.tab.Profile"].firstMatch.waitForExistence(timeout: 20), "the app did not open",
                      file: file, line: line)
        let tourTitle = staticTexts["onboarding.tour.title"]
        let skipTour = buttons["onboarding.tour.skip"]
        let skipInterests = buttons["onboarding.interests.skip"]
        guard skipTour.waitForExistence(timeout: 5) || skipInterests.exists else { return }
        for _ in 0..<4 where tourTitle.exists {
            if skipInterests.exists { skipInterests.tap() } else if skipTour.exists { skipTour.tap() }
            _ = tourTitle.waitForNonExistence(timeout: 4)
        }
        XCTAssertTrue(tourTitle.waitForNonExistence(timeout: 10), "the onboarding tour did not close", file: file, line: line)
    }

    /// The tour's closing reveal still holds the shell's taps for a moment after Skip disappears, so a tap can be
    /// swallowed: tap the tab until it is selected (bounded), then require it.
    func selectTab(_ tab: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let selected = NSPredicate(format: "isSelected == true")
        for _ in 0..<3 where !tab.isSelected {
            tab.tap()
            _ = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: selected, object: tab)], timeout: 3)
        }
        XCTAssertTrue(tab.isSelected, "the \(tab.label) tab did not open", file: file, line: line)
    }
}
