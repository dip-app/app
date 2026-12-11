// @i18n-migrated
import Link from "next/link";
import { type AdminEvent, albumOpen, classify, formatDuration, formatPrice, formatWhen } from "@/lib/contract";
import { formatDate, formatNumber, formatTime, t } from "@/lib/i18n";
import { Cover } from "./Cover";
import { DipbotMark } from "./DipbotMark";
import { SeeTeamsButton, isTeamEvent } from "./EventTeams";
import { TableRegion } from "./TableRegion";
import { Button, Chip, RelativeTime, SortHeader, type TableSort } from "@/components/kit";

export type EventSortKey = "when" | "title" | "going" | "price" | "points";

/**
 * The points a check-in earns. Dipbot-set points carry the small Dipbot mark (named for screen readers and in the
 * tooltip); points set by the standard rule or by a person show the number alone. `words` adds the unit ("25 points")
 * where no column header says it (the phone fact line and the mid-width sub line).
 */
function EventPoints({ event, words = false }: { event: AdminEvent; words?: boolean }) {
  const dipbot = event.pointsSource === "dipbot";
  const value = words ? t("events.points.value", { count: event.pointsValue }) : formatNumber(event.pointsValue);
  return (
    <span className={`event-points${dipbot ? " by-dipbot" : ""}`} title={dipbot ? t("events.points.byDipbot") : undefined}>
      {dipbot && <DipbotMark size={14} />}
      <span>{value}</span>
      {dipbot && <span className="sr-only">, {t("events.points.byDipbot")}</span>}
    </span>
  );
}

/** Day on the first line ("Thu, Dec 10"), times and length on the second ("9:00 AM to 1:00 PM · 4 hr"). Never wraps inside a value. */
function WhenCell({ event, upcoming }: { event: AdminEvent; upcoming: boolean }) {
  const start = new Date(event.startTime), end = new Date(event.endTime);
  const sameDay = start.toDateString() === end.toDateString();
  const duration = formatDuration(event.startTime, event.endTime);
  if (!sameDay || Number.isNaN(end.getTime())) {
    return <><span className="line">{formatWhen(event.startTime, event.endTime)}</span><span className="line muted">{duration}</span></>;
  }
  const time: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  return (
    <>
      <span className="line nowrap">{formatDate(start, { weekday: "short", month: "short", day: "numeric" })}{upcoming && <span className="muted"> · <RelativeTime iso={event.startTime} /></span>}</span>
      <span className="line muted nowrap">{t("events.row.timeRange", { from: formatTime(start, time), to: formatTime(end, time) })} · {duration}</span>
    </>
  );
}

