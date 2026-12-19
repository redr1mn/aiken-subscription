"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BrowserWallet, UTxO, Wallet } from "@meshsdk/core";

export const PREPROD_NETWORK_ID = 0;

export interface WalletContextValue {
  installedWallets: Wallet[];
  wallet: Wallet | null;
  address: string | null;
  walletKey: string | null;
  networkId: number | null;
  wrongNetwork: boolean;
  lovelace: string;
  utxos: UTxO[];
  collateral: UTxO | null;
  heldUnits: Set<string>;
  connecting: boolean;
  refreshingWallet: boolean;
  walletError: string | null;
  connect: (walletId: string) => Promise<boolean>;
  disconnect: () => void;
  refreshWallet: () => Promise<void>;
  signTx: (unsignedTxHex: string) => Promise<string>;
  clearWalletError: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

const MIN_COLLATERAL_LOVELACE = 5_000_000n;

function pickCollateral(utxos: UTxO[]): UTxO | null {
  const pureAda = utxos
    .filter((u) => u.output.amount.length === 1 && u.output.amount[0].unit === "lovelace")
    .sort((a, b) => {
      const qa = BigInt(a.output.amount[0].quantity);
      const qb = BigInt(b.output.amount[0].quantity);
      if (qa < qb) return -1;
      if (qa > qb) return 1;
      return 0;
    });

  // Strictly require a pure-ADA UTxO >= 5 tADA so UI never reports tiny UTxOs as ready collateral
  return (
    pureAda.find(
      (u) => BigInt(u.output.amount[0].quantity) >= MIN_COLLATERAL_LOVELACE,
    ) ?? null
  );
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [installedWallets, setInstalledWallets] = useState<Wallet[]>([]);
  const [browserWallet, setBrowserWallet] = useState<BrowserWallet | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [walletKey, setWalletKey] = useState<string | null>(null);
  const [networkId, setNetworkId] = useState<number | null>(null);
  const [lovelace, setLovelace] = useState<string>("0");
  const [utxos, setUtxos] = useState<UTxO[]>([]);
  const [collateral, setCollateral] = useState<UTxO | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [refreshingWallet, setRefreshingWallet] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const connectionEpochRef = useRef(0);
  const lastAutoSyncMsRef = useRef(0);

  useEffect(() => {
    let active = true;
    async function discover() {
      try {
        const { BrowserWallet: MeshBrowserWallet } = await import("@meshsdk/core");
        if (!active) return;
        const list = MeshBrowserWallet.getInstalledWallets();
        setInstalledWallets(list);
      } catch {
        if (active) setInstalledWallets([]);
      }
    }
    discover();
    return () => {
      active = false;
    };
  }, []);

  const syncWalletSnapshot = useCallback(
    async (bw: BrowserWallet, expectedEpoch: number) => {
      const [netId, changeAddr, fetchedUtxos, balanceStr] = await Promise.all([
        bw.getNetworkId(),
        bw.getChangeAddress(),
        bw.getUtxos(),
        bw.getLovelace(),
      ]);

      let walletCollateral: UTxO | null = null;
      try {
        const fromWallet = await bw.getCollateral();
        if (fromWallet && fromWallet.length > 0) {
          walletCollateral = fromWallet[0];
        }
      } catch {
        walletCollateral = null;
      }

      let rewardAddr: string | null = null;
      try {
        const rewards = await bw.getRewardAddresses();
        rewardAddr = rewards?.[0]?.toLowerCase() ?? null;
      } catch {
        rewardAddr = null;
      }

      // Discard stale snapshot if user disconnected or switched wallets mid-flight
      if (connectionEpochRef.current !== expectedEpoch) return false;

      setNetworkId(netId);
      setAddress(changeAddr);
      setWalletKey(rewardAddr || changeAddr.toLowerCase());
      setUtxos(fetchedUtxos);
      setLovelace(balanceStr || "0");
      setCollateral(walletCollateral ?? pickCollateral(fetchedUtxos));
      return true;
    },
    [],
  );

  const connect = useCallback(
    async (walletId: string): Promise<boolean> => {
      const epoch = ++connectionEpochRef.current;
      setConnecting(true);
      setWalletError(null);
      try {
        const { BrowserWallet: MeshBrowserWallet } = await import("@meshsdk/core");
        const list = MeshBrowserWallet.getInstalledWallets();
        setInstalledWallets(list);
        const target = list.find(
          (w) => w.id === walletId || w.name.toLowerCase() === walletId.toLowerCase(),
        );
        const bw = await MeshBrowserWallet.enable(target?.id ?? walletId);
        const applied = await syncWalletSnapshot(bw, epoch);
        if (!applied) return false;
        setBrowserWallet(bw);
        setWallet(
          target ?? {
            id: walletId,
            name: walletId,
            icon: "",
            version: "",
          },
        );
        lastAutoSyncMsRef.current = Date.now();
        return true;
      } catch (err) {
        if (connectionEpochRef.current !== epoch) return false;
        const msg = err instanceof Error ? err.message : String(err);
        const lower = msg.toLowerCase();
        setWalletError(
          lower.includes("declined") || lower.includes("reject")
            ? "Bạn đã từ chối kết nối ví CIP-30. Hãy thử kết nối lại và bấm chấp nhận trên ví."
            : `Không thể kết nối ví: ${msg}`,
        );
        return false;
      } finally {
        if (connectionEpochRef.current === epoch) {
          setConnecting(false);
        }
      }
    },
    [syncWalletSnapshot],
  );

  const disconnect = useCallback(() => {
    connectionEpochRef.current += 1;
    setBrowserWallet(null);
    setWallet(null);
    setAddress(null);
    setWalletKey(null);
    setNetworkId(null);
    setLovelace("0");
    setUtxos([]);
    setCollateral(null);
    setRefreshingWallet(false);
    setWalletError(null);
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!browserWallet) return;
    const epoch = connectionEpochRef.current;
    setRefreshingWallet(true);
    try {
      const applied = await syncWalletSnapshot(browserWallet, epoch);
      if (applied) {
        setWalletError(null);
        lastAutoSyncMsRef.current = Date.now();
      }
    } catch (err) {
      if (connectionEpochRef.current === epoch) {
        const msg = err instanceof Error ? err.message : String(err);
        setWalletError(`Không thể làm mới số dư ví: ${msg}`);
      }
    } finally {
      if (connectionEpochRef.current === epoch) {
        setRefreshingWallet(false);
      }
    }
  }, [browserWallet, syncWalletSnapshot]);

