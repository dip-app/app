import DIPCore
import Foundation

/// Exact existing prototype content, centralized behind the mock boundary.
/// IDs distinguish events; the shared reference album is intentionally reused by the prototype.
public enum DIPMockFixtures {
    /// Synthetic preview catalog. IDs are fixed independently of display names.
    public static let interestCatalog: [DIPInterest] = [
        ("tag-fitness", "Fitness"), ("tag-outdoors", "Outdoors"), ("tag-exploring", "Exploring"),
        ("tag-food", "Food & Drink"), ("tag-arts", "Crafting"), ("tag-games", "Games"),
        ("tag-music", "Music"), ("tag-learning", "Learning"), ("tag-volunteering", "Volunteering"),
        ("tag-wellness", "Wellness")
    ].enumerated().map { index, item in DIPInterest(id: item.0, name: item.1, sortOrder: index) }

    /// Synthetic tag ids of the V1 fixture events' display tags (shared by this catalog and the preview accounts catalog).
    static let v1TagIDs: [String: String] = [
        "Fitness": "tag-fitness", "Outdoors": "tag-outdoors", "Exploring": "tag-exploring", "Food & Drink": "tag-food",
        "Crafting": "tag-arts", "Games": "tag-games", "Music": "tag-music", "Learning": "tag-learning",
        "Volunteering": "tag-volunteering", "Wellness": "tag-wellness",
    ]

    /// Synthetic company team catalog (ids fixed independently of names), shared with the preview accounts catalog.
    public static let teamNames: [String: String] = ["team-design": "Design", "team-platform": "Platform", "team-growth": "Growth"]
    /// The mock member's team; its team-only fixture events are visible to them.
    public static let memberTeamIDs = ["team-design"]
    /// Upcoming V1 fixture events limited to teams (every other event is for the whole company).
    static let v1TeamIDs: [String: [String]] = ["cooking-class": ["team-design"], "hike": ["team-design", "team-growth"]]

    /// Coherent, opt-in V1 development data. These venues and dates are synthetic;
    /// the original frame-comparison fixtures remain unchanged.
    public static func v1Events(now: Date = Date()) -> DIPAppSnapshot {
        var snapshot = reference
        // The weekly challenge runs this week, so mock launches never show an ended challenge.
        snapshot.home.challenge = DIPChallengeFixtures.referenceSummary(relativeTo: now)
        snapshot.challengeDetails[DIPChallengeFixtures.referenceID] = DIPChallengeFixtures.referenceDetail(relativeTo: now)
        let joinedIDs = Set(snapshot.activeEvents.map(\.id) + snapshot.memories.map(\.eventID))
        let orderedIDs = snapshot.eventDetails.keys.sorted()
        let dateText = DIPEventDateText(now: now)
        for (index, id) in orderedIDs.enumerated() {
            guard var event = snapshot.eventDetails[id] else { continue }
            // Plausible times: 6:30 PM local on a day relative to now (past events before today, upcoming after).
            let day = Calendar.current.startOfDay(for: now.addingTimeInterval(Double(event.isPast ? -(index + 1) : index + 1) * 86_400))
            let start = day.addingTimeInterval(18.5 * 3_600)
            let locality = snapshot.home.events.first { $0.id == id }?.locality
                ?? snapshot.activeEvents.first { $0.id == id }?.locality
                ?? snapshot.memories.first { $0.eventID == id }?.locality ?? "Pittsburgh, PA"
            let venues = [("Schenley Park Visitor Center", "101 Panther Hollow Rd"), ("Allegheny Riverfront Park", "1 Allegheny Ave"),
                          ("The Yoga Studio", "4800 Liberty Ave"), ("Phipps Conservatory", "1 Schenley Dr"),
                          ("Lawrenceville Community Kitchen", "3600 Butler St"), ("Point State Park", "601 Commonwealth Pl")]
            let venue = venues[index % venues.count]
            event.metadata = .init(
                startTime: start, endTime: start.addingTimeInterval(5_400),
                venueName: venue.0, address: venue.1, locality: locality,
                costCents: index.isMultiple(of: 2) ? 0 : 2_000, costNote: "", capacity: 30)
            event.metadata?.pointsValue = id == "puppy-yoga" ? 50 : (index.isMultiple(of: 2) ? 25 : 0)
            if id == "puppy-yoga" {
                // Preview history: a time move and a venue/cost change (oldest first, as stored).
                func iso(_ date: Date) -> String { ISO8601DateFormatter().string(from: date) }
                event.metadata?.changeLog = [
                    DIPChangeLogEntry(at: now.addingTimeInterval(-86_400 * 2), revision: 2, changes: [
                        DIPFieldChange(field: "startTime", from: iso(start.addingTimeInterval(-3_600)), to: iso(start)),
                        DIPFieldChange(field: "endTime", from: iso(start.addingTimeInterval(1_800)), to: iso(start.addingTimeInterval(5_400)))]),
                    DIPChangeLogEntry(at: now.addingTimeInterval(-3_600), revision: 3, changes: [
                        DIPFieldChange(field: "venue.name", from: "Phipps Conservatory", to: venue.0),
                        DIPFieldChange(field: "costCents", from: "0", to: "2000"),
                        DIPFieldChange(field: "capacity", from: "20", to: "30")])]
            }
            // Catalog tag ids for the display tags, so the Home interest filter (and its chips) has something to match.
            if event.tagIDs.isEmpty { event.tagIDs = event.tags.compactMap { v1TagIDs[$0] } }
            if let teams = v1TeamIDs[id] { event.teamIDs = teams; event.teamNames = teams.compactMap { teamNames[$0] } }
            event.isJoined = joinedIDs.contains(id)
            event.timing = event.isPast ? dateText.absolute(start) : dateText.string(start)
            snapshot.eventDetails[id] = event
        }
        let lists = DIPEventLists(snapshot: snapshot, now: now)
        snapshot.home.events = lists.discovery
        snapshot.activeEvents = lists.upcoming
        snapshot.memories = lists.past
        return snapshot
    }

