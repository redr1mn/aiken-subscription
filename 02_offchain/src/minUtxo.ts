import { BASE_FEE_LOVELACE, CYCLE_DURATION_MS } from "./config.js";
import {
  memberLabel,
  serializeCip68VaultDatumCbor,
  type VaultStateData,
} from "./datum.js";
import {
  getCycleFeeLovelace,
  getTierName,
  type MembershipTier,
} from "./pricing.js";

/** Cardano Preprod/Mainnet Babbage parameter: 4,310 Lovelace per UTxO byte */
export const COINS_PER_UTXO_BYTE = 4310n;
/** Protocol constant UTxO overhead bytes in Babbage fee formula */
export const UTXO_CONSTANT_OVERHEAD_BYTES = 160n;
/** Small safety margin (0.15 ADA) covering lovelace integer byte-width variance */
export const MIN_UTXO_SAFETY_BUFFER_LOVELACE = 150_000n;

export type VaultStatus = "active" | "due_collectible" | "due_insufficient";

export interface VaultClassification {
  status: VaultStatus;
  nextCycle: number;
  nextTier: MembershipTier;
  nextFeeLovelace: bigint;
  minUtxoLovelace: bigint;
  requiredBalanceLovelace: bigint;
  availableForBillingLovelace: bigint;
  shortfallLovelace: bigint;
  msUntilDue: number;
}

/**
 * Estimate exact Babbage CBOR byte length of a continuing Vault output:
 * - Script address (29 bytes + map key/header ~31 bytes)
 * - Value map (lovelace + 1 PolicyId 28B + 1 CIP-68 (100) AssetName + qty ~55 + label bytes)
 * - Inline CIP-68 datum CBOR + tag header (~5 + actual serialized datum byte length)
 */
export function estimateVaultOutputCborBytes(
  memberIndex: number,
  paidCycles: number,
  nextBilling: number,
): number {
  const datumHex = serializeCip68VaultDatumCbor({
    memberIndex,
    paidCycles,
    nextBilling,
  });
  const datumBytes = datumHex.length / 2;
  const labelBytes = new TextEncoder().encode(memberLabel(memberIndex)).length;
  const addressSectionBytes = 31;
  const valueSectionBytes = 55 + 4 + labelBytes;
  const inlineDatumHeaderBytes = 5;

  return addressSectionBytes + valueSectionBytes + inlineDatumHeaderBytes + datumBytes;
}

/**
 * Minimum ADA (Lovelace) required to keep the continuing Vault UTxO alive on Cardano.
 */
export function calculateMinVaultUtxoLovelace(state: VaultStateData): bigint {
  const outputBytes = estimateVaultOutputCborBytes(
    state.memberIndex,
    state.paidCycles,
    state.nextBilling,
  );
  return (
    (UTXO_CONSTANT_OVERHEAD_BYTES + BigInt(outputBytes)) * COINS_PER_UTXO_BYTE +
    MIN_UTXO_SAFETY_BUFFER_LOVELACE
  );
}

/**
 * Classify a Vault into:
 * - `active` ("Còn hạn"): `nowMs < nextBilling`
 * - `due_collectible` ("Đến hạn (Đủ số dư)"): `nowMs >= nextBilling && balance >= nextFee + minUtxo`
 * - `due_insufficient` ("Đến hạn (Thiếu số dư)"): `nowMs >= nextBilling && balance < nextFee + minUtxo`
 */
export function classifyVault(params: {
  balanceLovelace: bigint;
  state: VaultStateData;
  nowMs: number;
  baseFeeLovelace?: bigint;
  cycleDurationMs?: number;
}): VaultClassification {
  const {
    balanceLovelace,
    state,
    nowMs,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    cycleDurationMs = CYCLE_DURATION_MS,
  } = params;

  const nextCycle = state.paidCycles + 1;
  const nextTier = getTierName(nextCycle);
  const nextFeeLovelace = getCycleFeeLovelace(nextCycle, baseFeeLovelace);
  const nextBillingPreview = nowMs + cycleDurationMs;

  const minUtxoLovelace = calculateMinVaultUtxoLovelace({
    memberIndex: state.memberIndex,
    paidCycles: nextCycle,
    nextBilling: nextBillingPreview,
  });

  const requiredBalanceLovelace = nextFeeLovelace + minUtxoLovelace;
  const availableForBillingLovelace =
    balanceLovelace > minUtxoLovelace ? balanceLovelace - minUtxoLovelace : 0n;
  const shortfallLovelace =
    balanceLovelace < requiredBalanceLovelace
      ? requiredBalanceLovelace - balanceLovelace
      : 0n;
  const msUntilDue = Math.max(0, state.nextBilling - nowMs);

  let status: VaultStatus;
  if (nowMs < state.nextBilling) {
    status = "active";
  } else if (balanceLovelace >= requiredBalanceLovelace) {
    status = "due_collectible";
  } else {
    status = "due_insufficient";
  }

  return {
    status,
    nextCycle,
    nextTier,
    nextFeeLovelace,
    minUtxoLovelace,
    requiredBalanceLovelace,
    availableForBillingLovelace,
    shortfallLovelace,
    msUntilDue,
  };
}
