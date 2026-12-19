import { NextResponse } from "next/server";
import {
  createBlockfrostProvider,
  translateCardanoError,
} from "@aiken-subscription/offchain";
import { loadProtocolEnv } from "@/lib/server/deployment";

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
            "Cấu hình deployment.preprod.json và BLOCKFROST_PROJECT_ID trước khi gửi giao dịch thật trên Preprod.",
          raw: env.reason,
        },
      },
      { status: 400 },
    );
  }

  let signedTxHex = "";
  try {
    const body = (await request.json()) as { signedTxHex?: string };
    signedTxHex = body.signedTxHex?.trim() ?? "";
  } catch {
    return NextResponse.json(
      {
        error: {
          title: "Dữ liệu giao dịch không hợp lệ",
          message: "Không đọc được signedTxHex gửi lên máy chủ.",
          recovery: "Thực hiện lại thao tác và ký lại trên ví CIP-30.",
          raw: "Invalid JSON",
        },
      },
      { status: 400 },
    );
  }

  if (!signedTxHex) {
    return NextResponse.json(
      {
        error: {
          title: "Thiếu dữ liệu giao dịch đã ký",
          message: "Ví CIP-30 chưa trả về giao dịch hợp lệ.",
          recovery: "Bấm lại thao tác và xác nhận ký trên ví.",
          raw: "Missing signedTxHex",
        },
      },
      { status: 400 },
    );
  }

  try {
    const provider = createBlockfrostProvider(env.blockfrostProjectId);
    const txHash = await provider.submitTx(signedTxHex);
    return NextResponse.json({ txHash });
  } catch (err) {
    return NextResponse.json(
      { error: translateCardanoError(err) },
      { status: 400 },
    );
  }
}
