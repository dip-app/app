import XCTest
@testable import DIP

final class ChatPhotoStatusTests: XCTestCase {
    typealias Item = ChatPhotoStatus.ItemState

    // MARK: Display mapping

    func testNothingToShow() {
        XCTAssertEqual(ChatPhotoStatus.display(run: [], newPhotoCount: 0), .hidden)
    }

    func testOthersNewPhotosShowWithoutOwnUploads() {
        XCTAssertEqual(ChatPhotoStatus.display(run: [], newPhotoCount: 3), .newPhotos(count: 3))
    }

    func testOwnUploadsTakePriorityOverNewPhotos() {
        XCTAssertEqual(ChatPhotoStatus.display(run: [.pending(0)], newPhotoCount: 4),
                       .uploading(total: 1, sent: 0, progress: 0))
    }

    func testCombinedProgressCountsSentAsOneAndUploadingByFraction() {
        let display = ChatPhotoStatus.display(run: [.sent, .pending(0.5), .pending(0)], newPhotoCount: 0)
        guard case .uploading(let total, let sent, let progress) = display else { return XCTFail("\(display)") }
        XCTAssertEqual(total, 3)
        XCTAssertEqual(sent, 1)
        XCTAssertEqual(progress, 0.5, accuracy: 0.0001)
    }

    func testFailedPhotosAddNoProgressWhileOthersUpload() {
        let display = ChatPhotoStatus.display(run: [.failed, .pending(1)], newPhotoCount: 0)
        guard case .uploading(_, _, let progress) = display else { return XCTFail("\(display)") }
        XCTAssertEqual(progress, 0.5, accuracy: 0.0001)
    }

    func testAllSentShowsSuccess() {
        XCTAssertEqual(ChatPhotoStatus.display(run: [.sent, .sent], newPhotoCount: 2), .finished(total: 2))
    }

    func testSettledRunWithFailuresShowsPartial() {
        XCTAssertEqual(ChatPhotoStatus.display(run: [.sent, .failed, .sent], newPhotoCount: 0),
                       .partial(total: 3, sent: 2, failed: 1))
    }

    func testItemStateFromQueueState() {
        XCTAssertEqual(Item(.preparing), .pending(0))
        XCTAssertEqual(Item(.waiting), .pending(0))
        XCTAssertEqual(Item(.uploading(0.4)), .pending(0.4))
        XCTAssertEqual(Item(.uploading(1.7)), .pending(1))
        XCTAssertEqual(Item(.done(photoID: "p1")), .sent)
        XCTAssertEqual(Item(.failed("Nope")), .failed)
    }

    // MARK: Run tracking

    func testRunGrowsWithNewPicksAndKeepsPublishedPhotos() {
        var run = ChatUploadRun()
        run.update(queue: [(id: "a", state: .pending(0)), (id: "b", state: .pending(0))])
        XCTAssertEqual(run.ids, ["a", "b"])
        run.update(queue: [(id: "a", state: .sent), (id: "b", state: .pending(0.5)), (id: "c", state: .pending(0))])
        XCTAssertEqual(run.ids, ["a", "b", "c"])
        // "a" left the queue after landing in the album: still counted as sent.
        run.update(queue: [(id: "b", state: .sent), (id: "c", state: .pending(0.2))])
        XCTAssertEqual(run.items, [.sent, .sent, .pending(0.2)])
        XCTAssertFalse(run.isComplete)
        run.update(queue: [])
        XCTAssertTrue(run.isComplete)
        XCTAssertEqual(ChatPhotoStatus.display(run: run.items, newPhotoCount: 0), .finished(total: 3))
    }

    func testRemovedFailedPhotoLeavesTheRun() {
        var run = ChatUploadRun()
        run.update(queue: [(id: "a", state: .sent), (id: "b", state: .failed)])
        XCTAssertEqual(run.ids, ["b"], "a draft already sent before tracking began is not part of the run")
        run.update(queue: [(id: "c", state: .pending(0)), (id: "b", state: .failed)])
        XCTAssertEqual(run.ids, ["b", "c"])
        run.update(queue: [(id: "c", state: .sent)])
        XCTAssertEqual(run.ids, ["c"])
        XCTAssertTrue(run.isComplete)
    }

    func testRetryContinuesTheSameRun() {
        var run = ChatUploadRun()
        run.update(queue: [(id: "a", state: .pending(0)), (id: "b", state: .pending(0))])
        run.update(queue: [(id: "a", state: .sent), (id: "b", state: .failed)])
        XCTAssertEqual(ChatPhotoStatus.display(run: run.items, newPhotoCount: 0), .partial(total: 2, sent: 1, failed: 1))
        run.update(queue: [(id: "a", state: .sent), (id: "b", state: .pending(0))])
        XCTAssertEqual(ChatPhotoStatus.display(run: run.items, newPhotoCount: 0),
                       .uploading(total: 2, sent: 1, progress: 0.5))
    }

    func testNewPicksAfterACompleteRunStartAFreshRun() {
        var run = ChatUploadRun()
        run.update(queue: [(id: "a", state: .pending(0))])
        run.update(queue: [(id: "a", state: .sent)])
        XCTAssertTrue(run.isComplete)
        run.update(queue: [(id: "a", state: .sent), (id: "b", state: .pending(0))])
        XCTAssertEqual(run.ids, ["b"])
        XCTAssertEqual(ChatPhotoStatus.display(run: run.items, newPhotoCount: 0),
                       .uploading(total: 1, sent: 0, progress: 0))
    }

    func testResetClearsTheRun() {
        var run = ChatUploadRun()
        run.update(queue: [(id: "a", state: .pending(0))])
        run.reset()
        XCTAssertTrue(run.ids.isEmpty)
        XCTAssertEqual(ChatPhotoStatus.display(run: run.items, newPhotoCount: 1), .newPhotos(count: 1))
    }
}
