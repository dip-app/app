import DIPCore
import DIPDesignSystem
import Foundation

/// The persistent bar's action for a routed page, as a pure function of the route and the observed snapshot.
///
/// Extracted unchanged from `DIPPrototypeApp.bottomAction` so the shell and the onboarding demos
/// (which must draw the joined bar exactly as the app does) share one resolver.
enum EventBarAction {
    /// The shell's routed destinations. `DIPPrototypeApp` pushes these onto its `NavigationStack`.
    enum Route: Hashable {
        case event(String)
        case participants(String)
        case album(String)
        case challenge(String)
    }

    /// The bar action for the top route, or nil to show the tabs.
    /// - Parameters:
    ///   - route: the last pushed route, or nil at a tab root.
    ///   - snapshot: the observed read snapshot, nil while loading or after a load failure.
    ///   - isLoading: whether the first snapshot is still loading (only changes the unavailable title).
    ///   - now: the time used for started/full/cancelled checks.
    static func resolve(route: Route?, snapshot: DIPAppSnapshot?, isLoading: Bool, now: Date = Date()) -> DIPBottomBarAction? {
        switch route {
        case .event(let id):
            if let event = snapshot?.eventDetails[id], event.isPast, event.metadata?.status != .cancelled,
               case .empty(let canAdd) = albumContent(snapshot?.albums[id]) {
                return canAdd ? DIPBottomBarAction(title: String(localized: "event.bar.addPhotos", defaultValue: "Add Photos", comment: "Bottom action bar button on an activity screen: opens the photo picker"), identifier: "event.primary") : nil
            }
            return forEvent(snapshot?.eventDetails[id], isLoading: isLoading, now: now)
        case .participants(let id) where snapshot?.eventDetails[id]?.isPast == true:
            if case .empty(let canAdd) = albumContent(snapshot?.albums[id]) {
                return canAdd ? DIPBottomBarAction(title: String(localized: "event.bar.addPhotos", defaultValue: "Add Photos", comment: "Bottom action bar button on an activity screen: opens the photo picker"), identifier: "participants.album") : nil
            }
            return DIPBottomBarAction(title: String(localized: "event.bar.viewAlbum", defaultValue: "View Album", comment: "Bottom action bar button on an activity screen: opens the photo album"), identifier: "participants.album")
        case .participants(let id) where snapshot?.eventDetails[id]?.isOutsideTeam == true && snapshot?.eventDetails[id]?.isJoined != true:
            return teamOnly(identifier: "participants.join")
        case .participants(let id):
            let joined = snapshot?.eventDetails[id]?.isJoined == true
            return DIPBottomBarAction(title: joined ? String(localized: "event.bar.chat", defaultValue: "Activity Chat", comment: "Bottom action bar button on an activity screen: opens the activity chat") : String(localized: "event.bar.join", defaultValue: "Join the Activity", comment: "Bottom action bar button on an activity screen: joins the activity"),
                style: joined ? .accent : .standard,
                identifier: joined ? "participants.chat" : "participants.join",
                icon: joined ? chatIcon : nil, kind: joined ? .navigate : .commit)
        case .album(let id):
            // Offered only where this member may upload (live: going to an ended, scheduled event).
            guard let album = snapshot?.albums[id], album.isLoaded, album.canAddPhotos else { return nil }
            if album.remainingUploads == 0 {
                return DIPBottomBarAction(title: String(localized: "event.bar.photoLimit", defaultValue: "Photo limit reached", comment: "Bottom action bar button on an activity screen: member used all their photo uploads"), style: .complete, identifier: "album.add-photos")
            }
            return DIPBottomBarAction(title: String(localized: "event.bar.addPhotos", defaultValue: "Add Photos", comment: "Bottom action bar button on an activity screen: opens the photo picker"), identifier: "album.add-photos")
        // Read-only until submissions ship (F3/V2): the page has no entry action, so the tabs stay.
        case .challenge, nil:
            return nil
        }
    }

    enum AlbumContent: Equatable { case unknown, hasPhotos, empty(canAdd: Bool) }

