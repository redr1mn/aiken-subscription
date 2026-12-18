# aiken-subscription - the pipeline

Flow: design and verify on-chain rules, build off-chain transactions, wire frontend UX, record 6 Preprod proofs and benchmarks.

| Stage | Job |
|---|---|
| [01_onchain](01_onchain/CONTEXT.md) | Build and test Aiken Plutus V3 validators |
| [02_offchain](02_offchain/CONTEXT.md) | Build MeshJS transactions, min-UTxO, and tests |
| [03_frontend](03_frontend/CONTEXT.md) | Build Next.js + Astryx Subscriber and Provider UX |
| [04_preprod-proofs](04_preprod-proofs/CONTEXT.md) | Run 6 Preprod transactions and benchmark fees |

Each stage's `CONTEXT.md` holds its exact inputs, outputs, and check.

Factory (stable, every run): `_shared/` ([protocol-spec.md](_shared/protocol-spec.md), [security-invariants.md](_shared/security-invariants.md), [ux-contract.md](_shared/ux-contract.md)).
Product (stage deliverables): each stage's `output/`.

Status is whatever exists on disk: a stage is complete only when its `output/` contains its artifact and `check.md` starts with `pass`. A `.gitkeep` placeholder does not count.
