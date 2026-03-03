"use client";

import { AleoWalletProvider } from "@provablehq/aleo-wallet-adaptor-react";
import { LeoWalletAdapter } from "@provablehq/aleo-wallet-adaptor-leo";
import { PuzzleWalletAdapter } from "@provablehq/aleo-wallet-adaptor-puzzle";
import { FoxWalletAdapter } from "@provablehq/aleo-wallet-adaptor-fox";
import { SoterWalletAdapter } from "@provablehq/aleo-wallet-adaptor-soter";
import { Network } from "@provablehq/aleo-types";
import { DecryptPermission } from "@provablehq/aleo-wallet-adaptor-core";
import { ReactNode } from "react";
import { ShieldWalletAdapter } from "./adapters/ShieldWalletAdapter";

// Program IDs deployed on Aleo testnet
const PROGRAM_IDS = [
    "subscription_creator_xwnxp.aleo",
    "ppv_creator_xwnxp.aleo",
    "creator_registry_xwnxp.aleo",
];

const wallets = [
    new ShieldWalletAdapter(),
    new LeoWalletAdapter(),
    new PuzzleWalletAdapter({
        appName: "OnlyAleo",
        appDescription: "Privacy-first creator platform on Aleo",
        programIdPermissions: {
            [Network.TESTNET]: PROGRAM_IDS,
        },
    }),
    new FoxWalletAdapter(),
    new SoterWalletAdapter(),
];

export function WalletProviders({ children }: { children: ReactNode }) {
    return (
        <AleoWalletProvider
            wallets={wallets}
            network={Network.TESTNET}
            // Needed so transaction history/status resolution can map temporary wallet IDs
            // (e.g. shield_...) to final on-chain tx IDs (at1...).
            decryptPermission={DecryptPermission.OnChainHistory}
            programs={PROGRAM_IDS}
            autoConnect={false}
            onError={(error) => console.warn("Wallet error:", error)}
        >
            {children}
        </AleoWalletProvider>
    );
}
