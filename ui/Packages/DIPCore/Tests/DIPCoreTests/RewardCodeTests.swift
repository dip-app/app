import DIPCore
import DIPMockData
import Foundation
import XCTest

final class DIPRewardCodeTests: XCTestCase {
    /// Same vector as gcp/tests/unit/rewards.test.ts: the app and getRewardCodesV1 must agree.
    func testMatchesTheServerTestVector() {
        XCTAssertEqual(DIPRewardCode.code(rewardID: "challenge-strava", uid: "test-user-1"), "QG88C-0TP7S")
        XCTAssertEqual(DIPRewardCode.code(rewardID: "strava", uid: "test-user-1"), "4AVXV-CJEWP")
        XCTAssertEqual(DIPRewardCode.code(rewardID: "challenge-strava", uid: "test-user-2"), "BVYTE-PVX4Y")
    }

    func testIsStableWellFormedAndPerMemberAndReward() {
        let code = DIPRewardCode.code(rewardID: "challenge-strava", uid: "member-a")
        XCTAssertEqual(code, DIPRewardCode.code(rewardID: "challenge-strava", uid: "member-a"))
        XCTAssertTrue(DIPRewardCode.isWellFormed(code))
        XCTAssertNil(code.rangeOfCharacter(from: CharacterSet(charactersIn: "ILOU")))
        XCTAssertNotEqual(code, DIPRewardCode.code(rewardID: "challenge-strava", uid: "member-b"))
        XCTAssertNotEqual(code, DIPRewardCode.code(rewardID: "strava", uid: "member-a"))
    }

    func testWellFormedRejectsOtherShapes() {
        for bad in ["DIP-STRAVA-3M", "QG88C0TP7S", "qg88c-0tp7s", "QG88C-0TP7", "QG88C_0TP7S", ""] {
            XCTAssertFalse(DIPRewardCode.isWellFormed(bad), bad)
        }
    }

    private struct Failing: DIPRewardCodesRepository {
        func codes(rewardIDs: [String]) async throws -> [String: String] { throw URLError(.notConnectedToInternet) }
    }

    private struct Fixed: DIPRewardCodesRepository {
        func codes(rewardIDs: [String]) async throws -> [String: String] { ["challenge-strava": "AAAAA-BBBBB"] }
    }

    func testResolvePrefersTheServerAndFallsBackToTheLocalCode() async {
        let local = DIPRewardCode.code(rewardID: "challenge-strava", uid: "test-user-1")
        let server = await DIPRewardCode.resolve(rewardID: "challenge-strava", uid: "test-user-1", repository: Fixed())
        XCTAssertEqual(server, "AAAAA-BBBBB")
        let failed = await DIPRewardCode.resolve(rewardID: "challenge-strava", uid: "test-user-1", repository: Failing())
        XCTAssertEqual(failed, local)
        let fixture = await DIPRewardCode.resolve(rewardID: "challenge-strava", uid: "test-user-1", repository: DIPMockRewardCodesRepository(uid: "test-user-1"))
        XCTAssertEqual(fixture, local)
        let none = await DIPRewardCode.resolve(rewardID: "challenge-strava", uid: "test-user-1", repository: nil)
        XCTAssertEqual(none, local)
    }
}
