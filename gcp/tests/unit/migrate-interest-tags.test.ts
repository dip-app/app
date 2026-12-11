import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  TARGETS, changedFields, classifyName, decodeValue, encodeValue, fallbackForTheme, planTags, remapDeep, remapIds, themeFromCoverURL,
  type TagDoc,
} from "../../scripts/migrate-interest-tags-plan";

// The production catalog before the migration (opaque ids).
const PROD: TagDoc[] = [
  ["g", "Games"], ["o", "Outdoors"], ["v", "Volunteering"], ["cr", "Creative"], ["f", "Fitness"], ["ck", "Cooking"],
  ["b", "Bonding"], ["e", "Energetic"], ["s", "Social"], ["fd", "Food"], ["h", "Hype"],
].map(([id, name], i) => ({ id: id!, data: { name, icon: "x", sortOrder: i } }));

const counter = () => { let n = 0; return () => `auto-${++n}`; };

test("classifyName follows the name map, case-insensitive and trimmed", () => {
  assert.deepEqual(classifyName("  Water Sport "), { kind: "target", target: "Fitness", aliasRank: 3 });
  assert.deepEqual(classifyName("CARPENTRY"), { kind: "target", target: "Crafting", aliasRank: 5 });
  assert.deepEqual(classifyName("Rooftop  Happy Hour"), { kind: "target", target: "Food & Drink", aliasRank: 4 });
  assert.equal(classifyName("Trivia Night").kind, "target");
  for (const name of ["Hype", "bonding", "Social", "Weekly Activity", "Team Bonding", "fun"]) assert.deepEqual(classifyName(name), { kind: "drop" });
  for (const name of ["Knitting", "", undefined, 3]) assert.deepEqual(classifyName(name), { kind: "unknown" });
});

