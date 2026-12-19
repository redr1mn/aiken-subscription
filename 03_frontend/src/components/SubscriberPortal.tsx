"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  CreditCard,
  Flame,
  Lock,
  Plus,
  Search,
} from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import { useWallet } from "@/hooks/use-wallet";
import {
  estimateSubscribeMinUtxoLovelace,
  evaluateVaultStatusAt,
  formatAda,
  formatCountdown,
  getStatusLabel,
  getTierLabel,
  getTierProgress,
  parseAdaToLovelace,
} from "@/lib/format";
import type { ChainStateResponse, SerializedVaultRecord } from "@/lib/types";
import { CancelDialog } from "./CancelDialog";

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
    utxos,
    collateral,
    heldUnits,
    signTx,
    refreshWallet,
  } = useWallet();
  const { lockedVaultKeys, oracleLocked, runTransaction } = useTxTracker();

  const isLive = chain.mode === "live";
  const baseFeeLovelace = BigInt(chain.deployment.baseFeeLovelace);
  const minSubscribeDeposit = estimateSubscribeMinUtxoLovelace(
    chain.oracle.nextIndex,
  );

  // Subscribe form state
  const [depositInput, setDepositInput] = useState("25");
  const parsedDeposit = parseAdaToLovelace(depositInput);
  const depositValid =
    parsedDeposit !== null && parsedDeposit >= minSubscribeDeposit;
  const spendableAfterDeposit =
    parsedDeposit !== null && parsedDeposit > minSubscribeDeposit
      ? parsedDeposit - minSubscribeDeposit
      : 0n;
  const totalOutOfPocket =
    parsedDeposit !== null ? baseFeeLovelace + parsedDeposit : 0n;

  // Demo inspection toggle so learners can preview membership cards before connecting a funded wallet
  const [showDemoCards, setShowDemoCards] = useState(chain.mode === "demo");

  // Inline TopUp per card state
  const [expandedTopUpKey, setExpandedTopUpKey] = useState<string | null>(null);
  const [topUpAmounts, setTopUpAmounts] = useState<Record<string, string>>({});

  // Lookup Vault by Member #N for "TopUp hộ"
  const [lookupInput, setLookupInput] = useState("");
  const [lookupTopUpAmount, setLookupTopUpAmount] = useState("10");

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

  const lookedUpVault = useMemo(() => {
    const clean = lookupInput.trim().replace(/^#/, "");
    if (!clean || !/^\d+$/.test(clean)) return null;
    const idx = Number(clean);
    return chain.vaults.find((v) => v.state.memberIndex === idx) ?? null;
  }, [chain.vaults, lookupInput]);

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!canSignLive || !address || !collateral || !depositValid || !parsedDeposit) {
      return;
    }
    await runTransaction({
      kind: "subscribe",
      label: `Đăng ký Member #${chain.oracle.nextIndex}`,
      lockOracle: true,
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

  async function handleTopUp(vault: SerializedVaultRecord, rawAmount: string) {
    const addLovelace = parseAdaToLovelace(rawAmount);
    if (!canSignLive || !address || !collateral || !addLovelace) return;

    const ok = await runTransaction({
      kind: "topup",
      label: `Nạp +${formatAda(addLovelace)} tADA cho Member #${vault.state.memberIndex}`,
      lockVaultKeys: [vault.utxoKey],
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

  const subscribeBlockReason = !isLive
    ? "Cần cấu hình Preprod trực tiếp ở Chặng 4 để ký giao dịch."
    : !address
      ? "Kết nối ví CIP-30 ở góc trên để đăng ký."
      : wrongNetwork
        ? "Ví đang sai mạng — chuyển sang Preprod Testnet."
        : !collateral
          ? "Ví chưa có Collateral (>= 5 tADA)."
          : oracleLocked
            ? "Đang có giao dịch đăng ký khác chờ xác nhận trên Oracle."
            : null;

  return (
    <Stack gap={5}>
      <div className="sv-subscriber-grid">
        {/* Subscribe Form */}
        <Card padding={4}>
          <form onSubmit={(e) => void handleSubscribe(e)}>
            <Stack gap={3}>
              <Stack gap={1}>
                <h2 className="sv-section-title">Đăng ký gói thuê bao</h2>
                <Text type="supporting" color="secondary">
                  Mỗi lượt đăng ký cấp cặp NFT động CIP-68 (100 khóa trong Vault,
                  222 gửi về ví của bạn). Thứ tự kế tiếp:{" "}
                  <strong className="tabular">Member #{chain.oracle.nextIndex}</strong>.
                </Text>
              </Stack>

              <Stack gap={1.5}>
                <TextInput
                  label="Số tADA nạp trước vào Vault"
                  value={depositInput}
                  onChange={setDepositInput}
                  placeholder="Ví dụ: 25"
                  inputMode="decimal"
                  isDisabled={oracleLocked}
                  status={
                    depositInput.trim() && !depositValid
                      ? {
                          type: "error",
                          message: `Cần tối thiểu ${formatAda(minSubscribeDeposit)} tADA để đáp ứng min-UTxO của Vault.`,
                        }
                      : undefined
                  }
                />
                <div className="sv-chip-row" aria-label="Mức nạp nhanh">
                  {DEPOSIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="sv-chip"
                      aria-pressed={depositInput.trim() === preset}
                      disabled={oracleLocked}
                      onClick={() => setDepositInput(preset)}
                    >
                      {preset} ADA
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
                    {parsedDeposit ? formatAda(parsedDeposit) : "0.00"} tADA
                  </span>
                </div>
                <div className="sv-ledger-row">
                  <span className="sv-ledger-label">Trong đó min-UTxO giữ kèm NFT (100)</span>
                  <span className="sv-ledger-value">
                    ~{formatAda(minSubscribeDeposit)} tADA
                  </span>
                </div>
                <div className="sv-ledger-row">
                  <span className="sv-ledger-label">Khả dụng cho các chu kỳ tiếp theo</span>
                  <span className="sv-ledger-value">
                    {formatAda(spendableAfterDeposit)} tADA
                  </span>
                </div>
                <div className="sv-ledger-row sv-ledger-total">
                  <span>Tổng chi ban đầu (chưa gồm phí mạng)</span>
                  <span className="sv-ledger-value">
                    {formatAda(totalOutOfPocket)} tADA
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                width="100%"
                label={
                  oracleLocked
                    ? "Đang khóa Oracle chờ xác nhận..."
                    : `Đăng ký Member #${chain.oracle.nextIndex}`
                }
                icon={
                  oracleLocked ? (
                    <Lock size={15} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                  )
                }
                isDisabled={!canSignLive || !depositValid || oracleLocked}
                isLoading={oracleLocked}
              />

              {subscribeBlockReason ? (
                <Text type="supporting" color="secondary">
                  {subscribeBlockReason}
                </Text>
              ) : null}
            </Stack>
          </form>
        </Card>

        {/* My Membership Cards */}
        <Stack gap={3}>
          <div className="sv-section-header">
            <div>
              <h2 className="sv-section-title">Thẻ hội viên của tôi</h2>
              <p className="sv-section-desc">
                Ghép cặp User NFT (222) trong ví với Reference NFT (100) đang
                khóa trong Vault trên chuỗi.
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
              description="Các nút nạp tiền và hủy gói sẽ tự bật khi kết nối ví Preprod đã deploy ở Chặng 4."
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
                    ? "Ví hiện chưa giữ thẻ User NFT (222) nào"
                    : "Chưa kết nối ví CIP-30"
                }
                description={
                  address
                    ? "Đăng ký gói mới ở biểu mẫu bên trái hoặc kiểm tra lại địa chỉ ví Preprod đang kết nối."
                    : "Kết nối ví Preprod để tự động ghép cặp và quản lý các gói thuê bao của bạn."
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
                const parsedTopUp = parseAdaToLovelace(currentTopUpInput);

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
                          <Text type="large" hasTabularNumbers>
                            Member #{vault.state.memberIndex}
                          </Text>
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
                            style={{ color: "var(--color-text-secondary)" }}
                            aria-hidden="true"
                          />
                          <Text
                            type="supporting"
                            color="secondary"
                            style={
                              live.msUntilDue === 0
                                ? { color: "var(--color-text-warning)" }
                                : undefined
                            }
                            hasTabularNumbers
                          >
                            {live.msUntilDue === 0
                              ? "Đã đến hạn thu phí"
                              : `Còn ${formatCountdown(live.msUntilDue)}`}
                          </Text>
                        </Stack>
                      </Stack>

                      <div className="sv-metric-row">
                        <div>
                          <div className="sv-metric-label">Tổng số dư Vault</div>
                          <div className="sv-metric-value">
                            {formatAda(vault.balanceLovelace)} tADA
                          </div>
                          <div className="sv-metric-sub">
                            min-UTxO: {formatAda(vault.classification.minUtxoLovelace)} tADA
                          </div>
                        </div>
                        <div>
                          <div className="sv-metric-label">Khả dụng để thu phí</div>
                          <div className="sv-metric-value">
                            {formatAda(vault.classification.availableForBillingLovelace)}{" "}
                            tADA
                          </div>
                          <div className="sv-metric-sub">
                            Phí kỳ tới: {formatAda(vault.classification.nextFeeLovelace)}{" "}
                            tADA
                          </div>
                        </div>
                        <div>
                          <div className="sv-metric-label">Chu kỳ đã đóng</div>
                          <div className="sv-metric-value">
                            {vault.state.paidCycles} kỳ
                          </div>
                          <div className="sv-metric-sub">
                            {vault.classification.shortfallLovelace !== "0" &&
                            live.status === "due_insufficient"
                              ? `Thiếu ${formatAda(vault.classification.shortfallLovelace)} tADA`
                              : `Kỳ ${vault.classification.nextCycle}: ${vault.classification.nextTier}`}
                          </div>
                        </div>
                      </div>

                      <Stack gap={1}>
                        <ProgressBar
                          value={progress.progressPercent}
                          max={100}
                          label={`Tiến độ lên hạng (${progress.hint})`}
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
                          variant="secondary"
                          size="sm"
                          isDisabled={isLocked}
                          onClick={() =>
                            setExpandedTopUpKey(isTopUpOpen ? null : vault.utxoKey)
                          }
                        />
                        <Button
                          label="Hủy gói & Hoàn ADA"
                          variant="destructive"
                          size="sm"
                          icon={<Flame size={14} strokeWidth={1.75} aria-hidden="true" />}
                          isDisabled={!canSignLive || isLocked}
                          onClick={() => setCancelTarget(vault)}
                        />
                      </Stack>

                      {isTopUpOpen ? (
                        <div className="sv-inline-topup">
                          <div className="sv-chip-row" aria-label="Mức nạp thêm nhanh">
                            {TOPUP_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                className="sv-chip"
                                aria-pressed={currentTopUpInput.trim() === preset}
                                disabled={isLocked}
                                onClick={() =>
                                  setTopUpAmounts((prev) => ({
                                    ...prev,
                                    [vault.utxoKey]: preset,
                                  }))
                                }
                              >
                                +{preset} ADA
                              </button>
                            ))}
                          </div>
                          <Stack
                            direction="horizontal"
                            gap={2}
                            align="end"
                            wrap="wrap"
                          >
                            <div style={{ flex: "1 1 160px" }}>
                              <TextInput
                                label="Số tADA nạp thêm"
                                value={currentTopUpInput}
                                onChange={(val) =>
                                  setTopUpAmounts((prev) => ({
                                    ...prev,
                                    [vault.utxoKey]: val,
                                  }))
                                }
                                inputMode="decimal"
                                isDisabled={isLocked}
                              />
                            </div>
                            <Button
                              label={
                                isLocked
                                  ? "Đang khóa..."
                                  : "Xác nhận nạp thêm"
                              }
                              variant="primary"
                              size="md"
                              isDisabled={!canSignLive || !parsedTopUp || isLocked}
                              isLoading={isLocked}
                              onClick={() =>
                                void handleTopUp(vault, currentTopUpInput)
                              }
                            />
                          </Stack>
                        </div>
                      ) : null}
                    </Stack>
                  </Card>
                );
              })}
            </div>
          )}
        </Stack>
      </div>

      {/* TopUp for others */}
      <Card padding={4}>
        <Stack gap={3}>
          <Stack gap={0.5}>
            <h2 className="sv-section-title">Nạp tiền hộ theo mã hội viên</h2>
            <Text type="supporting" color="secondary">
              Bất kỳ ví nào cũng có thể nạp thêm ADA vào một Vault bất kỳ mà
              không làm thay đổi chủ sở hữu hay dữ liệu chu kỳ.
            </Text>
          </Stack>

          <Stack direction="horizontal" gap={2} align="end" wrap="wrap">
            <div style={{ flex: "0 1 240px" }}>
              <TextInput
                label="Mã hội viên (ví dụ: 4)"
                placeholder="Nhập số #N"
                value={lookupInput}
                onChange={setLookupInput}
                startIcon={<Search size={14} strokeWidth={1.75} aria-hidden="true" />}
              />
            </div>
            <div style={{ flex: "0 1 200px" }}>
              <TextInput
                label="Số tADA nạp hộ"
                value={lookupTopUpAmount}
                onChange={setLookupTopUpAmount}
                inputMode="decimal"
              />
            </div>
            <Button
              label="Nạp hộ ngay"
              variant="primary"
              size="md"
              icon={<ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />}
              isDisabled={
                !canSignLive ||
                !lookedUpVault ||
                !parseAdaToLovelace(lookupTopUpAmount) ||
                lockedVaultKeys.has(lookedUpVault.utxoKey.toLowerCase())
              }
              onClick={() => {
                if (lookedUpVault) {
                  void handleTopUp(lookedUpVault, lookupTopUpAmount);
                }
              }}
            />
          </Stack>

          {lookupInput.trim() ? (
            lookedUpVault ? (
              (() => {
                const live = evaluateVaultStatusAt(lookedUpVault, nowMs);
                return (
                  <div className="sv-ledger" style={{ borderBottom: 0, paddingBottom: 0 }}>
                    <div className="sv-ledger-row">
                      <span className="sv-ledger-label">Kết quả tra cứu</span>
                      <span className="sv-ledger-value">
                        Member #{lookedUpVault.state.memberIndex} —{" "}
                        {getStatusLabel(live.status)}
                      </span>
                    </div>
                    <div className="sv-ledger-row">
                      <span className="sv-ledger-label">Số dư hiện tại / min-UTxO</span>
                      <span className="sv-ledger-value">
                        {formatAda(lookedUpVault.balanceLovelace)} tADA (min-UTxO:{" "}
                        {formatAda(lookedUpVault.classification.minUtxoLovelace)} tADA)
                      </span>
                    </div>
                    {live.status === "due_insufficient" ? (
                      <div className="sv-ledger-row">
                        <span className="sv-ledger-label">
                          Số tiền cần nạp thêm tối thiểu để thu được kỳ{" "}
                          {lookedUpVault.classification.nextCycle}
                        </span>
                        <span
                          className="sv-ledger-value"
                          style={{ color: "var(--color-text-error)" }}
                        >
                          {formatAda(lookedUpVault.classification.shortfallLovelace)} tADA
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })()
            ) : (
              <Text type="supporting" color="secondary">
                Không tìm thấy Vault nào khớp mã #{lookupInput.trim().replace(/^#/, "")}.
              </Text>
            )
          ) : null}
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
