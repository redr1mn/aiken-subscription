"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronUp,
  Clock,
  CreditCard,
  Flame,
  Hash,
  Lock,
  Plus,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { InfoTip } from "@astryxdesign/core/InfoTip";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import { useWallet } from "@/hooks/use-wallet";
import {
  computeVaultDisplayAmounts,
  estimateCoveredCycles,
  evaluateVaultStatusAt,
  formatAda,
  formatAdaCeil,
  formatCountdown,
  formatCycleDuration,
  getStatusLabel,
  getTierLabel,
  getTierProgress,
  parseAdaInput,
  shortenTxHash,
} from "@/lib/format";
import type { ChainStateResponse, SerializedVaultRecord } from "@/lib/types";
import { CancelDialog } from "./CancelDialog";
import { CopyButton } from "./CopyButton";

export interface SubscriberPortalProps {
  chain: ChainStateResponse;
  nowMs: number;
  onRefresh: () => Promise<void>;
}

const DEPOSIT_PRESETS = ["15", "25", "35"] as const;
const TOPUP_PRESETS = ["10", "20", "30"] as const;

function statusBadgeVariant(status: "active" | "due_collectible" | "due_insufficient") {
  if (status === "active") return "success";
  if (status === "due_collectible") return "warning";
  return "error";
}

function tierBadgeVariant(tier: "Bronze" | "Silver" | "Gold") {
  if (tier === "Gold") return "yellow";
  if (tier === "Silver") return "neutral";
  return "orange";
}

