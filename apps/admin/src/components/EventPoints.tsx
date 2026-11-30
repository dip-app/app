"use client";
// @i18n-migrated

import { useEffect, useRef } from "react";
import { type AdminEvent, POINTS_LIMITS } from "@/lib/contract";
import { t } from "@/lib/i18n";
import { Button } from "@/components/kit";
import { DipbotAction } from "./DipbotAction";
import { DipbotMark } from "./DipbotMark";

/** What the editor will send for points: nothing (keep), an override, or a hand-back to Dipbot. */
export type PointsEdit = { mode: "keep" } | { mode: "set"; text: string } | { mode: "dipbot" };

/** updateEventV1 `pointsValue` for an edit: undefined keeps the points, null hands them to Dipbot, NaN is invalid input. */
export function pointsPayload(edit: PointsEdit, event: Pick<AdminEvent, "pointsValue" | "pointsSource">): number | null | undefined {
  if (edit.mode === "dipbot") return null;
  if (edit.mode === "keep") return undefined;
  const text = edit.text.trim();
  const value = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  // Unchanged override: nothing to send (the server would accept it, but the change log stays clean).
  return value === event.pointsValue && event.pointsSource === "admin" ? undefined : value;
}

/** Client mirror of the server range check (the server stays the authority). */
export function pointsError(edit: PointsEdit): string | null {
  if (edit.mode !== "set") return null;
  const text = edit.text.trim();
  const value = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  return Number.isInteger(value) && value >= POINTS_LIMITS.min && value <= POINTS_LIMITS.max
    ? null : t("events.points.range", { min: POINTS_LIMITS.min, max: POINTS_LIMITS.max });
}

interface Props {
  event: AdminEvent;
  edit: PointsEdit;
  onEdit: (next: PointsEdit) => void;
  /** The event has started: check-ins award points, so they can't change. */
  locked: boolean;
  error?: string;
}

/**
 * Points in the event editor (edit only; new events get Dipbot's points after create). Shows the current points and who
 * set them, with "Change" for an override and "Let Dipbot decide" to hand them back. Locked, with the reason, once the
 * event has started.
 */
export function EventPoints({ event, edit, onEdit, locked, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const opened = useRef(false);
  // Opening the override moves focus to the number (and only on an open the admin asked for, never on load).
  useEffect(() => {
    if (edit.mode === "set" && opened.current) input.current?.focus();
    opened.current = false;
  }, [edit.mode]);
  const open = () => { opened.current = true; onEdit({ mode: "set", text: String(event.pointsValue) }); };
  const manual = event.pointsSource === "admin";
  const unassigned = event.pointsSource === undefined && event.pointsValue === 0;
  const toDipbot = () => onEdit({ mode: "dipbot" });

  const keep = () => onEdit({ mode: "keep" });
  // The way back out of an open override or a pending hand-back, naming the number it keeps.
  const keepLabel = unassigned ? t("events.points.keep") : t("events.points.keepCount", { count: event.pointsValue });
  // One slot, one look: a small pill names who set the points (Dipbot's carries its mark and tint).
  const source = event.pointsSource === "dipbot"
    ? <span className="dipbot-tag"><DipbotMark size={14} /><span>{t("events.points.byDipbot")}</span></span>
    : event.pointsSource === "fallback" ? <span className="points-source">{t("events.points.byRule")}</span>
    : manual ? <span className="points-source">{t("events.points.byPerson")}</span> : null;
  const hint = locked ? t("events.points.locked") : event.pointsSource === "fallback" ? t("events.points.ruleHint") : t("events.points.hint");

  return (
    <div className="section points">
      <h2 id="points-heading">{t("events.points.title")}</h2>
      {edit.mode === "set" ? (
        <div className="field">
          <label htmlFor="points">{t("events.points.label")}</label>
          <div className="points-edit">
            <input ref={input} id="points" type="number" inputMode="numeric" min={POINTS_LIMITS.min} max={POINTS_LIMITS.max} step={1}
              value={edit.text} aria-invalid={error ? true : undefined} aria-describedby={error ? "points-error" : "points-hint"}
              onChange={(e) => onEdit({ mode: "set", text: e.target.value })} />
            <Button onClick={keep}>{keepLabel}</Button>
            {(manual || unassigned) && <DipbotAction label={t("events.points.letDipbot")} onClick={toDipbot} />}
          </div>
          {error
            ? <span className="error" id="points-error">{error}</span>
            : <span className="hint" id="points-hint">{t("events.points.inputHint", { min: POINTS_LIMITS.min, max: POINTS_LIMITS.max })} {t("events.points.hint")}</span>}
        </div>
      ) : (
        <div className="points-summary" role="group" aria-labelledby="points-heading">
          <div className="points-line" aria-live="polite">
            {edit.mode === "dipbot" ? <span className="points-pending"><DipbotMark size={16} />{t("events.points.dipbotOnSave")}</span> : (
              <>
                <span className="points-value">{unassigned ? t("events.points.none") : t("events.points.value", { count: event.pointsValue })}</span>
                {source}
              </>
            )}
          </div>
          {edit.mode !== "dipbot" && <span className="hint" id="points-hint">{hint}</span>}
          {error && <span className="error" id="points-error">{error}</span>}
          {!locked && (
            <div className="points-actions">
              {edit.mode === "dipbot" ? (
                <>
                  <Button onClick={keep}>{keepLabel}</Button>
                  <Button onClick={open}>{t("events.points.set")}</Button>
                </>
              ) : (
                <>
                  <Button onClick={open} aria-describedby="points-hint" aria-label={unassigned ? undefined : t("events.points.changeName")}>{unassigned ? t("events.points.set") : t("events.points.change")}</Button>
                  {(manual || unassigned) && <DipbotAction label={t("events.points.letDipbot")} onClick={toDipbot} />}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
