# 03_frontend - build Next.js and Astryx UX

One job: build the Subscriber Portal and Provider Dashboard UX in Next.js using the existing Astryx neutral theme and the off-chain transaction layer.

## Inputs
- Working (this run): `../02_offchain/output/deployment.preprod.json`
- Working (this run): `../02_offchain/output/check.md`
- Code dependency (linked package @aiken-subscription/offchain): `../02_offchain/`
- Reference (every run): `../_shared/ux-contract.md`
- Reference (every run): `../_shared/protocol-spec.md`
- Reference (every run): `../PRODUCT.md`

Do NOT load: `../01_onchain/` or `../04_preprod-proofs/`.

Note: `03_frontend/AGENTS.md` is auto-generated and refreshed by `next dev`; it is intentionally kept as-is instead of replaced with a one-line pointer to root `AGENTS.md`.

## Process
1. Verify `../02_offchain/output/check.md` starts with `pass`; stop if missing or failing.
2. Read the `modern-web-guidance` skill before authoring HTML/CSS/client JS.
3. Build Subscriber Portal and Provider Dashboard over the Astryx neutral theme with exact `min-UTxO` status filtering, live countdowns, double-submit/in-flight UTxO locks, and Vietnamese error mapping.
4. Run `npm run build` inside `03_frontend/` and walk through both screens on Cardano Preprod with a CIP-30 wallet.

## Outputs
- `check.md` -> `output/`

## Check
`npm run build` passes cleanly and the learner verifies Subscriber Portal, Provider Dashboard, double-submit locks, and error handling on Preprod. Write `output/check.md` starting with `pass` or `fail: <reason>`.
