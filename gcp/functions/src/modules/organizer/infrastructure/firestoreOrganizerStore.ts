import { randomBytes } from "node:crypto";
import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { CommandReceipt, OrganizerStore, OrganizerTransaction, PointsWrite } from "../application/ports";
import { POINTS_SOURCES, type PointsSource } from "../domain/eventPoints";
import type { IdGenerator } from "../application/organizerCommands";
import type { ParsedDraft } from "../domain/eventDraft";
import { OrganizerError } from "../domain/errors";
import { eventAudience } from "../domain/eventAudience";

/** Random opaque event IDs (base64url, matches the contract's ID pattern). */
export const randomIds: IdGenerator = { eventId: () => randomBytes(15).toString("base64url") };

function eventFields(draft: ParsedDraft) {
  // Firestore rejects undefined, so optional venue fields are written only when present.
  const venue: Record<string, unknown> = {
    name: draft.venue.name, address: draft.venue.address, locality: draft.venue.locality,
    latitude: draft.venue.latitude, longitude: draft.venue.longitude,
  };
  for (const key of ["fsqPlaceId", "phone", "website", "placeId"] as const) {
    if (draft.venue[key] !== undefined) venue[key] = draft.venue[key];
  }
  return {
    title: draft.title,
    description: draft.description,
    tagIds: draft.tagIds,
    coverImageURL: draft.coverImageURL,
    startTime: Timestamp.fromDate(draft.startTime),
    endTime: Timestamp.fromDate(draft.endTime),
    venue,
    costCents: draft.costCents,
    costNote: draft.costNote,
    capacity: draft.capacity,
    isOutdoor: draft.isOutdoor,
  };
}

/** Server-owned points fields. Without points an event awards 0. */
function pointsFields(points: PointsWrite | undefined) {
  return points ? { pointsValue: points.value, pointsSource: points.source } : { pointsValue: 0 };
}

/**
 * Admin SDK adapter. Admin access bypasses Security Rules, so authorization is enforced by the application
 * service before any write is queued here. Paths follow docs/contracts/data-ownership.md.
 */
/** commandReceipts.expireAt feeds the Firestore TTL policy. */
const RECEIPT_RETENTION_MS = 30 * 86_400_000;

export class FirestoreOrganizerStore implements OrganizerStore {
  constructor(private readonly db: Firestore) {}

