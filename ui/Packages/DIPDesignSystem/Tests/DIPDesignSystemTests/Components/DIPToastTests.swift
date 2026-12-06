import SwiftUI
import XCTest
@testable import DIPDesignSystem

final class DIPToastTests: XCTestCase {
    func testFacesShowAtMostThreeAndNeverANegativeCount() {
        XCTAssertEqual(DIPToastFaces<EmptyView>.maximumVisible, 3)
        XCTAssertEqual(DIPToastFaces<EmptyView>.visibleCount(-2), 0)
        XCTAssertEqual(DIPToastFaces<EmptyView>.visibleCount(2), 2)
        XCTAssertEqual(DIPToastFaces<EmptyView>.visibleCount(7), 3)
    }

    func testEachMessageIsItsOwnToast() {
        let first = DIPToastMessage("Saved")
        let second = DIPToastMessage("Saved")
        XCTAssertNotEqual(first.id, second.id)
        XCTAssertNotEqual(first, second)
    }
}
