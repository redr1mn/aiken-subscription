# Protocol Spec - Web3 Subscription Vault

Single source of truth for the business rules of the Cardano Preprod capstone (`final_assessment.md`). Technical implementation choices are decided per stage and do not live here.

## Standardized parameters

| Parameter | Value | Type / Unit |
|---|---|---|
| `Provider` | Provider payment address | `cardano/address.{Address}` |
| Billing cycle | `600_000` | ms POSIXTime (10 minutes) |
| Base fee | `10_000_000` | Lovelace (10 ADA / cycle) |

## Membership tiers (CIP-68 dynamic NFT)

| Tier | Paid cycles | Discount | Fee charged for that cycle |
|---|---|---|---|
| Bronze | Cycle 1 to 2 | 0% | 10 ADA (`10_000_000` Lovelace) |
| Silver | Cycle 3 to 5 | 10% | 9 ADA (`9_000_000` Lovelace) |
| Gold | Cycle 6+ | 20% | 8 ADA (`8_000_000` Lovelace) |

## Required on-chain operations

1. **Subscribe**: Pay Cycle 1 (`10 ADA`) immediately to `Provider`; lock prepaid ADA budget in a Vault; mint a CIP-68 pair (`100` Reference NFT in Vault + `222` User NFT to subscriber) with a unique sequential index (`Member #1`, `#2`...) tracked on-chain (per Module 04 pattern). Set `paid_cycles = 1` and `next_billing = subscribe_time + 10 min` with tight `validity_range` control.
2. **TopUp**: Anyone may add ADA to an existing Vault while preserving the `100` Reference NFT and keeping its Datum unchanged.
3. **Charge**: Executed by `Provider` only, and only when current time >= `next_billing`. Processes exactly 1 cycle: increments `paid_cycles` by 1, updates CIP-68 dynamic metadata, pays exact discounted fee (`10 / 9 / 8 ADA`) to `Provider`, keeps `100` NFT and remaining ADA in Vault. Late charge rule: never retroactively collect skipped cycles; charge 1 cycle only and shift next due date to `actual_charge_time + 10 min`.
4. **Cancel**: Restricted to the holder of the matching `222` User NFT. Must burn both `222` and `100` and release all remaining Vault ADA to the canceller.
5. **Batch Collect (Advanced)**: Charge multiple due Vaults (potentially across different tiers) in a single transaction, aggregate revenue to `Provider`, block Double Satisfaction, and minimize `Tx Fee` and `ExUnits`.

## Submission proofs required (Cardano Preprod, deadline 20/12/2026)

1. `Subscribe` transaction
2. `TopUp` transaction
3. `Cancel` transaction
4. On-time single `Charge` (at least one hitting a tier discount upgrade)
5. Late single `Charge` (past due cycle, shifting next due date by +10 min)
6. `Batch Collect` transaction charging **exact 3 due vaults**
