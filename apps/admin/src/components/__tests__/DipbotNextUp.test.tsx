// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DipbotIdeas } from "@/lib/adminTypes";
import { setLocale } from "@/lib/i18n";
import { buildMockIdeas } from "@/lib/ideasForYouMock";
import { DipbotNextUp } from "../Overview";

const NOW = new Date("2026-12-06T12:00:00Z");
const ideas = (over: Partial<DipbotIdeas> = {}): DipbotIdeas => ({
  enabled: true, ideas: buildMockIdeas("stored", 0, NOW), status: "fresh", dataLevel: "rich", autoRefreshDue: false, refreshesLeftToday: 3,
  credits: { creditsAllowance: 100, creditsUsed: 0, creditsRemaining: 100, resetsAt: "2027-01-01T00:00:00Z", creditCost: { suggest: 1, generate: 1, regenerate: 1, weeklyEmail: 1, coverPick: 1 } }, creditsCharged: 0, ...over,
});

afterEach(() => { cleanup(); setLocale("en"); });

describe("DipbotNextUp", () => {
  it("shows Dipbot's first stored idea with its fit and links to Ideas", () => {
    render(<DipbotNextUp ideas={ideas()} />);
    const link = screen.getByTestId("overview-next-up");
    expect(link.getAttribute("href")).toMatch(/^\/ideas\/?$/);
    expect(link.textContent).toContain("Next up: Thursday Trivia Showdown");
    expect(link.textContent).toContain("Perfect fit");
    expect(link.getAttribute("aria-label")).toBe("Dipbot suggests Thursday Trivia Showdown next. Open Ideas");
  });

  it("hides while loading, when Dipbot is off, and with no ideas", () => {
    const { container, rerender } = render(<DipbotNextUp ideas={undefined} />);
    expect(container.textContent).toBe("");
    rerender(<DipbotNextUp ideas={ideas({ enabled: false })} />);
    expect(container.textContent).toBe("");
    rerender(<DipbotNextUp ideas={ideas({ ideas: [] })} />);
    expect(container.textContent).toBe("");
  });

  it("speaks Spanish", () => {
    setLocale("es");
    render(<DipbotNextUp ideas={ideas()} />);
    expect(screen.getByTestId("overview-next-up").textContent).toContain("Lo próximo: Thursday Trivia Showdown");
  });
});
