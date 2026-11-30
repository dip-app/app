// @i18n-migrated

import type { Ref } from "react";
import { InlineNotice } from "./InlineNotice";

export interface ErrorSummaryItem {
  /** DOM id of the control to focus. Items with the same target and label are listed once (the first wins). */
  target: string;
  /** The field's name as it reads on the form ("Cover image"). Empty when the message already names the field. */
  label: string;
  /** What to fix. Leave it empty when the field shows its own message under it: the line is then the field's name alone. */
  message: string;
}

/**
 * A form's one alert after a submit that found something to fix (GOV.UK error summary pattern): the title, then a link
 * to each field. The form moves focus to the summary (pass `ref`), so it is not a live region: focus announces it once.
 * Each field's message stays next to the field; the alert names the field and repeats a message only when the page shows
 * it nowhere else. Lines that are names alone read as one comma list ("Title, Capacity").
 */
export function ErrorSummary({ title, items, ref }: { title: string; items: readonly ErrorSummaryItem[]; ref?: Ref<HTMLDivElement> }) {
  const seen = new Set<string>();
  const unique = items.filter((item) => { const key = `${item.target}\n${item.label}`; return seen.has(key) ? false : (seen.add(key), true); });
  if (unique.length === 0) return null;
  const namesOnly = unique.every((item) => item.label && !item.message);
  function jump(event: React.MouseEvent<HTMLAnchorElement>, target: string) {
    const control = document.getElementById(target);
    if (!control) return;
    event.preventDefault();
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: "center", behavior: "auto" });
  }
  return (
    <InlineNotice tone="error" ref={ref} announce={false} title={title} className="error-summary">
      <ul className={`error-summary-list${namesOnly ? " names" : ""}`}>
        {unique.map((item) => (
          <li key={`${item.target}-${item.label}`}>
            <a href={`#${item.target}`} onClick={(event) => jump(event, item.target)}>{item.label && item.message ? `${item.label}: ${item.message}` : item.label || item.message}</a>
          </li>
        ))}
      </ul>
    </InlineNotice>
  );
}
