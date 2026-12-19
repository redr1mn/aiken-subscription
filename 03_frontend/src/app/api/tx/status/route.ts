import { NextResponse } from "next/server";
import { createBlockfrostProvider } from "@aiken-subscription/offchain";
import { loadProtocolEnv } from "@/lib/server/deployment";
import type { TxStatusResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const txHash = searchParams.get("txHash")?.trim() ?? "";

  if (!txHash || !/^[0-9a-fA-F]{64}$/.test(txHash)) {
    return NextResponse.json(
      { error: "txHash không hợp lệ (cần đúng 64 ký tự hex)." },
      { status: 400 },
    );
  }

  const env = loadProtocolEnv();
  if (!env.configured) {
    return NextResponse.json<TxStatusResponse>({
      confirmed: false,
      txHash,
    });
  }

  try {
    const provider = createBlockfrostProvider(env.blockfrostProjectId);
    const info = await provider.fetchTxInfo(txHash);
    const response: TxStatusResponse = {
      confirmed: true,
      txHash,
      blockHeight: Number(info.blockHeight),
      blockTime: Number(info.blockTime),
      fees: String(info.fees),
    };
    return NextResponse.json(response);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const lower = raw.toLowerCase();
    // Blockfrost returns 404 while a submitted transaction is still in mempool / propagating
    if (lower.includes("404") || lower.includes("not found")) {
      return NextResponse.json<TxStatusResponse>({
        confirmed: false,
        txHash,
      });
    }

    if (
      lower.includes("429") ||
      lower.includes("rate limit") ||
      lower.includes("too many requests")
    ) {
      return NextResponse.json(
        {
          error: {
            title: "Blockfrost đang giới hạn lượt truy vấn",
            message:
              "Hệ thống tạm thời bị giới hạn tần suất khi kiểm tra trạng thái block trên Preprod.",
            recovery:
              "Mở Cardanoscan để kiểm tra txHash hoặc chờ vài giây rồi thử làm mới lại.",
            raw,
          },
        },
        { status: 503 },
      );
    }

    if (
      lower.includes("401") ||
      lower.includes("403") ||
      lower.includes("invalid project") ||
      lower.includes("forbidden")
    ) {
      return NextResponse.json(
        {
          error: {
            title: "Không xác thực được với Blockfrost",
            message:
              "Khóa API Blockfrost bị từ chối hoặc không đúng mạng Preprod.",
            recovery:
              "Kiểm tra BLOCKFROST_PROJECT_ID trong 03_frontend/.env.local và mở Cardanoscan để xem giao dịch.",
            raw,
          },
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        error: {
          title: "Lỗi truy vấn trạng thái từ Blockfrost",
          message:
            "Máy chủ không thể kiểm tra xem giao dịch đã vào block Preprod hay chưa.",
          recovery:
            "Mở liên kết Cardanoscan Preprod để kiểm tra trực tiếp trước khi gửi lại giao dịch.",
          raw,
        },
      },
      { status: 502 },
    );
  }
}
