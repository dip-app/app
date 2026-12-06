import { FieldPath, Timestamp, type Firestore, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { EndingChallengeReader, MemberPager, SubmissionDirectory, WeeklyTheme, WeeklyThemeReader } from "../application/routerPorts";
import { isCompanyAudienceMember } from "../domain/audience";

const MAX_THEMES = 200;

/** Admin SDK adapter: weekly themes across companies and paged company members (server-side only). */
/** A stored weekly challenge as the schedulers see it, or null when the document fails the shape check. */
function themeOf(doc: QueryDocumentSnapshot): WeeklyTheme | null {
  const data = doc.data();
  const companyId = doc.ref.parent.parent?.parent.id === "companies" ? doc.ref.parent.parent.id : null;
  if (!companyId || data.companyId !== companyId || typeof data.title !== "string") return null;
  const start = data.startDate instanceof Timestamp ? data.startDate.toDate() : null;
  const end = data.endDate instanceof Timestamp ? data.endDate.toDate() : null;
  if (!start || !end) return null;
  return {
    companyId, challengeId: doc.id, title: data.title, startDate: start, endDate: end,
    ...(typeof data.description === "string" ? { description: data.description } : {}),
    ...(typeof data.coverImageURL === "string" ? { coverImageURL: data.coverImageURL } : {}),
    ...(typeof data.pointsReward === "number" ? { pointsReward: data.pointsReward } : {}),
  };
}

export class FirestoreThemes implements WeeklyThemeReader, MemberPager, EndingChallengeReader, SubmissionDirectory {
  constructor(private readonly db: Firestore) {}

  /**
   * Collection-group query on `challenges` (`type == "weekly"`, range on `startDate`): needs the composite
   * collection-group index (type ASC, startDate ASC). Documents that fail the shape check are skipped.
   */
  async startedBetween(from: Date, to: Date): Promise<WeeklyTheme[]> {
    const snapshot = await this.db.collectionGroup("challenges")
      .where("type", "==", "weekly")
      .where("startDate", ">", Timestamp.fromDate(from))
      .where("startDate", "<=", Timestamp.fromDate(to))
      .orderBy("startDate").limit(MAX_THEMES).get();
    return snapshot.docs.map(themeOf).filter((theme): theme is WeeklyTheme => theme !== null);
  }

  /**
   * Collection-group query on `challenges` (`type == "weekly"`, range on `endDate`): needs the composite
   * collection-group index (type ASC, endDate ASC).
   */
  async endingBetween(from: Date, to: Date): Promise<WeeklyTheme[]> {
    const snapshot = await this.db.collectionGroup("challenges")
      .where("type", "==", "weekly")
      .where("endDate", ">", Timestamp.fromDate(from))
      .where("endDate", "<=", Timestamp.fromDate(to))
      .orderBy("endDate").limit(MAX_THEMES).get();
    return snapshot.docs.map(themeOf).filter((theme): theme is WeeklyTheme => theme !== null);
  }

  /** One batched read of the deterministic submission ids (`{challengeId}_{uid}`); any status counts as submitted. */
  async submittedAmong(companyId: string, challengeId: string, uids: readonly string[]): Promise<Set<string>> {
    if (uids.length === 0) return new Set();
    const submissions = this.db.collection("companies").doc(companyId).collection("challenges").doc(challengeId).collection("submissions");
    const snapshots = await this.db.getAll(...uids.map((uid) => submissions.doc(`${challengeId}_${uid}`)), { fieldMask: ["userId"] });
    const done = new Set<string>();
    snapshots.forEach((snapshot, index) => { if (snapshot.exists) done.add(uids[index]!); });
    return done;
  }

  async page(companyId: string, afterUid: string | null, limit: number): Promise<{ uids: string[]; last: string | null }> {
    let query = this.db.collection("users").where("companyId", "==", companyId)
      .orderBy(FieldPath.documentId()).select("role", "status").limit(limit);
    if (afterUid) query = query.startAfter(afterUid);
    const snapshot = await query.get();
    // Every active member whatever the role (organizers included); invited and deactivated users are left out.
    const uids = snapshot.docs.filter((doc) => isCompanyAudienceMember({ role: doc.get("role"), status: doc.get("status") })).map((doc) => doc.id);
    const last = snapshot.size < limit ? null : snapshot.docs[snapshot.size - 1]!.id;
    return { uids, last };
  }
}
