import fs from "node:fs";
import path from "node:path";
import type { DeploymentConfig } from "@aiken-subscription/offchain";

export type ResolvedProtocolEnv =
  | {
      configured: true;
      deployment: DeploymentConfig;
      blockfrostProjectId: string;
      configPath: string;
    }
  | {
      configured: false;
      reason: string;
      configPath: string;
    };

export function resolveDeploymentPath(): string {
  if (process.env.DEPLOYMENT_CONFIG_PATH?.trim()) {
    return path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      process.env.DEPLOYMENT_CONFIG_PATH.trim(),
    );
  }
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    "../02_offchain/output/deployment.preprod.json",
  );
}

export function loadProtocolEnv(): ResolvedProtocolEnv {
  const configPath = resolveDeploymentPath();
  const blockfrostProjectId = process.env.BLOCKFROST_PROJECT_ID?.trim() ?? "";

  if (!fs.existsSync(/*turbopackIgnore: true*/ configPath)) {
    return {
      configured: false,
      configPath,
      reason:
        "Chưa cấu hình file deployment.preprod.json. Đang hiển thị dữ liệu xem trước với công thức tính min-UTxO thật để bạn dùng thử luồng thao tác.",
    };
  }

  if (!blockfrostProjectId) {
    return {
      configured: false,
      configPath,
      reason:
        "Đã thấy deployment.preprod.json nhưng thiếu biến môi trường BLOCKFROST_PROJECT_ID trong 03_frontend/.env.local. Đang tạm hiển thị chế độ minh họa.",
    };
  }

  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ configPath, "utf8");
    const parsed = JSON.parse(raw) as DeploymentConfig;
    if (!parsed.vaultAddress || !parsed.oracleAddress || !parsed.providerAddress) {
      return {
        configured: false,
        configPath,
        reason: "File deployment.preprod.json thiếu trường địa chỉ bắt buộc.",
      };
    }
    return {
      configured: true,
      deployment: parsed,
      blockfrostProjectId,
      configPath,
    };
  } catch (err) {
    return {
      configured: false,
      configPath,
      reason: `Không thể đọc deployment.preprod.json: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}
