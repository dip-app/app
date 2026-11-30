import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { listMembers } from "../../functions/src/modules/admin/application/members";
import { listRoster } from "../../functions/src/modules/admin/application/roster";
import { AdminError } from "../../functions/src/modules/admin/domain/errors";
import { MAX_PAGE_TOKEN, decodeSortCursor, encodeSortCursor } from "../../functions/src/modules/admin/domain/listSort";
import { caller, makeDeps, seedCompany, type FakeAdminStore } from "./helpers/adminFakes";

const base = { contractVersion: 1, companyId: "alpha" };
const admin = caller("admin1");
const organizer = caller("org1");

async function fails(promise: Promise<unknown>, code: string, reason: string, fields?: string[]) {
  await assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof AdminError, String(e));
    assert.equal(e.code, code);
    assert.equal(e.reason, reason);
    if (fields) assert.deepEqual(e.fields, fields);
    return true;
  });
}

/** Follows every page of a sorted list and returns the ids in the order they were handed out. */
async function walk(call: (token?: string) => Promise<{ ids: string[]; next?: string | undefined }>): Promise<string[]> {
  const seen: string[] = [];
  let token: string | undefined;
  for (let page = 0; page < 50; page++) {
    const { ids, next } = await call(token);
    seen.push(...ids);
    token = next;
    if (!token) return seen;
  }
  throw new Error("did not finish");
}

/** 30 extra members in two name groups that tie (same display name), plus varied points. */
function seedTies(store: FakeAdminStore) {
  for (let i = 0; i < 30; i++) {
    const id = `z${String(i).padStart(2, "0")}`;
    store.seed(`users/${id}`, { ...store.get("users/m3")!, displayName: i % 2 ? "Sam Same" : "Kim Same", email: `${id}@alpha.test`, pointsBalance: i % 5 });
  }
}

const alphaMembers = (store: FakeAdminStore) => store.children("users").filter(u => u.data.companyId === "alpha");

