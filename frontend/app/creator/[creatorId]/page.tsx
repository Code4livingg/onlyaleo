"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useWallet } from "@provablehq/aleo-wallet-adaptor-react";
import { Network } from "@provablehq/aleo-types";
import { ApiError, fetchCreatorByHandle, type CreatorWithContent, verifyPurchase } from "../../../lib/api";
import {
  claimWalletRoleWithBackend,
  getWalletRole,
  syncWalletRoleFromBackend,
  WalletRoleConflictError,
  type AppRole,
} from "../../../lib/walletRole";
import {
  executePaymentTransaction,
  isOnChainAleoTxId,
  pollExplorerForTxId,
  resolveExplorerTxId,
  waitForWalletExecution,
} from "../../../lib/aleoTransactions";
import { LockedContentCard } from "../../../components/LockedContentCard";

interface CreatorPageProps {
  params: Promise<{ creatorId: string }>;
}

type SubscribeState = "idle" | "wallet" | "verifying" | "success";

const SUBSCRIPTION_PROGRAM_ID = "sub_pay_xwnxp.aleo";

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const formatCredits = (microcredits: string | null): string => {
  const value = Number(microcredits ?? "0");
  return `${(value / 1_000_000).toFixed(2)} credits / month`;
};

const formatWalletError = (message: string): string => {
  if (/no selected account/i.test(message)) {
    return "Wallet account is not selected. Open wallet extension, select account, reconnect, and retry.";
  }
  if (/failed to execute transaction/i.test(message)) {
    return `${message}. Reconnect wallet and confirm the account has enough testnet balance for fees.`;
  }
  return message;
};

const verifySubscriptionWithRetry = async (
  txId: string,
  creatorHandle: string,
  walletAddressHint?: string,
): Promise<void> => {
  const maxAttempts = 60;

  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      await verifyPurchase({
        kind: "subscription",
        txId,
        creatorHandle,
        walletAddressHint,
      });
      return;
    } catch (error) {
      const shouldRetry = error instanceof ApiError && error.code === "TX_PENDING";
      const isLastAttempt = i === maxAttempts - 1;
      if (!shouldRetry || isLastAttempt) {
        throw error;
      }
      await wait(3000);
    }
  }
};