  runTransaction<T>(work: (tx: OrganizerTransaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (transaction) => {
      const db = this.db;
      const events = (companyId: string) => db.collection("companies").doc(companyId).collection("events");
      const receipts = (companyId: string) => db.collection("companies").doc(companyId).collection("commandReceipts");
      // Tag names read in this transaction (missingTagIds already fetches the tag documents).
      const tagNameCache = new Map<string, string>();
      const tx: OrganizerTransaction = {
        async getMembership(uid) {
          const snap = await transaction.get(db.collection("users").doc(uid));
          if (!snap.exists) return null;
          const companyId: unknown = snap.get("companyId");
          const role: unknown = snap.get("role");
          const status: unknown = snap.get("status");
          const displayName: unknown = snap.get("displayName");
          return {
            companyId: typeof companyId === "string" ? companyId : "", role: typeof role === "string" ? role : "",
            ...(typeof status === "string" ? { status } : {}), ...(typeof displayName === "string" ? { displayName } : {}),
          };
        },
        async getEvent(companyId, eventId) {
          const snap = await transaction.get(events(companyId).doc(eventId));
          if (!snap.exists) return null;
          const revision: unknown = snap.get("revision");
          const attendeeCount: unknown = snap.get("attendeeCount");
          const startTime: unknown = snap.get("startTime");
          const endTime: unknown = snap.get("endTime");
          const status: unknown = snap.get("status");
          if (!Number.isInteger(revision) || !Number.isInteger(attendeeCount) || !(startTime instanceof Timestamp) || !(endTime instanceof Timestamp) || typeof status !== "string") {
            // Server-side detail stays in logs; the caller sees a generic internal error.
            throw new OrganizerError("internal", "INVALID_STORED_EVENT", "Stored event is invalid.");
          }
          const cover: unknown = snap.get("coverImageURL");
          const venue: unknown = snap.get("venue");
          const venueAt: unknown = snap.get("venueLocationAt");
          const stored = typeof venue === "object" && venue !== null ? (venue as Record<string, unknown>) : null;
          const title: unknown = snap.get("title");
          const description: unknown = snap.get("description");
          const capacity: unknown = snap.get("capacity");
          const costCents: unknown = snap.get("costCents");
          const isOutdoor: unknown = snap.get("isOutdoor");
          const tagIds: unknown = snap.get("tagIds");
          const pointsValue: unknown = snap.get("pointsValue");
          const pointsSource: unknown = snap.get("pointsSource");
          const teamIds: unknown = snap.get("teamIds");
          const teamNames: unknown = snap.get("teamNames");
          return {
            ...(Array.isArray(teamIds) ? { teamIds: teamIds.filter((id): id is string => typeof id === "string") } : {}),
            ...(Array.isArray(teamNames) ? { teamNames: teamNames.filter((name): name is string => typeof name === "string") } : {}),
            ...(Number.isSafeInteger(pointsValue) ? { pointsValue: pointsValue as number } : {}),
            ...(POINTS_SOURCES.includes(pointsSource as PointsSource) ? { pointsSource: pointsSource as PointsSource } : {}),
            ...(typeof title === "string" ? { title } : {}), ...(typeof description === "string" ? { description } : {}),
            ...(typeof capacity === "number" ? { capacity } : {}), ...(typeof costCents === "number" ? { costCents } : {}),
            ...(typeof isOutdoor === "boolean" ? { isOutdoor } : {}),
            ...(Array.isArray(tagIds) ? { tagIds: tagIds.filter((id): id is string => typeof id === "string") } : {}),
            ...(stored && typeof stored.name === "string" ? { venueName: stored.name } : {}),
            ...(stored && typeof stored.latitude === "number" && typeof stored.longitude === "number"
              ? { venue: { latitude: stored.latitude, longitude: stored.longitude, ...(typeof stored.placeId === "string" ? { placeId: stored.placeId } : {}) } } : {}),
            ...(venueAt instanceof Timestamp ? { venueLocationAt: venueAt.toDate() } : {}),
            revision: revision as number, attendeeCount: attendeeCount as number, startTime: startTime.toDate(), endTime: endTime.toDate(), status,
            ...(typeof cover === "string" ? { coverImageURL: cover } : {}),
          };
        },
        async getReceipt(companyId, uid, requestId) {
          const snap = await transaction.get(receipts(companyId).doc(`${uid}_${requestId}`));
          if (!snap.exists) return null;
          const receipt: CommandReceipt = { hash: String(snap.get("hash")), eventId: String(snap.get("eventId")), revision: Number(snap.get("revision")) };
          return receipt;
        },
        async hasAnyRsvp(companyId, eventId) {
          const snap = await transaction.get(events(companyId).doc(eventId).collection("rsvps").limit(1));
          return !snap.empty;
        },
        async hasAnyPhoto(companyId, eventId) {
          const snap = await transaction.get(events(companyId).doc(eventId).collection("photos").limit(1));
          return !snap.empty;
        },
        async getTeams(companyId, teamIds) {
          if (teamIds.length === 0) return [];
          const snaps = await transaction.getAll(...teamIds.map((id) => db.collection("companies").doc(companyId).collection("teams").doc(id)));
          return snaps.map((snap) => {
            if (!snap.exists) return null;
            const name: unknown = snap.get("name");
            return { name: typeof name === "string" ? name : snap.id, archived: snap.get("archived") === true };
          });
        },
        async missingTagIds(tagIds) {
          if (tagIds.length === 0) return [];
          const snaps = await transaction.getAll(...tagIds.map((id) => db.collection("tags").doc(id)));
          for (const snap of snaps) if (snap.exists) tagNameCache.set(snap.id, typeof snap.get("name") === "string" ? snap.get("name") as string : "");
          return snaps.filter((snap) => !snap.exists).map((snap) => snap.id);
        },
        async tagNames(tagIds) {
          const missing = tagIds.filter((id) => !tagNameCache.has(id));
          if (missing.length > 0) await tx.missingTagIds(missing);
          return tagIds.map((id) => tagNameCache.get(id) ?? "").filter((name) => name !== "");
        },
        createEvent(companyId, eventId, uid, draft, venueLocation, points, teams) {
          transaction.create(events(companyId).doc(eventId), {
            companyId,
            ...eventFields(draft),
            // Empty lists mean the whole company (events written before team targeting have neither field).
            teamIds: teams?.teamIds ?? [],
            teamNames: teams?.teamNames ?? [],
            audience: eventAudience(teams?.teamIds),
            ...(venueLocation?.kind === "set" ? { venueLocationAt: Timestamp.fromDate(venueLocation.at) } : {}),
            ...pointsFields(points),
            status: "scheduled",
            attendeeCount: 0,
            createdBy: uid,
            createdAt: FieldValue.serverTimestamp(),
            revision: 1,
          });
          // Server-owned lookup so the public share page can find the event from its opaque id alone.
          transaction.create(db.collection("eventShares").doc(eventId), { companyId, createdAt: FieldValue.serverTimestamp() });
        },
        createReceipt(companyId, uid, requestId, receipt) {
          transaction.create(receipts(companyId).doc(`${uid}_${requestId}`), {
            ...receipt,
            createdAt: FieldValue.serverTimestamp(),
            expireAt: new Date(Date.now() + RECEIPT_RETENTION_MS),
          });
        },
        writeAudit(companyId, id, entry) {
          transaction.create(db.collection("companies").doc(companyId).collection("auditLog").doc(id), { ...entry, createdAt: FieldValue.serverTimestamp() });
        },
        updateEvent(companyId, eventId, draft, status, nextRevision, updatedBy, venueLocation, points, teams, audience) {
          const stamp = venueLocation?.kind === "set" ? { venueLocationAt: Timestamp.fromDate(venueLocation.at) }
            : venueLocation?.kind === "clear" ? { venueLocationAt: FieldValue.delete() } : {};
          transaction.update(events(companyId).doc(eventId), { ...eventFields(draft), ...stamp, ...(points ? pointsFields(points) : {}), ...(teams ? { teamIds: teams.teamIds, teamNames: teams.teamNames } : {}), ...(audience ? { audience } : {}), status, revision: nextRevision, updatedBy });
        },
      };
      return work(tx);
    });
  }
}
