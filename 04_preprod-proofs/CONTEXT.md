# 04_preprod-proofs - record 6 TxHashes and benchmarks

One job: execute the 6 required Cardano Preprod transactions, collect Fee and ExUnits metrics (Single vs. Batch Collect), and prepare verified data for `README.md`.

## Inputs
- Working (this run): `../02_offchain/output/deployment.preprod.json`
- Working (this run): `../03_frontend/output/check.md`
- Reference (every run): `../_shared/protocol-spec.md`

Do NOT load: `../_shared/ux-contract.md`, `../01_onchain/validators/`, or `../03_frontend/src/`.

## Process
1. Verify `../03_frontend/output/check.md` starts with `pass` and `../02_offchain/output/deployment.preprod.json` exists.
2. Run the Preprod scenario covering all 6 required transactions: `Subscribe`, `TopUp`, `Cancel`, on-time single `Charge` with tier upgrade, late single `Charge`, and `Batch Collect` with exact 3 due vaults.
3. Query Blockfrost Preprod for exact `TxHash`, `Fee` (Lovelace/ADA), and `ExUnits` (Mem / CPU) of each transaction and compare Single Charge vs. 3x Single Charge vs. Batch Collect (3 vaults).
4. Write `output/tx-hashes.md` and `output/benchmark.md`, then update root `../README.md` with those verified numbers.

## Outputs
- `tx-hashes.md` -> `output/`
- `benchmark.md` -> `output/`
- `check.md` -> `output/`

## Check
All 6 Preprod `TxHash` values are confirmed on Cardanoscan Preprod, the Batch Collect transaction charges exact 3 due vaults, and Fee/ExUnits numbers match on-chain records. Write `output/check.md` starting with `pass` or `fail: <reason>`.
