// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2ln";

const state = vi.hoisted(() => ({
  session: null as null | { uid: string },
  signInWithHandoff: vi.fn<(token: string) => Promise<void>>(),
  replace: vi.fn(),
}));

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: state.replace }) }));
vi.mock("@/components/AppProvider", () => ({ useApp: () => ({ session: state.session, signInWithHandoff: state.signInWithHandoff }) }));

import Handoff from "@/app/handoff/page";

beforeEach(() => {
  state.session = null;
  state.signInWithHandoff.mockReset();
  state.replace.mockReset();
});
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

describe("handoff page", () => {
  it("strips the token from the address, signs in with it and opens the overview", async () => {
    window.history.replaceState(null, "", `/admin/handoff/#id_token=${TOKEN}`);
    state.signInWithHandoff.mockResolvedValue();
    render(<Handoff />);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/admin/handoff/");
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/overview/"));
    expect(state.signInWithHandoff).toHaveBeenCalledTimes(1);
    expect(state.signInWithHandoff).toHaveBeenCalledWith(TOKEN);
  });

  it("shows a way out when the sign-in is refused", async () => {
    window.history.replaceState(null, "", `/admin/handoff/#id_token=${TOKEN}`);
    state.signInWithHandoff.mockRejectedValue(new Error("auth/invalid-credential"));
    render(<Handoff />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(window.location.hash).toBe("");
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("without a token: an existing session goes to the overview, otherwise the failure shows", async () => {
    window.history.replaceState(null, "", "/admin/handoff/#id_token=garbage");
    render(<Handoff />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(state.signInWithHandoff).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("");
    cleanup();

    state.session = { uid: "u1" };
    window.history.replaceState(null, "", "/admin/handoff/");
    render(<Handoff />);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/overview/"));
    expect(state.signInWithHandoff).not.toHaveBeenCalled();
  });
});
