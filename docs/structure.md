# How the app is structured

A visual map of the DIP iOS app and the pieces around it: which modules exist, how a screen reaches data, how requests travel to Firebase, and how the design system builds up from tokens to screens. For the reasoning behind these boundaries see [Architecture decisions](architecture.md); for design rules and review see the [design-system working agreement](design/README.md).

## 1. Module map

```mermaid
flowchart LR
    subgraph gen["Sources of truth"]
        SCHEMA["contracts/v1/models.schema.json"]
        TOK["ui/DesignSystem/tokens.json"]
    end
    subgraph app["App target"]
        DIP["DIP (ui/DIP)"]
    end
    subgraph pkgs["Local Swift packages (ui/Packages)"]
        PRES["DIPPresentation"]
        MOCK["DIPMockData"]
        CORE["DIPCore"]
        ACC["DIPAccounts"]
        CON["DIPContracts"]
        DS["DIPDesignSystem"]
    end
    subgraph ext["Remote packages"]
        FB["Firebase iOS SDK"]
        GSI["GoogleSignIn"]
    end
    TS["gcp/functions/src/generated/models.ts"]

    DIP --> PRES & MOCK & CORE & ACC & CON & DS
    DIP --> FB & GSI
    PRES --> CORE
    MOCK --> CORE
    ACC --> CON
    SCHEMA -.->|"generate-contracts.py"| CON
    SCHEMA -.->|"generate-contracts.py"| TS
    TOK -.->|"generate-tokens.py"| DS
```

Solid arrows are build dependencies, taken from [ui/project.yml](../ui/project.yml) and each package's `Package.swift`. `DIPCore`, `DIPPresentation` and `DIPMockData` are three products of one package ([ui/Packages/DIPCore](../ui/Packages/DIPCore)); none of the local packages import Firebase, so only the app target talks to the SDK. Dotted arrows are code generation: `python3 scripts/generate-contracts.py` turns the JSON schema into the Swift DTOs in `DIPContracts/Models.swift` and the TypeScript types the Cloud Functions use, and `python3 scripts/generate-tokens.py` turns the token file into `DIPDesignSystem/Tokens.generated.swift`. `npm run generate` runs both. Never edit generated files by hand.

## 2. Layers inside the app

```mermaid
flowchart TD
    subgraph views["SwiftUI views (ui/DIP/Features)"]
        V1["DIPEventDetailsScreen, DIPActivityChatScreen"]
        V2["DIPChallengeSubmissionSheet"]
    end
    subgraph vms["@Observable view models"]
        VM1["DIPAppViewModel (DIPPresentation)"]
        VM2["ChallengeSubmissionModel"]
    end
    subgraph protos["Protocols (DIPCore and ui/DIP/Domain)"]
        P1["DIPRepository"]
        P2["EventReadSource, ParticipationSource, ChatSource"]
        P3["SubmissionSource"]
    end
    subgraph impls["Implementations"]
        MER["MemberEventAppRepository"]
        MOCKR["DIPMockRepository (DIPMockData)"]
        FIRE["FirebaseEventReadSource, FirebaseParticipationSource"]
        FSS["FirebaseSubmissionSource"]
        MSS["MockSubmissionSource"]
    end

    V1 --> VM1 --> P1
    V2 --> VM2 --> P3
    P1 -.-> MER
    P1 -.-> MOCKR
    MER --> P2
    P2 -.-> FIRE
    P3 -.-> FSS
    P3 -.-> MSS
```

Views never import Firebase. [DIPPrototypeApp](../ui/DIP/Features/Prototype/DIPPrototypeApp.swift) owns a `DIPAppViewModel`, which only knows the `DIPRepository` protocol ([DIPRepository.swift](../ui/Packages/DIPCore/Sources/DIPCore/DIPRepository.swift)), so the same screens run against live data or the in-memory `DIPMockRepository` used for previews, UI tests and demo mode. The live `MemberEventAppRepository` in [ui/DIP/Data/Events](../ui/DIP/Data/Events) composes smaller per-feature protocols declared in [ui/DIP/Domain](../ui/DIP/Domain); chat is implemented as an extension of `FirebaseParticipationSource` in `FirebaseChatSource.swift`. The Firebase objects are built in [FirebaseBootstrap.swift](../ui/DIP/Support/FirebaseBootstrap.swift) and injected from [DIPApp.swift](../ui/DIP/App/DIPApp.swift). The repository rules are in [UI repositories](contracts/ui-repositories.md).

## 3. Runtime: reads, commands and push

```mermaid
flowchart LR
    subgraph clients["Clients"]
        IOS["iOS app"]
        ADMIN["Admin portal (apps/admin)"]
    end
    subgraph fbp["Firebase project"]
        AUTH["Firebase Auth"]
        RULES["Security rules"]
        FS[("Firestore")]
        ST[("Cloud Storage")]
        AC["App Check"]
        FN["Callables, e.g. setRsvpV1"]
        TRIG["Triggers and schedules"]
    end
    FCM["FCM"]
    APNS["APNs"]

    IOS -->|"sign in"| AUTH
    IOS -->|"live reads, own company only"| RULES
    IOS -->|"chat, reactions, photo bytes"| RULES
    RULES --> FS
    RULES --> ST
    IOS -->|"commands"| AC
    ADMIN -->|"commands"| AC
    AC --> FN
    FN -->|"validated writes"| FS
    FS -->|"document changes"| TRIG
    TRIG --> FCM --> APNS -->|"notification"| IOS
```

