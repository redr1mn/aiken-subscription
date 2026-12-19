import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  calculateMinVaultUtxoLovelace,
  classifyVault,
  getTierName,
} from "@aiken-subscription/offchain";
import { makeUtxoKey } from "@/lib/format";
import type {
  ChainStateResponse,
  SerializedDeploymentConfig,
  SerializedVaultRecord,
} from "@/lib/types";

const DEMO_PROVIDER_ADDRESS =
  "addr_test1qz0demoprovider000000000000000000000000000000000000000000000000000000000000000000000000000000000000";
const DEMO_VAULT_POLICY =
  "d0000000000000000000000000000000000000000000000000000001";
const DEMO_ORACLE_POLICY =
  "e0000000000000000000000000000000000000000000000000000001";

const DEMO_DEPLOYMENT: SerializedDeploymentConfig = {
  network: "preprod",
  providerAddress: DEMO_PROVIDER_ADDRESS,
  cycleDurationMs: CYCLE_DURATION_MS,
  baseFeeLovelace: BASE_FEE_LOVELACE.toString(),
  oraclePolicyId: DEMO_ORACLE_POLICY,
  oracleTokenUnit: `${DEMO_ORACLE_POLICY}5355425f4f5241434c45`,
  oracleAddress:
    "addr_test1wp0demooracle000000000000000000000000000000000000000000000",
  oracleScriptHash: "f1111111111111111111111111111111111111111111111111111111",
  vaultPolicyId: DEMO_VAULT_POLICY,
  vaultAddress:
    "addr_test1wp0demovault0000000000000000000000000000000000000000000000",
  vaultRewardAddress:
    "stake_test17q0demovault00000000000000000000000000000000000000000000",
  oracleRefScriptUtxo: {
    txHash: "1111111111111111111111111111111111111111111111111111111111111111",
    outputIndex: 0,
  },
  vaultRefScriptUtxo: {
    txHash: "2222222222222222222222222222222222222222222222222222222222222222",
    outputIndex: 0,
  },
  stakeRegisteredTxHash:
    "3333333333333333333333333333333333333333333333333333333333333333",
  deployedAt: "2026-12-19T00:00:00.000Z",
};

interface DemoSeed {
  memberIndex: number;
  paidCycles: number;
  balanceLovelace: bigint;
  dueOffsetMs: number;
  txHashSeed: string;
}

function buildDemoVault(
  seed: DemoSeed,
  nowMs: number,
): SerializedVaultRecord {
  const nextBilling = nowMs + seed.dueOffsetMs;
  const state = {
    memberIndex: seed.memberIndex,
    paidCycles: seed.paidCycles,
    nextBilling,
  };
  const classification = classifyVault({
    balanceLovelace: seed.balanceLovelace,
    state,
    nowMs,
    baseFeeLovelace: BASE_FEE_LOVELACE,
    cycleDurationMs: CYCLE_DURATION_MS,
  });

  const labelHex = Buffer.from(`Member #${seed.memberIndex}`, "utf8").toString(
    "hex",
  );
  const refUnit = `${DEMO_VAULT_POLICY}000643b0${labelHex}`;
  const userUnit = `${DEMO_VAULT_POLICY}000de140${labelHex}`;
  const txHash = seed.txHashSeed.padEnd(64, "0");

  return {
    utxo: {
      input: {
        txHash,
        outputIndex: 0,
      },
      output: {
        address: DEMO_DEPLOYMENT.vaultAddress,
        amount: [
          { unit: "lovelace", quantity: seed.balanceLovelace.toString() },
          { unit: refUnit, quantity: "1" },
        ],
      },
    },
    utxoKey: makeUtxoKey(txHash, 0),
    refUnit,
    userUnit,
    balanceLovelace: seed.balanceLovelace.toString(),
    state,
    tier: getTierName(seed.paidCycles),
    metadata: {
      name: `Member #${seed.memberIndex}`,
      tier: getTierName(seed.paidCycles),
      paid_cycles: seed.paidCycles,
      next_billing: nextBilling,
    },
    classification: {
      status: classification.status,
      nextCycle: classification.nextCycle,
      nextTier: classification.nextTier,
      nextFeeLovelace: classification.nextFeeLovelace.toString(),
      minUtxoLovelace: classification.minUtxoLovelace.toString(),
      requiredBalanceLovelace: classification.requiredBalanceLovelace.toString(),
      availableForBillingLovelace:
        classification.availableForBillingLovelace.toString(),
      shortfallLovelace: classification.shortfallLovelace.toString(),
      msUntilDue: classification.msUntilDue,
    },
  };
}

export function buildDemoChainState(reason: string): ChainStateResponse {
  const nowMs = Date.now();
  const seeds: DemoSeed[] = [
    // Eligible #1: upgrades Bronze -> Silver (9 ADA) at Cycle 3
    {
      memberIndex: 1,
      paidCycles: 2,
      balanceLovelace: 25_000_000n,
      dueOffsetMs: -145_000,
      txHashSeed: "a101",
    },
    // Eligible #2: upgrades Silver -> Gold (8 ADA) at Cycle 6
    {
      memberIndex: 2,
      paidCycles: 5,
      balanceLovelace: 22_000_000n,
      dueOffsetMs: -95_000,
      txHashSeed: "a202",
    },
    // Eligible #3: Bronze (10 ADA)
    {
      memberIndex: 3,
      paidCycles: 1,
      balanceLovelace: 18_000_000n,
      dueOffsetMs: -60_000,
      txHashSeed: "a303",
    },
    // Due but insufficient because 11 ADA < 10 ADA fee + ~1.83 ADA min-UTxO
    {
      memberIndex: 4,
      paidCycles: 1,
      balanceLovelace: 11_000_000n,
      dueOffsetMs: -45_000,
      txHashSeed: "a404",
    },
    // Active: due in ~6m 40s
    {
      memberIndex: 5,
      paidCycles: 3,
      balanceLovelace: 30_000_000n,
      dueOffsetMs: 400_000,
      txHashSeed: "a505",
    },
  ];

  const vaults = seeds.map((s) => buildDemoVault(s, nowMs));
  const oracleTxHash = "0000000000000000000000000000000000000000000000000000000000000abc";

  return {
    mode: "demo",
    configured: false,
    configMessage: reason,
    fetchedAtMs: nowMs,
    deployment: DEMO_DEPLOYMENT,
    oracle: {
      nextIndex: 6,
      nextMinUtxoLovelace: calculateMinVaultUtxoLovelace({
        memberIndex: 6,
        paidCycles: 1,
        nextBilling: nowMs + CYCLE_DURATION_MS,
      }).toString(),
      lovelace: "2000000",
      utxo: {
        input: { txHash: oracleTxHash, outputIndex: 0 },
        output: {
          address: DEMO_DEPLOYMENT.oracleAddress,
          amount: [
            { unit: "lovelace", quantity: "2000000" },
            { unit: DEMO_DEPLOYMENT.oracleTokenUnit, quantity: "1" },
          ],
        },
      },
    },
    vaults,
  };
}
