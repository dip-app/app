/**
 * Demo content for the "Developer Team" demo company (December 2026 to early January 2027), applied by
 * gcp/scripts/seed-demo-company.ts. Everything here is fictional: the members are synthetic demo people (no Auth
 * accounts, reserved `.example` email domain, every email and push category off), and venues are resolved through
 * Google Places at run time (only the search text is stored here, never coordinates).
 *
 * Local times are America/New_York wall clock. Cover keys are the cover picker's library keys (`catalog://cover/<key>`);
 * `pixabay-<id>` keys must already be imported through the cover picker's "Search more photos".
 */

export const TAGS = {
  games: "2GWAHmujZWqfNhOxHHKY", outdoors: "4I0wsyFpg25iE5aYpTmx", volunteering: "7EMu7h78vwM3zbqQVT47", creative: "B9wGpv9nanruWcP7DWgs",
  fitness: "EAI45AaOrCG7kx6v3nQk", cooking: "ae10iVhLWj1MSuioMgh8", bonding: "fNZiU6N4H35W77QTEfBU", energetic: "pD63vMx9SZLq96ZV5hYY",
  social: "suII4Nn4O8ktkp3uKZiK", food: "x3C71PBkKo74YmTanBSK", hype: "xGS6VfFVEaNxdRkB4w57",
} as const;
const T = TAGS;

export interface DemoMember { slug: string; name: string; department: string; jobTitle: string; interests: string[]; joined: string }

/** Synthetic demo members. uid `seed-demo-<slug>`, email `<slug>@devteam.example`. */
export const MEMBERS: DemoMember[] = [
  { slug: "maya-patel", name: "Maya Patel", department: "Engineering", jobTitle: "Frontend Engineer", interests: [T.creative, T.food, T.games], joined: "2026-09-08" },
  { slug: "jordan-kim", name: "Jordan Kim", department: "Design", jobTitle: "Product Designer", interests: [T.creative, T.outdoors, T.social], joined: "2026-09-08" },
  { slug: "luis-ortega", name: "Luis Ortega", department: "Engineering", jobTitle: "Backend Engineer", interests: [T.fitness, T.outdoors, T.energetic], joined: "2026-09-10" },
  { slug: "priya-raman", name: "Priya Raman", department: "Data", jobTitle: "Data Scientist", interests: [T.cooking, T.food, T.volunteering], joined: "2026-09-14" },
  { slug: "ethan-brooks", name: "Ethan Brooks", department: "Product", jobTitle: "Product Manager", interests: [T.games, T.social, T.hype], joined: "2026-09-15" },
  { slug: "grace-liu", name: "Grace Liu", department: "Engineering", jobTitle: "iOS Engineer", interests: [T.fitness, T.creative, T.bonding], joined: "2026-09-21" },
  { slug: "marcus-johnson", name: "Marcus Johnson", department: "People Operations", jobTitle: "People Operations Lead", interests: [T.volunteering, T.social, T.bonding], joined: "2026-09-22" },
  { slug: "sofia-rossi", name: "Sofia Rossi", department: "Design", jobTitle: "UX Researcher", interests: [T.cooking, T.creative, T.outdoors], joined: "2026-09-29" },
  { slug: "daniel-okafor", name: "Daniel Okafor", department: "Engineering", jobTitle: "Site Reliability Engineer", interests: [T.games, T.fitness, T.energetic], joined: "2026-10-05" },
  { slug: "hannah-weiss", name: "Hannah Weiss", department: "Quality", jobTitle: "QA Engineer", interests: [T.outdoors, T.fitness, T.bonding], joined: "2026-10-06" },
  { slug: "ben-carter", name: "Ben Carter", department: "Engineering", jobTitle: "Engineering Manager", interests: [T.outdoors, T.food, T.social], joined: "2026-10-12" },
  { slug: "aisha-rahman", name: "Aisha Rahman", department: "Data", jobTitle: "Analytics Engineer", interests: [T.creative, T.volunteering, T.food], joined: "2026-10-19" },
  { slug: "noah-fischer", name: "Noah Fischer", department: "Engineering", jobTitle: "Android Engineer", interests: [T.games, T.hype, T.energetic], joined: "2026-10-26" },
  { slug: "chloe-martin", name: "Chloe Martin", department: "Marketing", jobTitle: "Content Strategist", interests: [T.food, T.social, T.creative], joined: "2026-11-02" },
  { slug: "ryan-doyle", name: "Ryan Doyle", department: "Sales", jobTitle: "Account Executive", interests: [T.social, T.games, T.fitness], joined: "2026-11-09" },
  { slug: "elena-vasquez", name: "Elena Vasquez", department: "Product", jobTitle: "Technical Program Manager", interests: [T.outdoors, T.cooking, T.bonding], joined: "2026-11-02" },
];