describe("listMembersV1 sort", () => {
  test("orders the whole directory by name across pages, ties by id, in both directions", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedTies(store);
    const expected = alphaMembers(store).map(u => ({ id: u.id, name: u.data.displayName as string }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1)).map(u => u.id);
    const pages = (sortDirection: "asc" | "desc") => walk(async token => {
      const r = await listMembers(deps, admin, { ...base, pageSize: 4, sortBy: "displayName", sortDirection, ...(token ? { pageToken: token } : {}) });
      return { ids: r.members.map(m => m.userId), next: r.nextPageToken };
    });
    assert.deepEqual(await pages("asc"), expected, "every member exactly once, in name order");
    assert.deepEqual(await pages("desc"), [...expected].reverse());
  });

  test("the cursor holds its place when rows are added before it between pages", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedTies(store);
    const first = await listMembers(deps, admin, { ...base, pageSize: 5, sortBy: "displayName" });
    const before = first.members.map(m => m.userId);
    // Someone who sorts first joins while the admin reads page one: the next page neither repeats nor skips anyone.
    store.seed("users/aaa", { ...store.get("users/m3")!, displayName: "Aaron Early", email: "aaron@alpha.test" });
    const rest = await walk(async token => {
      const r = await listMembers(deps, admin, { ...base, pageSize: 5, sortBy: "displayName", pageToken: token ?? first.nextPageToken });
      return { ids: r.members.map(m => m.userId), next: r.nextPageToken };
    });
    const all = [...before, ...rest];
    assert.equal(new Set(all).size, all.length, "no duplicates");
    assert.equal(all.length, alphaMembers(store).length - 1, "only the late row before the cursor is missing");
  });

  test("sorts by points for admins (most first), keeps the filters and never mixes companies", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedTies(store);
    store.seed("users/bo", { ...store.get("users/bo")!, pointsBalance: 99999 });
    const ids = await walk(async token => {
      const r = await listMembers(deps, admin, { ...base, pageSize: 3, role: "member", sortBy: "pointsBalance", sortDirection: "desc", ...(token ? { pageToken: token } : {}) });
      assert.ok(r.members.every(m => m.role === "member"));
      return { ids: r.members.map(m => m.userId), next: r.nextPageToken };
    });
    assert.ok(!ids.includes("bo") && !ids.includes("bea"), "another company's members never appear");
    const points = ids.map(id => store.get(`users/${id}`)!.pointsBalance as number);
    assert.deepEqual(points, [...points].sort((a, b) => b - a));
    assert.equal(ids[0], "m1");
  });

  test("organizers cannot order by points (it would reveal balances); name order is fine", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    await fails(listMembers(deps, organizer, { ...base, sortBy: "pointsBalance" }), "permission-denied", "INSUFFICIENT_ROLE");
    const byName = await listMembers(deps, organizer, { ...base, sortBy: "displayName" });
    assert.equal(byName.members[0]!.displayName, "Abe Admin");
    assert.ok(byName.members.every(m => m.pointsBalance === undefined));
  });

  test("auth: no caller, members and other companies are denied", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    await fails(listMembers(deps, null, { ...base, sortBy: "displayName" }), "unauthenticated", "UNAUTHENTICATED");
    await fails(listMembers(deps, caller("m1"), { ...base, sortBy: "displayName" }), "permission-denied", "INSUFFICIENT_ROLE");
    await fails(listMembers(deps, caller("bo"), { ...base, sortBy: "displayName" }), "permission-denied", "COMPANY_MISMATCH");
  });

  test("rejects fields outside the allowlist, a direction without a field and a token from another sort", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedTies(store);
    await fails(listMembers(deps, admin, { ...base, sortBy: "email" }), "invalid-argument", "VALIDATION_FAILED", ["sortBy"]);
    await fails(listMembers(deps, admin, { ...base, sortBy: "displayName", sortDirection: "down" }), "invalid-argument", "VALIDATION_FAILED", ["sortDirection"]);
    await fails(listMembers(deps, admin, { ...base, sortDirection: "desc" }), "invalid-argument", "VALIDATION_FAILED", ["sortDirection"]);
    const page = await listMembers(deps, admin, { ...base, pageSize: 3, sortBy: "displayName" });
    assert.ok(page.nextPageToken);
    await fails(listMembers(deps, admin, { ...base, sortBy: "displayName", sortDirection: "desc", pageToken: page.nextPageToken }), "invalid-argument", "VALIDATION_FAILED", ["pageToken"]);
    await fails(listMembers(deps, admin, { ...base, sortBy: "displayName", pageToken: "m1" }), "invalid-argument", "VALIDATION_FAILED", ["pageToken"]);
  });

  test("without sortBy the list keeps its id order and id token", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    const r = await listMembers(deps, admin, { ...base, pageSize: 3 });
    assert.deepEqual(r.members.map(m => m.userId), ["admin1", "admin2", "deact"]);
    assert.equal(r.nextPageToken, "deact");
  });

  test("a very long name pages with an id-only cursor, which must name a row of the caller's company", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    const long = `Abe ${"x".repeat(300)}`;
    store.seed("users/admin2", { ...store.get("users/admin2")!, displayName: long });
    const page = await listMembers(deps, admin, { ...base, pageSize: 1, sortBy: "displayName" });
    assert.equal(page.members[0]!.userId, "admin2");
    assert.ok(page.nextPageToken && page.nextPageToken.length <= MAX_PAGE_TOKEN);
    assert.deepEqual(decodeSortCursor(page.nextPageToken, { field: "displayName", direction: "asc" }), { ref: "admin2" });
    const next = await listMembers(deps, admin, { ...base, pageSize: 1, sortBy: "displayName", pageToken: page.nextPageToken });
    assert.equal(next.members[0]!.userId, "admin1");
    // A forged id-only cursor pointing at another company's member is refused, not used as a position.
    const forged = encodeSortCursor({ field: "displayName", direction: "asc" }, { value: "x".repeat(400), id: "bo" });
    await fails(listMembers(deps, admin, { ...base, sortBy: "displayName", pageToken: forged }), "invalid-argument", "VALIDATION_FAILED", ["pageToken"]);
  });
});

