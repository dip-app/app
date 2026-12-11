import type { CreateEventResponse, UpdateEventResponse } from "../../../generated/models";
import { auditEntry, change, diffFields, type AuditChange } from "../../admin/domain/audit";
import { isDeactivated } from "../../admin/domain/member";
import { isDynamicCoverURL } from "../../covers/domain/dynamicCovers";
import { parseCoverKey, type CoverKeySource } from "../../covers/domain/coverCatalog";
import { createHashOf, parseCreateEventRequest, parseUpdateEventRequest } from "../domain/eventDraft";
import { OrganizerError } from "../domain/errors";
import { factsOf, pointsLocked, rulePoints } from "../domain/eventPoints";
import { eventAudience } from "../domain/eventAudience";
import type { EventTeams, OrganizerStore, OrganizerTransaction, PointsWrite, StoredEvent, VenueLocationStamp } from "./ports";
import type { ParsedDraft, ParsedUpdate } from "../domain/eventDraft";

/** Trusted caller identity, derived only from the verified Auth token. */
export interface Caller {
  uid: string;
  emailVerified: boolean;
  signInProvider: string | null;
}

export interface Clock { now(): Date }
export interface IdGenerator { eventId(): string }

/**
 * Authorization comes from the server-owned membership document, never from the payload: the caller must
 * be a verified Google user with role "admin", and the supplied companyId must equal their own company.
 */
async function requireOrganizer(tx: OrganizerTransaction, caller: Caller, companyId: string) {
  const membership = await tx.getMembership(caller.uid);
  if (!membership || (membership.role !== "admin" && membership.role !== "organizer")) {
    throw new OrganizerError("permission-denied", "NOT_ORGANIZER", "Only organizers can manage events.");
  }
  if (isDeactivated(membership)) throw new OrganizerError("permission-denied", "ACCOUNT_DEACTIVATED", "This account is deactivated.");
  if (membership.companyId !== companyId) {
    throw new OrganizerError("permission-denied", "COMPANY_MISMATCH", "You can only manage your own company's events.");
  }
  return membership;
}

const iso = (date: Date) => date.toISOString();

/** The changed fields of an update, as short audit facts. Free text is only flagged as edited, never copied. */
function eventChanges(current: StoredEvent, next: ParsedDraft, status: string, points?: PointsWrite): AuditChange[] {
  const before = {
    title: current.title, capacity: current.capacity, costCents: current.costCents, isOutdoor: current.isOutdoor, tagIds: current.tagIds,
    coverImageURL: current.coverImageURL, startTime: iso(current.startTime), endTime: iso(current.endTime), venue: current.venueName, status: current.status,
  };
  const after = {
    title: next.title, capacity: next.capacity, costCents: next.costCents, isOutdoor: next.isOutdoor, tagIds: next.tagIds,
    coverImageURL: next.coverImageURL, startTime: iso(next.startTime), endTime: iso(next.endTime), venue: next.venue.name, status,
  };
  const out = diffFields(before, after);
  if (current.description !== undefined && current.description !== next.description) out.push(change("description", null, "edited"));
  if (points && points.value !== (current.pointsValue ?? 0)) out.push(change("pointsValue", current.pointsValue ?? 0, points.value));
  if (points && points.source !== current.pointsSource) out.push(change("pointsSource", current.pointsSource ?? null, points.source));
  return out;
}

/** The rule value for a draft (source "fallback"): Dipbot refines it after the write (ai module, event points trigger). */
async function rulePointsFor(tx: OrganizerTransaction, draft: ParsedDraft): Promise<PointsWrite> {
  const names = tx.tagNames ? await tx.tagNames(draft.tagIds) : [];
  return { value: rulePoints(factsOf(draft, names)), source: "fallback" };
}

/** Draft fields the points look at: a change to one of them asks Dipbot again (unless a person set the points). */
function pointsInputsChanged(current: StoredEvent, next: ParsedDraft): boolean {
  return current.startTime.getTime() !== next.startTime.getTime() || current.endTime.getTime() !== next.endTime.getTime()
    || current.costCents !== next.costCents || current.isOutdoor !== next.isOutdoor
    || JSON.stringify([...(current.tagIds ?? [])].sort()) !== JSON.stringify([...next.tagIds].sort());
}