    /// V1 events where puppy-yoga carries many long interest tags (wrapping review).
    public static func manyTagsReview(now: Date = Date()) -> DIPAppSnapshot {
        var snapshot = v1Events(now: now)
        snapshot.eventDetails["puppy-yoga"]?.tags = [
            "Yoga", "Animals", "Wellness & mindfulness", "Outdoor adventures and hiking", "Board games", "Live music",
            "Food and cooking classes", "Volunteering", "Photography", "A really long interest name that needs wrapping"]
        return snapshot
    }

    public static var emptySocialReview: DIPAppSnapshot {
        var snapshot = reference
        for id in snapshot.messages.keys { snapshot.messages[id] = [] }
        snapshot.photoComments = [:]
        return snapshot
    }

    public static var chatGroupingReview: DIPAppSnapshot {
        var snapshot = reference
        let rows: [(String, String, TimeInterval)] = [
            ("frank-white", "Let's meet at the entrance.", 0),
            ("frank-white", "I'll bring the yoga mats.", 20),
            ("frank-white", "See you soon!", 40),
            (snapshot.profile.id, "Sounds good!", 60),
            (snapshot.profile.id, "I'll be there in ten minutes.", 80),
            ("frank-white", "We're all set for the activity.", 600)
        ]
        snapshot.messages["puppy-yoga"] = rows.enumerated().map { index, row in
            DIPMessage(id: "group-\(index)", authorID: row.0, text: row.1,
                authorName: row.0 == snapshot.profile.id ? snapshot.profile.displayName : "Frank White",
                authorAvatar: row.0 == snapshot.profile.id ? snapshot.profile.avatar : .asset("attendees_CoworkerProfilePicture1"),
                createdAt: Date(timeIntervalSince1970: 1_793_700_000 + row.2))
        }
        return snapshot
    }

