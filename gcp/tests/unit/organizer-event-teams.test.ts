import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import type { AuditEntry } from "../../functions/src/modules/admin/domain/audit";
import { createEvent, updateEvent, type Caller } from "../../functions/src/modules/organizer/application/organizerCommands";
import type { CommandReceipt, EventTeams, OrganizerStore, OrganizerTransaction, StoredEvent, StoredOrganizer, StoredTeam } from "../../functions/src/modules/organizer/application/ports";
import { createHashOf, parseCreateEventRequest, parseUpdateEventRequest } from "../../functions/src/modules/organizer/domain/eventDraft";
import { OrganizerError } from "../../functions/src/modules/organizer/domain/errors";
import { AUDIENCE_ALL, eventAudience, memberInAudience, storedAudience } from "../../functions/src/modules/organizer/domain/eventAudience";

const NOW = new Date("2026-11-03T12:00:00.000Z");
const clock = { now: () => NOW };
const REQUEST_ID = "7d444840-9dc0-41f4-9d0c-4d1f4b3a9f10";

/** Organizer store with team catalogs per company; events keep the teams their last write stored. */
class TeamStore implements OrganizerStore {
  members = new Map<string, StoredOrganizer>([
    ["admin", { companyId: "acme", role: "admin", displayName: "Alex Admin" }],
    ["organizer", { companyId: "acme", role: "organizer" }],
  ]);
  teams = new Map<string, StoredTeam>([
    ["acme/eng", { name: "Engineering", archived: false }],
    ["acme/ops", { name: "Ops", archived: false }],
    ["acme/old", { name: "Old team", archived: true }],
    ["globex/sales", { name: "Sales", archived: false }],
  ]);
  events = new Map<string, StoredEvent & { teamsWritten?: EventTeams | undefined; audienceWritten?: string[] | undefined }>();
  receipts = new Map<string, CommandReceipt>();
  audit = new Map<string, AuditEntry>();
  teamReads = 0;
  async runTransaction<T>(work: (tx: OrganizerTransaction) => Promise<T>): Promise<T> {
    const staged: Array<() => void> = [];
    const tx: OrganizerTransaction = {
      getMembership: async (uid) => this.members.get(uid) ?? null,
      getEvent: async (company, id) => this.events.get(`${company}/${id}`) ?? null,
      getReceipt: async (company, uid, requestId) => this.receipts.get(`${company}/${uid}_${requestId}`) ?? null,
      hasAnyRsvp: async () => false,
      hasAnyPhoto: async () => false,
      getTeams: async (company, ids) => { this.teamReads += 1; return ids.map((id) => this.teams.get(`${company}/${id}`) ?? null); },
      missingTagIds: async () => [],
      writeAudit: (company, id, entry) => { staged.push(() => this.audit.set(`${company}/${id}`, entry)); },
      createEvent: (company, id, _uid, draft, _venue, _points, teams) => {
        staged.push(() => this.events.set(`${company}/${id}`, {
          revision: 1, attendeeCount: 0, startTime: draft.startTime, endTime: draft.endTime, status: "scheduled", title: draft.title, tagIds: draft.tagIds,
          capacity: draft.capacity, costCents: draft.costCents, isOutdoor: draft.isOutdoor, coverImageURL: draft.coverImageURL,
          teamIds: teams?.teamIds ?? [], teamNames: teams?.teamNames ?? [], teamsWritten: teams,
        }));
      },
      createReceipt: (company, uid, requestId, receipt) => { staged.push(() => this.receipts.set(`${company}/${uid}_${requestId}`, receipt)); },
      updateEvent: (company, id, draft, status, next, _by, _venue, _points, teams, audience) => {
        staged.push(() => {
          const cur = this.events.get(`${company}/${id}`)!;
          this.events.set(`${company}/${id}`, { ...cur, status, revision: next, title: draft.title, ...(teams ? { teamIds: teams.teamIds, teamNames: teams.teamNames } : {}), teamsWritten: teams, audienceWritten: audience });
        });
      },
    };
    const result = await work(tx);
    staged.forEach((apply) => apply());
    return result;
  }
}

const admin: Caller = { uid: "admin", emailVerified: true, signInProvider: "google.com" };
const draftJson = (overrides: Record<string, unknown> = {}) => ({
  title: "Trivia night", description: "Teams of four.", tagIds: ["tag-games"], coverImageURL: "catalog://default/games",
  startTime: "2026-11-10T22:00:00Z", endTime: "2026-11-10T23:30:00Z",
  venue: { name: "Pub", address: "1 Main St", locality: "Pittsburgh, PA", latitude: 40.44, longitude: -79.99 },
  costCents: 500, costNote: "", capacity: 10, isOutdoor: false, ...overrides,
});
const createRequest = (extra: Record<string, unknown> = {}) => ({ contractVersion: 1, companyId: "acme", requestId: REQUEST_ID, event: draftJson(), ...extra });
const updateRequest = (extra: Record<string, unknown> = {}, revision = 1) =>
  ({ contractVersion: 1, companyId: "acme", eventId: "evt-1", expectedRevision: revision, event: draftJson(), status: "scheduled", ...extra });
