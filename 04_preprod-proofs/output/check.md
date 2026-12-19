pass

# 04_preprod-proofs verification

- Date: 2026-12-19T10:53:54.407Z
- All 6 required Cardano Preprod transactions confirmed on-chain via Blockfrost Preprod.
- Batch Collect (`ab26cad8b7451cf83e26a4ecc3f26bbd78e59e522921f8dbab74adcb055f94c6`) verified: exact 3 Vault inputs/outputs (Member #3, #4, #6), Withdraw-Zero `reward` redeemer present.
- Single Charge on-time (`280e1293de19fedf55001945a2b95618665398f186fa04d051342b05748fe693`) verified: Bronze -> Silver transition (paidCycles 2 -> 3, fee 9.00 ADA).
- Single Charge late (`3151b8842e2c025e7de29890f9a9d75fba3515ef4716ca4ea17043af0d615b14`) verified: overdue single-cycle charge only (paidCycles 3 -> 4).
- Benchmark savings (Batch Collect 3 vs 3 x Single Charge): Fee 57.7%, Mem 13.7%, CPU 14.0%, Size 42.6%.
