import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { AdminError } from "../../functions/src/modules/admin/domain/errors";
import { getEventIdeaContext } from "../../functions/src/modules/ai/application/context";
import { generateEventDrafts } from "../../functions/src/modules/ai/application/generate";
import { getDipbotIdeas, type IdeasDeps } from "../../functions/src/modules/ai/application/ideas";
import type { AgentModelPort, AgentTurnOutcome, AgentTurnRequest, AiDeps, DecisionRequest, DecisionResult, LlmUsage } from "../../functions/src/modules/ai/application/ports";
import { getEventIdeaSuggestions, type SuggestionDeps } from "../../functions/src/modules/ai/application/suggestions";
import { getTeamInterestCounts } from "../../functions/src/modules/ai/application/teamInterests";
import { resolveTeamScope, scopedSources } from "../../functions/src/modules/ai/application/teamScope";
import type { ModelIdea } from "../../functions/src/modules/ai/domain/ideaTypes";
import { suggestionState } from "../../functions/src/modules/ai/domain/suggestions";
import { countTeamMembers, teamPlanningLine, teamScopeKey } from "../../functions/src/modules/ai/domain/teamScope";
import { DEFAULT_TAGS } from "../../functions/src/modules/ai/infrastructure/firestoreSources";
import { ScriptedDecisions, ScriptedLlm, benignDecision } from "../../functions/src/modules/ai/infrastructure/fakes";
import type { SuggestionsStore } from "../../functions/src/modules/suggestions/application/ports";
import { NOW, caller, seedCompany, FakeAdminStore } from "./helpers/adminFakes";
import { JEV_USAGE, MemoryCatalog, MemoryInterests, MemoryThemes, SETTINGS, blockOf, decision, drafts, request } from "./helpers/aiFakes";

const ENG = "team_eng";
const OPS = "team_ops";
const OLD = "team_old";

/** Alpha with teams: 6 active Engineering members who like fitness (one also games), 2 Ops members, and people who never count. */
function seedTeams(store: FakeAdminStore) {
  seedCompany(store);
  store.seed(`companies/alpha/teams/${ENG}`, { companyId: "alpha", name: "Engineering", archived: false });
  store.seed(`companies/alpha/teams/${OPS}`, { companyId: "alpha", name: "Ops", archived: false });
  store.seed(`companies/alpha/teams/${OLD}`, { companyId: "alpha", name: "Old team", archived: true });
  store.seed(`companies/beta/teams/team_beta`, { companyId: "beta", name: "Beta team", archived: false });
  const member = (id: string, companyId: string, teamIds: string[], interestTagIds: string[], extra: Record<string, unknown> = {}) =>
    store.seed(`users/${id}`, { companyId, role: "member", displayName: id, email: `${id}@x.test`, teamIds, interestTagIds, ...extra });
  for (let i = 1; i <= 6; i++) member(`eng${i}`, "alpha", [ENG], i === 1 ? ["tag-fitness", "tag-games", "tag-fitness"] : ["tag-fitness"]);
  member("ops1", "alpha", [OPS], ["tag-games"]);
  member("both", "alpha", [ENG, OPS], ["tag-music"]);
  member("gone", "alpha", [ENG], ["tag-fitness"], { status: "deactivated" });
  member("invited", "alpha", [ENG], ["tag-fitness"], { status: "invited" });
  // Same team id in another company: never counted for alpha.
  member("beta1", "beta", [ENG], ["tag-fitness"]);
}

const fails = (promise: Promise<unknown>, reason: string, code?: string) => assert.rejects(promise, (e: unknown) => {
  assert.ok(e instanceof AdminError, String(e));
  assert.equal(e.reason, reason);
  if (code) assert.equal(e.code, code);
  return true;
});

