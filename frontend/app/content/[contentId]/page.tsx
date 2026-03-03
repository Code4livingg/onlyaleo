"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useWallet } from "@provablehq/aleo-wallet-adaptor-react";
import { Network } from "@provablehq/aleo-types";
import {
  ApiError,
  createSession,
  fetchContentById,
  type ContentDetails,
  verifyPurchase,
} from "../../../lib/api";
import {
  executePaymentTransaction,
  isOnChainAleoTxId,
  pollExplorerForTxId,
  resolveExplorerTxId,
  waitForWalletExecution,
} from "../../../lib/aleoTransactions";
import { SessionBadge } from "../../../components/SessionBadge";
import { StreamingPlayer } from "../../../components/StreamingPlayer";

type PurchaseState = "idle" | "wallet" | "verifying" | "success";
type ProofState = "idle" | "wallet" | "verifying" | "success";

interface ContentPageProps {
  params: Promise<{ contentId: string }>;
}

interface RecordCandidate {
  value: string;
  synthetic: boolean;
}

const SUBSCRIPTION_PROGRAM_ID = "sub_pay_xwnxp.aleo";
const PPV_PROGRAM_ID = "ppv_pay_xwnxp.aleo";

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const recordCandidateStrings = (record: unknown): RecordCandidate[] => {
  if (typeof record === "string") {
    return [{ value: record, synthetic: false }];
  }

  if (!record || typeof record !== "object") {
    return [];
  }

  const candidate: RecordCandidate[] = [];
  const obj = record as Record<string, unknown>;

  const directStringKeys = ["plaintext", "recordPlaintext", "record", "value", "ciphertext"];
  for (const key of directStringKeys) {
    if (typeof obj[key] === "string") {
      candidate.push({ value: obj[key], synthetic: false });
    }
  }

  candidate.push({ value: JSON.stringify(record), synthetic: true });
  return candidate;
};

const pickRecordForField = (records: unknown[], fieldLabel: string, fieldLiteral: string): string => {
  const scored: Array<{ value: string; score: number }> = [];

  for (const record of records) {
    for (const candidate of recordCandidateStrings(record)) {
      const value = candidate.value;
      let score = 0;
      if (value.includes(fieldLiteral)) score += 2;
      if (value.includes(fieldLabel)) score += 1;
      if (candidate.synthetic) score -= 2;
      if (score > 0) {
        scored.push({ value, score });
      }
    }
  }

  if (scored.length === 0) {
    throw new Error("No compatible wallet record found for this content/creator.");
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0].value;
};

const runWithPendingRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
  const maxAttempts = 45;

  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      return await fn();
    } catch (error) {
      const shouldRetry = error instanceof ApiError && error.code === "TX_PENDING";
      const isLastAttempt = i === maxAttempts - 1;
      if (!shouldRetry || isLastAttempt) {
        throw error;
      }
      await wait(2000);
    }
  }

  throw new Error("Timed out waiting for on-chain confirmation.");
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

