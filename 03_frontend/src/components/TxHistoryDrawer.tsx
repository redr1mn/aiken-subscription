"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Clock, ExternalLink, History, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Drawer, DrawerHeader } from "@astryxdesign/core/Drawer";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import {
  cardanoscanTxUrl,
  formatShortTimestamp,
  formatTxAmountDelta,
  getTxActionLabel,
  shortenTxHash,
} from "@/lib/format";
import type { TxTrackerItem } from "@/lib/types";
import { CopyButton } from "./CopyButton";

export interface TxHistoryDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  items: TxTrackerItem[];
  isScopedToWallet: boolean;
  recheckingIds: Set<string>;
  onRecheck: (id: string) => void;
  onClearHistory: () => void;
  renderPhaseBadge: (item: TxTrackerItem) => React.ReactNode;
}

type HistoryFilter = "all" | "subscribe" | "topup" | "collect" | "cancel";

function isInFlight(item: TxTrackerItem): boolean {
  return (
    item.phase === "building" ||
    item.phase === "signing" ||
    item.phase === "submitting" ||
    item.phase === "confirming" ||
    item.phase === "refreshing"
  );
}

export function TxHistoryDrawer({
  isOpen,
  onOpenChange,
  items,
  isScopedToWallet,
  recheckingIds,
  onRecheck,
  onClearHistory,
  renderPhaseBadge,
}: TxHistoryDrawerProps) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmingClear(false);
    }
  }, [isOpen]);

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "collect") {
      return items.filter(
        (item) => item.kind === "single_charge" || item.kind === "batch_charge",
      );
    }
    return items.filter((item) => item.kind === filter);
  }, [items, filter]);

  const clearableCount = useMemo(
    () => items.filter((item) => !isInFlight(item)).length,
    [items],
  );

  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      side="end"
      width={520}
      purpose="info"
      label="Lịch sử giao dịch"
    >
      <Layout
        defaultHasDividers
        header={
          <DrawerHeader
            title={`Lịch sử giao dịch (${items.length})`}
            subtitle={
              isScopedToWallet
                ? "Giao dịch của ví đang kết nối (mới nhất trước)"
                : "Tất cả giao dịch đã lưu trên trình duyệt này"
            }
            onOpenChange={onOpenChange}
          />
        }
        content={
          <LayoutContent label="Danh sách lịch sử giao dịch">
            <Stack gap={3}>
              <SegmentedControl
                value={filter}
                onChange={(val) => setFilter(val as HistoryFilter)}
                label="Lọc lịch sử giao dịch"
                size="sm"
                layout="fill"
              >
                <SegmentedControlItem value="all" label="Tất cả" />
                <SegmentedControlItem value="subscribe" label="Đăng ký" />
                <SegmentedControlItem value="topup" label="Nạp" />
                <SegmentedControlItem value="collect" label="Thu phí" />
                <SegmentedControlItem value="cancel" label="Hủy" />
              </SegmentedControl>

              {filteredItems.length === 0 ? (
                <div className="sv-history-empty">
                  <EmptyState
                    isCompact
                    icon={
                      <History
                        size={24}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    }
                    title={
                      items.length === 0
                        ? "Chưa có giao dịch nào được lưu"
                        : "Không có giao dịch khớp bộ lọc"
                    }
                    description={
                      items.length === 0
                        ? "Các giao dịch đăng ký, nạp thêm, nạp hộ, thu phí, Batch Collect và hủy gói sẽ tự động lưu tại trình duyệt này."
                        : "Chọn bộ lọc Tất cả để xem toàn bộ lịch sử đã lưu."
                    }
                  />
                </div>
              ) : (
                <ul
                  className="sv-history-list"
                  aria-label="Các giao dịch đã lưu"
                >
                  {filteredItems.map((item) => {
                    const actionLabel = getTxActionLabel(
                      item.kind,
                      item.isThirdParty,
                    );
                    const amountText = formatTxAmountDelta(
                      item.amountLovelace,
                      item.amountSign,
                    );
                    const targetText = item.memberDisplay ?? item.label;

                    return (
                      <li key={item.id} className="sv-history-item">
                        <div className="sv-history-item-top">
                          <div className="sv-history-item-title">
                            <span className="sv-history-action">
                              {actionLabel}
                            </span>
                            <span className="sv-tx-sep" aria-hidden="true">
                              ·
                            </span>
                            <span className="tabular">{targetText}</span>
                          </div>
                          {amountText ? (
                            <span className="sv-history-amount tabular">
                              {amountText}
                            </span>
                          ) : null}
                        </div>

                        <div className="sv-history-item-meta">
                          <div className="sv-history-item-status">
                            {renderPhaseBadge(item)}
                            <span className="sv-history-time tabular">
                              <Clock
                                size={12}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>
                                {formatShortTimestamp(item.startedAtMs)}
                              </span>
                            </span>
                          </div>

                          {item.txHash ? (
                            <div className="sv-history-tx-actions">
                              {item.phase === "timeout" ? (
                                <Button
                                  label={
                                    recheckingIds.has(item.id)
                                      ? "Đang kiểm tra..."
                                      : "Kiểm tra lại"
                                  }
                                  variant="ghost"
                                  size="sm"
                                  isLoading={recheckingIds.has(item.id)}
                                  icon={
                                    <RefreshCw
                                      size={12}
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  }
                                  onClick={() => onRecheck(item.id)}
                                />
                              ) : null}
                              <a
                                className="sv-link sv-history-explorer"
                                href={cardanoscanTxUrl(item.txHash)}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <span className="mono-data">
                                  {shortenTxHash(item.txHash)}
                                </span>
                                <ExternalLink
                                  size={12}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </a>
                              <CopyButton value={item.txHash} label="TxHash" />
                            </div>
                          ) : null}
                        </div>

                        {item.error ? (
                          <details className="sv-tech-details sv-raw-details sv-history-error-details">
                            <summary>{item.error.title}</summary>
                            <div className="sv-tech-details-body">
                              <p>{item.error.message}</p>
                              <p>
                                <strong>Cách xử lý:</strong>{" "}
                                {item.error.recovery}
                              </p>
                              {item.error.raw ? (
                                <pre>{item.error.raw}</pre>
                              ) : null}
                            </div>
                          </details>
                        ) : (item.phase === "error" ||
                            item.phase === "timeout") &&
                          item.detail ? (
                          <Text type="supporting" color="secondary">
                            {item.detail}
                          </Text>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Stack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <div className="sv-history-footer">
              <Text type="supporting" color="secondary">
                {confirmingClear
                  ? `Xóa ${clearableCount} giao dịch đã lưu trên trình duyệt này? Không ảnh hưởng dữ liệu on-chain.`
                  : "Chỉ dọn danh sách lưu trên trình duyệt, không ảnh hưởng dữ liệu on-chain."}
              </Text>
              {confirmingClear ? (
                <div className="sv-history-confirm-row">
                  <Button
                    label="Hủy"
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmingClear(false)}
                  />
                  <Button
                    label={`Xác nhận xóa (${clearableCount})`}
                    variant="destructive"
                    size="sm"
                    icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => {
                      onClearHistory();
                      setConfirmingClear(false);
                    }}
                  />
                </div>
              ) : (
                <Button
                  label="Xóa lịch sử cục bộ"
                  variant="ghost"
                  size="sm"
                  className="sv-btn-danger-outline"
                  icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                  isDisabled={clearableCount === 0}
                  onClick={() => setConfirmingClear(true)}
                />
              )}
            </div>
          </LayoutFooter>
        }
      />
    </Drawer>
  );
}
