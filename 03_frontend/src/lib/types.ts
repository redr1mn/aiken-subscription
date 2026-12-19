import type { UTxO } from "@meshsdk/core";

export type MembershipTier = "Bronze" | "Silver" | "Gold";
export type VaultStatus = "active" | "due_collectible" | "due_insufficient";
export type TxActionType =
  | "subscribe"
  | "topup"
  | "single_charge"
  | "batch_charge"
  | "cancel";

export type TxAmountSign = "+" | "-" | "refund" | "collect" | "neutral";

export interface SerializedUtxoRef {
  txHash: string;
  outputIndex: number;
}

export interface SerializedDeploymentConfig {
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
  oracleRefScriptUtxo: SerializedUtxoRef;
  vaultRefScriptUtxo: SerializedUtxoRef;
  stakeRegisteredTxHash: string;
  deployedAt: string;
}

export interface SerializedVaultClassification {
  status: VaultStatus;
  nextCycle: number;
  nextTier: MembershipTier;
  nextFeeLovelace: string;
  minUtxoLovelace: string;
  requiredBalanceLovelace: string;
  availableForBillingLovelace: string;
  shortfallLovelace: string;
  msUntilDue: number;
}

export interface SerializedVaultRecord {
  utxo: UTxO;
  utxoKey: string;
  refUnit: string;
  userUnit: string;
  balanceLovelace: string;
  state: {
    memberIndex: number;
    paidCycles: number;
    nextBilling: number;
  };
  tier: MembershipTier;
  metadata: Record<string, string | number>;
  classification: SerializedVaultClassification;
}

export interface SerializedOracleState {
  nextIndex: number;
  nextMinUtxoLovelace: string;
  lovelace: string;
  utxo: UTxO;
}

export interface ChainStateResponse {
  mode: "live" | "demo";
  configured: boolean;
  configMessage?: string;
  fetchedAtMs: number;
  deployment: SerializedDeploymentConfig;
  oracle: SerializedOracleState;
  vaults: SerializedVaultRecord[];
}

export interface FriendlyErrorPayload {
  title: string;
  message: string;
  recovery: string;
  raw: string;
}

export type TxBuildRequest =
  | {
      action: "subscribe";
      subscriberAddress: string;
      depositLovelace: string;
      utxos: UTxO[];
      collateral: UTxO;
    }
  | {
      action: "topup";
      utxoKey: string;
      payerAddress: string;
      addLovelace: string;
      utxos: UTxO[];
      collateral: UTxO;
    }
  | {
      action: "single_charge";
      utxoKey: string;
      payerAddress: string;
      utxos: UTxO[];
      collateral: UTxO;
    }
  | {
      action: "batch_charge";
      utxoKeys: string[];
      payerAddress: string;
      utxos: UTxO[];
      collateral: UTxO;
    }
  | {
      action: "cancel";
      utxoKey: string;
      subscriberAddress: string;
      utxos: UTxO[];
      collateral: UTxO;
    };

export interface TxBuildResponse {
  txHex: string;
  summary: Record<string, string | number | Array<Record<string, string | number>>>;
}

export interface TxStatusResponse {
  confirmed: boolean;
  txHash: string;
  blockHeight?: number;
  blockTime?: number;
  fees?: string;
}

export type TxLifecyclePhase =
  | "building"
  | "signing"
  | "submitting"
  | "confirming"
  | "refreshing"
  | "confirmed"
  | "error"
  | "timeout";

export interface TxTrackerItem {
  id: string;
  kind: TxActionType;
  label: string;
  phase: TxLifecyclePhase;
  startedAtMs: number;
  updatedAtMs: number;
  txHash?: string;
  lockVaultKeys: string[];
  lockOracle: boolean;
  failedStepIndex?: number;
  detail?: string;
  error?: FriendlyErrorPayload;
  isThirdParty?: boolean;
  memberIndex?: number;
  memberDisplay?: string;
  amountLovelace?: string;
  amountSign?: TxAmountSign;
  walletKey?: string;
}
