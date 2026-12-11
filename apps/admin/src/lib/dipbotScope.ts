// @i18n-migrated
// The Dipbot page's team scope: which teams' members Dipbot looks at (none = the whole company). Kept for this tab
// (sessionStorage) so the scope survives moving between the Dipbot page and the event editor, and shared in memory so
// the header control and the page read the same value. "Generate suggestions" in the New event header sets it to the
// form's teams before it opens Dipbot.

import { useSyncExternalStore } from "react";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const DIPBOT_TEAMS_KEY = "dip.dipbotTeams.v1";
const MAX_TEAMS = 100;
const EMPTY: readonly string[] = Object.freeze([]);

let current: readonly string[] | null = null;
const listeners = new Set<() => void>();

const session = (): Store | null => {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
};

/** A stored list of ids, or [] when missing or malformed. */
export function parseTeams(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 128))].slice(0, MAX_TEAMS) : [];
  } catch { return []; }
}

export function readDipbotTeams(store: Store | null = session()): readonly string[] {
  if (current) return current;
  let raw: string | null = null;
  try { raw = store?.getItem(DIPBOT_TEAMS_KEY) ?? null; } catch { /* storage blocked: the whole company */ }
  current = Object.freeze(parseTeams(raw));
  return current;
}

export function writeDipbotTeams(teamIds: readonly string[], store: Store | null = session()): void {
  const next = Object.freeze([...new Set(teamIds)].slice(0, MAX_TEAMS));
  current = next;
  try { if (next.length) store?.setItem(DIPBOT_TEAMS_KEY, JSON.stringify(next)); else store?.removeItem(DIPBOT_TEAMS_KEY); } catch { /* kept in memory only */ }
  for (const listener of listeners) listener();
}

/** Tests: forget the in-memory copy so the next read comes from storage. */
export function resetDipbotTeamsForTest(): void { current = null; }

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The scope and its setter. Server rendering sees the whole company (the portal renders pages only once signed in). */
export function useDipbotTeams(): [readonly string[], (teamIds: readonly string[]) => void] {
  const teams = useSyncExternalStore(subscribe, () => readDipbotTeams(), () => EMPTY);
  return [teams, writeDipbotTeams];
}
