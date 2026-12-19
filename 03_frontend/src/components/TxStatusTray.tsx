"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Stack } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Text } from "@astryxdesign/core/Text";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import { useWallet } from "@/hooks/use-wallet";
import {
  cardanoscanTxUrl,
  formatElapsed,
  formatTxAmountDelta,
  getTxActionLabel,
  shortenTxHash,
} from "@/lib/format";
import type { TxTrackerItem } from "@/lib/types";
import { CopyButton } from "./CopyButton";
import { TxHistoryDrawer } from "./TxHistoryDrawer";

const STEP_LABELS = [
  "Dựng Tx",
  "Ký ví CIP-30",
  "Chờ Preprod",
  "Đã xác nhận",
] as const;

function isInFlightPhase(phase: TxTrackerItem["phase"]): boolean {
  return (
    phase === "building" ||
    phase === "signing" ||
    phase === "submitting" ||
    phase === "confirming" ||
    phase === "refreshing"
  );
}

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
    case "refreshing":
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
    case "refreshing":
      return (
        <Badge
          variant="info"
          label={
            item.phase === "refreshing"
              ? "Đang cập nhật..."
              : item.phase === "confirming"
                ? "Đang chờ xác nhận"
                : "Đang xử lý"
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
  const { walletKey } = useWallet();
  const { items, recheckingIds, announcement, recheckTxStatus, clearHistory } =
    useTxTracker();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const visibleHistoryItems = useMemo(
    () => (walletKey ? items.filter((item) => item.walletKey === walletKey) : items),
    [items, walletKey],
  );

  const inFlightItems = useMemo(
    () => items.filter((item) => isInFlightPhase(item.phase)),
    [items],
  );

  const activeInFlightItem = inFlightItems[0] ?? null;
  const secondaryInFlightItems = inFlightItems.slice(1);

  const displayItem = activeInFlightItem ?? visibleHistoryItems[0] ?? null;
  const isOtherWalletInFlight = Boolean(
    activeInFlightItem &&
      walletKey &&
      activeInFlightItem.walletKey &&
      activeInFlightItem.walletKey !== walletKey,
  );

  const isConfirmed = displayItem?.phase === "confirmed";
  const isInFlight =
    displayItem !== null && isInFlightPhase(displayItem.phase);
  const isRecheckingDisplay = displayItem
    ? recheckingIds.has(displayItem.id)
    : false;

  const actionLabel = displayItem
    ? getTxActionLabel(displayItem.kind, displayItem.isThirdParty)
    : "";
  const amountText = displayItem
    ? formatTxAmountDelta(displayItem.amountLovelace, displayItem.amountSign)
    : null;
  const targetText = displayItem
    ? displayItem.memberDisplay ?? displayItem.label
    : "";
  const elapsed = displayItem
    ? formatElapsed(
        displayItem.startedAtMs,
        isInFlight ? nowMs : displayItem.updatedAtMs,
      )
    : "";

  const shouldShowBar =
    Boolean(walletKey) || Boolean(activeInFlightItem) || items.length > 0;

  return (
    <>
      {/* Pre-populated live region for screen reader announcements */}
      <p className="sr-only">Trạng thái giao dịch Cardano Preprod</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {shouldShowBar ? (
        <section
          className="sv-tx-bar"
          role="region"
          aria-label="Trạng thái giao dịch mới nhất"
        >
          <div className="sv-tx-bar-row">
            <div className="sv-tx-bar-left">
              {!displayItem ? (
                <>
                  <Activity
                    size={15}
                    strokeWidth={1.75}
                    className="sv-tx-idle-icon"
                    aria-hidden="true"
                  />
                  <Text type="supporting" color="secondary">
                    Chưa có giao dịch nào cho ví này trên trình duyệt
                  </Text>
                </>
              ) : (
                <>
                  {renderPhaseBadge(displayItem)}
                  {isOtherWalletInFlight ? (
                    <Badge variant="neutral" label="Ví khác" />
                  ) : null}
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
                  {displayItem.txHash ? (
                    <>
                      <span className="sv-tx-sep" aria-hidden="true">
                        ·
                      </span>
                      <a
                        className="sv-link sv-tx-explorer-link"
                        href={cardanoscanTxUrl(displayItem.txHash)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span className="mono-data">
                          {shortenTxHash(displayItem.txHash)}
                        </span>
                        <ExternalLink
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </a>
                      <CopyButton value={displayItem.txHash} label="TxHash" />
                    </>
                  ) : null}
                </>
              )}
            </div>

            <div className="sv-tx-bar-right">
              {displayItem?.phase === "timeout" && displayItem.txHash ? (
                <Button
                  label={isRecheckingDisplay ? "Đang kiểm tra..." : "Kiểm tra lại"}
                  variant="ghost"
                  size="sm"
                  isLoading={isRecheckingDisplay}
                  icon={
                    <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
                  }
                  onClick={() => void recheckTxStatus(displayItem.id)}
                />
              ) : null}
              <Button
                label={`Lịch sử giao dịch (${visibleHistoryItems.length})`}
                variant="secondary"
                size="sm"
                icon={<History size={14} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => setIsHistoryOpen(true)}
              />
            </div>
          </div>

          {displayItem && !isConfirmed ? (
            <div className="sv-tx-bar-expanded">
              <TxProgressStepper item={displayItem} />

              {displayItem.error ? (
                <Stack gap={1}>
                  <Text type="body">{displayItem.error.message}</Text>
                  <Text type="supporting" color="secondary">
                    Cách xử lý: {displayItem.error.recovery}
                  </Text>
                  <details className="sv-tech-details sv-raw-details">
                    <summary>Chi tiết kỹ thuật</summary>
                    <pre>{displayItem.error.raw}</pre>
                  </details>
                </Stack>
              ) : displayItem.detail ? (
                <Text type="supporting" color="secondary">
                  {displayItem.detail}
                </Text>
              ) : null}
            </div>
          ) : displayItem && isConfirmed && displayItem.detail ? (
            <div className="sv-tx-bar-confirmed">
              <Text type="supporting" color="secondary">
                {displayItem.detail}
              </Text>
            </div>
          ) : null}

          {secondaryInFlightItems.length > 0 ? (
            <div
              className="sv-tx-parallel-list"
              aria-label={`${secondaryInFlightItems.length} giao dịch khác đang xử lý`}
            >
              <Text type="supporting" color="secondary">
                Đang chạy song song ({secondaryInFlightItems.length} giao dịch
                khác):
              </Text>
              {secondaryInFlightItems.map((tx) => {
                const txAction = getTxActionLabel(tx.kind, tx.isThirdParty);
                const txAmount = formatTxAmountDelta(
                  tx.amountLovelace,
                  tx.amountSign,
                );
                const txTarget = tx.memberDisplay ?? tx.label;
                const txElapsed = formatElapsed(tx.startedAtMs, nowMs);
                return (
                  <div key={tx.id} className="sv-tx-parallel-row">
                    {renderPhaseBadge(tx)}
                    <span className="sv-tx-summary-action">{txAction}</span>
                    <span className="sv-tx-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="sv-tx-summary-target tabular">
                      {txTarget}
                    </span>
                    {txAmount ? (
                      <>
                        <span className="sv-tx-sep" aria-hidden="true">
                          ·
                        </span>
                        <span className="sv-tx-summary-amount tabular">
                          {txAmount}
                        </span>
                      </>
                    ) : null}
                    <span className="sv-tx-sep" aria-hidden="true">
                      ·
                    </span>
                    <Text type="supporting" color="secondary" hasTabularNumbers>
                      {txElapsed}
                    </Text>
                    {tx.txHash ? (
                      <>
                        <span className="sv-tx-sep" aria-hidden="true">
                          ·
                        </span>
                        <a
                          className="sv-link sv-tx-explorer-link"
                          href={cardanoscanTxUrl(tx.txHash)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span className="mono-data">
                            {shortenTxHash(tx.txHash)}
                          </span>
                          <ExternalLink
                            size={12}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </a>
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      <TxHistoryDrawer
        isOpen={isHistoryOpen}
        onOpenChange={setIsHistoryOpen}
        items={visibleHistoryItems}
        isScopedToWallet={Boolean(walletKey)}
        recheckingIds={recheckingIds}
        onRecheck={(id) => void recheckTxStatus(id)}
        onClearHistory={() => clearHistory(walletKey)}
        renderPhaseBadge={renderPhaseBadge}
      />
    </>
  );
}