test("planTags on the production catalog renames, merges, drops and creates", () => {
  const plan = planTags(PROD, counter());
  const byTarget = Object.fromEntries(plan.upserts.map((u) => [u.target, u]));
  assert.equal(plan.upserts.length, 10);
  assert.deepEqual(plan.upserts.map((u) => u.set.sortOrder), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(byTarget["Crafting"]!.id, "cr");
  assert.equal(byTarget["Crafting"]!.action, "update");
  assert.equal(byTarget["Food & Drink"]!.id, "fd", "Food is closer than Cooking");
  assert.equal(byTarget["Fitness"]!.id, "f");
  // Missing interests are created under the bundled ids, which are free in production.
  for (const name of ["Exploring", "Music", "Learning", "Wellness"] as const) {
    assert.equal(byTarget[name]!.action, "create");
    assert.equal(byTarget[name]!.id, TARGETS.find((t) => t.name === name)!.bundledId);
    assert.ok(byTarget[name]!.set.icon);
  }
  // Existing icons are kept.
  assert.equal(byTarget["Games"]!.set.icon, undefined);
  assert.deepEqual([...plan.idMap.entries()].sort(), [["b", null], ["ck", "fd"], ["e", "f"], ["h", null], ["s", null]]);
  assert.deepEqual([...plan.deletions].sort(), ["b", "ck", "e", "h", "s"]);
  assert.deepEqual(plan.unknown, []);
  assert.equal(plan.rows.find((r) => r.id === "ck")!.outcome, "merge");
  assert.equal(plan.rows.find((r) => r.id === "g")!.outcome, "keep");
});

test("planTags keeps unknown tags, prefers an exact name and avoids taken bundled ids", () => {
  const docs: TagDoc[] = [
    { id: "a", data: { name: "Carpentry", sortOrder: 0 } },
    { id: "b", data: { name: "crafting", sortOrder: 5 } },
    { id: "tag-music", data: { name: "Knitting", icon: "y", sortOrder: 1 } },
  ];
  const plan = planTags(docs, counter());
  const crafting = plan.upserts.find((u) => u.target === "Crafting")!;
  assert.equal(crafting.id, "b");
  assert.deepEqual(crafting.set, { name: "Crafting", sortOrder: 4, icon: "🎨" });
  assert.equal(plan.idMap.get("a"), "b");
  assert.deepEqual(plan.unknown, ["tag-music"]);
  assert.ok(!plan.deletions.includes("tag-music"));
  assert.equal(plan.upserts.find((u) => u.target === "Music")!.id, "auto-1");
});

test("planTags is a no-op on a migrated catalog", () => {
  const docs: TagDoc[] = TARGETS.map((t, i) => ({ id: t.bundledId, data: { name: t.name, icon: t.icon, sortOrder: i } }));
  const plan = planTags(docs, counter());
  assert.ok(plan.upserts.every((u) => u.action === "unchanged"));
  assert.equal(plan.idMap.size, 0);
  assert.deepEqual(plan.deletions, []);
});

test("remapIds replaces, drops, dedupes, caps and falls back", () => {
  const map = new Map<string, string | null>([["ck", "fd"], ["e", "f"], ["h", null], ["s", null]]);
  assert.deepEqual(remapIds(["ck", "fd", "x", "h"], map), { next: ["fd", "x"], changed: true, emptied: false, usedFallback: false });
  assert.deepEqual(remapIds(["g", "o"], map), { next: ["g", "o"], changed: false, emptied: false, usedFallback: false });
  assert.deepEqual(remapIds(["h", "s"], map, { fallback: "w" }), { next: ["w"], changed: true, emptied: true, usedFallback: true });
  assert.deepEqual(remapIds(["h", "s"], map, { fallback: null }), { next: [], changed: true, emptied: true, usedFallback: false });
  assert.deepEqual(remapIds([], map, { fallback: "w" }).next, []);
  assert.equal(remapIds(["a", "b", "c"], map, { cap: 2 }).next.length, 2);
  assert.equal(remapIds(undefined, map).changed, false);
  assert.equal(remapIds(["a", 1], map).changed, false);
});

test("themeFromCoverURL reads weekly theme, legacy and library covers", () => {
  assert.equal(themeFromCoverURL("catalog://theme/arts"), "arts");
  assert.equal(themeFromCoverURL("catalog://theme/nope"), null);
  assert.equal(themeFromCoverURL("catalog://default/cooking"), "food");
  assert.equal(themeFromCoverURL("catalog://cover/x-1", (k) => (k === "x-1" ? ["mood", "wellness"] : null)), "wellness");
  assert.equal(themeFromCoverURL("https://example.com/a.jpg"), null);
  const plan = planTags(PROD, counter());
  assert.equal(fallbackForTheme(plan, "arts"), "cr");
  assert.equal(fallbackForTheme(plan, "wellness"), "tag-wellness");
  assert.equal(fallbackForTheme(plan, null), null);
});

test("remapDeep rewrites nested tag lists only and keeps references when unchanged", () => {
  const map = new Map<string, string | null>([["ck", "fd"], ["h", null]]);
  const ts = { seconds: 1, nanoseconds: 0, toMillis: () => 1000 };
  const doc = { computedAt: ts, ideas: [{ tagIds: ["ck", "h"], draft: { tagIds: ["ck"] }, title: "ck" }], other: ["ck"] };
  const r = remapDeep(doc, map);
  assert.ok(r.changed);
  const out = r.value as typeof doc;
  assert.deepEqual(out.ideas[0]!.tagIds, ["fd"]);
  assert.deepEqual(out.ideas[0]!.draft.tagIds, ["fd"]);
  assert.deepEqual(out.other, ["ck"]);
  assert.equal(out.computedAt, ts);
  assert.deepEqual(changedFields(doc, out), ["ideas"]);
  const same = { ideas: [{ tagIds: ["g"] }] };
  assert.equal(remapDeep(same, map).value, same);
});

test("encodeValue and decodeValue round-trip timestamps", () => {
  const ts = { seconds: 12, nanoseconds: 34, toMillis: () => 12000 };
  const encoded = encodeValue({ name: "Food", createdAt: ts, list: [ts] });
  assert.deepEqual(JSON.parse(JSON.stringify(encoded)), { name: "Food", createdAt: { $timestamp: [12, 34] }, list: [{ $timestamp: [12, 34] }] });
  assert.deepEqual(decodeValue(encoded, (s, n) => `ts:${s}.${n}`), { name: "Food", createdAt: "ts:12.34", list: ["ts:12.34"] });
});
