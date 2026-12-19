import { MeshTxBuilder, type UTxO } from "@meshsdk/core";
import { getProtocolScripts } from "../blueprint.js";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  type UtxoRefPointer,
} from "../config.js";
import {
  encodeCip68VaultDatumJson,
  REDEEMER_VAULT_SPEND_TOPUP,
} from "../datum.js";
import type { VaultRecord } from "../queries.js";

export interface TopUpTxParams {
  txBuilder: MeshTxBuilder;
  vault: VaultRecord;
  oraclePolicyId: string;
  providerAddress: string;
  payerAddress: string;
  addLovelace: bigint;
  utxos: UTxO[];
  collateral: UTxO;
  vaultRefScriptUtxo?: UtxoRefPointer;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
}

export async function buildTopUpTx(params: TopUpTxParams) {
  const {
    txBuilder,
    vault,
    oraclePolicyId,
    providerAddress,
    payerAddress,
    addLovelace,
    utxos,
    collateral,
    vaultRefScriptUtxo,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
  } = params;

  if (addLovelace <= 0n) {
    throw new Error("Số tiền nạp thêm (TopUp) phải lớn hơn 0 ADA.");
  }

  const scripts = getProtocolScripts({
    oraclePolicyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const newBalance = vault.balanceLovelace + addLovelace;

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
      .spendingReferenceTxInRedeemerValue(REDEEMER_VAULT_SPEND_TOPUP);
  } else {
    txBuilder
      .txInInlineDatumPresent()
      .txInRedeemerValue(REDEEMER_VAULT_SPEND_TOPUP)
      .txInScript(scripts.vaultCbor);
  }

  txBuilder.txOut(scripts.vaultAddress, [
    { unit: "lovelace", quantity: newBalance.toString() },
    { unit: vault.refUnit, quantity: "1" },
  ]);

  if (vault.utxo.output.plutusData) {
    txBuilder.txOutInlineDatumValue(vault.utxo.output.plutusData, "CBOR");
  } else {
    txBuilder.txOutInlineDatumValue(
      encodeCip68VaultDatumJson(vault.state),
      "JSON",
    );
  }

  const txHex = await txBuilder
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
    newBalanceLovelace: newBalance,
  };
}
