import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { MeshWallet } from "@meshsdk/core";
import {
  BASE_FEE_LOVELACE,
  CYCLE_DURATION_MS,
  NETWORK_ID,
  createBlockfrostProvider,
  createTxBuilder,
  type DeploymentConfig,
} from "../config.js";
import {
  buildDeployRefScriptsAndStakeTx,
  buildInitOracleTx,
} from "../tx/deploy.js";

async function waitForTxConfirmation(
  provider: ReturnType<typeof createBlockfrostProvider>,
  txHash: string,
  timeoutMs = 180_000,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      await provider.fetchTxInfo(txHash);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }
  throw new Error(`Hết thời gian chờ xác nhận giao dịch ${txHash} trên Preprod.`);
}

async function main() {
  const projectId = process.env.BLOCKFROST_PROJECT_ID;
  const mnemonic = process.env.PROVIDER_MNEMONIC;
  if (!projectId || !mnemonic) {
    throw new Error("Cần khai báo BLOCKFROST_PROJECT_ID và PROVIDER_MNEMONIC trong .env");
  }

  const provider = createBlockfrostProvider(projectId);
  const wallet = new MeshWallet({
    networkId: NETWORK_ID,
    fetcher: provider,
    submitter: provider,
    key: {
      type: "mnemonic",
      words: mnemonic.trim().split(/\s+/),
    },
  });
  await wallet.init();

  const walletAddress = await wallet.getChangeAddress();
  const providerAddress = process.env.PROVIDER_ADDRESS?.trim() || walletAddress;
  const utxos = await wallet.getUtxos();
  const collaterals = await wallet.getCollateral();
  const collateral = collaterals[0];

  if (!utxos.length || !collateral) {
    throw new Error("Ví Provider cần có UTxO ADA và Collateral >= 5 tADA trên Preprod.");
  }

  const seedUtxo =
    utxos.find(
      (u) =>
        u.input.txHash !== collateral.input.txHash ||
        u.input.outputIndex !== collateral.input.outputIndex,
    ) ?? utxos[0];
  console.log("1. Khởi tạo Oracle NFT từ UTxO:", seedUtxo.input);

  const txBuilder1 = createTxBuilder(provider);
  const { txHex: initTxHex, oneShot, scripts } = await buildInitOracleTx({
    txBuilder: txBuilder1,
    seedUtxo,
    providerAddress,
    walletAddress,
    utxos,
    collateral,
  });

  const signed1 = await wallet.signTx(initTxHex, true);
  const initTxHash = await wallet.submitTx(signed1);
  console.log("   Oracle Init TxHash:", initTxHash);
  await waitForTxConfirmation(provider, initTxHash);

  console.log("2. Triển khai Reference Scripts & Đăng ký Stake Credential...");
  const utxos2 = await wallet.getUtxos();
  const collaterals2 = await wallet.getCollateral();
  const collateral2 = collaterals2[0];
  if (!collateral2) {
    throw new Error("Ví Provider thiếu Collateral >= 5 tADA cho bước đăng ký Stake Script.");
  }
  const txBuilder2 = createTxBuilder(provider);
  const { txHex: deployTxHex } = await buildDeployRefScriptsAndStakeTx({
    txBuilder: txBuilder2,
    oraclePolicyId: oneShot.policyId,
    providerAddress,
    refHolderAddress: walletAddress,
    walletAddress,
    utxos: utxos2,
    collateral: collateral2,
  });

  const signed2 = await wallet.signTx(deployTxHex, true);
  const deployTxHash = await wallet.submitTx(signed2);
  console.log("   Deploy RefScripts + Stake Reg TxHash:", deployTxHash);
  await waitForTxConfirmation(provider, deployTxHash);

  const config: DeploymentConfig = {
    network: "preprod",
    providerAddress,
    cycleDurationMs: CYCLE_DURATION_MS,
    baseFeeLovelace: BASE_FEE_LOVELACE.toString(),
    oraclePolicyId: oneShot.policyId,
    oracleTokenUnit: scripts.oracleTokenUnit,
    oracleAddress: scripts.oracleAddress,
    oracleScriptHash: scripts.oracleScriptHash,
    vaultPolicyId: scripts.vaultPolicyId,
    vaultAddress: scripts.vaultAddress,
    vaultRewardAddress: scripts.vaultRewardAddress,
    oracleRefScriptUtxo: { txHash: deployTxHash, outputIndex: 0 },
    vaultRefScriptUtxo: { txHash: deployTxHash, outputIndex: 1 },
    stakeRegisteredTxHash: deployTxHash,
    deployedAt: new Date().toISOString(),
  };

  const outDir = resolve(process.cwd(), "output");
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "deployment.preprod.json");
  writeFileSync(outPath, JSON.stringify(config, null, 2), "utf-8");
  console.log("Đã lưu cấu hình triển khai vào:", outPath);
}

main().catch((err) => {
  console.error("Lỗi deploy Preprod:", err);
  process.exit(1);
});
