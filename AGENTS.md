# aiken-subscription

Cardano Preprod workspace for Web3 Subscription Vault (Aiken Plutus V3, MeshJS, Next.js + Astryx). Four sequential stages produce verified smart contracts, off-chain builders, a UX-focused web app, and 6 Preprod proof transactions.

## Where things live

| Folder | What it holds |
|---|---|
| `_shared/` | Factory: fixed protocol rules, security invariants, and UX contract |
| `_tools/` | Workspace scripts; `links.py` verifies all relative links and contract inputs |
| `01_onchain/` | Stage 1: Aiken (Plutus V3) validators, unit/fuzz tests, `output/plutus.json` |
| `02_offchain/` | Stage 2: MeshJS/TypeScript builders, `min-UTxO` logic, `output/deployment.preprod.json` |
| `03_frontend/` | Stage 3: Next.js + Astryx (neutral theme) Subscriber Portal & Provider Dashboard |
| `04_preprod-proofs/` | Stage 4: 6 Preprod TxHashes and Fee/ExUnits benchmarks feeding `README.md` |

## Route by what just happened

| If | Go to | Then stop at |
|---|---|---|
| Starting the project | [CONTEXT.md](CONTEXT.md) then [01_onchain](01_onchain/CONTEXT.md) | `01_onchain/output/check.md` |
| `01_onchain` passed its check | [02_offchain](02_offchain/CONTEXT.md) | `02_offchain/output/check.md` |
| `02_offchain` passed its check | [03_frontend](03_frontend/CONTEXT.md) | `03_frontend/output/check.md` |
| `03_frontend` passed its check | [04_preprod-proofs](04_preprod-proofs/CONTEXT.md) | `04_preprod-proofs/output/check.md` |
| Asked for current status | Scan `0*/output/` and each `check.md` | Report what exists on disk |
| Updating submission report | [README.md](README.md) with [04_preprod-proofs](04_preprod-proofs/CONTEXT.md) outputs | Verified links & numbers |

## Deliberate ICM exceptions

- Stages sit at root (`01_onchain/`..`04_preprod-proofs/`) instead of `stages/` so reviewers can inspect and run packages directly after `git checkout`.
- `_templates/` and `setup/` are omitted because this repo delivers one project, not repeating runs. Local learning notes live in `.vibe-wise/` (ignored from deliverables).

## The one rule

Nothing moves to the next stage until the previous stage's `output/check.md` starts with `pass`.
