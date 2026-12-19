import { MeshTxBuilder, type UTxO } from "@meshsdk/core";
import { getProtocolScripts } from "../blueprint.js";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  type UtxoRefPointer,
} from "../config.js";
import {
  REDEEMER_VAULT_MINT_CANCEL,
  REDEEMER_VAULT_SPEND_CANCEL,
  refAssetNameHex,
  userAssetNameHex,
} from "../datum.js";
import type { VaultRecord } from "../queries.js";

export interface CancelTxParams {
  txBuilder: MeshTxBuilder;
  vault: VaultRecord;
  oraclePolicyId: string;
  providerAddress: string;
  subscriberAddress: string;
  utxos: UTxO[];
  collateral: UTxO;
  vaultRefScriptUtxo?: UtxoRefPointer;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
}

export async function buildCancelTx(params: CancelTxParams) {
  const {
    txBuilder,
    vault,
    oraclePolicyId,
    providerAddress,
    subscriberAddress,
    utxos,
    collateral,
    vaultRefScriptUtxo,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
  } = params;

  const userTokenUtxo = utxos.find((u) =>
    u.output.amount.some(
      (a) => a.unit === vault.userUnit && Number(a.quantity) >= 1,
    ),
  );

  if (!userTokenUtxo) {
    throw new Error(
      `Ví đang kết nối không nắm giữ thẻ User NFT (222) của Member #${vault.state.memberIndex}.`,
    );
  }

  const scripts = getProtocolScripts({
    oraclePolicyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const refNameHex = refAssetNameHex(vault.state.memberIndex);
  const userNameHex = userAssetNameHex(vault.state.memberIndex);

  // 1. Explicitly include user UTxO holding the (222) token + spend Vault UTxO
  txBuilder
    .txIn(
      userTokenUtxo.input.txHash,
      userTokenUtxo.input.outputIndex,
      userTokenUtxo.output.amount,
      userTokenUtxo.output.address,
    )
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
      .spendingReferenceTxInRedeemerValue(REDEEMER_VAULT_SPEND_CANCEL);
  } else {
    txBuilder
      .txInInlineDatumPresent()
      .txInRedeemerValue(REDEEMER_VAULT_SPEND_CANCEL)
      .txInScript(scripts.vaultCbor);
  }

  // 2. Burn both (100) Reference NFT and (222) User NFT (-1 each)
  for (const assetHex of [refNameHex, userNameHex]) {
    txBuilder.mintPlutusScriptV3().mint("-1", scripts.vaultPolicyId, assetHex);
    if (vaultRefScriptUtxo) {
      txBuilder
        .mintTxInReference(
          vaultRefScriptUtxo.txHash,
          vaultRefScriptUtxo.outputIndex,
          String(scripts.vaultScriptSizeBytes),
          scripts.vaultPolicyId,
        )
        .mintReferenceTxInRedeemerValue(REDEEMER_VAULT_MINT_CANCEL);
    } else {
      txBuilder
        .mintingScript(scripts.vaultCbor)
        .mintRedeemerValue(REDEEMER_VAULT_MINT_CANCEL);
    }
  }

  // Remaining Vault ADA automatically flows into subscriber change output
  const txHex = await txBuilder
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(subscriberAddress)
    .selectUtxosFrom(utxos)
    .complete();

  return {
    txHex,
    refundedVaultLovelace: vault.balanceLovelace,
  };
}
