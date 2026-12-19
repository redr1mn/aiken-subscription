import type {
  MembershipTier,
  SerializedVaultRecord,
  TxActionType,
  TxAmountSign,
  VaultStatus,
} from "./types";

const LOVELACE_PER_ADA = 1_000_000n;
const CENT_LOVELACE = 10_000n;

function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const rem = abs % 100n;
  return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}.${rem
    .toString()
    .padStart(2, "0")}`;
}

export function formatAdaCeil(
  lovelaceInput: string | bigint,
  decimals = 2,
): string {
  const value =
    typeof lovelaceInput === "bigint" ? lovelaceInput : BigInt(lovelaceInput || "0");
  const negative = value < 0n;
  const abs = negative ? -value : value;

  if (decimals <= 0) {
    const wholeCeil = (abs + LOVELACE_PER_ADA - 1n) / LOVELACE_PER_ADA;
    return `${negative ? "-" : ""}${wholeCeil.toLocaleString("en-US")}`;
  }

  const clampedDecimals = Math.min(6, decimals);
  const scale = 10n ** BigInt(clampedDecimals);
  const step = LOVELACE_PER_ADA / scale;
  const units = (abs + step - 1n) / step;
  const whole = units / scale;
  const frac = units % scale;
  return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}.${frac
    .toString()
    .padStart(clampedDecimals, "0")}`;
}

export interface VaultDisplayAmounts {
  totalFormatted: string;
  minUtxoFormatted: string;
  availableFormatted: string;
}

/**
 * Derive total, min-UTxO, and available ADA display strings from the same
 * lovelace source using identical 2-decimal floor truncation so displayed
 * values always satisfy: total - minUtxo === available (no 0.01 drift).
 */
export function computeVaultDisplayAmounts(
  totalLovelace: string | bigint,
  minUtxoLovelace: string | bigint,
): VaultDisplayAmounts {
  const rawTotal =
    typeof totalLovelace === "bigint" ? totalLovelace : BigInt(totalLovelace || "0");
  const rawMinUtxo =
    typeof minUtxoLovelace === "bigint"
      ? minUtxoLovelace
      : BigInt(minUtxoLovelace || "0");
  const total = rawTotal > 0n ? rawTotal : 0n;
  const minUtxo = rawMinUtxo > 0n ? rawMinUtxo : 0n;

  const totalCents = total / CENT_LOVELACE;
  const minUtxoCents = minUtxo / CENT_LOVELACE;
  const availableCents =
    total > minUtxo && totalCents > minUtxoCents ? totalCents - minUtxoCents : 0n;

  return {
    totalFormatted: formatCents(totalCents),
    minUtxoFormatted: formatCents(minUtxoCents),
    availableFormatted: formatCents(availableCents),
  };
}

export function makeUtxoKey(txHash: string, outputIndex: number): string {
  return `${txHash.toLowerCase()}#${outputIndex}`;
}

/**
 * Exact BigInt-based ADA formatter to avoid floating-point rounding drift.
 */
export function formatAda(lovelaceInput: string | bigint, decimals = 2): string {
  const value =
    typeof lovelaceInput === "bigint" ? lovelaceInput : BigInt(lovelaceInput || "0");
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / LOVELACE_PER_ADA;
  const frac = abs % LOVELACE_PER_ADA;

  if (decimals <= 0) {
    return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}`;
  }

  const fracPadded = frac.toString().padStart(6, "0");
  const fracSlice = fracPadded.slice(0, decimals).padEnd(decimals, "0");
  return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}.${fracSlice}`;
}

