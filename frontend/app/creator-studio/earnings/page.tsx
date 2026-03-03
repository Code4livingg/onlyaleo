import { StatCard } from "../../../components/StatCard";

export default function EarningsPage() {
    return (
        <div style={{ padding: "var(--s4) 0" }}>
            <div className="stack stack-2" style={{ marginBottom: "var(--s6)" }}>
                <p className="section__label">Creator Studio</p>
                <h1 style={{ fontSize: "1.75rem" }}>Earnings</h1>
            </div>

            <div className="stats-grid" style={{ marginBottom: "var(--s6)" }}>
                <StatCard label="Total Revenue" value="—" sub="in Aleo credits" accent="var(--c-violet)" />
                <StatCard label="This Month" value="—" sub="subscription income" accent="var(--c-teal)" />
                <StatCard label="PPV Revenue" value="—" sub="pay-per-view unlocks" accent="var(--c-success)" />
                <StatCard label="Pending" value="—" sub="awaiting settlement" />
            </div>

            <div className="card card--panel" style={{ marginBottom: "var(--s4)" }}>
                <div className="row row-2" style={{ marginBottom: "var(--s2)" }}>
                    <span style={{ color: "var(--c-violet)" }}>◇</span>
                    <p style={{ fontWeight: 600, color: "var(--c-text-1)" }}>On-chain earnings</p>
                </div>
                <p className="t-sm t-muted" style={{ lineHeight: 1.65 }}>
                    Revenue is settled directly to your Aleo wallet via smart contract.
                    No intermediary holds your funds. Earnings data will populate here
                    once the Aleo subscription program is fully integrated.
                </p>
            </div>

            <div className="empty-state">
                <span className="empty-state__icon">◇</span>
                <span className="empty-state__title">No earnings data yet</span>
                <span className="empty-state__desc">
                    Earnings will appear here once subscribers start paying via the Aleo blockchain.
                    All payments go directly to your wallet.
                </span>
            </div>
        </div>
    );
}