    /// EVT-Q6: a loaded, empty album has nothing to view. Members who may add photos get "Add Photos" (the album page
    /// holds the picker); everyone else gets no bar action. A not-yet-loaded, failed or populated album keeps "View Album".
    static func albumContent(_ album: DIPAlbum?) -> AlbumContent {
        guard let album, album.isLoaded, album.loadError == nil else { return .unknown }
        if !album.photos.isEmpty { return .hasPhotos }
        return .empty(canAdd: album.canAddPhotos && album.remainingUploads != 0)
    }

    /// The bar action on an event page. A nil event is still loading or no longer available.
    static func forEvent(_ event: DIPEventDetail?, isLoading: Bool, now: Date = Date()) -> DIPBottomBarAction {
        guard let event else {
            return DIPBottomBarAction(
                title: isLoading ? String(localized: "event.bar.loading", defaultValue: "Loading…", comment: "Bottom action bar button on an activity screen: event still loading") : String(localized: "event.bar.unavailable", defaultValue: "Activity unavailable", comment: "Bottom action bar button on an activity screen: event missing or removed"),
                style: .complete, identifier: "event.primary")
        }
        if event.isPast { return DIPBottomBarAction(title: String(localized: "event.bar.viewAlbum", defaultValue: "View Album", comment: "Bottom action bar button on an activity screen: opens the photo album"), identifier: "event.primary") }
        let joined = event.isJoined
        if let metadata = event.metadata {
            switch metadata.state(now: now, attendeeCount: event.attendeeCount, isJoined: joined) {
            case .cancelled: return DIPBottomBarAction(title: String(localized: "event.bar.cancelled", defaultValue: "Activity cancelled", comment: "Bottom action bar button on an activity screen: the activity was cancelled"), style: .complete, identifier: "event.primary")
            case .full: return DIPBottomBarAction(title: String(localized: "event.bar.full", defaultValue: "Activity full", comment: "Bottom action bar button on an activity screen: no spots left"), style: .complete, identifier: "event.primary")
            case .started where !joined: return DIPBottomBarAction(title: String(localized: "event.bar.started", defaultValue: "Activity started", comment: "Bottom action bar button on an activity screen: the activity already started so joining is closed"), style: .complete, identifier: "event.primary")
            default: break
            }
        }
        if event.isOutsideTeam && !joined { return teamOnly(identifier: "event.primary") }
        return DIPBottomBarAction(
            title: joined ? String(localized: "event.bar.chat", defaultValue: "Activity Chat", comment: "Bottom action bar button on an activity screen: opens the activity chat") : String(localized: "event.bar.join", defaultValue: "Join the Activity", comment: "Bottom action bar button on an activity screen: joins the activity"),
            style: joined ? .accent : .standard,
            identifier: "event.primary", value: joined ? String(localized: "event.bar.joinedValue", defaultValue: "Joined", comment: "VoiceOver value of the join button when the member has joined") : String(localized: "event.bar.notJoinedValue", defaultValue: "Not joined", comment: "VoiceOver value of the join button when the member has not joined"),
            icon: joined ? chatIcon : nil, kind: joined ? .navigate : .commit)
    }

    /// Why an event page has nothing to show: a paused live connection reads differently from an event that is
    /// simply not in this member's company (or was removed).
    static func unavailableReason(updatesPaused: Bool) -> String {
        updatesPaused
            ? String(localized: "event.unavailable.paused", defaultValue: "We couldn’t reach the latest activities, so this one can’t be shown right now. Go back and try again in a moment.", comment: "Event page message when the live connection is paused and the event cannot be shown")
            : String(localized: "event.unavailable.missing", defaultValue: "This activity isn’t in your company’s list. It may belong to another company or may have been removed.", comment: "Event page message when the event is not in the member's company list")
    }

    /// The disabled bar on a team-only event for someone outside its teams: same size as every other state, no action.
    static func teamOnly(identifier: String) -> DIPBottomBarAction {
        DIPBottomBarAction(title: String(localized: "event.bar.teamOnly", defaultValue: "Team only event", comment: "Bottom action bar on an activity screen: the activity is limited to teams the member is not on, so joining is closed"), style: .complete, identifier: identifier)
    }

    static let chatIcon = "event_HeroiconsOutlineChatBubbleOvalLeft"
}
