import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { serializeData } from "@meshsdk/core";
import {
  decodeCip68VaultDatum,
  decodeOracleDatum,
  encodeCip68VaultDatumJson,
  encodeOracleDatumJson,
  parseMemberIndexFromAssetNameHex,
  refAssetNameHex,
  serializeCip68VaultDatumCbor,
  userAssetNameHex,
} from "../src/datum.js";
import { getOneShotScript, getProtocolScripts } from "../src/blueprint.js";
import { getTierImage, getTierName } from "../src/pricing.js";

const SAMPLE_TESTNET_PROVIDER =
  "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgs68faae";

describe("CIP-68 & Oracle datum serialization", () => {
  it("builds deterministic CIP-68 asset names and parses member index back", () => {
    const refHex = refAssetNameHex(42);
    const userHex = userAssetNameHex(42);
    expect(refHex.startsWith("000643b0")).toBe(true);
    expect(userHex.startsWith("000de140")).toBe(true);
    expect(refHex.slice(8)).toBe(userHex.slice(8));
    expect(parseMemberIndexFromAssetNameHex(refHex)).toBe(42);
    expect(parseMemberIndexFromAssetNameHex(userHex)).toBe(42);
    expect(parseMemberIndexFromAssetNameHex("deadbeef")).toBeNull();
  });

  it("[property] OracleDatum encodes and decodes cleanly", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (nextIndex) => {
        const cbor = serializeData(encodeOracleDatumJson(nextIndex), "JSON");
        const decoded = decodeOracleDatum(cbor);
        expect(decoded.nextIndex).toBe(nextIndex);
      }),
    );
  });

  it("[property] CIP-68 VaultDatum round-trips with exact canonical metadata keys & extra VaultState", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 30 }),
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (memberIndex, paidCycles, nextBilling) => {
          const json = encodeCip68VaultDatumJson({
            memberIndex,
            paidCycles,
            nextBilling,
          });
          expect(json).toHaveProperty("constructor", 0);
          const cbor = serializeCip68VaultDatumCbor({
            memberIndex,
            paidCycles,
            nextBilling,
          });
          const decoded = decodeCip68VaultDatum(cbor);

          expect(decoded.version).toBe(1);
          expect(decoded.extra).toEqual({
            memberIndex,
            paidCycles,
            nextBilling,
          });
          expect(decoded.metadata.name).toBe(`Member #${memberIndex}`);
          expect(decoded.metadata.tier).toBe(getTierName(paidCycles));
          expect(decoded.metadata.image).toBe(getTierImage(paidCycles));
          expect(decoded.metadata.paid_cycles).toBe(paidCycles);
          expect(decoded.metadata.next_billing).toBe(nextBilling);
        },
      ),
    );
  });
});

describe("blueprint parameter application (01_onchain/output/plutus.json)", () => {
  it("applies parameters to one_shot, oracle, and multi-purpose subscription_vault", () => {
    const seedUtxo = {
      txHash: "a".repeat(64),
      outputIndex: 0,
    };

    const oneShot = getOneShotScript(seedUtxo);
    expect(oneShot.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(oneShot.scriptSizeBytes).toBeGreaterThan(100);

    const scripts = getProtocolScripts({
      oraclePolicyId: oneShot.policyId,
      providerAddress: SAMPLE_TESTNET_PROVIDER,
    });

    expect(scripts.oracleScriptHash).toMatch(/^[0-9a-f]{56}$/);
    expect(scripts.oracleAddress.startsWith("addr_test1")).toBe(true);
    expect(scripts.vaultPolicyId).toMatch(/^[0-9a-f]{56}$/);
    expect(scripts.vaultPolicyId).toBe(scripts.vaultScriptHash);
    expect(scripts.vaultAddress.startsWith("addr_test1")).toBe(true);
    expect(scripts.vaultRewardAddress.startsWith("stake_test1")).toBe(true);
    expect(scripts.vaultScriptSizeBytes).toBeGreaterThan(1000);
  });
});
