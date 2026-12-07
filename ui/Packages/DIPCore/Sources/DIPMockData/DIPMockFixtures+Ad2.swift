import DIPCore
import Foundation

/// Commercial capture fixture (`--ad2-climbing`, Debug launches only): an outdoor climb that tops Home,
/// with Alex, Priya and Kai going, and its activity chat after the climb.
public extension DIPMockFixtures {
    static let cragClimbID = "saturday-crag-climb"
    /// The cover Dipbot picks for this title and description from the hosted cover library (the top lexical match,
    /// as for any new event). An upcoming event never uses photos of itself as its cover.
    static let cragClimbCoverURL = "catalog://cover/climbing-outdoor-rock-2100050"

    /// - Parameters:
    ///   - joined: the member (the mock member, Sam) is going.
    ///   - chat: adds the after-climb chat (messages, three photos, Jordan going, a heart on a photo); implies `joined`.
    static func ad2CragClimb(now: Date = Date(), joined: Bool = false, chat: Bool = false) -> DIPAppSnapshot {
        var snapshot = v1Events(now: now)
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: now)
        // This coming Saturday at 9:00 AM (a week out when today is Saturday).
        let saturday = calendar.nextDate(after: today, matching: DateComponents(weekday: 7), matchingPolicy: .nextTime) ?? today.addingTimeInterval(86_400)
        let start = saturday.addingTimeInterval(9 * 3_600)
        // Discovery sorts by start time: move the other upcoming fixtures after the climb so it is the top card.
        let dateText = DIPEventDateText(now: now)
        for (id, var event) in snapshot.eventDetails {
            guard var metadata = event.metadata, !event.isPast, metadata.startTime > now, metadata.startTime <= start else { continue }
            let shift = (start.timeIntervalSince(metadata.startTime) / 86_400).rounded(.up) * 86_400
            metadata.startTime += shift
            metadata.endTime += shift
            event.metadata = metadata
            event.timing = dateText.string(metadata.startTime)
            snapshot.eventDetails[id] = event
        }

        let alex = DIPParticipant(id: "alex-chen", name: "Alex Chen", department: "Engineering", avatar: .asset("attendees_CoworkerProfilePicture3"))
        let priya = DIPParticipant(id: "priya-raman", name: "Priya Raman", department: "Design", avatar: .asset("attendees_CoworkerProfilePicture2"))
        let kai = DIPParticipant(id: "kai-nakamura", name: "Kai Nakamura", department: "Sales", avatar: .asset("attendees_CoworkerProfilePicture5"))
        // The same generated face the invite directory shows for Jordan (u-jordan).
        let jordan = DIPParticipant(id: "jordan-lee", name: "Jordan Lee", department: "People", avatar: .generatedAvatar(userID: "u-jordan"))
        let me = snapshot.profile
        let isJoined = joined || chat
        var people = [alex, priya, kai]
        if chat { people.append(jordan) }
        var faces = people.map(\.avatar)
        if isJoined {
            people.insert(DIPParticipant(id: me.id, name: me.displayName, department: me.department, avatar: me.avatar), at: 0)
            faces.insert(me.avatar, at: 0)
        }

        var event = DIPEventDetail(
            id: cragClimbID, title: "Saturday climb at the crag", image: DIPEventCover.media(coverImageURL: cragClimbCoverURL, tagIds: ["tag-outdoors", "tag-fitness"]),
            timing: dateText.string(start),
            description: "Top-rope climbing on the sandstone walls along Slippery Rock Creek. Ropes, harnesses and helmets are provided, and first-timers are welcome: we'll start on the easy routes and take turns belaying. Bring water, snacks and shoes you can scramble in.",
            tags: ["Outdoors", "Fitness"], isJoined: isJoined, attendeeCount: people.count, attendeeAvatars: faces,
            metadata: .init(startTime: start, endTime: start.addingTimeInterval(3 * 3_600),
                            venueName: "McConnells Mill State Park", address: "Breakneck Bridge Rd", locality: "Portersville, PA",
                            costCents: 0, costNote: "", capacity: 12),
            tagIDs: ["tag-outdoors", "tag-fitness"])
        event.metadata?.pointsValue = 50
        snapshot.eventDetails[cragClimbID] = event
        snapshot.participants[cragClimbID] = people
        snapshot.messages[cragClimbID] = []
        snapshot.albums[cragClimbID] = DIPAlbum(id: "album-" + cragClimbID, eventID: cragClimbID, title: event.title, photos: [])

        if chat {
            // Anchored at 9:20 today so the thread reads naturally under a 9:41 status bar.
            let anchor = calendar.date(bySettingHour: 9, minute: 20, second: 0, of: now) ?? now.addingTimeInterval(-20 * 60)
            func at(_ minute: Double) -> Date { anchor.addingTimeInterval(minute * 60) }
            func message(_ id: String, _ person: DIPParticipant, _ text: String, _ minute: Double) -> DIPMessage {
                DIPMessage(id: id, authorID: person.id, text: text, authorName: person.name, authorAvatar: person.avatar, createdAt: at(minute))
            }
            let sam = people[0]
            snapshot.messages[cragClimbID] = [
                message("c1", priya, "Ropes are up on the left wall", 0),
                message("c2", sam, "Jordan, you crushed that last route!", 2),
                message("c3", kai, "Forearms are done for the week", 3),
                message("c4", jordan, "same time next week?", 12),
            ]
            let photos = [("CragPhoto1", priya, 5.0), ("CragPhoto2", alex, 6.0), ("CragPhoto3", kai, 7.0)].enumerated().map { index, row in
                DIPPhoto(id: "\(row.1.id)_\(index)", image: .asset(row.0), attribution: .init(name: row.1.name, avatar: row.1.avatar),
                         uploaderID: row.1.id, createdAt: at(row.2))
            }
            snapshot.albums[cragClimbID]?.photos = photos.reversed()
            snapshot.chatReactions[cragClimbID] = [
                DIPReaction(target: .photo(photos[2].id), userID: jordan.id, kind: .heart),
                DIPReaction(target: .message("c2"), userID: jordan.id, kind: .heart),
            ]
        }

        let lists = DIPEventLists(snapshot: snapshot, now: now)
        snapshot.home.events = lists.discovery
        snapshot.activeEvents = lists.upcoming
        snapshot.memories = lists.past
        return snapshot
    }
}
