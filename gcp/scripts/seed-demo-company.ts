#!/usr/bin/env -S node --import tsx
/**
 * Seeds a demo company with upcoming events, weekly themes, synthetic demo members and their activity, through the same
 * application code the callables run (createEventV1, createChallengeV1, setRsvpV1, recordAttendanceV1,
 * finalizeEventPhotoV1, submitChallengeV1, approveChallengeV1). Content: gcp/scripts/demo-content/*.ts.
 * Conventions: docs/ops/seed-data.md. DRY-RUN BY DEFAULT.
 *
 *   node --import tsx gcp/scripts/seed-demo-company.ts --project <ID> --company <ID> --as <adminUid> [--apply]
 *        [--manifest <file.json>] [--only members,challenges,events,rsvps,past,submissions]
 *   node --import tsx gcp/scripts/seed-demo-company.ts --project <ID> --undo <manifest.json> [--apply]
 *
 * --as names an existing admin of the company; commands run as that admin (it becomes createdBy and the audit actor),
 * and its membership is re-checked by the application code. Members' own actions (RSVPs, photos, submissions) run as
 * the synthetic demo members. Demo members get `seed-demo-` uids and `.example` emails, no Auth account, and a
 * notification settings document with every push and email category off (written before the member document, so the
 * welcome email trigger skips them at send time).
 *
 * Triggers this fires: onRsvpChanged and calendarInviteOnRsvp (RSVPs), onPhotoAddedPush, onPhotoCommentCreated and
 * onPhotoCommentPush (album), onEventMessageCreated (chat), onUserInterestsWritten and welcomeEmailOnMemberCreated
 * (members, skipped at send), and the Monday weekly theme push/email for each new theme. Real members receive the same
 * notifications they would if the demo members were real (owner decision for the demo company).
 *
 * Venues are resolved through Google Places (Places API New, ADC token, billed to --project). Album and evidence photos
 * are Pixabay photos fetched by id with PIXABAY_KEY (read it from Secret Manager into the environment; never logged).
 * Requires Application Default Credentials with Firestore, Storage and Places access.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
// firebase-admin comes from the Functions workspace (same instance the imported application code uses).
const requireFromFunctions = createRequire(new URL("../functions/package.json", import.meta.url));
const { applicationDefault, initializeApp } = requireFromFunctions("firebase-admin/app") as typeof import("firebase-admin/app");
const { FieldValue, getFirestore, Timestamp } = requireFromFunctions("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
const { getStorage } = requireFromFunctions("firebase-admin/storage") as typeof import("firebase-admin/storage");
type Timestamp = import("firebase-admin/firestore").Timestamp;
import { CHANNEL_CATEGORIES } from "../functions/src/modules/notifications/domain/categories";
import { createEvent } from "../functions/src/modules/organizer/application/organizerCommands";
import { FirestoreOrganizerStore } from "../functions/src/modules/organizer/infrastructure/firestoreOrganizerStore";
import { createChallenge } from "../functions/src/modules/challenges/application/challengeCommands";
import { FirestoreChallengeStore } from "../functions/src/modules/challenges/infrastructure/firestoreChallengeStore";
import { setRsvp } from "../functions/src/modules/participation/application/setRsvp";
import { FirestoreParticipationStore } from "../functions/src/modules/participation/infrastructure/firestoreParticipationStore";
import { finalizeEventPhoto } from "../functions/src/modules/photos/application/finalizeEventPhoto";
import { FirestorePhotoStore, StoragePhotoObjects } from "../functions/src/modules/photos/infrastructure/firebasePhotoAdapters";
import { photoDocumentId, photoStoragePath } from "../functions/src/modules/photos/domain/photoPolicy";
import { approveChallenge, submitChallenge } from "../functions/src/modules/submissions/application/submissionCommands";
import { FirestoreSubmissionStore } from "../functions/src/modules/submissions/infrastructure/firestoreSubmissionStore";
import { evidencePath } from "../functions/src/modules/submissions/domain/submissionPolicy";
import { recordAttendance } from "../functions/src/modules/admin/application/attendees";
import { FirestoreAdminStore } from "../functions/src/modules/admin/infrastructure/firestoreAdminStore";
import { emailHash } from "../functions/src/modules/admin/domain/employee";
import { dynamicCoverCatalog } from "../functions/src/modules/covers/transport/liveWiring";
import { GooglePlaces } from "../functions/src/modules/places/infrastructure/googlePlaces";
import { CHALLENGES, CHALLENGE_ACTIVITY, EVENTS, MEMBERS, PAST, type DemoMember } from "./demo-content/developer-team-winter-2026";

const ZONE = "America/New_York";
const PHASES = ["members", "challenges", "events", "rsvps", "past", "submissions"] as const;
type Phase = (typeof PHASES)[number];

interface Args { project: string; company?: string; as?: string; apply: boolean; manifest?: string; undo?: string; only: Phase[] }

function parseArgs(argv: string[]): Args {
  const out: Args = { project: "", apply: false, only: [...PHASES] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => { const v = argv[++i]; if (!v || v.startsWith("--")) throw new Error(`${arg} needs a value`); return v; };
    if (arg === "--apply") out.apply = true;
    else if (arg === "--project") out.project = value();
    else if (arg === "--company") out.company = value();
    else if (arg === "--as") out.as = value();
    else if (arg === "--manifest") out.manifest = value();
    else if (arg === "--undo") out.undo = value();
    else if (arg === "--only") out.only = value().split(",").map((p) => { if (!(PHASES as readonly string[]).includes(p)) throw new Error(`unknown phase ${p}`); return p as Phase; });
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!out.project) throw new Error("--project is required");
  if (!out.undo && (!out.company || !out.as)) throw new Error("--company and --as are required");
  return out;
}

/** UTC instant of a New York wall-clock time. */
export function nyInstant(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms;
  };
  let instant = guess - offset(guess);
  instant = guess - offset(instant);
  return new Date(instant);
}

