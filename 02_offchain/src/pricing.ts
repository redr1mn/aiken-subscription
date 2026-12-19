import {
  BASE_FEE_LOVELACE,
  IMAGE_BRONZE,
  IMAGE_GOLD,
  IMAGE_SILVER,
  TIER_BRONZE,
  TIER_GOLD,
  TIER_SILVER,
} from "./config.js";

export type MembershipTier = typeof TIER_BRONZE | typeof TIER_SILVER | typeof TIER_GOLD;

export interface NextTierProgress {
  currentTier: MembershipTier;
  nextTier: MembershipTier | null;
  cyclesUntilNextTier: number;
  nextDiscountPercent: 0 | 10 | 20;
}

/**
 * Determine membership tier from paid cycles:
 * - Bronze: cycles 1..2 (0% discount)
 * - Silver: cycles 3..5 (10% discount)
 * - Gold:   cycles 6+   (20% discount)
 */
export function getTierName(paidCycles: number): MembershipTier {
  if (paidCycles <= 2) return TIER_BRONZE;
  if (paidCycles <= 5) return TIER_SILVER;
  return TIER_GOLD;
}

/**
 * Static IPFS artwork URI matching the membership tier.
 */
export function getTierImage(paidCycles: number): string {
  if (paidCycles <= 2) return IMAGE_BRONZE;
  if (paidCycles <= 5) return IMAGE_SILVER;
  return IMAGE_GOLD;
}

/**
 * Discount percentage associated with a cycle number.
 */
export function getDiscountPercent(paidCycles: number): 0 | 10 | 20 {
  if (paidCycles <= 2) return 0;
  if (paidCycles <= 5) return 10;
  return 20;
}

/**
 * Exact fee in Lovelace for the target cycle number (`newPaidCycles`),
 * matching `pricing.cycle_fee` on-chain.
 */
export function getCycleFeeLovelace(
  targetCycle: number,
  baseFee: bigint = BASE_FEE_LOVELACE,
): bigint {
  if (targetCycle <= 2) return baseFee;
  if (targetCycle <= 5) return (baseFee * 90n) / 100n;
  return (baseFee * 80n) / 100n;
}

/**
 * Compute tier progression metrics for Subscriber Portal display.
 */
export function getNextTierProgress(paidCycles: number): NextTierProgress {
  const currentTier = getTierName(paidCycles);
  if (paidCycles < 3) {
    return {
      currentTier,
      nextTier: TIER_SILVER,
      cyclesUntilNextTier: 3 - paidCycles,
      nextDiscountPercent: 10,
    };
  }
  if (paidCycles < 6) {
    return {
      currentTier,
      nextTier: TIER_GOLD,
      cyclesUntilNextTier: 6 - paidCycles,
      nextDiscountPercent: 20,
    };
  }
  return {
    currentTier,
    nextTier: null,
    cyclesUntilNextTier: 0,
    nextDiscountPercent: 20,
  };
}
