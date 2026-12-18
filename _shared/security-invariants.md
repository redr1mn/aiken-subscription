# Security Invariants - Web3 Subscription Vault

Every attack scenario below must fail on-chain and be covered by automated negative tests in `01_onchain/`.

## Mandatory threat matrix

1. **Early charge**: Provider attempts to `Charge` before `next_billing` (even by 1 ms).
2. **Late-charge backdating**: Provider sets an old `validity_range` on a late `Charge` to collect multiple missed cycles in sequence.
3. **Subscribe future-pushing**: Subscriber sets an unbounded or wide `validity_range` during `Subscribe` to push `next_billing` far into the future.
4. **Wrong fee or over-deduction**: Provider charges a wrong tier rate (e.g. 10 ADA on a Silver cycle) or drains extra Lovelace from the Vault beyond the exact cycle fee.
5. **Unauthorized charge**: Non-provider signs and submits a `Charge` or `Batch Collect` transaction.
6. **Unauthorized Datum tampering**: `TopUp` alters any Datum field, or `Charge` desyncs CIP-68 metadata from on-chain state (`paid_cycles`, `tier`, `next_billing`, `member_index`).
7. **Fake or partial NFT cancel**: Canceller tries to spend a Vault without burning the matching `222` User NFT and `100` Reference NFT under the same Policy ID and member index.
8. **Double Satisfaction (Single & Batch)**: Multiple Vault inputs share one Provider payout output or reuse one continuing output to steal funds or skip fee payments.
9. **Asset / dust injection**: Continuing Vault or Oracle output receives extra unrelated native tokens or loses its identity NFT.
10. **Duplicate or skipped member index**: Oracle counter fails to increment by exactly `+1` or allows minting without consuming the authentic Oracle UTxO.