export interface DemoChallenge {
  id: string; weekStart: string; title: string; description: string; tags: string[]; goal: number; goalUnit: string; theme: string; points: number;
}

/** One weekly theme per Monday..Sunday week. */
export const CHALLENGES: DemoChallenge[] = [
  { id: "seed-theme-fresh-air-20261130", weekStart: "2026-11-30", title: "Fresh Air Walks", theme: "outdoors", goal: 3, goalUnit: "walks", points: 75, tags: [T.outdoors, T.fitness],
    description: "Bundle up and take a short walk outside on three days this week: before work, at lunch or after dinner. Post a photo of something you noticed on the way." },
  { id: "seed-theme-soup-season-20261207", weekStart: "2026-12-07", title: "Soup Season", theme: "food", goal: 2, goalUnit: "soups", points: 50, tags: [T.food, T.cooking],
    description: "Cook or order two soups you have never tried before. Share a photo of each bowl with a one-line review. Thursday's Soup Swap Lunch counts too." },
  { id: "seed-theme-donation-drive-20261214", weekStart: "2026-12-14", title: "Donation Drive", theme: "volunteering", goal: 1, goalUnit: "drop-offs", points: 100, tags: [T.volunteering, T.bonding],
    description: "Bring warm clothes, canned food or books to a local drive or donation bin this week. Post a photo of what you dropped off." },
  { id: "seed-theme-gratitude-notes-20261221", weekStart: "2026-12-21", title: "Gratitude Notes", theme: "wellness", goal: 3, goalUnit: "notes", points: 50, tags: [T.bonding, T.social],
    description: "Write a short thank-you to a coworker, friend or neighbor on three days this week. Post a photo of one note or a line you wrote, without names." },
  { id: "seed-theme-game-night-20261228", weekStart: "2026-12-28", title: "Game Night Week", theme: "games", goal: 1, goalUnit: "game nights", points: 75, tags: [T.games, T.social],
    description: "Play a board or card game with coworkers, friends or family over the break. Post a photo of the table and who won." },
  { id: "seed-theme-step-up-20270104", weekStart: "2027-01-04", title: "Step Up Week", theme: "fitness", goal: 5, goalUnit: "active days", points: 100, tags: [T.fitness, T.energetic],
    description: "Start the year moving: take the stairs, walk a meeting or add a short loop at lunch. Log five active days and post a photo or a step count screenshot." },
];

export interface DemoEvent {
  id: string; date: string; start: string; end: string; title: string; description: string; tags: string[]; cover: string;
  venueQuery: string; costCents: number; costNote: string; capacity: number; isOutdoor: boolean;
  /** How many demo members RSVP. */
  going: number;
  /** Chat messages: [member slug, text]. Authors are made going first. */
  chat?: [string, string][];
}

