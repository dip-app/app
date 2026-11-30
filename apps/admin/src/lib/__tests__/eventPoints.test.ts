import { describe, expect, it } from "vitest";
import { pointsError, pointsPayload } from "../../components/EventPoints";
import { type KeyValueStore, createMockApi } from "../api";
import { ApiError, type EventDraft, emptyDraft, pointsLocked } from "../contract";

const NOW = new Date("2026-11-03T12:00:00Z");

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

const draft = (overrides: Partial<EventDraft> = {}): EventDraft => ({
  ...emptyDraft(), title: "Bouldering", description: "Short walls.", coverImageURL: "catalog://default/games",
  startTime: "2026-11-10T22:00:00.000Z", endTime: "2026-11-11T00:00:00.000Z",
  venue: { name: "Gym", address: "1 Main St", locality: "Pittsburgh, PA", latitude: 40.44, longitude: -79.99 }, capacity: 10, ...overrides,
});

async function api(now = NOW) {
  const store = memoryStore();
  const mock = createMockApi(store, () => now);
  await mock.signIn("admin");
  return { mock, store };
}

describe("points payload", () => {
  const dipbot = { pointsValue: 35, pointsSource: "dipbot" as const };
  it("sends nothing to keep, null to hand back to Dipbot and a number to override", () => {
    expect(pointsPayload({ mode: "keep" }, dipbot)).toBeUndefined();
    expect(pointsPayload({ mode: "dipbot" }, dipbot)).toBeNull();
    expect(pointsPayload({ mode: "set", text: " 50 " }, dipbot)).toBe(50);
    expect(pointsPayload({ mode: "set", text: "35" }, dipbot)).toBe(35);
    expect(pointsPayload({ mode: "set", text: "35" }, { pointsValue: 35, pointsSource: "admin" })).toBeUndefined();
  });
  it("accepts whole numbers from 0 to 200 only", () => {
    for (const ok of ["0", "15", "200"]) expect(pointsError({ mode: "set", text: ok })).toBeNull();
    for (const bad of ["", "-5", "201", "12.5", "ten"]) expect(pointsError({ mode: "set", text: bad })).toMatch(/0 to 200/);
    expect(pointsError({ mode: "keep" })).toBeNull();
  });
  it("locks once the event has started", () => {
    expect(pointsLocked({ startTime: "2026-11-03T12:00:00Z" }, NOW)).toBe(true);
    expect(pointsLocked({ startTime: "2026-11-03T12:01:00Z" }, NOW)).toBe(false);
  });
});

describe("mock api points (mirrors updateEventV1)", () => {
  it("a new event gets Dipbot's points, or the draft's suggestion", async () => {
    const { mock } = await api();
    const plain = await mock.getEvent((await mock.createEvent("11111111-1111-4111-8111-111111111111", draft())).eventId);
    expect([plain.pointsValue > 0, plain.pointsSource]).toEqual([true, "dipbot"]);
    const suggested = await mock.getEvent((await mock.createEvent("22222222-2222-4222-8222-222222222222", draft({ title: "Other" }), { suggestedPoints: 45 })).eventId);
    expect([suggested.pointsValue, suggested.pointsSource]).toEqual([45, "dipbot"]);
  });
  it("overrides, hands back to Dipbot and validates the range", async () => {
    const { mock } = await api();
    const { eventId } = await mock.createEvent("33333333-3333-4333-8333-333333333333", draft());
    await mock.updateEvent(eventId, 1, draft(), "scheduled", 80);
    expect((await mock.getEvent(eventId)).pointsSource).toBe("admin");
    await mock.updateEvent(eventId, 2, draft(), "scheduled", null);
    expect((await mock.getEvent(eventId)).pointsSource).toBe("dipbot");
    const failure = await mock.updateEvent(eventId, 3, draft(), "scheduled", 500).catch((e: unknown) => e);
    expect(failure instanceof ApiError && failure.fields.pointsValue).toBeTruthy();
  });
  it("refuses a points change after the start with POINTS_LOCKED, other edits still save", async () => {
    const { mock, store } = await api();
    const { eventId } = await mock.createEvent("44444444-4444-4444-8444-444444444444", draft());
    const later = createMockApi(store, () => new Date("2026-11-10T23:00:00Z"));
    const failure = await later.updateEvent(eventId, 1, draft(), "scheduled", 80).catch((e: unknown) => e);
    expect(failure instanceof ApiError ? [failure.code, failure.reason] : null).toEqual(["failed-precondition", "POINTS_LOCKED"]);
    await later.updateEvent(eventId, 1, draft({ title: "Renamed" }), "scheduled");
    expect((await later.getEvent(eventId)).title).toBe("Renamed");
  });
});
