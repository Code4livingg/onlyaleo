"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@demox-labs/aleo-wallet-adapter-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8080";

type FeedCreator = {
  id: string;
  creatorFieldId: string;
  handle: string;
  displayName: string | null;
  bio: string | null;
  subscriptionPriceMicrocredits: string;
  isVerified: boolean;
};

type FeedContent = {
  id: string;
  contentFieldId: string;
  title: string;
  description: string | null;
  kind: "VIDEO" | "IMAGE";
  ppvPriceMicrocredits: string;
  creator: {
    handle: string;
    displayName: string | null;
    creatorFieldId: string;
    isVerified: boolean;
  };
};

export default function UserDashboardPage() {
  const { connected, publicKey, requestRecordPlaintexts } = useWallet();

  const [feedCreators, setFeedCreators] = useState<FeedCreator[]>([]);
  const [feedContents, setFeedContents] = useState<FeedContent[]>([]);
  const [status, setStatus] = useState<string>("");

  const walletAddress = useMemo(() => (connected ? publicKey : null), [connected, publicKey]);

  useEffect(() => {
    const run = async () => {
      const res = await fetch(`${API_BASE}/api/discover/feed`);
      const payload = (await res.json()) as { creators: FeedCreator[]; contents: FeedContent[] };
      setFeedCreators(payload.creators);
      setFeedContents(payload.contents);
    };

    run().catch((e) => setStatus((e as Error).message));
  }, []);

  const onLoadSubscriptionRecords = async () => {
    try {
      setStatus("Loading subscription records from wallet...");
      if (!walletAddress) throw new Error("Connect wallet first");
      if (!requestRecordPlaintexts) throw new Error("Selected wallet does not support requestRecordPlaintexts");

      const records = await requestRecordPlaintexts("subscription_creator_xwnxp.aleo");
      setStatus(`Loaded ${records.length} decrypted subscription records (local wallet view).`);
    } catch (e) {
      const message = (e as Error)?.message ?? String(e);
      if (/permission not granted/i.test(message)) {
        setStatus(
          "Wallet permission not granted. Disconnect and reconnect, then approve the 'OnChainHistory' permission.",
        );
        return;
      }
      setStatus(message);
    }
  };

  const onLoadPpvRecords = async () => {
    try {
      setStatus("Loading PPV records from wallet...");
      if (!walletAddress) throw new Error("Connect wallet first");
      if (!requestRecordPlaintexts) throw new Error("Selected wallet does not support requestRecordPlaintexts");

      const records = await requestRecordPlaintexts("ppv_creator_xwnxp.aleo");
      setStatus(`Loaded ${records.length} decrypted PPV records (local wallet view).`);
    } catch (e) {
      const message = (e as Error)?.message ?? String(e);
      if (/permission not granted/i.test(message)) {
        setStatus(
          "Wallet permission not granted. Disconnect and reconnect, then approve the 'OnChainHistory' permission.",
        );
        return;
      }
      setStatus(message);
    }
  };

  return (
    <main className="stack">
      <section className="hero stack">
        <p>User Dashboard</p>
        <h2>Browse and unlock privately</h2>
        <p>Your subscriptions and purchases can be listed locally from your wallet records.</p>
      </section>

      <section className="grid">
        <article className="card stack">
          <h3>Creators</h3>
          {feedCreators.slice(0, 8).map((c) => (
            <div key={c.id} className="stack">
              <strong>@{c.handle}</strong>
              <p>{c.displayName ?? ""}</p>
              <Link href={`/creator/${c.handle}`}>Open</Link>
            </div>
          ))}
        </article>

        <article className="card stack">
          <h3>Latest Content</h3>
          {feedContents.slice(0, 8).map((c) => (
            <div key={c.id} className="stack">
              <strong>{c.title}</strong>
              <p>@{c.creator.handle}</p>
              <Link href={`/content/${c.id}`}>Open</Link>
            </div>
          ))}
        </article>

        <article className="card stack">
          <h3>My Private Records</h3>
          <button onClick={onLoadSubscriptionRecords}>Load subscription records</button>
          <button className="secondary" onClick={onLoadPpvRecords}>
            Load PPV records
          </button>
          <p>Records are decrypted in-wallet (not publicly visible).</p>
        </article>
      </section>

      <section className="card stack">
        <h3>Status</h3>
        <p>{status || "(idle)"}</p>
      </section>
    </main>
  );
}
