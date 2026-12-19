# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (equal weight):**
  - **Capstone reviewers / instructors:** Evaluate protocol correctness, UX resilience, and the required Cardano Preprod proofs listed in [_shared/protocol-spec.md](_shared/protocol-spec.md) on desktop browsers, sometimes inspecting preview/demo data without signing transactions.
  - **Cardano Preprod end users (Subscribers & Provider):** Operate the two views defined in [_shared/ux-contract.md](_shared/ux-contract.md) — Subscribers prepay, manage memberships, top up, or cancel; the designated Provider inspects due status and collects fees.

## Product Purpose

**Aiken Subscription Vault** is a Cardano Preprod Web3 recurring subscription vault and dynamic CIP-68 membership application. It exists to demonstrate and operate trust-minimized recurring ADA billing without handing custody directly to the Provider: prepaid ADA stays in a validator-controlled Vault until each due cycle, and the Provider can only collect one discounted cycle at a time after `next_billing`. Success means reliable transaction execution on Preprod, clear `min-UTxO` and balance math with zero surprises, resilient error recovery, and straightforward verification of the capstone proofs.

## Positioning

Unlike generic Web2 subscription dashboards or custodial Web3 auto-pay mockups, every state and action maps directly to Cardano eUTxO and CIP-68 mechanics defined in [_shared/protocol-spec.md](_shared/protocol-spec.md) and [_shared/ux-contract.md](_shared/ux-contract.md), including sequential on-chain `Member #N` indexing, single-cycle late-charge shifting, exact continuing-output `min-UTxO` checks, and Withdraw-Zero `Batch Collect` canonical ordering.

## Operating Context

- Two primary Operate-mode views in `03_frontend/` (navigation and guardrails in [_shared/ux-contract.md](_shared/ux-contract.md)).
- Used alongside CIP-30 browser wallet extensions (e.g., Eternl, Lace, Nami, Flint) on Cardano Preprod Testnet, Blockfrost Preprod API (`03_frontend/.env.local`), and Preprod Cardanoscan transaction links.
- Falls back to read-only preview data with real `min-UTxO` math when `deployment.preprod.json` or `BLOCKFROST_PROJECT_ID` is absent.
- Workspace pipeline and cross-stage isolation rules live in [AGENTS.md](AGENTS.md), [CONTEXT.md](CONTEXT.md), and `_shared/` ([protocol-spec.md](_shared/protocol-spec.md), [security-invariants.md](_shared/security-invariants.md), [ux-contract.md](_shared/ux-contract.md)).

## Capabilities and Constraints

- **Protocol rules:** Canonical parameters, membership tiers, operations, and proof requirements live in [_shared/protocol-spec.md](_shared/protocol-spec.md).
- **Security invariants:** Mandatory threat matrix lives in [_shared/security-invariants.md](_shared/security-invariants.md).
- **UX & Web3 resilience contract:** Theme preservation (`@astryxdesign/core` + `@astryxdesign/theme-neutral`), Preprod network guard, Provider role guard, collateral check, double-submit/UTxO locks, lifecycle feedback, and Vietnamese error mapping live in [_shared/ux-contract.md](_shared/ux-contract.md).
- **Language & terminology commitment:** Vietnamese-only UI copy. Keep standard Cardano terms (`tADA`, `min-UTxO`, `CIP-30`, `CIP-68`, `Batch Collect`) verbatim and explain them inline or inside collapsible disclosures; keep deep implementation jargon (`Withdraw-Zero`, `O(N)`, canonical ordering, internal stage numbers) out of primary task copy.
- **Not yet decided / outside current scope:** Bilingual (VI/EN) localization and Cardano Mainnet deployment are not planned commitments.

## Brand Commitments

- **Product name:** `Aiken Subscription Vault`.
- **Existing assets:** Logo mark at [`03_frontend/public/aikenvault.svg`](03_frontend/public/aikenvault.svg); favicon at [`03_frontend/src/app/icon.svg`](03_frontend/src/app/icon.svg).
- **Theme constraint:** Keep the incumbent Astryx neutral theme (`data-astryx-theme="neutral"`).
- **Voice:** Direct, precise Vietnamese product copy suited for high-stakes financial/on-chain actions; avoid internal coursework phrasing on primary controls.

## Evidence on Hand

- [README.md](README.md): Local setup, Preprod deployment summary, proof links, and benchmark overview.
- [_shared/protocol-spec.md](_shared/protocol-spec.md), [_shared/security-invariants.md](_shared/security-invariants.md), [_shared/ux-contract.md](_shared/ux-contract.md): Canonical specs.
- [02_offchain/output/deployment.preprod.json](02_offchain/output/deployment.preprod.json): Deployed Preprod contract manifest.
- [03_frontend/output/check.md](03_frontend/output/check.md): Frontend verification status.
- [04_preprod-proofs/output/tx-hashes.md](04_preprod-proofs/output/tx-hashes.md) and [04_preprod-proofs/output/benchmark.md](04_preprod-proofs/output/benchmark.md): Recorded Preprod proofs and benchmarks.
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
