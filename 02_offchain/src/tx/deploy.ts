import { deserializeAddress, MeshTxBuilder, stringToHex, type UTxO } from "@meshsdk/core";
import { getOneShotScript, getProtocolScripts } from "../blueprint.js";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  ORACLE_TOKEN_NAME,
} from "../config.js";
import {
  encodeOracleDatumJson,
  REDEEMER_ONE_SHOT_MINT,
  REDEEMER_VAULT_PUBLISH_REGISTER,
} from "../datum.js";

export interface InitOracleTxParams {
  txBuilder: MeshTxBuilder;
  seedUtxo: UTxO;
  providerAddress: string;
  walletAddress: string;
  utxos: UTxO[];
  collateral: UTxO;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
  oracleLockLovelace?: bigint;
}

/**
 * Step 1 of system bootstrap:
 * Consume `seedUtxo`, mint the unique `SUB_ORACLE` NFT via `one_shot`,
 * and create the initial Oracle UTxO (`next_index = 1`) at `oracleAddress`.
 */
export async function buildInitOracleTx(params: InitOracleTxParams) {
  const {
    txBuilder,
    seedUtxo,
    providerAddress,
    walletAddress,
    utxos,
    collateral,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    oracleLockLovelace = 2_000_000n,
  } = params;

  const oneShot = getOneShotScript(seedUtxo.input);
  const scripts = getProtocolScripts({
    oraclePolicyId: oneShot.policyId,
    providerAddress,
    cycleDurationMs,
    baseFeeLovelace,
  });

  const oracleTokenNameHex = stringToHex(ORACLE_TOKEN_NAME);

  const txHex = await txBuilder
    .txIn(
      seedUtxo.input.txHash,
      seedUtxo.input.outputIndex,
      seedUtxo.output.amount,
      seedUtxo.output.address,
    )
    .mintPlutusScriptV3()
    .mint("1", oneShot.policyId, oracleTokenNameHex)
    .mintingScript(oneShot.cbor)
    .mintRedeemerValue(REDEEMER_ONE_SHOT_MINT)
    .txOut(scripts.oracleAddress, [
      { unit: "lovelace", quantity: oracleLockLovelace.toString() },
      { unit: scripts.oracleTokenUnit, quantity: "1" },
    ])
    .txOutInlineDatumValue(encodeOracleDatumJson(1), "JSON")
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(walletAddress)
    .selectUtxosFrom(utxos)
    .complete();

  return { txHex, oneShot, scripts };
}

export interface DeployRefScriptsAndStakeTxParams {
  txBuilder: MeshTxBuilder;
  oraclePolicyId: string;
  providerAddress: string;
  refHolderAddress: string;
  walletAddress: string;
  utxos: UTxO[];
  collateral: UTxO;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
}

/**
 * Step 2 of system bootstrap:
 * Deploy two Reference Script UTxOs (output 0: `oracle`, output 1: `subscription_vault`)
 * and register the `subscription_vault` Stake Credential once on Preprod so
 * Withdraw-Zero `Batch Collect` works (Conway Certificate 7 requires Plutus V3 witness).
 */
export async function buildDeployRefScriptsAndStakeTx(
  params: DeployRefScriptsAndStakeTxParams,
) {
  const {
    txBuilder,
    oraclePolicyId,
    providerAddress,
    refHolderAddress,
    walletAddress,
    utxos,
    collateral,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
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

  const txHex = await txBuilder
    // Output 0: Oracle Reference Script
    .txOut(refHolderAddress, [])
    .txOutReferenceScript(scripts.oracleCbor, "V3")
    // Output 1: Multi-purpose Subscription Vault Reference Script (mint + spend + withdraw + publish)
    .txOut(refHolderAddress, [])
    .txOutReferenceScript(scripts.vaultCbor, "V3")
    // Register Stake Credential for Withdraw-Zero Batch Collect (Conway Cert 7 + Plutus V3 witness)
    .registerStakeCertificate(scripts.vaultRewardAddress)
    .certificateScript(scripts.vaultCbor, "V3")
    .certificateRedeemerValue(REDEEMER_VAULT_PUBLISH_REGISTER)
    .requiredSignerHash(providerPkh)
    .txInCollateral(
      collateral.input.txHash,
      collateral.input.outputIndex,
      collateral.output.amount,
      collateral.output.address,
    )
    .changeAddress(walletAddress)
    .selectUtxosFrom(utxos)
    .complete();

  return { txHex, scripts };
}
