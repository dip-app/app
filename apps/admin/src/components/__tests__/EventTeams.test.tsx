// @vitest-environment jsdom
// Team events in the events table: the filled team-accent "See teams" button takes the Attendees slot, opens a popover
// with the event's teams and the Attendees link, and every other event keeps the outlined Attendees button.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AdminEvent } from "@/lib/contract";
import { setLocale, t } from "@/lib/i18n";
import { EventCard, EventTable } from "../EventCard";
import { eventTeamNames, isTeamEvent } from "../EventTeams";

afterEach(() => { cleanup(); setLocale("en"); });

const DAY = 86_400_000;
function event(over: Partial<AdminEvent> = {}): AdminEvent {
  const start = new Date(Date.now() + 3 * DAY);
  return {
    id: "trivia", companyId: "acme", title: "Trivia Night", description: "Three rounds.", coverImageURL: "catalog://default/games", tagIds: [],
    startTime: start.toISOString(), endTime: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
    venue: { name: "The Pub", address: "1700 Penn Ave", locality: "Strip District, PA", latitude: 40.45, longitude: -79.98 },
    costCents: 0, costNote: "", capacity: 40, isOutdoor: false, status: "scheduled", attendeeCount: 31, pointsValue: 25,
    createdBy: "uid", createdAt: new Date().toISOString(), revision: 1, ...over,
  };
}
const renderRow = (e: AdminEvent) => render(<EventTable><EventCard event={e} /></EventTable>);

describe("isTeamEvent / eventTeamNames", () => {
  it("treats absent or empty teamIds as everyone", () => {
    expect(isTeamEvent({})).toBe(false);
    expect(isTeamEvent({ teamIds: [] })).toBe(false);
    expect(isTeamEvent({ teamIds: ["t-eng"] })).toBe(true);
  });

  it("uses the server's names, or a count when an older server sends ids only", () => {
    expect(eventTeamNames({ teamIds: ["a", "b"], teamNames: ["Engineering", "Design"] })).toEqual(["Engineering", "Design"]);
    expect(eventTeamNames({ teamIds: ["a", "b"] })).toEqual(["2 teams"]);
    expect(eventTeamNames({})).toEqual([]);
  });
});

describe("events table: team marker", () => {
  it("an everyone event keeps the outlined Attendees button and no team marker", () => {
    renderRow(event());
    const row = screen.getByTestId("event-card");
    expect(row.getAttribute("data-team-event")).toBeNull();
    const attendees = within(row).getByRole("link", { name: "Attendees of Trivia Night" });
    expect(attendees.className).toContain("gray");
    expect(within(row).queryByRole("button", { name: /See teams/ })).toBeNull();
  });

  it("a team event swaps Attendees for a filled, same-size See teams button that names the teams", () => {
    renderRow(event({ teamIds: ["t-eng", "t-design"], teamNames: ["Engineering", "Design"] }));
    const row = screen.getByTestId("event-card");
    expect(row.getAttribute("data-team-event")).toBe("true");
    expect(within(row).queryByRole("link", { name: "Attendees of Trivia Night" })).toBeNull();
    const button = within(row).getByRole("button", { name: "See teams for Trivia Night: Engineering, Design" });
    expect(button.textContent).toBe("See teams");
    // Same size class as Edit beside it, filled in the team accent instead of outlined.
    expect(button.className.split(" ")).toEqual(expect.arrayContaining(["pill-btn", "team", "small"]));
    expect(button.className).not.toContain("gray");
    expect(within(row).getByRole("link", { name: "Edit Trivia Night" }).className).toContain("small");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("See teams opens the teams with the Attendees link, and Escape closes it", async () => {
    renderRow(event({ teamIds: ["t-eng", "t-design"], teamNames: ["Engineering", "Design"] }));
    const button = screen.getByRole("button", { name: /See teams/ });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const dialog = screen.getByRole("dialog", { name: "Team event" });
    expect([...dialog.querySelectorAll(".team-chip.accent")].map((chip) => chip.textContent)).toEqual(["Engineering", "Design"]);
    expect(within(dialog).getByText("Only members of these teams see it in the DIP app.")).toBeTruthy();
    expect(within(dialog).getByText("31 of 40 going")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Attendees of Trivia Night" }).getAttribute("href")).toMatch(/\/events\/attendees\/?\?id=trivia$/);
    await act(async () => { fireEvent.keyDown(dialog, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("a press outside closes it", () => {
    renderRow(event({ teamIds: ["t-people"], teamNames: ["People Ops"] }));
    fireEvent.click(screen.getByRole("button", { name: /See teams/ }));
    expect(within(screen.getByRole("dialog")).getByText("Only members of this team see it in the DIP app.")).toBeTruthy();
    act(() => { fireEvent.mouseDown(document.body); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reads in Spanish", () => {
    setLocale("es");
    renderRow(event({ teamIds: ["t-eng"], teamNames: ["Ingeniería"] }));
    const button = screen.getByRole("button", { name: "Ver equipos de Trivia Night: Ingeniería" });
    expect(button.textContent).toBe("Ver equipos");
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Evento de equipo" })).toBeTruthy();
    expect(t("events.teams.count", { count: 3 })).toBe("3 equipos");
  });
});
