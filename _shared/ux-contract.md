# UX Contract - Next.js + Astryx (Neutral Theme)

Frontend styling uses the existing Astryx neutral theme. Engineering effort in `03_frontend/` focuses strictly on information architecture, live state accuracy, `min-UTxO` awareness, and Web3 transaction resilience.

## Navigation and wallet shell

- Two primary views: **Subscriber Portal** and **Provider Dashboard**.
- CIP-30 wallet selector in header with a Preprod network guard (warn and block actions if wallet is on Mainnet).

## Subscriber Portal

- **Subscribe flow**: Input prepaid ADA budget with clear cost breakdown (`Cycle 1 fee: 10 ADA` + `Vault deposit` + note on locked `min-UTxO`).
- **My Membership Card(s)**: Detect `222` User NFTs in connected wallet, pair with on-chain `100` Vault UTxOs, and show member index (`#N`), current tier & progress to next discount, paid cycles, total Vault balance vs. spendable balance (after `min-UTxO`), and live countdown (`tabular-nums`).
- **Actions on card**: Inline `TopUp` and `Cancel` (with confirmation dialog detailing burn of `100` + `222` and full ADA refund).
- **TopUp for others**: Search any Vault by `Member #N`, inspect its balance and due status, and submit `TopUp`.

## Provider Dashboard

- **Status classification** (must include exact continuing-output `min-UTxO`):
  - `Còn hạn`: `now < next_billing`.
  - `Đến hạn (Đủ số dư)`: `now >= next_billing` AND `vault_lovelace >= next_fee + min_utxo(next_output)`.
  - `Đến hạn (Thiếu số dư)`: `now >= next_billing` AND `vault_lovelace < next_fee + min_utxo(next_output)`.
- **Collection actions**: Single `Charge` per eligible Vault; multi-select checkboxes + `Batch Collect` CTA displaying selected count and total ADA to collect.
- **Role guard**: If connected wallet != `Provider`, render read-only mode with clear explanation.

## Web3 resilience

- **Double-submit & UTxO contention lock**: Disable buttons immediately on click and track pending `txHash` per Vault UTxO until block confirmation on Preprod.
- **Step feedback**: Show transaction lifecycle (`Building` -> `Waiting for signature` -> `Confirming on Preprod` -> `Confirmed` with Cardanoscan Preprod link) and refetch on confirmation.
- **Friendly error mapping**: Translate raw CIP-30, Mesh, and Plutus errors (user decline, missing collateral, stale UTxO, validity window, insufficient balance) into plain Vietnamese guidance.
