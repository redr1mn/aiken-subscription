"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  X,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import {
  cardanoscanTxUrl,
  formatElapsed,
  shortenTxHash,
} from "@/lib/format";
import type { TxLifecyclePhase, TxTrackerItem } from "@/lib/types";

const STEP_LABELS = [
  "Dựng Tx",
  "Ký ví CIP-30",
  "Chờ Preprod",
  "Đã xác nhận",
] as const;

function stepState(
  phase: TxLifecyclePhase,
  stepIndex: number,
): "pending" | "active" | "done" | "error" {
  const rankMap: Record<TxLifecyclePhase, number> = {
    building: 0,
    signing: 1,
    submitting: 2,
    confirming: 2,
    confirmed: 4,
    error: -1,
    timeout: 2,
  };
  const rank = rankMap[phase];
  if (phase === "confirmed") return "done";
  if (phase === "error") {
    return stepIndex === 0 ? "error" : "pending";
  }
  if (stepIndex < rank) return "done";
  if (stepIndex === rank) return "active";
  return "pending";
}

function phaseBadge(item: TxTrackerItem) {
  switch (item.phase) {
    case "building":
    case "signing":
    case "submitting":
    case "confirming":
      return (
        <Badge
          variant="info"
          label={item.phase === "confirming" ? "Đang chờ xác nhận" : "Đang xử lý"}
          icon={
            <Loader2
              size={12}
              strokeWidth={2}
              className="sv-spin"
              aria-hidden="true"
            />
          }
        />
      );
    case "confirmed":
      return (
        <Badge
          variant="success"
          label="Đã xác nhận"
          icon={<CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />}
        />
      );
    case "timeout":
      return (
        <Badge
          variant="warning"
          label="Quá thời gian chờ"
          icon={<Clock size={12} strokeWidth={2} aria-hidden="true" />}
        />
      );
    case "error":
      return (
        <Badge
          variant="error"
          label="Không thành công"
          icon={<AlertCircle size={12} strokeWidth={2} aria-hidden="true" />}
        />
      );
  }
}

export function TxStatusTray({ nowMs }: { nowMs: number }) {
  const { items, announcement, dismissItem, clearCompleted } = useTxTracker();

  const hasDismissable = items.some(
    (item) =>
      item.phase === "confirmed" ||
      item.phase === "error" ||
      item.phase === "timeout",
  );

  return (
    <>
      {/* Pre-populated live region for screen reader announcements */}
      <p className="sr-only">Trạng thái giao dịch Cardano Preprod</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {items.length > 0 ? (
        <section
          className="sv-tx-tray"
          role="region"
          aria-label="Theo dõi giao dịch Preprod"
        >
          {hasDismissable && items.length > 1 ? (
            <Stack direction="horizontal" justify="end">
              <Button
                label="Xóa các mục đã hoàn tất"
                variant="ghost"
                size="sm"
                onClick={clearCompleted}
              />
            </Stack>
          ) : null}

          {items.map((item) => {
            const isInFlight =
              item.phase === "building" ||
              item.phase === "signing" ||
              item.phase === "submitting" ||
              item.phase === "confirming";

            return (
              <article key={item.id} className="sv-tx-card">
                <Stack
                  direction="horizontal"
                  justify="between"
                  align="center"
                  wrap="wrap"
                  gap={2}
                >
                  <Stack direction="horizontal" align="center" gap={2} wrap="wrap">
                    <Text type="label">{item.label}</Text>
                    {phaseBadge(item)}
                    <Text type="supporting" color="secondary" hasTabularNumbers>
                      {formatElapsed(item.startedAtMs, item.phase === "confirmed" || item.phase === "error" || item.phase === "timeout" ? item.updatedAtMs : nowMs)}
                    </Text>
                  </Stack>

                  <Stack direction="horizontal" align="center" gap={2}>
                    {item.txHash ? (
                      <a
                        className="sv-link"
                        href={cardanoscanTxUrl(item.txHash)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: "0.8125rem" }}
                      >
                        <span className="mono-data">
                          {shortenTxHash(item.txHash)}
                        </span>
                        <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    ) : null}
                    {!isInFlight ? (
                      <Button
                        label="Đóng thông báo giao dịch"
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        icon={<X size={14} strokeWidth={1.75} aria-hidden="true" />}
                        onClick={() => dismissItem(item.id)}
                      />
                    ) : null}
                  </Stack>
                </Stack>

                <div className="sv-tx-steps" aria-label="Tiến trình giao dịch">
                  {STEP_LABELS.map((label, idx) => (
                    <div
                      key={label}
                      className="sv-tx-step"
                      data-state={stepState(item.phase, idx)}
                    >
                      <span className="sv-tx-dot" aria-hidden="true" />
                      <span>{label}</span>
                    </div>
                  ))}
                </div>

                {item.error ? (
                  <Stack gap={1}>
                    <Text type="body">{item.error.message}</Text>
                    <Text type="supporting" color="secondary">
                      Cách xử lý: {item.error.recovery}
                    </Text>
                    <details className="sv-raw-details">
                      <summary>Chi tiết kỹ thuật</summary>
                      <pre>{item.error.raw}</pre>
                    </details>
                  </Stack>
                ) : item.detail ? (
                  <Text type="supporting" color="secondary">
                    {item.detail}
                  </Text>
                ) : null}
              </article>
            );
          })}
        </section>
      ) : null}
    </>
  );
}
