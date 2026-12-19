import { NextResponse } from "next/server";
import {
  buildBatchChargeTx,
  buildCancelTx,
  buildSingleChargeTx,
  buildSubscribeTx,
  buildTopUpTx,
  createBlockfrostProvider,
  createTxBuilder,
  fetchAllVaults,
  fetchOracleState,
  translateCardanoError,
} from "@aiken-subscription/offchain";
import { makeUtxoKey } from "@/lib/format";
import { loadProtocolEnv } from "@/lib/server/deployment";
import type { TxBuildRequest, TxBuildResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const env = loadProtocolEnv();
  if (!env.configured) {
    return NextResponse.json(
      {
        error: {
          title: "Chưa cấu hình Preprod trực tiếp",
          message: env.reason,
          recovery:
            "Hoàn tất deploy trong 02_offchain/ (sinh deployment.preprod.json) và thêm BLOCKFROST_PROJECT_ID vào 03_frontend/.env.local.",
          raw: env.reason,
        },
      },
      { status: 400 },
    );
  }

  let body: TxBuildRequest;
  try {
    body = (await request.json()) as TxBuildRequest;
  } catch {
    return NextResponse.json(
      {
        error: {
          title: "Dữ liệu yêu cầu không hợp lệ",
          message: "Không thể đọc nội dung JSON của yêu cầu dựng giao dịch.",
          recovery: "Tải lại trang và thử thao tác lại.",
          raw: "Invalid JSON body",
        },
      },
      { status: 400 },
    );
  }

  try {
    const provider = createBlockfrostProvider(env.blockfrostProjectId);
    const txBuilder = createTxBuilder(provider);
    const nowMs = Date.now();
    const baseFeeLovelace = BigInt(env.deployment.baseFeeLovelace);
    const cycleDurationMs = env.deployment.cycleDurationMs;

    if (body.action === "subscribe") {
      const oracleState = await fetchOracleState(
        provider,
        env.deployment.oracleAddress,
        env.deployment.oraclePolicyId,
      );
      const built = await buildSubscribeTx({
        txBuilder,
        oracleState,
        oraclePolicyId: env.deployment.oraclePolicyId,
        providerAddress: env.deployment.providerAddress,
        subscriberAddress: body.subscriberAddress,
        depositLovelace: BigInt(body.depositLovelace),
        utxos: body.utxos,
        collateral: body.collateral,
        oracleRefScriptUtxo: env.deployment.oracleRefScriptUtxo,
        vaultRefScriptUtxo: env.deployment.vaultRefScriptUtxo,
        cycleDurationMs,
        baseFeeLovelace,
        nowMs,
      });

      const response: TxBuildResponse = {
        txHex: built.txHex,
        summary: {
          memberIndex: built.memberIndex,
          nextBillingMs: built.nextBillingMs,
        },
      };
      return NextResponse.json(response);
    }

    // Re-fetch fresh on-chain Vaults immediately before building to prevent stale UTxOs
    const vaults = await fetchAllVaults(
      provider,
      env.deployment.vaultAddress,
      env.deployment.vaultPolicyId,
      { nowMs, baseFeeLovelace, cycleDurationMs },
    );
    const byKey = new Map(
      vaults.map((v) => [makeUtxoKey(v.utxo.input.txHash, v.utxo.input.outputIndex), v]),
    );

    if (body.action === "topup") {
      const vault = byKey.get(body.utxoKey.toLowerCase());
      if (!vault) {
        throw new Error(
          "UTxO not found: Vault vừa được giao dịch khác cập nhật trên chuỗi.",
        );
      }
      const built = await buildTopUpTx({
        txBuilder,
        vault,
        oraclePolicyId: env.deployment.oraclePolicyId,
        providerAddress: env.deployment.providerAddress,
        payerAddress: body.payerAddress,
        addLovelace: BigInt(body.addLovelace),
        utxos: body.utxos,
        collateral: body.collateral,
        vaultRefScriptUtxo: env.deployment.vaultRefScriptUtxo,
        cycleDurationMs,
        baseFeeLovelace,
      });

      const response: TxBuildResponse = {
        txHex: built.txHex,
        summary: {
          memberIndex: vault.state.memberIndex,
          newBalanceLovelace: built.newBalanceLovelace.toString(),
        },
      };
      return NextResponse.json(response);
    }

    if (body.action === "single_charge") {
      const vault = byKey.get(body.utxoKey.toLowerCase());
      if (!vault) {
        throw new Error(
          "UTxO not found: Vault vừa thay đổi trạng thái trên chuỗi.",
        );
      }
      const built = await buildSingleChargeTx({
        txBuilder,
        vault,
        oraclePolicyId: env.deployment.oraclePolicyId,
        providerAddress: env.deployment.providerAddress,
        payerAddress: body.payerAddress,
        utxos: body.utxos,
        collateral: body.collateral,
        vaultRefScriptUtxo: env.deployment.vaultRefScriptUtxo,
        cycleDurationMs,
        baseFeeLovelace,
        nowMs,
      });

      const response: TxBuildResponse = {
        txHex: built.txHex,
        summary: {
          memberIndex: vault.state.memberIndex,
          feeLovelace: built.feeLovelace.toString(),
          newPaidCycles: built.newPaidCycles,
          nextBillingMs: built.nextBillingMs,
        },
      };
      return NextResponse.json(response);
    }

    if (body.action === "batch_charge") {
      const selected = body.utxoKeys
        .map((k) => byKey.get(k.toLowerCase()))
        .filter((v): v is NonNullable<typeof v> => Boolean(v));

      if (selected.length !== body.utxoKeys.length || selected.length === 0) {
        throw new Error(
          "UTxO not found: Một hoặc nhiều Vault đã chọn vừa thay đổi trên chuỗi. Vui lòng làm mới danh sách.",
        );
      }

      const built = await buildBatchChargeTx({
        txBuilder,
        vaults: selected,
        oraclePolicyId: env.deployment.oraclePolicyId,
        providerAddress: env.deployment.providerAddress,
        payerAddress: body.payerAddress,
        utxos: body.utxos,
        collateral: body.collateral,
        vaultRefScriptUtxo: env.deployment.vaultRefScriptUtxo,
        cycleDurationMs,
        baseFeeLovelace,
        nowMs,
      });

      const response: TxBuildResponse = {
        txHex: built.txHex,
        summary: {
          totalFeeLovelace: built.totalFeeLovelace.toString(),
          count: built.chargedMembers.length,
          nextBillingMs: built.nextBillingMs,
          chargedMembers: built.chargedMembers.map((m) => ({
            memberIndex: m.memberIndex,
            feeLovelace: m.feeLovelace.toString(),
            newPaidCycles: m.newPaidCycles,
          })),
        },
      };
      return NextResponse.json(response);
    }

    if (body.action === "cancel") {
      const vault = byKey.get(body.utxoKey.toLowerCase());
      if (!vault) {
        throw new Error(
          "UTxO not found: Vault vừa thay đổi trạng thái trên chuỗi.",
        );
      }

      const built = await buildCancelTx({
        txBuilder,
        vault,
        oraclePolicyId: env.deployment.oraclePolicyId,
        providerAddress: env.deployment.providerAddress,
        subscriberAddress: body.subscriberAddress,
        utxos: body.utxos,
        collateral: body.collateral,
        vaultRefScriptUtxo: env.deployment.vaultRefScriptUtxo,
        cycleDurationMs,
        baseFeeLovelace,
      });

      const response: TxBuildResponse = {
        txHex: built.txHex,
        summary: {
          memberIndex: vault.state.memberIndex,
          refundedVaultLovelace: built.refundedVaultLovelace.toString(),
        },
      };
      return NextResponse.json(response);
    }

    return NextResponse.json(
      { error: translateCardanoError("Hành động giao dịch không hợp lệ.") },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: translateCardanoError(err) },
      { status: 400 },
    );
  }
}
