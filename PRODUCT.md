# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (equal weight):**
  - **Capstone reviewers / instructors:** Evaluate protocol correctness, UX resilience, and the 6 Cardano Preprod proof transactions (`Subscribe`, `TopUp`, `Cancel`, on-time tier-upgrade `Charge`, late `Charge`, and 3-vault `Batch Collect`) on desktop browsers, sometimes inspecting preview/demo data without signing transactions.
  - **Cardano Preprod end users (Subscribers & Provider):**
    - *Subscriber:* Connects a CIP-30 wallet to prepay ADA into a Vault, track CIP-68 membership tiers (`Bronze` / `Silver` / `Gold`) and due countdowns, top up own or another member's Vault by `Member #N`, or burn both NFTs to cancel and reclaim remaining Vault ADA.
    - *Provider:* Connects the designated Provider wallet to inspect Vault due status (accounting for continuing-output `min-UTxO`), execute single `Charge` transactions, or run multi-select `Batch Collect` while respecting role and network guards.

## Product Purpose

**Aiken Subscription Vault** is a Cardano Preprod Web3 recurring subscription vault and dynamic CIP-68 membership application. It exists to demonstrate and operate trust-minimized recurring ADA billing without handing custody directly to the Provider: prepaid ADA stays in a validator-controlled Vault until each due cycle, and the Provider can only collect one discounted cycle at a time after `next_billing`. Success means reliable transaction execution on Preprod, clear `min-UTxO` and balance math with zero surprises, resilient error recovery, and straightforward verification of the 6 required capstone proofs.

## Positioning

Unlike generic Web2 subscription dashboards or custodial Web3 auto-pay mockups, every state and action maps directly to Cardano eUTxO and CIP-68 mechanics: a paired `100` Reference NFT (holding inline billing datum inside the Vault) and `222` User NFT (proving subscriber ownership in the wallet), exact continuing-output `min-UTxO` classification (`Còn hạn` / `Đến hạn (Đủ số dư)` / `Đến hạn (Thiếu số dư)`), sequential on-chain `Member #N` indexing, single-cycle late-charge shifting (`actual_charge_time + 10 min`, never retroactive), and Withdraw-Zero `Batch Collect` canonical ordering.

## Operating Context

- Two primary Operate-mode views in `03_frontend/`: **Cổng Khách Hàng** (Subscriber Portal) and **Bảng Điều Khiển Provider** (Provider Dashboard).
- Used alongside CIP-30 browser wallet extensions (e.g., Eternl, Lace, Nami, Flint) on **Cardano Preprod Testnet**, Blockfrost Preprod API (`03_frontend/.env.local`), and Preprod Cardanoscan transaction links.
- Falls back to read-only preview data with real `min-UTxO` math when `deployment.preprod.json` or `BLOCKFROST_PROJECT_ID` is absent.
- Four-stage workspace pipeline documented in `AGENTS.md`, `CONTEXT.md`, and `_shared/` (`protocol-spec.md`, `security-invariants.md`, `ux-contract.md`); `03_frontend` must stay decoupled from `01_onchain/` and `04_preprod-proofs/`.

## Capabilities and Constraints

- **Protocol rules (`_shared/protocol-spec.md`):**
  - Billing cycle: `600_000` ms (`10` minutes POSIXTime).
  - Base fee: `10_000_000` Lovelace (`10 ADA` / cycle).
  - Tiers: `Bronze` (cycles 1–2, `0%`, `10 ADA`), `Silver` (cycles 3–5, `-10%`, `9 ADA`), `Gold` (cycle 6+, `-20%`, `8 ADA`).
  - Operations: `Subscribe` (pays cycle 1 upfront + locks prepaid budget + mints `100`/`222`), `TopUp` (anyone may add ADA preserving `100` and datum), `Charge` (Provider only, 1 cycle, shifts due date `+10 min`), `Cancel` (`222` holder only, burns `100` + `222`, refunds full Vault ADA minus tx fee), `Batch Collect` (Provider only, multiple due vaults in one transaction).
