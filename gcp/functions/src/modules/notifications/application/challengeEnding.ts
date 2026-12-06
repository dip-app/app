import type { Locale } from "../../i18n";
import { CHALLENGE_ENDING_LOOKAHEAD_MS, challengeEndingId, endsTomorrow } from "../domain/challengeEnding";
import { challengeEndingPush } from "../domain/push";
import type { Deliver } from "./newTriggers";
import type { NotificationRequest } from "./router";
import type { DeliveryLog, EndingChallengeReader, MemberPager, SubmissionDirectory, WeeklyTheme } from "./routerPorts";

/**
 * "Challenge ends tomorrow" (docs/design/push-catalog.md row 17). Recipients: active company members (any role,
 * `isCompanyAudienceMember`) without a submission for the challenge. There is no explicit "joined" state in the model
 * (`participantCount` is incremented by the first submission), so "eligible and has not submitted" is the audience.
 * One router request per recipient, id `challenge_ending_{hash(challengeId/uid)}`, so the receipt is per challenge and
 * user: a rerun, a retry or a member who moves between member pages is never pushed twice.
 */

export function challengeEndingRequest(challenge: WeeklyTheme, uid: string): NotificationRequest {
  const build = (locale: Locale) =>
    challengeEndingPush(challenge.companyId, challenge.challengeId, challenge.title, challenge.pointsReward ?? 0, challenge.endDate, locale);
  return {
    id: challengeEndingId(challenge.challengeId, uid), kind: "challenge_ending", companyId: challenge.companyId,
    recipients: [{ uid }], push: build("en"), pushFor: build,
  };
}

export interface ChallengeEndingDeps {
  challenges: EndingChallengeReader;
  members: MemberPager;
  submissions: SubmissionDirectory;
  deliver: Deliver;
  /** Optional cheap receipt pre-check (`{companyId}/{id}`): a recipient already pushed costs one read, not a router pass. */
  isDone?: (receiptKey: string) => Promise<boolean>;
  now: () => Date;
  logger?: DeliveryLog;
}

export interface ChallengeEndingStats {
  /** Challenges whose last day is tomorrow. */
  challenges: number;
  /** Non-submitting members considered. */
  recipients: number;
  /** Router requests made (receipt not yet done). */
  delivered: number;
  /** Recipients skipped by the receipt pre-check. */
  alreadySent: number;
  /** Recipients or challenges that threw; the rest of the run continues. */
  failed: number;
}

const MEMBER_PAGE = 300;
const MAX_MEMBER_PAGES = 100;
const PARALLELISM = 10;

const errorName = (error: unknown): string => (error instanceof Error ? error.name : "UnknownError");

export async function runChallengeEndingPushes(deps: ChallengeEndingDeps): Promise<ChallengeEndingStats> {
  const now = deps.now();
  const candidates = await deps.challenges.endingBetween(now, new Date(now.getTime() + CHALLENGE_ENDING_LOOKAHEAD_MS));
  const due = candidates.filter((challenge) => challenge.title.trim().length > 0 && endsTomorrow(challenge, now));
  const stats: ChallengeEndingStats = { challenges: due.length, recipients: 0, delivered: 0, alreadySent: 0, failed: 0 };
  const log = (fields: Record<string, unknown>) => { try { deps.logger?.error("challenge ending push failed", fields); } catch { /* logging must not throw */ } };

  for (const challenge of due) {
    const ids = { companyId: challenge.companyId, challengeId: challenge.challengeId };
    try {
      let after: string | null = null;
      for (let page = 0; page < MAX_MEMBER_PAGES; page++) {
        const members = await deps.members.page(challenge.companyId, after, MEMBER_PAGE);
        if (members.uids.length > 0) {
          const submitted = await deps.submissions.submittedAmong(challenge.companyId, challenge.challengeId, members.uids);
          const pending = members.uids.filter((uid) => !submitted.has(uid));
          stats.recipients += pending.length;
          for (let offset = 0; offset < pending.length; offset += PARALLELISM) {
            await Promise.all(pending.slice(offset, offset + PARALLELISM).map(async (uid) => {
              try {
                const request = challengeEndingRequest(challenge, uid);
                if (deps.isDone && await deps.isDone(`${request.companyId}/${request.id}`)) { stats.alreadySent++; return; }
                await deps.deliver(request);
                stats.delivered++;
              } catch (error) {
                // One recipient must not stop the others; its missing receipt lets a retry deliver it. Ids only.
                stats.failed++;
                log({ ...ids, error: errorName(error) });
              }
            }));
          }
        }
        after = members.last;
        if (after === null) break;
      }
    } catch (error) {
      stats.failed++;
      log({ ...ids, error: errorName(error) });
    }
  }
  return stats;
}
