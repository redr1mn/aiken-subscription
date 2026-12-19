import {
  deserializeDatum,
  hexToString,
  mConStr0,
  mConStr1,
  mConStr2,
  mConStr3,
  serializeData,
  stringToHex,
} from "@meshsdk/core";
import {
  CIP68_PREFIX_100,
  CIP68_PREFIX_222,
  MEMBER_NAME_PREFIX,
} from "./config.js";
import { getTierImage, getTierName } from "./pricing.js";

export interface OracleDatumData {
  nextIndex: number;
}

export interface VaultStateData {
  memberIndex: number;
  paidCycles: number;
  nextBilling: number;
}

export interface Cip68MetadataEntry {
  key: string;
  value: string | number;
}

export interface VaultDatumData {
  metadata: Record<string, string | number>;
  version: number;
  extra: VaultStateData;
}

export type PlutusJsonValue =
  | { constructor: number; fields: PlutusJsonValue[] }
  | { int: number | bigint }
  | { bytes: string }
  | { list: PlutusJsonValue[] }
  | { map: Array<{ k: PlutusJsonValue; v: PlutusJsonValue }> };

export function memberLabel(memberIndex: number): string {
  return `${MEMBER_NAME_PREFIX}${memberIndex}`;
}

export function refAssetNameHex(memberIndex: number): string {
  return CIP68_PREFIX_100 + stringToHex(memberLabel(memberIndex));
}

export function userAssetNameHex(memberIndex: number): string {
  return CIP68_PREFIX_222 + stringToHex(memberLabel(memberIndex));
}

export function parseMemberIndexFromAssetNameHex(assetNameHex: string): number | null {
  const lower = assetNameHex.toLowerCase();
  if (!lower.startsWith(CIP68_PREFIX_100) && !lower.startsWith(CIP68_PREFIX_222)) {
    return null;
  }
  const suffixHex = lower.slice(8);
  const label = hexToString(suffixHex);
  if (!label.startsWith(MEMBER_NAME_PREFIX)) {
    return null;
  }
  const rawIndex = label.slice(MEMBER_NAME_PREFIX.length);
  if (!/^\d+$/.test(rawIndex)) {
    return null;
  }
  const parsed = Number.parseInt(rawIndex, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function encodeOracleDatumJson(nextIndex: number): PlutusJsonValue {
  return {
    constructor: 0,
    fields: [{ int: nextIndex }],
  };
}

export function decodeOracleDatum(plutusDataHex: string): OracleDatumData {
  const parsed = deserializeDatum<{ fields?: Array<{ int?: number | string | bigint }> }>(
    plutusDataHex,
  );
  const rawIndex = parsed?.fields?.[0]?.int;
  if (rawIndex === undefined) {
    throw new Error("Oracle datum không hợp lệ: thiếu trường next_index.");
  }
  return { nextIndex: Number(rawIndex) };
}

/**
 * Canonical CIP-68 Datum JSON matching `helpers.build_cip68_datum` on-chain
 * in exact field & metadata key order.
 */
export function encodeCip68VaultDatumJson(state: VaultStateData): PlutusJsonValue {
  const label = memberLabel(state.memberIndex);
  const image = getTierImage(state.paidCycles);
  const tier = getTierName(state.paidCycles);

  return {
    constructor: 0,
    fields: [
      {
        map: [
          { k: { bytes: stringToHex("name") }, v: { bytes: stringToHex(label) } },
          { k: { bytes: stringToHex("image") }, v: { bytes: stringToHex(image) } },
          { k: { bytes: stringToHex("tier") }, v: { bytes: stringToHex(tier) } },
          { k: { bytes: stringToHex("paid_cycles") }, v: { int: state.paidCycles } },
          { k: { bytes: stringToHex("next_billing") }, v: { int: state.nextBilling } },
        ],
      },
      { int: 1 },
      {
        constructor: 0,
        fields: [
          { int: state.memberIndex },
          { int: state.paidCycles },
          { int: state.nextBilling },
        ],
      },
    ],
  };
}

export function serializeCip68VaultDatumCbor(state: VaultStateData): string {
  return serializeData(encodeCip68VaultDatumJson(state), "JSON");
}

export function decodeCip68VaultDatum(plutusDataHex: string): VaultDatumData {
  const parsed = deserializeDatum<{
    constructor?: number;
    fields?: [
      { map?: Array<{ k?: { bytes?: string }; v?: { bytes?: string; int?: number | string | bigint } }> },
      { int?: number | string | bigint },
      { fields?: Array<{ int?: number | string | bigint }> },
    ];
  }>(plutusDataHex);

  const version = Number(parsed?.fields?.[1]?.int);
  const extraFields = parsed?.fields?.[2]?.fields;
  if (version !== 1 || !extraFields || extraFields.length < 3) {
    throw new Error("Vault CIP-68 datum không hợp lệ.");
  }

  const memberIndex = Number(extraFields[0]?.int);
  const paidCycles = Number(extraFields[1]?.int);
  const nextBilling = Number(extraFields[2]?.int);

  if (
    !Number.isFinite(memberIndex) ||
    !Number.isFinite(paidCycles) ||
    !Number.isFinite(nextBilling)
  ) {
    throw new Error("VaultState trong CIP-68 datum chứa giá trị số không hợp lệ.");
  }

  const metadata: Record<string, string | number> = {};
  for (const entry of parsed?.fields?.[0]?.map ?? []) {
    if (!entry?.k?.bytes) continue;
    const key = hexToString(entry.k.bytes);
    if (entry.v?.bytes !== undefined) {
      metadata[key] = hexToString(entry.v.bytes);
    } else if (entry.v?.int !== undefined) {
      metadata[key] = Number(entry.v.int);
    }
  }

  return {
    metadata,
    version,
    extra: {
      memberIndex,
      paidCycles,
      nextBilling,
    },
  };
}

// Redeemers matching `01_onchain/lib/subscription/types.ak`
export const REDEEMER_ONE_SHOT_MINT = mConStr0([]);
export const REDEEMER_ONE_SHOT_BURN = mConStr1([]);

export const REDEEMER_ORACLE_NEXT_MEMBER = mConStr0([]);
export const REDEEMER_ORACLE_STOP = mConStr1([]);

export const REDEEMER_VAULT_MINT_SUBSCRIBE = mConStr0([]);
export const REDEEMER_VAULT_MINT_CANCEL = mConStr1([]);

export const REDEEMER_VAULT_SPEND_TOPUP = mConStr0([]);
export const REDEEMER_VAULT_SPEND_SINGLE_CHARGE = mConStr1([]);
export const REDEEMER_VAULT_SPEND_BATCH_CHARGE = mConStr2([]);
export const REDEEMER_VAULT_SPEND_CANCEL = mConStr3([]);

export const REDEEMER_VAULT_WITHDRAW_BATCH = mConStr0([]);
export const REDEEMER_VAULT_PUBLISH_REGISTER = mConStr0([]);
