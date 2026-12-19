import {
  applyParamsToScript,
  deserializeAddress,
  mOutputReference,
  mPubKeyAddress,
  mScriptAddress,
  resolveScriptHash,
  serializePlutusScript,
  serializeRewardAddress,
} from "@meshsdk/core";
import defaultBlueprint from "../../01_onchain/output/plutus.json" with { type: "json" };
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  NETWORK_ID,
  ORACLE_TOKEN_NAME,
  type UtxoRefPointer,
} from "./config.js";
import { stringToHex } from "@meshsdk/core";

export interface BlueprintValidator {
  title: string;
  compiledCode: string;
  hash: string;
}

export interface PlutusBlueprint {
  validators: BlueprintValidator[];
}

export interface OneShotScriptInfo {
  cbor: string;
  policyId: string;
  scriptSizeBytes: number;
}

export interface ProtocolScripts {
  oracleCbor: string;
  oracleScriptHash: string;
  oracleAddress: string;
  oracleScriptSizeBytes: number;
  vaultCbor: string;
  vaultPolicyId: string;
  vaultScriptHash: string;
  vaultAddress: string;
  vaultRewardAddress: string;
  vaultScriptSizeBytes: number;
  oracleTokenUnit: string;
}

function findCompiledCode(blueprint: PlutusBlueprint, title: string): string {
  const validator = blueprint.validators.find((v) => v.title === title);
  if (!validator) {
    throw new Error(`Không tìm thấy validator "${title}" trong plutus.json.`);
  }
  return validator.compiledCode;
}

export function getOneShotScript(
  seedUtxo: UtxoRefPointer,
  blueprint: PlutusBlueprint = defaultBlueprint as PlutusBlueprint,
): OneShotScriptInfo {
  const compiled = findCompiledCode(blueprint, "one_shot.one_shot.mint");
  const cbor = applyParamsToScript(compiled, [
    mOutputReference(seedUtxo.txHash, seedUtxo.outputIndex),
  ]);
  const policyId = resolveScriptHash(cbor, "V3");
  return {
    cbor,
    policyId,
    scriptSizeBytes: cbor.length / 2,
  };
}

export function getProtocolScripts(params: {
  oraclePolicyId: string;
  providerAddress: string;
  cycleDurationMs?: number;
  baseFeeLovelace?: bigint;
  blueprint?: PlutusBlueprint;
}): ProtocolScripts {
  const {
    oraclePolicyId,
    providerAddress,
    cycleDurationMs = CYCLE_DURATION_MS,
    baseFeeLovelace = BASE_FEE_LOVELACE,
    blueprint = defaultBlueprint as PlutusBlueprint,
  } = params;

  const parsedProvider = deserializeAddress(providerAddress);
  if (!parsedProvider.pubKeyHash) {
    throw new Error("Địa chỉ Provider phải sử dụng payment VerificationKey.");
  }

  const providerPlutusAddr = mPubKeyAddress(
    parsedProvider.pubKeyHash,
    parsedProvider.stakeCredentialHash || undefined,
  );

  // 1. Oracle spend validator: (oracle_nft_policy, provider, base_fee)
  const oracleCompiled = findCompiledCode(blueprint, "oracle.oracle.spend");
  const oracleCbor = applyParamsToScript(oracleCompiled, [
    oraclePolicyId,
    providerPlutusAddr,
    Number(baseFeeLovelace),
  ]);
  const oracleScriptHash = resolveScriptHash(oracleCbor, "V3");
  const oracleAddress = serializePlutusScript(
    { code: oracleCbor, version: "V3" },
    undefined,
    NETWORK_ID,
    false,
  ).address as string;

  // 2. Multi-purpose Subscription Vault: (provider, cycle_duration, base_fee, oracle_policy, oracle_address)
  const vaultCompiled = findCompiledCode(
    blueprint,
    "subscription_vault.subscription_vault.spend",
  );
  const vaultCbor = applyParamsToScript(vaultCompiled, [
    providerPlutusAddr,
    cycleDurationMs,
    Number(baseFeeLovelace),
    oraclePolicyId,
    mScriptAddress(oracleScriptHash),
  ]);
  const vaultPolicyId = resolveScriptHash(vaultCbor, "V3");
  const vaultAddress = serializePlutusScript(
    { code: vaultCbor, version: "V3" },
    undefined,
    NETWORK_ID,
    false,
  ).address as string;
  const vaultRewardAddress = serializeRewardAddress(
    vaultPolicyId,
    true,
    NETWORK_ID,
  ) as string;

  return {
    oracleCbor,
    oracleScriptHash,
    oracleAddress,
    oracleScriptSizeBytes: oracleCbor.length / 2,
    vaultCbor,
    vaultPolicyId,
    vaultScriptHash: vaultPolicyId,
    vaultAddress,
    vaultRewardAddress,
    vaultScriptSizeBytes: vaultCbor.length / 2,
    oracleTokenUnit: oraclePolicyId + stringToHex(ORACLE_TOKEN_NAME),
  };
}
