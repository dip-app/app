/**
 * Pure planning for gcp/scripts/migrate-interest-tags.ts: classify the global `tags` catalog against the ten broad
 * interests, choose the document that survives for each one, and remap stored tag id lists. No Firestore here; the
 * script reads and writes, these functions only decide. Unit tests: gcp/tests/unit/migrate-interest-tags.test.ts.
 */

/** The ten broad interests, in sortOrder (0..9). `bundledId` is the id the admin portal seeds into an empty catalog. */
export const TARGETS = [
  { name: "Fitness", bundledId: "tag-fitness", theme: "fitness", icon: "🏋️" },
  { name: "Outdoors", bundledId: "tag-outdoors", theme: "outdoors", icon: "🥾" },
  { name: "Exploring", bundledId: "tag-exploring", theme: null, icon: "🧭" },
  { name: "Food & Drink", bundledId: "tag-food", theme: "food", icon: "🍜" },
  { name: "Crafting", bundledId: "tag-arts", theme: "arts", icon: "🎨" },
  { name: "Games", bundledId: "tag-games", theme: "games", icon: "🎲" },
  { name: "Music", bundledId: "tag-music", theme: "music", icon: "🎵" },
  { name: "Learning", bundledId: "tag-learning", theme: "learning", icon: "📚" },
  { name: "Volunteering", bundledId: "tag-volunteering", theme: "volunteering", icon: "🤝" },
  { name: "Wellness", bundledId: "tag-wellness", theme: "wellness", icon: "🧘" },
] as const;

export type TargetName = (typeof TARGETS)[number]["name"];
export type ThemeKey = NonNullable<(typeof TARGETS)[number]["theme"]>;

/**
 * Current tag names (trimmed, lower case) and what they become; null drops the tag. Within one target the aliases are
 * listed closest first: when several documents fold into one interest, the closest name keeps its document.
 */
const ALIASES: Readonly<Record<TargetName, readonly string[]>> = {
  "Fitness": ["fitness", "sports", "energetic", "water sport", "water sports"],
  "Outdoors": ["outdoors", "wilderness", "hiking"],
  "Exploring": ["exploring", "adventure"],
  "Food & Drink": ["food & drink", "food", "cooking", "happy hour", "rooftop happy hour"],
  "Crafting": ["crafting", "arts & crafts", "arts", "art", "creative", "carpentry", "pottery"],
  "Games": ["games", "board games", "trivia", "trivia night"],
  "Music": ["music"],
  "Learning": ["learning"],
  "Volunteering": ["volunteering"],
  "Wellness": ["wellness", "chill"],
};

export const DROPPED_NAMES: readonly string[] = ["hype", "bonding", "social", "weekly activity", "team bonding", "fun"];

/** Legacy `catalog://default/<category>` covers and their theme. */
const LEGACY_COVER_THEMES: Readonly<Record<string, ThemeKey>> = {
  fitness: "fitness", outdoors: "outdoors", hiking: "outdoors", games: "games", cooking: "food",
};

export function normalizeName(name: unknown): string {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ").toLowerCase() : "";
}

export type Classification =
  | { kind: "target"; target: TargetName; aliasRank: number }
  | { kind: "drop" }
  | { kind: "unknown" };

export function classifyName(name: unknown): Classification {
  const key = normalizeName(name);
  if (key === "") return { kind: "unknown" };
  if (DROPPED_NAMES.includes(key)) return { kind: "drop" };
  for (const target of TARGETS) {
    const aliasRank = ALIASES[target.name].indexOf(key);
    if (aliasRank >= 0) return { kind: "target", target: target.name, aliasRank };
  }
  return { kind: "unknown" };
}

export function targetFor(name: TargetName) {
  return TARGETS.find((t) => t.name === name)!;
}

export function targetForTheme(theme: string | null | undefined): TargetName | null {
  return TARGETS.find((t) => t.theme !== null && t.theme === theme)?.name ?? null;
}

/** A `tags/{id}` document as read: `data` is everything stored on it. */
export interface TagDoc { id: string; data: Record<string, unknown> }

export interface TagRow { id: string; name: string; classification: Classification["kind"]; target: TargetName | null; outcome: "keep" | "rename" | "merge" | "drop" | "unknown" }

/** One write to a surviving or new interest document. */
export interface TagUpsert {
  id: string;
  target: TargetName;
  action: "create" | "update" | "unchanged";
  /** Fields written: always name and sortOrder; icon only when the document has none. */
  set: { name: string; sortOrder: number; icon?: string };
}