/**
 * Points of an update (docs/contracts/callables.md, "Event points"). A number is an organizer override (source admin);
 * null hands points back to Dipbot (the rule value now, source fallback, and the trigger asks Dipbot); absent keeps them,
 * except that Dipbot-owned points follow a change to the time, length, price, setting or tags. Any change is refused once
 * the event has started, because check-ins award points from then on: every attendee earns the same amount and no
 * ledger entry ever disagrees with the event.
 */
async function pointsForUpdate(tx: OrganizerTransaction, request: ParsedUpdate, current: StoredEvent, now: Date): Promise<PointsWrite | undefined> {
  const value = current.pointsValue ?? 0;
  let next: PointsWrite | undefined;
  if (typeof request.points === "number") {
    next = request.points === value && current.pointsSource === "admin" ? undefined : { value: request.points, source: "admin" };
  } else if (request.points === null) {
    next = current.pointsSource === "admin" || current.pointsSource === undefined ? await rulePointsFor(tx, request.event) : undefined;
  } else if ((current.pointsSource === "dipbot" || current.pointsSource === "fallback") && pointsInputsChanged(current, request.event)
    && !pointsLocked(current.startTime, now)) {
    // Silent follow-up of a draft edit: never blocks the save, and only for points Dipbot owns.
    next = await rulePointsFor(tx, request.event);
    if (next.value === value && current.pointsSource === "fallback") next = undefined;
  }
  if (next && request.points !== undefined && pointsLocked(current.startTime, now)) {
    throw new OrganizerError("failed-precondition", "POINTS_LOCKED", "Points can't change once the event has started, because check-ins award them.", ["pointsValue"]);
  }
  return next;
}

function requireCaller(caller: Caller | null): Caller {
  if (!caller) throw new OrganizerError("unauthenticated", "UNAUTHENTICATED", "Sign in to continue.");
  if (!caller.emailVerified || caller.signInProvider !== "google.com") {
    throw new OrganizerError("permission-denied", "NOT_ORGANIZER", "Only organizers can manage events.");
  }
  return caller;
}

/**
 * Targeted teams must be existing, active teams of the event's company (TEAM_NOT_FOUND otherwise). Their names are
 * denormalized onto the event in the same order, so the app and the portal show them without reading the team catalog.
 */
async function resolveEventTeams(tx: OrganizerTransaction, companyId: string, teamIds: readonly string[]): Promise<EventTeams> {
  if (teamIds.length === 0) return { teamIds: [], teamNames: [] };
  const teams = await tx.getTeams(companyId, teamIds);
  const teamNames = teams.map((team) => {
    if (!team || team.archived) throw new OrganizerError("invalid-argument", "TEAM_NOT_FOUND", "Choose teams from the catalog.", ["teamIds"]);
    return team.name;
  });
  return { teamIds: [...teamIds], teamNames };
}

async function requireKnownTags(tx: OrganizerTransaction, tagIds: readonly string[]) {
  const missing = await tx.missingTagIds(tagIds);
  if (missing.length > 0) throw new OrganizerError("invalid-argument", "TAG_NOT_FOUND", "Choose tags from the list.", ["tagIds"]);
}

/**
 * A dynamic (live Pixabay) cover key must exist as an active stored cover. Without a key source it is rejected. The
 * generated library and legacy covers were already validated by the parser.
 */
async function requireStoredDynamicCover(url: string, coverKeys: CoverKeySource | undefined) {
  if (!isDynamicCoverURL(url)) return;
  const key = parseCoverKey(url);
  if (key === null || !coverKeys || !(await coverKeys.has(key))) {
    throw new OrganizerError("invalid-argument", "VALIDATION_FAILED", "Choose a cover from the library.", ["coverImageURL"]);
  }
}

/**
 * `venueLocationAt` is server-owned: it records when the venue coordinates were resolved from a Google place ID, which is what the
 * daily refresh job uses to keep them inside the 30-day caching limit. Stamped on create or when the place ID or the coordinates
 * change, kept when they did not, removed when the place ID is gone. Existing 0/0 semantics are untouched.
 */
export function venueLocationStamp(venue: ParsedDraft["venue"], current: Pick<StoredEvent, "venue" | "venueLocationAt"> | null, now: Date): VenueLocationStamp {
  if (!venue.placeId) return { kind: "clear" };
  const same = current?.venue !== undefined && current.venueLocationAt !== undefined && current.venue.placeId === venue.placeId
    && current.venue.latitude === venue.latitude && current.venue.longitude === venue.longitude;
  return same ? { kind: "keep" } : { kind: "set", at: now };
}

