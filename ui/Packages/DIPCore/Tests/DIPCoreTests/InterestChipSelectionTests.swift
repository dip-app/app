import XCTest

@testable import DIPCore

final class InterestChipSelectionTests: XCTestCase {
    private func event(_ id: String, _ tags: [String]) -> DIPEventSummary {
        DIPEventSummary(id: id, title: id, locality: "", image: .asset("x"), tagIDs: tags)
    }

    private let interests = [
        DIPInterest(id: "fit", name: "Fitness", sortOrder: 1), DIPInterest(id: "food", name: "Food", sortOrder: 2),
        DIPInterest(id: "art", name: "Arts", sortOrder: 3),
    ]
    private var events: [DIPEventSummary] {
        [event("e1", ["food"]), event("e2", ["fit", "art"]), event("e3", ["music"]), event("e4", ["art"]), event("e5", [])]
    }

    func testNoSelectionMatchesEveryActiveInterest() {
        let chips = DIPInterestChipSelection()
        let result = chips.visibleEvents(events, scope: .matching, activeInterests: interests)
        XCTAssertEqual(result.events.map(\.id), ["e1", "e2", "e4"])
        XCTAssertTrue(result.isFiltering)
        XCTAssertFalse(chips.isFiltering(scope: .matching, activeInterests: interests), "no chip narrows the list")
    }

    func testSelectedChipsNarrowToAnyOfThemInOrder() {
        var chips = DIPInterestChipSelection()
        chips.toggle("art", activeInterests: interests)
        XCTAssertEqual(chips.visibleEvents(events, scope: .matching, activeInterests: interests).events.map(\.id), ["e2", "e4"])
        chips.toggle("food", activeInterests: interests)
        XCTAssertEqual(chips.visibleEvents(events, scope: .matching, activeInterests: interests).events.map(\.id), ["e1", "e2", "e4"])
        XCTAssertTrue(chips.isSelected("art", activeInterests: interests))
        XCTAssertFalse(chips.isSelected("fit", activeInterests: interests))
    }

    func testTogglingTwiceDeselectsAndUnknownIDsAreIgnored() {
        var chips = DIPInterestChipSelection()
        chips.toggle("fit", activeInterests: interests)
        chips.toggle("fit", activeInterests: interests)
        XCTAssertEqual(chips.selectedIDs, [])
        chips.toggle("music", activeInterests: interests)
        XCTAssertEqual(chips.selectedIDs, [], "only the member's active interests are chips")
    }

    func testClearRestoresEveryInterest() {
        var chips = DIPInterestChipSelection(selectedIDs: ["fit"])
        chips.clear()
        XCTAssertEqual(chips.visibleEvents(events, scope: .matching, activeInterests: interests).events.map(\.id), ["e1", "e2", "e4"])
    }

    func testAllEventsIgnoresTheChips() {
        let chips = DIPInterestChipSelection(selectedIDs: ["fit"])
        let all = chips.visibleEvents(events, scope: .all, activeInterests: interests)
        XCTAssertEqual(all.events.count, 5)
        XCTAssertFalse(all.isFiltering)
        XCTAssertFalse(chips.isFiltering(scope: .all, activeInterests: interests))
    }

    func testAnInterestNoLongerFollowedDropsOutOfTheFilter() {
        let chips = DIPInterestChipSelection(selectedIDs: ["fit"])
        let remaining = interests.filter { $0.id != "fit" }
        XCTAssertEqual(chips.effectiveIDs(activeInterests: remaining), [])
        XCTAssertEqual(chips.visibleEvents(events, scope: .matching, activeInterests: remaining).events.map(\.id), ["e1", "e2", "e4"])
    }

    func testSelectedChipWithNoEventsIsAnEmptyFilteredList() {
        let chips = DIPInterestChipSelection(selectedIDs: ["fit"])
        let result = chips.visibleEvents([event("e1", ["food"])], scope: .matching, activeInterests: interests)
        XCTAssertEqual(result.events, [])
        XCTAssertTrue(result.isFiltering)
        XCTAssertEqual(
            DIPHomeEventsContent.resolve(phase: .ready, filterActive: true, scope: .matching, visibleCount: 0, totalCount: 1, canLoadMore: false),
            .emptyFiltered(canLoadMore: false))
    }

    func testLeadingChipShowsCountUntilAChipIsSelectedThenClearFilters() {
        var chips = DIPInterestChipSelection()
        XCTAssertEqual(chips.leadingChip(scope: .matching, activeInterests: interests, shown: 3, total: 5), .count(shown: 3, total: 5))
        XCTAssertEqual(chips.leadingChip(scope: .matching, activeInterests: interests, shown: 0, total: 5), .hidden)
        chips.toggle("art", activeInterests: interests)
        XCTAssertEqual(chips.leadingChip(scope: .matching, activeInterests: interests, shown: 2, total: 5), .clearFilters)
        XCTAssertEqual(chips.leadingChip(scope: .matching, activeInterests: interests, shown: 0, total: 5), .clearFilters,
                       "a selection that matches nothing can still be cleared from the row")
        chips.clear()
        XCTAssertEqual(chips.leadingChip(scope: .matching, activeInterests: interests, shown: 3, total: 5), .count(shown: 3, total: 5))
    }
}