const ids = (id = "evt-1") => ({ eventId: () => id });

async function failure(promise: Promise<unknown>): Promise<OrganizerError> {
  try { await promise; } catch (error) { assert.ok(error instanceof OrganizerError, String(error)); return error; }
  throw new Error("expected a failure");
}

describe("event teamIds parsing", () => {
  test("create: optional, unique ids, at most 10; absent means none", () => {
    assert.deepEqual(parseCreateEventRequest(createRequest()).teamIds, []);
    assert.deepEqual(parseCreateEventRequest(createRequest({ teamIds: ["ops", "eng"] })).teamIds, ["ops", "eng"]);
    const fields = (teamIds: unknown) => { try { parseCreateEventRequest(createRequest({ teamIds })); return []; } catch (e: any) { return [...e.fields]; } };
    assert.deepEqual(fields(["eng", "eng"]), ["teamIds"]);
    assert.deepEqual(fields(Array.from({ length: 11 }, (_, i) => `t${i}`)), ["teamIds"]);
    assert.deepEqual(fields(Array.from({ length: 10 }, (_, i) => `t${i}`)), []);
    assert.deepEqual(fields(["bad id!"]), ["teamIds"]);
    assert.deepEqual(fields("eng"), ["teamIds"]);
    assert.deepEqual(fields(null), ["teamIds"]);
  });
  test("update: absent keeps, an empty list clears", () => {
    assert.equal("teamIds" in parseUpdateEventRequest(updateRequest()), false);
    assert.deepEqual(parseUpdateEventRequest(updateRequest({ teamIds: [] })).teamIds, []);
    assert.deepEqual(parseUpdateEventRequest(updateRequest({ teamIds: ["eng"] })).teamIds, ["eng"]);
  });
  test("the receipt hash changes with teams only when there are teams", () => {
    const plain = parseCreateEventRequest(createRequest());
    assert.equal(createHashOf(plain), createHashOf({ event: plain.event }), "a company-wide create keeps the old hash");
    assert.notEqual(createHashOf(parseCreateEventRequest(createRequest({ teamIds: ["eng"] }))), createHashOf(plain));
  });
});

describe("createEventV1 with teams", () => {
  test("stores the ids and the names resolved from the catalog, in request order", async () => {
    const store = new TeamStore();
    await createEvent(store, admin, createRequest({ teamIds: ["ops", "eng"] }), ids(), clock);
    const event = store.events.get("acme/evt-1")!;
    assert.deepEqual(event.teamIds, ["ops", "eng"]);
    assert.deepEqual(event.teamNames, ["Ops", "Engineering"]);
    const audit = [...store.audit.values()][0]!;
    assert.ok(audit.changes.some(c => c.field === "teams" && c.after === "Ops, Engineering"));
  });
  test("without teams the event is company-wide (empty lists) and no team is read", async () => {
    const store = new TeamStore();
    await createEvent(store, { ...admin, uid: "organizer" }, createRequest(), ids(), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamIds, []);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamNames, []);
    assert.equal(store.teamReads, 0);
  });
  test("unknown, archived and other-company teams are TEAM_NOT_FOUND and nothing is written", async () => {
    for (const teamIds of [["nope"], ["old"], ["sales"], ["eng", "nope"]]) {
      const store = new TeamStore();
      const error = await failure(createEvent(store, admin, createRequest({ teamIds }), ids(), clock));
      assert.equal(error.reason, "TEAM_NOT_FOUND");
      assert.equal(error.code, "invalid-argument");
      assert.deepEqual([...error.fields], ["teamIds"]);
      assert.equal(store.events.size, 0);
      assert.equal(store.receipts.size, 0);
    }
  });
  test("a retry with the same requestId and teams replays; other teams are REQUEST_REUSED", async () => {
    const store = new TeamStore();
    const first = await createEvent(store, admin, createRequest({ teamIds: ["eng"] }), ids("a"), clock);
    assert.deepEqual(await createEvent(store, admin, createRequest({ teamIds: ["eng"] }), ids("b"), clock), first);
    assert.equal((await failure(createEvent(store, admin, createRequest({ teamIds: ["ops"] }), ids("c"), clock))).reason, "REQUEST_REUSED");
    assert.equal((await failure(createEvent(store, admin, createRequest(), ids("d"), clock))).reason, "REQUEST_REUSED");
  });
});

