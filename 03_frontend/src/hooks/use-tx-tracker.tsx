"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useWallet } from "@/hooks/use-wallet";
import type {
  FriendlyErrorPayload,
  TxActionType,
  TxAmountSign,
  TxBuildRequest,
  TxBuildResponse,
  TxStatusResponse,
  TxTrackerItem,
} from "@/lib/types";

const POLL_INTERVAL_MS = 4_000;
const MAX_POLL_ATTEMPTS = 24; // ~96 seconds before safe unlock + manual refresh suggestion
const MAX_CONSECUTIVE_STATUS_ERRORS = 3;
const TX_HISTORY_STORAGE_KEY = "sv.txHistory.v1";
const MAX_HISTORY_ITEMS = 100;

function isInFlightPhase(phase: TxTrackerItem["phase"]): boolean {
  return (
    phase === "building" ||
    phase === "signing" ||
    phase === "submitting" ||
    phase === "confirming" ||
    phase === "refreshing"
  );
}

function isValidStoredItem(value: unknown): value is TxTrackerItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.kind === "string" &&
    typeof item.label === "string" &&
    typeof item.phase === "string" &&
    typeof item.startedAtMs === "number" &&
    typeof item.updatedAtMs === "number"
  );
}

export interface RunTxOptions {
  kind: TxActionType;
  label: string;
  lockVaultKeys?: string[];
  lockOracle?: boolean;
  isThirdParty?: boolean;
  memberIndex?: number;
  memberDisplay?: string;
  amountLovelace?: string;
  amountSign?: TxAmountSign;
  buildPayload: TxBuildRequest;
  signTx: (unsignedTxHex: string) => Promise<string>;
  onConfirmed?: () => Promise<void> | void;
}

