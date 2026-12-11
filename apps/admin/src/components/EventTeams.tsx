"use client";
// @i18n-migrated

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AdminEvent } from "@/lib/contract";
import { t } from "@/lib/i18n";
import { Button } from "./kit";
import { TeamsIcon, useAnchoredPosition } from "./TeamPicker";

/** True when the event is only for some teams (absent or empty `teamIds`: everyone in the company). */
export const isTeamEvent = (event: Pick<AdminEvent, "teamIds">) => (event.teamIds?.length ?? 0) > 0;

/** The team names to show: the server's names, or "N teams" from an older server that sends ids only. */
export function eventTeamNames(event: Pick<AdminEvent, "teamIds" | "teamNames">): string[] {
  const names = (event.teamNames ?? []).filter((name) => name.trim());
  if (names.length) return names;
  const count = event.teamIds?.length ?? 0;
  return count ? [t("events.teams.count", { count })] : [];
}

/** Team names as chips in the team accent (the iOS "Team" chip): white text on teal. */
export function TeamAccentChips({ names }: { names: readonly string[] }) {
  return <span className="team-chips">{names.map((name, i) => <span key={`${i}-${name}`} className="team-chip accent">{name}</span>)}</span>;
}

/**
 * The events-table marker for a team event: in place of the outlined "Attendees" button, a filled "See teams" button
 * in the team accent, the same size as its neighbours. It opens a small popover with the event's teams, who sees the
 * event, and the Attendees link the row no longer shows, so nothing is lost. Escape, a click outside or Tab out closes
 * it; focus goes back to the button on Escape.
 */
export function SeeTeamsButton({ event }: { event: AdminEvent }) {
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const names = eventTeamNames(event);
  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) requestAnimationFrame(() => button.current?.focus());
  }, []);
  const outside = useCallback(() => close(false), [close]);
  return (
    <>
      <Button ref={button} size="sm" variant="team" aria-haspopup="dialog" aria-expanded={open}
        aria-label={t("events.row.seeTeamsLabel", { title: event.title, teams: names.join(", ") })} onClick={() => setOpen((v) => !v)}>
        {t("events.row.seeTeams")}
      </Button>
      {open && <TeamsPopover event={event} names={names} anchor={button} box={box} titleId={titleId} onClose={close} onOutside={outside} />}
    </>
  );
}

function TeamsPopover({ event, names, anchor, box, titleId, onClose, onOutside }: {
  event: AdminEvent; names: string[]; anchor: React.RefObject<HTMLButtonElement | null>; box: React.RefObject<HTMLDivElement | null>;
  titleId: string; onClose: (refocus?: boolean) => void; onOutside: () => void;
}) {
  // Portaled to the page's content area: inside the table the sticky actions column of the rows below would paint over
  // it (each sticky cell is its own layer), and the content area keeps the portal's styles (.content .team-pop).
  const [host] = useState<Element>(() => anchor.current?.closest(".content") ?? document.body);
  const pos = useAnchoredPosition(anchor, box, onOutside, names.length);
  // The dialog takes focus so a screen reader reads its title; Tab reaches the Attendees link next.
  useEffect(() => { box.current?.focus(); }, [box]);
  return createPortal(
    <div ref={box} className="team-pop event-teams-pop" role="dialog" aria-labelledby={titleId} tabIndex={-1}
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden" }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(true); } }}
      onBlur={(e) => { const next = e.relatedTarget as Node | null; if (next && !e.currentTarget.contains(next) && next !== anchor.current) onClose(false); }}>
      <div className="team-pop-head">
        <p id={titleId} className="team-pop-title"><TeamsIcon size={14} /> {t("events.teams.title")}</p>
        <p className="team-pop-hint muted">{t("events.teams.hint", { count: event.teamIds?.length ?? names.length })}</p>
      </div>
      <TeamAccentChips names={names} />
      <div className="team-pop-foot">
        <span className="muted team-pop-count">{t("events.row.going", { count: event.attendeeCount, capacity: event.capacity })}</span>
        <Button size="sm" href={`/events/attendees/?id=${encodeURIComponent(event.id)}`} aria-label={t("events.row.attendeesLabel", { title: event.title })}>{t("events.row.attendees")}</Button>
      </div>
    </div>,
    host,
  );
}