    /// Activity chat with photos, reactions and someone typing (screenshots, UI tests): puppy-yoga, joined, under way.
    /// Matches the promo: messages, the member's own photo with a heart and a thumbs-up, then two coworkers' photos.
    public static func chatPhotosReview(now: Date = Date(), spanish: Bool = false) -> DIPAppSnapshot {
        var snapshot = v1Events(now: now)
        let me = snapshot.profile
        snapshot.eventDetails["puppy-yoga"]?.isJoined = true
        // Anchored at 9:27 today so captures read naturally under a 9:41 status bar.
        let start = Calendar.current.date(bySettingHour: 9, minute: 27, second: 0, of: now) ?? now.addingTimeInterval(-14 * 60)
        typealias Row = (id: String, author: String, name: String, avatar: String, text: String, minute: Double)
        let english: [Row] = [
            ("m1", "priya-raman", "Priya Raman", "attendees_CoworkerProfilePicture2", "Booked the studio for 12:30", 0),
            ("m2", "marcus-hill", "Marcus Hill", "attendees_CoworkerProfilePicture3", "Two minutes away", 1),
            ("m3", me.id, me.displayName, "", "Saving you a spot.", 2),
            ("m4", "priya-raman", "Priya Raman", "attendees_CoworkerProfilePicture2", "Here, got the window mats", 4),
        ]
        let spanishText = ["Reservé el estudio para las 12:30", "Llego en dos minutos", "Te guardo un lugar.", "Ya estoy, tengo las esterillas junto a la ventana"]
        snapshot.messages["puppy-yoga"] = english.enumerated().map { index, row in
            DIPMessage(id: row.id, authorID: row.author, text: spanish ? spanishText[index] : row.text, authorName: row.name,
                       authorAvatar: row.author == me.id ? me.avatar : .asset(row.avatar),
                       createdAt: start.addingTimeInterval(row.minute * 60))
        }
        let photos: [(String, String, String, String, String, Double)] = [
            ("\(me.id)_0", me.id, me.displayName, "", "album_Rectangle931", 9),
            ("priya-raman_0", "priya-raman", "Priya Raman", "attendees_CoworkerProfilePicture2", "album_Rectangle934", 11),
            ("marcus-hill_0", "marcus-hill", "Marcus Hill", "attendees_CoworkerProfilePicture3", "album_Rectangle936", 11.5),
        ]
        let chatPhotos = photos.map { row in
            DIPPhoto(id: row.0, image: .asset(row.4),
                     attribution: .init(name: row.2, avatar: row.1 == me.id ? me.avatar : .asset(row.3)),
                     uploaderID: row.1, createdAt: start.addingTimeInterval(row.5 * 60))
        }
        let title = snapshot.eventDetails["puppy-yoga"]?.title ?? "Puppy Yoga"
        snapshot.albums["puppy-yoga"] = DIPAlbum(id: "album-puppy-yoga", eventID: "puppy-yoga", title: title, photos: chatPhotos.reversed())
        snapshot.chatReactions["puppy-yoga"] = [
            DIPReaction(target: .photo("\(me.id)_0"), userID: "priya-raman", kind: .heart),
            DIPReaction(target: .photo("\(me.id)_0"), userID: "jordan-lee", kind: .heart),
            DIPReaction(target: .photo("\(me.id)_0"), userID: "marcus-hill", kind: .thumbsUp),
            DIPReaction(target: .message("m2"), userID: me.id, kind: .thumbsUp),
            DIPReaction(target: .message("m4"), userID: "marcus-hill", kind: .heart),
        ]
        snapshot.typing["puppy-yoga"] = [DIPTypingMember(userID: "jordan-lee", name: "Jordan Lee", expiresAt: now.addingTimeInterval(3600))]
        return snapshot
    }

    public static var chatHistoryReview: DIPAppSnapshot {
        var snapshot = reference
        snapshot.messages["puppy-yoga"] = (0..<35).map { index in
            DIPMessage(id: "history-\(index)", authorID: "frank-white", text: "Planning message \(index + 1): let's meet by the entrance before the activity.",
                authorName: "Frank White", authorAvatar: .asset("attendees_CoworkerProfilePicture1"),
                createdAt: Date(timeIntervalSince1970: 1_772_971_200 + Double(index * 60)))
        }
        return snapshot
    }

