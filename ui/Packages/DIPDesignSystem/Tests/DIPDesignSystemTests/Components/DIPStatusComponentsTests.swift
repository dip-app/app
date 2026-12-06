import SwiftUI
import XCTest
@testable import DIPDesignSystem

final class DIPStatusComponentsTests: XCTestCase {
    func testProgressBarClampsItsFill() {
        XCTAssertEqual(DIPLinearProgressBar.fraction(-0.5), 0)
        XCTAssertEqual(DIPLinearProgressBar.fraction(0.4), 0.4, accuracy: 0.0001)
        XCTAssertEqual(DIPLinearProgressBar.fraction(1.7), 1)
    }

    func testThumbnailStackWidensByOneStepPerExtraPreview() {
        XCTAssertEqual(DIPThumbnailStack<EmptyView>.width(count: 0, size: 36, step: 8), 36)
        XCTAssertEqual(DIPThumbnailStack<EmptyView>.width(count: 1, size: 36, step: 8), 36)
        XCTAssertEqual(DIPThumbnailStack<EmptyView>.width(count: 3, size: 36, step: 8), 52)
        XCTAssertEqual(DIPThumbnailStack<EmptyView>.maximumVisible, 3)
    }
}