function accentColor(handle: string): string {
  const palette = ["#7c6fcd", "#4e9ea3", "#8a7fbd", "#5a9e72", "#9e7a4e", "#6a7fbd", "#a07090"];
  let hash = 0;
  for (let i = 0; i < handle.length; i += 1) {
    hash = handle.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

function getInitials(creator: CreatorWithContent): string {
  const name = creator.displayName ?? creator.handle;
  return name
    .split(/\s+/)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .slice(0, 2)
    .join("");
}

export default function CreatorPage({ params }: CreatorPageProps) {
  const { creatorId } = use(params);
  const wallet = useWallet();
  const { connected, address, network } = wallet;

  const [creator, setCreator] = useState<CreatorWithContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subscribeState, setSubscribeState] = useState<SubscribeState>("idle");
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [subscribeTxId, setSubscribeTxId] = useState<string | null>(null);
  const [hasSubscription, setHasSubscription] = useState(false);
  const [walletRole, setWalletRole] = useState<AppRole | null>(null);

  useEffect(() => {
    fetchCreatorByHandle(creatorId)
      .then((data) => {
        setCreator(data.creator);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          setError(err.message);
          return;
        }
        setError("Creator not found or server unavailable.");
      });
  }, [creatorId]);

  useEffect(() => {
    if (!address) {
      setWalletRole(getWalletRole(null));
      return;
    }

    setWalletRole(getWalletRole(address));
    void syncWalletRoleFromBackend(address)
      .then((remoteRole) => {
        setWalletRole(remoteRole);
      })
      .catch(() => undefined);
  }, [address]);

  const canAccessContent = useMemo(() => {
    if (!creator) return false;
    const subscriptionPrice = Number(creator.subscriptionPriceMicrocredits ?? "0");
    return subscriptionPrice === 0 || hasSubscription;
  }, [creator, hasSubscription]);

  const onSubscribe = async (): Promise<void> => {
    if (!creator) return;

    if (!connected || !address) {
      setSubscribeError("Connect your Aleo wallet before subscribing.");
      return;
    }

    if (walletRole === "creator") {
      setSubscribeError("Creator wallets cannot subscribe. Connect a fan wallet.");
      return;
    }

    if (network !== Network.TESTNET) {
      try {
        const switched = await wallet.switchNetwork(Network.TESTNET);
        if (!switched && wallet.network !== Network.TESTNET) {
          throw new Error("Switch wallet network to Aleo testnet and try again.");
        }
      } catch {
        setSubscribeError("Switch wallet network to Aleo testnet and try again.");
        return;
      }
    }

    setSubscribeError(null);
    setSubscribeTxId(null);

    try {
      setSubscribeState("wallet");
      const walletTxId = await executePaymentTransaction({
        wallet,
        programId: SUBSCRIPTION_PROGRAM_ID,
        functionName: "pay_and_subscribe",
        fieldId: creator.creatorFieldId,
        priceMicrocredits: creator.subscriptionPriceMicrocredits ?? "0",
        creatorAddress: creator.walletAddress,
      });

      setSubscribeTxId(walletTxId);
      setSubscribeState("verifying");

      const execution = await waitForWalletExecution(wallet, walletTxId, {
        attempts: 45,
        delayMs: 2000,
      });

      let chainTxId = await resolveExplorerTxId(wallet, SUBSCRIPTION_PROGRAM_ID, walletTxId, {
        statusTxId: execution.chainTxId,
        attempts: 45,
        delayMs: 2000,
      });

      // Fallback: if the wallet couldn't resolve a real at1... ID (e.g. Shield returns shield_*),
      // poll the Aleo explorer API directly until the tx appears on-chain.
      if (!isOnChainAleoTxId(chainTxId)) {
        setSubscribeTxId(walletTxId); // show temp ID while waiting
        const explorerTxId = await pollExplorerForTxId(SUBSCRIPTION_PROGRAM_ID, {
          attempts: 60,
          delayMs: 3000,
        });
        if (!explorerTxId) {
          throw new Error(
            "Transaction was submitted but could not be confirmed on-chain. Check the Aleo explorer and retry verification if needed.",
          );
        }
        chainTxId = explorerTxId;
      }

      setSubscribeTxId(chainTxId);
      await verifySubscriptionWithRetry(chainTxId, creator.handle, address);
      await claimWalletRoleWithBackend(address, "user");

      // Persist the subscribe tx ID so the content page can open a session without a separate prove_ call
      try {
        sessionStorage.setItem(`sub_tx_${creator.handle}`, chainTxId);
      } catch {
        // sessionStorage may be unavailable in some environments
      }

      setHasSubscription(true);
      setSubscribeState("success");
    } catch (err) {
      if (err instanceof WalletRoleConflictError) {
        setSubscribeError(`This wallet is locked as ${err.existingRole}. Use a different wallet for ${err.requestedRole}.`);
        setSubscribeState("idle");
        return;
      }
      if (err instanceof ApiError) {
        setSubscribeError(err.message);
        setSubscribeState("idle");
        return;
      }
      const message = formatWalletError((err as Error).message || "Subscription transaction failed.");
      setSubscribeError(message);
      setSubscribeState("idle");
    }
  };

  if (error) {
    return (
      <main className="creator-page">
        <div className="card card--panel">
          <p className="t-error t-sm">{error}</p>
        </div>
      </main>
    );
  }

  if (!creator) {
    return (
      <main className="creator-page">
        <div className="card card--panel" style={{ textAlign: "center", padding: "var(--s8)" }}>
          <div className="spinner" style={{ margin: "0 auto" }} />
          <p className="t-muted t-sm" style={{ marginTop: "var(--s3)" }}>
            Loading creator...
          </p>
        </div>
      </main>
    );
  }

  const color = accentColor(creator.handle);
  const initials = getInitials(creator);
  const subscriptionLabel = formatCredits(creator.subscriptionPriceMicrocredits);

  return (
    <main className="creator-page">
      <div className="card creator-hero" style={{ marginBottom: "var(--s6)" }}>
        <div className="creator-hero__inner">
          <div
            className="creator-hero__avatar"
            style={{
              background: `radial-gradient(circle at 35% 35%, ${color}33, ${color}11)`,
              border: `1px solid ${color}44`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1rem",
              fontWeight: 600,
              color,
              letterSpacing: "0.04em",
            }}
          >
            {initials}
          </div>
          <div className="stack stack-2">
            <div className="stack stack-1">
              <span className="t-xs t-dim" style={{ letterSpacing: "0.08em", textTransform: "uppercase" }}>
                @{creator.handle}
                {creator.isVerified ? " · Verified" : ""}
              </span>
              <h2>{creator.displayName ?? creator.handle}</h2>
            </div>
            {creator.bio ? <p className="t-sm t-muted">{creator.bio}</p> : null}
            <div className="row row-2">
              <span className="badge badge--locked">Private Channel</span>
            </div>
          </div>
        </div>
      </div>

      <div className="creator-content-grid">
        <div className="stack stack-4">
          <div>
            <p className="dashboard__panel-title">
              Content {creator.contents.length > 0 ? `· ${creator.contents.length} items` : ""}
            </p>
            {creator.contents.length === 0 ? (
              <div className="card card--panel" style={{ textAlign: "center", padding: "var(--s6)" }}>
                <p className="t-muted t-sm">No content published yet.</p>
              </div>
            ) : (
              <div className="grid-2" style={{ gap: "var(--s3)" }}>
                {creator.contents.map((item) => {
                  const card = <LockedContentCard title={item.title} locked={!canAccessContent} />;
                  if (!canAccessContent) {
                    return <div key={item.id}>{card}</div>;
                  }
                  return (
                    <Link key={item.id} href={`/content/${item.id}`} style={{ textDecoration: "none" }}>
                      {card}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="stack stack-3">
          <div className="card card--panel">
            <p className="dashboard__panel-title">Membership</p>
            <div className="stack stack-1" style={{ marginBottom: "var(--s3)" }}>
              <span className="t-xs t-dim">Subscription price</span>
              <span className="t-lg" style={{ fontFamily: "var(--font-serif)", color }}>
                {subscriptionLabel}
              </span>
              <span className="t-xs t-dim">Program: {SUBSCRIPTION_PROGRAM_ID}</span>
            </div>
            <p className="t-sm t-muted" style={{ marginBottom: "var(--s3)" }}>
              Subscription ownership is private on Aleo. We only store a hashed wallet reference after on-chain
              verification.
            </p>

            <button
              type="button"
              className="btn btn--primary"
              onClick={onSubscribe}
              disabled={subscribeState === "wallet" || subscribeState === "verifying" || walletRole === "creator"}
              style={{ width: "100%" }}
            >
              {walletRole === "creator" && "Creator wallet locked"}
              {subscribeState === "wallet" && "Generating proof in wallet..."}
              {subscribeState === "verifying" && "Waiting for chain confirmation..."}
              {subscribeState === "success" && "Subscribed"}
              {subscribeState === "idle" && walletRole !== "creator" && "Subscribe"}
            </button>

            {subscribeTxId ? (
              <p className="t-xs t-dim" style={{ marginTop: "var(--s2)", wordBreak: "break-all" }}>
                tx: {subscribeTxId}
              </p>
            ) : null}

            {subscribeState === "success" ? (
              <p className="t-sm t-success" style={{ marginTop: "var(--s2)" }}>
                Subscription confirmed on-chain.
              </p>
            ) : null}

            {subscribeError ? (
              <p className="t-sm t-error" style={{ marginTop: "var(--s2)" }}>
                {subscribeError}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
