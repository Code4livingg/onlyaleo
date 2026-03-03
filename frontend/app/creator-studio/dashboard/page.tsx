"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatCard } from "../../../components/StatCard";
import { useWallet } from "@provablehq/aleo-wallet-adaptor-react";
import { fetchCreatorByWallet, type CreatorWithContent } from "../../../lib/api";

export default function CreatorDashboardPage() {
    const { address } = useWallet();
    const [creator, setCreator] = useState<CreatorWithContent | null>(null);
    const [handle, setHandle] = useState<string | null>(null);

    useEffect(() => {
        const hydrateCreator = async () => {
            if (!address) {
                setCreator(null);
                setHandle(null);
                return;
            }

            try {
                const data = await fetchCreatorByWallet(address);
                setCreator(data.creator);
                setHandle(data.creator.handle);
                localStorage.setItem("onlyaleo_creator_handle", data.creator.handle);
            } catch {
                setCreator(null);
                setHandle(null);
            }
        };

        void hydrateCreator();
    }, [address]);

    const publishedCount = creator?.contents.filter((c) => c.isPublished).length ?? 0;
    const totalContent = creator?.contents.length ?? 0;

    return (
        <div className="stack stack-6" style={{ padding: "var(--s4) 0" }}>
            {/* Header */}
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--s3)" }}>
                <div className="stack stack-1">
                    <p className="section__label">Creator Studio</p>
                    <h1 style={{ fontSize: "1.75rem" }}>
                        {creator ? `Welcome back, ${creator.displayName ?? creator.handle}` : "Dashboard"}
                    </h1>
                </div>
                <Link href="/creator-studio/upload" className="btn btn--primary btn--sm" id="dashboard-upload-btn">
                    ⊕ Upload Content
                </Link>
            </div>

            {/* Stats */}
            <div className="stats-grid">
                <StatCard label="Total Content" value={totalContent} sub="items uploaded" />
                <StatCard label="Published" value={publishedCount} sub="visible to subscribers" accent="var(--c-success)" />
                <StatCard label="Subscribers" value="—" sub="stored on-chain privately" accent="var(--c-teal)" />
                <StatCard label="Revenue" value="—" sub="from subscriptions" accent="var(--c-violet)" />
            </div>

            {/* Quick actions */}
            <div className="grid-2" style={{ gap: "var(--s3)" }}>
                <div className="card card--panel">
                    <p className="dashboard__panel-title">Quick Actions</p>
                    <div className="stack stack-2" style={{ marginTop: "var(--s2)" }}>
                        <Link href="/creator-studio/upload" className="btn btn--secondary btn--sm" style={{ alignSelf: "flex-start" }}>
                            Upload new content
                        </Link>
                        <Link href="/creator-studio/profile" className="btn btn--secondary btn--sm" style={{ alignSelf: "flex-start" }}>
                            Edit profile
                        </Link>
                        {handle && (
                            <Link href={`/creator/${handle}`} className="btn btn--secondary btn--sm" style={{ alignSelf: "flex-start" }}>
                                View public profile ↗
                            </Link>
                        )}
                    </div>
                </div>

                <div className="card card--panel">
                    <p className="dashboard__panel-title">Channel Status</p>
                    <div className="stack stack-2" style={{ marginTop: "var(--s2)" }}>
                        {creator ? (
                            <>
                                <div className="row row-2">
                                    <span style={{ color: "var(--c-success)" }}>✓</span>
                                    <p className="t-sm t-muted">Channel registered on-chain</p>
                                </div>
                                <div className="row row-2">
                                    <span style={{ color: "var(--c-success)" }}>✓</span>
                                    <p className="t-sm t-muted">
                                        Price: {creator.subscriptionPriceMicrocredits
                                            ? `${(Number(creator.subscriptionPriceMicrocredits) / 1_000_000).toFixed(2)} credits/mo`
                                            : "Free"}
                                    </p>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="t-sm t-muted">No creator profile found.</p>
                                <Link href="/creator-studio/onboarding" className="btn btn--primary btn--sm" style={{ alignSelf: "flex-start" }}>
                                    Complete setup
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Recent content */}
            {creator && creator.contents.length > 0 && (
                <div>
                    <div className="row" style={{ justifyContent: "space-between", marginBottom: "var(--s3)" }}>
                        <p className="dashboard__panel-title">Recent Content</p>
                        <Link href="/creator-studio/content" className="t-sm" style={{ color: "var(--c-violet)" }}>View all →</Link>
                    </div>
                    <div className="stack stack-2">
                        {creator.contents.slice(0, 4).map((item) => (
                            <div key={item.id} className="card" style={{ padding: "var(--s3)" }}>
                                <div className="row" style={{ justifyContent: "space-between" }}>
                                    <div className="stack stack-1">
                                        <span style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--c-text-1)" }}>{item.title}</span>
                                        <span className="t-xs t-dim">{item.kind} · {item.isPublished ? "Published" : "Draft"}</span>
                                    </div>
                                    <span className={`badge ${item.isPublished ? "badge--secure" : "badge--locked"}`}>
                                        {item.isPublished ? "Live" : "Draft"}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
