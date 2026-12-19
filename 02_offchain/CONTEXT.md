# 02_offchain - build MeshJS transactions and tests

One job: build the reusable TypeScript/MeshJS transaction layer, exact `min-UTxO` calculator, Reference Script deployment flow, and off-chain tests.

## Inputs
- Working (this run): `../01_onchain/output/plutus.json`
- Working (this run): `../01_onchain/output/check.md`
- Reference (every run): `../_shared/protocol-spec.md`

Do NOT load: `../_shared/ux-contract.md`, `../01_onchain/validators/`, `../03_frontend/`, or `../04_preprod-proofs/`. Do NOT read raw `../01_onchain/output/plutus.json` (~15.7k tokens of CBOR hex) into agent context — import it programmatically via `src/blueprint.ts` (deliberate ICM Invariant 7 exception).

## Process
1. Verify `../01_onchain/output/check.md` starts with `pass` and `../01_onchain/output/plutus.json` exists; stop if missing or failing.
2. Implement blueprint parameter binding, CIP-68 datum encode/decode, exact continuing-output `min-UTxO` calculation, on-chain Vault queries, and builders for `deploy`, `subscribe`, `topup`, `charge` (single + Batch Collect), and `cancel`.
3. Write unit tests and `fast-check` property tests covering pricing tiers, datum round-trips, `min-UTxO` classification, and batch aggregation.
4. Run the test suite inside `02_offchain/` and record deployed Preprod script addresses and Reference Script UTxOs in `output/deployment.preprod.json`.

## Outputs
- `deployment.preprod.json` -> `output/`
- `check.md` -> `output/`

## Check
Run the `02_offchain/` test suite (`npm test`). Write `output/check.md` starting with `pass` only when 100% of off-chain tests pass; otherwise write `fail: <reason>`.
