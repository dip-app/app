"use client";
// @i18n-migrated

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Button } from "@/components/kit";
import { readHandoffToken } from "@/lib/handoff";
import { t } from "@/lib/i18n";

/**
 * `/admin/handoff/#id_token=...`: the DIP iOS app opens the portal here, already signed in (lib/handoff.ts).
 * The fragment is removed from the address and history first, so the token is never left in a reloadable URL.
 */
export default function Handoff() {
  const { session, signInWithHandoff } = useApp();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  // Runs once per page load (React's development double effect must not spend the token twice).
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = readHandoffToken(window.location.hash);
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (!token) {
      if (session) router.replace("/overview/");
      else setFailed(true);
      return;
    }
    signInWithHandoff(token).then(() => router.replace("/overview/"), () => setFailed(true));
  }, [router, session, signInWithHandoff]);

  return (
    <main id="main" className="status-page">
      {failed ? (
        <div className="empty" role="alert">
          <h1>{t("login.handoff.failedTitle")}</h1>
          <p>{t("login.handoff.failedBody")}</p>
          <div className="empty-action status-actions">
            <Button variant="primary" href="/login/">{t("login.handoff.toLogin")}</Button>
          </div>
        </div>
      ) : (
        <div className="empty" role="status">
          <p>{t("login.handoff.working")}</p>
        </div>
      )}
    </main>
  );
}
