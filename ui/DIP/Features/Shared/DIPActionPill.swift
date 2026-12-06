import DIPCore
import DIPDesignSystem
import SwiftUI
import UIKit

/// The shared pill (Share Event, Directions, Goal, Reward). Pill rule: `solid` means pressable,
/// `outline` means informational (not pressable). Wrap a `solid` pill in a Button or Link; never an `outline` one.
struct DIPActionPill<Icon: View>: View {
    enum Style { case solid, outline }
    /// `regular` (50 pt) for informational pills such as Goal and Reward; `bar` (80 pt, `DIPFloatingNavigation.height`)
    /// for action rows that sit with the page's bottom action, so every action there is the Activity Chat height.
    enum Size {
        case regular, bar
        var height: CGFloat { self == .bar ? DIPFloatingNavigation.height : 50 }
        var circle: CGFloat { height - 10 }
        var glyph: CGFloat { self == .bar ? 30 : 20 }
        var fontSize: CGFloat { self == .bar ? 16 : 14 }
        /// Bar pills keep their label on one line (shrinking to fit) so two can share a row next to the 70 pt circles.
        var lineLimit: Int { self == .bar ? 1 : 4 }
    }

    let title: String
    let color: Color
    var style: Style = .solid
    var size: Size = .regular
    /// Icon circle on the left (informational pills) instead of the right (action pills).
    var iconLeading = false
    /// Owner decision (November 2026): the Share pill's label is white like the other pills, for consistency, although ink has more contrast on the pink.
    var whiteLabel = false
    @ViewBuilder let icon: () -> Icon

    var body: some View {
        HStack(spacing: 0) {
            if iconLeading { iconCircle }
            Text(title)
                .font(DIPReferenceAssets.font("Inter-Regular", size: size.fontSize))
                .foregroundStyle(style == .solid ? (whiteLabel ? .white : solidLabelColor) : color)
                .lineLimit(size.lineLimit).minimumScaleFactor(0.75)
                .padding(.horizontal, size == .bar ? 10 : 0).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: size.circle - 11)
            if !iconLeading { iconCircle }
        }
        .padding(5).frame(minHeight: size.height)
        .background(style == .solid ? color : .clear, in: Capsule())
        .overlay { if style == .outline { Capsule().strokeBorder(color, lineWidth: 2) } }
        .contentShape(Capsule())
    }

    /// DS-Q4: the label on a solid pill is whichever of white or ink has more contrast on the fill, with white kept on the
    /// brand purple (locked). The Share pill's pink (#F054A5) would take ink (4.98:1) instead of white (3.22:1), but the owner chose white for consistency, so it sets `whiteLabel`.
    private var solidLabelColor: Color {
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        guard UIColor(color).getRed(&red, green: &green, blue: &blue, alpha: &alpha) else { return .white }
        let hex = String(format: "#%02X%02X%02X", Int((red * 255).rounded()), Int((green * 255).rounded()), Int((blue * 255).rounded()))
        return DIPThemeAccent.prefersLightTitle(onHex: hex) ? .white : DIPTokens.Color.textPrimary.swiftUIColor
    }

    private var iconCircle: some View {
        icon().frame(width: size.glyph, height: size.glyph)
            .foregroundStyle(color)
            .frame(width: size.circle, height: size.circle)
            .background(style == .solid ? Color.white : color.opacity(0.14), in: Circle())
    }
}
