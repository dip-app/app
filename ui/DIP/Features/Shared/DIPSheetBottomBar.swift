import DIPDesignSystem
import SwiftUI
import UIKit

/// A sheet's one main action as the shared 80 pt bottom-bar pill, in the same place as the bar on every other screen:
/// centred `barCenterInset` above the screen's bottom edge, 20 pt from the sides, with the bar's soft fade behind it,
/// so it sits nestled at the bottom of the sheet at every detent. Put it in `.overlay(alignment: .bottom)` and give the
/// scrolled content `clearance` of bottom padding so it scrolls clear of the bar.
struct DIPSheetBottomBar: View {
    let action: DIPBottomBarAction
    var selected: DIPHomeTab = .home
    let onAction: () -> Void

    /// Room under the sheet's content: the bar, its 21 pt inset from the bottom edge, and a 20 pt gap above it.
    static let clearance = DIPFloatingNavigation.height + DIPFloatingNavigation.standardInsets.bottom + 20

    /// A detent exactly as tall as `contentHeight`, which includes `clearance`. The clearance is measured from the
    /// screen's bottom edge, and a height detent adds the window's bottom safe area itself, so that part is taken off.
    static func detent(contentHeight: CGFloat) -> PresentationDetent {
        .height(max(1, contentHeight - (keyWindow?.safeAreaInsets.bottom ?? 0)))
    }

    private static var keyWindow: UIWindow? {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first { $0.isKeyWindow }
    }

    var body: some View {
        GeometryReader { proxy in
            let insets = Self.screenAlignedInsets(sheetFrame: proxy.frame(in: .global))
            ZStack(alignment: .bottom) {
                // Shifted down by however far the sheet floats above the screen edge, so the fade matches the bar's.
                DIPEdgeFade.floatingBar.padding(.bottom, insets.bottom - DIPFloatingNavigation.standardInsets.bottom)
                DIPFloatingNavigation(selected: selected, action: action, showsTabs: false, onSelect: { _ in }, onAction: onAction)
                    .frame(height: DIPFloatingNavigation.height)
                    .padding(insets)
            }
            .frame(width: proxy.size.width, height: proxy.size.height, alignment: .bottom)
        }
        .ignoresSafeArea(.container, edges: .bottom)
    }

    /// The bar's placement is measured from the screen, not the sheet: a sheet at the medium detent floats a little
    /// above the bottom edge and in from the sides, so the standard insets are reduced by those gaps. At the large
    /// detent (or a sheet flush with the screen) the gaps are zero and this is `standardInsets` unchanged.
    static func screenAlignedInsets(sheetFrame: CGRect) -> EdgeInsets {
        let standard = DIPFloatingNavigation.standardInsets
        guard let screen = keyWindow?.bounds.size, sheetFrame.width > 0 else { return standard }
        return EdgeInsets(
            top: 0,
            leading: max(0, standard.leading - max(0, sheetFrame.minX)),
            bottom: max(0, standard.bottom - max(0, screen.height - sheetFrame.maxY)),
            trailing: max(0, standard.trailing - max(0, screen.width - sheetFrame.maxX)))
    }
}