The app reads Firestore through snapshot listeners that [firestore.rules](../gcp/firestore.rules) limit to the member's own company. State changes that need validation or counters, such as joining an event (`setRsvpV1`), finalizing a photo (`finalizeEventPhotoV1`) or registering a push device (`registerDeviceV1`), go through Cloud Functions callables that enforce App Check; a few narrow member writes (chat messages, reactions, typing, photo uploads) go straight to Firestore or Storage under the rules. The admin portal calls the same callables through [firebaseAdapter.ts](../apps/admin/src/lib/firebaseAdapter.ts). Backend code is split by feature under [gcp/functions/src/modules](../gcp/functions/src/modules) and the callable list is in [Callables](contracts/callables.md); push sending lives in the `notifications` module.

## 4. Design system: tokens to screens

```mermaid
flowchart TD
    subgraph tokens["Tokens (Tokens.generated.swift)"]
        TC["DIPTokens.Color"]
        TT["DIPTokens.Typography"]
        TSP["DIPTokens.Spacing, Radius"]
    end
    subgraph atoms["Atoms (DIPDesignSystem/Components)"]
        BTN["DIPButton"]
        AV["DIPAvatar"]
        CHIP["DIPReactionChip"]
        SK["DIPSkeleton"]
        PRESS["DIPCardPressStyle"]
    end
    subgraph comps["Components (DIPDesignSystem/Components)"]
        AG["DIPAvatarGroup"]
        EC["DIPEventCard"]
        PEC["DIPPhotoEventCard"]
        BUB["DIPConversationBubble"]
        COMPOSER["DIPMessageComposer"]
        NAV["DIPFloatingNavigation"]
        EMPTY["DIPEmptyState"]
    end
    subgraph shared["App-only pieces (Features/Shared)"]
        MEDIA["DIPMedia"]
        ROW["DIPTextActionRow"]
    end
    subgraph screens["Feature screens"]
        HOME["DIPHomeScreen"]
        DET["DIPEventDetailsScreen"]
        CHAT["DIPActivityChatScreen"]
    end

    tokens --> atoms
    tokens --> comps
    AV --> AG --> EC
    PRESS --> PEC
    PEC & EMPTY & SK & BTN --> HOME
    BTN & ROW & MEDIA & EMPTY --> DET
    BUB & COMPOSER & CHIP --> CHAT
    NAV --> HOME
```

Everything visual starts from [tokens.json](../ui/DesignSystem/tokens.json): colors, spacing, radii and the three type families are generated into `DIPTokens`, and components read them through `DIPComponentTheme` in `Theme.swift` instead of hard-coding values. Small single-purpose views (buttons, avatars, chips, skeletons, press styles) are composed into larger components such as cards, conversation bubbles and the floating tab bar, all in [DIPDesignSystem/Components](../ui/Packages/DIPDesignSystem/Sources/DIPDesignSystem/Components), grouped by file (for example `DIPHomeComponents.swift` holds the Home header, photo event card and floating navigation). Pieces that need app types, such as media loading, stay in [ui/DIP/Features/Shared](../ui/DIP/Features/Shared). `DIPFloatingNavigation` is placed by the shell around Home and My Events, and `DIPEventCard` can be browsed in the [Foundation gallery](../ui/DIP/Features/Foundation/DIPFoundationGallery.swift); the component inventory is in [components](design/components.md).

## Where to add things

- **New screen:** a folder under `ui/DIP/Features/<Feature>/` with a `DIP<Name>Screen.swift`, wired into navigation in `ui/DIP/Features/Prototype/DIPPrototypeApp.swift`. Pass data and callbacks in; keep Firebase out of the view.
- **New data source:** declare the protocol and read models in `ui/DIP/Domain/<Area>/` (pure logic shared by tests goes in `ui/Packages/DIPCore`), write the Firebase adapter in `ui/DIP/Data/<Area>/`, build it in `ui/DIP/Support/FirebaseBootstrap.swift` and inject it from `ui/DIP/App/DIPApp.swift`. Add a mock in `DIPMockData` (or next to the adapter) so previews and tests run offline.
- **New token:** edit `ui/DesignSystem/tokens.json`, run `python3 scripts/generate-tokens.py`, and commit the regenerated `Tokens.generated.swift`.
- **New reusable component:** `ui/Packages/DIPDesignSystem/Sources/DIPDesignSystem/Components/`, built only from tokens and existing atoms; if it needs app or domain types, put it in `ui/DIP/Features/Shared/` instead. Add it to the Foundation gallery and to [components](design/components.md).
- **New backend command:** add the request and response shapes to `contracts/v1/models.schema.json` and run `python3 scripts/generate-contracts.py`, document it in [Callables](contracts/callables.md), implement it under `gcp/functions/src/modules/<feature>/` (transport, application, domain, infrastructure) and export it from that module's `index.ts`, then wire it into `gcp/functions/src/index.ts`. Update `gcp/firestore.rules` if clients read the new data.
