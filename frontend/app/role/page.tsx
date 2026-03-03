"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "@provablehq/aleo-wallet-adaptor-react";
import { ApiError } from "../../lib/api";
import { claimWalletRoleWithBackend, WalletRoleConflictError } from "../../lib/walletRole";

export default function RolePage() {
    const router = useRouter();
    const { address, connected } = useWallet();
    const [error, setError] = useState<string | null>(null);

    const choose = async (role: "user" | "creator") => {
        if (!connected || !address) {
            setError("Connect your wallet first. Role lock is wallet-specific.");
            return;
        }

        try {
            await claimWalletRoleWithBackend(address, role);
            setError(null);
            router.push(role === "creator" ? "/creator-studio/onboarding" : "/discover");
        } catch (err) {
            if (err instanceof WalletRoleConflictError) {
                setError(`This wallet is locked as ${err.existingRole}. Use a different wallet for ${err.requestedRole}.`);
                return;
            }
            if (err instanceof ApiError) {
                setError(err.message);
                return;
            }
            setError((err as Error).message || "Failed to set wallet role.");
        }
    };

    return (
        <main className="section" style={{ minHeight: "calc(100vh - 60px)", display: "flex", alignItems: "center" }}>
            <div className="container">
                <div className="stack stack-4" style={{ textAlign: "center", maxWidth: 640, margin: "0 auto" }}>
                    <div className="stack stack-2">
                        <p className="section__label">Welcome</p>
                        <h2>How will you use OnlyAleo?</h2>
                        <p className="t-muted">Choose your wallet role. Each wallet is locked to one role.</p>
                    </div>

                    {error && (
                        <div className="card card--panel">
                            <p className="t-sm" style={{ color: "var(--c-error)" }}>{error}</p>
                        </div>
                    )}

                    <div className="role-grid">
                        <button className="role-card" onClick={() => void choose("user")} id="role-fan">
                            <span className="role-card__icon">O</span>
                            <span className="role-card__title">I&apos;m a Fan</span>
                            <span className="role-card__desc">
                                Discover and subscribe to creators privately. Access exclusive content with zero-knowledge proofs.
                            </span>
                        </button>

                        <button className="role-card" onClick={() => void choose("creator")} id="role-creator">
                            <span className="role-card__icon">*</span>
                            <span className="role-card__title">I&apos;m a Creator</span>
                            <span className="role-card__desc">
                                Publish encrypted content. Earn privately. Your subscribers are invisible to everyone.
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </main>
    );
}
