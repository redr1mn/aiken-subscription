import { BlockfrostProvider, MeshTxBuilder } from "@meshsdk/core";

export const NETWORK = "preprod" as const;
export const NETWORK_ID = 0 as const;

export const CYCLE_DURATION_MS = 600_000;
export const BASE_FEE_LOVELACE = 10_000_000n;
export const MAX_TX_WINDOW_MS = 120_000;

/**
 * Total validity window is 90s (20s back + 70s forward),
 * safely within the 120s on-chain `max_tx_window_ms`.
 */
export const TX_WINDOW_PAST_MS = 20_000;
export const TX_WINDOW_FUTURE_MS = 70_000;

export const CIP68_PREFIX_100 = "000643b0";
export const CIP68_PREFIX_222 = "000de140";
export const MEMBER_NAME_PREFIX = "Member #";
export const ORACLE_TOKEN_NAME = "SUB_ORACLE";

export const TIER_BRONZE = "Bronze" as const;
export const TIER_SILVER = "Silver" as const;
export const TIER_GOLD = "Gold" as const;

export const IMAGE_BRONZE = "ipfs://QmSubVaultBronze";
export const IMAGE_SILVER = "ipfs://QmSubVaultSilver";
export const IMAGE_GOLD = "ipfs://QmSubVaultGold";

export interface UtxoRefPointer {
  txHash: string;
  outputIndex: number;
}

export interface DeploymentConfig {
  network: "preprod";
  providerAddress: string;
  cycleDurationMs: number;
  baseFeeLovelace: string;
  oraclePolicyId: string;
  oracleTokenUnit: string;
  oracleAddress: string;
  oracleScriptHash: string;
  vaultPolicyId: string;
  vaultAddress: string;
  vaultRewardAddress: string;
  oracleRefScriptUtxo: UtxoRefPointer;
  vaultRefScriptUtxo: UtxoRefPointer;
  stakeRegisteredTxHash: string;
  deployedAt: string;
}

export function createBlockfrostProvider(projectId: string): BlockfrostProvider {
  if (!projectId || !projectId.trim()) {
    throw new Error("Thiếu BLOCKFROST_PROJECT_ID cho mạng Cardano Preprod.");
  }
  return new BlockfrostProvider(projectId.trim());
}

export function createTxBuilder(provider: BlockfrostProvider): MeshTxBuilder {
  return new MeshTxBuilder({
    fetcher: provider,
    evaluator: provider,
    submitter: provider,
  });
}