    public static var reference: DIPAppSnapshot {
        let homeEvents: [DIPEventSummary] = [
            .init(id: "puppy-yoga", title: "Puppy Yoga", locality: "Lawrenceville, PA", image: .asset("EventCard"), avatars: assets(["AvatarPink", "CoworkerProfilePicture1", "AvatarTeal"]), attendeeCount: 7, imageShade: 0.1, tagIDs: ["tag-wellness"]),
            .init(id: "kayaking", title: "Kayaking", locality: "Delaware River, NJ", image: .asset("EventCard1"), avatars: assets(["CoworkerProfilePicture2", "AvatarRed", "CoworkerProfilePicture1"]), attendeeCount: 13, imageShade: 0.2, tagIDs: ["tag-outdoors"]),
            .init(id: "hike", title: "Hike", locality: "Poconos, PA", image: .asset("EventCard2"), avatars: assets(["CoworkerProfilePicture", "CoworkerProfilePicture2", "AvatarTeal"]), attendeeCount: 10, imageShade: 0.08, tagIDs: ["tag-outdoors", "tag-fitness"])
        ]
        let active: [DIPEventSummary] = [
            .init(id: "puppy-yoga", title: "Puppy Yoga", locality: "Lawrenceville, PA", image: .asset("events_Rectangle930"), imageShade: 0.2),
            .init(id: "game-cafe", title: "Game cafe", locality: "Squirrel Hill, PA", image: .asset("events_Rectangle931"), imageShade: 0.08),
            .init(id: "mount-diablo-hike", title: "Mount Diablo Hike", locality: "Allegheny, PA", image: .asset("events_Rectangle932")),
            .init(id: "cooking-class", title: "Cooking class", locality: "Strip District, PA", image: .asset("events_Rectangle933"))
        ]
        let memoryRows: [(String, String, String, String, [String], Double)] = [
            ("kayaking-memory", "Kayaking 03/01", "Delaware River, NJ", "EventCard", ["AvatarPink", "AvatarRed", "AvatarTeal"], 0.08),
            ("hiking-memory", "Hiking 02/22", "Fall Run Park, PA", "EventCard1", ["CoworkerProfilePicture", "CoworkerProfilePicture1", "AvatarPink"], 0.2),
            ("rug-tuft", "Rug Tuft 02/15", "Poconos, PA", "EventCard2", ["CoworkerProfilePicture2", "CoworkerProfilePicture3", "CoworkerProfilePicture4"], 0.08),
            ("boat-ride", "Boat Ride 02/08", "Allegheny, PA", "EventCard3", ["AvatarRed", "CoworkerProfilePicture2", "AvatarTeal"], 0.08),
            ("rage-room", "Rage Room 02/01", "Southside, PA", "EventCard4", ["AvatarPink", "CoworkerProfilePicture1", "CoworkerProfilePicture"], 0.08),
            ("paint-sip", "Paint Sip 01/25", "Lawrenceville, PA", "EventCard5", ["CoworkerProfilePicture4", "AvatarRed", "CoworkerProfilePicture2"], 0.08),
            ("ceramics", "Ceramics 01/18", "Strip District, PA", "EventCard6", ["AvatarPink", "AvatarRed", "AvatarTeal"], 0.08),
            ("book-club", "Book Club 01/11", "Bloomfield, PA", "EventCard7", ["AvatarPink", "AvatarRed", "AvatarTeal"], 0.08)
        ]
        let memories = memoryRows.map { row in
            DIPMemory(id: row.0, eventID: row.0, title: row.1, locality: row.2, image: .asset("events-past_" + row.3), avatars: assets(row.4.map { "events-past_" + $0 }), imageShade: row.5)
        }
        let favorites: [DIPFavoriteMemory] = [
            .init(id: "favorite-0", eventID: "kayaking-memory", image: .asset("profile_Rectangle935"), dateLabel: "03/01", photoID: "4"),
            .init(id: "favorite-1", eventID: "hiking-memory", image: .asset("profile_Rectangle931"), dateLabel: "02/10", photoID: "0"),
            .init(id: "favorite-2", eventID: "rug-tuft", image: .asset("profile_Rectangle932"), dateLabel: "02/07", photoID: "3"),
            .init(id: "favorite-3", eventID: "boat-ride", image: .asset("profile_Rectangle933"), dateLabel: "02/04", photoID: "1"),
            .init(id: "favorite-4", eventID: "ceramics", image: .asset("profile_Rectangle934"), dateLabel: "01/07", photoID: "2"),
            .init(id: "favorite-5", eventID: "book-club", image: .asset("profile_Rectangle936"), dateLabel: "12/30", photoID: "5")
        ]
        let profile = DIPProfile(id: "elissa-woode", displayName: "Elissa Woode", department: "Human Resources", city: "Pittsburgh, PA", interestTagIDs: ["tag-fitness", "tag-food", "tag-outdoors", "tag-arts"], interestCatalog: interestCatalog, photo: .asset("profile_Image"), avatar: .asset("profile_Image1"), favoriteMemories: favorites)
        let puppyDescription = "Join us for a delightful puppy yoga session where you can stretch, relax, and bond with adorable puppies! Experience the joy of  yoga surrounded by puppies who will bring smiles and laughter to your practice. This session combines gentle yoga poses with the heartwarming presence of our furry friends."
        let detailRows: [(String, String, String, [String])] = [
            ("puppy-yoga", "Puppy Yoga", "event_Image", ["Wellness", "Fitness"]),
            ("kayaking", "Kayaking", "EventCard1", ["Outdoors", "Exploring", "Fitness"]),
            ("hike", "Hike", "EventCard2", ["Outdoors", "Fitness"]),
            ("game-cafe", "Game Cafe", "events_Rectangle931", ["Games", "Food & Drink"]),
            ("mount-diablo-hike", "Mount Diablo Hike", "events_Rectangle932", ["Outdoors", "Exploring", "Fitness"]),
            ("cooking-class", "Cooking Class", "events_Rectangle933", ["Food & Drink", "Learning"])
        ]
        var details: [String: DIPEventDetail] = [:]
        for (id, title, image, tags) in detailRows {
            details[id] = DIPEventDetail(id: id, title: title, image: .asset(image), timing: "Happening 3/09", description: id == "puppy-yoga" ? puppyDescription : "Spend time with your coworkers and enjoy \(title.lowercased()) together. Meet new people, share a fun experience, and make memories with your team.", tags: tags, attendeeCount: 16, attendeeAvatars: attendeeAvatars(eventID: id, going: false) ?? [])
        }
        for row in memoryRows {
            details[row.0] = DIPEventDetail(
                id: row.0, title: row.1.split(separator: " ").dropLast().joined(separator: " "),
                image: .asset("events-past_" + row.3), timing: row.0 == "kayaking-memory" ? "Friday 3/01" : String(row.1.split(separator: " ").last ?? ""),
                description: row.0 == "kayaking-memory" ? "Join us for an exciting kayaking trip on Crystal Lake! Paddle through beautiful scenery, spot local wildlife, and enjoy nature's tranquility. Whether you're a beginner or a pro, this adventure offers unforgettable memories!" : "",
                tags: row.0 == "kayaking-memory" ? ["Outdoors", "Fitness"] : [],
                attendeeCount: 13,
                attendeeAvatars: assets((3...7).map { "CoworkerProfilePicture\($0)" }),
                isPast: true)
        }
        let people = participants
        let photoAssets = ["Rectangle931", "Rectangle933", "Rectangle934", "Rectangle932", "Rectangle935", "Rectangle936", "Rectangle937", "Rectangle938", "Rectangle939", "Rectangle940", "Rectangle935", "Rectangle941"]
        let photos = photoAssets.enumerated().map { index, asset in
            DIPPhoto(id: "\(index)", image: .asset("album_" + asset), attribution: index == 0 ? .init(name: "Jane Gertskey", avatar: .asset("album_AvatarPurple")) : index == 8 ? .init(name: "Alexis Standall", avatar: .asset("album_AvatarTeal")) : nil)
        }
        let allIDs = detailRows.map(\.0) + memories.map(\.eventID)
        var albums: [String: DIPAlbum] = [:]
        var participantLists: [String: [DIPParticipant]] = [:]
        var messages: [String: [DIPMessage]] = [:]
        for id in allIDs {
            let title = details[id]?.title ?? memories.first(where: { $0.eventID == id })?.title ?? "Event"
            albums[id] = DIPAlbum(id: "album-" + id, eventID: id, title: title, photos: photos)
            participantLists[id] = details[id]?.isPast == true ? Array(people.prefix(13)) : people
            messages[id] = [.init(id: "initial-" + id, authorID: "frank-white", text: "Looking forward to this activity!", authorName: "Frank White", authorAvatar: .asset("attendees_CoworkerProfilePicture1"), createdAt: Date(timeIntervalSince1970: 1_772_971_200))]
        }
        let home = DIPHomeSnapshot(unreadCount: 5, profileAvatar: .asset("Image"), challenge: DIPChallengeFixtures.referenceSummary, events: homeEvents, recentAttendeeAvatars: assets((3...7).map { "CoworkerProfilePicture\($0)" }))
        return DIPAppSnapshot(home: home, activeEvents: active, memories: memories, profile: profile, eventDetails: details, participants: participantLists, albums: albums, messages: messages, challengeDetails: [DIPChallengeFixtures.referenceID: DIPChallengeFixtures.referenceDetail])
    }

