pass

# 03_frontend verification

- Date: 2026-12-19
- Package: `@aiken-subscription/frontend` (Next.js 16.5.3, React 19.2.3, `@astryxdesign/core@0.7.29`, `@astryxdesign/theme-neutral@0.7.29`, `@meshsdk/core`, `lucide-react`, linked `@aiken-subscription/offchain`)

## Automated checks
- `npm run typecheck` (`tsc --noEmit`): **0 errors**
- `npm run build` (`next build --webpack`): **Compiled successfully**, **0 errors**, **0 warnings**
  - Static routes: `/`, `/_not-found`
  - Dynamic Node.js API routes: `/api/chain/state`, `/api/tx/build`, `/api/tx/status`, `/api/tx/submit`
- Production smoke test (`next start -p 3099`):
  - `GET /`: HTTP `200`, contains `Aiken Subscription Vault` and `data-astryx-theme="neutral"`
  - `GET /api/chain/state`: `mode = "demo"`, `vaults.length = 5`, statuses = `active, due_collectible, due_insufficient`
  - Member #4 check: `balance = 11000000`, `minUtxo = 1774870`, `shortfall = 774870`, status = `due_insufficient`
  - Member #1 check: `nextTier = "Silver"`, `nextFee = 9000000`
  - Server stopped cleanly after probe

## Pending manual walkthrough (with Stage 4 Preprod deploy)
- Live CIP-30 wallet connect + Preprod network guard + signing `Subscribe`, `TopUp`, `SingleCharge`, `Batch Collect`, and `Cancel` will be walked through once `02_offchain/output/deployment.preprod.json` and `03_frontend/.env.local` (`BLOCKFROST_PROJECT_ID`) are configured in Stage 4 (`04_preprod-proofs/`).
