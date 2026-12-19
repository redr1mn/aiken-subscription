pass

# 03_frontend verification

- Date: 2026-12-19
- Verified commit: `8166d58` (`feat(03_frontend): polish tx history, lookup, provider filters, and copy actions`)
- Stage gate: `../02_offchain/output/check.md` starts with `pass`
- Package: `@aiken-subscription/frontend` (Next.js 16.5.3, React 19.2.3, `@astryxdesign/core@0.7.29`, `@astryxdesign/theme-neutral@0.7.29`, `@meshsdk/core`, `lucide-react`, linked `@aiken-subscription/offchain`)

## Automated checks (re-run on `8166d58`)
- `npm run typecheck` (`tsc --noEmit`): **0 errors**
- `npm run build` (`next build --webpack`, `.env.local` loaded): **Compiled successfully**, **0 errors**, **0 warnings**
  - Static routes: `/`, `/_not-found`, `/icon.svg`
  - Dynamic Node.js API routes: `/api/chain/state`, `/api/tx/build`, `/api/tx/status`, `/api/tx/submit`
- `python -I _tools/links.py`: **19 files, 34 links and inputs checked, 0 broken**
- Production smoke test (`next start -p 3099 -H 127.0.0.1`, stopped cleanly after probe):
  - `GET /`: HTTP `200`, contains `Aiken Subscription Vault` and `data-astryx-theme="neutral"`
  - `GET /icon.svg`: HTTP `200`
  - `GET /api/tx/status?txHash=invalid`: HTTP `400` (`txHash` hex validation active)
  - `GET /api/chain/state`: HTTP `500` in offline environment (`.env.local` configured for live Preprod; outbound Blockfrost unreachable — confirms no silent fallback to mock data)
- `nextMinUtxoLovelace` refactor (`5549b99`): subscribe `min-UTxO` sourced from `calculateMinVaultUtxoLovelace` in `@aiken-subscription/offchain` (no duplicated client estimate).

## Hardening commits included since previous check (`fcc578f` -> `8166d58`)
- `e8f0f98`: wallet connect errors, strict `>= 5 tADA` collateral check, focus/visibility resync
- `6c1e272`: tx polling error surfacing (`404`/`429`/`401`/`403`), `refreshing` lock phase, history details
- `89d0ae3`: safe `parseAdaInput` (rejects ambiguous commas) and `ceil` `min-UTxO` helpers
- `099869d`: subscriber form validation, balance checks, protocol rule guards
- `1efdba2`: read-only Provider batch controls lock and simplified copy
- `2f99a6c`: adaptive nav, responsive table (`390px`), URL sync, touch targets
- `8166d58`: tx history polish, lookup, Provider filters, `CopyButton`

## Preprod verification status
- `02_offchain/output/deployment.preprod.json` and `03_frontend/.env.local` are configured.
- Earlier live Preprod UI testing session and all 6 required transactions are recorded in `04_preprod-proofs/output/tx-hashes.md` and `04_preprod-proofs/output/check.md` (including reference Batch Collect `58a3a60bad1ee447abe9292a455c57cea96e53be7c5eb1900ecc82c671061e23`).
- Note: interactive CIP-30 wallet walkthrough of the latest UI hardening commits (`e8f0f98` -> `8166d58`) was not re-run online in this check pass; re-check live Preprod wallet UX in your browser before final submission if desired.
