"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "@provablehq/aleo-wallet-adaptor-react";
import { WalletConnectButton } from "../../components/WalletConnectButton";
import { ApiError } from "../../lib/api";
import {
    claimWalletRoleWithBackend,
    getWalletRole,
    syncWalletRoleFromBackend,
    WalletRoleConflictError,
    type AppRole,
} from "../../lib/walletRole";

export default function SettingsPage() {
    const router = useRouter();
    const { address, connected } = useWallet();

    const [role, setRole] = useState<AppRole | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!connected || !address) {
            setRole(getWalletRole(null));
            return;
        }

        let active = true;
        setRole(getWalletRole(address));

        void syncWalletRoleFromBackend(address)
            .then((resolved) => {
                if (!active) return;
                setRole(resolved);
            })
            .catch(() => undefined);

        return () => {
            active = false;
        };
    }, [address, connected]);

    const switchRole = async (nextRole: AppRole) => {
        if (!connected || !address) {
            setError("Connect your wallet first to set a role.");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const lockedRole = await claimWalletRoleWithBackend(address, nextRole);
            setRole(lockedRole);
            router.push(lockedRole === "creator" ? "/creator-studio/dashboard" : "/discover");
        } catch (err) {
            if (err instanceof WalletRoleConflictError) {
                setRole(err.existingRole);
                setError(`This wallet is locked as ${err.existingRole}. Use a different wallet for ${err.requestedRole}.`);
            } else if (err instanceof ApiError) {
                setError(err.message);
            } else {
                setError((err as Error).message || "Failed to update wallet role.");
            }
        } finally {
            setLoading(false);
        }
    };

    const isCreatorLocked = role === "creator";
    const isFanLocked = role === "user";

    return (
        <main style={{ padding: "var(--s6) var(--s4)", maxWidth: 640, margin: "0 auto" }}>
            <div className="stack stack-2" style={{ marginBottom: "var(--s6)" }}>
                <p className="section__label">Account</p>
                <h1 style={{ fontSize: "2rem" }}>Settings</h1>
            </div>

            <div className="stack stack-4">
                <div className="card card--panel">
                    <p className="dashboard__panel-title">Wallet</p>
                    <p className="t-sm t-muted" style={{ marginBottom: "var(--s3)" }}>
                        Your wallet is your identity. No email or password required.
                    </p>
                    <WalletConnectButton />
                </div>

                <div className="card card--panel">
                    <p className="dashboard__panel-title">Wallet Role Lock</p>
                    <p className="t-sm t-muted" style={{ marginBottom: "var(--s3)" }}>
                        Current role: <strong style={{ color: "var(--c-text-1)" }}>{role === "creator" ? "Creator" : role === "user" ? "Fan" : "Not set"}</strong>
                    </p>
                    <p className="t-xs t-dim" style={{ marginBottom: "var(--s3)" }}>
                        Each wallet is isolated to one role. Use separate wallets for creator and fan actions.
                    </p>
                    <div className="row" style={{ gap: "var(--s2)" }}>
                        <button
                            className={`btn btn--sm ${isFanLocked ? "btn--primary" : "btn--secondary"}`}
                            onClick={() => void switchRole("user")}
                            disabled={loading || isCreatorLocked}
                        >
                            Lock as Fan
                        </button>
                        <button
                            className={`btn btn--sm ${isCreatorLocked ? "btn--primary" : "btn--secondary"}`}
                            onClick={() => void switchRole("creator")}
                            disabled={loading || isFanLocked}
                        >
                            Lock as Creator
                        </button>
                    </div>
                    {error && (
                        <p className="t-sm" style={{ marginTop: "var(--s2)", color: "var(--c-error)" }}>
                            {error}
                        </p>
                    )}
                </div>

                <div className="card card--panel">
                    <p className="dashboard__panel-title">Privacy</p>
                    <div className="stack stack-2">
                        {[
                            "Your wallet address is never stored on our servers.",
                            "Subscriptions are private records on the Aleo blockchain.",
                            "Sessions are ephemeral and cleared when you close the browser.",
                            "No analytics, no tracking, no cookies.",
                        ].map((item) => (
                            <div key={item} className="row row-2">
                                <span style={{ color: "var(--c-success)", fontSize: "0.875rem", flexShrink: 0 }}>OK</span>
                                <p className="t-sm t-muted">{item}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </main>
    );
}
