import { MeshTxBuilder, type UTxO } from "@meshsdk/core";
import { getProtocolScripts } from "../blueprint.js";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  type UtxoRefPointer,
} from "../config.js";
import {
  encodeCip68VaultDatumJson,
  encodeOracleDatumJson,
  REDEEMER_ORACLE_NEXT_MEMBER,
  REDEEMER_VAULT_MINT_SUBSCRIBE,
  refAssetNameHex,
  userAssetNameHex,
} from "../datum.js";
import { calculateMinVaultUtxoLovelace } from "../minUtxo.js";
import type { OracleStateRecord } from "../queries.js";
import { computeSubscribeTimeWindow } from "./time.js";

export interface SubscribeTxParams {
  txBuilder: MeshTxBuilder;
  oracleState: OracleStateRecord;
  oraclePolicyId: string;
  providerAddress: string;
  subscriberAddress: string;
  depositLovelace: bigint;
  utxos: UTxO[];
  collateral: UTxO;
  oracleRefScriptUtxo?: UtxoRefPointer;
  vaultRefScriptUtxo?: UtxoRefPointer;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
  nowMs?: number;
}

export async function buildSubscribeTx(params: SubscribeTxParams) {
  const {
    txBuilder,
    oracleState,
    oraclePolicyId,
    providerAddress,
    subscriberAddress,
    depositLovelace,
    utxos,
    collateral,
    oracleRefScriptUtxo,
    vaultRefScriptUtxo,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    nowMs = Date.now(),
  } = params;

  const scripts = getProtocolScripts({
    oraclePolicyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const memberIndex = oracleState.nextIndex;
  const window = computeSubscribeTimeWindow(nowMs, cycleDurationMs);
  const initState = {
    memberIndex,
    paidCycles: 1,
    nextBilling: window.nextBillingMs,
  };

  const minVaultUtxo = calculateMinVaultUtxoLovelace(initState);
  if (depositLovelace < minVaultUtxo) {
    throw new Error(
      `Số tiền nạp vào Vault (${depositLovelace} lovelace) nhỏ hơn mức min-UTxO (${minVaultUtxo} lovelace).`,
    );
  }

  const refNameHex = refAssetNameHex(memberIndex);
  const userNameHex = userAssetNameHex(memberIndex);
  const refUnit = scripts.vaultPolicyId + refNameHex;
  const userUnit = scripts.vaultPolicyId + userNameHex;

  // 1. Spend Oracle UTxO (NextMember)
  txBuilder
    .spendingPlutusScriptV3()
    .txIn(
      oracleState.utxo.input.txHash,
      oracleState.utxo.input.outputIndex,
      oracleState.utxo.output.amount,
      oracleState.utxo.output.address,
    );

  if (oracleRefScriptUtxo) {
    txBuilder
      .spendingTxInReference(
        oracleRefScriptUtxo.txHash,
        oracleRefScriptUtxo.outputIndex,
        String(scripts.oracleScriptSizeBytes),
        scripts.oracleScriptHash,
      )
      .spendingReferenceTxInInlineDatumPresent()
      .spendingReferenceTxInRedeemerValue(REDEEMER_ORACLE_NEXT_MEMBER);
  } else {
    txBuilder
      .txInInlineDatumPresent()
      .txInRedeemerValue(REDEEMER_ORACLE_NEXT_MEMBER)
      .txInScript(scripts.oracleCbor);
  }

  // 2. Recreate Oracle UTxO with next_index + 1
  txBuilder
    .txOut(scripts.oracleAddress, [
      { unit: "lovelace", quantity: oracleState.lovelace.toString() },
      { unit: scripts.oracleTokenUnit, quantity: "1" },
    ])
    .txOutInlineDatumValue(encodeOracleDatumJson(memberIndex + 1), "JSON");

  // 3. Mint CIP-68 pair: (100) Reference NFT + (222) User NFT
  for (const assetHex of [refNameHex, userNameHex]) {
    txBuilder.mintPlutusScriptV3().mint("1", scripts.vaultPolicyId, assetHex);
    if (vaultRefScriptUtxo) {
      txBuilder
        .mintTxInReference(
          vaultRefScriptUtxo.txHash,
          vaultRefScriptUtxo.outputIndex,
          String(scripts.vaultScriptSizeBytes),
          scripts.vaultPolicyId,
        )
        .mintReferenceTxInRedeemerValue(REDEEMER_VAULT_MINT_SUBSCRIBE);
    } else {
      txBuilder
        .mintingScript(scripts.vaultCbor)
        .mintRedeemerValue(REDEEMER_VAULT_MINT_SUBSCRIBE);
    }
  }

  // 4. Create clean Vault UTxO (100 Ref NFT + depositLovelace + CIP-68 datum)
  txBuilder
    .txOut(scripts.vaultAddress, [
      { unit: "lovelace", quantity: depositLovelace.toString() },
      { unit: refUnit, quantity: "1" },
    ])
    .txOutInlineDatumValue(encodeCip68VaultDatumJson(initState), "JSON");

  // 5. Send (222) User NFT to subscriber + Cycle 1 base_fee to Provider
  txBuilder
    .txOut(subscriberAddress, [{ unit: userUnit, quantity: "1" }])
    .txOut(providerAddress, [
      { unit: "lovelace", quantity: baseFeeLovelace.toString() },
    ])
    .invalidBefore(window.lowerSlot)
    .invalidHereafter(window.upperSlot)
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(subscriberAddress)
    .selectUtxosFrom(utxos);

  const txHex = await txBuilder.complete();
  return {
    txHex,
    memberIndex,
    refUnit,
    userUnit,
    nextBillingMs: window.nextBillingMs,
  };
}
