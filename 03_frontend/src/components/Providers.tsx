"use client";

import React from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { WalletProvider } from "@/hooks/use-wallet";
import { TxTrackerProvider } from "@/hooks/use-tx-tracker";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Theme theme={neutralTheme} mode="light">
      <WalletProvider>
        <TxTrackerProvider>{children}</TxTrackerProvider>
      </WalletProvider>
    </Theme>
  );
}
