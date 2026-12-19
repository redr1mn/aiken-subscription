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
    const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    // Blockfrost returns 404 while a submitted transaction is still in mempool / propagating
    if (message.includes("404") || message.includes("not found")) {
      return NextResponse.json<TxStatusResponse>({
        confirmed: false,
        txHash,
      });
    }
    return NextResponse.json<TxStatusResponse>({
      confirmed: false,
      txHash,
    });
  }
}
