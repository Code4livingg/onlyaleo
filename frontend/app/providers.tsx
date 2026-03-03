"use client";

import { useCallback, useMemo } from "react";
import { WalletProvider } from "@demox-labs/aleo-wallet-adapter-react";
import { WalletModalProvider } from "@demox-labs/aleo-wallet-adapter-reactui";
import { DecryptPermission, WalletAdapterNetwork, type WalletError } from "@demox-labs/aleo-wallet-adapter-base";
import {
  FoxWalletAdapter,
  LeoWalletAdapter,
  PuzzleWalletAdapter,
  SoterWalletAdapter,
} from "aleo-adapters";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const programs = useMemo(
    () => ["subscription_creator_xwnxp.aleo", "ppv_creator_xwnxp.aleo", "creator_registry_xwnxp.aleo"],
    [],
  );

  const wallets = useMemo(
    () => [
      new LeoWalletAdapter({ appName: "OnlyAleo" }),
      new FoxWalletAdapter(),
      new SoterWalletAdapter(),
      new PuzzleWalletAdapter({
        appName: "OnlyAleo",
        programIdPermissions: {
          [WalletAdapterNetwork.TestnetBeta]: programs,
        },
      }),
    ],
      [programs],
  );

  const onWalletError = useCallback((error: WalletError) => {
    // The wallet adapter emits errors for normal user flows (deny permission, reject request, etc).
    // Next.js dev overlay treats `console.error` as a runtime error and blocks the UI, so log as a warning.
    console.warn(error);
  }, []);

  return (
    <WalletProvider
      wallets={wallets}
      autoConnect
      // Required for `requestRecordPlaintexts` / `requestTransactionHistory`.
      decryptPermission={DecryptPermission.OnChainHistory}
      network={WalletAdapterNetwork.TestnetBeta}
      programs={programs}
      onError={onWalletError}
    >
      <WalletModalProvider>{children}</WalletModalProvider>
    </WalletProvider>
  );
}
