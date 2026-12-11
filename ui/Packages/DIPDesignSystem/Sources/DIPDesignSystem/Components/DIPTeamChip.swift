import Foundation

/// Text for team-only events: the chip label ("Team", "Design", "Design + Platform", "Design +2") and its spoken form.
public enum DIPTeamText {
    /// The generic chip label, used on Home cards and when no team name is known.
    public static var team: String {
        String(localized: "ds.team.chip", defaultValue: "Team", bundle: .module,
               comment: "Chip on an event that only members of a team can see")
    }

    /// Spoken on a Home event card limited to a team.
    public static var teamEvent: String {
        String(localized: "ds.team.event", defaultValue: "Team event", bundle: .module,
               comment: "VoiceOver part of an event card label: only members of a team can see this event")
    }

    /// Chip label for the event page: one name, two names joined with "+", or the first name and how many more.
    /// Falls back to "Team" when no name is known.
    public static func label(teamNames: [String]) -> String {
        let names = cleaned(teamNames)
        switch names.count {
        case 0:
            return team
        case 1:
            return names[0]
        case 2:
            let first = names[0], second = names[1]
            return String(localized: "ds.team.pair", defaultValue: "\(first) + \(second)", bundle: .module,
                          comment: "Team chip with two team names; %1$@ = first team, %2$@ = second team")
        default:
            let first = names[0], more = names.count - 1
            return String(localized: "ds.team.more", defaultValue: "\(first) +\(more)", bundle: .module,
                          comment: "Team chip with three or more teams; %1$@ = first team, %2$lld = number of other teams")
        }
    }

    /// Spoken form of the event page chip: "For team Design", "For teams Design and Platform", or "Team event".
    public static func accessibilityLabel(teamNames: [String]) -> String {
        let names = cleaned(teamNames)
        switch names.count {
        case 0:
            return teamEvent
        case 1:
            let name = names[0]
            return String(localized: "ds.team.forOne", defaultValue: "For team \(name)", bundle: .module,
                          comment: "VoiceOver label of the team chip on an event page; %@ = team name")
        default:
            let list = ListFormatter.localizedString(byJoining: names)
            return String(localized: "ds.team.forMany", defaultValue: "For teams \(list)", bundle: .module,
                          comment: "VoiceOver label of the team chip on an event page; %@ = team names as a list")
        }
    }

    private static func cleaned(_ names: [String]) -> [String] {
        names.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }
}

#if canImport(SwiftUI)
    import SwiftUI

    /// Atom: the mint capsule marking a team-only event. Informational, never pressable. `.card` matches the Home
    /// card's 22 pt chips; `.header` is the slightly larger chip on the event page cover.
    public struct DIPTeamChip: View {
        public enum Size: Sendable {
            case card
            case header
        }

        private let text: String
        private let size: Size
        @Environment(\.dynamicTypeSize) private var dynamicTypeSize

        public init(_ text: String, size: Size = .card) {
            self.text = text
            self.size = size
        }

        public var body: some View {
            HStack(spacing: 4) {
                // At accessibility sizes the icon gives way so the label keeps one line in the narrow card.
                if !dynamicTypeSize.isAccessibilitySize {
                    Image(systemName: "person.2.fill")
                        .font(.system(size: size == .card ? 10 : 12, weight: .semibold))
                        .accessibilityHidden(true)
                }
                Text(text)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: size == .card ? 14 : 15))
                    .lineLimit(1).minimumScaleFactor(0.6)
            }
            .foregroundStyle(DIPTokens.Color.textOnTeam.swiftUIColor)
            .dipFixedFrame(height: size == .card ? 22 : 28).padding(.horizontal, size == .card ? 8 : 10)
            .background(DIPTokens.Color.teamAccent.swiftUIColor, in: Capsule())
        }
    }
#endif
