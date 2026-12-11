import { describe, expect, it } from "vitest";
import { filterTeams, moveActive, sameTeams, selectedTeams, toggleTeam } from "../teamPicker";
import { parseTeams } from "../dipbotScope";
import { buildPickRequest } from "../covers";
import { saveAiDraft, takeAiDraft } from "../ideas";
import { scopeFields, teamCountsFromWire } from "../adminLive";
import { mockTeamCounts } from "../teamCountsMock";
import { eventSnapshot, parseEventSnapshot, restoreEvent } from "../formDraftSnapshots";
import { emptyDraft, normalizeDraft } from "../contract";
import { wireDraft } from "../firebaseAdapter";

const TEAMS = [
  { id: "t-eng", name: "Engineering" }, { id: "t-design", name: "Design" }, { id: "t-sales", name: "Sales" },
  { id: "t-mkt", name: "Marketing" }, { id: "t-people", name: "People Ops" }, { id: "t-cs", name: "Customer Success" },
  { id: "t-es", name: "Diseño Gráfico" },
];

describe("filterTeams", () => {
  it("lists every team for an empty query, in the company's order", () => {
    expect(filterTeams(TEAMS, "  ").map((t) => t.id)).toEqual(TEAMS.map((t) => t.id));
  });
  it("ranks name starts first, then word starts, then any match; case and accents ignored", () => {
    expect(filterTeams(TEAMS, "s").map((t) => t.name)).toEqual(["Sales", "Customer Success", "Design", "People Ops", "Diseño Gráfico"]);
    expect(filterTeams(TEAMS, "ops").map((t) => t.name)).toEqual(["People Ops"]);
    expect(filterTeams(TEAMS, "DISENO").map((t) => t.name)).toEqual(["Diseño Gráfico"]);
    expect(filterTeams(TEAMS, "grafico").map((t) => t.name)).toEqual(["Diseño Gráfico"]);
    expect(filterTeams(TEAMS, "zzz")).toEqual([]);
  });
});

