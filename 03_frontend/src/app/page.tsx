"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Users, LayoutDashboard } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { ProviderDashboard } from "@/components/ProviderDashboard";
import { SubscriberPortal } from "@/components/SubscriberPortal";
import { TxStatusTray } from "@/components/TxStatusTray";
import { WalletMenu } from "@/components/WalletMenu";
import { useWallet } from "@/hooks/use-wallet";
import { formatShortTimestamp, shortenAddress } from "@/lib/format";
import type { ChainStateResponse, FriendlyErrorPayload } from "@/lib/types";

type ActiveView = "subscriber" | "provider";

export default function HomePage() {
  const { address, wrongNetwork, collateral, refreshWallet, refreshingWallet } =
    useWallet();

  const [view, setView] = useState<ActiveView>("subscriber");
  const lastAutoRoutedAddressRef = useRef<string | null>(null);
  const [chain, setChain] = useState<ChainStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<FriendlyErrorPayload | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const fetchChainState = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch("/api/chain/state", { cache: "no-store" });
      const json = (await res.json()) as
        | ChainStateResponse
        | { error?: FriendlyErrorPayload };

      if (!res.ok || !("vaults" in json)) {
        const errPayload =
          ("error" in json && json.error) || {
            title: "Không tải được dữ liệu chuỗi",
            message: "API /api/chain/state trả về lỗi.",
            recovery: "Kiểm tra cấu hình Blockfrost và nhấn Làm mới.",
            raw: JSON.stringify(json),
          };
        setLoadError(errPayload);
      } else {
        setChain(json);
        setLoadError(null);
      }
    } catch (err) {
      setLoadError({
        title: "Không kết nối được API nội bộ",
        message: "Không thể truy vấn trạng thái Vault từ máy chủ Next.js.",
        recovery: "Kiểm tra server đang chạy và thử tải lại.",
        raw: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchChainState(false);
  }, [fetchChainState]);

  // Auto-switch once to Provider Dashboard when connecting the Provider wallet
  useEffect(() => {
    if (!address) {
      lastAutoRoutedAddressRef.current = null;
      return;
    }
    const providerAddress = chain?.deployment.providerAddress;
    if (!providerAddress) return;

    const normalizedAddr = address.toLowerCase();
    if (lastAutoRoutedAddressRef.current === normalizedAddr) return;
    lastAutoRoutedAddressRef.current = normalizedAddr;

    if (normalizedAddr === providerAddress.toLowerCase()) {
      setView("provider");
    }
  }, [address, chain?.deployment.providerAddress]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([
      fetchChainState(true),
      address ? refreshWallet() : Promise.resolve(),
    ]);
  }, [address, fetchChainState, refreshWallet]);

  // 1-second tick for live countdowns & automatic due-status reclassification
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="sv-page">
      <header className="sv-topbar">
        <div className="sv-topbar-inner">
          <div className="sv-brand">
            <img
              src="/aikenvault.svg"
              alt=""
              width={28}
              height={32}
              className="sv-brand-logo"
              aria-hidden="true"
            />
            <h1 className="sv-brand-title">Aiken Subscription Vault</h1>
            <Badge
              variant={chain?.mode === "live" ? "success" : "neutral"}
              label={
                chain?.mode === "live" ? "Preprod Live" : "Preprod Demo"
              }
            />
          </div>

          <div className="sv-nav-actions">
            <Button
              label="Làm mới"
              variant="ghost"
              size="md"
              isLoading={refreshing || refreshingWallet}
              icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => void handleRefreshAll()}
            />
            <WalletMenu />
          </div>
        </div>

        <nav className="sv-subnav" aria-label="Điều hướng chính">
          <div className="sv-subnav-inner">
            <div className="sv-tablist">
              <button
                type="button"
                className="sv-tab"
                aria-current={view === "subscriber" ? "page" : undefined}
                onClick={() => setView("subscriber")}
              >
                <Users size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Cổng Khách Hàng</span>
              </button>
              <button
                type="button"
                className="sv-tab"
                aria-current={view === "provider" ? "page" : undefined}
                onClick={() => setView("provider")}
              >
                <LayoutDashboard size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Bảng Điều Khiển Provider</span>
              </button>
            </div>

            {chain ? (
              <Text type="supporting" color="secondary" hasTabularNumbers>
                Cập nhật: {formatShortTimestamp(chain.fetchedAtMs)}
              </Text>
            ) : null}
          </div>
        </nav>
      </header>

      <main className="sv-main">
        {wrongNetwork ? (
          <Banner
            status="error"
            role="alert"
            title="Ví đang kết nối sai mạng Cardano"
            description="Giao thức chỉ hoạt động trên Cardano Preprod Testnet. Mọi thao tác ký giao dịch đã bị khóa cho đến khi bạn chuyển ví sang mạng Preprod."
            collapsible={false}
          />
        ) : address && !collateral ? (
          <Banner
            status="warning"
            role="status"
            title="Ví chưa có Collateral hợp lệ (>= 5 tADA)"
            description="Giao dịch Plutus V3 cần một UTxO thuần ADA tối thiểu 5 tADA làm thế chấp (không bị trừ nếu giao dịch thành công). Mở cài đặt ví để bật Collateral hoặc nạp thêm tối thiểu 5 tADA rồi bấm Làm mới ví."
            endContent={
              <Button
                label="Làm mới ví"
                variant="secondary"
                size="sm"
                isLoading={refreshingWallet}
                onClick={() => void refreshWallet()}
              />
            }
            collapsible={false}
          />
        ) : null}

        {chain && chain.mode === "demo" && chain.configMessage ? (
          <Banner
            status="info"
            title="Chế độ xem trước (chưa kết nối Preprod trực tiếp)"
            description={chain.configMessage}
            collapsible={false}
          />
        ) : null}

        {loadError ? (
          <Banner
            status="error"
            title={loadError.title}
            description={`${loadError.message} ${loadError.recovery}`}
            endContent={
              <Button
                label="Thử lại"
                variant="secondary"
                size="sm"
                onClick={() => void fetchChainState(true)}
              />
            }
            collapsible={false}
          />
        ) : null}

        <TxStatusTray nowMs={nowMs} />

        {loading || !chain ? (
          <Card padding={4}>
            <Stack gap={3}>
              <Skeleton width="35%" height={24} />
              <Skeleton width="100%" height={84} />
              <Skeleton width="100%" height={180} />
            </Stack>
          </Card>
        ) : view === "subscriber" ? (
          <SubscriberPortal
            chain={chain}
            nowMs={nowMs}
            onRefresh={() => fetchChainState(true)}
          />
        ) : (
          <ProviderDashboard
            chain={chain}
            nowMs={nowMs}
            onRefresh={() => fetchChainState(true)}
          />
        )}
      </main>

      <footer className="sv-footer">
        <div className="sv-footer-inner">
          <span>
            Cardano Preprod Testnet — Plutus V3 & CIP-68 Dynamic Membership
          </span>
          {chain ? (
            <span className="mono-data">
              Vault Policy: {shortenAddress(chain.deployment.vaultPolicyId, 10, 8)}
            </span>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