/** createEventV1: requestId makes retries return the same event; the same key with another payload fails. */
export async function createEvent(
  store: OrganizerStore,
  caller: Caller | null,
  data: unknown,
  ids: IdGenerator,
  clock: Clock = { now: () => new Date() },
  coverKeys?: CoverKeySource,
): Promise<CreateEventResponse> {
  const authenticated = requireCaller(caller);
  const request = parseCreateEventRequest(data);
  const hash = createHashOf(request);
  return store.runTransaction(async (tx) => {
    const membership = await requireOrganizer(tx, authenticated, request.companyId);
    const receipt = await tx.getReceipt(request.companyId, authenticated.uid, request.requestId);
    if (receipt) {
      if (receipt.hash !== hash) {
        throw new OrganizerError("invalid-argument", "REQUEST_REUSED", "This request ID was already used with different details.", ["requestId"]);
      }
      return { contractVersion: 1, eventId: receipt.eventId, revision: receipt.revision };
    }
    if (request.event.startTime.getTime() <= clock.now().getTime()) {
      throw new OrganizerError("invalid-argument", "VALIDATION_FAILED", "New events must start in the future.", ["startTime"]);
    }
    await requireKnownTags(tx, request.event.tagIds);
    const teams = await resolveEventTeams(tx, request.companyId, request.teamIds);
    await requireStoredDynamicCover(request.event.coverImageURL, coverKeys);
    // Never 0 by accident: a Dipbot draft's suggestion, else the rule value that Dipbot refines right after the write.
    const points: PointsWrite = request.suggestedPoints !== undefined
      ? { value: request.suggestedPoints, source: "dipbot" } : await rulePointsFor(tx, request.event);
    const eventId = ids.eventId();
    tx.createEvent(request.companyId, eventId, authenticated.uid, request.event, venueLocationStamp(request.event.venue, null, clock.now()), points, teams);
    tx.createReceipt(request.companyId, authenticated.uid, request.requestId, { hash, eventId, revision: 1 });
    // The audit id derives from the request, and the receipt check above returns before this point on a replay: one entry per event.
    tx.writeAudit(request.companyId, `event_create_${authenticated.uid}_${request.requestId}`, auditEntry(request.companyId, { uid: authenticated.uid, ...membership }, {
      id: `event_create_${authenticated.uid}_${request.requestId}`, action: "event.create", targetType: "event", targetId: eventId,
      summary: `Created the event "${request.event.title}"`, summaryKey: "event.create", summaryParams: { title: request.event.title }, requestId: request.requestId,
      changes: [change("title", null, request.event.title), change("startTime", null, iso(request.event.startTime)), change("capacity", null, request.event.capacity),
        change("pointsValue", null, points.value), change("pointsSource", null, points.source),
        ...(teams.teamNames.length > 0 ? [change("teams", null, teams.teamNames.join(", "))] : [])],
    }));
    return { contractVersion: 1, eventId, revision: 1 };
  });
}

/**
 * updateEventV1: full-draft replacement guarded by expectedRevision. Capacity may not fall below the
 * active attendeeCount. Start-time changes are refused while anyone is going, because the denormalized
 * RSVP eventStartTime snapshots cannot be updated in one transaction (up to 10,000 RSVPs). V1 decision
 * (issue #14): any RSVP record, including cancelled ones, locks both the start and end time; every other
 * validated field and the cancelled status stay editable.
 */
