import Foundation

/// Which upcoming events Home lists. `all` is the default: browsing everything is never lost.
public enum DIPHomeEventScope: String, Equatable, Sendable, CaseIterable {
    case matching
    case all
}

/// Client-side interest filtering of the events already loaded on Home. Pure, order-preserving and free
/// of reads: events come in sorted (start time, then id) and leave in the same order.
public enum DIPInterestFilter {
    /// The member's stored interest ids that the catalog still knows, in stored order without repeats.
    /// Retired or unknown ids are ignored for matching (they stay stored; only the filter skips them).
    /// With no catalog loaded (nil) nothing can be named or trusted, so there are no active interests.
    public static func activeInterests(storedIDs: [String], catalog: [DIPInterest]?) -> [DIPInterest] {
        guard let catalog else { return [] }
        var byID: [String: DIPInterest] = [:]
        for interest in catalog where byID[interest.id] == nil { byID[interest.id] = interest }
        var seen = Set<String>()
        return storedIDs.compactMap { id in
            guard seen.insert(id).inserted, let interest = byID[id] else { return nil }
            return interest
        }
    }

    /// Events carrying at least one of the interest ids (any-match). An event with no tags never
    /// matches an interest filter (it is still listed under All events). Order is preserved.
    public static func matching(_ events: [DIPEventSummary], interestIDs: Set<String>) -> [DIPEventSummary] {
        guard !interestIDs.isEmpty else { return [] }
        return events.filter { event in event.tagIDs.contains { interestIDs.contains($0) } }
    }

    /// What Home shows for a scope. With no active interests the filter cannot apply and everything is shown.
    public static func visibleEvents(
        _ events: [DIPEventSummary], scope: DIPHomeEventScope, activeInterests: [DIPInterest]
    ) -> (events: [DIPEventSummary], isFiltering: Bool) {
        guard scope == .matching, !activeInterests.isEmpty else { return (events, false) }
        return (matching(events, interestIDs: Set(activeInterests.map(\.id))), true)
    }
}

/// The interest chips under "Your interests" on Home. Tapping chips narrows the matching list to those interests
/// (any-match); no selection means every active interest. Pure value type: the shell owns it, Home only renders it.
public struct DIPInterestChipSelection: Equatable, Sendable {
    /// What the first chip in the row shows.
    public enum LeadingChip: Equatable, Sendable {
        /// Nothing matches and no chip is selected: the empty state below already says so.
        case hidden
        /// "Showing N of M events".
        case count(shown: Int, total: Int)
        /// One or more interest chips are selected: the chip clears them.
        case clearFilters
    }

    public private(set) var selectedIDs: Set<String>

    public init(selectedIDs: Set<String> = []) { self.selectedIDs = selectedIDs }

    /// Selects or deselects one interest. Ids that are not among the member's active interests are ignored.
    public mutating func toggle(_ interestID: String, activeInterests: [DIPInterest]) {
        guard activeInterests.contains(where: { $0.id == interestID }) else { return }
        if selectedIDs.remove(interestID) == nil { selectedIDs.insert(interestID) }
    }

    public mutating func clear() { selectedIDs = [] }

    /// The selected ids the member still follows (an interest removed in Profile drops out of the filter).
    public func effectiveIDs(activeInterests: [DIPInterest]) -> Set<String> {
        selectedIDs.intersection(activeInterests.map(\.id))
    }

    public func isSelected(_ interestID: String, activeInterests: [DIPInterest]) -> Bool {
        effectiveIDs(activeInterests: activeInterests).contains(interestID)
    }

    /// True when chips narrow the list: only under "Your interests", with at least one selected interest still active.
    public func isFiltering(scope: DIPHomeEventScope, activeInterests: [DIPInterest]) -> Bool {
        scope == .matching && !effectiveIDs(activeInterests: activeInterests).isEmpty
    }

    /// What Home lists: all events, every active interest, or only the selected chips (any-match, order kept).
    public func visibleEvents(
        _ events: [DIPEventSummary], scope: DIPHomeEventScope, activeInterests: [DIPInterest]
    ) -> (events: [DIPEventSummary], isFiltering: Bool) {
        let selected = effectiveIDs(activeInterests: activeInterests)
        guard scope == .matching, !selected.isEmpty else {
            return DIPInterestFilter.visibleEvents(events, scope: scope, activeInterests: activeInterests)
        }
        return (DIPInterestFilter.matching(events, interestIDs: selected), true)
    }

    /// "Clear filters" while chips are selected, otherwise the count (hidden when nothing is shown).
    public func leadingChip(
        scope: DIPHomeEventScope, activeInterests: [DIPInterest], shown: Int, total: Int
    ) -> LeadingChip {
        if isFiltering(scope: scope, activeInterests: activeInterests) { return .clearFilters }
        return shown > 0 ? .count(shown: shown, total: total) : .hidden
    }
}

/// The member's last chosen scope, kept on this device per user (never written to a server).
public struct DIPHomeScopeStore {
    private let defaults: UserDefaults
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    static func key(uid: String) -> String { "dip.home.scope.\(uid)" }

    /// `all` when nothing was saved, the value is unknown, or the uid is empty.
    public func scope(uid: String) -> DIPHomeEventScope {
        guard !uid.isEmpty, let raw = defaults.string(forKey: Self.key(uid: uid)),
              let scope = DIPHomeEventScope(rawValue: raw) else { return .all }
        return scope
    }

    public func save(_ scope: DIPHomeEventScope, uid: String) {
        guard !uid.isEmpty else { return }
        defaults.set(scope.rawValue, forKey: Self.key(uid: uid))
    }
}
