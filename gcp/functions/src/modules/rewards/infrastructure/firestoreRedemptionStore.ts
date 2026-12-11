import { Timestamp, type Firestore } from "firebase-admin/firestore";
import type { RedemptionStore, RedemptionTransaction, StoredRedemption } from "../application/redeemReward";

/** `users/{uid}/rewardRedemptions/{rewardId}` reads and the create-only write of redeemRewardV1 (Admin SDK, one transaction). */
export class FirestoreRedemptionStore implements RedemptionStore {
  constructor(private readonly db: Firestore) {}

  runTransaction<T>(work: (tx: RedemptionTransaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (transaction) => {
      const ref = (uid: string, rewardId: string) => this.db.collection("users").doc(uid).collection("rewardRedemptions").doc(rewardId);
      return work({
        getRedemption: async (uid, rewardId) => {
          const snap = await transaction.get(ref(uid, rewardId));
          return snap.exists ? (snap.data() ?? {}) : null;
        },
        createRedemption: (uid: string, redemption: StoredRedemption) => {
          transaction.create(ref(uid, redemption.rewardId), {
            rewardId: redemption.rewardId, code: redemption.code, redeemedAt: Timestamp.fromDate(redemption.redeemedAt),
          });
        },
      });
    });
  }
}
