import DIPCore
import Foundation
import XCTest

final class ChatTimelineTests: XCTestCase {
    let base = Date(timeIntervalSince1970: 1_793_700_000)
    func message(_ id: String, _ author: String, _ seconds: TimeInterval) -> DIPMessage {
        DIPMessage(id: id, authorID: author, text: id, authorName: author, createdAt: base.addingTimeInterval(seconds))
    }
    func photo(_ id: String, _ author: String?, _ seconds: TimeInterval?) -> DIPPhoto {
        DIPPhoto(id: id, image: .data(Data()), attribution: .init(name: author ?? "", avatar: .data(Data())),
                 uploaderID: author, createdAt: seconds.map { base.addingTimeInterval($0) })
    }

    func test_photosInterleaveByTimeAndGroupWithTheirAuthorsMessages() {
        let items = DIPChatTimeline.items(
            messages: [message("m1", "a", 0), message("m2", "b", 60), message("m3", "a", 400)],
            photos: [photo("a_0", "a", 30), photo("b_0", "b", 90), photo("grid", nil, nil)])
        XCTAssertEqual(items.map(\.id), ["message-m1", "photo-a_0", "message-m2", "photo-b_0", "message-m3"])
        let groups = DIPChatTimeline.groups(items)
        XCTAssertEqual(groups.map { $0.items.map(\.id) }, [
            ["message-m1", "photo-a_0"], ["message-m2", "photo-b_0"], ["message-m3"]])
        XCTAssertEqual(items[1].reactionTarget, .photo("a_0"))
        XCTAssertEqual(items[0].reactionTarget, .message("m1"))
    }

    func test_newPhotoCountSkipsOwnAndSeenPhotos() {
        let photos = [photo("a_0", "a", 10), photo("me_0", "me", 50), photo("b_0", "b", 60), photo("b_1", "b", 70)]
        XCTAssertEqual(DIPChatTimeline.newPhotoCount(photos, seen: ["a_0"], currentUserID: "me"), 2)
        XCTAssertEqual(DIPChatTimeline.newPhotoCount(photos, seen: Set(photos.map(\.id)), currentUserID: "me"), 0)
        XCTAssertEqual(DIPChatTimeline.newPhotoCount(photos, seen: nil, currentUserID: "me"), 0)
    }

    func test_reactionSummaryCountsPerKindAndMarksMine() {
        let target = DIPReactionTarget.message("m1")
        let reactions = [
            DIPReaction(target: target, userID: "a", kind: .heart),
            DIPReaction(target: target, userID: "me", kind: .heart),
            DIPReaction(target: target, userID: "b", kind: .thumbsUp),
            DIPReaction(target: .photo("m1"), userID: "c", kind: .heart),
        ]
        let summary = DIPReactionSummary(target: target, reactions: reactions, currentUserID: "me")
        XCTAssertEqual(summary.mine, .heart)
        XCTAssertEqual(summary.entries, [.init(kind: .heart, count: 2, isMine: true), .init(kind: .thumbsUp, count: 1, isMine: false)])
        XCTAssertTrue(DIPReactionSummary(target: .message("none"), reactions: reactions, currentUserID: "me").isEmpty)
    }

    func test_togglingAndApplyingKeepOneReactionPerMember() {
        XCTAssertEqual(DIPReactionSummary.toggled(current: nil, chosen: .heart), .heart)
        XCTAssertEqual(DIPReactionSummary.toggled(current: .heart, chosen: .heart), nil)
        XCTAssertEqual(DIPReactionSummary.toggled(current: .heart, chosen: .thumbsUp), .thumbsUp)
        let target = DIPReactionTarget.photo("p")
        var list = DIPReactionSummary.applying(.heart, target: target, userID: "me", to: [])
        list = DIPReactionSummary.applying(.thumbsUp, target: target, userID: "me", to: list)
        XCTAssertEqual(list, [DIPReaction(target: target, userID: "me", kind: .thumbsUp)])
        XCTAssertTrue(DIPReactionSummary.applying(nil, target: target, userID: "me", to: list).isEmpty)
    }

    func test_typingShowsOthersUntilTheirEntryExpires() {
        let now = base
        let members = [
            DIPTypingMember(userID: "me", name: "Me", expiresAt: now.addingTimeInterval(5)),
            DIPTypingMember(userID: "b", name: "Sam", expiresAt: now.addingTimeInterval(5)),
            DIPTypingMember(userID: "c", name: "Ana", expiresAt: now.addingTimeInterval(-1)),
        ]
        XCTAssertEqual(DIPTypingText.active(members, currentUserID: "me", now: now).map(\.name), ["Sam"])
        XCTAssertTrue(DIPTypingText.lifetime <= 10)
    }
}
