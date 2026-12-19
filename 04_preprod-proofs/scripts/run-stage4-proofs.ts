import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  NETWORK_ID,
  buildBatchChargeTx,
  buildSingleChargeTx,
  buildSubscribeTx,
  createBlockfrostProvider,
  createTxBuilder,
  fetchAllVaults,
  fetchOracleState,
  findVaultByMemberIndex,
  type DeploymentConfig,
} from "../../02_offchain/src/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OFFCHAIN_DIR = resolve(__dirname, "../../02_offchain");
const OUTPUT_DIR = resolve(__dirname, "../output");
const RUN_STATE_PATH = resolve(OUTPUT_DIR, "run-state.json");
const DEPLOYMENT_PATH = resolve(OFFCHAIN_DIR, "output/deployment.preprod.json");

const requireFromOffchain = createRequire(resolve(OFFCHAIN_DIR, "package.json"));
const dotenv = requireFromOffchain("dotenv") as {
  config: (options: { path: string }) => void;
};
const { MeshWallet } = requireFromOffchain("@meshsdk/core") as typeof import("@meshsdk/core");

dotenv.config({ path: resolve(OFFCHAIN_DIR, ".env") });

interface RunState {
  updatedAt: string;
  lateSingleChargeTxHash?: string;
  lateSingleChargeMember?: number;
  member3NextBillingMs?: number;
  member4AlignChargeTxHash?: string;
  member4NextBillingMs?: number;
  member6SubscribeTxHash?: string;
  member6Index?: number;
  member6NextBillingMs?: number;
  batchCollect3TxHash?: string;
  batchCollect3Members?: number[];
  batchCollect3TotalFeeLovelace?: string;
}

function loadRunState(): RunState {
  if (!existsSync(RUN_STATE_PATH)) {
    return { updatedAt: new Date().toISOString() };
  }
  return JSON.parse(readFileSync(RUN_STATE_PATH, "utf-8")) as RunState;
}

function saveRunState(state: RunState): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  writeFileSync(RUN_STATE_PATH, JSON.stringify(state, null, 2) + "\n", "utf-8");
}

function parsePhaseArg(): "setup" | "batch" | "all" {
  const arg = process.argv.find((a) => a.startsWith("--phase="));
  const val = arg ? arg.split("=")[1]?.trim() : "all";
  if (val === "setup" || val === "batch" || val === "all") return val;
  throw new Error(`Tham số --phase không hợp lệ: ${val}. Dùng setup | batch | all.`);
}

async function pickFundingUtxos(wallet: InstanceType<typeof MeshWallet>) {
  const utxos = await wallet.getUtxos();
  const collaterals = await wallet.getCollateral();
  const collateral = collaterals[0];
  if (!utxos.length || !collateral) {
    throw new Error("Ví thiếu UTxO ADA hoặc Collateral >= 5 tADA trên Preprod.");
  }

  const fundingUtxos =
    utxos.length > 1
      ? utxos.filter(
          (u) =>
            u.input.txHash !== collateral.input.txHash ||
            u.input.outputIndex !== collateral.input.outputIndex,
        )
      : utxos;

  return {
    collateral,
    utxos: fundingUtxos.length > 0 ? fundingUtxos : utxos,
  };
}

