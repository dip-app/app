import { createHash } from "node:crypto";
import type { EventDraft, Venue } from "../../../generated/models";
import { isApprovedCoverURL, LEGACY_COVER_URLS } from "../../covers/domain/coverCatalog";
import { isDynamicCoverURL } from "../../covers/domain/dynamicCovers";
import { OrganizerError } from "./errors";
import { EVENT_POINTS, inPointsRange } from "./eventPoints";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

export const LIMITS = {
  titleMax: 120,
  descriptionMax: 5000,
  capacityMin: 1,
  capacityMax: 10_000,
  maxTags: 10,
  tagIdMax: 128,
  textMax: 500,
  /** Teams one event can target (Event.teamIds). */
  maxTeams: 10,
} as const;

/**
 * The five legacy default images (V1 has no uploads). Kept exported for legacy callers; validation uses
 * isApprovedCoverURL, which also accepts `catalog://cover/<key>` for keys in the cover library index.
 */
export const APPROVED_COVER_URLS: ReadonlySet<string> = LEGACY_COVER_URLS;

type Record_ = Record<string, unknown>;

function fail(fields: string[], message = "Check the highlighted fields."): never {
  throw new OrganizerError("invalid-argument", "VALIDATION_FAILED", message, fields);
}

function asRecord(value: unknown, path: string): Record_ {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail([path]);
  return value as Record_;
}

function exactKeys(record: Record_, allowed: readonly string[], path: string) {
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key)).map((key) => (path ? `${path}.${key}` : key));
  const missing = allowed.filter((key) => !(key in record)).map((key) => (path ? `${path}.${key}` : key));
  if (unknown.length || missing.length) fail([...unknown, ...missing].sort());
}

function str(record: Record_, key: string, path: string, min: number, max: number, trim = true): string {
  const value = record[key];
  if (typeof value !== "string") fail([`${path}${key}`]);
  const text = trim ? (value as string).trim() : (value as string);
  if (text.length < min || text.length > max) fail([`${path}${key}`]);
  return text;
}

function utcInstant(record: Record_, key: string): Date {
  const value = record[key];
  if (typeof value !== "string" || !RFC3339_UTC.test(value)) fail([key]);
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) fail([key]);
  return date;
}

export interface ParsedDraft extends Omit<EventDraft, "startTime" | "endTime"> {
  startTime: Date;
  endTime: Date;
}

/** Validates and normalizes an untrusted EventDraft (docs/contracts/callables.md). No store access. */
export function parseEventDraft(data: unknown): ParsedDraft {
  const record = asRecord(data, "event");
  exactKeys(record, ["title", "description", "tagIds", "coverImageURL", "startTime", "endTime", "venue", "costCents", "costNote", "capacity", "isOutdoor"], "event");
  const prefix = "";
  const title = str(record, "title", prefix, 1, LIMITS.titleMax);
  const description = str(record, "description", prefix, 1, LIMITS.descriptionMax);
  const costNote = str(record, "costNote", prefix, 0, LIMITS.textMax);

  const tags = record.tagIds;
  if (!Array.isArray(tags) || tags.length > LIMITS.maxTags) fail(["tagIds"]);
  const tagIds = (tags as unknown[]).map((tag) => {
    if (typeof tag !== "string" || !ID_PATTERN.test(tag)) fail(["tagIds"]);
    return tag as string;
  });
  if (new Set(tagIds).size !== tagIds.length) fail(["tagIds"]);

  const coverImageURL = record.coverImageURL;
  // Syntax only for a dynamic (live Pixabay) cover: the command checks that the key exists (CoverKeySource.has) because this parser has no store.
  if (typeof coverImageURL !== "string" || !(isApprovedCoverURL(coverImageURL) || isDynamicCoverURL(coverImageURL))) fail(["coverImageURL"]);

  const startTime = utcInstant(record, "startTime");
  const endTime = utcInstant(record, "endTime");
  if (endTime.getTime() <= startTime.getTime()) fail(["endTime"]);

  const costCents = record.costCents;
  if (!Number.isInteger(costCents) || (costCents as number) < 0) fail(["costCents"]);
  const capacity = record.capacity;
  if (!Number.isInteger(capacity) || (capacity as number) < LIMITS.capacityMin || (capacity as number) > LIMITS.capacityMax) fail(["capacity"]);
  if (typeof record.isOutdoor !== "boolean") fail(["isOutdoor"]);

  return {
    title,
    description,
    tagIds,
    coverImageURL: coverImageURL as string,
    startTime,
    endTime,
    venue: parseVenue(record.venue),
    costCents: costCents as number,
    costNote,
    capacity: capacity as number,
    isOutdoor: record.isOutdoor as boolean,
  };
}

