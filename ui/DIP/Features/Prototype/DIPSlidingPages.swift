import DIPDesignSystem
import SwiftUI
import UIKit

/// A native page container with programmatic horizontal transitions.
/// It keeps feature hosts alive without letting the page pan gesture steal event-card scrolling.
struct DIPSlidingPages: UIViewControllerRepresentable {
    let selection: DIPHomeTab
    let reduceMotion: Bool
    let content: (DIPHomeTab) -> AnyView
    private static let order: [DIPHomeTab] = [.home, .rewards, .events, .profile]

    func makeCoordinator() -> Coordinator { Coordinator(configuration: self) }

    func makeUIViewController(context: Context) -> UIPageViewController {
        let controller = UIPageViewController(
            transitionStyle: .scroll, navigationOrientation: .horizontal,
            options: [.interPageSpacing: 0])
        controller.view.backgroundColor = .white
        // Selection belongs to the fixed bottom bar. Nested horizontal lists keep their gestures.
        for scroll in controller.view.subviews.compactMap({ $0 as? UIScrollView }) {
            scroll.isScrollEnabled = false
        }
        context.coordinator.display(in: controller, initial: true)
        return controller
    }

    func updateUIViewController(_ controller: UIPageViewController, context: Context) {
        context.coordinator.configuration = self
        context.coordinator.refreshContent()
        context.coordinator.display(in: controller)
    }

    @MainActor final class Coordinator {
        var configuration: DIPSlidingPages
        private var hosts: [DIPHomeTab: UIHostingController<AnyView>] = [:]
        private var displayed: DIPHomeTab?
        private var transitioning = false
        /// Bumped per animated transition, so a late completion or the fallback below only finishes its own.
        private var generation = 0

        init(configuration: DIPSlidingPages) { self.configuration = configuration }

        func refreshContent() {
            for (tab, host) in hosts { host.rootView = configuration.content(tab) }
        }

        private func host(for tab: DIPHomeTab) -> UIHostingController<AnyView> {
            if let host = hosts[tab] { return host }
            let host = UIHostingController(rootView: configuration.content(tab))
            host.safeAreaRegions = []
            host.view.backgroundColor = .white
            hosts[tab] = host
            return host
        }

        func display(in controller: UIPageViewController, initial: Bool = false) {
            let next = configuration.selection
            guard displayed != next, !transitioning else { return }
            let target = host(for: next)
            let oldIndex = DIPSlidingPages.order.firstIndex(of: displayed ?? next) ?? 0
            let nextIndex = DIPSlidingPages.order.firstIndex(of: next) ?? 0
            let direction: UIPageViewController.NavigationDirection = nextIndex >= oldIndex ? .forward : .reverse
            displayed = next

            if initial {
                controller.setViewControllers([target], direction: direction, animated: false)
            } else if configuration.reduceMotion {
                UIView.transition(
                    with: controller.view, duration: DIPMotion.reducedMotionDuration,
                    options: [.transitionCrossDissolve, .allowAnimatedContent]) {
                    controller.setViewControllers([target], direction: direction, animated: false)
                }
            } else {
                // A quick swipe along the bar selects several tabs in a row. UIPageViewController can drop the
                // completion of an animated set that a newer one interrupts, which left `transitioning` stuck and
                // the pages frozen on one tab. Each transition finishes once, from its completion or a fallback.
                transitioning = true
                generation += 1
                let current = generation
                controller.setViewControllers([target], direction: direction, animated: true) {
                    [weak self, weak controller] _ in
                    guard let self, let controller else { return }
                    self.finish(current, in: controller)
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self, weak controller] in
                    guard let self, let controller else { return }
                    self.finish(current, in: controller)
                }
            }
        }

        /// Ends transition `id` (once), makes sure the page on screen is the one displayed, then catches up with a
        /// selection that changed meanwhile.
        private func finish(_ id: Int, in controller: UIPageViewController) {
            guard transitioning, id == generation else { return }
            transitioning = false
            if let displayed, let host = hosts[displayed], controller.viewControllers?.first !== host {
                controller.setViewControllers([host], direction: .forward, animated: false)
            }
            // Not from inside the completion: UIPageViewController can keep the old page on screen when a new
            // transition starts there.
            DispatchQueue.main.async { [weak self, weak controller] in
                guard let self, let controller else { return }
                self.display(in: controller)
            }
        }
    }
}
