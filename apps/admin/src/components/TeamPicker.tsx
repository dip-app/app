"use client";
// @i18n-migrated

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Team } from "@/lib/adminTypes";
import { t } from "@/lib/i18n";
import { MAX_TEAMS, filterTeams, moveActive, sameTeams, selectedTeams, toggleTeam } from "@/lib/teamPicker";
import { Button } from "./kit";

/** People icon for team controls (stroke, currentColor). */
export function TeamsIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="17" cy="9" r="2.6" /><path d="M15.6 14.2A4.6 4.6 0 0 1 21 18.6" />
    </svg>
  );
}
const Pencil = () => (
  <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
);
const Check = () => (
  <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>
);
const Cross = () => (
  <svg viewBox="0 0 16 16" width={10} height={10} aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
);

/** Team names as quiet chips (read-only). `empty` shows when there are none. */
export function TeamChips({ names, empty }: { names: readonly string[]; empty?: React.ReactNode }) {
  if (names.length === 0) return <>{empty ?? null}</>;
  // Spans, not a list: the chips also sit inside the Teams cell's button, where only phrasing content is allowed.
  return <span className="team-chips">{names.map((name, i) => <span key={`${i}-${name}`} className="team-chip">{name}</span>)}</span>;
}

interface PickerProps {
  /** The company's teams (loaded once by the page; never fetched here). */
  teams: readonly Team[];
  value: readonly string[];
  onChange: (teamIds: string[]) => void;
  /** Accessible name of the search box (the visible label is the caller's). */
  label: string;
  inputId?: string;
  /** `panel`: the list is always shown (inside a popover). `inline`: a form field; the list opens while it has focus. */
  mode?: "panel" | "inline";
  autoFocus?: boolean;
  /** Escape with nothing left to close inside the picker (a popover closes). */
  onEscape?: () => void;
  describedBy?: string;
  disabled?: boolean;
  /** Most teams allowed (the callables take 10). */
  max?: number;
}

/**
 * The one team picker: chosen teams as removable chips, a box that filters the company's teams as you type, and the
 * list to toggle them (several allowed). Keyboard: arrows move, Enter toggles, Backspace in the empty box removes the
 * last chip, Escape closes. Used by the Members table, the event editor and the Dipbot scope.
 */
export function TeamPicker({ teams, value, onChange, label, inputId, mode = "inline", autoFocus, onEscape, describedBy, disabled, max = MAX_TEAMS }: PickerProps) {
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [note, setNote] = useState("");
  const matches = filterTeams(teams, query);
  const chosen = selectedTeams(teams, value);
  const open = !disabled && teams.length > 0 && (mode === "panel" || focused);
  const full = value.length >= max;

  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);
  // The highlighted row follows the filter: the first match while typing, nothing when the box is cleared.
  useEffect(() => { setActive(query.trim() ? 0 : -1); }, [query]);
  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${id}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id]);

  const toggle = (team: Team) => {
    const was = value.includes(team.id);
    if (!was && full) { setNote(t("teams.picker.max", { count: max })); return; }
    onChange(toggleTeam(value, team.id));
    setNote(t(was ? "teams.picker.removed" : "teams.picker.added", { name: team.name }));
    if (query) { setQuery(""); }
    input.current?.focus();
  };

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!focused) setFocused(true);
      setActive((current) => moveActive(current, matches.length, e.key as "ArrowDown" | "ArrowUp"));
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submits the form around it
      const team = matches[active] ?? (matches.length === 1 ? matches[0] : undefined);
      if (team) toggle(team);
    } else if (e.key === "Escape") {
      if (query) { e.preventDefault(); e.stopPropagation(); setQuery(""); return; }
      if (mode === "inline" && focused && active >= 0) { e.preventDefault(); e.stopPropagation(); setActive(-1); return; }
      if (onEscape) { e.preventDefault(); e.stopPropagation(); onEscape(); }
    } else if (e.key === "Backspace" && !query && chosen.length > 0) {
      const last = chosen[chosen.length - 1];
      onChange(value.filter((x) => x !== last.id));
      setNote(t("teams.picker.removed", { name: last.name }));
    }
  }

  const activeId = open && active >= 0 && matches[active] ? `${id}-opt-${active}` : undefined;
  return (
    <div className="team-picker" data-mode={mode} data-disabled={disabled ? "true" : undefined}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setFocused(false); setActive(-1); } }}>
      {/* A click on the field's padding focuses the box, like a native input. */}
      <div className="tp-field" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus(); } }}>
        {chosen.map((team) => (
          <span key={team.id} className="team-chip removable">
            <span className="tp-chip-name">{team.name}</span>
            <button type="button" className="tp-chip-x" disabled={disabled} aria-label={t("teams.picker.remove", { name: team.name })}
              onClick={() => { onChange(value.filter((x) => x !== team.id)); setNote(t("teams.picker.removed", { name: team.name })); input.current?.focus(); }}>
              <Cross />
            </button>
          </span>
        ))}
        <input ref={input} id={inputId} className="tp-input" type="text" role="combobox" autoComplete="off" spellCheck={false}
          aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={activeId}
          aria-describedby={describedBy} disabled={disabled || teams.length === 0}
          placeholder={teams.length === 0 ? t("teams.picker.noTeamsShort") : chosen.length ? t("teams.picker.placeholderMore") : t("teams.picker.placeholder")}
          value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setFocused(true)} onKeyDown={onKeyDown} />
      </div>
      {teams.length === 0 && <p className="tp-empty hint">{t("teams.picker.noTeams")}</p>}
      <ul id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="tp-list" hidden={!open}>
        {matches.map((team, index) => {
          const selected = value.includes(team.id);
          return (
            <li key={team.id} id={`${id}-opt-${index}`} role="option" aria-selected={selected} aria-disabled={!selected && full ? true : undefined} className="tp-option" data-active={index === active ? "true" : undefined}
              onMouseDown={(e) => e.preventDefault()} onMouseMove={() => { if (active !== index) setActive(index); }} onClick={() => toggle(team)}>
              <span className="tp-check" aria-hidden>{selected && <Check />}</span>
              <span className="tp-name">{team.name}</span>
            </li>
          );
        })}
        {open && matches.length === 0 && <li className="tp-none" role="presentation">{t("teams.picker.noMatch", { query: query.trim() })}</li>}
        {open && full && <li className="tp-none" role="presentation">{t("teams.picker.max", { count: max })}</li>}
      </ul>
      <span className="sr-only" role="status" aria-live="polite">{note}</span>
    </div>
  );
}