    /// Review data with `count` comments on each of the first four photos (`--comment-count=N`): placement, overflow and empty states.
    public static func photoCommentReview(count: Int) -> DIPAppSnapshot {
        var snapshot = reference
        let longText = String(repeating: "A wonderful afternoon on the river with our coworkers. The scenery was beautiful and we should absolutely plan another trip together. ", count: 8)
        let texts = ["An earlier comment retained in the repository", "Loved this river trip", longText, "Perfect weather for kayaking", "We should go again soon"]
        func comments(_ prefix: String) -> [DIPPhotoComment] {
            (0..<max(0, count)).map { index in
                let text = index < texts.count ? texts[index] : "Comment number \(index + 1) on this photo"
                return DIPPhotoComment(id: "\(prefix)-\(index)", authorID: "review-author-\(index)",
                    authorName: "Coworker \(index)", authorAvatar: .asset(index.isMultiple(of: 2) ? "AvatarPink" : "AvatarTeal"),
                    text: text, createdAt: Date(timeIntervalSince1970: 1_790_000_000 + Double(index)))
            }
        }
        // Photo 0 keeps the original `review-N` ids the interaction tests use.
        var byPhoto = ["0": comments("review")]
        // The default five-comment review keeps the other photos empty (interaction tests rely on it).
        if count != 5 { byPhoto["1"] = comments("second"); byPhoto["2"] = comments("third"); byPhoto["3"] = comments("fourth") }
        snapshot.photoComments["kayaking-memory"] = byPhoto
        return snapshot
    }

