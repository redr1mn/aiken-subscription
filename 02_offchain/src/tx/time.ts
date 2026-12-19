import {
  SLOT_CONFIG_NETWORK,
  slotToBeginUnixTime,
  unixTimeToEnclosingSlot,
} from "@meshsdk/core";
import {
  CYCLE_DURATION_MS,
  MAX_TX_WINDOW_MS,
  TX_WINDOW_FUTURE_MS,
  TX_WINDOW_PAST_MS,
} from "../config.js";

export interface TxTimeWindow {
  lowerSlot: number;
  upperSlot: number;
  tLowMs: number;
  tHighMs: number;
  nextBillingMs: number;
}

const PREPROD_SLOTS = SLOT_CONFIG_NETWORK.preprod;
const WINDOW_SLOTS = Math.floor(
  (TX_WINDOW_PAST_MS + TX_WINDOW_FUTURE_MS) / PREPROD_SLOTS.slotLength,
);

function ceilUnixTimeToSlot(unixMs: number): number {
  return (
    Math.ceil((unixMs - PREPROD_SLOTS.zeroTime) / PREPROD_SLOTS.slotLength) +
    PREPROD_SLOTS.zeroSlot
  );
}

/**
 * Compute a tight Preprod slot window [lowerSlot, upperSlot] <= 120s for `Subscribe`.
 * `nextBillingMs` equals exact `slotToBeginUnixTime(upperSlot) + cycleDurationMs`
 * so on-chain `t_high + cycle_duration` matches off-chain Datum to the millisecond.
 */
export function computeSubscribeTimeWindow(
  nowMs: number = Date.now(),
  cycleDurationMs: number = CYCLE_DURATION_MS,
): TxTimeWindow {
  const lowerSlot = unixTimeToEnclosingSlot(
    nowMs - TX_WINDOW_PAST_MS,
    PREPROD_SLOTS,
  );
  const upperSlot = lowerSlot + WINDOW_SLOTS;
  const tLowMs = slotToBeginUnixTime(lowerSlot, PREPROD_SLOTS);
  const tHighMs = slotToBeginUnixTime(upperSlot, PREPROD_SLOTS);

  if (tHighMs - tLowMs > MAX_TX_WINDOW_MS) {
    throw new Error("Cửa sổ thời gian giao dịch vượt quá 120 giây.");
  }

  return {
    lowerSlot,
    upperSlot,
    tLowMs,
    tHighMs,
    nextBillingMs: tHighMs + cycleDurationMs,
  };
}

/**
 * Compute a tight Preprod slot window for `SingleCharge` or `BatchCharge`:
 * guarantees `tLowMs >= maxDueMs` and `0 < tHighMs - tLowMs <= 120_000`.
 */
export function computeChargeTimeWindow(
  maxDueMs: number,
  nowMs: number = Date.now(),
  cycleDurationMs: number = CYCLE_DURATION_MS,
): TxTimeWindow {
  if (nowMs < maxDueMs) {
    throw new Error(
      `Gói thuê bao chưa đến hạn thu phí (còn ${Math.ceil((maxDueMs - nowMs) / 1000)} giây).`,
    );
  }

  const dueSlot = ceilUnixTimeToSlot(maxDueMs);
  const nowBufferedSlot = unixTimeToEnclosingSlot(
    nowMs - 15_000,
    PREPROD_SLOTS,
  );
  const lowerSlot = Math.max(dueSlot, nowBufferedSlot);
  const upperSlot = lowerSlot + WINDOW_SLOTS;

  const tLowMs = slotToBeginUnixTime(lowerSlot, PREPROD_SLOTS);
  const tHighMs = slotToBeginUnixTime(upperSlot, PREPROD_SLOTS);

  if (tLowMs < maxDueMs) {
    throw new Error("Slot giới hạn dưới chưa vượt qua hạn thu phí.");
  }
  if (tHighMs - tLowMs > MAX_TX_WINDOW_MS) {
    throw new Error("Cửa sổ thời gian giao dịch vượt quá 120 giây.");
  }

  return {
    lowerSlot,
    upperSlot,
    tLowMs,
    tHighMs,
    nextBillingMs: tHighMs + cycleDurationMs,
  };
}
