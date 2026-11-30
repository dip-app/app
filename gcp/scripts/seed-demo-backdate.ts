/**
 * --backdate for gcp/scripts/seed-demo-company.ts: moves the timestamps of demo activity a seed manifest created on
 * past events to plausible times relative to the event. Dry run unless apply is true. Writes only timestamp fields of
 * documents listed in the manifest (checked again before every write); never touches balances, counts or content.
 * The time rules are pure and tested (seed-demo-helpers.ts).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  backdateTargets, checkInTime, chatTime, commentTime, isPast, nyInstant, photoTime, reviewTime, rsvpTime, type Manifest,
} from "./seed-demo-helpers";
import { CHALLENGE_ACTIVITY, MEMBERS } from "./demo-content/developer-team-winter-2026";

const requireFromFunctions = createRequire(new URL("../functions/package.json", import.meta.url));
const { Timestamp } = requireFromFunctions("firebase-admin/firestore") as typeof import("firebase-admin/firestore");

interface Change { path: string; kind: string; set: Record<string, Date>; before: Record<string, Date | null> }

const asDate = (v: unknown): Date | null => (v && typeof (v as { toDate?: unknown }).toDate === "function" ? (v as { toDate(): Date }).toDate() : null);
const same = (a: Date | null, b: Date) => a !== null && a.getTime() === b.getTime();

export async function backfillDemoTimes(db: FirebaseFirestore.Firestore, manifestPath: string, project: string, apply: boolean): Promise<void> {
  const m: Manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (m.project !== project) throw new Error("manifest is for another project");
  const C = m.companyId;
  const now = new Date();
  const t = backdateTargets(m);
  const allowed = new Set<string>([...m.created, ...m.rsvps.map((r) => r.path), ...m.points.map((p) => p.ledger)]);
  const joined = new Map(MEMBERS.map((x) => [`seed-demo-${x.slug}`, nyInstant(x.joined, "10:00")]));
  const warnings: string[] = [];

  const eventIds = [...new Set(t.rsvps.map((r) => r.eventId))];
  const events = new Map<string, { title: string; start: Date; end: Date }>();
  for (const id of eventIds) {
    const snap = await db.doc(`companies/${C}/events/${id}`).get();
    if (!snap.exists) { warnings.push(`event ${id} missing`); continue; }
    const start = asDate(snap.get("startTime"))!, end = asDate(snap.get("endTime"))!;
    if (isPast(end, now)) events.set(id, { title: snap.get("title"), start, end });
  }

  const changes: Change[] = [];
  const counts: Record<string, number> = {};
  const read = async (path: string) => { const s = await db.doc(path).get(); return s.exists ? s : null; };
  const push = (kind: string, path: string, set: Record<string, Date>, data: FirebaseFirestore.DocumentData) => {
    const before = Object.fromEntries(Object.keys(set).map((k) => [k, asDate(data[k])]));
    if (Object.entries(set).every(([k, v]) => same(before[k], v))) return;
    changes.push({ path, kind, set, before });
    counts[kind] = (counts[kind] ?? 0) + 1;
  };

  // RSVPs and check-ins. The check-in time also dates the attendance point award.
  const checkedInAt = new Map<string, Date>();
  for (const r of t.rsvps) {
    const ev = events.get(r.eventId); if (!ev) continue;
    const snap = await read(r.path); if (!snap) continue;
    const rt = rsvpTime(ev.start, r.path, joined.get(r.uid));
    if (rt.clamped) warnings.push(`${r.uid} joined shortly before/after the RSVP window of "${ev.title}"; RSVP placed after joining`);
    const set: Record<string, Date> = { createdAt: rt.at };
    if (snap.get("checkedIn") === true) { const c = checkInTime(ev.start, r.path); set.checkedInAt = c; checkedInAt.set(`${r.eventId}/${r.uid}`, c); }
    push("rsvp", r.path, set, snap.data()!);
  }
  // Album photos, then their comments (after the photo).
  const photoAt = new Map<string, Date>();
  for (const p of t.photos) {
    const ev = events.get(p.eventId); if (!ev) continue;
    const snap = await read(p.path); if (!snap) continue;
    const at = photoTime(ev.start, ev.end, p.path);
    photoAt.set(`${p.eventId}/${p.photoId}`, at);
    push("photo", p.path, { createdAt: at }, snap.data()!);
  }
  for (const c of t.comments) {
    const ev = events.get(c.eventId); if (!ev) continue;
    const snap = await read(c.path); if (!snap) continue;
    const at = photoAt.get(`${c.eventId}/${c.photoId}`) ?? ev.start;
    const planned = commentTime(asDate(snap.get("createdAt")), at, ev.end, c.path);
    if (planned.moved) push("comment", c.path, { createdAt: planned.at }, snap.data()!);
    else counts["comment (already fine)"] = (counts["comment (already fine)"] ?? 0) + 1;
  }
  for (const c of t.messages) {
    const ev = events.get(c.eventId); if (!ev) continue;
    const snap = await read(c.path); if (!snap) continue;
    const planned = chatTime(asDate(snap.get("createdAt")), ev.start, ev.end, c.path);
    if (planned.moved) push("chat", c.path, { createdAt: planned.at }, snap.data()!);
    else counts["chat (already fine)"] = (counts["chat (already fine)"] ?? 0) + 1;
  }
  // Theme entries: submitted at the content's entry time, reviewed hours later.
  const entryAt = new Map<string, Date>();
  for (const s of t.submissions) {
    const slug = s.uid.replace(/^seed-demo-/, "");
    const entry = CHALLENGE_ACTIVITY.find((a) => a.challengeId === s.challengeId)?.entries.find((e) => e.slug === slug);
    if (!entry) { warnings.push(`no content entry for ${s.path}`); continue; }
    const snap = await read(s.path); if (!snap) continue;
    const [date, time] = entry.at.split(" ");
    const submitted = nyInstant(date, time);
    const reviewed = reviewTime(submitted, s.path);
    const set: Record<string, Date> = { createdAt: submitted, updatedAt: snap.get("reviewedAt") ? reviewed : submitted };
    if (snap.get("reviewedAt")) { set.reviewedAt = reviewed; entryAt.set(`${s.challengeId}/${s.uid}`, reviewed); }
    if (submitted.getTime() > now.getTime()) { warnings.push(`${s.path} is in the future, skipped`); continue; }
    push("theme entry", s.path, set, snap.data()!);
  }
  // Point ledger entries take the time of the thing that earned them. Balances are not touched.
  for (const l of t.ledgers) {
    const at = l.kind === "attendance" ? checkedInAt.get(`${l.sourceId}/${l.uid}`) : entryAt.get(`${l.sourceId}/${l.uid}`);
    if (!at) continue;
    const snap = await read(l.path); if (!snap) continue;
    push("point ledger", l.path, { createdAt: at }, snap.data()!);
  }

  for (const c of changes) if (!allowed.has(c.path)) throw new Error(`refusing to touch ${c.path}: not in the manifest`);
  const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 16) + "Z" : "none");
  console.log(`backdate plan (${apply ? "APPLY" : "dry run"}), manifest ${manifestPath}: ${changes.length} documents`);
  for (const [k, n] of Object.entries(counts)) console.log(`  ${k}: ${n}`);
  for (const [id, ev] of events) {
    const mine = changes.filter((c) => c.path.includes(`/events/${id}/`));
    if (!mine.length) continue;
    const sample = mine.find((c) => c.kind === "rsvp" && c.set.checkedInAt) ?? mine[0];
    console.log(`  ${ev.title} ${fmt(ev.start)}-${fmt(ev.end)}: ${mine.length} docs, e.g. ${sample.kind} ${Object.entries(sample.set).map(([k, v]) => `${k} ${fmt(sample.before[k])} -> ${fmt(v)}`).join(", ")}`);
  }
  for (const w of [...new Set(warnings)]) console.log(`  warning: ${w}`);
  if (!apply) { console.log("Dry run: nothing written. Re-run with --apply."); return; }

  for (let i = 0; i < changes.length; i += 400) {
    const batch = db.batch();
    for (const c of changes.slice(i, i + 400)) batch.update(db.doc(c.path), Object.fromEntries(Object.entries(c.set).map(([k, v]) => [k, Timestamp.fromDate(v)])));
    await batch.commit();
  }
  console.log(`backdated ${changes.length} documents`);
}
