import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { BASE_FEE_LOVELACE, CYCLE_DURATION_MS } from "../src/config.js";
import {
  getCycleFeeLovelace,
  getDiscountPercent,
  getNextTierProgress,
  getTierName,
} from "../src/pricing.js";
import {
  calculateMinVaultUtxoLovelace,
  classifyVault,
  estimateVaultOutputCborBytes,
} from "../src/minUtxo.js";

describe("pricing & tier rules", () => {
  it("computes exact Bronze (0%), Silver (10%), and Gold (20%) tiers and fees", () => {
    expect(getTierName(1)).toBe("Bronze");
    expect(getTierName(2)).toBe("Bronze");
    expect(getTierName(3)).toBe("Silver");
    expect(getTierName(5)).toBe("Silver");
    expect(getTierName(6)).toBe("Gold");
    expect(getTierName(12)).toBe("Gold");

    expect(getDiscountPercent(1)).toBe(0);
    expect(getDiscountPercent(3)).toBe(10);
    expect(getDiscountPercent(6)).toBe(20);

    expect(getCycleFeeLovelace(1)).toBe(10_000_000n);
    expect(getCycleFeeLovelace(2)).toBe(10_000_000n);
    expect(getCycleFeeLovelace(3)).toBe(9_000_000n);
    expect(getCycleFeeLovelace(5)).toBe(9_000_000n);
    expect(getCycleFeeLovelace(6)).toBe(8_000_000n);
  });

  it("computes next tier progression accurately", () => {
    expect(getNextTierProgress(1)).toEqual({
      currentTier: "Bronze",
      nextTier: "Silver",
      cyclesUntilNextTier: 2,
      nextDiscountPercent: 10,
    });
    expect(getNextTierProgress(2).cyclesUntilNextTier).toBe(1);
    expect(getNextTierProgress(3)).toEqual({
      currentTier: "Silver",
      nextTier: "Gold",
      cyclesUntilNextTier: 3,
      nextDiscountPercent: 20,
    });
    expect(getNextTierProgress(6)).toEqual({
      currentTier: "Gold",
      nextTier: null,
      cyclesUntilNextTier: 0,
      nextDiscountPercent: 20,
    });
  });

  it("[property] fees are monotonically non-increasing across cycles", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (cycle) => {
        const feeNow = getCycleFeeLovelace(cycle);
        const feeNext = getCycleFeeLovelace(cycle + 1);
        expect(feeNow).toBeGreaterThanOrEqual(8_000_000n);
        expect(feeNow).toBeLessThanOrEqual(BASE_FEE_LOVELACE);
        expect(feeNext <= feeNow).toBe(true);
      }),
    );
  });
});

describe("min-UTxO & Vault status classification", () => {
  const baseTime = 1_700_000_000_000;

  it("classifies Bronze Vault with 11 ADA (10 ADA fee + ~1.5+ ADA min-UTxO) as due_insufficient", () => {
    const state = {
      memberIndex: 1,
      paidCycles: 1,
      nextBilling: baseTime,
    };
    const result = classifyVault({
      balanceLovelace: 11_000_000n,
      state,
      nowMs: baseTime + 5_000,
    });

    expect(result.status).toBe("due_insufficient");
    expect(result.nextFeeLovelace).toBe(10_000_000n);
    expect(result.minUtxoLovelace).toBeGreaterThan(1_000_000n);
    expect(result.shortfallLovelace).toBe(
      result.nextFeeLovelace + result.minUtxoLovelace - 11_000_000n,
    );
    expect(result.shortfallLovelace).toBeGreaterThan(0n);
  });

  it("classifies active Vault before nextBilling regardless of balance", () => {
    const result = classifyVault({
      balanceLovelace: 5_000_000n,
      state: { memberIndex: 2, paidCycles: 1, nextBilling: baseTime + CYCLE_DURATION_MS },
      nowMs: baseTime + 1_000,
    });
    expect(result.status).toBe("active");
    expect(result.msUntilDue).toBe(CYCLE_DURATION_MS - 1_000);
  });

  it("[property] min-UTxO estimate stays within realistic Cardano Babbage bounds", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (memberIndex, paidCycles, nextBilling) => {
          const bytes = estimateVaultOutputCborBytes(memberIndex, paidCycles, nextBilling);
          const minUtxo = calculateMinVaultUtxoLovelace({
            memberIndex,
            paidCycles,
            nextBilling,
          });
          expect(bytes).toBeGreaterThan(150);
          expect(bytes).toBeLessThan(350);
          expect(minUtxo).toBeGreaterThan(1_400_000n);
          expect(minUtxo).toBeLessThan(2_500_000n);
        },
      ),
    );
  });

  it("[property] due classification strictly obeys balance >= nextFee + minUtxo and shortfall conservation", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000 }),
        fc.integer({ min: 1, max: 20 }),
        fc.bigInt({ min: 0n, max: 50_000_000n }),
        (memberIndex, paidCycles, balanceLovelace) => {
          const nowMs = baseTime + CYCLE_DURATION_MS;
          const result = classifyVault({
            balanceLovelace,
            state: { memberIndex, paidCycles, nextBilling: baseTime },
            nowMs,
          });

          if (balanceLovelace >= result.requiredBalanceLovelace) {
            expect(result.status).toBe("due_collectible");
            expect(result.shortfallLovelace).toBe(0n);
          } else {
            expect(result.status).toBe("due_insufficient");
            expect(balanceLovelace + result.shortfallLovelace).toBe(
              result.requiredBalanceLovelace,
            );
          }
        },
      ),
    );
  });
});
