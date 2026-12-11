// @vitest-environment jsdom
// The one team picker (members table, event editor, Dipbot scope): filter as you type, toggle with mouse or keyboard,
// chips to remove, and the popover that applies on close and gives focus back.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeamCell, TeamPicker, TeamPickerPopover } from "../TeamPicker";

afterEach(cleanup);
const TEAMS = [
  { id: "t-eng", name: "Engineering" }, { id: "t-design", name: "Design" }, { id: "t-sales", name: "Sales" },
  { id: "t-mkt", name: "Marketing" }, { id: "t-people", name: "People Ops" },
];

function Harness({ initial = [] as string[], onChange = vi.fn() }) {
  const [value, setValue] = useState<string[]>(initial);
  return <TeamPicker teams={TEAMS} value={value} label="Teams" mode="panel" onChange={(next) => { setValue(next); onChange(next); }} />;
}
const options = () => screen.getAllByRole("option").map((o) => o.textContent);

describe("TeamPicker", () => {
  it("filters the company's teams as you type and says when nothing matches", () => {
    render(<Harness />);
    expect(options()).toEqual(["Engineering", "Design", "Sales", "Marketing", "People Ops"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Teams" }), { target: { value: "ma" } });
    expect(options()).toEqual(["Marketing"]);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "xyz" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No team matches “xyz”")).toBeTruthy();
  });

  it("toggles with a click, shows chosen teams as removable chips and allows several", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole("option", { name: "Design" }));
    fireEvent.click(screen.getByRole("option", { name: "Sales" }));
    expect(onChange).toHaveBeenLastCalledWith(["t-design", "t-sales"]);
    expect(screen.getByRole("option", { name: "Design" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Remove Design" }));
    expect(onChange).toHaveBeenLastCalledWith(["t-sales"]);
    fireEvent.click(screen.getByRole("option", { name: "Sales" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("keyboard: arrows move the active option, Enter toggles it, typing then Enter picks the match, Backspace removes the last chip", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(box.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { name: "Design" }).id);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(["t-design"]);
    fireEvent.change(box, { target: { value: "peo" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(["t-design", "t-people"]);
    expect((box as HTMLInputElement).value).toBe("");
    fireEvent.keyDown(box, { key: "Backspace" });
    expect(onChange).toHaveBeenLastCalledWith(["t-design"]);
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(box.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { name: "People Ops" }).id);
  });

  it("stops at the limit and says so", () => {
    const onChange = vi.fn();
    render(<TeamPicker teams={TEAMS} value={["t-eng", "t-design"]} label="Teams" mode="panel" max={2} onChange={onChange} />);
    expect(screen.getByRole("option", { name: "Sales" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "Sales" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByText("You can choose up to 2 teams.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("option", { name: "Design" }));
    expect(onChange).toHaveBeenCalledWith(["t-eng"]);
  });

  it("says so when the company has no teams", () => {
    render(<TeamPicker teams={[]} value={[]} label="Teams" onChange={vi.fn()} />);
    expect(screen.getByText(/no teams yet\. Admins add them/i)).toBeTruthy();
    expect((screen.getByRole("combobox") as HTMLInputElement).disabled).toBe(true);
  });
});

describe("TeamPickerPopover", () => {
  function Anchored({ onClose }: { onClose: (ids: string[]) => void }) {
    const ref = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(true);
    return <><button ref={ref}>Anchor</button>{open && <TeamPickerPopover anchor={ref} teams={TEAMS} initial={["t-eng"]} title="Teams for Ada" onClose={(ids) => { setOpen(false); onClose(ids); }} />}</>;
  }

  it("applies on Done and on Escape, with focus back on the anchor", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame"] });
    const onClose = vi.fn();
    render(<Anchored onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Teams for Ada" });
    expect(document.activeElement).toBe(within(dialog).getByRole("combobox"));
    fireEvent.click(within(dialog).getByRole("option", { name: "Sales" }));
    expect(within(dialog).getByText("2 teams chosen")).toBeTruthy();
    fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledWith(["t-eng", "t-sales"]);
    act(() => { vi.advanceTimersToNextFrame(); });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Anchor" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.useRealTimers();
  });

  it("Escape first clears the typed filter, then closes; Clear empties the choice", () => {
    const onClose = vi.fn();
    render(<Anchored onClose={onClose} />);
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "sa" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect((box as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledWith([]);
  });

  it("a click outside closes it and applies", () => {
    const onClose = vi.fn();
    render(<><Anchored onClose={onClose} /><p>Elsewhere</p></>);
    fireEvent.mouseDown(screen.getByText("Elsewhere"));
    expect(onClose).toHaveBeenCalledWith(["t-eng"]);
  });
});

describe("TeamCell", () => {
  it("shows the chips, opens the picker and saves only a change", () => {
    const onSave = vi.fn();
    render(<TeamCell teams={TEAMS} teamIds={["t-eng"]} personName="Ada Lovelace" onSave={onSave} />);
    const cell = screen.getByRole("button", { name: "Teams for Ada Lovelace: Engineering. Edit" });
    expect(cell.textContent).toContain("Engineering");
    fireEvent.click(cell);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(cell);
    fireEvent.click(screen.getByRole("option", { name: "Design" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onSave).toHaveBeenCalledWith(["t-eng", "t-design"]);
  });
  it("invites adding teams when there are none and is disabled while saving", () => {
    render(<TeamCell teams={TEAMS} teamIds={[]} personName="Ada" saving onSave={vi.fn()} />);
    const cell = screen.getByRole("button", { name: "Teams for Ada: None. Edit" }) as HTMLButtonElement;
    expect(cell.textContent).toContain("Add teams");
    expect(cell.disabled).toBe(true);
  });
});
