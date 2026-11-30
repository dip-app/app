import { validWireId } from "./reader";

/**
 * Server-side sort for the paged admin lists (listMembersV1, listRosterV1). The request names one allow-listed field and a
 * direction; the scan orders by that field, then by document id in the same direction (the stable tiebreaker), so equal
 * values page in a fixed order. The page token carries the last scanned position (value and id) for that sort only.
 */
export type SortDirection = "asc" | "desc";
export const SORT_DIRECTIONS = ["asc", "desc"] as const;
export interface ListSort<F extends string = string> { field: F; direction: SortDirection }

/** A sort value as stored: text, a number or a timestamp. Documents without the field are not part of a sorted scan. */
export type SortValue = string | number | Date;
export interface SortPosition { value: SortValue; id: string }

/** Contract limit of `pageToken` (models.schema.json). */
export const MAX_PAGE_TOKEN = 256;
const TOKEN = /^[A-Za-z0-9_-]{1,256}$/;

/**
 * The resume position after `position`, or only its id when the value would not fit the token limit (a very long name).
 * An id-only token is resolved by reading that document again (see `resolveCursor`).
 */
export type SortCursor = SortPosition | { ref: string };

export function sortValueOf(value: unknown): SortValue | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  return undefined;
}

const encode = (parts: unknown[]) => Buffer.from(JSON.stringify(parts), "utf8").toString("base64url");

export function encodeSortCursor(sort: ListSort, position: SortPosition): string {
  const { value } = position;
  const typed = value instanceof Date ? ["t", value.getTime()] : typeof value === "number" ? ["n", value] : ["s", value];
  const token = encode([sort.field, sort.direction, ...typed, position.id]);
  return token.length <= MAX_PAGE_TOKEN ? token : encode([sort.field, sort.direction, "r", 0, position.id]);
}

/** Decodes a token issued for exactly this sort; null when it is malformed or was issued for another field or direction. */
export function decodeSortCursor(token: string, sort: ListSort): SortCursor | null {
  if (!TOKEN.test(token)) return null;
  let parts: unknown;
  try { parts = JSON.parse(Buffer.from(token, "base64url").toString("utf8")); } catch { return null; }
  if (!Array.isArray(parts) || parts.length !== 5) return null;
  const [field, direction, kind, raw, id] = parts as unknown[];
  if (field !== sort.field || direction !== sort.direction || !validWireId(id)) return null;
  if (kind === "r") return { ref: id };
  if (kind === "s" && typeof raw === "string" && raw.length <= 1000) return { value: raw, id };
  if (kind === "n" && typeof raw === "number" && Number.isFinite(raw)) return { value: raw, id };
  if (kind === "t" && typeof raw === "number" && Number.isSafeInteger(raw)) return { value: new Date(raw), id };
  return null;
}

/** Compares two sort positions the way the store orders them (value, then id; both in the sort's direction). */
export function comparePositions(a: SortPosition, b: SortPosition, direction: SortDirection): number {
  const av = a.value instanceof Date ? a.value.getTime() : a.value;
  const bv = b.value instanceof Date ? b.value.getTime() : b.value;
  // Firestore orders numbers before timestamps before strings; a field holds one type in practice.
  const rank = (v: string | number, original: SortValue) => (typeof v === "number" ? (original instanceof Date ? 1 : 0) : 2);
  const byType = rank(av, a.value) - rank(bv, b.value);
  const byValue = byType !== 0 ? byType : av < bv ? -1 : av > bv ? 1 : 0;
  const order = byValue !== 0 ? byValue : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  return direction === "asc" ? order : -order;
}