describe("team scope domain", () => {
  test("counts only active same-company members in any of the teams, each interest once per member", () => {
    const docs = [
      { companyId: "alpha", teamIds: ["a"], interestTagIds: ["x", "x", "y"] },
      { companyId: "alpha", teamIds: ["b", "c"], interestTagIds: ["x"], status: "active" },
      { companyId: "alpha", teamIds: ["c"], interestTagIds: ["x"] },
      { companyId: "alpha", teamIds: ["a"], interestTagIds: ["x"], status: "deactivated" },
      { companyId: "alpha", teamIds: ["a"], interestTagIds: ["x"], status: "invited" },
      { companyId: "beta", teamIds: ["a"], interestTagIds: ["x"] },
      { companyId: "alpha", interestTagIds: ["x"] },
      null, "junk",
    ];
    const stats = countTeamMembers(docs, "alpha", ["a", "b"]);
    assert.equal(stats.memberCount, 2);
    assert.deepEqual([...stats.counts.entries()], [["x", 2], ["y", 1]]);
  });
  test("the scope key is empty company-wide and ignores order", () => {
    assert.equal(teamScopeKey([]), "");
    assert.equal(teamScopeKey(["b", "a"]), teamScopeKey(["a", "b"]));
    assert.notEqual(teamScopeKey(["a"]), teamScopeKey(["a", "b"]));
    assert.match(teamScopeKey(["a"]), /^t[0-9a-f]{20}$/);
  });
  test("the planning line names the teams and is absent company-wide", () => {
    assert.equal(teamPlanningLine({ teamIds: [], teamNames: [] }), null);
    assert.match(teamPlanningLine({ teamIds: ["a"], teamNames: ["Engineering"] })!, /^Planning for team: Engineering\./);
    assert.match(teamPlanningLine({ teamIds: ["a", "b"], teamNames: ["Eng", "Ops\u0000\n"] })!, /^Planning for teams: Eng, Ops\./);
  });
  test("suggestion state carries the planning line only when scoped", () => {
    const facts = { interests: [], theme: null, past: null, catalog: DEFAULT_TAGS };
    assert.doesNotMatch(suggestionState(facts), /Planning for/);
    assert.match(suggestionState({ ...facts, teamNames: ["Engineering"] }), /Planning for team: Engineering/);
  });
});

describe("resolveTeamScope and scopedSources", () => {
  test("unknown, archived and other-company teams are TEAM_NOT_FOUND; empty is company-wide", async () => {
    const store = new FakeAdminStore();
    seedTeams(store);
    const resolve = (ids: string[] | undefined) => store.runReadOnly(tx => resolveTeamScope(tx, "alpha", ids));
    assert.deepEqual(await resolve(undefined), { teamIds: [], teamNames: [] });
    assert.deepEqual(await resolve([]), { teamIds: [], teamNames: [] });
    assert.deepEqual(await resolve([OPS, ENG]), { teamIds: [OPS, ENG], teamNames: ["Ops", "Engineering"] });
    for (const bad of [["nope"], [OLD], ["team_beta"], [ENG, "nope"]]) await fails(resolve(bad), "TEAM_NOT_FOUND", "invalid-argument");
  });
  test("company-wide keeps the stored source; a team scope computes from member documents once", async () => {
    const store = new FakeAdminStore();
    seedTeams(store);
    const stored = new MemoryInterests([{ tagId: "tag-fitness", memberCount: 99 }]);
    assert.equal(scopedSources(store, stored, { teamIds: [], teamNames: [] }).interests, stored);
    const scoped = scopedSources(store, stored, { teamIds: [OPS], teamNames: ["Ops"] });
    assert.deepEqual(await scoped.interests.countsFor("alpha"), [{ tagId: "tag-games", memberCount: 1 }, { tagId: "tag-music", memberCount: 1 }]);
    assert.equal(await scoped.memberCount("alpha"), 2);
    assert.deepEqual(stored.asked, []);
  });
});

function aiRig() {
  const store = new FakeAdminStore();
  seedTeams(store);
  store.seed("companies/alpha/aiSettings/current", { enabled: true });
  const interests = new MemoryInterests([{ tagId: "tag-games", memberCount: 30 }]);
  const deps: AiDeps = {
    store, llm: new ScriptedLlm([]), decisions: new ScriptedDecisions([]), interests, catalog: new MemoryCatalog(), themes: new MemoryThemes(null),
    settings: SETTINGS, now: () => NOW,
  };
  return { store, interests, deps };
}