/** Deterministic request id (UUID-shaped) so a rerun replays the receipt instead of creating twice. */
export function requestId(companyId: string, key: string): string {
  const h = createHash("sha256").update(`demo-seed:${companyId}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Stable pseudo-random pick of n members for a key (deterministic across reruns). */
export function pickMembers(key: string, n: number, pool: readonly DemoMember[], required: readonly string[] = []): DemoMember[] {
  const ranked = [...pool].sort((a, b) => createHash("sha1").update(key + a.slug).digest("hex").localeCompare(createHash("sha1").update(key + b.slug).digest("hex")));
  const chosen = pool.filter((m) => required.includes(m.slug));
  for (const m of ranked) { if (chosen.length >= Math.max(n, chosen.length)) break; if (!chosen.includes(m)) chosen.push(m); }
  return chosen;
}

const uidOf = (slug: string) => `seed-demo-${slug}`;
const emailOf = (slug: string) => `${slug}@devteam.example`;
const memberCaller = (slug: string) => ({ uid: uidOf(slug), emailVerified: true, signInProvider: "google.com" });

interface Manifest {
  project: string; companyId: string; actingAdmin: string; script: string; startedAt: string;
  created: string[]; storage: string[]; rsvps: { path: string; eventId: string; existingEvent: boolean }[];
  points: { uid: string; amount: number; ledger: string }[]; notes: string[];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(`${args.apply ? "APPLY" : "DRY-RUN"} against LIVE project ${args.project}`);
  const app = initializeApp({ projectId: args.project, storageBucket: `${args.project}.firebasestorage.app` });
  const db = getFirestore(app);
  const storage = getStorage(app);
  if (args.undo) return undo(db, storage, args);

  const C = args.company!;
  const admin = { uid: args.as!, emailVerified: true, signInProvider: "google.com" };
  const manifestPath = args.manifest ?? `seed-manifests/seed-demo-company-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const manifest: Manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {
    project: args.project, companyId: C, actingAdmin: admin.uid, script: "gcp/scripts/seed-demo-company.ts", startedAt: new Date().toISOString(),
    created: [], storage: [], rsvps: [], points: [], notes: [],
  };
  const save = () => { if (args.apply) writeFileSync(manifestPath, JSON.stringify(manifest, null, 1)); };
  const record = (path: string) => { if (!manifest.created.includes(path)) manifest.created.push(path); };
  const company = await db.doc(`companies/${C}`).get();
  if (!company.exists) throw new Error("company missing");
  const adminDoc = await db.doc(`users/${admin.uid}`).get();
  if (adminDoc.get("companyId") !== C || adminDoc.get("role") !== "admin") throw new Error("--as must be an admin of --company");
  console.log(`company "${company.get("name")}" (${C}), acting admin ${adminDoc.get("displayName")}; manifest ${manifestPath}`);

  const phase = (p: Phase) => args.only.includes(p);
  const pixabayKey = process.env.PIXABAY_KEY ?? "";
  const photoBytes = async (id: number): Promise<Buffer> => {
    const url = new URL("https://pixabay.com/api/");
    url.searchParams.set("key", pixabayKey); url.searchParams.set("id", String(id));
    const hit = (await (await fetch(url)).json()).hits?.[0];
    if (!hit?.largeImageURL) throw new Error(`pixabay ${id} not found`);
    const res = await fetch(hit.largeImageURL);
    if (!res.ok) throw new Error(`pixabay ${id} download ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  };
  const upload = async (path: string, id: number) => {
    const file = storage.bucket().file(path);
    if ((await file.exists())[0]) return;
    await file.save(await photoBytes(id), { contentType: "image/jpeg", resumable: false, metadata: { cacheControl: "private, max-age=3600" } });
    manifest.storage.push(path);
  };

  // 1. Demo members.
  if (phase("members")) {
    const offAll = (channel: "push" | "email") => Object.fromEntries(CHANNEL_CATEGORIES[channel].map((c) => [c, false]));
    for (const [i, m] of MEMBERS.entries()) {
      const uid = uidOf(m.slug);
      const user = db.doc(`users/${uid}`);
      if ((await user.get()).exists) { console.log(`exists    member ${m.name}`); continue; }
      console.log(`create    member ${m.name} <${emailOf(m.slug)}> ${m.department} / ${m.jobTitle}`);
      if (!args.apply) continue;
      const joined = Timestamp.fromDate(nyInstant(m.joined, "10:00"));
      const settings = db.doc(`users/${uid}/settings/notifications`);
      await settings.create({ contractVersion: 1, push: offAll("push"), email: offAll("email"), updatedAt: FieldValue.serverTimestamp() });
      record(settings.path);
      await user.create({
        companyId: C, displayName: m.name, email: emailOf(m.slug), photoURL: "", avatarId: `avatar-0${(i % 8) + 1}`, department: m.department,
        jobTitle: m.jobTitle, city: "Pittsburgh", role: "member", interestTagIds: m.interests, travelRadiusMiles: 20, availability: [], friendIds: [],
        favoritePhotoIds: [], pointsBalance: 0, createdAt: joined, workLocation: "", teamIds: [], status: "active", locale: "en",
      });
      record(user.path);
      const roster = db.doc(`companies/${C}/roster/${emailHash(emailOf(m.slug))}`);
      await roster.create({
        companyId: C, email: emailOf(m.slug), displayName: m.name, role: "member", teamIds: [], workLocation: "", department: m.department,
        jobTitle: m.jobTitle, status: "claimed", memberStatus: "active", source: "signup", claimedBy: uid, claimedAt: joined, revision: 1,
        createdAt: joined, updatedAt: joined,
      });
      record(roster.path);
    }
    save();
  }

  // 2. Weekly themes (createChallengeV1 code path).
  if (phase("challenges")) {
    const store = new FirestoreChallengeStore(db);
    for (const c of CHALLENGES) {
      const [y, mo, d] = c.weekStart.split("-").map(Number);
      const endDay = new Date(Date.UTC(y, mo - 1, d + 7)).toISOString().slice(0, 10);
      const start = nyInstant(c.weekStart, "00:00");
      const end = new Date(nyInstant(endDay, "00:00").getTime() - 1000);
      const exists = (await db.doc(`companies/${C}/challenges/${c.id}`).get()).exists;
      console.log(`${exists ? "exists " : "create "}   theme ${c.weekStart} "${c.title}" goal ${c.goal} ${c.goalUnit}, +${c.points} pts`);
      if (!args.apply || exists) continue;
      await createChallenge(store, admin, {
        contractVersion: 1, companyId: C, requestId: requestId(C, c.id), draft: {
          title: c.title, description: c.description, tagIds: c.tags, type: "weekly", goal: c.goal, goalUnit: c.goalUnit,
          coverImageURL: `catalog://theme/${c.theme}`, startDate: start.toISOString().replace(".000Z", "Z"), endDate: end.toISOString().replace(".000Z", "Z"), pointsReward: c.points,
        },
      }, { challengeId: () => c.id });
      record(`companies/${C}/challenges/${c.id}`);
      record(`companies/${C}/commandReceipts/${admin.uid}_${requestId(C, c.id)}`);
      record(`companies/${C}/auditLog/challenge_create_${admin.uid}_${requestId(C, c.id)}`);
    }
    save();
  }

  // 3. Upcoming events (createEventV1 code path) with venues resolved through Places.
  if (phase("events")) {
    const store = new FirestoreOrganizerStore(db);
    const credential = applicationDefault();
    const places = new GooglePlaces({ projectId: args.project, tokens: { getToken: async () => (await credential.getAccessToken()).access_token } });
    const bias = { latitude: company.get("officeLatitude") ?? 40.4406, longitude: company.get("officeLongitude") ?? -79.9959, radiusMeters: 30_000 };
    const venues = new Map<string, Record<string, unknown>>();
    for (const e of EVENTS) {
      const exists = (await db.doc(`companies/${C}/events/${e.id}`).get()).exists;
      if (exists) { console.log(`exists    event ${e.date} ${e.title}`); continue; }
      let venue = venues.get(e.venueQuery);
      if (!venue) {
        const [placeId] = await places.searchTextIds(e.venueQuery, bias);
        const place = placeId ? await places.details(placeId, { tier: "pro" }) : null;
        if (!place?.name) throw new Error(`venue not found: ${e.venueQuery}`);
        venue = { name: place.name, address: place.address || place.name, locality: place.locality || "Pittsburgh", latitude: place.latitude, longitude: place.longitude, placeId: place.placeId };
        venues.set(e.venueQuery, venue);
      }
      const startTime = nyInstant(e.date, e.start), endTime = nyInstant(e.date, e.end);
      console.log(`create    event ${e.date} ${e.start}-${e.end} "${e.title}" @ ${venue.name}, cap ${e.capacity}, ${e.cover}`);
      if (!args.apply) continue;
      const rid = requestId(C, e.id);
      await createEvent(store, admin, {
        contractVersion: 1, companyId: C, requestId: rid, event: {
          title: e.title, description: e.description, tagIds: e.tags, coverImageURL: `catalog://cover/${e.cover}`,
          startTime: startTime.toISOString().replace(".000Z", "Z"), endTime: endTime.toISOString().replace(".000Z", "Z"), venue,
          costCents: e.costCents, costNote: e.costNote, capacity: e.capacity, isOutdoor: e.isOutdoor,
        },
      }, { eventId: () => e.id }, undefined, dynamicCoverCatalog());
      for (const p of [`companies/${C}/events/${e.id}`, `eventShares/${e.id}`, `companies/${C}/commandReceipts/${admin.uid}_${rid}`, `companies/${C}/auditLog/event_create_${admin.uid}_${rid}`]) record(p);
    }
    save();
  }

  const participation = new FirestoreParticipationStore(db);
  const rsvp = async (eventId: string, slug: string, now: Date, existingEvent: boolean) => {
    const path = `companies/${C}/events/${eventId}/rsvps/${uidOf(slug)}`;
    if ((await db.doc(path).get()).exists) return false;
    await setRsvp(participation, memberCaller(slug), { contractVersion: 1, companyId: C, eventId, status: "going" }, () => now);
    manifest.rsvps.push({ path, eventId, existingEvent });
    return true;
  };
  const message = async (eventId: string, slug: string, text: string, at: Date) => {
    const m = MEMBERS.find((x) => x.slug === slug)!;
    const user = (await db.doc(`users/${uidOf(slug)}`).get()).data()!;
    const id = `seed-${createHash("sha1").update(`${eventId}:${slug}:${text}`).digest("hex").slice(0, 20)}`;
    const ref = db.doc(`companies/${C}/events/${eventId}/messages/${id}`);
    if ((await ref.get()).exists) return;
    // Same fields the rules accept from a going member's client.
    await ref.create({ companyId: C, eventId, authorId: uidOf(slug), authorName: m.name, authorAvatarId: user.avatarId, text, createdAt: Timestamp.fromDate(at) });
    record(ref.path);
  };

  // 4. RSVPs and chat on the upcoming events (setRsvpV1 code path, real clock).
  if (phase("rsvps")) {
    const pool = MEMBERS;
    for (const e of EVENTS) {
      const authors = (e.chat ?? []).map(([slug]) => slug);
      const chosen = pickMembers(e.id, Math.min(e.going, e.capacity), pool, authors);
      console.log(`rsvp      ${e.title}: ${chosen.length} going${e.chat ? `, ${e.chat.length} chat messages` : ""}`);
      if (!args.apply) continue;
      for (const m of chosen) await rsvp(e.id, m.slug, new Date(), false);
      let t = Date.now() - (e.chat?.length ?? 0) * 7 * 60_000;
      for (const [slug, text] of e.chat ?? []) { await message(e.id, slug, text, new Date(t)); t += 7 * 60_000; }
      save();
    }
  }

  // 5. Past events: RSVPs before the event, check-ins (recordAttendanceV1), album photos (finalizeEventPhotoV1), comments, chat.
  if (phase("past")) {
    const adminStore = new FirestoreAdminStore(db);
    const photoStore = new FirestorePhotoStore(db);
    const objects = new StoragePhotoObjects(storage);
    const adminDeps = {
      store: adminStore, now: () => new Date(), newId: () => createHash("sha1").update(String(Math.random())).digest("hex").slice(0, 20),
      objects: { remove: async () => false, readURL: async () => null } as never, sessions: { revoke: async () => undefined },
    };
    for (const p of PAST) {
      const snap = await db.doc(`companies/${C}/events/${p.eventId}`).get();
      if (!snap.exists) { console.log(`MISSING   past event ${p.eventId}`); continue; }
      const ev = snap.data()!;
      const start = (ev.startTime as Timestamp).toDate(), end = (ev.endTime as Timestamp).toDate();
      const room = (ev.capacity as number) - (ev.attendeeCount as number);
      const required = [...new Set([...(p.photos ?? []).map((x) => x[0]), ...(p.comments ?? []).map((x) => x[1]), ...(p.chat ?? []).map((x) => x[0])])];
      const chosen = pickMembers(p.eventId, Math.min(p.going + (p.noShows ?? 0), room), MEMBERS, required);
      const noShows = new Set(chosen.filter((m) => !required.includes(m.slug)).slice(0, p.noShows ?? 0).map((m) => m.slug));
      console.log(`past      ${ev.title} (${start.toISOString().slice(0, 10)}): +${chosen.length} going, ${chosen.length - noShows.size} checked in, ${(p.photos ?? []).length} photos, ${(p.comments ?? []).length} comments, ${(p.chat ?? []).length} chat`);
      if (!args.apply) continue;
      for (const [i, m] of chosen.entries()) await rsvp(p.eventId, m.slug, new Date(start.getTime() - (2 * 86_400_000) + i * 3_600_000), true);
      for (const m of chosen) {
        if (noShows.has(m.slug)) continue;
        const before = (await db.doc(`users/${uidOf(m.slug)}`).get()).get("pointsBalance") as number;
        const res = await recordAttendance(adminDeps as never, admin, { contractVersion: 1, companyId: C, eventId: p.eventId, userId: uidOf(m.slug), checkedIn: true });
        if (res.pointsAwarded > 0) manifest.points.push({ uid: uidOf(m.slug), amount: res.pointsAwarded, ledger: `companies/${C}/pointTransactions/attendance_${p.eventId}_${uidOf(m.slug)}` });
        void before;
      }
      for (const [slug, text, minutes] of p.chat ?? []) await message(p.eventId, slug, text, new Date(start.getTime() + minutes * 60_000));
      const slots = new Map<string, number>();
      const photoIds: string[] = [];
      for (const [slug, pixabayId, caption] of p.photos ?? []) {
        const slot = slots.get(slug) ?? 0; slots.set(slug, slot + 1);
        const path = photoStoragePath(C, p.eventId, uidOf(slug), slot);
        const photoId = photoDocumentId(uidOf(slug), slot);
        await upload(path, pixabayId);
        const res = await finalizeEventPhoto(photoStore, objects, memberCaller(slug), { contractVersion: 1, companyId: C, eventId: p.eventId, photoId, storagePath: path, caption });
        if (res.created) record(`companies/${C}/events/${p.eventId}/photos/${photoId}`);
        photoIds.push(photoId);
      }
      for (const [index, slug, text, minutes] of p.comments ?? []) {
        const photoId = photoIds[index];
        const m = MEMBERS.find((x) => x.slug === slug)!;
        const user = (await db.doc(`users/${uidOf(slug)}`).get()).data()!;
        const id = `seed-${createHash("sha1").update(`${photoId}:${slug}:${text}`).digest("hex").slice(0, 20)}`;
        const ref = db.doc(`companies/${C}/events/${p.eventId}/photos/${photoId}/comments/${id}`);
        if ((await ref.get()).exists) continue;
        // Same fields the rules accept; onPhotoCommentCreated recounts commentCount.
        await ref.create({ companyId: C, photoId, authorId: uidOf(slug), authorName: m.name, authorAvatarId: user.avatarId, text, createdAt: Timestamp.fromDate(new Date(end.getTime() + minutes * 60_000)) });
        record(ref.path);
      }
      save();
    }
  }

  // 6. Weekly theme entries (submitChallengeV1 with the clock at the entry time) and approvals (approveChallengeV1).
  if (phase("submissions")) {
    const store = new FirestoreSubmissionStore(db);
    const objects = new StoragePhotoObjects(storage);
    for (const a of CHALLENGE_ACTIVITY) {
      for (const entry of a.entries) {
        const uid = uidOf(entry.slug);
        const subPath = `companies/${C}/challenges/${a.challengeId}/submissions/${a.challengeId}_${uid}`;
        const exists = (await db.doc(subPath).get()).exists;
        console.log(`${exists ? "exists " : "submit "}   ${a.challengeId} ${entry.slug} ${entry.progress} "${entry.caption}"${entry.approve ? " + approve" : ""}`);
        if (!args.apply || exists) continue;
        const storagePath = entry.photo ? evidencePath(C, a.challengeId, uid, 0) : undefined;
        if (storagePath && entry.photo) await upload(storagePath, entry.photo);
        const [date, time] = entry.at.split(" ");
        await submitChallenge(store, objects, memberCaller(entry.slug), {
          contractVersion: 1, companyId: C, challengeId: a.challengeId, progress: entry.progress, caption: entry.caption, ...(storagePath ? { storagePath } : {}),
        }, () => nyInstant(date, time));
        record(subPath);
        if (entry.approve) {
          const res = await approveChallenge(store, admin, { contractVersion: 1, companyId: C, challengeId: a.challengeId, userId: uid });
          const amount = (res as { pointsAwarded?: number }).pointsAwarded ?? 0;
          if (amount > 0) manifest.points.push({ uid, amount, ledger: `companies/${C}/pointTransactions/challenge_${a.challengeId}_${uid}` });
        }
      }
      save();
    }
  }
  save();
  console.log(args.apply ? `Done. Manifest: ${manifestPath}` : "Dry run: nothing written. Re-run with --apply.");
}

