import { invalid } from "../domain/errors";
import { encodeSortCursor, sortValueOf, type ListSort, type SortCursor, type SortPosition } from "../domain/listSort";
import type { AdminTransaction, Doc, Entry, ListQuery } from "./ports";

/**
 * Bounded paged scan shared by the admin directory lists. Without a sort it walks document ids (the original behaviour and
 * token); with one it walks (field, id) in the sort's direction and hands out a sort cursor. Filters apply in memory, so a
 * page can be short while more follow; `nextPageToken` is absent only when the collection was read to the end.
 */
export interface ScanRequest<F extends string> {
  sort?: ListSort<F>;
  pageToken?: string | undefined;
  cursor?: SortCursor;
  pageSize: number;
}

export interface ScanOptions<T> {
  collection: string;
  where?: ListQuery["where"];
  batch: number;
  maxScan: number;
  /** The path of an entry by id, to resolve an id-only sort cursor. */
  pathOf: (id: string) => string;
  /** Whether a document read for an id-only cursor belongs to the caller's list (tenant check). */
  owns: (doc: Doc) => boolean;
  /** The row for an entry, or null when it does not match the request's filters. */
  pick: (entry: Entry) => T | null;
}

/** Where a sorted scan resumes: the position in the token, or the current value of the document an id-only token names. */
async function resume(tx: AdminTransaction, sort: ListSort, cursor: SortCursor, options: Pick<ScanOptions<unknown>, "pathOf" | "owns">): Promise<SortPosition> {
  if (!("ref" in cursor)) return cursor;
  const doc = await tx.get(options.pathOf(cursor.ref));
  const value = doc && options.owns(doc) ? sortValueOf(doc[sort.field]) : undefined;
  // The row the token named is gone (or never was the caller's): the client starts the list again.
  if (value === undefined) throw invalid(["pageToken"]);
  return { value, id: cursor.ref };
}

export async function pagedScan<F extends string, T>(tx: AdminTransaction, req: ScanRequest<F>, options: ScanOptions<T>): Promise<{ rows: T[]; nextPageToken?: string }> {
  const { sort } = req;
  let after = sort && req.cursor ? await resume(tx, sort, req.cursor, options) : undefined;
  let afterId = sort ? undefined : req.pageToken;
  const rows: T[] = [];
  let scanned = 0;
  let exhausted = false;
  scan: while (true) {
    const position = sort ? { orderBy: sort, ...(after ? { after } : {}) } : afterId ? { afterId } : {};
    const batch = await tx.list(options.collection, { ...(options.where ? { where: options.where } : {}), limit: options.batch, ...position });
    for (const entry of batch) {
      scanned += 1;
      afterId = entry.id;
      const value = sort ? sortValueOf(entry.data[sort.field]) : undefined;
      if (value !== undefined) after = { value, id: entry.id };
      const row = options.pick(entry);
      if (row !== null) rows.push(row);
      if (rows.length >= req.pageSize || scanned >= options.maxScan) break scan;
    }
    if (batch.length < options.batch) { exhausted = true; break; }
  }
  if (exhausted) return { rows };
  const nextPageToken = sort ? (after ? encodeSortCursor(sort, after) : undefined) : afterId;
  return { rows, ...(nextPageToken ? { nextPageToken } : {}) };
}
