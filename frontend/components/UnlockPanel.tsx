"use client";

import { useState } from "react";
import { generateContentProof, generateSubscriptionProof } from "../lib/wallet";
import { ProofLoadingOverlay } from "./ProofLoadingOverlay";
import { GlassButton } from "./GlassButton";

interface UnlockPanelProps {
  mode: "subscription" | "ppv";
  resourceId: string;
  onSessionIssued: (token: string) => void;
}

export function UnlockPanel({ mode, resourceId, onSessionIssued }: UnlockPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUnlock = async () => {
    setLoading(true);
    setError(null);

    try {
      const proof =
        mode === "subscription"
          ? await generateSubscriptionProof({ resourceId })
          : await generateContentProof({ resourceId });

      const endpoint =
        mode === "subscription" ? "/api/access/unlock/subscription" : "/api/access/unlock/content";

      const base = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8080";
      const response = await fetch(`${base}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: "placeholder",
          [mode === "subscription" ? "creatorId" : "contentId"]: resourceId,
          proof,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to unlock");
      }

      const data = await response.json();
      onSessionIssued(data.sessionToken);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="stack">
      <ProofLoadingOverlay visible={loading} />
      <GlassButton onClick={handleUnlock} disabled={loading} variant="primary">
        {mode === "subscription" ? "Unlock Membership" : "Unlock Content"}
      </GlassButton>
      {error ? <p className="text-sm text-error">{error}</p> : null}
    </div>
  );
}
