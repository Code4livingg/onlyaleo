# OnlyAleo - Privacy-First Creator Platform

OnlyAleo is a decentralized creator subscription platform on Aleo with privacy-first access control:

- Private subscription ownership records
- Private pay-per-view access records
- Zero-knowledge ownership proofs
- Session-based unlock flow (prove once, stream many)
- Encrypted off-chain content storage
- Watermark-ready streaming pipeline
- Privacy-preserving age verification models

## Project Structure

```text
project-root/
├── aleo-contracts/
│   ├── subscription/
│   ├── ppv/
│   ├── creator_registry/
│   └── deploy.sh
├── backend/
├── frontend/
├── docs/
└── README.md
```

## Quick Start

### 1. Contracts

```bash
cd aleo-contracts/subscription && leo build
cd ../ppv && leo build
cd ../creator_registry && leo build
```

### 2. Backend

```bash
cd backend
npm install
npm run dev
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

## Deployment

`aleo-contracts/deploy.sh` compiles all Leo programs and deploys them sequentially.

Required environment variables:

- `PRIVATE_KEY`
- `NETWORK` (default: `testnet`)
- `ENDPOINT` (default: `https://api.explorer.provable.com/v1`)

Run:

```bash
cd aleo-contracts
bash deploy.sh
```

## Testnet Deployment (February 15, 2026)

To avoid global Aleo namespace collisions and high namespace fees on common IDs, the deployed
program IDs use wallet-specific suffixes:

- Subscription module: `subscription_creator_xwnxp.aleo`
- PPV module: `ppv_creator_xwnxp.aleo`
- Creator registry module: `creator_registry_xwnxp.aleo`

Confirmed deployment transactions:

- `subscription_creator_xwnxp.aleo`: `at1qpcgk9ukkufpp0uk06l8he996mx420y89gd530kgtf0az37wnyfqnkhq22`
- `ppv_creator_xwnxp.aleo`: `at1pdkvwdytxq86vncy5gkdh6sumxyz2awge0pjfkswngm26u7ezcpsj3895e`
- `creator_registry_xwnxp.aleo`: `at1lq83lngduzc8srj3xsz995e39k50j23djutqdwamhsprdjdj458swys5qq`

## Security Notes

- Subscription ownership and PPV ownership are private records.
- Backend never exposes content master keys.
- Session tokens are short-lived and wallet-hash bound.
- Watermarking discourages leaks and supports forensic tracing.
- Screen recording cannot be fully prevented; only discouraged and attributable.

## Age Verification Models

- Traditional KYC + private subscriptions
- ZK age credential + anonymous access

See `docs/compliance/age-verification.md` for details.
