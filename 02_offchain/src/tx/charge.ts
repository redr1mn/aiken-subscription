import { deserializeAddress, MeshTxBuilder, type UTxO } from "@meshsdk/core";
import { getProtocolScripts } from "../blueprint.js";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  type UtxoRefPointer,
} from "../config.js";
import {
  encodeCip68VaultDatumJson,
  REDEEMER_VAULT_SPEND_BATCH_CHARGE,
  REDEEMER_VAULT_SPEND_SINGLE_CHARGE,
  REDEEMER_VAULT_WITHDRAW_BATCH,
} from "../datum.js";
import { calculateMinVaultUtxoLovelace } from "../minUtxo.js";
import { getCycleFeeLovelace } from "../pricing.js";
import { sortVaultsCanonical, type VaultRecord } from "../queries.js";
import { computeChargeTimeWindow } from "./time.js";

export interface SingleChargeTxParams {
  txBuilder: MeshTxBuilder;
  vault: VaultRecord;
  oraclePolicyId: string;
  providerAddress: string;
  payerAddress?: string;
  utxos: UTxO[];
  collateral: UTxO;
  vaultRefScriptUtxo?: UtxoRefPointer;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
  nowMs?: number;
}

export async function buildSingleChargeTx(params: SingleChargeTxParams) {
  const {
    txBuilder,
    vault,
    oraclePolicyId,
    providerAddress,
    payerAddress = providerAddress,
    utxos,
    collateral,
    vaultRefScriptUtxo,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    nowMs = Date.now(),
  } = params;

  const { pubKeyHash: providerPkh } = deserializeAddress(providerAddress);
  if (!providerPkh) {
    throw new Error("Không trích xuất được pubKeyHash từ Provider Address.");
  }

  const scripts = getProtocolScripts({
    oraclePolicyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const window = computeChargeTimeWindow(
    vault.state.nextBilling,
    nowMs,
    cycleDurationMs,
  );
  const newPaidCycles = vault.state.paidCycles + 1;
  const feeLovelace = getCycleFeeLovelace(newPaidCycles, baseFeeLovelace);
  const nextState = {
    memberIndex: vault.state.memberIndex,
    paidCycles: newPaidCycles,
    nextBilling: window.nextBillingMs,
  };

  const minUtxo = calculateMinVaultUtxoLovelace(nextState);
  const remainingLovelace = vault.balanceLovelace - feeLovelace;
  if (remainingLovelace < minUtxo) {
    throw new Error(
      `Vault #${vault.state.memberIndex} thiếu số dư: sau thu ${feeLovelace} lovelace chỉ còn ${remainingLovelace}, cần tối thiểu ${minUtxo} cho min-UTxO.`,
    );
  }

  txBuilder
    .spendingPlutusScriptV3()
    .txIn(
      vault.utxo.input.txHash,
      vault.utxo.input.outputIndex,
      vault.utxo.output.amount,
      vault.utxo.output.address,
    );

  if (vaultRefScriptUtxo) {
    txBuilder
      .spendingTxInReference(
        vaultRefScriptUtxo.txHash,
        vaultRefScriptUtxo.outputIndex,
        String(scripts.vaultScriptSizeBytes),
        scripts.vaultPolicyId,
      )
      .spendingReferenceTxInInlineDatumPresent()
      .spendingReferenceTxInRedeemerValue(REDEEMER_VAULT_SPEND_SINGLE_CHARGE);
  } else {
    txBuilder
      .txInInlineDatumPresent()
      .txInRedeemerValue(REDEEMER_VAULT_SPEND_SINGLE_CHARGE)
      .txInScript(scripts.vaultCbor);
  }

  const txHex = await txBuilder
    .txOut(scripts.vaultAddress, [
      { unit: "lovelace", quantity: remainingLovelace.toString() },
      { unit: vault.refUnit, quantity: "1" },
    ])
    .txOutInlineDatumValue(encodeCip68VaultDatumJson(nextState), "JSON")
    .txOut(providerAddress, [
      { unit: "lovelace", quantity: feeLovelace.toString() },
    ])
    .requiredSignerHash(providerPkh)
    .invalidBefore(window.lowerSlot)
    .invalidHereafter(window.upperSlot)
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(payerAddress)
    .selectUtxosFrom(utxos)
    .complete();

  return {
    txHex,
    feeLovelace,
    newPaidCycles,
    nextBillingMs: window.nextBillingMs,
  };
}

export interface BatchChargeTxParams {
  txBuilder: MeshTxBuilder;
  vaults: VaultRecord[];
  oraclePolicyId: string;
  providerAddress: string;
  payerAddress?: string;
  utxos: UTxO[];
  collateral: UTxO;
  vaultRefScriptUtxo?: UtxoRefPointer;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
  nowMs?: number;
}

/**
 * Build a Withdraw-Zero Batch Collect transaction charging multiple due Vaults in O(N).
 * Sorts selected Vaults canonically by `(txHash, outputIndex)` so continuing outputs
 * align 1-to-1 with Cardano's sorted `tx.inputs`.
 */
export async function buildBatchChargeTx(params: BatchChargeTxParams) {
  const {
    txBuilder,
    vaults,
    oraclePolicyId,
    providerAddress,
    payerAddress = providerAddress,
    utxos,
    collateral,
    vaultRefScriptUtxo,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    nowMs = Date.now(),
  } = params;

  if (vaults.length === 0) {
    throw new Error("Cần chọn ít nhất 1 Vault đủ điều kiện để thực hiện Batch Collect.");
  }

  const { pubKeyHash: providerPkh } = deserializeAddress(providerAddress);
  if (!providerPkh) {
    throw new Error("Không trích xuất được pubKeyHash từ Provider Address.");
  }

  const scripts = getProtocolScripts({
    oraclePolicyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const sortedVaults = sortVaultsCanonical(vaults);
  const maxDueMs = Math.max(...sortedVaults.map((v) => v.state.nextBilling));
  const window = computeChargeTimeWindow(maxDueMs, nowMs, cycleDurationMs);

  let totalFeeLovelace = 0n;
  const chargedMembers: Array<{ memberIndex: number; feeLovelace: bigint; newPaidCycles: number }> = [];

  for (const vault of sortedVaults) {
    const newPaidCycles = vault.state.paidCycles + 1;
    const feeLovelace = getCycleFeeLovelace(newPaidCycles, baseFeeLovelace);
    const nextState = {
      memberIndex: vault.state.memberIndex,
      paidCycles: newPaidCycles,
      nextBilling: window.nextBillingMs,
    };
    const minUtxo = calculateMinVaultUtxoLovelace(nextState);
    const remainingLovelace = vault.balanceLovelace - feeLovelace;

    if (remainingLovelace < minUtxo) {
      throw new Error(
        `Vault #${vault.state.memberIndex} thiếu số dư (còn ${remainingLovelace} < min-UTxO ${minUtxo}).`,
      );
    }

    totalFeeLovelace += feeLovelace;
    chargedMembers.push({
      memberIndex: vault.state.memberIndex,
      feeLovelace,
      newPaidCycles,
    });

    // 1. Add Vault input in canonical order
    txBuilder
      .spendingPlutusScriptV3()
      .txIn(
        vault.utxo.input.txHash,
        vault.utxo.input.outputIndex,
        vault.utxo.output.amount,
        vault.utxo.output.address,
      );

    if (vaultRefScriptUtxo) {
      txBuilder
        .spendingTxInReference(
          vaultRefScriptUtxo.txHash,
          vaultRefScriptUtxo.outputIndex,
          String(scripts.vaultScriptSizeBytes),
          scripts.vaultPolicyId,
        )
        .spendingReferenceTxInInlineDatumPresent()
        .spendingReferenceTxInRedeemerValue(REDEEMER_VAULT_SPEND_BATCH_CHARGE);
    } else {
      txBuilder
        .txInInlineDatumPresent()
        .txInRedeemerValue(REDEEMER_VAULT_SPEND_BATCH_CHARGE)
        .txInScript(scripts.vaultCbor);
    }

    // 2. Emit continuing Vault output in EXACT SAME canonical order
    txBuilder
      .txOut(scripts.vaultAddress, [
        { unit: "lovelace", quantity: remainingLovelace.toString() },
        { unit: vault.refUnit, quantity: "1" },
      ])
      .txOutInlineDatumValue(encodeCip68VaultDatumJson(nextState), "JSON");
  }

  // 3. Aggregated revenue payout to Provider
  txBuilder.txOut(providerAddress, [
    { unit: "lovelace", quantity: totalFeeLovelace.toString() },
  ]);

  // 4. Invoke Withdraw-Zero central verifier (runs once for the whole batch)
  txBuilder
    .withdrawalPlutusScriptV3()
    .withdrawal(scripts.vaultRewardAddress, "0");

  if (vaultRefScriptUtxo) {
    txBuilder.withdrawalTxInReference(
      vaultRefScriptUtxo.txHash,
      vaultRefScriptUtxo.outputIndex,
      String(scripts.vaultScriptSizeBytes),
      scripts.vaultPolicyId,
    );
  } else {
    txBuilder.withdrawalScript(scripts.vaultCbor);
  }

  const txHex = await txBuilder
    .withdrawalRedeemerValue(REDEEMER_VAULT_WITHDRAW_BATCH)
    .requiredSignerHash(providerPkh)
    .invalidBefore(window.lowerSlot)
    .invalidHereafter(window.upperSlot)
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(payerAddress)
    .selectUtxosFrom(utxos)
    .complete();

  return {
    txHex,
    totalFeeLovelace,
    chargedMembers,
    nextBillingMs: window.nextBillingMs,
  };
}