/** One compact table row per event: small thumbnail, title, when, where, price, going (with Full) and row actions. Rendered inside `EventTable`. */
export function EventCard({ event }: { event: AdminEvent }) {
  const kind = classify(event);
  const full = kind === "upcoming" && event.capacity > 0 && event.attendeeCount >= event.capacity;
  const pct = event.capacity > 0 ? Math.min(100, Math.round((event.attendeeCount / event.capacity) * 100)) : 0;
  return (
    <tr className={`event-row ${kind}`} data-testid="event-card" data-team-event={isTeamEvent(event) ? "true" : undefined}>
      <td className="cell-main">
        <div className="media-cell">
          <Cover url={event.coverImageURL} className="thumb" />
          <div className="media-text">
            <Link className="row-title" href={`/events/edit/?id=${encodeURIComponent(event.id)}`} tabIndex={-1}>{event.title}</Link>
            <span className="muted clamp-1">{event.description}</span>
            {/* Mid widths: price and points on one line, the venue on the next, so a long venue name never cuts them off. */}
            <span className="mid-sub">{formatPrice(event.costCents)} · <EventPoints event={event} words /></span>
            <span className="mid-sub" title={event.venue.name}>{event.venue.name}</span>
            {/* Phones: the row is one card; this line carries the facts the hidden cells show on wider screens. */}
            <span className="person-sub facts">
              <span className="fact">{formatDate(new Date(event.startTime), { weekday: "short", month: "short", day: "numeric" })}, {formatTime(new Date(event.startTime), { hour: "numeric", minute: "2-digit" })}</span>
              <span className="fact">{event.venue.name}</span>
              <span className="fact">{formatPrice(event.costCents)}</span>
              <span className="fact">{t("events.row.going", { count: event.attendeeCount, capacity: event.capacity })}</span>
              <span className="fact"><EventPoints event={event} words /></span>
              {full && <Chip>{t("events.status.full")}</Chip>}
            </span>
          </div>
        </div>
      </td>
      <td className="phone-hide" data-label={t("events.table.when")}><WhenCell event={event} upcoming={kind === "upcoming"} /></td>
      <td className="where-cell phone-hide mid-hide" data-label={t("events.table.where")}><span className="line" title={event.venue.name}>{event.venue.name}</span><span className="line muted" title={event.venue.locality}>{event.venue.locality}</span></td>
      <td className="num phone-hide mid-hide" data-label={t("events.table.price")}>{formatPrice(event.costCents)}</td>
      <td className="num phone-hide mid-hide" data-label={t("events.table.points")}><EventPoints event={event} /></td>
      <td className="num phone-hide" data-label={t("events.table.going")}>
        <div className="going">
          <span className="going-count" aria-label={t("events.row.going", { count: event.attendeeCount, capacity: event.capacity })}>{event.attendeeCount} / {event.capacity}</span>
          {/* A full event shows the Full chip in place of its (full) meter, so the column stays narrow for the event title. */}
          <span className="going-bar">{full ? <Chip>{t("events.status.full")}</Chip> : <span className="meter-mini" aria-hidden><span style={{ width: `${pct}%` }} /></span>}</span>
        </div>
      </td>
      <td className="right">
        <span className="row-actions">
          {/* A team event: the filled team-accent "See teams" takes the Attendees slot (its popover links to Attendees). */}
          {isTeamEvent(event) ? <SeeTeamsButton event={event} />
            : <Button size="sm" href={`/events/attendees/?id=${encodeURIComponent(event.id)}`} aria-label={t("events.row.attendeesLabel", { title: event.title })}>{t("events.row.attendees")}</Button>}
          {albumOpen(event) && <Button size="sm" href={`/events/album/?id=${encodeURIComponent(event.id)}`} aria-label={t("events.row.albumLabel", { title: event.title })}>{t("events.row.album")}</Button>}
          <Button size="sm" href={`/events/edit/?id=${encodeURIComponent(event.id)}`} aria-label={t("events.row.editLabel", { title: event.title })}>{t("events.row.edit")}</Button>
        </span>
      </td>
    </tr>
  );
}

export function EventTable({ sort, children }: { sort?: TableSort<EventSortKey>; children: React.ReactNode }) {
  const head = (key: EventSortKey, label: string, align?: "right", className?: string) => sort
    ? <SortHeader column={key} sort={sort} align={align} className={className}>{label}</SortHeader>
    : <th scope="col" className={[align === "right" ? "num" : "", className ?? ""].join(" ").trim() || undefined}>{label}</th>;
  return (
    <TableRegion label={t("events.table.label")}>
      <table className="table responsive events-table sticky-actions compact-table">
        <caption className="sr-only">{t("events.table.label")}</caption>
        <thead><tr>{head("title", t("events.table.event"))}{head("when", t("events.table.when"))}<th scope="col" className="mid-hide">{t("events.table.where")}</th>{head("price", t("events.table.price"), "right", "mid-hide")}{head("points", t("events.table.points"), "right", "mid-hide")}{head("going", t("events.table.going"), "right")}<th scope="col"><span className="sr-only">{t("events.table.actions")}</span></th></tr></thead>
        <tbody>{children}</tbody>
      </table>
    </TableRegion>
  );
}
