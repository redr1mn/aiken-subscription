import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { UTxO } from "@meshsdk/core";
import { CYCLE_DURATION_MS, MAX_TX_WINDOW_MS } from "../src/config.js";
import { translateCardanoError } from "../src/errors.js";
import { sortVaultsCanonical } from "../src/queries.js";
import {
  computeChargeTimeWindow,
  computeSubscribeTimeWindow,
} from "../src/tx/time.js";

function makeDummyVault(txHash: string, outputIndex: number) {
  return {
    utxo: {
      input: { txHash, outputIndex },
      output: { address: "addr_test1...", amount: [] },
    } as UTxO,
  };
}

describe("canonical Vault sorting for Withdraw-Zero Batch Collect", () => {
  it("[property] sorts lexicographically by (txHash, outputIndex) and is idempotent", () => {
    const hex64Arb = fc
      .array(fc.constantFrom("0", "1", "a", "b", "c", "f"), {
        minLength: 64,
        maxLength: 64,
      })
      .map((chars) => chars.join(""));

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            txHash: hex64Arb,
            outputIndex: fc.integer({ min: 0, max: 10 }),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (items) => {
          const vaults = items.map((i) => makeDummyVault(i.txHash, i.outputIndex));
          const sortedOnce = sortVaultsCanonical(vaults);
          const sortedTwice = sortVaultsCanonical(sortedOnce);

          expect(sortedTwice).toEqual(sortedOnce);
          for (let i = 1; i < sortedOnce.length; i++) {
            const prev = sortedOnce[i - 1].utxo.input;
            const curr = sortedOnce[i].utxo.input;
            const cmp =
              prev.txHash < curr.txHash
                ? -1
                : prev.txHash > curr.txHash
                  ? 1
                  : prev.outputIndex - curr.outputIndex;
            expect(cmp).toBeLessThanOrEqual(0);
          }
        },
      ),
    );
  });
});

describe("Preprod validity_range slot window calculation", () => {
  it("[property] Subscribe window always stays within 120s and aligns nextBillingMs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000_000, max: 1_850_000_000_000 }),
        (nowMs) => {
          const win = computeSubscribeTimeWindow(nowMs);
          expect(win.tHighMs - win.tLowMs).toBeGreaterThan(0);
          expect(win.tHighMs - win.tLowMs).toBeLessThanOrEqual(MAX_TX_WINDOW_MS);
          expect(win.nextBillingMs).toBe(win.tHighMs + CYCLE_DURATION_MS);
        },
      ),
    );
  });

  it("[property] Charge window guarantees tLowMs >= maxDueMs and <= 120s span", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000_000, max: 1_850_000_000_000 }),
        fc.integer({ min: 0, max: 3_600_000 }),
        (dueMs, lateMs) => {
          const win = computeChargeTimeWindow(dueMs, dueMs + lateMs);
          expect(win.tLowMs).toBeGreaterThanOrEqual(dueMs);
          expect(win.tHighMs - win.tLowMs).toBeGreaterThan(0);
          expect(win.tHighMs - win.tLowMs).toBeLessThanOrEqual(MAX_TX_WINDOW_MS);
          expect(win.nextBillingMs).toBe(win.tHighMs + CYCLE_DURATION_MS);
        },
      ),
    );
  });

  it("throws when charging before due timestamp", () => {
    expect(() =>
      computeChargeTimeWindow(1_700_000_600_000, 1_700_000_599_000),
    ).toThrow();
  });
});

describe("translateCardanoError", () => {
  it("maps user decline, collateral, UTxO contention, validity, stake reg, min-UTxO, and balance errors", () => {
    expect(translateCardanoError(new Error("User declined to sign")).title).toContain(
      "hủy ký",
    );
    expect(translateCardanoError("No collateral set in wallet").title).toContain(
      "Collateral",
    );
    expect(translateCardanoError("BadInputsUTxO").title).toContain("UTxO");
    expect(
      translateCardanoError("OutsideValidityIntervalUTxO").title,
    ).toContain("thời gian");
    expect(translateCardanoError("StakeKeyNotRegisteredDELEG").title).toContain(
      "Stake Credential",
    );
    expect(translateCardanoError("OutputTooSmallUTxO").title).toContain("min-UTxO");
    expect(translateCardanoError("Insufficient funds").title).toContain("số dư");
  });
});
