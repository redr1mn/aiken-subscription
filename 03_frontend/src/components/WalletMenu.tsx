"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useWallet } from "@/hooks/use-wallet";
import { formatAda, shortenAddress } from "@/lib/format";

export function WalletMenu() {
  const {
    installedWallets,
    wallet,
    address,
    wrongNetwork,
    lovelace,
    collateral,
    connecting,
    walletError,
    connect,
    disconnect,
    refreshWallet,
    clearWalletError,
  } = useWallet();

  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="sv-wallet-anchor" ref={anchorRef}>
      {address && wallet ? (
        <Button
          label={shortenAddress(address, 8, 6)}
          variant={wrongNetwork ? "destructive" : "secondary"}
          size="md"
          icon={<Wallet size={15} strokeWidth={1.75} aria-hidden="true" />}
          endContent={
            <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
          }
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <span className="mono-data">{shortenAddress(address, 8, 6)}</span>
        </Button>
      ) : (
        <Button
          label="Kết nối ví CIP-30"
          variant="primary"
          size="md"
          isLoading={connecting}
          icon={<Wallet size={15} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        />
      )}

      {open ? (
        <div
          className="sv-wallet-panel"
          role="region"
          aria-label="Quản lý ví CIP-30"
        >
          {address && wallet ? (
            <Stack gap={2}>
              <Stack direction="horizontal" justify="between" align="center">
                <Text type="label">{wallet.name}</Text>
                <Badge
                  variant={wrongNetwork ? "error" : "success"}
                  label={wrongNetwork ? "Sai mạng" : "Preprod"}
                />
              </Stack>

              <div className="mono-data" style={{ wordBreak: "break-all" }}>
                {address}
              </div>

              <div className="sv-ledger" style={{ paddingBlock: "0.5rem" }}>
                <div className="sv-ledger-row">
                  <span className="sv-ledger-label">Số dư khả dụng</span>
                  <span className="sv-ledger-value">
                    {formatAda(lovelace)} tADA
                  </span>
                </div>
                <div className="sv-ledger-row">
                  <span className="sv-ledger-label">Collateral</span>
                  <span className="sv-ledger-value">
                    {collateral ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          color: "var(--color-text-success)",
                        }}
                      >
                        <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                        Sẵn sàng
                      </span>
                    ) : (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          color: "var(--color-text-warning)",
                        }}
                      >
                        <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
                        Chưa thiết lập
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <Stack direction="horizontal" gap={2} justify="between">
                <Button
                  label="Làm mới ví"
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => void refreshWallet()}
                />
                <Button
                  label="Ngắt kết nối"
                  variant="ghost"
                  size="sm"
                  icon={<LogOut size={13} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => {
                    disconnect();
                    setOpen(false);
                  }}
                />
              </Stack>
            </Stack>
          ) : (
            <Stack gap={2}>
              <Text type="label">Chọn ví Cardano Preprod</Text>
              {installedWallets.length === 0 ? (
                <Text type="supporting" color="secondary">
                  Không phát hiện tiện ích ví CIP-30 (Eternl, Lace, Nami, Flint)
                  trong trình duyệt này. Cài tiện ích ví và chuyển sang mạng
                  Preprod Testnet để ký giao dịch thật.
                </Text>
              ) : (
                <Stack gap={1.5}>
                  {installedWallets.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className="sv-wallet-item"
                      disabled={connecting}
                      onClick={() => {
                        void connect(w.id).then(() => setOpen(false));
                      }}
                    >
                      <span>{w.name}</span>
                      <Text type="supporting" color="secondary">
                        v{w.version}
                      </Text>
                    </button>
                  ))}
                </Stack>
              )}

              {walletError ? (
                <Stack gap={1}>
                  <Text
                    type="supporting"
                    style={{ color: "var(--color-text-error)" }}
                  >
                    {walletError}
                  </Text>
                  <Button
                    label="Đóng thông báo lỗi"
                    variant="ghost"
                    size="sm"
                    onClick={clearWalletError}
                  />
                </Stack>
              ) : null}
            </Stack>
          )}
        </div>
      ) : null}
    </div>
  );
}
