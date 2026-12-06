import Foundation

// Pure mapping behind the chat's photo status pill (tests: DIPTests/Events/ChatPhotoStatusTests). No SwiftUI.

/// What the floating photo status above the chat composer shows: the member's own upload run (progress, then its
/// outcome) or, when nothing of theirs is uploading, photos other people added since the chat opened.
enum ChatPhotoStatus {
    /// One photo of an upload run, as the pill counts it.
    enum ItemState: Equatable {
        /// Preparing or waiting (0) or uploading (0...1).
        case pending(Double)
        case sent
        case failed

        init(_ state: AlbumUploadQueue.State) {
            switch state {
            case .preparing, .waiting: self = .pending(0)
            case .uploading(let value): self = .pending(min(1, max(0, value)))
            case .done: self = .sent
            case .failed: self = .failed
            }
        }

        var isPending: Bool { if case .pending = self { true } else { false } }
    }

    enum Display: Equatable {
        case hidden
        /// `progress` is the run's combined progress: a sent photo counts 1, an uploading one its fraction.
        case uploading(total: Int, sent: Int, progress: Double)
        case finished(total: Int)
        case partial(total: Int, sent: Int, failed: Int)
        case newPhotos(count: Int)
    }

    /// Own uploads win over others' new photos. A run with work left shows progress; a settled run shows its outcome.
    static func display(run: [ItemState], newPhotoCount: Int) -> Display {
        if !run.isEmpty {
            let sent = run.filter { $0 == .sent }.count
            let failed = run.filter { $0 == .failed }.count
            if run.contains(where: \.isPending) {
                let done = run.reduce(0.0) { sum, item in
                    switch item {
                    case .sent: sum + 1
                    case .pending(let value): sum + value
                    case .failed: sum
                    }
                }
                return .uploading(total: run.count, sent: sent, progress: min(1, done / Double(run.count)))
            }
            return failed > 0 ? .partial(total: run.count, sent: sent, failed: failed) : .finished(total: run.count)
        }
        return newPhotoCount > 0 ? .newPhotos(count: newPhotoCount) : .hidden
    }
}

/// The member's current upload run: every photo added since the queue was last idle, kept after it leaves the
/// queue (a finished draft is removed shortly after it lands in the album) so "K of N sent" stays stable.
struct ChatUploadRun: Equatable {
    private(set) var ids: [String] = []
    private(set) var states: [String: ChatPhotoStatus.ItemState] = [:]

    var items: [ChatPhotoStatus.ItemState] { ids.compactMap { states[$0] } }
    /// Settled with every photo sent: the success state shows, then the run is cleared.
    var isComplete: Bool { !ids.isEmpty && items.allSatisfy { $0 == .sent } }

    /// Applies the queue's current drafts for the event, in queue order.
    mutating func update(queue: [(id: String, state: ChatPhotoStatus.ItemState)]) {
        let known = Set(ids)
        let added = queue.filter { !known.contains($0.id) && $0.state != .sent }
        // A run that has settled with nothing left to retry ends; new picks then start a fresh run.
        if !added.isEmpty, !items.contains(where: { $0.isPending || $0 == .failed }) {
            ids = []; states = [:]
        }
        let current = Dictionary(queue.map { ($0.id, $0.state) }, uniquingKeysWith: { _, last in last })
        for id in ids where current[id] == nil {
            // Gone from the queue: a failed draft was removed by the member; anything else was published.
            if states[id] == .failed { states[id] = nil } else { states[id] = .sent }
        }
        ids.removeAll { states[$0] == nil }
        for entry in queue {
            if states[entry.id] != nil { states[entry.id] = entry.state }
        }
        for entry in added where states[entry.id] == nil {
            ids.append(entry.id); states[entry.id] = entry.state
        }
    }

    mutating func reset() { ids = []; states = [:] }
}