- **Mandatory UX & resilience constraints (`_shared/ux-contract.md`):**
  - Preserve the existing Astryx neutral theme (`@astryxdesign/core` + `@astryxdesign/theme-neutral`). Engineering and UX effort focuses on information architecture, live state accuracy, `min-UTxO` awareness, and Web3 transaction resilience rather than visual restyling.
  - Preprod network guard (block signing on Mainnet), Provider role guard (read-only mode for non-Provider wallets), and valid Collateral check (`>= 5 tADA` pure ADA).
  - Synchronous double-submit & in-flight UTxO contention locks per Vault/Oracle until block confirmation, step lifecycle feedback with Cardanoscan Preprod links, and plain Vietnamese error recovery mapping.
- **Language & terminology commitment:** Vietnamese-only UI copy. Keep standard Cardano terms (`tADA`, `min-UTxO`, `CIP-30`, `CIP-68`, `Batch Collect`) verbatim and explain them inline or inside collapsible disclosures; keep deep implementation jargon (`Withdraw-Zero`, `O(N)`, canonical ordering, internal stage numbers) out of primary task copy.
- **Not yet decided / outside current scope:** Bilingual (VI/EN) localization and Cardano Mainnet deployment are not planned commitments.

## Brand Commitments

- **Product name:** `Aiken Subscription Vault`.
- **Existing assets:** Logo mark at `03_frontend/public/aikenvault.svg`; favicon at `03_frontend/src/app/icon.svg`.
- **Theme constraint:** Keep the incumbent Astryx neutral theme (`data-astryx-theme="neutral"`).
- **Voice:** Direct, precise Vietnamese product copy suited for high-stakes financial/on-chain actions; avoid internal coursework phrasing on primary controls.

## Evidence on Hand

- `README.md`: Protocol parameters, Preprod deployment addresses/hashes, 6 verified Preprod proof transactions, and `Tx Fee` / `ExUnits` benchmark table comparing `3 x Single Charge` vs. `Batch Collect`.
- `_shared/protocol-spec.md`: Standardized parameters, tier pricing, operations, and capstone proof requirements.
- `_shared/ux-contract.md`: Navigation, Subscriber Portal, Provider Dashboard, and Web3 resilience contract.
- `02_offchain/output/deployment.preprod.json`: Deployed Preprod contract manifest.
- `03_frontend/output/check.md`: Build, smoke-test, and Preprod verification status.
- `04_preprod-proofs/output/tx-hashes.md` and `04_preprod-proofs/output/benchmark.md`: Recorded Preprod proofs and benchmarks.
- **Absences not to fabricate:** No user testimonials, production revenue metrics, Mainnet user counts, or third-party security audit claims exist.

## Product Principles

1. **Exact money math before every signature:** Round minimum deposits, `min-UTxO`, and shortfall consistently upward (`ceil`), reject ambiguous comma/dot input rather than silently multiplying amounts, and check wallet balance and Collateral before signing.
2. **Every state and failure stays visible and actionable:** Never silently swallow wallet, polling, or Blockfrost errors; surface plain Vietnamese cause + recovery guidance and direct Cardanoscan links, keeping locks synced until post-confirmation refresh finishes.
3. **Earn clarity for reviewers and end users alike:** Keep primary controls focused on user outcomes (cycles, fees, due status, refunds) while placing deep protocol mechanics (`CIP-68`, `Withdraw-Zero`, `O(N)`) inside progressive disclosures.
4. **Honest guardrails, no fake controls:** Disable controls that cannot legally execute in read-only, demo, wrong-network, or missing-collateral states, paired with a plain reason directly beside the control.
5. **Dual-purpose parity:** Support fast desktop inspection for CIP-30 signing and capstone review while keeping mobile web (`390px`) legible and free of page-level overflow or blocked actions.

## Accessibility & Inclusion

- Target standard: **WCAG 2.2 AA** across desktop and mobile web (`390px`).
- Requirements: full keyboard navigability with visible focus indicators, semantic headings/landmarks and unique accessible names (including `Member #N` context on repeated row actions), `Escape` dismissal for overlays/tooltips, `aria-live` status announcements for async Web3 steps and validation errors, non-color status indicators, and accessible touch targets (`>= 24×24px` minimum, targeting `44×44px` on mobile).
- Note: Native CIP-30 wallet signing typically relies on desktop browser extensions; mobile web must still remain clean, readable, and inspectable without overflow or broken controls.