export function SubscriberPortal({
  chain,
  nowMs,
  onRefresh,
}: SubscriberPortalProps) {
  const {
    address,
    wrongNetwork,
    lovelace,
    utxos,
    collateral,
    heldUnits,
    signTx,
    refreshWallet,
  } = useWallet();
  const { lockedVaultKeys, oracleLocked, runTransaction } = useTxTracker();

  const isLive = chain.mode === "live";
  const baseFeeLovelace = BigInt(chain.deployment.baseFeeLovelace);
  const silverFeeLovelace = (baseFeeLovelace * 90n) / 100n;
  const goldFeeLovelace = (baseFeeLovelace * 80n) / 100n;
  const cycleDurationLabel = formatCycleDuration(chain.deployment.cycleDurationMs);
  const minSubscribeDeposit = BigInt(chain.oracle.nextMinUtxoLovelace);
  const walletLovelace = BigInt(lovelace || "0");

  // Subscribe form state
  const [depositInput, setDepositInput] = useState("25");
  const [depositTouched, setDepositTouched] = useState(false);
  const depositParsed = parseAdaInput(depositInput);
  const parsedDeposit = depositParsed.value;
  const depositBelowMin =
    parsedDeposit !== null && parsedDeposit < minSubscribeDeposit;
  const depositValid = parsedDeposit !== null && !depositBelowMin;
  const subscribeDisplay = computeVaultDisplayAmounts(
    parsedDeposit ?? 0n,
    minSubscribeDeposit,
    true,
  );
  const minSubscribeCeilCents = (minSubscribeDeposit + 9_999n) / 10_000n;
  const subscribeSpendableLovelace =
    parsedDeposit !== null && parsedDeposit > minSubscribeCeilCents * 10_000n
      ? parsedDeposit - minSubscribeCeilCents * 10_000n
      : 0n;
  const subscribeCoveredCycles = depositValid
    ? estimateCoveredCycles(subscribeSpendableLovelace, 2, baseFeeLovelace)
    : 0;
  const totalOutOfPocket =
    parsedDeposit !== null ? baseFeeLovelace + parsedDeposit : 0n;
  const subscribeInsufficientWallet =
    Boolean(address) &&
    depositValid &&
    totalOutOfPocket > walletLovelace;
  const subscribeInputError = depositParsed.error
    ? depositParsed.error
    : depositTouched && !depositInput.trim()
      ? "Nhập số tADA nạp trước vào Vault (ví dụ: 25)."
      : depositBelowMin
        ? `Cần tối thiểu ${formatAdaCeil(minSubscribeDeposit)} tADA để đáp ứng min-UTxO của Vault.`
        : subscribeInsufficientWallet
          ? `Số dư ví không đủ (${formatAda(walletLovelace)} tADA). Cần ${formatAdaCeil(totalOutOfPocket)} tADA (chưa gồm phí mạng).`
          : null;

  // Demo inspection toggle so learners can preview membership cards before connecting a funded wallet
  const [showDemoCards, setShowDemoCards] = useState(chain.mode === "demo");

  // Inline TopUp per card state
  const [expandedTopUpKey, setExpandedTopUpKey] = useState<string | null>(null);
  const [topUpAmounts, setTopUpAmounts] = useState<Record<string, string>>({});
  const [topUpTouched, setTopUpTouched] = useState<Record<string, boolean>>({});
  const subscribeInputRef = useRef<HTMLInputElement>(null);
  const topUpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!expandedTopUpKey) return;
    requestAnimationFrame(() => topUpInputRef.current?.focus());
  }, [expandedTopUpKey]);

  // Lookup Vault by Member #N for "TopUp hộ"
  const [lookupInput, setLookupInput] = useState("");
  const [lookupTopUpAmount, setLookupTopUpAmount] = useState("10");
  const [lookupTouched, setLookupTouched] = useState(false);
  const [lookupAmountTouched, setLookupAmountTouched] = useState(false);

  // Destructive Cancel dialog target
  const [cancelTarget, setCancelTarget] = useState<SerializedVaultRecord | null>(
    null,
  );

  const canSignLive = isLive && Boolean(address) && !wrongNetwork && Boolean(collateral);

  const myVaults = useMemo(() => {
    const matched = chain.vaults.filter((v) => heldUnits.has(v.userUnit));
    if (!isLive && matched.length === 0 && showDemoCards) {
      return chain.vaults.slice(0, 2);
    }
    return matched;
  }, [chain.vaults, heldUnits, isLive, showDemoCards]);

  const lookupClean = lookupInput.trim().replace(/^#/, "");
  const lookupFormatInvalid =
    lookupClean.length > 0 && !/^\d+$/.test(lookupClean);

  const lookedUpVault = useMemo(() => {
    if (!lookupClean || !/^\d+$/.test(lookupClean)) return null;
    const idx = Number(lookupClean);
    return chain.vaults.find((v) => v.state.memberIndex === idx) ?? null;
  }, [chain.vaults, lookupClean]);

  const lookupAmountParsed = parseAdaInput(lookupTopUpAmount);
  const parsedLookupTopUp = lookupAmountParsed.value;
  const lookupInsufficientWallet =
    Boolean(address) &&
    parsedLookupTopUp !== null &&
    parsedLookupTopUp > walletLovelace;
  const vaultRangeHint = useMemo(() => {
    if (chain.vaults.length === 0) return null;
    const indices = chain.vaults.map((v) => v.state.memberIndex);
    const minIdx = Math.min(...indices);
    const maxIdx = Math.max(...indices);
    return minIdx === maxIdx
      ? `Hiện có Member #${minIdx}.`
      : `Hiện có Member #${minIdx}–#${maxIdx}.`;
  }, [chain.vaults]);

  const lookupMemberError =
    lookupFormatInvalid
      ? "Mã hội viên phải là số nguyên dương (ví dụ: 4)."
      : lookupClean.length > 0 && Number(lookupClean) < 1
        ? "Mã hội viên phải bắt đầu từ #1 trở lên."
        : lookupClean.length > 0 && !lookedUpVault
          ? `Không tìm thấy Member #${lookupClean} trên chuỗi.${vaultRangeHint ? ` ${vaultRangeHint}` : ""}`
          : lookupTouched && lookupClean.length === 0
            ? "Nhập mã hội viên cần nạp hộ (ví dụ: 4)."
            : null;
  const lookupAmountError = lookupAmountParsed.error
    ? lookupAmountParsed.error
    : lookupAmountTouched && !lookupTopUpAmount.trim()
      ? "Nhập số tADA cần nạp hộ (ví dụ: 10)."
      : lookupInsufficientWallet
        ? `Số dư ví không đủ (${formatAda(walletLovelace)} tADA) để nạp hộ số tiền này.`
        : null;
  const isLookedUpLocked = lookedUpVault
    ? lockedVaultKeys.has(lookedUpVault.utxoKey.toLowerCase())
    : false;

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    setDepositTouched(true);
    if (
      !canSignLive ||
      !address ||
      !collateral ||
      !depositValid ||
      !parsedDeposit ||
      subscribeInsufficientWallet
    ) {
      return;
    }
    await runTransaction({
      kind: "subscribe",
      label: `Đăng ký Member #${chain.oracle.nextIndex}`,
      lockOracle: true,
      memberIndex: chain.oracle.nextIndex,
      memberDisplay: `Member #${chain.oracle.nextIndex}`,
      amountLovelace: totalOutOfPocket.toString(),
      amountSign: "neutral",
      buildPayload: {
        action: "subscribe",
        subscriberAddress: address,
        depositLovelace: parsedDeposit.toString(),
        utxos,
        collateral,
      },
      signTx,
      onConfirmed: async () => {
        await Promise.all([onRefresh(), refreshWallet()]);
      },
    });
  }

  async function handleTopUp(
    vault: SerializedVaultRecord,
    rawAmount: string,
    isThirdParty = false,
  ) {
    if (!isThirdParty) {
      setTopUpTouched((prev) => ({ ...prev, [vault.utxoKey]: true }));
    }
    const parsed = parseAdaInput(rawAmount);
    const addLovelace = parsed.value;
    if (
      !canSignLive ||
      !address ||
      !collateral ||
      !addLovelace ||
      addLovelace > walletLovelace
    ) {
      return;
    }

    const ok = await runTransaction({
      kind: "topup",
      label: isThirdParty
        ? `Nạp hộ +${formatAda(addLovelace)} tADA cho Member #${vault.state.memberIndex}`
        : `Nạp +${formatAda(addLovelace)} tADA cho Member #${vault.state.memberIndex}`,
      lockVaultKeys: [vault.utxoKey],
      isThirdParty,
      memberIndex: vault.state.memberIndex,
      memberDisplay: `Member #${vault.state.memberIndex}`,
      amountLovelace: addLovelace.toString(),
      amountSign: "+",
      buildPayload: {
        action: "topup",
        utxoKey: vault.utxoKey,
        payerAddress: address,
        addLovelace: addLovelace.toString(),
        utxos,
        collateral,
      },
      signTx,
      onConfirmed: async () => {
        await Promise.all([onRefresh(), refreshWallet()]);
      },
    });
    if (ok && expandedTopUpKey === vault.utxoKey) {
      setExpandedTopUpKey(null);
    }
  }

  async function handleConfirmCancel(vault: SerializedVaultRecord) {
    setCancelTarget(null);
    if (!canSignLive || !address || !collateral) return;

    await runTransaction({
      kind: "cancel",
      label: `Hủy gói Member #${vault.state.memberIndex}`,
      lockVaultKeys: [vault.utxoKey],
      memberIndex: vault.state.memberIndex,
      memberDisplay: `Member #${vault.state.memberIndex}`,
      amountLovelace: vault.balanceLovelace,
      amountSign: "refund",
      buildPayload: {
        action: "cancel",
        utxoKey: vault.utxoKey,
        subscriberAddress: address,
        utxos,
        collateral,
      },
      signTx,
      onConfirmed: async () => {
        await Promise.all([onRefresh(), refreshWallet()]);
      },
    });
  }

  const walletBlockReason = !isLive
    ? "Đang ở chế độ xem trước — cần kết nối mạng Preprod trực tiếp để ký giao dịch."
    : !address
      ? null
      : wrongNetwork
        ? "Ví đang sai mạng — chuyển ví CIP-30 sang Preprod Testnet."
        : !collateral
          ? "Ví chưa có Collateral hợp lệ (>= 5 tADA)."
          : null;

  const subscribeBlockReason = walletBlockReason
    ? walletBlockReason
    : !address
      ? "Kết nối ví CIP-30 ở góc trên để đăng ký."
      : oracleLocked
        ? "Đang có giao dịch đăng ký khác chờ xác nhận."
        : null;

  const topUpBaseBlockReason = walletBlockReason
    ? walletBlockReason
    : !address
      ? "Kết nối ví CIP-30 ở góc trên để nạp tiền."
      : null;

  const lookupBaseBlockReason = walletBlockReason
    ? walletBlockReason
    : !address
      ? "Kết nối ví CIP-30 ở góc trên để nạp hộ."
      : null;

  const subscribeButtonLabel = oracleLocked
    ? "Đang xử lý giao dịch đăng ký..."
    : parsedDeposit !== null && depositValid
      ? `Đăng ký Member #${chain.oracle.nextIndex} · ${formatAda(totalOutOfPocket)} tADA`
      : `Đăng ký Member #${chain.oracle.nextIndex}`;

  const subscribeCard = (
    <Card padding={4}>
      <form onSubmit={(e) => void handleSubscribe(e)} noValidate>
        <Stack gap={3}>
          <Stack gap={1}>
            <h2 className="sv-section-title">Đăng ký gói thuê bao</h2>
            <p className="sv-section-desc">
              Nạp trước ngân sách để tự động gia hạn mỗi{" "}
              <strong>{cycleDurationLabel}</strong>. Mã hội viên kế tiếp:{" "}
              <strong className="tabular">Member #{chain.oracle.nextIndex}</strong>.
            </p>
          </Stack>

          <Stack gap={1.5}>
            <TextInput
              ref={subscribeInputRef}
              label="Số tADA nạp trước vào Vault"
              value={depositInput}
              onChange={setDepositInput}
              onBlur={() => setDepositTouched(true)}
              placeholder="Ví dụ: 25"
              inputMode="decimal"
              isDisabled={oracleLocked}
              status={
                subscribeInputError
                  ? {
                      type: "error",
                      message: subscribeInputError,
                    }
                  : undefined
              }
            />
            {depositParsed.usedCommaDecimal && parsedDeposit !== null && !depositParsed.error ? (
              <p className="sv-field-hint tabular">
                Đang hiểu dấu phẩy là phần thập phân:{" "}
                <strong>{formatAda(parsedDeposit, 6).replace(/\.?0+$/, "")} tADA</strong>
                . Khuyến nghị dùng dấu chấm (.) cho lần sau.
              </p>
            ) : null}
            <div className="sv-chip-row" aria-label="Mức nạp nhanh">
              {DEPOSIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="sv-chip"
                  aria-pressed={depositInput.trim() === preset}
                  disabled={oracleLocked}
                  onClick={() => {
                    setDepositInput(preset);
                    setDepositTouched(true);
                  }}
                >
                  {preset} tADA
                </button>
              ))}
            </div>
          </Stack>

          <div className="sv-ledger" aria-label="Chi tiết chi phí đăng ký">
            <div className="sv-ledger-row">
              <span className="sv-ledger-label">Phí chu kỳ 1 (trả ngay Provider)</span>
              <span className="sv-ledger-value">
                {formatAda(baseFeeLovelace)} tADA
              </span>
            </div>
            <div className="sv-ledger-row">
              <span className="sv-ledger-label">Tiền cọc gửi vào Vault</span>
              <span className="sv-ledger-value">
                {parsedDeposit !== null
                  ? `${subscribeDisplay.totalFormatted} tADA`
                  : "—"}
              </span>
            </div>
            <div className="sv-ledger-row">
              <span className="sv-ledger-label sv-inline-label">
                <span>Trong đó min-UTxO giữ trong Vault</span>
                <InfoTip
                  size="sm"
                  className="sv-infotip-btn"
                  label="Giải thích min-UTxO"
                  content="Khoản ADA tối thiểu bắt buộc để duy trì UTxO chứa Reference NFT (100) trên Cardano; con số này thay đổi nhẹ theo kích thước datum và sẽ được hoàn lại khi hủy gói."
                />
              </span>
              <span className="sv-ledger-value">
                ~{subscribeDisplay.minUtxoFormatted} tADA
              </span>
            </div>
            <div className="sv-ledger-row">
              <span className="sv-ledger-label">
                Khả dụng cho các chu kỳ tiếp theo
                {depositValid ? ` (đủ ~${subscribeCoveredCycles} kỳ)` : ""}
              </span>
              <span className="sv-ledger-value">
                {parsedDeposit !== null
                  ? `${subscribeDisplay.availableFormatted} tADA`
                  : "—"}
              </span>
            </div>
            <div className="sv-ledger-row sv-ledger-total">
              <span>Tổng chi ban đầu (chưa gồm phí mạng)</span>
              <span className="sv-ledger-value">
                {parsedDeposit !== null
                  ? `${formatAda(totalOutOfPocket)} tADA`
                  : "—"}
              </span>
            </div>
          </div>

          {depositValid && subscribeCoveredCycles === 0 ? (
            <p className="sv-field-hint tabular">
              Lưu ý: Phần khả dụng ({subscribeDisplay.availableFormatted} tADA)
              chưa đủ trả chu kỳ gia hạn thứ 2 ({formatAda(baseFeeLovelace)}{" "}
              tADA). Bạn vẫn có thể nạp thêm sau.
            </p>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            width="100%"
            label={subscribeButtonLabel}
            icon={
              oracleLocked ? (
                <Lock size={15} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
              )
            }
            isDisabled={
              !canSignLive ||
              !depositValid ||
              subscribeInsufficientWallet ||
              oracleLocked
            }
            isLoading={oracleLocked}
          />

          {subscribeBlockReason ? (
            <Text type="supporting" color="secondary">
              {subscribeBlockReason}
            </Text>
          ) : null}

          <details className="sv-tech-details">
            <summary>Quy tắc gói, Hạng hội viên & Ví Preprod</summary>
            <div className="sv-tech-details-body">
              <p>
                <strong>Chu kỳ thanh toán:</strong> {cycleDurationLabel} mỗi kỳ.
                Chu kỳ 1 được trả ngay khi đăng ký; các kỳ sau được trừ từ phần
                số dư khả dụng (không đụng vào min-UTxO).
              </p>
              <table className="sv-rules-table">
                <thead>
                  <tr>
                    <th>Hạng</th>
                    <th>Kỳ thanh toán</th>
                    <th>Giảm giá</th>
                    <th className="num">Phí / kỳ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Bronze</td>
                    <td>Kỳ 1 – 2</td>
                    <td>0%</td>
                    <td className="num">{formatAda(baseFeeLovelace)} tADA</td>
                  </tr>
                  <tr>
                    <td>Silver</td>
                    <td>Kỳ 3 – 5</td>
                    <td>-10%</td>
                    <td className="num">{formatAda(silverFeeLovelace)} tADA</td>
                  </tr>
                  <tr>
                    <td>Gold</td>
                    <td>Từ kỳ 6+</td>
                    <td>-20%</td>
                    <td className="num">{formatAda(goldFeeLovelace)} tADA</td>
                  </tr>
                </tbody>
              </table>
              <p>
                <strong>Thu trễ:</strong> Hệ thống chỉ thu đúng 1 chu kỳ tại lúc
                xác nhận (không truy thu kỳ bỏ lỡ) và dời hạn kế tiếp thành thời
                điểm thu + {cycleDurationLabel}.
              </p>
              <p>
                <strong>Cần ví Preprod:</strong> Đảm bảo ví có Collateral (&gt;= 5
                tADA thuần ADA). Chưa có tADA thử nghiệm? Lấy miễn phí tại{" "}
                <a
                  className="sv-link"
                  href="https://docs.cardano.org/cardano-testnets/tools/faucet/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Cardano Preprod Faucet
                </a>
                .
              </p>
            </div>
          </details>

          <details className="sv-tech-details">
            <summary>Chi tiết kỹ thuật</summary>
            <div className="sv-tech-details-body">
              <p>
                Mỗi lượt đăng ký phát hành cặp NFT động theo chuẩn{" "}
                <strong>CIP-68</strong>: <strong>Reference NFT (100)</strong>{" "}
                được khóa cùng inline datum trong Vault để lưu hạng và lịch thu
                phí; <strong>User NFT (222)</strong> được gửi về ví của bạn để
                chứng minh quyền sở hữu.
              </p>
            </div>
          </details>
        </Stack>
      </form>
    </Card>
  );

  const myCardsSection = (
    <Stack gap={3}>
      <div className="sv-section-header">
        <div>
          <h2 className="sv-section-title">Thẻ hội viên của tôi</h2>
          <p className="sv-section-desc">
            Theo dõi số dư, hạng ưu đãi và thời gian đến hạn của các gói thuộc
            ví đang{" "}
            <span className="sv-inline-tail">
              kết nối.
              <InfoTip
                size="sm"
                className="sv-infotip-btn"
                label="Chi tiết kỹ thuật CIP-68"
                content="Hệ thống đối chiếu User NFT (222) trong ví với Reference NFT (100) đang khóa trong Vault theo chuẩn CIP-68 để xác định chủ thẻ."
              />
            </span>
          </p>
        </div>
        {!isLive ? (
          <Button
            label={showDemoCards ? "Ẩn thẻ minh họa" : "Xem thẻ minh họa"}
            variant="secondary"
            size="sm"
            onClick={() => setShowDemoCards((v) => !v)}
          />
        ) : null}
      </div>

      {!isLive && showDemoCards && myVaults.length > 0 ? (
        <Banner
          status="info"
          title="Đang xem thẻ minh họa"
          description="Các nút nạp tiền và hủy gói sẽ tự bật khi kết nối ví trên mạng Preprod trực tiếp."
          collapsible={false}
        />
      ) : null}

      {myVaults.length === 0 ? (
        <Card padding={5}>
          <EmptyState
            icon={
              <CreditCard
                size={28}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            }
            title={
              address
                ? "Ví hiện chưa có thẻ hội viên nào"
                : "Chưa kết nối ví CIP-30"
            }
            description={
              address
                ? "Đăng ký gói thuê bao mới để nhận thẻ hội viên và tích lũy ưu đãi theo chu kỳ."
                : "Kết nối ví Preprod để tự động ghép cặp và quản lý các gói thuê bao của bạn."
            }
            actions={
              <Button
                label="Đi tới đăng ký gói"
                variant="secondary"
                size="sm"
                onClick={() => {
                  subscribeInputRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  });
                  requestAnimationFrame(() =>
                    subscribeInputRef.current?.focus({ preventScroll: true }),
                  );
                }}
              />
            }
          />
        </Card>
      ) : (
        <div className="sv-membership-list">
          {myVaults.map((vault) => {
            const live = evaluateVaultStatusAt(vault, nowMs);
            const progress = getTierProgress(vault.state.paidCycles);
            const isLocked = lockedVaultKeys.has(vault.utxoKey.toLowerCase());
            const isTopUpOpen = expandedTopUpKey === vault.utxoKey;
            const currentTopUpInput = topUpAmounts[vault.utxoKey] ?? "10";
            const topUpParsed = parseAdaInput(currentTopUpInput);
            const parsedTopUp = topUpParsed.value;
            const topUpInsufficientWallet =
              Boolean(address) &&
              parsedTopUp !== null &&
              parsedTopUp > walletLovelace;
            const isTopUpTouched = Boolean(topUpTouched[vault.utxoKey]);
            const topUpError = topUpParsed.error
              ? topUpParsed.error
              : isTopUpTouched && !currentTopUpInput.trim()
                ? "Nhập số tADA cần nạp thêm (ví dụ: 10)."
                : topUpInsufficientWallet
                  ? `Số dư ví không đủ (${formatAda(walletLovelace)} tADA).`
                  : null;
            const vaultDisplay = computeVaultDisplayAmounts(
              vault.balanceLovelace,
              vault.classification.minUtxoLovelace,
              true,
            );
            const shortfallCeilText = formatAdaCeil(
              vault.classification.shortfallLovelace,
            );
            const postTopUpDisplay =
              parsedTopUp !== null
                ? computeVaultDisplayAmounts(
                    BigInt(vault.balanceLovelace) + parsedTopUp,
                    vault.classification.minUtxoLovelace,
                    true,
                  )
                : null;
            const postTopUpCoversDue =
              parsedTopUp !== null &&
              BigInt(vault.balanceLovelace) + parsedTopUp >=
                BigInt(vault.classification.requiredBalanceLovelace);
            const [utxoTxHash, utxoOutIdx] = vault.utxoKey.split("#");

            return (
              <Card key={vault.utxoKey} padding={4}>
                <Stack gap={3}>
                  <Stack
                    direction="horizontal"
                    justify="between"
                    align="center"
                    wrap="wrap"
                    gap={2}
                  >
                    <Stack direction="horizontal" align="center" gap={2} wrap="wrap">
                      <h3 className="sv-card-title tabular">
                        Member #{vault.state.memberIndex}
                      </h3>
                      <Badge
                        variant={tierBadgeVariant(vault.tier)}
                        label={getTierLabel(vault.tier)}
                      />
                      <Badge
                        variant={statusBadgeVariant(live.status)}
                        label={getStatusLabel(live.status)}
                      />
                      {isLocked ? (
                        <Badge
                          variant="info"
                          label="Đang chờ xác nhận"
                          icon={
                            <Lock
                              size={11}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          }
                        />
                      ) : null}
                    </Stack>

                    <Stack direction="horizontal" align="center" gap={1.5}>
                      <Clock
                        size={14}
                        strokeWidth={1.75}
                        style={{ color: "var(--sv-ink-muted)" }}
                        aria-hidden="true"
                      />
                      <Text
                        type="supporting"
                        color="secondary"
                        style={
                          live.status === "due_insufficient"
                            ? { color: "var(--color-text-error)", fontWeight: 500 }
                            : live.msUntilDue === 0
                              ? { color: "var(--color-text-warning)", fontWeight: 500 }
                              : undefined
                        }
                        hasTabularNumbers
                      >
                        {live.msUntilDue === 0
                          ? `Quá hạn ${formatCountdown(Math.max(0, nowMs - vault.state.nextBilling))}`
                          : `Còn ${formatCountdown(live.msUntilDue)}`}
                      </Text>
                    </Stack>
                  </Stack>

                  <div className="sv-metric-row">
                    <div>
                      <div className="sv-metric-label">Tổng số dư Vault</div>
                      <div className="sv-metric-value">
                        {vaultDisplay.totalFormatted} tADA
                      </div>
                      <div className="sv-metric-sub sv-inline-label">
                        <span>min-UTxO: {vaultDisplay.minUtxoFormatted} tADA</span>
                        <InfoTip
                          size="sm"
                          className="sv-infotip-btn"
                          label="Giải thích min-UTxO"
                          content="Khoản ADA tối thiểu giữ trong Vault thay đổi nhẹ theo kích thước datum on-chain. Số này không bị trừ phí và được hoàn lại khi hủy gói."
                        />
                      </div>
                    </div>
                    <div>
                      <div className="sv-metric-label">Khả dụng để thu phí</div>
                      <div className="sv-metric-value">
                        {vaultDisplay.availableFormatted} tADA
                      </div>
                      <div
                        className="sv-metric-sub"
                        style={
                          live.status === "due_insufficient"
                            ? { color: "var(--color-text-error)", fontWeight: 500 }
                            : undefined
                        }
                      >
                        {live.status === "due_insufficient" &&
                        vault.classification.shortfallLovelace !== "0"
                          ? `Thiếu ${shortfallCeilText} tADA (phí ${formatAda(vault.classification.nextFeeLovelace)})`
                          : `Phí kỳ tới: ${formatAda(vault.classification.nextFeeLovelace)} tADA`}
                      </div>
                    </div>
                    <div>
                      <div className="sv-metric-label">Chu kỳ đã đóng</div>
                      <div className="sv-metric-value">
                        {vault.state.paidCycles} kỳ
                      </div>
                      <div className="sv-metric-sub">
                        {`Kỳ ${vault.classification.nextCycle}: ${vault.classification.nextTier}`}
                      </div>
                    </div>
                  </div>

                  <Stack gap={1}>
                    <ProgressBar
                      value={progress.progressPercent}
                      max={100}
                      label={`Tiến độ lên hạng · ${progress.hint}`}
                      hasValueLabel
                      variant={vault.tier === "Gold" ? "success" : "accent"}
                    />
                  </Stack>

                  <Stack
                    direction="horizontal"
                    gap={2}
                    justify="between"
                    wrap="wrap"
                  >
                    <Button
                      label={isTopUpOpen ? "Thu gọn nạp thêm" : "Nạp thêm (TopUp)"}
                      variant={isTopUpOpen ? "secondary" : "primary"}
                      size="sm"
                      icon={
                        isTopUpOpen ? (
                          <ChevronUp size={14} strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Plus size={14} strokeWidth={2} aria-hidden="true" />
                        )
                      }
                      isDisabled={isLocked}
                      onClick={() =>
                        setExpandedTopUpKey(isTopUpOpen ? null : vault.utxoKey)
                      }
                    />
                    <Button
                      label="Hủy gói & Hoàn ADA"
                      variant="ghost"
                      size="sm"
                      className="sv-btn-danger-outline"
                      icon={<Flame size={14} strokeWidth={1.75} aria-hidden="true" />}
                      isDisabled={!canSignLive || isLocked}
                      onClick={() => setCancelTarget(vault)}
                    />
                  </Stack>

                  {isTopUpOpen ? (
                    <form
                      className="sv-inline-topup"
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleTopUp(vault, currentTopUpInput);
                      }}
                    >
                      <div className="sv-chip-row" aria-label="Mức nạp thêm nhanh">
                        {live.status === "due_insufficient" &&
                        vault.classification.shortfallLovelace !== "0" ? (
                          <button
                            type="button"
                            className="sv-chip"
                            aria-pressed={
                              currentTopUpInput.trim() === shortfallCeilText
                            }
                            disabled={isLocked}
                            onClick={() => {
                              setTopUpAmounts((prev) => ({
                                ...prev,
                                [vault.utxoKey]: shortfallCeilText,
                              }));
                              setTopUpTouched((prev) => ({
                                ...prev,
                                [vault.utxoKey]: true,
                              }));
                            }}
                          >
                            Bù đủ (+{shortfallCeilText} tADA)
                          </button>
                        ) : null}
                        {TOPUP_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="sv-chip"
                            aria-pressed={currentTopUpInput.trim() === preset}
                            disabled={isLocked}
                            onClick={() => {
                              setTopUpAmounts((prev) => ({
                                ...prev,
                                [vault.utxoKey]: preset,
                              }));
                              setTopUpTouched((prev) => ({
                                ...prev,
                                [vault.utxoKey]: true,
                              }));
                            }}
                          >
                            +{preset} tADA
                          </button>
                        ))}
                      </div>
                      <Stack
                        direction="horizontal"
                        gap={2}
                        align="start"
                        wrap="wrap"
                      >
                        <div style={{ flex: "1 1 180px" }}>
                          <TextInput
                            ref={topUpInputRef}
                            label="Số tADA nạp thêm"
                            value={currentTopUpInput}
                            onChange={(val) =>
                              setTopUpAmounts((prev) => ({
                                ...prev,
                                [vault.utxoKey]: val,
                              }))
                            }
                            onBlur={() =>
                              setTopUpTouched((prev) => ({
                                ...prev,
                                [vault.utxoKey]: true,
                              }))
                            }
                            inputMode="decimal"
                            isDisabled={isLocked}
                            status={
                              topUpError
                                ? { type: "error", message: topUpError }
                                : undefined
                            }
                          />
                        </div>
                        <div className="sv-lookup-submit">
                          <Button
                            type="submit"
                            label={
                              isLocked
                                ? "Đang khóa..."
                                : "Xác nhận nạp thêm"
                            }
                            variant="primary"
                            size="md"
                            isDisabled={
                              !canSignLive ||
                              !parsedTopUp ||
                              topUpInsufficientWallet ||
                              isLocked
                            }
                            isLoading={isLocked}
                          />
                        </div>
                      </Stack>

                      {topUpParsed.usedCommaDecimal &&
                      parsedTopUp !== null &&
                      !topUpError ? (
                        <p className="sv-field-hint tabular">
                          Đang hiểu dấu phẩy là phần thập phân:{" "}
                          <strong>
                            {formatAda(parsedTopUp, 6).replace(/\.?0+$/, "")}{" "}
                            tADA
                          </strong>
                          .
                        </p>
                      ) : null}

                      {postTopUpDisplay ? (
                        <p className="sv-topup-preview tabular">
                          Số dư sau khi nạp:{" "}
                          <strong>{postTopUpDisplay.totalFormatted} tADA</strong>{" "}
                          (khả dụng {postTopUpDisplay.availableFormatted} tADA)
                          {live.status === "due_insufficient"
                            ? postTopUpCoversDue
                              ? " — đủ để thu kỳ tới."
                              : " — vẫn chưa đủ cho kỳ tới."
                            : ""}
                        </p>
                      ) : null}

                      {topUpBaseBlockReason ? (
                        <Text type="supporting" color="secondary">
                          {topUpBaseBlockReason}
                        </Text>
                      ) : null}
                    </form>
                  ) : !canSignLive && !isLocked && address && !collateral ? (
                    <Text type="supporting" color="secondary">
                      Cần thiết lập Collateral (&gt;= 5 tADA) trước khi hủy gói.
                    </Text>
                  ) : null}

                  <details className="sv-tech-details">
                    <summary>Chi tiết kỹ thuật</summary>
                    <div className="sv-tech-details-body">
                      <div className="sv-ledger-row">
                        <span className="sv-ledger-label">Reference NFT (100)</span>
                        <span className="sv-copy-row mono-data">
                          <span>{shortenTxHash(vault.refUnit)}</span>
                          <CopyButton
                            value={vault.refUnit}
                            label="Reference NFT (100)"
                          />
                        </span>
                      </div>
                      <div className="sv-ledger-row">
                        <span className="sv-ledger-label">User NFT (222)</span>
                        <span className="sv-copy-row mono-data">
                          <span>{shortenTxHash(vault.userUnit)}</span>
                          <CopyButton
                            value={vault.userUnit}
                            label="User NFT (222)"
                          />
                        </span>
                      </div>
                      <div className="sv-ledger-row">
                        <span className="sv-ledger-label">UTxO Vault</span>
                        <span className="sv-copy-row mono-data">
                          <span>
                            {shortenTxHash(utxoTxHash ?? "")}#{utxoOutIdx ?? "0"}
                          </span>
                          <CopyButton value={vault.utxoKey} label="UTxO Vault" />
                        </span>
                      </div>
                    </div>
                  </details>
                </Stack>
              </Card>
            );
          })}
        </div>
      )}
    </Stack>
  );

  return (
    <Stack gap={5}>
      <div className="sv-subscriber-grid">
        {myCardsSection}
        {subscribeCard}
      </div>

      {/* TopUp for others */}
      <Card padding={4}>
        <Stack gap={3}>
          <Stack gap={0.5}>
            <h2 className="sv-section-title">Nạp tiền hộ theo mã hội viên</h2>
            <p className="sv-section-desc">
              Nạp thêm tADA vào gói của người khác chỉ bằng mã hội viên — không
              làm thay đổi chủ thẻ hay lịch{" "}
              <span className="sv-inline-tail">
                thu phí.
                <InfoTip
                  size="sm"
                  className="sv-infotip-btn"
                  label="Chi tiết kỹ thuật nạp hộ"
                  content="Giao dịch TopUp chỉ cộng thêm tADA vào UTxO Vault chứa Reference NFT (100) và giữ nguyên toàn bộ inline datum."
                />
              </span>
            </p>
          </Stack>

          <form
            className="sv-lookup-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setLookupTouched(true);
              setLookupAmountTouched(true);
              if (
                !lookedUpVault ||
                !parsedLookupTopUp ||
                lookupInsufficientWallet ||
                !canSignLive
              ) {
                return;
              }
              void handleTopUp(lookedUpVault, lookupTopUpAmount, true);
            }}
          >
            <div className="sv-lookup-field-id">
              <TextInput
                label="Mã hội viên (ví dụ: 4)"
                placeholder="Ví dụ: 4"
                value={lookupInput}
                onChange={(val) => {
                  setLookupInput(val.replace(/^#+/, ""));
                }}
                onBlur={() => setLookupTouched(true)}
                inputMode="numeric"
                startIcon={<Hash size={14} strokeWidth={2} aria-hidden="true" />}
                status={
                  lookupMemberError
                    ? {
                        type: "error",
                        message: lookupMemberError,
                      }
                    : undefined
                }
              />
            </div>
            <div className="sv-lookup-field-amount">
              <TextInput
                label="Số tADA nạp hộ"
                value={lookupTopUpAmount}
                onChange={(val) => {
                  setLookupTopUpAmount(val);
                }}
                onBlur={() => setLookupAmountTouched(true)}
                inputMode="decimal"
                status={
                  lookupAmountError
                    ? {
                        type: "error",
                        message: lookupAmountError,
                      }
                    : undefined
                }
              />
            </div>
            <div className="sv-lookup-submit">
              <Button
                type="submit"
                label={isLookedUpLocked ? "Đang khóa..." : "Nạp hộ ngay"}
                variant="primary"
                size="md"
                icon={<ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />}
                isDisabled={
                  !canSignLive ||
                  !lookedUpVault ||
                  !parsedLookupTopUp ||
                  lookupInsufficientWallet ||
                  isLookedUpLocked
                }
                isLoading={isLookedUpLocked}
              />
            </div>
          </form>

          {vaultRangeHint && !lookupMemberError ? (
            <p className="sv-field-hint tabular">{vaultRangeHint}</p>
          ) : null}

          {lookupBaseBlockReason ? (
            <Text type="supporting" color="secondary">
              {lookupBaseBlockReason}
            </Text>
          ) : null}

          {lookupAmountParsed.usedCommaDecimal &&
          parsedLookupTopUp !== null &&
          !lookupAmountError ? (
            <p className="sv-field-hint tabular">
              Đang hiểu dấu phẩy là phần thập phân:{" "}
              <strong>
                {formatAda(parsedLookupTopUp, 6).replace(/\.?0+$/, "")} tADA
              </strong>
              .
            </p>
          ) : null}

          {lookedUpVault
            ? (() => {
                const live = evaluateVaultStatusAt(lookedUpVault, nowMs);
                const previewDisplay = computeVaultDisplayAmounts(
                  lookedUpVault.balanceLovelace,
                  lookedUpVault.classification.minUtxoLovelace,
                  true,
                );
                const lookupShortfallCeil = formatAdaCeil(
                  lookedUpVault.classification.shortfallLovelace,
                );
                return (
                  <div className="sv-lookup-preview" aria-live="polite">
                    <Stack
                      direction="horizontal"
                      align="center"
                      gap={2}
                      wrap="wrap"
                    >
                      <strong className="tabular">
                        Member #{lookedUpVault.state.memberIndex} ·{" "}
                        {lookedUpVault.tier} · Đã đóng{" "}
                        {lookedUpVault.state.paidCycles} kỳ
                      </strong>
                      <Badge
                        variant={statusBadgeVariant(live.status)}
                        label={getStatusLabel(live.status)}
                      />
                    </Stack>
                    <p className="sv-lookup-preview-meta tabular">
                      Số dư {previewDisplay.totalFormatted} tADA · min-UTxO{" "}
                      {previewDisplay.minUtxoFormatted} tADA · Khả dụng{" "}
                      {previewDisplay.availableFormatted} tADA ·{" "}
                      {live.msUntilDue === 0
                        ? `Quá hạn ${formatCountdown(Math.max(0, nowMs - lookedUpVault.state.nextBilling))}`
                        : `Còn ${formatCountdown(live.msUntilDue)}`}
                    </p>
                    {live.status === "due_insufficient" ? (
                      <Stack
                        direction="horizontal"
                        align="center"
                        gap={2}
                        wrap="wrap"
                      >
                        <p
                          className="sv-lookup-preview-meta tabular"
                          style={{
                            color: "var(--color-text-error)",
                            fontWeight: 500,
                          }}
                        >
                          Cần nạp thêm tối thiểu {lookupShortfallCeil} tADA để
                          thu được kỳ {lookedUpVault.classification.nextCycle}.
                        </p>
                        <button
                          type="button"
                          className="sv-chip"
                          aria-pressed={
                            lookupTopUpAmount.trim() === lookupShortfallCeil
                          }
                          disabled={isLookedUpLocked}
                          onClick={() => {
                            setLookupTopUpAmount(lookupShortfallCeil);
                            setLookupAmountTouched(true);
                          }}
                        >
                          Bù đủ (+{lookupShortfallCeil} tADA)
                        </button>
                      </Stack>
                    ) : null}
                  </div>
                );
              })()
            : null}
        </Stack>
      </Card>

      <CancelDialog
        vault={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={(vault) => void handleConfirmCancel(vault)}
        isSubmitting={
          cancelTarget
            ? lockedVaultKeys.has(cancelTarget.utxoKey.toLowerCase())
            : false
        }
      />
    </Stack>
  );
}
