pass

# 03_frontend verification

- Date: 2026-12-19
- Package: `@aiken-subscription/frontend` (Next.js 16.5.3, React 19.2.3, `@astryxdesign/core@0.7.29`, `@astryxdesign/theme-neutral@0.7.29`, `@meshsdk/core`, `lucide-react`, linked `@aiken-subscription/offchain`)

## Automated checks
- `npm run typecheck` (`tsc --noEmit`): **0 errors**
- `npm run build` (`next build --webpack`, loading `.env.local`): **Compiled successfully**, **0 errors**, **0 warnings**
  - Static routes: `/`, `/_not-found`, `/icon.svg`
  - Dynamic Node.js API routes: `/api/chain/state`, `/api/tx/build`, `/api/tx/status`, `/api/tx/submit`
- `nextMinUtxoLovelace` refactor: subscribe `min-UTxO` is now computed server-side via `calculateMinVaultUtxoLovelace` from `@aiken-subscription/offchain` (no duplicated client estimate).
- Initial production smoke test (`next start -p 3099`):
  - `GET /`: HTTP `200`, contains `Aiken Subscription Vault` and `data-astryx-theme="neutral"`
  - `GET /api/chain/state`: `mode = "demo"`, `vaults.length = 5`, statuses = `active, due_collectible, due_insufficient`
  - Member #4 check: `balance = 11000000`, `minUtxo = 1774870`, `shortfall = 774870`, status = `due_insufficient`
  - Member #1 check: `nextTier = "Silver"`, `nextFee = 9000000`
  - Server stopped cleanly after probe

## Preprod verification status
- `02_offchain/output/deployment.preprod.json` and `03_frontend/.env.local` are configured.
- Preprod UI testing session and all 6 required transactions are recorded and verified in `04_preprod-proofs/output/tx-hashes.md` and `04_preprod-proofs/output/check.md` (including reference Batch Collect `58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23`).