export interface TagPlan {
  rows: TagRow[];
  upserts: TagUpsert[];
  /** Documents to delete after remapping: dropped tags and those merged into another document. */
  deletions: string[];
  unknown: string[];
  /** Old id -> surviving id, or null when the tag is dropped. Unknown and unchanged ids are absent. */
  idMap: Map<string, string | null>;
  /** Target name -> surviving document id. */
  survivors: Map<TargetName, string>;
}

const sortOrderOf = (data: Record<string, unknown>) => (typeof data.sortOrder === "number" ? data.sortOrder : Number.MAX_SAFE_INTEGER);

/**
 * Decide the catalog after migration. For each target the surviving document is the mapped one with the closest
 * name (an exact name first), then the bundled id, then the lowest sortOrder and id; with none mapped a new document
 * is created under the bundled id when that id is free, else under `newId()`.
 */
export function planTags(docs: readonly TagDoc[], newId: () => string): TagPlan {
  const classified = docs.map((doc) => ({ doc, c: classifyName(doc.data.name) }));
  const survivors = new Map<TargetName, string>();
  const upserts: TagUpsert[] = [];
  const idMap = new Map<string, string | null>();
  const deletions: string[] = [];
  const taken = new Set(docs.map((d) => d.id));

  TARGETS.forEach((target, sortOrder) => {
    const mapped = classified
      .filter((x): x is { doc: TagDoc; c: Extract<Classification, { kind: "target" }> } => x.c.kind === "target" && x.c.target === target.name)
      .sort((a, b) => a.c.aliasRank - b.c.aliasRank
        || Number(b.doc.id === target.bundledId) - Number(a.doc.id === target.bundledId)
        || sortOrderOf(a.doc.data) - sortOrderOf(b.doc.data)
        || (a.doc.id < b.doc.id ? -1 : a.doc.id > b.doc.id ? 1 : 0));
    const winner = mapped[0]?.doc;
    if (winner) {
      const hasIcon = typeof winner.data.icon === "string" && winner.data.icon.trim() !== "";
      const set = { name: target.name, sortOrder, ...(hasIcon ? {} : { icon: target.icon }) };
      const same = winner.data.name === set.name && winner.data.sortOrder === sortOrder && hasIcon;
      upserts.push({ id: winner.id, target: target.name, action: same ? "unchanged" : "update", set });
      survivors.set(target.name, winner.id);
      for (const { doc } of mapped.slice(1)) {
        idMap.set(doc.id, winner.id);
        deletions.push(doc.id);
      }
    } else {
      let id = target.bundledId as string;
      while (taken.has(id)) id = newId();
      taken.add(id);
      upserts.push({ id, target: target.name, action: "create", set: { name: target.name, sortOrder, icon: target.icon } });
      survivors.set(target.name, id);
    }
  });

  for (const { doc, c } of classified) {
    if (c.kind === "drop") {
      idMap.set(doc.id, null);
      deletions.push(doc.id);
    }
  }

  const rows: TagRow[] = classified.map(({ doc, c }) => {
    const name = typeof doc.data.name === "string" ? doc.data.name : "";
    if (c.kind === "drop") return { id: doc.id, name, classification: c.kind, target: null, outcome: "drop" };
    if (c.kind === "unknown") return { id: doc.id, name, classification: c.kind, target: null, outcome: "unknown" };
    const survivor = survivors.get(c.target) === doc.id;
    return { id: doc.id, name, classification: c.kind, target: c.target, outcome: !survivor ? "merge" : name === c.target ? "keep" : "rename" };
  });

  return {
    rows, upserts, deletions, idMap, survivors,
    unknown: classified.filter(({ c }) => c.kind === "unknown").map(({ doc }) => doc.id),
  };
}

export interface RemapResult {
  next: string[];
  changed: boolean;
  /** The list had tags and all of them were dropped (before any fallback). */
  emptied: boolean;
  /** A fallback tag was added because the list emptied. */
  usedFallback: boolean;
}

/**
 * Remap one stored id list: mapped ids are replaced, dropped ids removed, unknown ids kept; the result keeps first
 * occurrence order, has no duplicates and at most `cap` entries. A list that loses every tag gets `fallback` when
 * given. Anything that is not an array of strings is returned unchanged.
 */
