import Foundation
import Observation

/// One entry of the company's team catalog (`companies/{companyId}/teams/{teamId}`), active teams only.
public struct TeamTag: Equatable, Hashable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public init(id: String, name: String) { self.id = id; self.name = name }
}

/// Read-only access to the signed-in member's company team catalog. Same-company members only (firestore.rules).
/// Adapters skip archived and malformed teams.
@MainActor public protocol TeamCatalogRepository: AnyObject {
    func teams(companyID: String) async throws -> [TeamTag]
}

/// Loads the company team catalog once per session and resolves team ids to display names.
/// Without a repository (builds that have no team catalog) it loads as an empty catalog.
@MainActor @Observable public final class TeamCatalog {
    public enum State: Equatable, Sendable {
        case idle, loading
        case loaded([TeamTag])
        case failed(AccountsFailure)
    }
    public private(set) var state: State = .idle
    public let companyID: String
    @ObservationIgnored private let repository: (any TeamCatalogRepository)?

    public init(repository: (any TeamCatalogRepository)?, companyID: String) {
        self.repository = repository; self.companyID = companyID
    }

    /// Catalog order: name, then id. Duplicate ids keep their first entry.
    public var teams: [TeamTag] { if case .loaded(let teams) = state { teams } else { [] } }

    /// Team names by id, for resolving event and profile team ids.
    public var names: [String: String] { Dictionary(teams.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first }) }

    /// Loads unless already loading or loaded. Call again after a failure to retry.
    public func load() async {
        switch state { case .loading, .loaded: return; case .idle, .failed: break }
        guard let repository else { state = .loaded([]); return }
        state = .loading
        do {
            var seen = Set<String>()
            let teams = try await repository.teams(companyID: companyID)
                .filter { !$0.id.isEmpty && !$0.name.isEmpty && seen.insert($0.id).inserted }
                .sorted { ($0.name.localizedLowercase, $0.id) < ($1.name.localizedLowercase, $1.id) }
            state = .loaded(teams)
        } catch {
            state = .failed(error as? AccountsFailure ?? .unknown)
        }
    }

    /// Display names for stored ids, in the stored order. Ids missing from the catalog are skipped.
    public func names(for ids: [String]) -> [String] {
        let byId = names
        return ids.compactMap { byId[$0] }
    }
}
