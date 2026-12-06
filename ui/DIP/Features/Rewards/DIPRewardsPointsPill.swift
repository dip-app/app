import DIPCore
import DIPDesignSystem
import SwiftUI

/// The points balance on the design system's outlined, informational pill (`DIPOutlinePill`), shared by the Rewards
/// page and the weekly rewards preview. While loading it is a skeleton of the same size; unavailable shows a dash; a
/// cached value offline carries a wifi.slash.
struct DIPRewardsPointsPill: View {
    let pointsDisplay: DIPPointsDisplay

    var body: some View {
        switch pointsDisplay {
        case .loading:
            DIPSkeleton(cornerRadius: -1).frame(width: 92, height: DIPOutlinePill<EmptyView>.minimumHeight)
        case .unavailable:
            DIPOutlinePill { Text("—").font(DIPReferenceAssets.font("Figtree-Regular", size: 16)) }
        case .balance(let balance):
            DIPOutlinePill { balanceLabel(balance) }
        case .stale(let balance):
            DIPOutlinePill {
                Image(systemName: "wifi.slash").font(.system(size: 12)).accessibilityHidden(true)
                balanceLabel(balance)
            }
        }
    }

    private func balanceLabel(_ balance: Int) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "star.fill").font(.system(size: 13)).accessibilityHidden(true)
            Text(DIPPointsFormat.balance(balance))
                .font(DIPReferenceAssets.font("Figtree-Regular", size: 16))
                .contentTransition(.numericText(value: Double(balance)))
        }
    }
}
