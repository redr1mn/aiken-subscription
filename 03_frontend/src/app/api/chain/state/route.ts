import { NextResponse } from "next/server";
import {
  calculateMinVaultUtxoLovelace,
  createBlockfrostProvider,
  fetchAllVaults,
  fetchOracleState,
  translateCardanoError,
  type VaultRecord,
} from "@aiken-subscription/offchain";
import { makeUtxoKey } from "@/lib/format";
import { buildDemoChainState } from "@/lib/server/demo-data";
import { loadProtocolEnv } from "@/lib/server/deployment";
import type { ChainStateResponse, SerializedVaultRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serializeVault(v: VaultRecord): SerializedVaultRecord {
  return {
    utxo: v.utxo,
    utxoKey: makeUtxoKey(v.utxo.input.txHash, v.utxo.input.outputIndex),
    refUnit: v.refUnit,
    userUnit: v.userUnit,
    balanceLovelace: v.balanceLovelace.toString(),
    state: v.state,
    tier: v.tier,
    metadata: v.metadata,
    classification: {
      status: v.classification.status,
      nextCycle: v.classification.nextCycle,
      nextTier: v.classification.nextTier,
      nextFeeLovelace: v.classification.nextFeeLovelace.toString(),
      minUtxoLovelace: v.classification.minUtxoLovelace.toString(),
      requiredBalanceLovelace: v.classification.requiredBalanceLovelace.toString(),
      availableForBillingLovelace:
        v.classification.availableForBillingLovelace.toString(),
      shortfallLovelace: v.classification.shortfallLovelace.toString(),
      msUntilDue: v.classification.msUntilDue,
    },
  };
}

export async function GET() {
  const env = loadProtocolEnv();
  if (!env.configured) {
    return NextResponse.json(buildDemoChainState(env.reason));
  }

  try {
    const provider = createBlockfrostProvider(env.blockfrostProjectId);
    const nowMs = Date.now();
    const baseFeeLovelace = BigInt(env.deployment.baseFeeLovelace);
    const cycleDurationMs = env.deployment.cycleDurationMs;

    const [oracle, vaults] = await Promise.all([
      fetchOracleState(
        provider,
        env.deployment.oracleAddress,
        env.deployment.oraclePolicyId,
      ),
      fetchAllVaults(
        provider,
        env.deployment.vaultAddress,
        env.deployment.vaultPolicyId,
        { nowMs, baseFeeLovelace, cycleDurationMs },
      ),
    ]);

    const response: ChainStateResponse = {
      mode: "live",
      configured: true,
      fetchedAtMs: nowMs,
      deployment: env.deployment,
      oracle: {
        nextIndex: oracle.nextIndex,
        nextMinUtxoLovelace: calculateMinVaultUtxoLovelace({
          memberIndex: oracle.nextIndex,
          paidCycles: 1,
          nextBilling: nowMs + cycleDurationMs,
        }).toString(),
        lovelace: oracle.lovelace.toString(),
        utxo: oracle.utxo,
      },
      vaults: vaults.map(serializeVault),
    };

    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      { error: translateCardanoError(err) },
      { status: 500 },
    );
  }
}
