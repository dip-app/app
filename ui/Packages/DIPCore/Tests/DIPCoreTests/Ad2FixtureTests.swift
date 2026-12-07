import DIPCore
import DIPMockData
import Foundation
import XCTest

/// The commercial's climbing fixture (`--ad2-climbing`) tops Home, survives the Outdoors filter and shows
/// the member's face once they join.
final class Ad2FixtureTests: XCTestCase {
    func testClimbIsTheFirstDiscoveryCardOnEveryWeekday() {
        let calendar = Calendar.current
        let monday = calendar.nextDate(after: Date(), matching: DateComponents(weekday: 2), matchingPolicy: .nextTime)!
        for offset in 0..<7 {
            let now = calendar.date(byAdding: .day, value: offset, to: monday)!.addingTimeInterval(9.5 * 3_600)
            let snapshot = DIPMockFixtures.ad2CragClimb(now: now)
            XCTAssertEqual(snapshot.home.events.first?.id, DIPMockFixtures.cragClimbID, "day offset \(offset)")
            let outdoors = snapshot.home.events.filter { $0.tagIDs.contains("tag-outdoors") }
            XCTAssertEqual(outdoors.first?.id, DIPMockFixtures.cragClimbID)
            let start = snapshot.eventDetails[DIPMockFixtures.cragClimbID]?.metadata?.startTime
            XCTAssertEqual(start.map { calendar.component(.weekday, from: $0) }, 7)
        }
    }

    func testJoiningAddsTheMembersFace() async throws {
        let repository = DIPMockRepository(initialSnapshot: DIPMockFixtures.ad2CragClimb())
        try await repository.setRSVP(eventID: DIPMockFixtures.cragClimbID, going: true)
        let detail = await repository.currentSnapshot().eventDetails[DIPMockFixtures.cragClimbID]
        XCTAssertEqual(detail?.attendeeCount, 4)
        XCTAssertEqual(detail?.attendeeAvatars.count, 4)
        XCTAssertEqual(detail?.attendeeAvatars.first, DIPMockFixtures.ad2CragClimb().profile.avatar)
    }

    func testChatHasJordansMessageAndAHeartOnAPhoto() {
        let snapshot = DIPMockFixtures.ad2CragClimb(chat: true)
        let id = DIPMockFixtures.cragClimbID
        XCTAssertEqual(snapshot.messages[id]?.last?.text, "same time next week?")
        XCTAssertEqual(snapshot.albums[id]?.photos.count, 3)
        let photoIDs = snapshot.albums[id]?.photos.map(\.id) ?? []
        XCTAssertTrue(snapshot.chatReactions[id]?.contains { reaction in
            reaction.kind == .heart && photoIDs.contains { reaction.target == .photo($0) }
        } == true)
        XCTAssertEqual(snapshot.eventDetails[id]?.isJoined, true)
    }

    func testCoverIsTheLibraryPickNotAPhotoOfTheClimb() {
        let detail = DIPMockFixtures.ad2CragClimb(chat: true).eventDetails[DIPMockFixtures.cragClimbID]
        guard case .remoteCover(let url, _)? = detail?.image else { return XCTFail("the climb uses a hosted library cover") }
        XCTAssertEqual(url.lastPathComponent, "climbing-outdoor-rock-2100050.webp")
        let albumImages = DIPMockFixtures.ad2CragClimb(chat: true).albums[DIPMockFixtures.cragClimbID]?.photos.map(\.image) ?? []
        XCTAssertFalse(albumImages.contains(detail!.image), "never one of the event's own photos")
    }
}