export const EVENTS: DemoEvent[] = [
  { id: "seed-git-tricks-lunch-20261201", date: "2026-12-01", start: "12:00", end: "13:00", title: "Lunch and Learn: Git Tricks We Actually Use",
    description: "Short demos of the Git habits that save us the most time: cleaner commits, painless rebases and finding the change that broke the build. Each demo takes about ten minutes, then we open it up for questions over lunch.\n\nBring a laptop if you want to follow along, or just bring your appetite. Have a favorite trick? Bring it and share it in two minutes.\n\nSandwiches with vegetarian, vegan and gluten-free options are on the table. All experience levels welcome.",
    tags: [T.social, T.food], cover: "coding-laptops-group-1873854", venueQuery: "Gates Hillman Center Carnegie Mellon", costCents: 0, costNote: "Lunch provided", capacity: 30, isOutdoor: false, going: 11,
    chat: [["daniel-okafor", "I can show git bisect in five minutes if there is room on the agenda."], ["maya-patel", "Yes please! Bisect saved my week twice this month."]] },
  { id: "seed-phipps-winter-lights-20261203", date: "2026-12-03", start: "17:30", end: "19:30", title: "Winter Lights Stroll at Phipps",
    description: "Walk through the glasshouses dressed up for the holidays, then step outside into the garden light show. We meet in the lobby at 5:30 and move as one loose group, so you can linger wherever you like.\n\nDress for the cold for the outdoor part; the indoor rooms are warm. Most paths are paved and there are places to sit along the way. Hot drinks are sold on site.",
    tags: [T.outdoors, T.social], cover: "pixabay-6884734", venueQuery: "Phipps Conservatory and Botanical Gardens", costCents: 0, costNote: "Timed tickets covered by the team. Sign up by Tuesday so we can book.", capacity: 20, isOutdoor: true, going: 14,
    chat: [["jordan-kim", "Is it fine to bring my partner if there is space?"], ["marcus-johnson", "Of course. Add them in the chat by Tuesday and I will book an extra ticket."], ["sofia-rossi", "Can't wait, the orchid room is my favorite."]] },
  { id: "seed-food-bank-shift-20261205", date: "2026-12-05", start: "09:30", end: "12:00", title: "Volunteer Shift at the Food Bank",
    description: "Spend a Saturday morning sorting donations and packing boxes for families across the region. Staff walk us through everything at the start, so no experience is needed.\n\nWear closed-toe shoes and layers; the warehouse can be cool. Tasks range from sitting at a sorting table to moving boxes, so pick what suits you. Carpools leave from the office at 9:00; say in the chat if you need a ride.",
    tags: [T.volunteering, T.bonding], cover: "x-volunteer-hands-6772196", venueQuery: "Greater Pittsburgh Community Food Bank", costCents: 0, costNote: "Free", capacity: 15, isOutdoor: false, going: 9,
    chat: [["priya-raman", "I have room for three in my car, leaving the office at 9."], ["aisha-rahman", "I would love a seat, thanks Priya!"]] },
  { id: "seed-ppg-skate-20261208", date: "2026-12-08", start: "17:30", end: "19:00", title: "After-Work Skate at PPG Place",
    description: "Lace up for an evening on the rink around the big holiday tree downtown. Skate laps, take it slow along the wall, or cheer from the side with a warm drink.\n\nFirst time on skates? You will not be the only one, and a few of us are happy to lend an arm. Bring gloves and a warm hat.",
    tags: [T.fitness, T.outdoors, T.social], cover: "pixabay-3984941", venueQuery: "The Rink at PPG Place", costCents: 0, costNote: "Admission and skate rental covered", capacity: 25, isOutdoor: true, going: 12,
    chat: [["noah-fischer", "Haven't skated since I was ten. Wish me luck."], ["hannah-weiss", "I'll hold the wall with you."]] },
  { id: "seed-chair-yoga-20261209", date: "2026-12-09", start: "12:15", end: "12:45", title: "Desk-Break Chair Yoga",
    description: "Thirty minutes of gentle stretching you can do in work clothes, mostly seated. We loosen up shoulders, necks and wrists after a long morning at the keyboard.\n\nNo mat or experience needed. Every move has an easier option, and you can stay seated the whole time.",
    tags: [T.fitness, T.bonding], cover: "stretching-class-mats-2568410", venueQuery: "Jared L. Cohon University Center", costCents: 0, costNote: "", capacity: 20, isOutdoor: false, going: 7 },
  { id: "seed-soup-swap-20261210", date: "2026-12-10", start: "12:00", end: "13:00", title: "Soup Swap Lunch",
    description: "Bring a pot of your favorite soup and try everyone else's. Slow cooker classics, store-bought favorites and family recipes are all fair game.\n\nLabel your pot with the main ingredients so everyone can pick with confidence; we keep a spot on the table for vegetarian and vegan options. Not cooking? Come anyway: bread and crackers are on the team.",
    tags: [T.food, T.cooking, T.social], cover: "pixabay-1429793", venueQuery: "Jared L. Cohon University Center", costCents: 0, costNote: "Bring a soup to share, or just a bowl and spoon", capacity: 30, isOutdoor: false, going: 13,
    chat: [["elena-vasquez", "Bringing a big pot of red lentil soup, vegan."], ["ben-carter", "Chicken tortilla soup over here. I will bring chips too."], ["chloe-martin", "I'm not cooking but I'll bring bowls and spoons for everyone."]] },
  { id: "seed-arcade-night-20261211", date: "2026-12-11", start: "18:00", end: "20:30", title: "Arcade Night on Carson Street",
    description: "Pinball, retro cabinets and two-player classics for a Friday night. Grab a game card, find a rival and see who lands on the high-score board.\n\nPizza arrives around 6:30 with vegetarian and gluten-free options. Come for one game or stay for all of it.",
    tags: [T.games, T.social, T.hype], cover: "video-games-arcade-1967833", venueQuery: "Victory Pointe Arcade Pittsburgh", costCents: 0, costNote: "Game cards and pizza covered by the team", capacity: 20, isOutdoor: false, going: 15,
    chat: [["ethan-brooks", "Pinball tournament, loser buys cocoa?"], ["daniel-okafor", "You're on."]] },
  { id: "seed-glass-ornament-20261215", date: "2026-12-15", start: "18:00", end: "20:00", title: "Make a Glass Ornament",
    description: "Work alongside a glass artist to shape your own ornament from hot glass: pick the colors, help turn the pipe and watch it take shape. Everyone gets a hands-on turn while the rest of the group watches the studio at work.\n\nWear cotton clothes and closed-toe shoes. The studio limits the group size, so sign up early if you want a spot. Ornaments cool overnight and are ready to pick up a few days later.",
    tags: [T.creative, T.bonding], cover: "pixabay-7594052", venueQuery: "Pittsburgh Glass Center", costCents: 2500, costNote: "$25 per person; the team covers the rest", capacity: 10, isOutdoor: false, going: 8 },
  { id: "seed-holiday-market-20261217", date: "2026-12-17", start: "17:00", end: "19:00", title: "Holiday Market Meetup",
    description: "Wander the holiday market downtown after work: local makers, food stalls and plenty of lights. We meet in the middle of the square at 5:00, grab a warm drink together, then shop at your own pace.\n\nDress warm. Cider and cocoa are both on offer, so there is something for everyone.",
    tags: [T.social, T.food, T.outdoors], cover: "pixabay-1864241", venueQuery: "Market Square Pittsburgh", costCents: 0, costNote: "Cocoa is on the team. Bring a card for vendors.", capacity: 30, isOutdoor: true, going: 10 },
  { id: "seed-childrens-museum-20261219", date: "2026-12-19", start: "10:00", end: "12:30", title: "Family Morning at the Children's Museum",
    description: "Bring the kids, nieces, nephews or just your own curiosity for a morning of hands-on play: building, art projects and water play. We gather at the entrance at 10:00 and regroup for snacks around 11:30.\n\nStrollers are welcome, and there are quiet corners if anyone needs a break. Grown-ups without kids are welcome too.",
    tags: [T.bonding, T.creative], cover: "x-lego-bricks-674828", venueQuery: "Children's Museum of Pittsburgh", costCents: 0, costNote: "Admission covered for you and your family", capacity: 40, isOutdoor: false, going: 6 },
  { id: "seed-sweater-potluck-20261221", date: "2026-12-21", start: "12:00", end: "13:30", title: "Cozy Sweater Potluck",
    description: "Wear your coziest or most ridiculous sweater and bring a dish to share for our last big lunch before the break. We vote on the best sweater, with a small prize for the winner.\n\nLabel your dish with the main ingredients and any allergens. No sweater or no time to cook? Come anyway; there is always plenty.",
    tags: [T.food, T.social, T.bonding], cover: "potluck-table-1926946", venueQuery: "Jared L. Cohon University Center", costCents: 0, costNote: "Bring a dish to share if you can", capacity: 40, isOutdoor: false, going: 12,
    chat: [["maya-patel", "Fair warning: my sweater lights up."], ["grace-liu", "The bar has been set."]] },
  { id: "seed-cookie-swap-20261222", date: "2026-12-22", start: "15:00", end: "16:00", title: "Cookie Swap and Cocoa",
    description: "Bring a dozen cookies and leave with a mixed box to take home. A hot cocoa bar with oat milk and toppings turns it into a proper afternoon break.\n\nPut a card next to your plate with the cookie name and any nuts, gluten or dairy, so everyone can choose safely. Not a baker? Store-bought counts.",
    tags: [T.food, T.cooking, T.social], cover: "baking-cookies-6881348", venueQuery: "Gates Hillman Center Carnegie Mellon", costCents: 0, costNote: "Bring a dozen cookies, homemade or store-bought", capacity: 30, isOutdoor: false, going: 9 },
  { id: "seed-schenley-winter-walk-20261229", date: "2026-12-29", start: "12:00", end: "13:00", title: "Winter Walk in Schenley Park",
    description: "Shake off the holiday slowdown with an easy loop through the park, about 3 km on wide paths with a few gentle hills. We start and finish at the visitor center.\n\nWear warm layers and shoes with good grip in case of ice. Walk at your own pace; there is a shorter loop if you want to head back early.",
    tags: [T.outdoors, T.fitness], cover: "pixabay-5838677", venueQuery: "Schenley Park Visitor Center", costCents: 0, costNote: "", capacity: 25, isOutdoor: true, going: 5 },
  { id: "seed-bowling-20261230", date: "2026-12-30", start: "18:00", end: "20:00", title: "Bowling at Arsenal Bowl",
    description: "Two games of bowling to close out the year. We mix the teams so you get to bowl with people you do not usually work with.\n\nBumpers are there for anyone who wants them, and a ball ramp is available on request. Food and drinks are on your own, with plenty of non-alcoholic options.",
    tags: [T.games, T.social], cover: "pixabay-237905", venueQuery: "Arsenal Bowl Lawrenceville", costCents: 0, costNote: "Lanes and shoe rental covered", capacity: 24, isOutdoor: false, going: 8 },
  { id: "seed-goals-lunch-learn-20270105", date: "2027-01-05", start: "12:00", end: "13:00", title: "Lunch and Learn: Goals That Stick",
    description: "A practical half hour on setting goals you will actually keep, at work or at home: pick one, make it small and plan the first week. Then pair up and swap plans with someone from another team.\n\nNo prep needed. Lunch includes vegetarian, vegan and gluten-free options.",
    tags: [T.social, T.food], cover: "workshop-whiteboard-10171012", venueQuery: "Gates Hillman Center Carnegie Mellon", costCents: 0, costNote: "Lunch provided", capacity: 30, isOutdoor: false, going: 6 },
  { id: "seed-bouldering-intro-20270107", date: "2027-01-07", start: "17:30", end: "19:30", title: "Intro to Bouldering",
    description: "Try climbing on short walls with thick mats below, no ropes or harness needed. Gym staff start us off with a short safety intro, then everyone picks routes at their own level.\n\nWear clothes you can stretch in. Beginners are very welcome: the easiest routes feel like climbing a ladder, and resting on the mats is part of the plan.",
    tags: [T.fitness, T.energetic, T.social], cover: "pixabay-3297942", venueQuery: "ASCEND Pittsburgh South Side climbing gym", costCents: 0, costNote: "Day pass, shoes and a short intro lesson covered", capacity: 16, isOutdoor: false, going: 7 },
  { id: "seed-jazz-night-20270108", date: "2027-01-08", start: "18:30", end: "20:30", title: "Live Jazz After Work",
    description: "End the first full week of the year with a live jazz set downtown. We reserve a few tables near the stage for good listening and easy conversation.\n\nThe menu has small plates and plenty of zero-proof drinks. Come for the first set or stay for both.",
    tags: [T.social, T.bonding], cover: "pixabay-3202707", venueQuery: "Con Alma jazz Pittsburgh", costCents: 0, costNote: "Cover charge covered; food and drinks on your own", capacity: 16, isOutdoor: false, going: 4 },
  { id: "seed-frick-winter-hike-20270109", date: "2027-01-09", start: "10:00", end: "12:00", title: "Winter Hike in Frick Park",
    description: "A relaxed 5 km hike on wooded trails, starting and ending at the environmental center. Families, partners and dogs on a leash are welcome.\n\nWear boots or shoes with good grip and dress in layers. We go at the pace of the group and finish with a hot drink. A shorter 2 km loop is available.",
    tags: [T.outdoors, T.fitness, T.bonding], cover: "pixabay-3143164", venueQuery: "Frick Environmental Center", costCents: 0, costNote: "", capacity: 25, isOutdoor: true, going: 5 },
];