export function remapIds(list: unknown, idMap: ReadonlyMap<string, string | null>, options: { cap?: number; fallback?: string | null } = {}): RemapResult {
  if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) {
    return { next: Array.isArray(list) ? (list as string[]) : [], changed: false, emptied: false, usedFallback: false };
  }
  const before = list as string[];
  const out: string[] = [];
  for (const id of before) {
    const mapped = idMap.has(id) ? idMap.get(id)! : id;
    if (mapped !== null && !out.includes(mapped)) out.push(mapped);
  }
  const emptied = before.length > 0 && out.length === 0;
  const usedFallback = emptied && typeof options.fallback === "string" && options.fallback !== "";
  if (usedFallback) out.push(options.fallback!);
  const next = options.cap !== undefined ? out.slice(0, options.cap) : out;
  const changed = next.length !== before.length || next.some((id, i) => id !== before[i]);
  return { next, changed, emptied, usedFallback };
}

/**
 * The weekly theme a cover points at: `catalog://theme/<key>` (weekly themes), `catalog://default/<category>`
 * (legacy covers) or `catalog://cover/<key>` through `coverThemes` (the cover library index).
 */
export function themeFromCoverURL(url: unknown, coverThemes: (key: string) => readonly string[] | null = () => null): ThemeKey | null {
  if (typeof url !== "string") return null;
  const match = /^catalog:\/\/(theme|default|cover)\/([a-z0-9-]+)$/.exec(url);
  if (!match) return null;
  const [, scheme, key] = match as unknown as [string, string, string];
  const isTheme = (k: string | undefined): k is ThemeKey => TARGETS.some((t) => t.theme !== null && t.theme === k);
  if (scheme === "theme") return isTheme(key) ? key : null;
  if (scheme === "default") return LEGACY_COVER_THEMES[key] ?? null;
  return coverThemes(key)?.find(isTheme) ?? null;
}

/** The surviving id for a theme's interest, or null. */
export function fallbackForTheme(plan: Pick<TagPlan, "survivors">, theme: ThemeKey | null): string | null {
  const target = targetForTheme(theme);
  return target ? plan.survivors.get(target) ?? null : null;
}

export const TAG_LIST_KEYS: readonly string[] = ["tagIds", "focusTagIds", "interestTagIds"];

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * Remap every tag id list nested anywhere in a stored document (cached Dipbot ideas and suggestions): any array of
 * strings under a key in TAG_LIST_KEYS. Lists are not given a fallback; Timestamps and other non-plain values are
 * left as they are. Returns the same reference when nothing changed.
 */
export function remapDeep(value: unknown, idMap: ReadonlyMap<string, string | null>): { value: unknown; changed: boolean } {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const r = remapDeep(item, idMap);
      changed ||= r.changed;
      return r.value;
    });
    return changed ? { value: next, changed } : { value, changed: false };
  }
  if (!isPlainObject(value)) return { value, changed: false };
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (TAG_LIST_KEYS.includes(key) && Array.isArray(child) && child.every((x) => typeof x === "string")) {
      const r = remapIds(child, idMap);
      next[key] = r.changed ? r.next : child;
      changed ||= r.changed;
    } else {
      const r = remapDeep(child, idMap);
      next[key] = r.value;
      changed ||= r.changed;
    }
  }
  return changed ? { value: next, changed } : { value, changed: false };
}

/** Top-level fields of `after` that differ from `before` (by JSON value). */
export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return Object.keys(after).filter((key) => JSON.stringify(encodeValue(before[key])) !== JSON.stringify(encodeValue(after[key])));
}

/** Timestamp-like values (firebase-admin Timestamp) as the manifest stores them. */
interface TimestampLike { seconds: number; nanoseconds: number; toMillis(): number }
const isTimestampLike = (value: unknown): value is TimestampLike =>
  value !== null && typeof value === "object" && typeof (value as TimestampLike).toMillis === "function"
  && typeof (value as TimestampLike).seconds === "number" && typeof (value as TimestampLike).nanoseconds === "number";

/** JSON-safe copy of a Firestore value for the manifest: Timestamps become `{ "$timestamp": [seconds, nanoseconds] }`. */
export function encodeValue(value: unknown): unknown {
  if (isTimestampLike(value)) return { $timestamp: [value.seconds, value.nanoseconds] };
  if (value instanceof Date) return { $timestamp: [Math.floor(value.getTime() / 1000), (value.getTime() % 1000) * 1e6] };
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, encodeValue(v)]));
  }
  return value;
}

/** Inverse of encodeValue; `makeTimestamp` builds the Firestore Timestamp. */
export function decodeValue(value: unknown, makeTimestamp: (seconds: number, nanoseconds: number) => unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => decodeValue(v, makeTimestamp));
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const ts = record.$timestamp;
    if (Object.keys(record).length === 1 && Array.isArray(ts) && ts.length === 2 && ts.every((n) => typeof n === "number")) {
      return makeTimestamp(ts[0] as number, ts[1] as number);
    }
    return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, decodeValue(v, makeTimestamp)]));
  }
  return value;
}