  // Re-sync wallet snapshot when returning to the tab so network/account/NFT changes reflect automatically
  useEffect(() => {
    if (!browserWallet) return;
    const handleResume = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastAutoSyncMsRef.current < 3_000) return;
      lastAutoSyncMsRef.current = Date.now();
      void syncWalletSnapshot(browserWallet, connectionEpochRef.current).catch(
        () => {
          // Silent background sync; explicit Refresh surfaces any error
        },
      );
    };
    window.addEventListener("focus", handleResume);
    document.addEventListener("visibilitychange", handleResume);
    return () => {
      window.removeEventListener("focus", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [browserWallet, syncWalletSnapshot]);

  const signTx = useCallback(
    async (unsignedTxHex: string) => {
      if (!browserWallet) {
        throw new Error("Ví CIP-30 chưa được kết nối.");
      }
      if (networkId !== PREPROD_NETWORK_ID) {
        throw new Error("Wrong network: Vui lòng chuyển ví sang Cardano Preprod Testnet.");
      }
      const signed = await browserWallet.signTx(unsignedTxHex, true);
      if (!signed) {
        throw new Error("User declined to sign transaction.");
      }
      return signed;
    },
    [browserWallet, networkId],
  );

  const heldUnits = useMemo(() => {
    const units = new Set<string>();
    for (const u of utxos) {
      for (const a of u.output.amount) {
        if (a.unit !== "lovelace" && Number(a.quantity) >= 1) {
          units.add(a.unit);
        }
      }
    }
    return units;
  }, [utxos]);

  const wrongNetwork = networkId !== null && networkId !== PREPROD_NETWORK_ID;

  const value = useMemo<WalletContextValue>(
    () => ({
      installedWallets,
      wallet,
      address,
      walletKey,
      networkId,
      wrongNetwork,
      lovelace,
      utxos,
      collateral,
      heldUnits,
      connecting,
      refreshingWallet,
      walletError,
      connect,
      disconnect,
      refreshWallet,
      signTx,
      clearWalletError: () => setWalletError(null),
    }),
    [
      installedWallets,
      wallet,
      address,
      walletKey,
      networkId,
      wrongNetwork,
      lovelace,
      utxos,
      collateral,
      heldUnits,
      connecting,
      refreshingWallet,
      walletError,
      connect,
      disconnect,
      refreshWallet,
      signTx,
    ],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used inside WalletProvider.");
  }
  return ctx;
}
