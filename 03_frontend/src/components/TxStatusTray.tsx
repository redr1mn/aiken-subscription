"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Loader2,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Stack } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Text } from "@astryxdesign/core/Text";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import {
  cardanoscanTxUrl,
  formatElapsed,
  formatTxAmountDelta,
  getTxActionLabel,
  shortenTxHash,
} from "@/lib/format";
import type { TxTrackerItem } from "@/lib/types";
import { TxHistoryDrawer } from "./TxHistoryDrawer";

const STEP_LABELS = [
  "Dựng Tx",
  "Ký ví CIP-30",
  "Chờ Preprod",
  "Đã xác nhận",
] as const;

function getActiveStepIndex(item: TxTrackerItem): number {
  switch (item.phase) {
    case "building":
      return 0;
    case "signing":
      return 1;
    case "submitting":
    case "confirming":
    case "timeout":
      return 2;
    case "error":
      return item.failedStepIndex ?? 0;
    case "confirmed":
      return 3;
  }
}

function renderPhaseBadge(item: TxTrackerItem) {
  switch (item.phase) {
    case "building":
    case "signing":
    case "submitting":
    case "confirming":
      return (
        <Badge
          variant="info"
          label={
            item.phase === "confirming" ? "Đang chờ xác nhận" : "Đang xử lý"
          }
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

function TxProgressStepper({ item }: { item: TxTrackerItem }) {
  const activeStep = getActiveStepIndex(item);

  return (
    <Stepper
      activeStep={activeStep}
      orientation="horizontal"
      indicatorPosition="on-track"
      density="compact"
      label="Tiến trình giao dịch"
      horizontalOptions={{
        minimumStepWidth: 80,
        collapsedVariant: "withLabel",
      }}
    >
      {STEP_LABELS.map((label, idx) => {
        const isCompleted = idx < activeStep;
        const isFailedStep = item.phase === "error" && idx === activeStep;
        const isTimedOutStep = item.phase === "timeout" && idx === 2;

        return (
          <Step
            key={label}
            step={idx}
            label={label}
            status={
              isFailedStep
                ? "error"
                : isTimedOutStep
                  ? "warning"
                  : isCompleted
                    ? "success"
                    : undefined
            }
            indicator={
              isFailedStep ? (
                <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
              ) : isTimedOutStep ? (
                <Clock size={16} strokeWidth={2} aria-hidden="true" />
              ) : undefined
            }
          />
        );
      })}
    </Stepper>
  );
}

export function TxStatusTray({ nowMs }: { nowMs: number }) {
  const { items, announcement, clearHistory } = useTxTracker();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const latestItem = items[0] ?? null;
  const isConfirmed = latestItem?.phase === "confirmed";
  const isInFlight =
    latestItem !== null &&
    (latestItem.phase === "building" ||
      latestItem.phase === "signing" ||
      latestItem.phase === "submitting" ||
      latestItem.phase === "confirming");

  const actionLabel = latestItem
    ? getTxActionLabel(latestItem.kind, latestItem.isThirdParty)
    : "";
  const amountText = latestItem
    ? formatTxAmountDelta(latestItem.amountLovelace, latestItem.amountSign)
    : null;
  const targetText = latestItem
    ? latestItem.memberDisplay ?? latestItem.label
    : "";
  const elapsed = latestItem
    ? formatElapsed(
        latestItem.startedAtMs,
        isInFlight ? nowMs : latestItem.updatedAtMs,
      )
    : "";

  return (
    <>
      {/* Pre-populated live region for screen reader announcements */}
      <p className="sr-only">Trạng thái giao dịch Cardano Preprod</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <section
        className="sv-tx-bar"
        role="region"
        aria-label="Trạng thái giao dịch mới nhất"
      >
        <div className="sv-tx-bar-row">
          <div className="sv-tx-bar-left">
            {!latestItem ? (
              <>
                <Activity
                  size={15}
                  strokeWidth={1.75}
                  className="sv-tx-idle-icon"
                  aria-hidden="true"
                />
                <Text type="supporting" color="secondary">
                  Chưa có giao dịch nào trong phiên này
                </Text>
              </>
            ) : (
              <>
                {renderPhaseBadge(latestItem)}
                <span className="sv-tx-summary-action">{actionLabel}</span>
                <span className="sv-tx-sep" aria-hidden="true">
                  ·
                </span>
                <span className="sv-tx-summary-target tabular">
                  {targetText}
                </span>
                {amountText ? (
                  <>
                    <span className="sv-tx-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="sv-tx-summary-amount tabular">
                      {amountText}
                    </span>
                  </>
                ) : null}
                {!isConfirmed ? (
                  <>
                    <span className="sv-tx-sep" aria-hidden="true">
                      ·
                    </span>
                    <Text type="supporting" color="secondary" hasTabularNumbers>
                      {elapsed}
                    </Text>
                  </>
                ) : null}
                {latestItem.txHash ? (
                  <>
                    <span className="sv-tx-sep" aria-hidden="true">
                      ·
                    </span>
                    <a
                      className="sv-link sv-tx-explorer-link"
                      href={cardanoscanTxUrl(latestItem.txHash)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className="mono-data">
                        {shortenTxHash(latestItem.txHash)}
                      </span>
                      <ExternalLink
                        size={13}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </a>
                  </>
                ) : null}
              </>
            )}
          </div>

          <div className="sv-tx-bar-right">
            <Button
              label={`Lịch sử giao dịch (${items.length})`}
              variant="secondary"
              size="sm"
              icon={<History size={14} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => setIsHistoryOpen(true)}
            />
          </div>
        </div>

        {latestItem && !isConfirmed ? (
          <div className="sv-tx-bar-expanded">
            <TxProgressStepper item={latestItem} />

            {latestItem.error ? (
              <Stack gap={1}>
                <Text type="body">{latestItem.error.message}</Text>
                <Text type="supporting" color="secondary">
                  Cách xử lý: {latestItem.error.recovery}
                </Text>
                <details className="sv-raw-details">
                  <summary>Chi tiết kỹ thuật</summary>
                  <pre>{latestItem.error.raw}</pre>
                </details>
              </Stack>
            ) : latestItem.detail ? (
              <Text type="supporting" color="secondary">
                {latestItem.detail}
              </Text>
            ) : null}
          </div>
        ) : null}
      </section>

      <TxHistoryDrawer
        isOpen={isHistoryOpen}
        onOpenChange={setIsHistoryOpen}
        items={items}
        onClearHistory={clearHistory}
        renderPhaseBadge={renderPhaseBadge}
      />
    </>
  );
}
