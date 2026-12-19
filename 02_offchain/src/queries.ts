import type { IFetcher, UTxO } from "@meshsdk/core";
import { BASE_FEE_LOVELACE, CIP68_PREFIX_100, CYCLE_DURATION_MS } from "./config.js";
import {
  decodeCip68VaultDatum,
  decodeOracleDatum,
  parseMemberIndexFromAssetNameHex,
  userAssetNameHex,
  type VaultStateData,
} from "./datum.js";
import { classifyVault, type VaultClassification } from "./minUtxo.js";
import { getTierName, type MembershipTier } from "./pricing.js";

export interface OracleStateRecord {
  nextIndex: number;
  lovelace: bigint;
  utxo: UTxO;
}

export interface VaultRecord {
  utxo: UTxO;
  refUnit: string;
  userUnit: string;
  balanceLovelace: bigint;
  state: VaultStateData;
  tier: MembershipTier;
  metadata: Record<string, string | number>;
  classification: VaultClassification;
}

function lovelaceFromUtxo(utxo: UTxO): bigint {
  const entry = utxo.output.amount.find((a) => a.unit === "lovelace");
  return entry ? BigInt(entry.quantity) : 0n;
}

/**
 * Sort Vaults in exact Cardano ledger canonical `tx.inputs` order:
 * lexicographical `txHash` (lowercase hex) ascending, then `outputIndex` ascending.
 * CRITICAL: `buildBatchChargeTx` MUST emit `vault_outputs` in this exact order so
 * on-chain `validate_batch_pairs` matches every input 1-to-1 in O(N).
 */
export function sortVaultsCanonical<T extends { utxo: UTxO }>(vaults: T[]): T[] {
  return [...vaults].sort((a, b) => {
    const hashA = a.utxo.input.txHash.toLowerCase();
    const hashB = b.utxo.input.txHash.toLowerCase();
    if (hashA < hashB) return -1;
    if (hashA > hashB) return 1;
    return a.utxo.input.outputIndex - b.utxo.input.outputIndex;
  });
}

export async function fetchOracleState(
  fetcher: IFetcher,
  oracleAddress: string,
  oraclePolicyId: string,
): Promise<OracleStateRecord> {
  const utxos = await fetcher.fetchAddressUTxOs(oracleAddress);
  const oracleUtxo = utxos.find((u) =>
    u.output.amount.some(
      (a) => a.unit.startsWith(oraclePolicyId) && a.quantity === "1",
    ),
  );

  if (!oracleUtxo || !oracleUtxo.output.plutusData) {
    throw new Error("Không tìm thấy Oracle UTxO hợp lệ trên chuỗi.");
  }

  const { nextIndex } = decodeOracleDatum(oracleUtxo.output.plutusData);
  return {
    nextIndex,
    lovelace: lovelaceFromUtxo(oracleUtxo),
    utxo: oracleUtxo,
  };
}

export async function fetchAllVaults(
  fetcher: IFetcher,
  vaultAddress: string,
  vaultPolicyId: string,
  options?: {
    nowMs?: number;
    baseFeeLovelace?: bigint;
    cycleDurationMs?: number;
  },
): Promise<VaultRecord[]> {
  const nowMs = options?.nowMs ?? Date.now();
  const baseFeeLovelace = options?.baseFeeLovelace ?? BASE_FEE_LOVELACE;
  const cycleDurationMs = options?.cycleDurationMs ?? CYCLE_DURATION_MS;

  const utxos = await fetcher.fetchAddressUTxOs(vaultAddress);
  const records: VaultRecord[] = [];

  for (const utxo of utxos) {
    if (!utxo.output.plutusData) continue;

    const refAsset = utxo.output.amount.find((a) => {
      if (!a.unit.startsWith(vaultPolicyId) || a.quantity !== "1") return false;
      const assetNameHex = a.unit.slice(vaultPolicyId.length).toLowerCase();
      return assetNameHex.startsWith(CIP68_PREFIX_100);
    });
    if (!refAsset) continue;

    try {
      const assetNameHex = refAsset.unit.slice(vaultPolicyId.length);
      const tokenMemberIndex = parseMemberIndexFromAssetNameHex(assetNameHex);
      const decoded = decodeCip68VaultDatum(utxo.output.plutusData);

      if (
        tokenMemberIndex !== null &&
        tokenMemberIndex !== decoded.extra.memberIndex
      ) {
        continue;
      }

      const balanceLovelace = lovelaceFromUtxo(utxo);
      const classification = classifyVault({
        balanceLovelace,
        state: decoded.extra,
        nowMs,
        baseFeeLovelace,
        cycleDurationMs,
      });

      records.push({
        utxo,
        refUnit: refAsset.unit,
        userUnit: vaultPolicyId + userAssetNameHex(decoded.extra.memberIndex),
        balanceLovelace,
        state: decoded.extra,
        tier: getTierName(decoded.extra.paidCycles),
        metadata: decoded.metadata,
        classification,
      });
    } catch {
      // Ignore unrelated or malformed dust UTxOs at script address
      continue;
    }
  }

  return records.sort((a, b) => a.state.memberIndex - b.state.memberIndex);
}

export function findVaultByMemberIndex(
  vaults: VaultRecord[],
  memberIndex: number,
): VaultRecord | undefined {
  return vaults.find((v) => v.state.memberIndex === memberIndex);
}

export function findUserVaults(
  vaults: VaultRecord[],
  walletUtxos: UTxO[],
  vaultPolicyId: string,
): VaultRecord[] {
  const heldUnits = new Set<string>();
  for (const utxo of walletUtxos) {
    for (const amt of utxo.output.amount) {
      if (amt.unit.startsWith(vaultPolicyId) && Number(amt.quantity) >= 1) {
        heldUnits.add(amt.unit);
      }
    }
  }
  return vaults.filter((v) => heldUnits.has(v.userUnit));
}
