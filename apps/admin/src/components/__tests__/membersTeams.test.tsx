// @vitest-environment jsdom
// Editing a member's teams from the Members table: admins get the editable cell, the save goes through updateMemberV1
// with the row's revision, the row changes at once, and a failure puts it back. Organizers only read.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, type KeyValueStore } from "@/lib/api";
import { ApiError } from "@/lib/contract";
import type { Member } from "@/lib/adminTypes";
import { saveMemberTeams } from "@/lib/memberTeams";

const memory = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };

describe("saveMemberTeams (mock callables)", () => {
  async function setup() {
    const api = createMockApi(memory(), () => new Date());
    await api.signIn("admin");
    const member = await api.getMember("uid-member");
    let rows: Member[] = [member];
    const seen: string[][] = [];
    const mutate = (change: (items: Member[]) => Member[]) => { rows = change(rows); seen.push(rows[0].teamIds); };
    return { api, member, rows: () => rows, seen, mutate };
  }

  it("shows the change at once, saves it with the row's revision and keeps the server's answer", async () => {
    const { api, member, rows, seen, mutate } = await setup();
    const update = vi.spyOn(api, "updateMember");
    const outcome = await saveMemberTeams(api, member, ["team-design", "team-sales"], mutate);
    expect(outcome.kind).toBe("saved");
    expect(update).toHaveBeenCalledWith("uid-member", member.revision, { teamIds: ["team-design", "team-sales"] });
    expect(seen[0]).toEqual(["team-design", "team-sales"]); // optimistic, before the answer
    expect(rows()[0]).toMatchObject({ teamIds: ["team-design", "team-sales"], revision: member.revision + 1 });
    expect((await api.getMember("uid-member")).teamIds).toEqual(["team-design", "team-sales"]);
  });

  it("a stale revision shows the latest member instead of overwriting someone else's change", async () => {
    const { api, member, rows, mutate } = await setup();
    await api.updateMember("uid-member", member.revision, { jobTitle: "Lead" }); // someone else saved first
    const outcome = await saveMemberTeams(api, member, ["team-design"], mutate);
    expect(outcome.kind).toBe("conflict");
    expect(rows()[0]).toMatchObject({ jobTitle: "Lead", teamIds: member.teamIds, revision: member.revision + 1 });
  });

  it("any other failure puts the row back", async () => {
    const { api, member, rows, mutate } = await setup();
    vi.spyOn(api, "updateMember").mockRejectedValue(new ApiError("permission-denied", "No."));
    const outcome = await saveMemberTeams(api, member, ["team-design"], mutate);
    expect(outcome.kind).toBe("failed");
    expect(rows()[0].teamIds).toEqual(member.teamIds);
  });
});

// ---------- The Members page with a stubbed api

const person = (id: string, displayName: string, teamIds: string[] = []) => ({
  id, email: `${id}@acme.com`, displayName, role: "member", teamIds, workLocation: "", department: "", jobTitle: "", status: "active",
  pointsBalance: 10, createdAt: "2026-11-01T00:00:00.000Z", avatarId: "", city: "", photoURL: "", revision: 4,
});
const state = { role: "admin" };
const api = { companyInfo: vi.fn(), listMembersPage: vi.fn(), listRosterPage: vi.fn(), updateMember: vi.fn(), getMember: vi.fn() };

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/members/", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
// One session object per role, as the real provider keeps it (a new object every render would refetch every list).
const sessions: Record<string, unknown> = {};
const sessionFor = (role: string) => (sessions[role] ??= { uid: `u-${role}`, role, name: "Ada", email: "a@acme.com", companyId: "acme" });
vi.mock("@/components/AppProvider", () => ({ useApp: () => ({ api, session: sessionFor(state.role) }) }));
vi.mock("@/components/Shell", () => import("./shellMock"));
vi.mock("@/lib/useQueryState", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/useQueryState")>();
  return { ...real, useQueryState: (defaults: Record<string, string>) => [{ ...defaults, status: "active" }, vi.fn()] };
});

import { resetCache } from "@/lib/queryCache";
import { Toaster } from "@/components/Toast";
import MembersPage from "../../app/members/page";

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };

describe("Members table Teams cell", () => {
  beforeEach(() => {
    resetCache();
    api.companyInfo.mockResolvedValue({ id: "acme", name: "Acme", emailDomain: "acme.com", teams: [{ id: "t-eng", name: "Engineering" }, { id: "t-design", name: "Design" }, { id: "t-sales", name: "Sales" }] });
    api.listMembersPage.mockResolvedValue({ members: [person("m1", "Bea Active", ["t-eng"])], nextCursor: null, total: 1, statusCounts: { active: 1, deactivated: 0 } });
    api.listRosterPage.mockResolvedValue({ rows: [], nextCursor: null, counts: { all: 1, invited: 0, active: 1, deactivated: 0, revoked: 0 }, inviteEmail: false });
  });
  afterEach(() => { cleanup(); state.role = "admin"; vi.clearAllMocks(); });

  it("admins pick teams in a popover; the row shows chips at once and saves with the revision", async () => {
    let finish: (m: unknown) => void = () => undefined;
    api.updateMember.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<><MembersPage /><Toaster /></>);
    const cell = await screen.findByRole("button", { name: "Teams for Bea Active: Engineering. Edit" });
    fireEvent.click(cell);
    const dialog = screen.getByRole("dialog", { name: "Teams for Bea Active" });
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "des" } });
    fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Enter" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(api.updateMember).toHaveBeenCalledWith("m1", 4, { teamIds: ["t-eng", "t-design"] });
    // Optimistic: the chips change before the server answers, and the cell waits.
    const busy = await screen.findByRole("button", { name: "Teams for Bea Active: Engineering, Design. Edit" });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    finish({ ...person("m1", "Bea Active", ["t-eng", "t-design"]), revision: 5 });
    await waitFor(() => expect(screen.getByText("Teams updated for Bea Active.")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Teams for Bea Active: Engineering, Design. Edit" }).getAttribute("aria-busy")).toBeNull();
  });

  it("a failed save reverts the row and says so", async () => {
    api.updateMember.mockRejectedValue(new Error("offline"));
    render(<><MembersPage /><Toaster /></>);
    fireEvent.click(await screen.findByRole("button", { name: "Teams for Bea Active: Engineering. Edit" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("option", { name: "Engineering" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Teams for Bea Active: Engineering. Edit" }).getAttribute("aria-busy")).toBeNull());
    expect(api.updateMember).toHaveBeenCalledWith("m1", 4, { teamIds: [] });
    await waitFor(() => expect(document.body.textContent).toContain("Couldn’t update the teams for Bea Active. Try again."));
  });

  it("organizers read the teams as chips without an edit control", async () => {
    state.role = "organizer";
    render(<MembersPage />);
    await screen.findByText("Bea Active");
    await waitFor(() => expect(screen.getAllByText("Engineering").length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: /Teams for Bea Active/ })).toBeNull();
  });
});
