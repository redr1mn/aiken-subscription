"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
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

function positionFallbackPanel(
  trigger: HTMLElement | null,
  panel: HTMLElement | null,
) {
  if (!trigger || !panel) return;
  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const maxWidth = Math.min(320, window.innerWidth - 32);
  const right = Math.min(
    Math.max(margin, Math.round(window.innerWidth - rect.right)),
    Math.max(margin, Math.round(window.innerWidth - maxWidth - margin)),
  );
  const estimatedHeight = panel.offsetHeight || 220;
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const top =
    spaceBelow >= estimatedHeight || rect.top < spaceBelow
      ? Math.max(margin, Math.round(rect.bottom + margin))
      : Math.max(margin, Math.round(rect.top - estimatedHeight - margin));

  panel.dataset.anchorFallback = "true";
  panel.style.setProperty("--sv-popover-top", `${top}px`);
  panel.style.setProperty("--sv-popover-right", `${right}px`);
}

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

  const popoverId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const [supportsPopover, setSupportsPopover] = useState(true);
  const [fallbackOpen, setFallbackOpen] = useState(false);

  useEffect(() => {
    setSupportsPopover(Object.hasOwn(HTMLElement.prototype, "popover"));
  }, []);

  const closePanel = useCallback(
    (restoreFocus = false) => {
      const panel = panelRef.current;
      if (supportsPopover && panel && typeof panel.hidePopover === "function") {
        if (panel.matches(":popover-open")) {
          panel.hidePopover();
        }
      } else {
        setFallbackOpen(false);
      }
      if (restoreFocus) {
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    },
    [supportsPopover],
  );

  // Sync non-anchor-positioning browsers (e.g. Firefox) when native popover opens
  useEffect(() => {
    const panel = panelRef.current;
    if (!supportsPopover || !panel) return;

    const usesNativeAnchor =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area", "block-end");

    if (usesNativeAnchor) return;

    let open = false;
    const syncPosition = () => {
      if (open) {
        positionFallbackPanel(triggerRef.current, panel);
      }
    };
    const handleBeforeToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent;
      if (toggleEvent.newState === "open") {
        positionFallbackPanel(triggerRef.current, panel);
      }
    };
    const handleToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent;
      open = toggleEvent.newState === "open";
      if (open) {
        positionFallbackPanel(triggerRef.current, panel);
        window.addEventListener("resize", syncPosition);
        window.addEventListener("scroll", syncPosition, { passive: true });
      } else {
        window.removeEventListener("resize", syncPosition);
        window.removeEventListener("scroll", syncPosition);
      }
    };

    panel.addEventListener("beforetoggle", handleBeforeToggle);
    panel.addEventListener("toggle", handleToggle);
    return () => {
      panel.removeEventListener("beforetoggle", handleBeforeToggle);
      panel.removeEventListener("toggle", handleToggle);
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", syncPosition);
    };
  }, [supportsPopover]);

  // Legacy light-dismiss + Esc only for browsers lacking native Popover API
  useEffect(() => {
    if (supportsPopover || !fallbackOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setFallbackOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFallbackOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [supportsPopover, fallbackOpen]);

  const legacyTriggerProps = supportsPopover
    ? {}
    : {
        "aria-expanded": fallbackOpen,
        onClick: () => setFallbackOpen((v) => !v),
      };

  return (
    <div className="sv-wallet-anchor" ref={anchorRef}>
      {address && wallet ? (
        <Button
          ref={triggerRef}
          label={shortenAddress(address, 8, 6)}
          variant={wrongNetwork ? "destructive" : "secondary"}
          size="md"
          icon={<Wallet size={15} strokeWidth={1.75} aria-hidden="true" />}
          endContent={
            <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
          }
          {...(supportsPopover
            ? ({ popoverTarget: popoverId } as Record<string, string>)
            : {})}
          {...legacyTriggerProps}
        >
          <span className="mono-data">{shortenAddress(address, 8, 6)}</span>
        </Button>
      ) : (
        <Button
          ref={triggerRef}
          label="Kết nối ví CIP-30"
          variant="primary"
          size="md"
          isLoading={connecting}
          icon={<Wallet size={15} strokeWidth={1.75} aria-hidden="true" />}
          {...(supportsPopover
            ? ({ popoverTarget: popoverId } as Record<string, string>)
            : {})}
          {...legacyTriggerProps}
        />
      )}

      <div
        ref={panelRef}
        id={popoverId}
        popover="auto"
        data-fallback-open={!supportsPopover && fallbackOpen ? "true" : undefined}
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
                  closePanel(true);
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
                      void connect(w.id).then(() => closePanel(true));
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
    </div>
  );
}