function parseVenue(data: unknown): Venue {
  const record = asRecord(data, "venue");
  const allowed = ["name", "address", "locality", "latitude", "longitude", "fsqPlaceId", "phone", "website", "placeId"];
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key)).map((key) => `venue.${key}`);
  const required = ["name", "address", "locality", "latitude", "longitude"].filter((key) => !(key in record)).map((key) => `venue.${key}`);
  if (unknown.length || required.length) fail([...unknown, ...required].sort());
  const venue: Venue = {
    name: str(record, "name", "venue.", 1, LIMITS.textMax),
    address: str(record, "address", "venue.", 1, LIMITS.textMax),
    locality: str(record, "locality", "venue.", 1, LIMITS.textMax),
    latitude: record.latitude as number,
    longitude: record.longitude as number,
  };
  if (typeof venue.latitude !== "number" || !(venue.latitude >= -90 && venue.latitude <= 90)) fail(["venue.latitude"]);
  if (typeof venue.longitude !== "number" || !(venue.longitude >= -180 && venue.longitude <= 180)) fail(["venue.longitude"]);
  for (const key of ["fsqPlaceId", "phone", "website"] as const) {
    const value = record[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || value.length > LIMITS.textMax) fail([`venue.${key}`]);
    venue[key] = value as string;
  }
  const placeId = record.placeId;
  if (placeId !== undefined && placeId !== null) {
    // Google Places place IDs are opaque URL-safe strings; they are the only place data stored indefinitely.
    if (typeof placeId !== "string" || !/^[A-Za-z0-9_-]{1,512}$/.test(placeId)) fail(["venue.placeId"]);
    venue.placeId = placeId as string;
  }
  return venue;
}

function companyIdOf(record: Record_): string {
  const value = record.companyId;
  if (typeof value !== "string" || !ID_PATTERN.test(value)) fail(["companyId"]);
  return value as string;
}

/**
 * Optional `teamIds` of a create or update: unique ids, at most LIMITS.maxTeams, in the caller's order. Empty means the whole
 * company. Existence and archive state are checked by the command (TEAM_NOT_FOUND).
 */
function parseTeamIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > LIMITS.maxTeams) fail(["teamIds"]);
  const ids = (value as unknown[]).map((id) => {
    if (typeof id !== "string" || !ID_PATTERN.test(id)) fail(["teamIds"]);
    return id as string;
  });
  if (new Set(ids).size !== ids.length) fail(["teamIds"]);
  return ids;
}

/** `suggestedPoints`: a Dipbot draft's suggested points (10 to 100, steps of 5), passed through by the portal. */
export interface ParsedCreate { companyId: string; requestId: string; event: ParsedDraft; suggestedPoints?: number; teamIds: string[] }
type EventStatus = "scheduled" | "cancelled" | "completed";
const EVENT_STATUSES: readonly EventStatus[] = ["scheduled", "cancelled", "completed"];
/**
 * `points`: absent keeps the current points, a number is an organizer override, null hands points back to Dipbot.
 * `teamIds`: absent keeps the event's teams, an empty list clears them (whole company), a list replaces them.
 */
export interface ParsedUpdate {
  companyId: string; eventId: string; expectedRevision: number; event: ParsedDraft; status: EventStatus; statusReason?: string; points?: number | null; teamIds?: string[];
}