export interface PastEventActivity {
  eventId: string;
  /** Demo members who RSVP (through setRsvp with the clock two days before the event) and are checked in. */
  going: number;
  /** Members who RSVP'd but did not show (not checked in). */
  noShows?: number;
  /** Album photos: [uploader slug, Pixabay id, caption]. Uploaders are made going first. */
  photos?: [string, number, string][];
  /** Comments on the album: [photo index, author slug, text, minutes after the event ended]. */
  comments?: [number, string, string, number][];
  /** Chat messages: [author slug, text, minutes relative to the event start]. */
  chat?: [string, string, number][];
}

/** Activity on existing past events of the company (they keep their documents; RSVPs and counts go through product code). */
export const PAST: PastEventActivity[] = [
  { eventId: "seed-trivia-night", going: 8, noShows: 1,
    photos: [["ethan-brooks", 2557396, "Team Null Pointer deep in the music round"], ["chloe-martin", 2557399, "Answer sheets were a group effort"]],
    comments: [[0, "noah-fischer", "We were robbed on the last question.", 40], [0, "ryan-doyle", "Next month we take the title back.", 95], [1, "maya-patel", "Best handwriting award goes to Chloe.", 130]],
    chat: [["ethan-brooks", "Saving a table near the front, look for the orange scarf.", -30], ["ryan-doyle", "Running ten minutes late, start without me!", -5]] },
  { eventId: "xaSdt5wsxvLbaWYKP4Jc", going: 10,
    photos: [["priya-raman", 9132662, "Salad station, before the chaos"], ["sofia-rossi", 6398772, "Knife skills, slowly improving"], ["elena-vasquez", 1207952, ""], ["priya-raman", 4521912, "Tomatoes for the sauce"], ["aisha-rahman", 657352, "The soup that fed twelve people"]],
    comments: [[0, "elena-vasquez", "Can we do this every month?", 25], [4, "ben-carter", "Still thinking about this soup.", 200], [1, "jordan-kim", "Look at those even cuts!", 60], [4, "priya-raman", "Recipe is in the chat for anyone who asked.", 210]],
    chat: [["sofia-rossi", "Do we need to bring aprons?", -1500], ["priya-raman", "Aprons are provided, just bring your appetite.", -1480]] },
  { eventId: "0jnkq1J_--FNV3j2BOFF", going: 7, noShows: 1,
    photos: [["hannah-weiss", 10399020, "Morning light on the trail"], ["luis-ortega", 3755342, "Back of the pack, best views"], ["jordan-kim", 5726987, ""], ["hannah-weiss", 1932611, "The boardwalk section"]],
    comments: [[1, "ben-carter", "Worth the early alarm.", 80], [0, "elena-vasquez", "This one should be a poster.", 150]],
    chat: [["luis-ortega", "Meeting at the main entrance at 9, right?", -720], ["hannah-weiss", "Yes, I'll be by the gate with coffee.", -700]] },
  { eventId: "seed-pottery-wheel", going: 7,
    photos: [["grace-liu", 1139047, "First bowl that did not collapse"], ["maya-patel", 4682257, ""], ["aisha-rahman", 8026824, "Trimming takes patience"], ["grace-liu", 2784562, "Centering is harder than it looks"], ["sofia-rossi", 10258355, "Instructor making it look easy"]],
    comments: [[0, "jordan-kim", "Grace, this is genuinely good.", 45], [3, "maya-patel", "My clay went everywhere except the middle.", 70], [2, "chloe-martin", "Signing up for the next one.", 300]] },
  { eventId: "LTC62x7Dy4BjFcHrxQWg", going: 10, noShows: 1,
    photos: [["noah-fischer", 1743645, "The meeple pile"], ["daniel-okafor", 7634718, "Dice did not love me tonight"], ["ethan-brooks", 705061, "Fuel"], ["maya-patel", 1744790, ""], ["ryan-doyle", 2000614, "Second round of pizza arrived just in time"], ["noah-fischer", 2457888, "Quick game while the pizza cooled"]],
    comments: [[1, "ethan-brooks", "Daniel rolled ones all night, it was beautiful.", 30], [2, "chloe-martin", "The mushroom one disappeared first.", 60], [0, "marcus-johnson", "We need a bigger table next time.", 120]],
    chat: [["daniel-okafor", "Bringing Codenames and Ticket to Ride.", -300], ["noah-fischer", "I'll bring Azul!", -290]] },
  { eventId: "nnr6IYT0trM5duQM6030", going: 12, noShows: 2 },
  { eventId: "HGZedZylSA8ZR5ft7PiW", going: 6 },
  { eventId: "epNVyoczLziCgJ1feJEv", going: 4 },
];