describe("listRosterV1 sort", () => {
  function seedRoster(store: FakeAdminStore) {
    for (let i = 0; i < 25; i++) {
      store.seed(`companies/alpha/roster/r${String(i).padStart(2, "0")}`, {
        companyId: "alpha", email: `r${i}@alpha.test`, displayName: `Person ${String.fromCharCode(90 - (i % 7))}`, role: "member", teamIds: [], workLocation: "",
        department: "", jobTitle: "", status: i % 4 === 0 ? "revoked" : "invited", createdAt: new Date(Date.UTC(2030, 0, 1 + (i % 6))),
      });
    }
    store.seed("companies/beta/roster/x1", { companyId: "beta", email: "x@beta.test", displayName: "Aaa Beta", role: "member", teamIds: [], status: "invited", createdAt: new Date(Date.UTC(2020, 0, 1)) });
  }

  test("orders by date added (newest first) and by name across pages, filters kept, ties by id", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedRoster(store);
    const invited = store.children("companies/alpha/roster").filter(e => e.data.status === "invited");
    const pages = (sortBy: string, sortDirection: "asc" | "desc") => walk(async token => {
      const r = await listRoster(deps, admin, { ...base, state: "invited", pageSize: 4, sortBy, sortDirection, ...(token ? { pageToken: token } : {}) });
      assert.ok(r.entries.every(e => e.status === "invited"));
      return { ids: r.entries.map(e => e.id), next: r.nextPageToken };
    });
    const at = (id: string) => (store.get(`companies/alpha/roster/${id}`)!.createdAt as Date).getTime();
    const newest = invited.map(e => e.id).sort((a, b) => at(b) - at(a) || (a < b ? 1 : -1));
    assert.deepEqual(await pages("createdAt", "desc"), newest);
    const name = (id: string) => store.get(`companies/alpha/roster/${id}`)!.displayName as string;
    const byName = invited.map(e => e.id).sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : a < b ? -1 : 1));
    assert.deepEqual(await pages("displayName", "asc"), byName);
    assert.ok(!(await pages("displayName", "asc")).includes("x1"), "another company's roster never appears");
  });

  test("auth denial, an unknown field and a stale cursor", async () => {
    const { deps, store } = makeDeps();
    seedCompany(store);
    seedRoster(store);
    await fails(listRoster(deps, organizer, { ...base, sortBy: "createdAt" }), "permission-denied", "INSUFFICIENT_ROLE");
    await fails(listRoster(deps, caller("bo"), { ...base, sortBy: "createdAt" }), "permission-denied", "COMPANY_MISMATCH");
    await fails(listRoster(deps, admin, { ...base, sortBy: "pointsBalance" }), "invalid-argument", "VALIDATION_FAILED", ["sortBy"]);
    // An id-only cursor for an entry that is gone: the client starts again instead of paging from a guess.
    const gone = encodeSortCursor({ field: "displayName", direction: "asc" }, { value: "y".repeat(400), id: "nope" });
    await fails(listRoster(deps, admin, { ...base, sortBy: "displayName", pageToken: gone }), "invalid-argument", "VALIDATION_FAILED", ["pageToken"]);
  });
});

describe("sort cursor", () => {
  test("round-trips text, numbers and times and is bound to its sort", () => {
    const sort = { field: "createdAt", direction: "desc" } as const;
    const at = new Date("2030-01-02T03:04:05.678Z");
    assert.deepEqual(decodeSortCursor(encodeSortCursor(sort, { value: at, id: "r1" }), sort), { value: at, id: "r1" });
    assert.deepEqual(decodeSortCursor(encodeSortCursor(sort, { value: 7, id: "r1" }), sort), { value: 7, id: "r1" });
    assert.deepEqual(decodeSortCursor(encodeSortCursor(sort, { value: "Zoë", id: "r1" }), sort), { value: "Zoë", id: "r1" });
    assert.equal(decodeSortCursor(encodeSortCursor(sort, { value: 7, id: "r1" }), { ...sort, direction: "asc" }), null);
    assert.equal(decodeSortCursor("not a token!", sort), null);
    assert.equal(decodeSortCursor(Buffer.from(JSON.stringify(["createdAt", "desc", "s", 1, "../x"])).toString("base64url"), sort), null);
  });
});