describe("updateEventV1 with teams", () => {
  async function seeded(teamIds?: string[]) {
    const store = new TeamStore();
    await createEvent(store, admin, createRequest(teamIds ? { teamIds } : {}), ids(), clock);
    return store;
  }
  test("absent teamIds keeps the teams", async () => {
    const store = await seeded(["eng"]);
    await updateEvent(store, admin, updateRequest({ event: draftJson({ title: "Renamed" }) }), clock);
    const event = store.events.get("acme/evt-1")!;
    assert.equal(event.teamsWritten, undefined);
    assert.deepEqual(event.teamIds, ["eng"]);
    assert.deepEqual(event.teamNames, ["Engineering"]);
  });
  test("a list replaces the teams and an empty list clears them, each audited", async () => {
    const store = await seeded(["eng"]);
    await updateEvent(store, admin, updateRequest({ teamIds: ["ops"] }), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamNames, ["Ops"]);
    assert.ok(store.audit.get("acme/event_update_evt-1_r2")!.changes.some(c => c.field === "teams" && c.before === "Engineering" && c.after === "Ops"));
    await updateEvent(store, admin, updateRequest({ teamIds: [] }, 2), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamIds, []);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamNames, []);
    assert.ok(store.audit.get("acme/event_update_evt-1_r3")!.changes.some(c => c.field === "teams" && c.after === null));
  });
  test("the same teams again records no team change", async () => {
    const store = await seeded(["eng"]);
    await updateEvent(store, admin, updateRequest({ teamIds: ["eng"] }), clock);
    assert.ok(!store.audit.get("acme/event_update_evt-1_r2")!.changes.some(c => c.field === "teams"));
  });
  test("an archived team is refused and the event is unchanged", async () => {
    const store = await seeded(["eng"]);
    assert.equal((await failure(updateEvent(store, admin, updateRequest({ teamIds: ["old"] }), clock))).reason, "TEAM_NOT_FOUND");
    assert.equal(store.events.get("acme/evt-1")!.revision, 1);
    assert.deepEqual(store.events.get("acme/evt-1")!.teamIds, ["eng"]);
  });
});

describe("event audience", () => {
  test("['all'] without teams, else the teamIds in order (a copy)", () => {
    assert.deepEqual(eventAudience([]), [AUDIENCE_ALL]);
    assert.deepEqual(eventAudience(undefined), ["all"]);
    const ids = ["ops", "eng"];
    const audience = eventAudience(ids);
    assert.deepEqual(audience, ["ops", "eng"]);
    assert.notEqual(audience, ids);
  });
  test("every update passes the audience of the teams the event has after the write", async () => {
    const store = new TeamStore();
    await createEvent(store, admin, createRequest({ teamIds: ["eng"] }), ids(), clock);
    await updateEvent(store, admin, updateRequest({ event: draftJson({ title: "Renamed" }) }), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.audienceWritten, ["eng"], "absent teamIds keeps the teams and their audience");
    await updateEvent(store, admin, updateRequest({ teamIds: ["ops", "eng"] }, 2), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.audienceWritten, ["ops", "eng"]);
    await updateEvent(store, admin, updateRequest({ teamIds: [] }, 3), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.audienceWritten, ["all"]);
  });
  test("a legacy event without teamIds gets ['all'] on its next update", async () => {
    const store = new TeamStore();
    await createEvent(store, admin, createRequest(), ids(), clock);
    const legacy = { ...store.events.get("acme/evt-1")! };
    delete (legacy as { teamIds?: string[] }).teamIds; delete (legacy as { teamNames?: string[] }).teamNames;
    store.events.set("acme/evt-1", legacy);
    await updateEvent(store, admin, updateRequest({ status: "cancelled" }), clock);
    assert.deepEqual(store.events.get("acme/evt-1")!.audienceWritten, ["all"]);
  });
});

test("stored audience checks: organizers, ['all'], or a shared team", () => {
  assert.deepEqual(storedAudience({}), ["all"]);
  assert.deepEqual(storedAudience({ audience: ["team_a"] }), ["team_a"]);
  assert.deepEqual(storedAudience({ audience: "all" }), []);
  assert.deepEqual(storedAudience({ audience: ["team_a", 3] }), []);
  const team = { audience: ["team_a", "team_b"] };
  assert.equal(memberInAudience(team, { role: "member", teamIds: ["team_b"] }), true);
  assert.equal(memberInAudience(team, { role: "member", teamIds: ["team_c"] }), false);
  assert.equal(memberInAudience(team, { role: "member" }), false);
  assert.equal(memberInAudience(team, { role: "member", teamIds: "team_a" }), false);
  assert.equal(memberInAudience(team, { role: "organizer" }), true);
  assert.equal(memberInAudience(team, { role: "admin" }), true);
  assert.equal(memberInAudience(team, null), false);
  assert.equal(memberInAudience({ audience: ["all"] }, { role: "member" }), true);
  assert.equal(memberInAudience({ audience: 7 }, { role: "member", teamIds: ["all"] }), false);
});