describe("getEventIdeaContextV1 with teamIds", () => {
  test("interest buckets come from the team members only and the scope is echoed", async () => {
    const r = aiRig();
    const out = await getEventIdeaContext(r.deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", teamIds: [ENG] });
    // 6 active Engineering members like fitness (eng1..6); "both" likes music (under 5, suppressed); deactivated and invited never count.
    assert.deepEqual(out.topInterests, [{ tagId: "tag-fitness", bucket: "5-9" }]);
    assert.ok(out.thinInterestTagIds.includes("tag-games"));
    assert.deepEqual(r.interests.asked, [], "company-wide stats are not used");
    assert.deepEqual((out as { teamIds?: string[] }).teamIds, [ENG]);
    assert.deepEqual((out as { teamNames?: string[] }).teamNames, ["Engineering"]);
  });
  test("without teamIds (or with an empty list) the answer is exactly the company-wide one", async () => {
    const r = aiRig();
    const plain = await getEventIdeaContext(r.deps, caller("admin1"), { contractVersion: 1, companyId: "alpha" });
    const empty = await getEventIdeaContext(r.deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", teamIds: [] });
    assert.deepEqual(empty, plain);
    assert.deepEqual(plain.topInterests, [{ tagId: "tag-games", bucket: "20+" }]);
    assert.equal("teamIds" in plain, false);
  });
  test("bad scopes are refused before any read", async () => {
    const r = aiRig();
    const ctx = (teamIds: unknown) => getEventIdeaContext(r.deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", teamIds });
    await fails(ctx([OLD]), "TEAM_NOT_FOUND");
    await fails(ctx(["team_beta"]), "TEAM_NOT_FOUND");
    await fails(ctx([ENG, ENG]), "VALIDATION_FAILED");
    await fails(ctx(Array.from({ length: 11 }, (_, i) => `t${i}`)), "VALIDATION_FAILED");
    await fails(ctx("team_eng"), "VALIDATION_FAILED");
    await fails(getEventIdeaContext(r.deps, caller("m1"), { contractVersion: 1, companyId: "alpha", teamIds: [ENG] }), "INSUFFICIENT_ROLE");
  });
});

describe("getTeamInterestCountsV1", () => {
  const req = (teamIds: unknown, companyId = "alpha") => ({ contractVersion: 1, companyId, teamIds });
  test("organizers and admins get exact catalog counts for the teams' active members", async () => {
    const r = aiRig();
    const out = await getTeamInterestCounts(r.deps, caller("org1"), req([ENG, OPS]));
    assert.deepEqual(out, {
      contractVersion: 1, teamIds: [ENG, OPS], teamNames: ["Engineering", "Ops"], memberCount: 8,
      counts: [{ tagId: "tag-fitness", memberCount: 6 }, { tagId: "tag-games", memberCount: 2 }, { tagId: "tag-music", memberCount: 1 }],
    });
    assert.deepEqual((await getTeamInterestCounts(r.deps, caller("admin1"), req([OPS]))).memberCount, 2);
  });
  test("tags outside the catalog are left out", async () => {
    const r = aiRig();
    r.store.seed("users/eng7", { companyId: "alpha", role: "member", displayName: "x", teamIds: [ENG], interestTagIds: ["not-a-tag"] });
    const out = await getTeamInterestCounts(r.deps, caller("admin1"), req([ENG]));
    assert.equal(out.memberCount, 8);
    assert.ok(out.counts.every(c => c.tagId !== "not-a-tag"));
  });
  test("auth, tenant and validation", async () => {
    const r = aiRig();
    await fails(getTeamInterestCounts(r.deps, null, req([ENG])), "UNAUTHENTICATED");
    await fails(getTeamInterestCounts(r.deps, caller("m1"), req([ENG])), "INSUFFICIENT_ROLE");
    await fails(getTeamInterestCounts(r.deps, caller("bo"), req([ENG])), "COMPANY_MISMATCH");
    await fails(getTeamInterestCounts(r.deps, caller("bo"), req(["team_beta"])), "COMPANY_MISMATCH");
    await fails(getTeamInterestCounts(r.deps, caller("admin1"), req(["team_beta"])), "TEAM_NOT_FOUND");
    await fails(getTeamInterestCounts(r.deps, caller("admin1"), req([OLD])), "TEAM_NOT_FOUND");
    await fails(getTeamInterestCounts(r.deps, caller("admin1"), req([])), "VALIDATION_FAILED");
    await fails(getTeamInterestCounts(r.deps, caller("admin1"), { ...req([ENG]), extra: true }), "VALIDATION_FAILED");
  });
});

function jevAnswer(request: DecisionRequest): DecisionResult {
  const base = benignDecision(request);
  for (const [id, q] of Object.entries(request.questions)) {
    if (q.type === "choice") {
      const keys = Object.keys(q.criteria);
      base.answers[id] = { type: "choice", choice: keys[0]!, confidence: 0.9, probabilities: Object.fromEntries(keys.map((k, i) => [k, i === 0 ? 0.9 : 0.1 / (keys.length - 1)])) };
    }
  }
  return { ...base, usage: JEV_USAGE, model: "jev-latest", provider: "jev" };
}

describe("getEventIdeaSuggestionsV1 with teamIds", () => {
  test("a team refresh is saved next to the company answer, never over it, and Dipbot sees the team", async () => {
    const r = aiRig();
    const jev = new ScriptedDecisions([jevAnswer, jevAnswer]);
    const deps: SuggestionDeps = { ...r.deps, decisions: jev, pastEvents: { recent: async () => [] }, providers: [{ port: jev, model: "jev-latest" }], leasePollMs: 1, leaseWaitMs: 5 };
    const company = await getEventIdeaSuggestions(deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", requestId: "00000000-0000-4000-8000-000000000001", refresh: true });
    assert.equal(company.cacheStatus, "computed");
    const companyCache = structuredClone(r.store.get("companies/alpha/aiCache/suggestions"));
    const team = await getEventIdeaSuggestions(deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", requestId: "00000000-0000-4000-8000-000000000002", refresh: true, teamIds: [ENG] });
    assert.equal(team.cacheStatus, "computed");
    assert.equal(team.creditsCharged, company.creditsCharged, "same credit cost");
    assert.deepEqual(r.store.get("companies/alpha/aiCache/suggestions"), companyCache);
    const teamCache = r.store.get(`companies/alpha/aiCache/suggestions_${teamScopeKey([ENG])}`);
    assert.ok(teamCache);
    assert.equal(team.suggestions.find(s => s.question === "interest"), undefined, "one team interest is no choice");
    assert.match(jev.calls[1]!.state, /Planning for team: Engineering/);
    assert.doesNotMatch(jev.calls[0]!.state, /Planning for/);
    // A plain visit for the team reads its own saved answer.
    const again = await getEventIdeaSuggestions(deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", teamIds: [ENG] });
    assert.equal(again.cacheStatus, "fresh");
    assert.equal(jev.calls.length, 2);
  });
});

const USAGE: LlmUsage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 600, reasoningTokens: 0 };
function idea(extra: Partial<ModelIdea>): ModelIdea {
  return {
    title: "Pasta making workshop", description: "Roll and cut fresh pasta together, then share a long lunch table.", theme: "food",
    tagIds: ["tag-food", "tag-learning"], goal: "team_bonding", weekday: 3, daypart: "weekday_lunch", durationMinutes: 90, costBucket: "under_15",
    groupSize: "team", isOutdoor: false, venueType: "activity_venue", venueSearchHint: "cooking school", why: "A cozy way to meet new teammates.",
    considerationIds: [], catalogIdeaId: null, ...extra,
  };
}
const IDEAS = [
  idea({}),
  idea({ title: "Sunrise yoga session", theme: "wellness", tagIds: ["tag-wellness"], goal: "wellness", daypart: "weekday_morning", weekday: 2, venueType: "office", description: "A gentle stretch to start the day together." }),
  idea({ title: "Watercolor painting hour", theme: "arts", tagIds: ["tag-arts"], goal: "celebrate", daypart: "after_work", weekday: 4, description: "Paint a small landscape with a guide." }),
  idea({ title: "Community park cleanup", theme: "volunteering", tagIds: ["tag-volunteering", "tag-outdoors"], goal: "give_back", daypart: "weekend_daytime", weekday: 6, isOutdoor: true, venueType: "community_site", description: "Tidy a local park and share coffee after." }),
];
class RecordingAgent implements AgentModelPort {
  inputs: string[] = [];
  async turn<T>(request: AgentTurnRequest<T>): Promise<AgentTurnOutcome<T>> {
    this.inputs.push(request.input);
    return { kind: "final", value: { ideas: IDEAS }, usage: USAGE, model: "gpt-4o-mini" } as AgentTurnOutcome<T>;
  }
}
class MemorySignals {
  memberCountReads = 0;
  async companyContext() { return { emailEnabled: false, timeZone: "America/New_York", aiSettings: null, schedule: null }; }
  async memberCount() { this.memberCountReads += 1; return 400; }
  async pastEvents() { return []; }
  async upcomingEvents() { return []; }
  async weeklyThemes() { return []; }
  async recentIdeaIds() { return []; }
  async tagCountsAboutFourWeeksAgo() { return null; }
}

describe("getDipbotIdeasV1 with teamIds", () => {
  test("team ideas use the team's members and their own cache; company ideas are untouched", async () => {
    const r = aiRig();
    const agent = new RecordingAgent();
    const signals = new MemorySignals();
    const deps: IdeasDeps = { ...r.deps, agent, signals: signals as unknown as SuggestionsStore, rankers: [] };
    const req = (n: number, extra: Record<string, unknown> = {}) => ({ contractVersion: 1, companyId: "alpha", mode: "refresh", requestId: `00000000-0000-4000-8000-00000000000${n}`, ...extra });
    const company = await getDipbotIdeas(deps, caller("admin1"), req(1));
    assert.equal(company.outcome, "updated");
    const companyCache = structuredClone(r.store.get("companies/alpha/aiCache/ideas"));
    assert.equal(signals.memberCountReads, 1);
    const team = await getDipbotIdeas(deps, caller("admin1"), req(2, { teamIds: [OPS, ENG] }));
    assert.equal(team.outcome, "updated");
    assert.equal(team.creditsCharged, company.creditsCharged, "same credit cost");
    assert.equal(signals.memberCountReads, 1, "the team's member count comes from member documents");
    assert.deepEqual(r.store.get("companies/alpha/aiCache/ideas"), companyCache);
    assert.ok(r.store.get(`companies/alpha/aiCache/ideas_${teamScopeKey([ENG, OPS])}`));
    assert.doesNotMatch(agent.inputs[0]!, /Planning for/);
    assert.match(agent.inputs.at(-1)!, /Planning for teams: Ops, Engineering/);
    // Loading the same teams in another order reads the same saved ideas.
    const load = await getDipbotIdeas(deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", mode: "load", teamIds: [ENG, OPS] });
    assert.equal(load.status, "fresh");
    await fails(getDipbotIdeas(deps, caller("admin1"), { contractVersion: 1, companyId: "alpha", mode: "load", teamIds: [OLD] }), "TEAM_NOT_FOUND");
  });
});

describe("generateEventDraftsV1 with teamIds", () => {
  test("the prompt names the teams and carries their interests; the scope is part of the replay hash", async () => {
    const r = aiRig();
    const llm = new ScriptedLlm([drafts()]);
    const decisions = new ScriptedDecisions([decision, decision, decision]);
    const deps: AiDeps = { ...r.deps, llm, decisions };
    await generateEventDrafts(deps, caller("admin1"), request(1, { teamIds: [ENG] }));
    const input = llm.calls[0]!.input;
    assert.match(String(blockOf(input, "planning_for_teams")), /Planning for team: Engineering/);
    const interests = blockOf(input, "company_interests") as { common: unknown[]; fewMembers: string[] };
    assert.deepEqual(interests.common, [{ tagId: "tag-fitness", name: "Fitness", members: "5-9" }]);
    assert.ok(!interests.fewMembers.includes("Fitness"));
    await fails(generateEventDrafts(deps, caller("admin1"), request(1)), "REQUEST_REUSED");
    await fails(generateEventDrafts(deps, caller("admin1"), request(2, { teamIds: [OLD] })), "TEAM_NOT_FOUND");
  });
  test("company-wide drafts have no team block", async () => {
    const r = aiRig();
    const llm = new ScriptedLlm([drafts()]);
    const deps: AiDeps = { ...r.deps, llm, decisions: new ScriptedDecisions([decision, decision, decision]) };
    await generateEventDrafts(deps, caller("admin1"), request(1, { teamIds: [] }));
    assert.doesNotMatch(llm.calls[0]!.input, /planning_for_teams/);
  });
});
