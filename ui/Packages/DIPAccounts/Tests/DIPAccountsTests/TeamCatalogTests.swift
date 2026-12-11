import Testing
import Foundation
@testable import DIPAccounts

@MainActor private final class TeamFakeRepository: TeamCatalogRepository {
    var teams: [TeamTag] = []
    var failure: AccountsFailure?
    var loads: [String] = []
    func teams(companyID: String) async throws -> [TeamTag] {
        loads.append(companyID)
        if let failure { throw failure }
        return teams
    }
}

@Test @MainActor func teamCatalogLoadsOnceSortedWithoutDuplicates() async {
    let fake = TeamFakeRepository()
    fake.teams = [.init(id: "team-platform", name: "Platform"), .init(id: "team-design", name: "Design"),
                  .init(id: "team-design", name: "Design (copy)"), .init(id: "team-growth", name: "growth")]
    let catalog = TeamCatalog(repository: fake, companyID: "company")
    await catalog.load()
    await catalog.load()
    #expect(fake.loads == ["company"])
    #expect(catalog.teams.map(\.id) == ["team-design", "team-growth", "team-platform"])
    #expect(catalog.names == ["team-design": "Design", "team-growth": "growth", "team-platform": "Platform"])
    #expect(catalog.names(for: ["team-platform", "team-retired", "team-design"]) == ["Platform", "Design"])
}

@Test @MainActor func teamCatalogFailureCanBeRetried() async {
    let fake = TeamFakeRepository()
    fake.failure = .permissionDenied
    let catalog = TeamCatalog(repository: fake, companyID: "company")
    await catalog.load()
    #expect(catalog.state == .failed(.permissionDenied))
    #expect(catalog.names.isEmpty)
    fake.failure = nil; fake.teams = [.init(id: "team-design", name: "Design")]
    await catalog.load()
    #expect(catalog.names == ["team-design": "Design"])
}

@Test @MainActor func teamCatalogWithoutRepositoryIsEmpty() async {
    let catalog = TeamCatalog(repository: nil, companyID: "company")
    await catalog.load()
    #expect(catalog.state == .loaded([]))
    #expect(catalog.teams.isEmpty)
}