export interface ChallengeActivity {
  challengeId: string;
  /** When the submissions happen, local date and time; spread over the window. */
  entries: { slug: string; at: string; progress: number; caption: string; photo?: number; approve: boolean }[];
}

export const CHALLENGE_ACTIVITY: ChallengeActivity[] = [
  { challengeId: "weekly-fitness-20261109", entries: [
    { slug: "luis-ortega", at: "2026-11-10 07:40", progress: 2, caption: "Two early runs along the river before standup", photo: 4782721, approve: true },
    { slug: "grace-liu", at: "2026-11-11 18:20", progress: 2, caption: "Spin class Monday, yoga at home Wednesday", photo: 2605348, approve: true },
    { slug: "hannah-weiss", at: "2026-11-12 12:30", progress: 2, caption: "Took the stairs all week and did a weekend hike", photo: 2590524, approve: true },
    { slug: "daniel-okafor", at: "2026-11-13 19:05", progress: 2, caption: "Gym twice, legs are not speaking to me", photo: 2465478, approve: true },
    { slug: "ben-carter", at: "2026-11-14 10:15", progress: 2, caption: "Long walk with the dog both days of the weekend", approve: true },
    { slug: "maya-patel", at: "2026-11-15 16:00", progress: 1, caption: "One climbing session so far, counting it", approve: false },
  ] },
  { challengeId: "weekly-fitness-20261116", entries: [
    { slug: "luis-ortega", at: "2026-11-17 07:30", progress: 3, caption: "Three runs, one in the rain", photo: 2558673, approve: true },
    { slug: "priya-raman", at: "2026-11-18 20:10", progress: 3, caption: "Yoga three evenings this week", photo: 6676903, approve: true },
    { slug: "noah-fischer", at: "2026-11-19 12:45", progress: 3, caption: "Lunchtime walks with the Android crew", approve: true },
    { slug: "elena-vasquez", at: "2026-11-20 18:00", progress: 3, caption: "Swim, spin and a long bike ride", approve: true },
    { slug: "hannah-weiss", at: "2026-11-21 11:30", progress: 3, caption: "Sunrise hike counts, right?", photo: 2635038, approve: true },
    { slug: "ryan-doyle", at: "2026-11-21 15:20", progress: 2, caption: "Two gym sessions, third one is tomorrow", approve: false },
    { slug: "aisha-rahman", at: "2026-11-22 17:45", progress: 3, caption: "Dance class with my sister plus two walks", approve: false },
  ] },
  { challengeId: "seed-theme-fresh-air-20261130", entries: [
    { slug: "jordan-kim", at: "2026-11-30 07:55", progress: 1, caption: "Frosty walk to the bus stop the long way", photo: 1075770, approve: true },
    { slug: "ben-carter", at: "2026-11-30 08:40", progress: 1, caption: "Lamp posts still on at 7am", photo: 2164665, approve: false },
    { slug: "marcus-johnson", at: "2026-11-30 09:20", progress: 1, caption: "Sunrise over the park before work", photo: 1426551, approve: false },
  ] },
];