export function parseCreateEventRequest(data: unknown): ParsedCreate {
  const record = asRecord(data, "request");
  // suggestedPoints and teamIds are the optional keys.
  const { suggestedPoints, teamIds, ...required } = record;
  exactKeys(required, ["contractVersion", "companyId", "requestId", "event"], "");
  if (record.contractVersion !== 1) fail(["contractVersion"]);
  const requestId = record.requestId;
  if (typeof requestId !== "string" || !UUID_PATTERN.test(requestId)) fail(["requestId"]);
  if (suggestedPoints !== undefined && !inPointsRange(suggestedPoints)) fail(["suggestedPoints"]);
  return {
    companyId: companyIdOf(record), requestId: (requestId as string).toLowerCase(), event: parseEventDraft(record.event),
    ...(suggestedPoints !== undefined ? { suggestedPoints: suggestedPoints as number } : {}),
    teamIds: teamIds === undefined ? [] : parseTeamIds(teamIds),
  };
}

export function parseUpdateEventRequest(data: unknown): ParsedUpdate {
  const record = asRecord(data, "request");
  // statusReason, pointsValue and teamIds are the optional keys.
  const { statusReason: _optional, pointsValue: points, teamIds, ...required } = record;
  exactKeys(required, ["contractVersion", "companyId", "eventId", "expectedRevision", "event", "status"], "");
  if (record.contractVersion !== 1) fail(["contractVersion"]);
  const eventId = record.eventId;
  if (typeof eventId !== "string" || !ID_PATTERN.test(eventId)) fail(["eventId"]);
  const expected = record.expectedRevision;
  if (!Number.isInteger(expected) || (expected as number) < 1) fail(["expectedRevision"]);
  if (!EVENT_STATUSES.includes(record.status as EventStatus)) fail(["status"]);
  const reason = record.statusReason;
  if (reason !== undefined && (typeof reason !== "string" || reason.trim() !== reason || [...reason].length < 3 || [...reason].length > 200)) fail(["statusReason"]);
  if (points !== undefined && points !== null
    && (!Number.isInteger(points) || (points as number) < EVENT_POINTS.overrideMin || (points as number) > EVENT_POINTS.overrideMax)) fail(["pointsValue"]);
  return {
    companyId: companyIdOf(record),
    eventId: eventId as string,
    expectedRevision: expected as number,
    event: parseEventDraft(record.event),
    status: record.status as EventStatus,
    ...(typeof reason === "string" ? { statusReason: reason } : {}),
    ...(points !== undefined ? { points: points as number | null } : {}),
    ...(teamIds !== undefined ? { teamIds: parseTeamIds(teamIds) } : {}),
  };
}

/** Receipt digest of a create: the draft hash, plus the suggested points and teams only when present (older receipts stay valid). */
export function createHashOf(request: Pick<ParsedCreate, "event" | "suggestedPoints"> & { teamIds?: readonly string[] }): string {
  let hash = draftHash(request.event);
  if (request.suggestedPoints !== undefined) hash = createHash("sha256").update(`${hash}|points:${request.suggestedPoints}`).digest("hex");
  if (request.teamIds && request.teamIds.length > 0) hash = createHash("sha256").update(`${hash}|teams:${JSON.stringify(request.teamIds)}`).digest("hex");
  return hash;
}

/** Stable digest of the normalized draft, so a reused requestId with different content is detectable. */
export function draftHash(draft: ParsedDraft): string {
  const venue = draft.venue;
  const canonical = JSON.stringify([
    draft.title, draft.description, draft.tagIds, draft.coverImageURL,
    draft.startTime.toISOString(), draft.endTime.toISOString(),
    [venue.name, venue.address, venue.locality, venue.latitude, venue.longitude, venue.fsqPlaceId ?? null, venue.phone ?? null, venue.website ?? null,
      // Appended only when present so hashes of drafts without a place ID stay as before (create retries across a deploy).
      ...(venue.placeId ? [venue.placeId] : [])],
    draft.costCents, draft.costNote, draft.capacity, draft.isOutdoor,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