export function parseAdaToLovelace(input: string): bigint | null {
  const trimmed = input.trim().replace(/,/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const fracPadded = fracPart.padEnd(6, "0");
  const total = BigInt(wholePart) * LOVELACE_PER_ADA + BigInt(fracPadded);
  return total > 0n ? total : null;
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatElapsed(startedAtMs: number, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  return `${seconds}s`;
}

export function shortenAddress(addr: string, head = 12, tail = 8): string {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

export function shortenTxHash(hash: string): string {
  if (!hash || hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-8)}`;
}

export function cardanoscanTxUrl(txHash: string): string {
  return `https://preprod.cardanoscan.io/transaction/${txHash}`;
}

export function getTierDiscountPercent(tier: MembershipTier): number {
  if (tier === "Gold") return 20;
  if (tier === "Silver") return 10;
  return 0;
}

export function getTierLabel(tier: MembershipTier): string {
  const discount = getTierDiscountPercent(tier);
  return discount > 0 ? `${tier} (-${discount}%)` : `${tier} (0%)`;
}

export interface TierProgressInfo {
  currentTier: MembershipTier;
  nextTier: MembershipTier | null;
  cyclesToNextTier: number;
  progressPercent: number;
  targetCycles: number;
  hint: string;
}

export function getTierProgress(paidCycles: number): TierProgressInfo {
  if (paidCycles >= 6) {
    return {
      currentTier: "Gold",
      nextTier: null,
      cyclesToNextTier: 0,
      progressPercent: 100,
      targetCycles: 6,
      hint: "Đã đạt hạng cao nhất (-20% mỗi chu kỳ)",
    };
  }
  if (paidCycles >= 3) {
    const remaining = 6 - paidCycles;
    return {
      currentTier: "Silver",
      nextTier: "Gold",
      cyclesToNextTier: remaining,
      progressPercent: Math.round(((paidCycles - 2) / 4) * 100),
      targetCycles: 6,
      hint: `Còn ${remaining} chu kỳ để lên Gold (-20%)`,
    };
  }
  const remaining = 3 - paidCycles;
  return {
    currentTier: "Bronze",
    nextTier: "Silver",
    cyclesToNextTier: remaining,
    progressPercent: Math.round((paidCycles / 3) * 100),
    targetCycles: 3,
    hint: `Còn ${remaining} chu kỳ để lên Silver (-10%)`,
  };
}

export function getStatusLabel(status: VaultStatus): string {
  switch (status) {
    case "active":
      return "Còn hạn";
    case "due_collectible":
      return "Đến hạn (Đủ số dư)";
    case "due_insufficient":
      return "Đến hạn (Thiếu số dư)";
  }
}

/**
 * Re-evaluate a Vault's due status live on the client as the clock ticks past `nextBilling`,
 * without waiting for a server refetch.
 */
export function evaluateVaultStatusAt(
  vault: SerializedVaultRecord,
  nowMs: number,
): { status: VaultStatus; msUntilDue: number } {
  const msUntilDue = Math.max(0, vault.state.nextBilling - nowMs);
  if (nowMs < vault.state.nextBilling) {
    return { status: "active", msUntilDue };
  }
  const balance = BigInt(vault.balanceLovelace);
  const required = BigInt(vault.classification.requiredBalanceLovelace);
  return {
    status: balance >= required ? "due_collectible" : "due_insufficient",
    msUntilDue: 0,
  };
}

export function formatShortTimestamp(ms: number): string {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(ms));
}

export function estimateSubscribeMinUtxoLovelace(memberIndex: number): bigint {
  // Matches Babbage formula in 02_offchain/src/minUtxo.ts (~1.83 ADA + tiny index variance)
  const indexBonus = memberIndex >= 100 ? 10_000n : 0n;
  return 1_835_000n + indexBonus;
}

export function getTxActionLabel(
  kind: TxActionType,
  isThirdParty?: boolean,
): string {
  switch (kind) {
    case "subscribe":
      return "Đăng ký";
    case "topup":
      return isThirdParty ? "Nạp hộ" : "Nạp thêm";
    case "cancel":
      return "Hủy gói";
    case "single_charge":
      return "Thu phí";
    case "batch_charge":
      return "Batch Collect";
  }
}

export function formatTxAmountDelta(
  amountLovelace?: string,
  amountSign?: TxAmountSign,
): string | null {
  if (!amountLovelace) return null;
  const formatted = formatAda(amountLovelace);
  switch (amountSign) {
    case "+":
      return `+${formatted} tADA`;
    case "-":
      return `-${formatted} tADA`;
    case "refund":
      return `Hoàn ${formatted} tADA`;
    case "collect":
      return `Thu ${formatted} tADA`;
    default:
      return `${formatted} tADA`;
  }
}
