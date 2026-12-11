import { describe, expect, it } from "vitest";
import { type KeyValueStore, createMockApi } from "../api";
import { can, isStaff } from "../adminTypes";
import { neutralizeFormula, parseCsv, toCsv } from "../csv";
import { planCounts, templateCsv, validRows } from "../importFile";
import { rowsFromTable } from "../importMapping";
import { applyAll, planAll } from "../importRun";
import { columnIndex } from "../xlsx";

// The mock seeds its events relative to the real clock, so the injected clock must follow it.
const now = () => new Date();
const store = (): KeyValueStore => {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
async function as(persona: "admin" | "organizer" | "member" | "otherAdmin") {
  const api = createMockApi(store(), now);
  await api.signIn(persona);
  return api;
}

describe("permissions", () => {
  it("gives organizers events, themes, albums, attendees and read-only people", () => {
    expect(can("organizer", "albums.moderate")).toBe(true);
    expect(can("organizer", "members.view")).toBe(true);
    expect(can("organizer", "members.edit")).toBe(false);
    expect(can("organizer", "import.run")).toBe(false);
    expect(can("admin", "audit.view")).toBe(true);
    expect(can("member", "events.manage")).toBe(false);
    expect(isStaff("member")).toBe(false);
  });
  it("is enforced by the mock like the backend", async () => {
    const organizer = await as("organizer");
    await expect(organizer.listAudit()).rejects.toMatchObject({ code: "permission-denied" });
    await expect(organizer.listRosterPage({ query: "", state: "all" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(organizer.listPhotos("game-cafe")).resolves.toBeTruthy();
    const member = await as("member");
    await expect(member.listPhotos("game-cafe")).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("csv", () => {
  it("parses quotes, CRLF, BOM and semicolons", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n\r\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("round-trips and neutralizes formulas", () => {
    expect(parseCsv(toCsv([["n", "t"], ["Ann, B", 'q"q']]))).toEqual([["n", "t"], ["Ann, B", 'q"q']]);
    expect(neutralizeFormula("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(toCsv([["@x"]])).toBe("'@x\r\n");
  });
  it("maps xlsx column letters", () => {
    expect([columnIndex("A1"), columnIndex("Z9"), columnIndex("AA2")]).toEqual([0, 25, 26]);
  });
});

describe("import file", () => {
  const header = ["Email", "Name", "Role", "Teams", "Department", "Job title", "Location"];
  it("reads aliases, flags bad rows locally and keeps spreadsheet row numbers", () => {
    const parsed = rowsFromTable([header, ["Sam@Acme.com", "Sam", "", "Platform;Design", "Eng", "Dev", "Remote"], ["bad", "X", "", "", "", "", ""], ["sam@acme.com", "Dup", "", "", "", "", ""], ["x@other.com", "Out", "", "", "", "", ""]], "acme.com");
    expect(parsed.rows[0]).toMatchObject({ email: "sam@acme.com", role: "", teams: ["Platform", "Design"], workLocation: "Remote" });
    expect(parsed.localErrors.get(3)).toBeTruthy();
    expect(parsed.localErrors.get(4)?.join()).toContain("Duplicate of row 2");
    expect(parsed.localErrors.get(5)?.join()).toContain("@acme.com");
    expect(parsed.localErrors.has(2)).toBe(false);
  });
  it("rejects files without an email column or over the row limit", () => {
    expect(rowsFromTable([["Name"], ["a"]], "acme.com").fatal).toMatch(/email/i);
    expect(rowsFromTable([["Email"], ...Array.from({ length: 2001 }, (_, i) => [`u${i}@acme.com`])], "acme.com").fatal).toMatch(/2000/);
    expect(rowsFromTable([], "acme.com").fatal).toBeTruthy();
  });
  it("keeps spreadsheet lines for the valid rows only", () => {
    const rows = [["email"], ...Array.from({ length: 3 }, (_, i) => [`u${i}@acme.com`]), ["nope"], ["u9@acme.com"]];
    const valid = validRows(rowsFromTable(rows, "acme.com"));
    expect(valid.rows).toHaveLength(4);
    expect(valid.lines).toEqual([2, 3, 4, 6]);
  });
  it("offers a template with the company domain", () => {
    expect(templateCsv("acme.com")).toContain("sam.rivera@acme.com");
  });
});

describe("import flow (mock callables)", () => {
  const sheet = [
    ["email", "displayName", "role", "teams", "department", "jobTitle", "workLocation"],
    ["new.person@acme.com", "New Person", "member", "Engineering", "Eng", "Dev", "Remote"], // create
    ["pat@acme.com", "Pat Member", "", "", "", "", "Berlin"], // update location
    ["casey.novak@acme.com", "", "", "", "", "", ""], // blank cells keep everything: unchanged
    ["new.two@acme.com", "Two", "member", "Book Club; book  club; design", "", "", ""], // unknown team: created once, not an error
    ["bad-email", "X", "", "", "", "", ""], // rejected in the browser
  ];
  it("previews without writing, then applies chunk by chunk and idempotently", async () => {
    const api = await as("admin");
    const parsed = rowsFromTable(sheet, "acme.com");
    const plan = await planAll(api, parsed, "request-0001", "people.csv");
    expect(planCounts(plan.rows)).toEqual({ create: 2, update: 1, unchanged: 1, invalid: 1 });
    expect(plan.rows.find((r) => r.email === "pat@acme.com")).toMatchObject({ line: 3, changes: [{ field: "workLocation", after: "Berlin" }] });
    expect(plan.newTeams.map((team) => team.name)).toEqual(["Book Club"]);
    expect(plan.rows.find((r) => r.email === "new.two@acme.com")?.errors).toEqual([]);
    expect((await api.listRosterPage({ query: "new.person", state: "all" })).rows).toHaveLength(0);
    // Same request and rows returns the same job; the same request with other rows is refused.
    expect((await planAll(api, parsed, "request-0001", "people.csv")).jobId).toBe(plan.jobId);
    await expect(planAll(api, rowsFromTable([["email", "name"], ["x@acme.com", "X"]], "acme.com"), "request-0001", "other.csv")).rejects.toMatchObject({ reason: "REQUEST_REUSED" });

    const steps: number[] = [];
    let teamsCreated = 0;
    await applyAll(api, plan.jobId, plan.planHash, (step) => { steps.push(step.results.length); teamsCreated = step.progress.teamsCreated ?? 0; });
    expect(steps).toEqual([4]);
    expect(teamsCreated).toBe(1);
    const roster = await api.listRosterPage({ query: "new.person", state: "all" });
    expect(roster.rows.find((r) => r.email === "new.person@acme.com")?.state).toBe("invited");
    expect((await api.getMember("uid-member")).workLocation).toBe("Berlin");
    const before = (await api.listAudit()).length;
    // A finished job is a no-op.
    expect((await api.applyImportStep(plan.jobId, plan.planHash)).done).toBe(true);
    expect((await api.listAudit()).length).toBe(before);
    await expect(api.applyImportStep(plan.jobId, "0".repeat(64))).rejects.toMatchObject({ reason: "IMPORT_PLAN_MISMATCH" });
  });
  it("processes large files in server-sized chunks", async () => {
    const api = await as("admin");
    const big = [["email", "name"], ...Array.from({ length: 250 }, (_, i) => [`bulk${i}@acme.com`, `Bulk ${i}`])];
    const plan = await planAll(api, rowsFromTable(big, "acme.com"), "request-0002", "big.csv");
    expect(plan.chunkCount).toBe(3);
    const sizes: number[] = [];
    await applyAll(api, plan.jobId, plan.planHash, (step) => sizes.push(step.results.length));
    expect(sizes).toEqual([100, 100, 50]);
  });
  it("blocks other companies and organizers", async () => {
    const other = await as("otherAdmin");
    await expect(other.applyImportStep("job-x", "0".repeat(64))).rejects.toMatchObject({ code: "not-found" });
    const organizer = await as("organizer");
    await expect(organizer.planImport({ requestId: "request-0003", fileName: "a.csv", rows: [] })).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("member safety rules", () => {
  it("never leaves the company without an admin and needs reasons", async () => {
    const api = await as("admin");
    const me = await api.getMember("uid-admin");
    await expect(api.updateMember("uid-admin", me.revision, { role: "member" })).rejects.toMatchObject({ reason: "LAST_ADMIN" });
    await expect(api.setMemberStatus("uid-admin", "deactivated", "bye now")).rejects.toMatchObject({ reason: "CANNOT_DEACTIVATE_SELF" });
    await expect(api.setMemberStatus("uid-member", "deactivated", " ")).rejects.toMatchObject({ code: "invalid-argument" });
    const off = await api.setMemberStatus("uid-member", "deactivated", "left the company");
    expect(off.status).toBe("deactivated");
    expect((await api.listAudit())[0]).toMatchObject({ action: "member.status", reason: "left the company", actorRole: "admin" });
  });
  it("rejects stale revisions and keeps tenants apart", async () => {
    const api = await as("admin");
    const m = await api.getMember("uid-member");
    await api.updateMember("uid-member", m.revision, { jobTitle: "Lead" });
    await expect(api.updateMember("uid-member", m.revision, { jobTitle: "Other" })).rejects.toMatchObject({ reason: "REVISION_CONFLICT" });
    await expect(api.getMember("uid-other-admin")).rejects.toMatchObject({ code: "not-found" });
  });
  it("adjusts points once per request and resets the profile but keeps points", async () => {
    const api = await as("admin");
    const before = (await api.getMember("uid-member")).pointsBalance!;
    await api.adjustPoints("uid-member", "req-0001", 50, "bonus");
    await api.adjustPoints("uid-member", "req-0001", 50, "bonus");
    expect((await api.getMember("uid-member")).pointsBalance).toBe(before + 50);
    await expect(api.adjustPoints("uid-member", "req-0002", -100000, "oops")).rejects.toMatchObject({ reason: "INSUFFICIENT_POINTS" });
    await expect(api.adjustPoints("uid-member", "req-0003", 0, "nothing")).rejects.toMatchObject({ code: "invalid-argument" });
    const reset = await api.resetMemberProfile("uid-member", "requested by member");
    expect(reset).toMatchObject({ avatarId: "", city: "", pointsBalance: before + 50 });
  });
  it("lets organizers read people but hides balances and blocks edits", async () => {
    const organizer = await as("organizer");
    expect((await organizer.getMember("uid-member")).pointsBalance).toBeNull();
    await expect(organizer.updateMember("uid-member", 1, { jobTitle: "Boss" })).rejects.toMatchObject({ reason: "INSUFFICIENT_ROLE" });
    await expect(organizer.adjustPoints("uid-member", "req-0004", 5, "nope")).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("albums and attendees", () => {
  it("removing a photo removes its comments and audits; removing it again converges", async () => {
    const api = await as("organizer");
    const photos = await api.listPhotos("game-cafe");
    const withComments = photos.find((p) => p.commentCount > 0)!;
    expect(await api.listPhotoComments("game-cafe", withComments.id)).toHaveLength(withComments.commentCount);
    await expect(api.removePhoto("game-cafe", withComments.id, "")).rejects.toMatchObject({ code: "invalid-argument" });
    await api.removePhoto("game-cafe", withComments.id, "off topic");
    await expect(api.removePhoto("game-cafe", withComments.id, "off topic")).resolves.toBeUndefined();
    expect(await api.listPhotoComments("game-cafe", withComments.id)).toHaveLength(0);
    expect(await api.listPhotos("game-cafe")).toHaveLength(photos.length - 1);
  });
  it("removes one comment and fixes the count", async () => {
    const api = await as("organizer");
    const photo = (await api.listPhotos("game-cafe")).find((p) => p.commentCount === 2)!;
    const [first] = await api.listPhotoComments("game-cafe", photo.id);
    await api.removePhotoComment("game-cafe", photo.id, first.id, "spam");
    expect((await api.listPhotos("game-cafe")).find((p) => p.id === photo.id)?.commentCount).toBe(1);
  });
  it("respects capacity with an audited override, idempotent adds and counts", async () => {
    const api = await as("organizer");
    const kayaking = await api.getEvent("kayaking"); // full: 12 of 12
    const members = await api.listMembers();
    const attendees = await api.listAttendees("kayaking");
    const outsider = members.find((m) => m.status === "active" && !attendees.some((a) => a.memberId === m.id))!;
    const base = { eventId: "kayaking", memberId: outsider.id, requestId: "r0000001", notify: true };
    await expect(api.addAttendee(base)).rejects.toMatchObject({ reason: "EVENT_FULL", code: "resource-exhausted" });
    await expect(api.addAttendee({ ...base, capacityOverrideReason: "x" })).rejects.toMatchObject({ code: "invalid-argument" });
    const added = await api.addAttendee({ ...base, capacityOverrideReason: "VIP guest" });
    expect(added).toEqual({ attendeeCount: kayaking.attendeeCount + 1, capacity: kayaking.capacity + 1 });
    expect((await api.addAttendee({ ...base, capacityOverrideReason: "VIP guest" })).attendeeCount).toBe(kayaking.attendeeCount + 1);
    expect((await api.getEvent("kayaking")).attendeeCount).toBe(kayaking.attendeeCount + 1);
    const removed = await api.removeAttendee("kayaking", outsider.id, false, "mistake");
    expect(removed.attendeeCount).toBe(kayaking.attendeeCount);
    expect(await api.removeAttendee("kayaking", outsider.id, false, "again")).toEqual({ attendeeCount: kayaking.attendeeCount });
  });
  it("refuses to add people to a closed event", async () => {
    const api = await as("organizer");
    const outsider = (await api.listMembers()).find((m) => m.status === "active")!;
    await expect(api.addAttendee({ eventId: "game-cafe", memberId: outsider.id, requestId: "r0000002", notify: false })).rejects.toMatchObject({ reason: "EVENT_CLOSED" });
  });
  it("records attendance, awards points once and locks undo afterwards", async () => {
    const api = await as("organizer");
    const target = (await api.listAttendees("game-cafe")).find((a) => !a.checkedIn)!;
    await expect(api.recordAttendance("puppy-yoga", "uid-admin", true)).rejects.toMatchObject({ reason: "EVENT_NOT_STARTED" });
    expect((await api.recordAttendance("game-cafe", target.memberId, true)).pointsAwarded).toBe(25);
    expect((await api.recordAttendance("game-cafe", target.memberId, true)).pointsAwarded).toBe(0);
    await expect(api.recordAttendance("game-cafe", target.memberId, false)).rejects.toMatchObject({ reason: "ATTENDANCE_LOCKED" });
  });
});

describe("paged lists, resend and roster backfill (mock, same rules as the callables)", () => {
  it("pages members with a cursor, filters server-side and reports the total once", async () => {
    const api = await as("admin");
    const all = { query: "", status: "all", role: "all", teamId: "all", workLocation: "all" } as const;
    const first = await api.listMembersPage(all, null, 10);
    expect(first.members).toHaveLength(10);
    expect(first.total).toBeGreaterThan(25);
    expect(first.nextCursor).toBeTruthy();
    const seen = new Set(first.members.map((m) => m.id));
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await api.listMembersPage(all, cursor, 10);
      expect(page.total).toBeNull();
      for (const m of page.members) { expect(seen.has(m.id)).toBe(false); seen.add(m.id); }
      cursor = page.nextCursor;
    }
    expect(seen.size).toBe(first.total);
    const admins = await api.listMembersPage({ ...all, role: "admin" }, null, 50);
    expect(admins.members.every((m) => m.role === "admin")).toBe(true);
    expect((await api.listMembersPage({ ...all, query: "NOVAK" }, null, 50)).members.every((m) => /novak/i.test(m.displayName))).toBe(true);
  });
  it("resends an invite (records it, returns the message) and refuses people who already joined", async () => {
    const api = await as("admin");
    const invited = (await api.listRosterPage({ query: "", state: "invited" }, null, 50)).rows[0]!;
    const first = await api.resendInvite(invited);
    expect(first.resendCount).toBe(1);
    expect(first.message).toContain(invited.email);
    expect((await api.resendInvite(invited)).resendCount).toBe(2);
    const joined = (await api.listRosterPage({ query: "", state: "active" }, null, 5)).rows[0]!;
    await expect(api.resendInvite(joined)).rejects.toMatchObject({ reason: "ROSTER_ENTRY_CLAIMED" });
    expect((await api.listAudit()).some((a) => a.action === "roster.resend")).toBe(true);
    const organizer = await as("organizer");
    await expect(organizer.resendInvite(invited)).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("emails an invite (counts it, an hour apart) only while invitation email is on, and only to invited people", async () => {
    const api = await as("admin");
    const page = await api.listRosterPage({ query: "", state: "invited" }, null, 50);
    expect(page.inviteEmail).toBe(true);
    const invited = page.rows[0]!;
    const first = await api.sendInviteEmail(invited);
    expect(first.inviteEmailCount).toBe(1);
    await expect(api.sendInviteEmail(invited)).rejects.toMatchObject({ reason: "INVITE_EMAIL_TOO_SOON" });
    const again = (await api.listRosterPage({ query: invited.email, state: "invited" }, null, 5)).rows[0]!;
    expect(again.inviteEmailCount).toBe(1);
    const joined = (await api.listRosterPage({ query: "", state: "active" }, null, 5)).rows[0]!;
    await expect(api.sendInviteEmail(joined)).rejects.toMatchObject({ reason: "ROSTER_ENTRY_CLAIMED" });
    expect((await api.listAudit()).some((a) => a.action === "roster.inviteEmail")).toBe(true);
    const organizer = await as("organizer");
    await expect(organizer.sendInviteEmail(invited)).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("backfills the members missing from the roster: a dry run writes nothing, the real run is idempotent", async () => {
    const api = await as("admin");
    const before = (await api.listRosterPage({ query: "", state: "all" })).counts!;
    const dry = await api.backfillRoster(true, "req-dry-0001");
    expect(dry.created).toBeGreaterThan(0);
    expect((await api.listRosterPage({ query: "", state: "all" })).counts).toEqual(before);
    const real = await api.backfillRoster(false, "req-real-0001");
    expect(real.created).toBe(dry.created);
    const after = (await api.listRosterPage({ query: "", state: "all" })).counts!;
    expect(after.all).toBe(before.all + dry.created);
    expect((await api.backfillRoster(false, "req-real-0002")).created).toBe(0);
  });
  it("reports where an import stands so it can be resumed", async () => {
    const api = await as("admin");
    const parsed = rowsFromTable([["email", "name"], ["resume.me@acme.com", "Resume Me"]], "acme.com");
    const plan = await planAll(api, parsed, "request-0099", "resume.csv");
    expect(await api.getImport(plan.jobId)).toMatchObject({ nextChunk: 0, chunkCount: 1, status: "planned" });
    await applyAll(api, plan.jobId, plan.planHash, () => undefined);
    expect(await api.getImport(plan.jobId)).toMatchObject({ nextChunk: 1, status: "completed" });
    await expect(api.getImport("ghost")).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("server-side list order (mock, like listMembersV1 and listRosterV1)", () => {
  const NO_FILTER = { query: "", status: "all", role: "all", teamId: "all", workLocation: "all" } as const;
  it("pages the whole directory in the requested order, not one page at a time", async () => {
    const api = await as("admin");
    const walk = async (sort: { by: "name" | "points"; dir: "asc" | "desc" }) => {
      const rows: { displayName: string; pointsBalance: number | null }[] = [];
      let cursor: string | null = null;
      do {
        const page = await api.listMembersPage({ ...NO_FILTER, sort }, cursor, 4);
        rows.push(...page.members);
        cursor = page.nextCursor;
      } while (cursor);
      return rows;
    };
    const byName = (await walk({ by: "name", dir: "desc" })).map((m) => m.displayName);
    expect(byName).toEqual([...byName].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
    expect(new Set(byName).size).toBe(byName.length);
    const points = (await walk({ by: "points", dir: "desc" })).map((m) => m.pointsBalance ?? 0);
    expect(points).toEqual([...points].sort((a, b) => b - a));
  });
  it("refuses a points order for organizers and orders the roster by date added", async () => {
    const organizer = await as("organizer");
    await expect(organizer.listMembersPage({ ...NO_FILTER, sort: { by: "points", dir: "desc" } })).rejects.toMatchObject({ code: "permission-denied" });
    const api = await as("admin");
    const times = (await api.listRosterPage({ query: "", state: "all", sort: { by: "added", dir: "desc" } }, null, 100)).rows.map((r) => Date.parse(r.invitedAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
  it("reads the audit log from either end", async () => {
    const api = await as("admin");
    const newest = (await api.listAudit("newest")).map((e) => Date.parse(e.at));
    const oldest = (await api.listAudit("oldest")).map((e) => Date.parse(e.at));
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    expect(oldest).toEqual([...oldest].sort((a, b) => a - b));
  });
});