interface PopoverProps {
  /** The control the popover hangs from; focus returns to it on close. */
  anchor: React.RefObject<HTMLElement | null>;
  teams: readonly Team[];
  initial: readonly string[];
  title: string;
  hint?: string;
  /** Called once on close with the final selection (whether or not it changed). */
  onClose: (teamIds: string[]) => void;
}

const GAP = 4;
const EDGE = 8;

/**
 * Places a fixed popover (`box`) under its anchor: start-aligned, end-aligned when that would run off the right edge,
 * flipped above when there is no room below, 320 px wide (the full width between 8 px edges on phones). Follows scroll
 * and resize, and calls `onOutside` on a press outside both. `relayout` re-measures when the content changes size.
 */
export function useAnchoredPosition(anchor: React.RefObject<HTMLElement | null>, box: React.RefObject<HTMLElement | null>, onOutside: () => void, relayout?: unknown) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const place = useCallback(() => {
    const el = anchor.current, pop = box.current;
    if (!el || !pop) return;
    const r = el.getBoundingClientRect();
    // Phones: the full width between the edges (a 320 px box left a dead strip beside it); elsewhere 320 px.
    const width = window.innerWidth < 480 ? window.innerWidth - EDGE * 2 : 320;
    const height = pop.offsetHeight;
    const below = r.bottom + GAP;
    const top = below + height > window.innerHeight - EDGE && r.top - GAP - height >= EDGE ? r.top - GAP - height : Math.max(EDGE, Math.min(below, window.innerHeight - EDGE - height));
    const start = r.left + width > window.innerWidth - EDGE ? r.right - width : r.left;
    const left = Math.max(EDGE, Math.min(start, window.innerWidth - EDGE - width));
    setPos({ top, left, width });
  }, [anchor, box]);
  useLayoutEffect(() => { place(); }, [place, relayout]);
  useEffect(() => {
    const onMove = () => place();
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (box.current?.contains(target) || anchor.current?.contains(target)) return;
      onOutside();
    };
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [place, onOutside, anchor, box]);
  return pos;
}

/**
 * TeamPicker in a small popover anchored to a control (a table cell, a header button). The choice applies when it
 * closes: Done, Escape, a click outside or Tab out of it. Fixed-positioned so a scrolling table never clips it; it flips
 * above the anchor when there is no room below and stays inside the viewport on phones.
 */