export default function ContentPage({ params }: ContentPageProps) {
  const { contentId } = use(params);
  const wallet = useWallet();
  const { connected, address, requestRecords, network } = wallet;

  const [content, setContent] = useState<ContentDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [purchaseState, setPurchaseState] = useState<PurchaseState>("idle");
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseTxId, setPurchaseTxId] = useState<string | null>(null);
  const [ppvPurchased, setPpvPurchased] = useState(false);

  const [proofState, setProofState] = useState<ProofState>("idle");
  const [proofError, setProofError] = useState<string | null>(null);
  const [proofTxId, setProofTxId] = useState<string | null>(null);

  const [sessionToken, setSessionToken] = useState<string | null>(null);

  useEffect(() => {
    fetchContentById(contentId)
      .then((data) => {
        setContent(data.content);
        setLoadError(null);
      })
      .catch((error) => {
        setLoadError((error as Error).message || "Failed to load content.");
      });
  }, [contentId]);

  const ppvPriceMicrocredits = Number(content?.ppvPriceMicrocredits ?? "0");
  const isPpvContent = ppvPriceMicrocredits > 0;

  const streamSrc = useMemo(() => {
    if (!sessionToken) return null;
    const base = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8080";
    return `${base}/api/content/${contentId}/stream?token=${encodeURIComponent(sessionToken)}`;
  }, [contentId, sessionToken]);

  const ensureWalletConnected = async (): Promise<void> => {
    if (!connected || !address) {
      throw new Error("Connect your Aleo wallet first.");
    }

    if (network !== Network.TESTNET) {
      const switched = await wallet.switchNetwork(Network.TESTNET);
      if (!switched && wallet.network !== Network.TESTNET) {
        throw new Error("Switch wallet network to Aleo testnet and try again.");
      }
    }
  };

  const onBuyPpv = async (): Promise<void> => {
    if (!content) return;

    setPurchaseError(null);
    setPurchaseTxId(null);

    try {
      await ensureWalletConnected();
      setPurchaseState("wallet");
      const walletTxId = await executePaymentTransaction({
        wallet,
        programId: PPV_PROGRAM_ID,
        functionName: "buy_content",
        fieldId: content.contentFieldId,
        priceMicrocredits: content.ppvPriceMicrocredits ?? "0",
        creatorAddress: content.creator.walletAddress,
      });

      setPurchaseTxId(walletTxId);
      setPurchaseState("verifying");

      const execution = await waitForWalletExecution(wallet, walletTxId);
      let chainTxId = await resolveExplorerTxId(wallet, PPV_PROGRAM_ID, walletTxId, {
        statusTxId: execution.chainTxId,
        attempts: 45,
        delayMs: 2000,
      });

      // Fallback: poll the Aleo explorer directly if the wallet can't resolve the temp ID
      if (!isOnChainAleoTxId(chainTxId)) {
        setPurchaseTxId(walletTxId);
        const explorerTxId = await pollExplorerForTxId(PPV_PROGRAM_ID, {
          attempts: 60,
          delayMs: 3000,
        });
        if (!explorerTxId) {
          throw new Error(
            "Transaction submitted but not yet confirmed on-chain. Check the Aleo explorer and retry.",
          );
        }
        chainTxId = explorerTxId;
      }

      setPurchaseTxId(chainTxId);
      await runWithPendingRetry(() =>
        verifyPurchase({
          kind: "ppv",
          txId: chainTxId,
          contentId: content.id,
          walletAddressHint: address ?? undefined,
        }),
      );

      setPpvPurchased(true);
      setPurchaseState("success");

      // Immediately create a session from the verified purchase tx — no separate ZK proof step needed
      setProofState("verifying");
      const session = await runWithPendingRetry(() =>
        createSession({
          mode: "ppv-direct",
          contentId: content.id,
          purchaseTxId: chainTxId,
          walletAddressHint: address ?? undefined,
        }),
      );
      setSessionToken(session.sessionToken);
      setProofState("success");
    } catch (error) {
      setPurchaseError(formatWalletError((error as Error).message || "PPV purchase failed."));
      setPurchaseState("idle");
      setProofState("idle");
    }
  };

  const onCreateAccessSession = async (): Promise<void> => {
    if (!content) return;

    setProofError(null);
    setProofTxId(null);

    try {
      await ensureWalletConnected();
      setProofState("verifying");

      if (isPpvContent) {
        if (!purchaseTxId || !isOnChainAleoTxId(purchaseTxId)) {
          throw new Error("Buy PPV access before generating a proof.");
        }

        const session = await runWithPendingRetry(() =>
          createSession({
            mode: "ppv-direct",
            contentId: content.id,
            purchaseTxId: purchaseTxId,
            walletAddressHint: address ?? undefined,
          }),
        );
        setSessionToken(session.sessionToken);
        setProofState("success");
        return;
      }

      // Subscription content — read the subscribe tx ID saved by the creator page
      const creatorHandle = content.creator.handle;
      let subscribeTxId: string | null = null;
      try {
        subscribeTxId = sessionStorage.getItem(`sub_tx_${creatorHandle}`);
      } catch {
        // sessionStorage unavailable
      }

      if (!subscribeTxId || !isOnChainAleoTxId(subscribeTxId)) {
        throw new Error(
          "No subscription found for this creator. Subscribe on the creator page first, then come back to access content.",
        );
      }

      const session = await runWithPendingRetry(() =>
        createSession({
          mode: "subscription-direct",
          creatorHandle,
          purchaseTxId: subscribeTxId as string,
          walletAddressHint: address ?? undefined,
        }),
      );
      setSessionToken(session.sessionToken);
      setProofState("success");
    } catch (error) {
      setProofError(formatWalletError((error as Error).message || "Failed to generate access proof."));
      setProofState("idle");
    }
  };

  if (loadError) {
    return (
      <main className="stream-page">
        <div className="card card--panel" style={{ width: "100%", maxWidth: 900 }}>
          <p className="t-sm t-error">{loadError}</p>
        </div>
      </main>
    );
  }

  if (!content) {
    return (
      <main className="stream-page">
        <div className="card card--panel" style={{ width: "100%", maxWidth: 900, textAlign: "center" }}>
          <div className="spinner" style={{ margin: "0 auto" }} />
          <p className="t-sm t-muted" style={{ marginTop: "var(--s2)" }}>
            Loading content...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="stream-page">
      <div className="stream-header">
        <div className="stack stack-1">
          <Link
            href={`/creator/${content.creator.handle}`}
            className="t-xs t-dim btn btn--ghost btn--sm"
            style={{ padding: 0, height: "auto" }}
          >
            Back to creator
          </Link>
          <h3>{content.title}</h3>
          <p className="t-sm t-muted">
            @{content.creator.handle}
            {isPpvContent
              ? ` · ${ppvPriceMicrocredits.toLocaleString()} microcredits PPV`
              : " · Subscription content"}
          </p>
        </div>
        <SessionBadge />
      </div>

      {streamSrc ? (
        <>
          <div className="stream-player-wrap">
            <StreamingPlayer src={streamSrc} />
          </div>
          <div className="card stream-controls">
            <p className="t-xs t-dim">Session active. Content stream is decrypted server-side per authorized scope.</p>
          </div>
        </>
      ) : (
        <div className="card" style={{ width: "100%", maxWidth: 900 }}>
          <p className="dashboard__panel-title" style={{ marginBottom: "var(--s3)" }}>
            Unlock Content
          </p>

          {isPpvContent ? (
            <div className="stack stack-2">
              <button
                type="button"
                className="btn btn--primary"
                onClick={onBuyPpv}
                disabled={purchaseState === "wallet" || purchaseState === "verifying" || purchaseState === "success"}
              >
                {purchaseState === "wallet" && "Generating PPV transaction proof..."}
                {purchaseState === "verifying" && "Verifying PPV transaction on-chain..."}
                {purchaseState === "success" && "PPV purchase confirmed"}
                {purchaseState === "idle" && "Buy PPV Access"}
              </button>

              {purchaseTxId ? (
                <p className="t-xs t-dim" style={{ wordBreak: "break-all" }}>
                  buy tx: {purchaseTxId}
                </p>
              ) : null}

              {purchaseError ? <p className="t-sm t-error">{purchaseError}</p> : null}

              <button
                type="button"
                className="btn btn--secondary"
                onClick={onCreateAccessSession}
                disabled={!ppvPurchased || proofState === "wallet" || proofState === "verifying"}
              >
                {proofState === "wallet" && "Generating ZK access proof..."}
                {proofState === "verifying" && "Verifying proof and creating session..."}
                {proofState === "success" && "Session Ready"}
                {proofState === "idle" && "Generate ZK Access Proof"}
              </button>
            </div>
          ) : (
            <div className="stack stack-2">
              <button
                type="button"
                className="btn btn--primary"
                onClick={onCreateAccessSession}
                disabled={proofState === "wallet" || proofState === "verifying"}
              >
                {proofState === "wallet" && "Generating membership proof..."}
                {proofState === "verifying" && "Verifying proof and creating session..."}
                {proofState === "success" && "Session Ready"}
                {proofState === "idle" && "Prove Subscription Membership"}
              </button>
            </div>
          )}

          {proofTxId ? (
            <p className="t-xs t-dim" style={{ marginTop: "var(--s2)", wordBreak: "break-all" }}>
              proof tx: {proofTxId}
            </p>
          ) : null}

          {proofError ? <p className="t-sm t-error">{proofError}</p> : null}
        </div>
      )}
    </main>
  );
}
