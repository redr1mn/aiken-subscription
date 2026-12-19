# 01_onchain - build and verify Aiken validators

One job: design, implement, and test the Plutus V3 smart contracts (Oracle, CIP-68 Vault, and Batch Collect) until all unit and property-based checks pass.

## Inputs
- Reference (every run): `../_shared/protocol-spec.md`
- Reference (every run): `../_shared/security-invariants.md`

Do NOT load: `../_shared/ux-contract.md`, `../02_offchain/`, `../03_frontend/`, or `../04_preprod-proofs/`.

## Process
1. Confirm the on-chain data structures, validators, and security checks with the learner before writing code.
2. Implement the Aiken project inside `01_onchain/` (`aiken.toml`, `lib/`, `validators/`).
3. Write unit tests (`vodka` / `mocktail`) covering all happy paths and every item in `../_shared/security-invariants.md`, plus `aiken/fuzz` property tests.
4. Run `aiken check` and `aiken build` inside `01_onchain/`, then copy the compiled blueprint to `output/plutus.json` (`01_onchain/plutus.json` is gitignored as the default compiler output; `output/plutus.json` is the canonical tracked artifact).

## Outputs
- `plutus.json` -> `output/`
- `check.md` -> `output/`

## Check
Run `aiken check` and `aiken build` inside `01_onchain/`. Write `output/check.md` starting with `pass` only when 100% of unit and fuzz tests pass and `output/plutus.json` is up to date; otherwise write `fail: <reason>`.
