"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Layers, Lock, ShieldAlert, Zap } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTxTracker } from "@/hooks/use-tx-tracker";
import { useWallet } from "@/hooks/use-wallet";
import {
  evaluateVaultStatusAt,
  formatAda,
  formatAdaCeil,
  formatCountdown,
  formatCycleDuration,
  getStatusLabel,
  getTierLabel,
  shortenAddress,
} from "@/lib/format";
import type {
  ChainStateResponse,
  SerializedVaultRecord,
  VaultStatus,
} from "@/lib/types";

export interface ProviderDashboardProps {
  chain: ChainStateResponse;
  nowMs: number;
  onRefresh: () => Promise<void>;
}

type FilterTab = "all" | VaultStatus;
type SortOption = "overdue" | "member" | "balance_asc";

function statusVariant(status: VaultStatus) {
  if (status === "active") return "success";
  if (status === "due_collectible") return "warning";
  return "error";
}

function tierVariant(tier: "Bronze" | "Silver" | "Gold") {
  if (tier === "Gold") return "yellow";
  if (tier === "Silver") return "neutral";
  return "orange";
}

export function ProviderDashboard({
  chain,
  nowMs,
  onRefresh,
}: ProviderDashboardProps) {
  const { address, wrongNetwork, utxos, collateral, signTx, refreshWallet } =
    useWallet();
  const { lockedVaultKeys, runTransaction } = useTxTracker();

  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("overdue");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Fallback scroll-edge fades for browsers without scroll-driven animations
  useEffect(() => {
    const scroller = tablistRef.current;
    if (!scroller) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()")
    ) {
      return;
    }
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          scroller.classList.toggle(
            target === first ? "more-start" : "more-end",
            intersectionRatio < 1,
          );
        }
      },
      { root: scroller, threshold: 1, rootMargin: "1px" },
    );

    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, []);

  const isLive = chain.mode === "live";
  const isProviderWallet =
    Boolean(address) &&
    address?.toLowerCase() === chain.deployment.providerAddress.toLowerCase();
  const canCollect =
    isLive && isProviderWallet && !wrongNetwork && Boolean(collateral);

  const collectBlockReason = !isLive
    ? "Chế độ xem trước — chưa kết nối mạng Preprod trực tiếp nên không thể ký thu phí."
    : !isProviderWallet
      ? "Chế độ chỉ đọc — kết nối đúng ví Provider để chọn gói và ký thu phí."
      : wrongNetwork
        ? "Ví đang sai mạng — chuyển ví CIP-30 sang Cardano Preprod Testnet."
        : !collateral
          ? "Ví Provider chưa có Collateral hợp lệ (>= 5 tADA). Thiết lập Collateral rồi bấm Làm mới ví."
          : null;

  useEffect(() => {
    if (!canCollect && selectedKeys.size > 0) {
      setSelectedKeys(new Set());
    }
  }, [canCollect, selectedKeys.size]);

  const enriched = useMemo(() => {
    return chain.vaults.map((vault) => {
      const live = evaluateVaultStatusAt(vault, nowMs);
      return {
        vault,
        status: live.status,
        msUntilDue: live.msUntilDue,
      };
    });
  }, [chain.vaults, nowMs]);

  const counts = useMemo(() => {
    let collectible = 0;
    let insufficient = 0;
    let active = 0;
    let lockedCollectibleCount = 0;
    let collectibleTotalLovelace = 0n;
    let totalLockedLovelace = 0n;

    for (const row of enriched) {
      totalLockedLovelace += BigInt(row.vault.balanceLovelace);
      if (row.status === "due_collectible") {
        collectible += 1;
        if (lockedVaultKeys.has(row.vault.utxoKey.toLowerCase())) {
          lockedCollectibleCount += 1;
        } else {
          collectibleTotalLovelace += BigInt(row.vault.classification.nextFeeLovelace);
        }
      } else if (row.status === "due_insufficient") {
        insufficient += 1;
      } else {
        active += 1;
      }
    }

    return {
      all: enriched.length,
      due_collectible: collectible,
      due_insufficient: insufficient,
      active,
      lockedCollectibleCount,
      collectibleTotalLovelace,
      totalLockedLovelace,
    };
  }, [enriched, lockedVaultKeys]);

  // Prune stale selected keys when vaults disappear or leave due_collectible status
  useEffect(() => {
    if (selectedKeys.size === 0) return;
    const valid = new Set(
      enriched
        .filter((r) => r.status === "due_collectible")
        .map((r) => r.vault.utxoKey),
    );
    let changed = false;
    for (const key of selectedKeys) {
      if (!valid.has(key)) {
        changed = true;
        break;
      }
    }
    if (changed) {
      setSelectedKeys((prev) => {
        const next = new Set<string>();
        for (const key of prev) {
          if (valid.has(key)) next.add(key);
        }
        return next;
      });
    }
  }, [enriched, selectedKeys]);

  const filtered = useMemo(() => {
    const cleanQuery = searchQuery.trim().replace(/^#+/, "");
    const statusRows =
      activeFilter === "all"
        ? enriched
        : enriched.filter((row) => row.status === activeFilter);
    const matched = cleanQuery
      ? statusRows.filter((row) =>
          String(row.vault.state.memberIndex).includes(cleanQuery),
        )
      : statusRows;

    return [...matched].sort((a, b) => {
      if (sortBy === "member") {
        return a.vault.state.memberIndex - b.vault.state.memberIndex;
      }
      if (sortBy === "balance_asc") {
        const diff =
          BigInt(a.vault.balanceLovelace) - BigInt(b.vault.balanceLovelace);
        if (diff < 0n) return -1;
        if (diff > 0n) return 1;
        return a.vault.state.memberIndex - b.vault.state.memberIndex;
      }
      // Default: overdue / due_collectible first, longest overdue first
      const rank = (s: VaultStatus) =>
        s === "due_collectible" ? 0 : s === "due_insufficient" ? 1 : 2;
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      if (a.msUntilDue === 0 && b.msUntilDue === 0) {
        return a.vault.state.nextBilling - b.vault.state.nextBilling;
      }
      return a.msUntilDue - b.msUntilDue;
    });
  }, [enriched, activeFilter, searchQuery, sortBy]);

  const eligibleVisibleKeys = useMemo(() => {
    return filtered
      .filter(
        (r) =>
          r.status === "due_collectible" &&
          !lockedVaultKeys.has(r.vault.utxoKey.toLowerCase()),
      )
      .map((r) => r.vault.utxoKey);
  }, [filtered, lockedVaultKeys]);

  const selectedVaults = useMemo(() => {
    return enriched
      .filter(
        (r) =>
          selectedKeys.has(r.vault.utxoKey) &&
          r.status === "due_collectible" &&
          !lockedVaultKeys.has(r.vault.utxoKey.toLowerCase()),
      )
      .map((r) => r.vault);
  }, [enriched, selectedKeys, lockedVaultKeys]);

  const selectedTotalLovelace = useMemo(() => {
    return selectedVaults.reduce(
      (sum, v) => sum + BigInt(v.classification.nextFeeLovelace),
      0n,
    );
  }, [selectedVaults]);

  const allEligibleVisibleSelected =
    eligibleVisibleKeys.length > 0 &&
    eligibleVisibleKeys.every((k) => selectedKeys.has(k));

  function toggleRow(key: string) {
    if (!canCollect) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllVisible() {
    if (!canCollect) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allEligibleVisibleSelected) {
        for (const k of eligibleVisibleKeys) next.delete(k);
      } else {
        for (const k of eligibleVisibleKeys) next.add(k);
      }
      return next;
    });
  }

  async function handleSingleCharge(vault: SerializedVaultRecord) {
    if (!canCollect || !address || !collateral) return;
    await runTransaction({
      kind: "single_charge",
      label: `Thu phí Member #${vault.state.memberIndex} (${formatAda(
        vault.classification.nextFeeLovelace,
      )} tADA)`,
      lockVaultKeys: [vault.utxoKey],
      memberIndex: vault.state.memberIndex,
      memberDisplay: `Member #${vault.state.memberIndex}`,
      amountLovelace: vault.classification.nextFeeLovelace,
      amountSign: "collect",
      buildPayload: {
        action: "single_charge",
        utxoKey: vault.utxoKey,
        payerAddress: address,
        utxos,
        collateral,
      },
      signTx,
      onConfirmed: async () => {
        setSelectedKeys((prev) => {
          const next = new Set(prev);
          next.delete(vault.utxoKey);
          return next;
        });
        await Promise.all([onRefresh(), refreshWallet()]);
      },
    });
  }

  async function handleBatchCollect() {
    if (!canCollect || !address || !collateral || selectedVaults.length === 0) {
      return;
    }
    const keys = selectedVaults.map((v) => v.utxoKey);
    const membersLabel = selectedVaults
      .map((v) => `#${v.state.memberIndex}`)
      .join(", ");

    const ok = await runTransaction({
      kind: "batch_charge",
      label: `Batch Collect ${selectedVaults.length} gói (${membersLabel})`,
      lockVaultKeys: keys,
      memberDisplay: `Member ${membersLabel}`,
      amountLovelace: selectedTotalLovelace.toString(),
      amountSign: "collect",
      buildPayload: {
        action: "batch_charge",
        utxoKeys: keys,
        payerAddress: address,
        utxos,
        collateral,
      },
      signTx,
      onConfirmed: async () => {
        setSelectedKeys(new Set());
        await Promise.all([onRefresh(), refreshWallet()]);
      },
    });

    if (ok) {
      setSelectedKeys(new Set());
    }
  }

  const filterTabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: "all", label: "Tất cả", count: counts.all },
    {
      id: "due_collectible",
      label: "Đến hạn (Đủ số dư)",
      count: counts.due_collectible,
    },
    {
      id: "due_insufficient",
      label: "Đến hạn (Thiếu số dư)",
      count: counts.due_insufficient,
    },
    { id: "active", label: "Còn hạn", count: counts.active },
  ];

  function selectFilterTab(index: number, shouldFocus = false) {
    const tab = filterTabs[index];
    if (!tab) return;
    setActiveFilter(tab.id);
    const el = tabRefs.current[index];
    if (!el) return;
    if (shouldFocus) el.focus();
    el.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      ...({ container: "nearest" } as ScrollIntoViewOptions),
    });
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const isRtl =
      getComputedStyle(event.currentTarget).direction === "rtl";
    const total = filterTabs.length;
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      nextIndex = isRtl ? (index - 1 + total) % total : (index + 1) % total;
    } else if (event.key === "ArrowLeft") {
      nextIndex = isRtl ? (index + 1) % total : (index - 1 + total) % total;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = total - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    selectFilterTab(nextIndex, true);
  }

  return (
    <Stack gap={4}>
      {!isProviderWallet ? (
        <Banner
          status="warning"
          icon={<ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" />}
          title="Chế độ chỉ đọc (Read-only)"
          description={`Chỉ ví Provider (${shortenAddress(
            chain.deployment.providerAddress,
          )}) mới có quyền ký thu phí đơn và Batch Collect trên chuỗi.`}
          collapsible={false}
        />
      ) : null}

      {/* KPI Strip (clickable quick filters) */}
      <section className="sv-kpi-strip" aria-label="Tổng quan thu phí">
        <button
          type="button"
          className="sv-kpi-cell sv-kpi-btn"
          aria-pressed={activeFilter === "all"}
          onClick={() => setActiveFilter("all")}
        >
          <span className="sv-kpi-label">Tổng số Vault</span>
          <span className="sv-kpi-value">{counts.all}</span>
          <span className="sv-kpi-note">
            Mã hội viên kế tiếp: #{chain.oracle.nextIndex}
          </span>
        </button>
        <button
          type="button"
          className="sv-kpi-cell sv-kpi-btn"
          aria-pressed={activeFilter === "due_collectible"}
          onClick={() => setActiveFilter("due_collectible")}
        >
          <span className="sv-kpi-label">Đến hạn — Đủ số dư</span>
          <span className="sv-kpi-value">{counts.due_collectible}</span>
          <span className="sv-kpi-note">
            Thu ngay: {formatAda(counts.collectibleTotalLovelace)} tADA
            {counts.lockedCollectibleCount > 0
              ? ` (${counts.lockedCollectibleCount} đang khóa)`
              : ""}
          </span>
        </button>
        <button
          type="button"
          className="sv-kpi-cell sv-kpi-btn"
          aria-pressed={activeFilter === "due_insufficient"}
          onClick={() => setActiveFilter("due_insufficient")}
        >
          <span className="sv-kpi-label">Đến hạn — Thiếu số dư</span>
          <span className="sv-kpi-value">{counts.due_insufficient}</span>
          <span className="sv-kpi-note">
            Đã tính cả ngưỡng min-UTxO
          </span>
        </button>
        <div className="sv-kpi-cell">
          <span className="sv-kpi-label">Tổng ADA trong Vault</span>
          <span className="sv-kpi-value">
            {formatAda(counts.totalLockedLovelace)}
          </span>
          <span className="sv-kpi-note">tADA trên chuỗi Preprod</span>
        </div>
      </section>

      {/* Batch Collect Action Bar */}
      <section
        className="sv-batch-bar"
        data-has-selection={
          canCollect && selectedVaults.length > 0 ? "true" : undefined
        }
        aria-label="Thao tác thu gộp Batch Collect"
      >
        <div className="sv-batch-bar-top">
          <Stack gap={0.5}>
            <Text type="label" hasTabularNumbers>
              {canCollect
                ? selectedVaults.length > 0
                  ? `Đã chọn ${selectedVaults.length} gói (${selectedVaults
                      .map((v) => `#${v.state.memberIndex}`)
                      .join(", ")}) — Tổng thu dự kiến: ${formatAda(selectedTotalLovelace)} tADA`
                  : `Đã chọn 0 gói đủ điều kiện — Tổng thu dự kiến: 0.00 tADA`
                : `Có ${counts.due_collectible} gói đến hạn đủ điều kiện — Tổng có thể thu: ${formatAda(counts.collectibleTotalLovelace)} tADA`}
            </Text>
            <Text type="supporting" color="secondary">
              Thu nhiều gói trong 1 giao dịch để giảm phí mạng. Giao dịch chỉ
              thành công khi tất cả gói đã chọn đều đến hạn và còn đủ số dư (đã
              tính min-UTxO).
            </Text>
          </Stack>
          <div className="sv-batch-actions">
            {canCollect && selectedVaults.length > 0 ? (
              <Button
                label="Bỏ chọn tất cả"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedKeys(new Set())}
              />
            ) : null}
            <Button
              label={
                selectedVaults.length > 0
                  ? `Thu gộp Batch Collect (${selectedVaults.length})`
                  : "Chọn gói để Batch Collect"
              }
              variant="primary"
              size="md"
              icon={<Layers size={15} strokeWidth={1.75} aria-hidden="true" />}
              isDisabled={!canCollect || selectedVaults.length === 0}
              onClick={() => void handleBatchCollect()}
            />
          </div>
        </div>

        {collectBlockReason ? (
          <p className="sv-batch-reason">{collectBlockReason}</p>
        ) : null}

        <details className="sv-tech-details sv-provider-details">
          <summary>Quy tắc thu phí & Chi tiết kỹ thuật</summary>
          <div className="sv-tech-details-body">
            <p>
              <strong>Chu kỳ:</strong>{" "}
              {formatCycleDuration(chain.deployment.cycleDurationMs)} ·{" "}
              <strong>Phí theo hạng:</strong> Bronze (kỳ 1–2:{" "}
              {formatAda(chain.deployment.baseFeeLovelace)} tADA, 0%), Silver (kỳ
              3–5: {formatAda((BigInt(chain.deployment.baseFeeLovelace) * 90n) / 100n)}{" "}
              tADA, -10%), Gold (kỳ 6+:{" "}
              {formatAda((BigInt(chain.deployment.baseFeeLovelace) * 80n) / 100n)}{" "}
              tADA, -20%).
            </p>
            <p>
              <strong>Thu trễ:</strong> Chỉ thu đúng 1 chu kỳ tại thời điểm xác
              nhận, không truy thu các kỳ bị lỡ; hạn kế tiếp đặt lại bằng thời
              điểm thu thực tế cộng{" "}
              {formatCycleDuration(chain.deployment.cycleDurationMs)}.
            </p>
            <p>
              <strong>Batch Collect kỹ thuật:</strong> Dùng cơ chế Withdraw-Zero
              kiểm tra tập trung 1 lần trong O(N), tự sắp xếp đồng bộ đầu vào và
              đầu ra theo thứ tự chính tắc Cardano.
            </p>
          </div>
        </details>
      </section>

      {/* Filter Tabs + Responsive Table */}
      <section className="sv-table-surface" aria-labelledby="provider-vault-list-heading">
        <div className="sv-table-surface-head">
          <h2 id="provider-vault-list-heading" className="sv-section-title">
            Danh sách gói thuê bao
          </h2>
          <div className="sv-table-controls">
            <label className="sv-search-wrap">
              <span className="sr-only">Tìm theo mã hội viên</span>
              <input
                type="search"
                className="sv-search-input"
                placeholder="Tìm mã #N..."
                inputMode="numeric"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
            <label className="sv-sort-wrap">
              <span className="sr-only">Sắp xếp danh sách</span>
              <select
                className="sv-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
              >
                <option value="overdue">Sắp xếp: Ưu tiên quá hạn</option>
                <option value="member">Sắp xếp: Mã hội viên</option>
                <option value="balance_asc">Sắp xếp: Số dư thấp → cao</option>
              </select>
            </label>
            {canCollect && eligibleVisibleKeys.length > 0 ? (
              <label className="sv-mobile-select-all">
                <input
                  type="checkbox"
                  className="sv-checkbox"
                  checked={allEligibleVisibleSelected}
                  onChange={toggleAllVisible}
                />
                <span>Chọn tất cả ({eligibleVisibleKeys.length})</span>
              </label>
            ) : null}
          </div>
        </div>
        <div className="sv-table-toolbar">
          <div
            ref={tablistRef}
            role="tablist"
            aria-label="Lọc trạng thái Vault"
            className="sv-tablist"
          >
            {filterTabs.map((tab, index) => {
              const isSelected = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`filter-tab-${tab.id}`}
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  className="sv-tab"
                  onClick={() => selectFilterTab(index, false)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  <span>{tab.label}</span>
                  <span className="sv-tab-count">{tab.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id="vault-filter-tabpanel"
          aria-labelledby={`filter-tab-${activeFilter}`}
        >
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="vault-table-caption"
          className="sv-table-wrapper"
        >
          {filtered.length === 0 ? (
            <div style={{ padding: "2rem 1rem" }}>
              <EmptyState
                title="Không có Vault nào trong bộ lọc này"
                description="Chọn tab khác hoặc làm mới dữ liệu để xem trạng thái mới nhất từ Cardano Preprod."
                isCompact
              />
            </div>
          ) : (
            <table className="sv-table" role="table">
              <caption id="vault-table-caption" className="sr-only">
                Danh sách các Vault thuê bao và trạng thái thu phí
              </caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" style={{ width: "48px" }}>
                    <label className="sv-checkbox-hit">
                      <input
                        type="checkbox"
                        className="sv-checkbox"
                        aria-label="Chọn tất cả gói đủ điều kiện đang hiển thị"
                        checked={canCollect && allEligibleVisibleSelected}
                        disabled={!canCollect || eligibleVisibleKeys.length === 0}
                        onChange={toggleAllVisible}
                      />
                    </label>
                  </th>
                  <th role="columnheader">Hội viên</th>
                  <th role="columnheader">Hạng & Chu kỳ</th>
                  <th role="columnheader">Trạng thái</th>
                  <th role="columnheader" className="num">Số dư / min-UTxO</th>
                  <th role="columnheader" className="num">Phí kỳ tới</th>
                  <th role="columnheader" className="num">Thao tác</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {filtered.map(({ vault, status, msUntilDue }) => {
                  const isLocked = lockedVaultKeys.has(
                    vault.utxoKey.toLowerCase(),
                  );
                  const isEligible = status === "due_collectible";
                  const isSelected = selectedKeys.has(vault.utxoKey);
                  const tierUpgrading =
                    vault.classification.nextTier !== vault.tier;

                  return (
                    <tr
                      key={vault.utxoKey}
                      role="row"
                      data-selected={isSelected ? "true" : undefined}
                    >
                      <td role="cell" data-label="Chọn Batch">
                        <label className="sv-checkbox-hit">
                          <input
                            type="checkbox"
                            className="sv-checkbox"
                            aria-label={`Chọn Member #${vault.state.memberIndex} cho Batch Collect`}
                            checked={canCollect && isSelected}
                            disabled={!canCollect || !isEligible || isLocked}
                            onChange={() => toggleRow(vault.utxoKey)}
                          />
                        </label>
                      </td>
                      <th role="rowheader">
                        <Stack direction="horizontal" align="center" gap={1.5}>
                          <span className="tabular">
                            Member #{vault.state.memberIndex}
                          </span>
                          {isLocked ? (
                            <Lock
                              size={13}
                              strokeWidth={2}
                              aria-label="Đang chờ xác nhận"
                              style={{ color: "var(--color-text-info)" }}
                            />
                          ) : null}
                        </Stack>
                      </th>
                      <td role="cell" data-label="Hạng & Chu kỳ">
                        <Stack gap={0.5}>
                          <Badge
                            variant={tierVariant(vault.tier)}
                            label={getTierLabel(vault.tier)}
                          />
                          <Text type="supporting" color="secondary" hasTabularNumbers>
                            {tierUpgrading
                              ? `Kỳ ${vault.classification.nextCycle}: lên ${vault.classification.nextTier}`
                              : `Đã đóng ${vault.state.paidCycles} kỳ`}
                          </Text>
                        </Stack>
                      </td>
                      <td role="cell" data-label="Trạng thái">
                        <Stack gap={0.5}>
                          <Badge
                            variant={statusVariant(status)}
                            label={getStatusLabel(status)}
                          />
                          <Text type="supporting" color="secondary" hasTabularNumbers>
                            {msUntilDue === 0
                              ? `Quá hạn ${formatCountdown(Math.max(0, nowMs - vault.state.nextBilling))}`
                              : `Còn ${formatCountdown(msUntilDue)}`}
                          </Text>
                        </Stack>
                      </td>
                      <td role="cell" className="num" data-label="Số dư / min-UTxO">
                        <Stack gap={0.5} align="end">
                          <span className="tabular" style={{ fontWeight: 500 }}>
                            {formatAda(vault.balanceLovelace)} tADA
                          </span>
                          <span
                            className="tabular"
                            style={{
                              fontSize: "0.75rem",
                              color: "var(--color-text-secondary)",
                            }}
                          >
                            min-UTxO: {formatAdaCeil(vault.classification.minUtxoLovelace)}
                          </span>
                        </Stack>
                      </td>
                      <td role="cell" className="num" data-label="Phí kỳ tới">
                        <Stack gap={0.5} align="end">
                          <span className="tabular" style={{ fontWeight: 500 }}>
                            {formatAda(vault.classification.nextFeeLovelace)} tADA
                          </span>
                          {status === "due_insufficient" ? (
                            <span
                              className="tabular"
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--color-text-error)",
                              }}
                            >
                              Thiếu{" "}
                              {formatAdaCeil(vault.classification.shortfallLovelace)}{" "}
                              tADA
                            </span>
                          ) : (
                            <span
                              className="tabular"
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--color-text-secondary)",
                              }}
                            >
                              Kỳ {vault.classification.nextCycle}
                            </span>
                          )}
                        </Stack>
                      </td>
                      <td role="cell" className="num" data-label="Thao tác">
                        <Button
                          label={
                            isLocked
                              ? "Đang khóa..."
                              : isEligible
                                ? "Thu phí"
                                : status === "due_insufficient"
                                  ? "Thiếu số dư"
                                  : "Chưa đến hạn"
                          }
                          aria-label={
                            isLocked
                              ? `Member #${vault.state.memberIndex} đang khóa chờ xác nhận`
                              : isEligible
                                ? `Thu phí Member #${vault.state.memberIndex} (${formatAda(vault.classification.nextFeeLovelace)} tADA)`
                                : status === "due_insufficient"
                                  ? `Member #${vault.state.memberIndex} thiếu số dư`
                                  : `Member #${vault.state.memberIndex} chưa đến hạn`
                          }
                          variant={isEligible ? "secondary" : "ghost"}
                          size="sm"
                          icon={
                            isEligible && !isLocked ? (
                              <Zap size={13} strokeWidth={1.75} aria-hidden="true" />
                            ) : undefined
                          }
                          isDisabled={!canCollect || !isEligible || isLocked}
                          isLoading={isLocked}
                          onClick={() => void handleSingleCharge(vault)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        </div>
      </section>
    </Stack>
  );
}