export async function updateEvent(
  store: OrganizerStore,
  caller: Caller | null,
  data: unknown,
  clock: Clock = { now: () => new Date() },
  coverKeys?: CoverKeySource,
): Promise<UpdateEventResponse> {
  const authenticated = requireCaller(caller);
  const request = parseUpdateEventRequest(data);
  return store.runTransaction(async (tx) => {
    const membership = await requireOrganizer(tx, authenticated, request.companyId);
    const current = await tx.getEvent(request.companyId, request.eventId);
    if (!current) throw new OrganizerError("not-found", "EVENT_NOT_FOUND", "That event doesn't exist.");
    if (current.revision !== request.expectedRevision) {
      throw new OrganizerError("aborted", "REVISION_CONFLICT", "Someone else changed this event. Reload it and try again.");
    }
    if (request.event.capacity < current.attendeeCount) {
      throw new OrganizerError("failed-precondition", "CAPACITY_BELOW_ATTENDEES",
        "Capacity can't be lower than the number of people already going.", ["capacity"]);
    }
    const timesChanged = request.event.startTime.getTime() !== current.startTime.getTime()
      || request.event.endTime.getTime() !== current.endTime.getTime();
    if (timesChanged && await tx.hasAnyRsvp(request.companyId, request.eventId)) {
      throw new OrganizerError("failed-precondition", "TIME_CHANGE_BLOCKED",
        "The times can't be changed once anyone has responded. Cancel and recreate the event instead.", ["startTime", "endTime"]);
    }
    if (request.status !== current.status) await checkStatusChange(tx, request, current.status, membership.role, clock.now());
    await requireKnownTags(tx, request.event.tagIds);
    // Absent keeps the event's teams; a list (possibly empty) replaces them.
    const teams = request.teamIds === undefined ? undefined : await resolveEventTeams(tx, request.companyId, request.teamIds);
    // Keeping the event's current cover needs no lookup (a cover later removed from the library stays on events that already use it).
    if (request.event.coverImageURL !== current.coverImageURL) await requireStoredDynamicCover(request.event.coverImageURL, coverKeys);
    const points = await pointsForUpdate(tx, request, current, clock.now());
    const nextRevision = current.revision + 1;
    // `audience` follows the teams the event has after this write, and is rewritten on every save so a legacy event gains it.
    const audience = eventAudience(teams ? teams.teamIds : current.teamIds);
    tx.updateEvent(request.companyId, request.eventId, request.event, request.status, nextRevision, authenticated.uid, venueLocationStamp(request.event.venue, current, clock.now()), points, teams, audience);
    // expectedRevision makes this the only writer of revision N+1, so the revision-based id records each saved change exactly once.
    const statusChanged = request.status !== current.status;
    const auditId = `event_update_${request.eventId}_r${nextRevision}`;
    const changes = eventChanges(current, request.event, request.status, points);
    const teamsBefore = (current.teamNames ?? []).join(", ");
    if (teams && (current.teamIds ?? []).join(",") !== teams.teamIds.join(",")) changes.push(change("teams", teamsBefore || null, teams.teamNames.join(", ") || null));
    tx.writeAudit(request.companyId, auditId, auditEntry(request.companyId, { uid: authenticated.uid, ...membership }, {
      id: auditId, action: statusChanged ? (request.status === "cancelled" ? "event.cancel" : "event.status") : "event.update",
      targetType: "event", targetId: request.eventId,
      summary: statusChanged && request.status === "cancelled" ? `Cancelled the event "${request.event.title}"`
        : statusChanged ? `Marked the event "${request.event.title}" ${request.status}` : `Edited the event "${request.event.title}"`,
      ...(statusChanged && request.status === "cancelled" ? { summaryKey: "event.cancel" as const, summaryParams: { title: request.event.title } }
        : statusChanged ? { summaryKey: "event.status" as const, summaryParams: { title: request.event.title, status: request.status } }
        : { summaryKey: "event.update" as const, summaryParams: { title: request.event.title } }),
      changes, ...(request.statusReason ? { reason: request.statusReason } : {}),
    }));
    return { contractVersion: 1, eventId: request.eventId, revision: nextRevision };
  });
}

/**
 * Status transitions. Only a scheduled event that has ended can be marked completed (a cancelled one cannot).
 * Reopening or cancelling a completed event is free until the album has photos; after that only an admin with a
 * `statusReason` may do it, because members' photos and attendance hang off the completed event.
 */
async function checkStatusChange(tx: OrganizerTransaction, request: { companyId: string; eventId: string; status: string; statusReason?: string; event: { endTime: Date } },
  from: string, role: string, now: Date) {
  if (request.status === "completed") {
    if (from !== "scheduled") throw new OrganizerError("failed-precondition", "STATUS_TRANSITION_BLOCKED", "Only a scheduled event can be marked completed.", ["status"]);
    if (request.event.endTime.getTime() > now.getTime()) throw new OrganizerError("failed-precondition", "EVENT_NOT_ENDED", "The event hasn't ended yet.", ["status"]);
    return;
  }
  if (from === "completed" && await tx.hasAnyPhoto(request.companyId, request.eventId)) {
    if (role !== "admin" || !request.statusReason) {
      throw new OrganizerError("failed-precondition", "STATUS_TRANSITION_BLOCKED",
        "A completed event with photos can only be reopened by an admin with a reason.", ["status", "statusReason"]);
    }
  }
}