export interface TxTrackerContextValue {
  items: TxTrackerItem[];
  lockedVaultKeys: Set<string>;
  oracleLocked: boolean;
  recheckingIds: Set<string>;
  announcement: string;
  runTransaction: (options: RunTxOptions) => Promise<boolean>;
  recheckTxStatus: (id: string) => Promise<boolean>;
  clearHistory: (targetWalletKey?: string | null) => void;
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
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed")
  ) {
    return {
      title: "Mất kết nối tới máy chủ ứng dụng",
      message:
        "Không thể gửi yêu cầu dựng hoặc gửi giao dịch do lỗi kết nối mạng.",
      recovery:
        "Kiểm tra kết nối internet hoặc máy chủ Next.js rồi thử lại (nút đã tự mở khóa).",
      raw,
    };
  }
  if (
    lower.includes("insufficient") ||
    lower.includes("utxo balance insufficient") ||
    lower.includes("not enough ada")
  ) {
    return {
      title: "Số dư ví không đủ",
      message:
        "Ví không có đủ tADA khả dụng để thanh toán khoản này kèm phí mạng và min-UTxO.",
      recovery:
        "Giảm số tiền nạp hoặc nhận thêm tADA từ Cardano Preprod Faucet rồi thử lại.",
      raw,
    };
  }
  if (
    lower.includes("badinputsutxo") ||
    lower.includes("utxo not found") ||
    lower.includes("stale")
  ) {
    return {
      title: "UTxO đã thay đổi trên chuỗi",
      message:
        "Trạng thái Vault hoặc ví vừa được cập nhật bởi giao dịch khác.",
      recovery:
        "Nhấn Làm mới để đồng bộ UTxO mới nhất trước khi thực hiện lại.",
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
  const { walletKey } = useWallet();
  const [items, setItems] = useState<TxTrackerItem[]>([]);
  const [recheckingIds, setRecheckingIds] = useState<Set<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");
  const itemsRef = useRef<TxTrackerItem[]>([]);
  itemsRef.current = items;
  const activeVaultLocksRef = useRef<Set<string>>(new Set());
  const activeOracleLockRef = useRef(false);
  const hasHydratedRef = useRef(false);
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

  // Hydration-safe load from localStorage and reconcile any previously in-flight items
  useEffect(() => {
    let cancelled = false;
    const toRecheck: Array<{ id: string; txHash: string }> = [];

    try {
      const raw = window.localStorage.getItem(TX_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const sanitized: TxTrackerItem[] = [];
          for (const entry of parsed.slice(0, MAX_HISTORY_ITEMS)) {
            if (!isValidStoredItem(entry)) continue;
            const normalized: TxTrackerItem = {
              ...entry,
              lockVaultKeys: Array.isArray(entry.lockVaultKeys)
                ? entry.lockVaultKeys
                : [],
              lockOracle: Boolean(entry.lockOracle),
            };
            if (isInFlightPhase(normalized.phase)) {
              if (
                (normalized.phase === "confirming" ||
                  normalized.phase === "submitting") &&
                normalized.txHash
              ) {
                sanitized.push({
                  ...normalized,
                  phase: "timeout",
                  detail:
                    "Trang đã tải lại trong lúc chờ xác nhận. Kiểm tra nhanh 1 lần chưa thấy block — hãy bấm Kiểm tra lại hoặc mở Cardanoscan.",
                });
                toRecheck.push({ id: normalized.id, txHash: normalized.txHash });
              } else {
                sanitized.push({
                  ...normalized,
                  phase: "error",
                  detail: "Phiên trước đã tải lại trước khi gửi giao dịch.",
                });
              }
            } else {
              sanitized.push(normalized);
            }
          }
          if (!cancelled) {
            setItems(sanitized);
          }
        }
      }
    } catch {
      // Ignore corrupted localStorage entries or restricted storage contexts
    } finally {
      hasHydratedRef.current = true;
    }

    // One-shot silent status check for transactions that had a txHash across reload
    for (const { id, txHash } of toRecheck) {
      void (async () => {
        try {
          const res = await fetch(
            `/api/tx/status?txHash=${encodeURIComponent(txHash)}`,
            { cache: "no-store" },
          );
          if (!res.ok || cancelled) return;
          const status = (await res.json()) as TxStatusResponse;
          if (status.confirmed && !cancelled) {
            updateItem(id, {
              phase: "confirmed",
              txHash,
              detail: "Đã xác nhận trên Preprod.",
            });
          }
        } catch {
          // Leave as timeout so user can inspect on Cardanoscan
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [updateItem]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    try {
      if (items.length === 0) {
        window.localStorage.removeItem(TX_HISTORY_STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          TX_HISTORY_STORAGE_KEY,
          JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)),
        );
      }
    } catch {
      // Ignore quota or storage-blocked errors
    }
  }, [items]);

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
        isThirdParty: options.isThirdParty,
        memberIndex: options.memberIndex,
        memberDisplay: options.memberDisplay,
        amountLovelace: options.amountLovelace,
        amountSign: options.amountSign,
        walletKey: walletKey ?? undefined,
      };
      setItems((prev) => [newItem, ...prev.slice(0, MAX_HISTORY_ITEMS - 1)]);
      setAnnouncement(`${options.label}: đang dựng giao dịch.`);

      let currentStepIndex = 0;

      try {
        // 1. Build unsigned tx on server (re-fetches live UTxOs)
        currentStepIndex = 0;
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
            failedStepIndex: currentStepIndex,
            detail: errPayload.title,
            error: errPayload,
          });
          setAnnouncement(`${options.label} thất bại: ${errPayload.title}.`);
          releaseLocks(vaultKeys, lockOracle);
          return false;
        }

        // Keep label/memberIndex synced with actual on-chain index assigned during build
        const builtMemberIndex =
          typeof buildJson.summary?.memberIndex === "number"
            ? buildJson.summary.memberIndex
            : undefined;
        if (options.kind === "subscribe" && builtMemberIndex !== undefined) {
          updateItem(id, {
            memberIndex: builtMemberIndex,
            memberDisplay: `Member #${builtMemberIndex}`,
            label: `Đăng ký Member #${builtMemberIndex}`,
          });
        }

        // 2. Request CIP-30 wallet signature
        currentStepIndex = 1;
        updateItem(id, {
          phase: "signing",
          detail: "Đang chờ bạn xác nhận ký trên ví CIP-30...",
        });
        setAnnouncement(`${options.label}: chờ xác nhận ký trên ví.`);
        const signedTxHex = await options.signTx(buildJson.txHex);

        // 3. Submit signed tx to Preprod via server proxy
        currentStepIndex = 2;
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
            failedStepIndex: currentStepIndex,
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
        let consecutiveStatusErrors = 0;
        let lastStatusError: FriendlyErrorPayload | null = null;

        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
          await wait(POLL_INTERVAL_MS);
          try {
            const statusRes = await fetch(
              `/api/tx/status?txHash=${encodeURIComponent(txHash)}`,
              { cache: "no-store" },
            );

            if (!statusRes.ok) {
              consecutiveStatusErrors += 1;
              let errPayload: FriendlyErrorPayload = {
                title: `Không kiểm tra được trạng thái (HTTP ${statusRes.status})`,
                message:
                  "Máy chủ Blockfrost trả về lỗi khi kiểm tra xác nhận giao dịch trên Preprod.",
                recovery:
                  "Mở liên kết Cardanoscan Preprod để kiểm tra trực tiếp trước khi gửi lại giao dịch.",
                raw: `HTTP ${statusRes.status} from /api/tx/status`,
              };
              try {
                const errJson = (await statusRes.json()) as {
                  error?: FriendlyErrorPayload;
                };
                if (errJson?.error) {
                  errPayload = errJson.error;
                }
              } catch {
                // Keep HTTP fallback payload when response body is not JSON
              }
              lastStatusError = errPayload;

              const isAuthError =
                statusRes.status === 401 ||
                statusRes.status === 403 ||
                errPayload.title.toLowerCase().includes("xác thực");

              if (
                isAuthError ||
                consecutiveStatusErrors >= MAX_CONSECUTIVE_STATUS_ERRORS
              ) {
                releaseLocks(vaultKeys, lockOracle);
                updateItem(id, {
                  phase: "timeout",
                  txHash,
                  detail: `${errPayload.title}. Đã mở khóa tạm thời — hãy kiểm tra Cardanoscan trước khi gửi tiếp.`,
                  error: errPayload,
                });
                setAnnouncement(
                  `${options.label}: gián đoạn kiểm tra trạng thái (${errPayload.title}). Vui lòng kiểm tra Cardanoscan.`,
                );
                return false;
              }

              updateItem(id, {
                phase: "confirming",
                txHash,
                detail: `Tạm gián đoạn kiểm tra Blockfrost (${errPayload.title}). Đang tự thử lại (${consecutiveStatusErrors}/${MAX_CONSECUTIVE_STATUS_ERRORS})...`,
              });
              continue;
            }

            consecutiveStatusErrors = 0;
            lastStatusError = null;

            const status = (await statusRes.json()) as TxStatusResponse;
            if (status.confirmed) {
              updateItem(id, {
                phase: "refreshing",
                txHash,
                detail:
                  "Đã xác nhận trên Preprod — đang cập nhật số dư mới và mở khóa thao tác...",
              });
              setAnnouncement(
                `${options.label}: đã xác nhận trên Preprod, đang cập nhật số dư mới.`,
              );

              let refreshOk = true;
              if (options.onConfirmed) {
                try {
                  await options.onConfirmed();
                } catch {
                  refreshOk = false;
                }
              }

              releaseLocks(vaultKeys, lockOracle);
              updateItem(id, {
                phase: "confirmed",
                txHash,
                detail: refreshOk
                  ? "Đã xác nhận trên Preprod. Đã mở khóa và cập nhật số dư mới."
                  : "Đã xác nhận trên Preprod và mở khóa. Nhấn Làm mới nếu số dư chưa cập nhật.",
              });
              setAnnouncement(
                refreshOk
                  ? `${options.label}: đã xác nhận trên Preprod và cập nhật số dư mới.`
                  : `${options.label}: đã xác nhận trên Preprod. Nhấn Làm mới để đồng bộ số dư.`,
              );
              return true;
            }
          } catch (pollErr) {
            consecutiveStatusErrors += 1;
            const rawPoll =
              pollErr instanceof Error ? pollErr.message : String(pollErr);
            lastStatusError = {
              title: "Mất kết nối khi kiểm tra trạng thái",
              message:
                "Không thể kết nối tới máy chủ để kiểm tra giao dịch trên Preprod.",
              recovery:
                "Kiểm tra mạng và mở Cardanoscan để xem txHash trước khi gửi giao dịch mới.",
              raw: rawPoll,
            };
            if (consecutiveStatusErrors >= MAX_CONSECUTIVE_STATUS_ERRORS) {
              releaseLocks(vaultKeys, lockOracle);
              updateItem(id, {
                phase: "timeout",
                txHash,
                detail:
                  "Mất kết nối khi kiểm tra trạng thái. Hãy kiểm tra Cardanoscan trước khi gửi lại.",
                error: lastStatusError,
              });
              setAnnouncement(
                `${options.label}: mất kết nối khi kiểm tra xác nhận, hãy kiểm tra Cardanoscan.`,
              );
              return false;
            }
            updateItem(id, {
              phase: "confirming",
              txHash,
              detail: `Tạm mất kết nối khi kiểm tra trạng thái. Đang tự thử lại (${consecutiveStatusErrors}/${MAX_CONSECUTIVE_STATUS_ERRORS})...`,
            });
          }
        }

        // Safe timeout release so cards never stay permanently locked
        releaseLocks(vaultKeys, lockOracle);
        updateItem(id, {
          phase: "timeout",
          txHash,
          detail:
            "Chờ xác nhận quá 96 giây. Nút thao tác đã tự mở khóa — hãy kiểm tra Cardanoscan và làm mới danh sách.",
          ...(lastStatusError ? { error: lastStatusError } : {}),
        });
        setAnnouncement(
          `${options.label}: quá thời gian chờ xác nhận, đã tự mở khóa nút thao tác.`,
        );
        return false;
      } catch (err) {
        const errPayload = normalizeClientError(err);
        updateItem(id, {
          phase: "error",
          failedStepIndex: currentStepIndex,
          detail: errPayload.title,
          error: errPayload,
        });
        setAnnouncement(`${options.label} lỗi: ${errPayload.title}.`);
        releaseLocks(vaultKeys, lockOracle);
        return false;
      }
    },
    [acquireLocks, releaseLocks, updateItem, walletKey],
  );

  const recheckTxStatus = useCallback(
    async (id: string): Promise<boolean> => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target?.txHash) return false;
      const txHash = target.txHash;

      setRecheckingIds((prev) => new Set(prev).add(id));
      try {
        const res = await fetch(
          `/api/tx/status?txHash=${encodeURIComponent(txHash)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          let errPayload: FriendlyErrorPayload = {
            title: `Không kiểm tra được trạng thái (HTTP ${res.status})`,
            message: "Máy chủ Blockfrost tạm thời trả về lỗi.",
            recovery:
              "Mở Cardanoscan Preprod để kiểm tra trực tiếp hoặc thử lại sau vài giây.",
            raw: `HTTP ${res.status} from /api/tx/status`,
          };
          try {
            const json = (await res.json()) as { error?: FriendlyErrorPayload };
            if (json?.error) errPayload = json.error;
          } catch {
            // Keep HTTP fallback
          }
          updateItem(id, {
            detail: `${errPayload.title}. Thử lại hoặc kiểm tra trên Cardanoscan.`,
            error: errPayload,
          });
          setAnnouncement(`${target.label}: ${errPayload.title}.`);
          return false;
        }
        const status = (await res.json()) as TxStatusResponse;
        if (status.confirmed) {
          updateItem(id, {
            phase: "confirmed",
            txHash,
            error: undefined,
            detail: "Đã xác nhận trên Preprod. Nhấn Làm mới nếu số dư chưa cập nhật.",
          });
          setAnnouncement(`${target.label}: đã xác nhận trên Preprod.`);
          return true;
        }
        updateItem(id, {
          detail:
            "Giao dịch vẫn chưa xuất hiện trong block Preprod. Có thể đang chờ mempool — thử kiểm tra lại sau ít giây hoặc xem Cardanoscan.",
        });
        setAnnouncement(`${target.label}: vẫn chưa xác nhận trên Preprod.`);
        return false;
      } catch {
        updateItem(id, {
          detail:
            "Không thể kết nối máy chủ khi kiểm tra lại trạng thái. Thử lại sau hoặc xem Cardanoscan.",
        });
        return false;
      } finally {
        setRecheckingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [updateItem],
  );

  const clearHistory = useCallback((targetWalletKey?: string | null) => {
    setItems((prev) =>
      prev.filter((item) => {
        if (isInFlightPhase(item.phase)) return true;
        if (targetWalletKey) {
          return item.walletKey !== targetWalletKey;
        }
        return false;
      }),
    );
    setAnnouncement("Đã xóa lịch sử giao dịch cục bộ trên trình duyệt.");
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
      recheckingIds,
      announcement,
      runTransaction,
      recheckTxStatus,
      clearHistory,
    }),
    [
      items,
      lockedVaultKeys,
      oracleLocked,
      recheckingIds,
      announcement,
      runTransaction,
      recheckTxStatus,
      clearHistory,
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