export function TeamPickerPopover({ anchor, teams, initial, title, hint, onClose }: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState<string[]>(() => [...initial]);
  const latest = useRef(draft);
  latest.current = draft;
  const closed = useRef(false);
  const close = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    onClose(latest.current);
    requestAnimationFrame(() => anchor.current?.focus());
  }, [anchor, onClose]);

  const pos = useAnchoredPosition(anchor, box, close, draft.length);

  return (
    <div ref={box} className="team-pop" role="dialog" aria-labelledby={titleId}
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden" }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}
      onBlur={(e) => { const next = e.relatedTarget as Node | null; if (next && !e.currentTarget.contains(next)) close(); }}>
      <div className="team-pop-head">
        <p id={titleId} className="team-pop-title">{title}</p>
        {hint && <p className="team-pop-hint muted">{hint}</p>}
      </div>
      {/* Focus waits for the first placement: the popover is hidden until then, and a hidden box can't take focus. */}
      <TeamPicker teams={teams} value={draft} onChange={setDraft} label={title} mode="panel" autoFocus={pos !== null} onEscape={close} />
      <div className="team-pop-foot">
        <span className="muted team-pop-count">{t("teams.picker.selected", { count: draft.length })}</span>
        {draft.length > 0 && <button type="button" className="link-btn team-pop-clear" onClick={() => setDraft([])}>{t("teams.picker.clear")}</button>}
        <Button size="sm" variant="primary" onClick={close}>{t("teams.picker.done")}</Button>
      </div>
    </div>
  );
}

/**
 * A member's Teams cell for admins who can edit people: the team chips (or "Add teams") as one button with a hover
 * wash and a pencil (or plus), opening TeamPickerPopover. `onSave` runs on close when the teams changed.
 */
export function TeamCell({ teams, teamIds, personName, saving, onSave }: {
  teams: readonly Team[]; teamIds: readonly string[]; personName: string; saving?: boolean; onSave: (teamIds: string[]) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const names = selectedTeams(teams, teamIds).map((team) => team.name);
  return (
    <>
      <button ref={button} type="button" className="team-cell" aria-haspopup="dialog" aria-expanded={open} aria-busy={saving || undefined} disabled={saving}
        aria-label={t("teams.cell.edit", { name: personName, teams: names.length ? names.join(", ") : t("common.none") })}
        onClick={() => setOpen((v) => !v)}>
        {names.length ? <TeamChips names={names} /> : <span className="muted team-cell-empty">{t("teams.cell.add")}</span>}
        <span className="team-cell-icon" aria-hidden>{names.length ? <Pencil /> : <Plus />}</span>
      </button>
      {open && (
        <TeamPickerPopover anchor={button} teams={teams} initial={teamIds} title={t("teams.cell.title", { name: personName })}
          onClose={(next) => { setOpen(false); if (!sameTeams(next, teamIds)) onSave(next); }} />
      )}
    </>
  );
}

/**
 * Header control for a team scope (the Dipbot page): "[icon] All members" (outline) or the team / "2 teams" (filled in
 * the team accent, like the events table's "See teams"), opening the picker. The scope applies on close, so a few
 * toggles cost one reload.
 */
export function TeamScopeButton({ teams, value, onChange, title, hint, className }: {
  teams: readonly Team[]; value: readonly string[]; onChange: (teamIds: string[]) => void; title: string; hint?: string; className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const chosen = selectedTeams(teams, value);
  const label = chosen.length === 0 ? t("teams.scope.all") : chosen.length === 1 ? chosen[0].name : t("teams.scope.count", { count: chosen.length });
  return (
    <span className={`team-scope${className ? ` ${className}` : ""}`}>
      <Button ref={button} variant={chosen.length ? "team" : "outline"} className="team-scope-btn" aria-haspopup="dialog" aria-expanded={open} data-scoped={chosen.length ? "true" : undefined}
        aria-label={t("teams.scope.aria", { scope: chosen.length ? chosen.map((team) => team.name).join(", ") : t("teams.scope.all") })}
        onClick={() => setOpen((v) => !v)}>
        <TeamsIcon /><span className="team-scope-label">{label}</span>
      </Button>
      {open && (
        <TeamPickerPopover anchor={button} teams={teams} initial={value} title={title} hint={hint}
          onClose={(next) => { setOpen(false); if (!sameTeams(next, value)) onChange(next); }} />
      )}
    </span>
  );
}