/**
 * Undo from a manifest: removes RSVPs (decrementing the event's attendeeCount), point ledger entries (reverting the
 * balance), then every created document and stored object, newest first. Dry run unless --apply.
 */
async function undo(db: FirebaseFirestore.Firestore, storage: ReturnType<typeof getStorage>, args: Args) {
  const m: Manifest = JSON.parse(readFileSync(args.undo!, "utf8"));
  if (m.project !== args.project) throw new Error("manifest is for another project");
  console.log(`undo: ${m.rsvps.length} RSVPs, ${m.points.length} point awards, ${m.created.length} documents, ${m.storage.length} objects`);
  if (!args.apply) return;
  for (const p of m.points) {
    const ledger = db.doc(p.ledger);
    if (!(await ledger.get()).exists) continue;
    await db.runTransaction(async (tx) => { tx.delete(ledger); tx.update(db.doc(`users/${p.uid}`), { pointsBalance: FieldValue.increment(-p.amount) }); });
  }
  for (const r of m.rsvps) {
    const ref = db.doc(r.path);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      if (snap.get("status") === "going") tx.update(db.doc(`companies/${m.companyId}/events/${r.eventId}`), { attendeeCount: FieldValue.increment(-1) });
      tx.delete(ref);
    });
  }
  // Subcollections created by triggers or clients under created documents (comments, subscriptions, notifications) go too.
  for (const path of [...m.created].reverse()) await db.recursiveDelete(db.doc(path));
  for (const path of m.storage) await storage.bucket().file(path).delete({ ignoreNotFound: true });
  console.log("undo applied");
}

main().then(() => process.exit(process.exitCode ?? 0), (error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