describe("selection helpers", () => {
  it("toggles in place, keeps selection order and drops ids the company no longer has", () => {
    expect(toggleTeam([], "t-eng")).toEqual(["t-eng"]);
    expect(toggleTeam(["t-eng", "t-sales"], "t-eng")).toEqual(["t-sales"]);
    expect(toggleTeam(["t-sales"], "t-eng")).toEqual(["t-sales", "t-eng"]);
    expect(selectedTeams(TEAMS, ["t-sales", "gone", "t-eng"]).map((t) => t.id)).toEqual(["t-sales", "t-eng"]);
    expect(sameTeams(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameTeams(["a"], ["a", "b"])).toBe(false);
    expect(sameTeams(undefined, [])).toBe(true);
  });
  it("moves the active option with wrap-around", () => {
    expect(moveActive(-1, 3, "ArrowDown")).toBe(0);
    expect(moveActive(-1, 3, "ArrowUp")).toBe(2);
    expect(moveActive(2, 3, "ArrowDown")).toBe(0);
    expect(moveActive(0, 3, "ArrowUp")).toBe(2);
    expect(moveActive(1, 3, "End")).toBe(2);
    expect(moveActive(1, 0, "ArrowDown")).toBe(-1);
  });
});

describe("team scope on the wire", () => {
  it("sends teamIds only when some are chosen", () => {
    expect(scopeFields(undefined)).toEqual({});
    expect(scopeFields([])).toEqual({});
    expect(scopeFields(["a", "a", "", "b"])).toEqual({ teamIds: ["a", "b"] });
  });
  it("reads team interest counts defensively", () => {
    expect(teamCountsFromWire({ counts: { "tag-a": 3, "tag-b": -1, "tag-c": "x", "tag-d": 2.6 }, memberCount: 12 })).toEqual({ counts: { "tag-a": 3, "tag-d": 3 }, memberCount: 12 });
    expect(teamCountsFromWire({})).toEqual({ counts: {}, memberCount: 0 });
    // The callable's list form: tags nobody picked are left out.
    expect(teamCountsFromWire({ counts: [{ tagId: "tag-a", memberCount: 4 }, { tagId: "", memberCount: 1 }, { tagId: "tag-b" }], memberCount: 9 })).toEqual({ counts: { "tag-a": 4 }, memberCount: 9 });
  });
  it("Let Dipbot choose carries the event's teams", () => {
    expect(buildPickRequest({ title: "Trivia", teamIds: ["t-eng", "t-eng", "bad id!"] })).toMatchObject({ title: "Trivia", teamIds: ["t-eng"] });
    expect(buildPickRequest({ title: "Trivia" })).not.toHaveProperty("teamIds");
  });
  it("events send teamIds only when the draft has them ([] clears on update)", () => {
    expect(normalizeDraft(emptyDraft())).not.toHaveProperty("teamIds");
    expect(normalizeDraft({ ...emptyDraft(), teamIds: [] }).teamIds).toEqual([]);
    expect(normalizeDraft({ ...emptyDraft(), teamIds: ["a", "a", "b"] }).teamIds).toEqual(["a", "b"]);
  });
  it("the event callables get teamIds next to the draft, never inside it", () => {
    const wire = wireDraft({ ...emptyDraft(), title: "T", teamIds: ["a"] });
    expect(wire.teamIds).toEqual(["a"]);
    expect(wire.event).not.toHaveProperty("teamIds");
    expect(wireDraft({ ...emptyDraft(), teamIds: [] }).teamIds).toEqual([]);
    expect(wireDraft(emptyDraft())).not.toHaveProperty("teamIds");
  });
});

describe("the scope travels with Dipbot drafts and form drafts", () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  const draft = { title: "Trivia", description: "Fun", tagIds: [], coverImageURL: "", costCents: 0, costNote: "", capacity: 20, isOutdoor: false } as never;
  it("a Dipbot draft opened in the editor keeps its teams", () => {
    const store = memory();
    saveAiDraft(store, draft, 1000, "dipbot", ["t-eng", "t-design"]);
    expect(takeAiDraft(store, 1000)?.teamIds).toEqual(["t-eng", "t-design"]);
    saveAiDraft(store, draft, 1000);
    expect(takeAiDraft(store, 1000)).not.toHaveProperty("teamIds");
  });
  it("the stored Dipbot scope is a clean list", () => {
    expect(parseTeams(null)).toEqual([]);
    expect(parseTeams("not json")).toEqual([]);
    expect(parseTeams(JSON.stringify(["a", 3, "a", "", "b"]))).toEqual(["a", "b"]);
  });
  it("the New event autosave keeps the teams, and teams alone are worth keeping", () => {
    const snap = eventSnapshot({ ...emptyDraft(), teamIds: ["t-eng"] }, "", null);
    const parsed = parseEventSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(parsed?.teamIds).toEqual(["t-eng"]);
    expect(restoreEvent(parsed!).draft.teamIds).toEqual(["t-eng"]);
    expect(parseEventSnapshot(JSON.parse(JSON.stringify(eventSnapshot(emptyDraft(), "", null))))).toBeNull();
  });
});

describe("demo team counts", () => {
  it("count active members of the teams once each, and differ by team", () => {
    const members = [
      { id: "a", teamIds: ["t1"], status: "active" }, { id: "b", teamIds: ["t1", "t2"], status: "active" },
      { id: "c", teamIds: ["t2"], status: "deactivated" }, { id: "d", teamIds: [], status: "active" },
    ];
    expect(mockTeamCounts(members, ["t1", "t2"]).memberCount).toBe(2);
    expect(mockTeamCounts(members, ["t2"]).memberCount).toBe(1);
    const all = mockTeamCounts(members, ["t1"]);
    expect(Object.values(all.counts).every((n) => n >= 0 && n <= 2)).toBe(true);
  });
});