    /// Alternate artwork belongs to the reference provider, not the shared read model.
    /// Custom injected events retain their supplied avatar projection.
    static func attendeeAvatars(eventID: String, going: Bool) -> [MediaReference]? {
        guard ["puppy-yoga", "kayaking", "hike", "game-cafe", "mount-diablo-hike", "cooking-class"].contains(eventID) else { return nil }
        let prefix = going ? "event-joined_" : "event_"
        return assets((0..<4).map { prefix + "CoworkerProfilePicture" + ($0 == 0 ? "" : "\($0)") })
    }

    private static func assets(_ names: [String]) -> [MediaReference] { names.map(MediaReference.asset) }

    private static var participants: [DIPParticipant] {
        let rows: [(String, String)] = [
            ("Elissa Woode", "Human Resources"), ("Frank White", "Customer Support"), ("Linda Carter", "Marketing"),
            ("Michael Johnson", "User Experience Team"), ("Samantha Green", "Technical Assistance"),
            ("Robert Garcia", "Quality Assurance"), ("Patricia Lee", "Product Development"),
            ("Jessica Martinez", "Project Management"), ("Daniel Kim", "Sales"), ("Sophia Turner", "Data Analysis"),
            ("Kevin Brown", "Content Creation"), ("Emily Davis", "Finance"), ("Matthew Wilson", "IT Support"),
            ("Ava Thompson", "Business Strategy"), ("James Rodriguez", "Research and Development"),
            ("Olivia White", "Social Media Management"), ("Liam Harris", "Operations")
        ]
        return rows.enumerated().map { index, row in
            let avatarIndex = index % 8
            return DIPParticipant(id: row.0.lowercased().replacingOccurrences(of: " ", with: "-"), name: row.0, department: row.1, avatar: .asset("attendees_CoworkerProfilePicture" + (avatarIndex == 0 ? "" : "\(avatarIndex)")))
        }
    }
}
