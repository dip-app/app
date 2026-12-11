// @i18n-migrated
// Pure helpers behind TeamPicker (members table, event editor, Dipbot scope): filtering the company's teams, toggling
// a selection and the short scope label. No React, no network.

import type { Team } from "./adminTypes";

/** Most teams one event or one Dipbot scope can name (the callables' limit). */
export const MAX_TEAMS = 10;

/** Case and accent-insensitive, whitespace collapsed (the same matching the server uses for team names). */
export const teamKey = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Teams matching the typed text, in the company's order: names that start with the text first, then names with a word
 * starting with it, then any other match. An empty query lists every team.
 */
export function filterTeams(teams: readonly Team[], query: string): Team[] {
  const q = teamKey(query);
  if (!q) return [...teams];
  const rank = (team: Team) => {
    const name = teamKey(team.name);
    if (name.startsWith(q)) return 0;
    if (name.split(/[\s\-_/&]+/).some((word) => word.startsWith(q))) return 1;
    return name.includes(q) ? 2 : -1;
  };
  return teams.map((team, index) => ({ team, index, rank: rank(team) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.team);
}

/** Adds the id at the end, or removes it. */
export function toggleTeam(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}

/** The selected teams the company still has, in selection order (a deleted team's id is dropped). */
export function selectedTeams(teams: readonly Team[], selected: readonly string[]): Team[] {
  return selected.flatMap((id) => teams.filter((team) => team.id === id));
}

/** Same members of the same teams, whatever the order. */
export function sameTeams(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = new Set(a ?? []), y = new Set(b ?? []);
  return x.size === y.size && [...x].every((id) => y.has(id));
}

/** Index of the next option for ArrowUp/ArrowDown/Home/End, wrapping around; -1 when there are none. */
export function moveActive(current: number, count: number, key: "ArrowDown" | "ArrowUp" | "Home" | "End"): number {
  if (count === 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (current < 0) return key === "ArrowDown" ? 0 : count - 1;
  return (current + (key === "ArrowDown" ? 1 : -1) + count) % count;
}