async function waitForTxConfirmation(
  provider: ReturnType<typeof createBlockfrostProvider>,
  txHash: string,
  timeoutMs = 240_000,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      await provider.fetchTxInfo(txHash);
      // Wait for Blockfrost UTxO indexer to settle before constructing the next tx.
      await new Promise((r) => setTimeout(r, 6_000));
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }
  throw new Error(`Hết thời gian chờ xác nhận giao dịch ${txHash} trên Preprod.`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function runSetupPhase(
  provider: ReturnType<typeof createBlockfrostProvider>,
  dep: DeploymentConfig,
  providerWallet: InstanceType<typeof MeshWallet>,
  subscriberWallet: InstanceType<typeof MeshWallet>,
  state: RunState,
): Promise<RunState> {
  const providerAddr = dep.providerAddress;
  const subscriberAddr = await subscriberWallet.getChangeAddress();

  // 1. Late Single Charge on Member #3 (already overdue > 40 min)
  if (!state.lateSingleChargeTxHash) {
    console.log("\n[Phase A - 1/3] Single Charge (quá hạn / thu trễ) trên Member #3...");
    const nowMs = Date.now();
    const vaults = await fetchAllVaults(provider, dep.vaultAddress, dep.vaultPolicyId, {
      nowMs,
      baseFeeLovelace: BigInt(dep.baseFeeLovelace),
      cycleDurationMs: dep.cycleDurationMs,
    });
    const m3 = findVaultByMemberIndex(vaults, 3);
    if (!m3) throw new Error("Không tìm thấy Member #3 trên Preprod.");
    const overdueSec = Math.round((nowMs - m3.state.nextBilling) / 1000);
    console.log(
      `  Member #3: paidCycles=${m3.state.paidCycles} (${m3.tier}), balance=${Number(m3.balanceLovelace) / 1e6} tADA, status=${m3.classification.status}, overdue=${overdueSec}s`,
    );
    if (m3.classification.status !== "due_collectible") {
      throw new Error(`Member #3 chưa đủ điều kiện thu phí: ${m3.classification.status}`);
    }

    const { utxos, collateral } = await pickFundingUtxos(providerWallet);
    const txBuilder = createTxBuilder(provider);
    const built = await buildSingleChargeTx({
      txBuilder,
      vault: m3,
      oraclePolicyId: dep.oraclePolicyId,
      providerAddress: providerAddr,
      payerAddress: providerAddr,
      utxos,
      collateral,
      vaultRefScriptUtxo: dep.vaultRefScriptUtxo,
      cycleDurationMs: dep.cycleDurationMs,
      baseFeeLovelace: BigInt(dep.baseFeeLovelace),
      nowMs,
    });

    const signed = await providerWallet.signTx(built.txHex, true);
    const txHash = await providerWallet.submitTx(signed);
    console.log(`  Submitted Late Single Charge TxHash: ${txHash}`);
    await waitForTxConfirmation(provider, txHash);

    state.lateSingleChargeTxHash = txHash;
    state.lateSingleChargeMember = 3;
    state.member3NextBillingMs = built.nextBillingMs;
    saveRunState(state);
    console.log(
      `  Confirmed! fee=${Number(built.feeLovelace) / 1e6} tADA, newPaidCycles=${built.newPaidCycles}, nextBilling=${new Date(built.nextBillingMs).toISOString()}`,
    );
  } else {
    console.log(`[Phase A - 1/3] Đã có lateSingleChargeTxHash: ${state.lateSingleChargeTxHash}`);
  }

  // 2. Align Member #4 with Single Charge so it becomes due around the same time as #3 and #6
  if (!state.member4AlignChargeTxHash) {
    console.log("\n[Phase A - 2/3] Căn đồng bộ chu kỳ Member #4 (Single Charge Silver 9 tADA)...");
    const nowMs = Date.now();
    const vaults = await fetchAllVaults(provider, dep.vaultAddress, dep.vaultPolicyId, {
      nowMs,
      baseFeeLovelace: BigInt(dep.baseFeeLovelace),
      cycleDurationMs: dep.cycleDurationMs,
    });
    const m4 = findVaultByMemberIndex(vaults, 4);
    if (!m4) throw new Error("Không tìm thấy Member #4 trên Preprod.");
    console.log(
      `  Member #4: paidCycles=${m4.state.paidCycles} (${m4.tier}), balance=${Number(m4.balanceLovelace) / 1e6} tADA, status=${m4.classification.status}, deltaSec=${Math.round((nowMs - m4.state.nextBilling) / 1000)}s`,
    );
    if (m4.classification.status !== "due_collectible") {
      throw new Error(`Member #4 chưa đủ điều kiện thu phí: ${m4.classification.status}`);
    }

    const { utxos, collateral } = await pickFundingUtxos(providerWallet);
    const txBuilder = createTxBuilder(provider);
    const built = await buildSingleChargeTx({
      txBuilder,
      vault: m4,
      oraclePolicyId: dep.oraclePolicyId,
      providerAddress: providerAddr,
      payerAddress: providerAddr,
      utxos,
      collateral,
      vaultRefScriptUtxo: dep.vaultRefScriptUtxo,
      cycleDurationMs: dep.cycleDurationMs,
      baseFeeLovelace: BigInt(dep.baseFeeLovelace),
      nowMs,
    });

    const signed = await providerWallet.signTx(built.txHex, true);
    const txHash = await providerWallet.submitTx(signed);
    console.log(`  Submitted Member #4 Align Charge TxHash: ${txHash}`);
    await waitForTxConfirmation(provider, txHash);

    state.member4AlignChargeTxHash = txHash;
    state.member4NextBillingMs = built.nextBillingMs;
    saveRunState(state);
    console.log(
      `  Confirmed! fee=${Number(built.feeLovelace) / 1e6} tADA, newPaidCycles=${built.newPaidCycles}, nextBilling=${new Date(built.nextBillingMs).toISOString()}`,
    );
  } else {
    console.log(`[Phase A - 2/3] Đã có member4AlignChargeTxHash: ${state.member4AlignChargeTxHash}`);
  }

  // 3. Subscribe new Bronze vault (Member #6) from Subscriber wallet
  if (!state.member6SubscribeTxHash) {
    console.log("\n[Phase A - 3/3] Subscribe gói Bronze mới (Member #6) từ ví Subscriber...");
    const nowMs = Date.now();
    const oracleState = await fetchOracleState(
      provider,
      dep.oracleAddress,
      dep.oraclePolicyId,
    );
    const { utxos, collateral } = await pickFundingUtxos(subscriberWallet);
    const txBuilder = createTxBuilder(provider);
    const built = await buildSubscribeTx({
      txBuilder,
      oracleState,
      oraclePolicyId: dep.oraclePolicyId,
      providerAddress: providerAddr,
      subscriberAddress: subscriberAddr,
      depositLovelace: 25_000_000n,
      utxos,
      collateral,
      oracleRefScriptUtxo: dep.oracleRefScriptUtxo,
      vaultRefScriptUtxo: dep.vaultRefScriptUtxo,
      cycleDurationMs: dep.cycleDurationMs,
      baseFeeLovelace: BigInt(dep.baseFeeLovelace),
      nowMs,
    });

    const signed = await subscriberWallet.signTx(built.txHex, true);
    const txHash = await subscriberWallet.submitTx(signed);
    console.log(`  Submitted Member #${built.memberIndex} Subscribe TxHash: ${txHash}`);
    await waitForTxConfirmation(provider, txHash);

    state.member6SubscribeTxHash = txHash;
    state.member6Index = built.memberIndex;
    state.member6NextBillingMs = built.nextBillingMs;
    saveRunState(state);
    console.log(
      `  Confirmed! memberIndex=${built.memberIndex}, deposit=25 tADA, cycle1Fee=10 tADA, nextBilling=${new Date(built.nextBillingMs).toISOString()}`,
    );
  } else {
    console.log(`[Phase A - 3/3] Đã có member6SubscribeTxHash: ${state.member6SubscribeTxHash}`);
  }

  console.log("\nPhase A hoàn tất! Trạng thái đã lưu tại:", RUN_STATE_PATH);
  return state;
}

async function runBatchPhase(
  provider: ReturnType<typeof createBlockfrostProvider>,
  dep: DeploymentConfig,
  providerWallet: InstanceType<typeof MeshWallet>,
  state: RunState,
): Promise<RunState> {
  if (state.batchCollect3TxHash) {
    console.log(`[Phase B] Đã có batchCollect3TxHash: ${state.batchCollect3TxHash}`);
    return state;
  }

  const thirdMember = state.member6Index ?? 6;
  const targetMembers = [3, 4, thirdMember];
  console.log(`\n[Phase B] Chuẩn bị Batch Collect đúng 3 gói: Member #${targetMembers.join(", #")}`);

  const initialVaults = await fetchAllVaults(provider, dep.vaultAddress, dep.vaultPolicyId, {
    nowMs: Date.now(),
    baseFeeLovelace: BigInt(dep.baseFeeLovelace),
    cycleDurationMs: dep.cycleDurationMs,
  });
  const initialTargets = targetMembers.map((id) => {
    const v = findVaultByMemberIndex(initialVaults, id);
    if (!v) throw new Error(`Không tìm thấy Vault Member #${id} trên Preprod.`);
    return v;
  });

  const maxDueMs = Math.max(...initialTargets.map((v) => v.state.nextBilling));
  const targetRunMs = maxDueMs + 25_000;
  console.log(
    `  maxDueMs=${new Date(maxDueMs).toISOString()}, thời điểm chạy Batch=${new Date(targetRunMs).toISOString()}`,
  );

  while (Date.now() < targetRunMs) {
    const remainingMs = targetRunMs - Date.now();
    console.log(`  Đợi chu kỳ đến hạn... còn ${Math.ceil(remainingMs / 1000)} giây`);
    await sleep(Math.min(remainingMs, 60_000));
  }

  const nowMs = Date.now();
  const vaults = await fetchAllVaults(provider, dep.vaultAddress, dep.vaultPolicyId, {
    nowMs,
    baseFeeLovelace: BigInt(dep.baseFeeLovelace),
    cycleDurationMs: dep.cycleDurationMs,
  });
  const targetVaults = targetMembers.map((id) => {
    const v = findVaultByMemberIndex(vaults, id);
    if (!v) throw new Error(`Không tìm thấy Vault Member #${id} sau khi chờ.`);
    if (v.classification.status !== "due_collectible") {
      throw new Error(
        `Vault Member #${id} chưa sẵn sàng thu phí: status=${v.classification.status}`,
      );
    }
    return v;
  });

  console.log("  Cả 3 Vault đều đã đến hạn và đủ số dư:");
  for (const v of targetVaults) {
    console.log(
      `    - Member #${v.state.memberIndex}: paidCycles=${v.state.paidCycles} (${v.tier}), balance=${Number(v.balanceLovelace) / 1e6} tADA, nextDue=${new Date(v.state.nextBilling).toISOString()}`,
    );
  }

  const { utxos, collateral } = await pickFundingUtxos(providerWallet);
  const txBuilder = createTxBuilder(provider);
  const built = await buildBatchChargeTx({
    txBuilder,
    vaults: targetVaults,
    oraclePolicyId: dep.oraclePolicyId,
    providerAddress: dep.providerAddress,
    payerAddress: dep.providerAddress,
    utxos,
    collateral,
    vaultRefScriptUtxo: dep.vaultRefScriptUtxo,
    cycleDurationMs: dep.cycleDurationMs,
    baseFeeLovelace: BigInt(dep.baseFeeLovelace),
    nowMs,
  });

  const signed = await providerWallet.signTx(built.txHex, true);
  const txHash = await providerWallet.submitTx(signed);
  console.log(`  Submitted Batch Collect (3 vaults) TxHash: ${txHash}`);
  await waitForTxConfirmation(provider, txHash);

  state.batchCollect3TxHash = txHash;
  state.batchCollect3Members = built.chargedMembers.map((m) => m.memberIndex);
  state.batchCollect3TotalFeeLovelace = built.totalFeeLovelace.toString();
  saveRunState(state);

  console.log(
    `  Confirmed! members=[${state.batchCollect3Members.join(", ")}], totalFee=${Number(built.totalFeeLovelace) / 1e6} tADA, nextBilling=${new Date(built.nextBillingMs).toISOString()}`,
  );
  return state;
}

async function main() {
  const phase = parsePhaseArg();
  const projectId = process.env.BLOCKFROST_PROJECT_ID;
  const provMnemonic = process.env.PROVIDER_MNEMONIC;
  const subMnemonic = process.env.SUBSCRIBER_MNEMONIC;
  if (!projectId || !provMnemonic || !subMnemonic) {
    throw new Error(
      "Thiếu BLOCKFROST_PROJECT_ID, PROVIDER_MNEMONIC hoặc SUBSCRIBER_MNEMONIC trong 02_offchain/.env",
    );
  }

  const dep = JSON.parse(readFileSync(DEPLOYMENT_PATH, "utf-8")) as DeploymentConfig;
  if (
    dep.cycleDurationMs !== CYCLE_DURATION_MS ||
    dep.baseFeeLovelace !== BASE_FEE_LOVELACE.toString()
  ) {
    console.warn("Cảnh báo: tham số deployment khác mặc định trong config.ts");
  }

  const provider = createBlockfrostProvider(projectId);
  const providerWallet = new MeshWallet({
    networkId: NETWORK_ID,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: provMnemonic.trim().split(/\s+/) },
  });
  const subscriberWallet = new MeshWallet({
    networkId: NETWORK_ID,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: subMnemonic.trim().split(/\s+/) },
  });
  await Promise.all([providerWallet.init(), subscriberWallet.init()]);

  let state = loadRunState();
  if (phase === "setup" || phase === "all") {
    state = await runSetupPhase(provider, dep, providerWallet, subscriberWallet, state);
  }
  if (phase === "batch" || phase === "all") {
    await runBatchPhase(provider, dep, providerWallet, state);
  }
}

main().catch((err) => {
  console.error("Lỗi Stage 4 Preprod runner:", err);
  process.exit(1);
});
