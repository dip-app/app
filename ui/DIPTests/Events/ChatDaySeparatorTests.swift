import XCTest
@testable import DIP

final class ChatDaySeparatorTests: XCTestCase {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York")!
        return calendar
    }

    private func date(_ year: Int, _ month: Int, _ day: Int, _ hour: Int = 12) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour))!
    }

    func testTodayAndYesterday() {
        let now = date(2026, 12, 6, 9)
        XCTAssertEqual(DIPActivityChatScreen.separatorTitle(date(2026, 12, 6, 1), now: now, calendar: calendar), "Today")
        XCTAssertEqual(DIPActivityChatScreen.separatorTitle(date(2026, 12, 5, 23), now: now, calendar: calendar), "Yesterday")
    }

    func testOlderDatesSkipTheYearOnlyWithinTheSameYear() {
        let now = date(2026, 12, 6)
        let thisYear = DIPActivityChatScreen.separatorTitle(date(2026, 12, 3), now: now, calendar: calendar)
        XCTAssertFalse(thisYear.contains("2026"), thisYear)
        let lastYear = DIPActivityChatScreen.separatorTitle(date(2025, 12, 3), now: now, calendar: calendar)
        XCTAssertTrue(lastYear.contains("2025"), lastYear)
    }
}
