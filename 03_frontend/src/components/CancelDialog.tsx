"use client";

import React, { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { formatAda } from "@/lib/format";
import type { SerializedVaultRecord } from "@/lib/types";

export interface CancelDialogProps {
  vault: SerializedVaultRecord | null;
  onClose: () => void;
  onConfirm: (vault: SerializedVaultRecord) => void;
  isSubmitting: boolean;
}

/**
 * Native modal <dialog> reserved for destructive Cancel (permanent burn of 100 + 222 NFTs).
 * Follows Modern Web Guidance: no role="dialog"/aria-modal duplication, autofocus on safe action,
 * native Esc support, and returnValue cleanup on close.
 */
export function CancelDialog({
  vault,
  onClose,
  onConfirm,
  isSubmitting,
}: CancelDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (vault && !dialog.open) {
      dialog.showModal();
      keepBtnRef.current?.focus();
    } else if (!vault && dialog.open) {
      dialog.close();
    }
  }, [vault]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      const value = dialog.returnValue;
      dialog.returnValue = "";
      if (value === "confirm" && vault) {
        onConfirm(vault);
        return;
      }
      onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, [vault, onClose, onConfirm]);

  return (
    <dialog
      ref={dialogRef}
      className="sv-dialog"
      aria-labelledby="cancel-vault-dialog-title"
    >
      {vault ? (
        <form method="dialog" style={{ margin: 0 }}>
          <div className="sv-dialog-body">
            <Stack direction="horizontal" align="center" gap={2}>
              <AlertTriangle
                size={20}
                strokeWidth={1.75}
                style={{ color: "var(--color-text-error)", flexShrink: 0 }}
                aria-hidden="true"
              />
              <h2 id="cancel-vault-dialog-title" className="sv-dialog-title">
                Xác nhận hủy gói Member #{vault.state.memberIndex}
              </h2>
            </Stack>

            <Text type="body" color="secondary">
              Thao tác này không thể hoàn tác. Hợp đồng thông minh sẽ đốt vĩnh
              viễn cặp NFT CIP-68 và hoàn toàn bộ ADA còn nằm trong Vault về ví
              của bạn (không truy thu các chu kỳ quá hạn, chưa trừ phí mạng lưới
              Cardano).
            </Text>

            {vault.tier === "Silver" || vault.tier === "Gold" ? (
              <div className="sv-dialog-warning" role="note">
                <strong>Mất vĩnh viễn ưu đãi hạng {vault.tier}:</strong> Nếu
                đăng ký lại sau này, gói mới sẽ bắt đầu lại từ{" "}
                <strong>Bronze (0%)</strong>.
              </div>
            ) : null}

            <div className="sv-ledger">
              <div className="sv-ledger-row">
                <span className="sv-ledger-label">Reference NFT bị đốt (100)</span>
                <span className="sv-ledger-value mono-data">
                  #{vault.state.memberIndex} (khóa trong Vault)
                </span>
              </div>
              <div className="sv-ledger-row">
                <span className="sv-ledger-label">User NFT bị đốt (222)</span>
                <span className="sv-ledger-value mono-data">
                  #{vault.state.memberIndex} (trong ví bạn)
                </span>
              </div>
              <div className="sv-ledger-row">
                <span className="sv-ledger-label">Chu kỳ đã đóng</span>
                <span className="sv-ledger-value">
                  {vault.state.paidCycles} ({vault.tier})
                </span>
              </div>
              <div className="sv-ledger-row sv-ledger-total">
                <span>Số ADA hoàn lại từ Vault (chưa trừ phí mạng)</span>
                <span className="sv-ledger-value">
                  ~{formatAda(vault.balanceLovelace)} tADA
                </span>
              </div>
            </div>
          </div>

          <div className="sv-dialog-footer">
            <Button
              ref={keepBtnRef}
              type="submit"
              value="cancel"
              label="Giữ lại gói"
              variant="secondary"
              size="md"
            />
            <Button
              type="submit"
              value="confirm"
              label="Xác nhận đốt NFT & Hủy gói"
              variant="destructive"
              size="md"
              isDisabled={isSubmitting}
              isLoading={isSubmitting}
            />
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
