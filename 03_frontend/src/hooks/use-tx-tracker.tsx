"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  FriendlyErrorPayload,
  TxActionType,
  TxBuildRequest,
  TxBuildResponse,
  TxStatusResponse,
  TxTrackerItem,
} from "@/lib/types";

const POLL_INTERVAL_MS = 4_000;
const MAX_POLL_ATTEMPTS = 24; // ~96 seconds before safe unlock + manual refresh suggestion

export interface RunTxOptions {
  kind: TxActionType;
  label: string;
  lockVaultKeys?: string[];
  lockOracle?: boolean;
  buildPayload: TxBuildRequest;
  signTx: (unsignedTxHex: string) => Promise<string>;
  onConfirmed?: () => Promise<void> | void;
}

export interface TxTrackerContextValue {
  items: TxTrackerItem[];
  lockedVaultKeys: Set<string>;
  oracleLocked: boolean;
  announcement: string;
  runTransaction: (options: RunTxOptions) => Promise<boolean>;
  dismissItem: (id: string) => void;
  clearCompleted: () => void;
}

const TxTrackerContext = createContext<TxTrackerContextValue | null>(null);

function normalizeClientError(err: unknown): FriendlyErrorPayload {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes("user declined") ||
    lower.includes("declined to sign") ||
    lower.includes("user rejected") ||
    lower.includes("txsignerror")
  ) {
    return {
      title: "Bạn đã hủy ký giao dịch",
      message: "Ví CIP-30 chưa ký giao dịch nên chưa có thay đổi nào được gửi lên mạng.",
      recovery: "Nút thao tác đã tự mở khóa. Bấm lại khi bạn sẵn sàng ký.",
      raw,
    };
  }
  if (lower.includes("collateral")) {
    return {
      title: "Ví chưa có Collateral hợp lệ",
      message: "Giao dịch Plutus V3 cần ít nhất một UTxO chỉ chứa ADA (>= 5 tADA) làm thế chấp.",
      recovery: "Mở cài đặt ví Preprod, tạo/chọn Collateral >= 5 tADA rồi thử lại.",
      raw,
    };
  }
  if (lower.includes("wrong network") || lower.includes("mainnet")) {
    return {
      title: "Sai mạng Cardano trên ví",
      message: "Ứng dụng chỉ hỗ trợ Cardano Preprod Testnet.",
      recovery: "Chuyển ví CIP-30 sang mạng Preprod và kết nối lại.",
      raw,
    };
  }
  return {
    title: "Giao dịch không thành công",
    message: "Không thể hoàn tất quá trình dựng, ký hoặc gửi giao dịch.",
    recovery: "Nút thao tác đã tự mở khóa. Kiểm tra chi tiết kỹ thuật bên dưới và thử lại.",
    raw,
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function TxTrackerProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<TxTrackerItem[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const activeVaultLocksRef = useRef<Set<string>>(new Set());
  const activeOracleLockRef = useRef(false);
  const [lockVersion, setLockVersion] = useState(0);

  const updateItem = useCallback(
    (id: string, patch: Partial<TxTrackerItem>) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, ...patch, updatedAtMs: Date.now() } : item,
        ),
      );
    },
    [],
  );

  const acquireLocks = useCallback((vaultKeys: string[], lockOracle: boolean) => {
    const normalized = vaultKeys.map((k) => k.toLowerCase());
    if (lockOracle && activeOracleLockRef.current) return false;
    if (normalized.some((k) => activeVaultLocksRef.current.has(k))) return false;

    if (lockOracle) activeOracleLockRef.current = true;
    for (const k of normalized) {
      activeVaultLocksRef.current.add(k);
    }
    setLockVersion((v) => v + 1);
    return true;
  }, []);

  const releaseLocks = useCallback((vaultKeys: string[], lockOracle: boolean) => {
    if (lockOracle) activeOracleLockRef.current = false;
    for (const k of vaultKeys) {
      activeVaultLocksRef.current.delete(k.toLowerCase());
    }
    setLockVersion((v) => v + 1);
  }, []);

  const runTransaction = useCallback(
    async (options: RunTxOptions): Promise<boolean> => {
      const vaultKeys = (options.lockVaultKeys ?? []).map((k) => k.toLowerCase());
      const lockOracle = Boolean(options.lockOracle);

      // Immediate synchronous pre-sign lock prevents double-submit & UTxO contention
      if (!acquireLocks(vaultKeys, lockOracle)) {
        setAnnouncement(
          "Một giao dịch khác đang khóa UTxO này. Vui lòng chờ xác nhận trên Preprod.",
        );
        return false;
      }

      const id = `${options.kind}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
      const startedAtMs = Date.now();
      const newItem: TxTrackerItem = {
        id,
        kind: options.kind,
        label: options.label,
        phase: "building",
        startedAtMs,
        updatedAtMs: startedAtMs,
        lockVaultKeys: vaultKeys,
        lockOracle,
        detail: "Đang dựng giao dịch từ UTxO mới nhất trên Preprod...",
      };
      setItems((prev) => [newItem, ...prev.slice(0, 5)]);
      setAnnouncement(`${options.label}: đang dựng giao dịch.`);

      try {
        // 1. Build unsigned tx on server (re-fetches live UTxOs)
        const buildRes = await fetch("/api/tx/build", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.buildPayload),
        });
        const buildJson = (await buildRes.json()) as
          | TxBuildResponse
          | { error?: FriendlyErrorPayload };

        if (!buildRes.ok || !("txHex" in buildJson)) {
          const errPayload =
            ("error" in buildJson && buildJson.error) ||
            normalizeClientError("Không thể dựng giao dịch.");
          updateItem(id, {
            phase: "error",
            detail: errPayload.title,
            error: errPayload,
          });
          setAnnouncement(`${options.label} thất bại: ${errPayload.title}.`);
          releaseLocks(vaultKeys, lockOracle);
          return false;
        }

        // 2. Request CIP-30 wallet signature
        updateItem(id, {
          phase: "signing",
          detail: "Đang chờ bạn xác nhận ký trên ví CIP-30...",
        });
        setAnnouncement(`${options.label}: chờ xác nhận ký trên ví.`);
        const signedTxHex = await options.signTx(buildJson.txHex);

        // 3. Submit signed tx to Preprod via server proxy
        updateItem(id, {
          phase: "submitting",
          detail: "Đang gửi giao dịch đã ký lên mạng Preprod...",
        });
        const submitRes = await fetch("/api/tx/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signedTxHex }),
        });
        const submitJson = (await submitRes.json()) as
          | { txHash: string }
          | { error?: FriendlyErrorPayload };

        if (!submitRes.ok || !("txHash" in submitJson)) {
          const errPayload =
            ("error" in submitJson && submitJson.error) ||
            normalizeClientError("Gửi giao dịch lên mạng Preprod thất bại.");
          updateItem(id, {
            phase: "error",
            detail: errPayload.title,
            error: errPayload,
          });
          setAnnouncement(`${options.label} thất bại khi gửi: ${errPayload.title}.`);
          releaseLocks(vaultKeys, lockOracle);
          return false;
        }

        const txHash = submitJson.txHash;
        updateItem(id, {
          phase: "confirming",
          txHash,
          detail:
            "Đã xác thực và gửi giao dịch. Đang chờ block Preprod xác nhận...",
        });
        setAnnouncement(
          `${options.label}: đã gửi giao dịch lên Preprod, đang chờ block xác nhận.`,
        );

        // 4. Poll Blockfrost confirmation status
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
          await wait(POLL_INTERVAL_MS);
          try {
            const statusRes = await fetch(
              `/api/tx/status?txHash=${encodeURIComponent(txHash)}`,
              { cache: "no-store" },
            );
            if (!statusRes.ok) continue;
            const status = (await statusRes.json()) as TxStatusResponse;
            if (status.confirmed) {
              updateItem(id, {
                phase: "confirmed",
                txHash,
                detail:
                  "Đã nhận xác nhận trên Preprod — đang tự động mở khóa và cập nhật số dư mới.",
              });
              if (options.onConfirmed) {
                await options.onConfirmed();
              }
              releaseLocks(vaultKeys, lockOracle);
              updateItem(id, {
                phase: "confirmed",
                txHash,
                detail: "Đã xác nhận trên Preprod. Đã mở khóa và cập nhật số dư mới.",
              });
              setAnnouncement(
                `${options.label}: đã xác nhận trên Preprod và cập nhật số dư mới.`,
              );
              return true;
            }
          } catch {
            // Continue polling until timeout window completes
          }
        }

        // Safe timeout release so cards never stay permanently locked
        releaseLocks(vaultKeys, lockOracle);
        updateItem(id, {
          phase: "timeout",
          txHash,
          detail:
            "Chờ xác nhận quá 96 giây. Nút thao tác đã tự mở khóa — hãy kiểm tra Cardanoscan và làm mới danh sách.",
        });
        setAnnouncement(
          `${options.label}: quá thời gian chờ xác nhận, đã tự mở khóa nút thao tác.`,
        );
        return false;
      } catch (err) {
        const errPayload = normalizeClientError(err);
        updateItem(id, {
          phase: "error",
          detail: errPayload.title,
          error: errPayload,
        });
        setAnnouncement(`${options.label} lỗi: ${errPayload.title}.`);
        releaseLocks(vaultKeys, lockOracle);
        return false;
      }
    },
    [acquireLocks, releaseLocks, updateItem],
  );

  const dismissItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearCompleted = useCallback(() => {
    setItems((prev) =>
      prev.filter(
        (item) =>
          item.phase === "building" ||
          item.phase === "signing" ||
          item.phase === "submitting" ||
          item.phase === "confirming",
      ),
    );
  }, []);

  const lockedVaultKeys = useMemo(() => {
    void lockVersion;
    return new Set(activeVaultLocksRef.current);
  }, [lockVersion]);

  const oracleLocked = useMemo(() => {
    void lockVersion;
    return activeOracleLockRef.current;
  }, [lockVersion]);

  const value = useMemo<TxTrackerContextValue>(
    () => ({
      items,
      lockedVaultKeys,
      oracleLocked,
      announcement,
      runTransaction,
      dismissItem,
      clearCompleted,
    }),
    [
      items,
      lockedVaultKeys,
      oracleLocked,
      announcement,
      runTransaction,
      dismissItem,
      clearCompleted,
    ],
  );

  return (
    <TxTrackerContext.Provider value={value}>{children}</TxTrackerContext.Provider>
  );
}

export function useTxTracker() {
  const ctx = useContext(TxTrackerContext);
  if (!ctx) {
    throw new Error("useTxTracker must be used inside TxTrackerProvider.");
  }
  return ctx;
}
