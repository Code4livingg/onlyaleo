import Link from "next/link";
import { StepCard } from "../components/StepCard";

export default function LandingPage() {
  return (
    <main>
      {/* ── Hero ── */}
      <section className="section" style={{ minHeight: "calc(100vh - 60px)", display: "flex", alignItems: "center" }}>
        <div className="container">
          <div className="card card--hero" style={{ maxWidth: 680, margin: "0 auto", textAlign: "center" }}>
            <div className="stack stack-4">
              <div className="stack stack-2">
                <span className="section__label">Zero-Knowledge · Private · Encrypted</span>
                <h1 style={{ fontSize: "clamp(2rem, 5vw, 3.5rem)", lineHeight: 1.15 }}>
                  The Private Creator Platform
                </h1>
                <p className="t-muted" style={{ fontSize: "1.0625rem", lineHeight: 1.7, maxWidth: 480, margin: "0 auto" }}>
                  Subscribe to creators privately. Your membership is a zero-knowledge proof —
                  invisible to everyone, including us.
                </p>
              </div>
              <div className="row" style={{ justifyContent: "center", gap: "var(--s2)", flexWrap: "wrap" }}>
                <Link href="/wallet" className="btn btn--primary btn--lg">
                  Connect Wallet
                </Link>
                <Link href="/discover" className="btn btn--secondary btn--lg">
                  Explore Creators
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── How It Works ── */}
      <section className="section">
        <div className="container">
          <div className="stack stack-2" style={{ textAlign: "center", marginBottom: "var(--s8)" }}>
            <p className="section__label">How It Works</p>
            <h2>Three steps. Complete privacy.</h2>
          </div>
          <div className="grid-3">
            <StepCard
              number={1}
              title="Connect Your Wallet"
              description="Use Shield, Leo, Puzzle, or Fox wallet. No email. No account. No identity."
            />
            <StepCard
              number={2}
              title="Subscribe On-Chain"
              description="Your subscription is recorded as a private record on Aleo. No one can see you subscribed."
            />
            <StepCard
              number={3}
              title="Access Content"
              description="Prove access with a zero-knowledge proof. Stream encrypted content directly in your browser."
            />
          </div>
        </div>
      </section>

      {/* ── Privacy Section ── */}
      <section className="section">
        <div className="container">
          <div className="card card--panel" style={{ maxWidth: 720, margin: "0 auto" }}>
            <div className="stack stack-3">
              <div className="stack stack-1">
                <p className="section__label">Privacy Architecture</p>
                <h2 style={{ fontSize: "1.75rem" }}>Built different, by design</h2>
              </div>
              <div className="grid-2" style={{ gap: "var(--s4)" }}>
                {[
                  { icon: "◈", title: "No identity required", desc: "Wallet address is your only identifier. No email, no name, no tracking." },
                  { icon: "◉", title: "ZK subscription proofs", desc: "Subscriptions are private records on Aleo. Invisible to creators and third parties." },
                  { icon: "▣", title: "Encrypted streaming", desc: "Content is AES-256 encrypted. Only verified subscribers can decrypt." },
                  { icon: "◎", title: "Ephemeral sessions", desc: "Access tokens exist only in your browser. Nothing stored on our servers." },
                ].map((item) => (
                  <div key={item.title} className="stack stack-1">
                    <div className="row row-2">
                      <span style={{ color: "var(--c-violet)", fontSize: "1rem" }}>{item.icon}</span>
                      <span style={{ fontWeight: 600, fontSize: "0.9375rem", color: "var(--c-text-1)" }}>{item.title}</span>
                    </div>
                    <p className="t-sm t-muted" style={{ lineHeight: 1.65 }}>{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="section" style={{ paddingBottom: "var(--s16)" }}>
        <div className="container" style={{ textAlign: "center" }}>
          <div className="stack stack-3" style={{ maxWidth: 480, margin: "0 auto" }}>
            <h2>Ready to start?</h2>
            <p className="t-muted">Join as a fan or launch your private creator channel.</p>
            <div className="row" style={{ justifyContent: "center", gap: "var(--s2)", flexWrap: "wrap" }}>
              <Link href="/wallet" className="btn btn--primary">Get Started</Link>
              <Link href="/creator-studio/onboarding" className="btn btn--secondary">Become a Creator</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
