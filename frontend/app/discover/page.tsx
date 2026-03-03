"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ApiError, fetchCreators, type Creator } from "../../lib/api";

const CATEGORIES = ["All", "Art", "Music", "Writing", "Technology", "Film", "Education"];

function accentColor(handle: string): string {
    const PALETTE = ["#7c6fcd", "#4e9ea3", "#8a7fbd", "#5a9e72", "#9e7a4e", "#6a7fbd", "#a07090"];
    let hash = 0;
    for (let i = 0; i < handle.length; i++) hash = handle.charCodeAt(i) + ((hash << 5) - hash);
    return PALETTE[Math.abs(hash) % PALETTE.length];
}

function getInitials(creator: Creator): string {
    const name = creator.displayName ?? creator.handle;
    return name.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? "").slice(0, 2).join("");
}

function SkeletonGrid() {
    return (
        <div className="creators-grid">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton-card">
                    <div className="row row-3" style={{ marginBottom: "var(--s2)" }}>
                        <div className="skeleton" style={{ width: 44, height: 44, borderRadius: "50%", flexShrink: 0 }} />
                        <div className="stack stack-1" style={{ flex: 1 }}>
                            <div className="skeleton skeleton-line skeleton-line--medium" />
                            <div className="skeleton skeleton-line skeleton-line--short" />
                        </div>
                    </div>
                    <div className="skeleton skeleton-line skeleton-line--full" />
                    <div className="skeleton skeleton-line skeleton-line--medium" style={{ marginTop: 4 }} />
                </div>
            ))}
        </div>
    );
}

export default function DiscoverPage() {
    const [creators, setCreators] = useState<Creator[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [activeCategory, setActiveCategory] = useState("All");

    useEffect(() => {
        fetchCreators()
            .then((data) => setCreators(data.creators))
            .catch((err) => {
                if (err instanceof ApiError) {
                    setError(err.message);
                    return;
                }
                setError("Could not reach the backend. Make sure the server is running.");
            })
            .finally(() => setLoading(false));
    }, []);

    const filtered = creators.filter((c) => {
        const q = search.toLowerCase();
        const matchSearch = !q ||
            (c.displayName ?? c.handle).toLowerCase().includes(q) ||
            (c.bio ?? "").toLowerCase().includes(q);
        return matchSearch;
    });

    return (
        <main className="discover-page">
            {/* Header */}
            <div className="stack stack-2" style={{ marginBottom: "var(--s6)" }}>
                <p className="section__label">Discover</p>
                <h1 style={{ fontSize: "2rem" }}>Private Creators</h1>
                <p className="t-muted" style={{ maxWidth: 480 }}>
                    Subscribe privately. Your membership is a zero-knowledge record — invisible to everyone.
                </p>
            </div>

            {/* Search */}
            <div className="search-bar">
                <span className="search-bar__icon">◈</span>
                <input
                    className="search-bar__input"
                    placeholder="Search creators by name or bio…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    id="creator-search"
                />
                {search && (
                    <button
                        onClick={() => setSearch("")}
                        style={{ background: "none", border: "none", color: "var(--c-text-3)", cursor: "pointer", fontSize: "1rem" }}
                    >
                        ✕
                    </button>
                )}
            </div>

            {/* Category filters */}
            <div className="filter-bar" style={{ marginBottom: "var(--s6)" }}>
                {CATEGORIES.map((cat) => (
                    <button
                        key={cat}
                        className={`filter-pill${activeCategory === cat ? " filter-pill--active" : ""}`}
                        onClick={() => setActiveCategory(cat)}
                    >
                        {cat}
                    </button>
                ))}
            </div>

            {/* States */}
            {loading && <SkeletonGrid />}

            {error && (
                <div className="card card--panel">
                    <p className="t-sm" style={{ color: "var(--c-error)" }}>{error}</p>
                </div>
            )}

            {!loading && !error && filtered.length === 0 && (
                <div className="empty-state">
                    <span className="empty-state__icon">◈</span>
                    <span className="empty-state__title">
                        {search ? "No creators found" : "No creators yet"}
                    </span>
                    <span className="empty-state__desc">
                        {search
                            ? `No results for "${search}". Try a different search.`
                            : "Be the first to register as a creator and start publishing private content."}
                    </span>
                    {!search && (
                        <Link href="/creator-studio/onboarding" className="btn btn--primary btn--sm">
                            Become a Creator
                        </Link>
                    )}
                </div>
            )}

            {!loading && !error && filtered.length > 0 && (
                <div className="creators-grid">
                    {filtered.map((creator) => {
                        const color = accentColor(creator.handle);
                        const initials = getInitials(creator);
                        const price = creator.subscriptionPriceMicrocredits
                            ? `${(Number(creator.subscriptionPriceMicrocredits) / 1_000_000).toFixed(2)} credits`
                            : "Free";

                        return (
                            <Link key={creator.id} href={`/creator/${creator.handle}`} style={{ textDecoration: "none" }}>
                                <div className="card creator-card">
                                    <div className="row row-3">
                                        <div
                                            className="creator-card__avatar"
                                            style={{
                                                background: `radial-gradient(circle at 35% 35%, ${color}33, ${color}11)`,
                                                border: `1px solid ${color}44`,
                                                display: "flex", alignItems: "center", justifyContent: "center",
                                                fontSize: "0.8125rem", fontWeight: 600, color, letterSpacing: "0.04em",
                                            }}
                                        >
                                            {initials}
                                        </div>
                                        <div className="creator-card__meta">
                                            <span className="creator-card__name">
                                                {creator.displayName ?? creator.handle}
                                                {creator.isVerified && <span style={{ color: "var(--c-teal)", marginLeft: 6, fontSize: "0.75rem" }}>✓</span>}
                                            </span>
                                            <span className="creator-card__category t-xs t-dim">@{creator.handle}</span>
                                        </div>
                                    </div>
                                    {creator.bio && (
                                        <p className="t-sm t-muted" style={{ lineHeight: 1.65 }}>
                                            {creator.bio.length > 90 ? creator.bio.slice(0, 90) + "…" : creator.bio}
                                        </p>
                                    )}
                                    <div className="creator-card__footer">
                                        <span className="badge badge--locked">{price}</span>
                                        <span className="btn btn--secondary btn--sm">View</span>
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </main>
    );
}
