pass

# 01_onchain check verdict

- Compiler: `aiken v1.1.24+bacbeb3` (Plutus V3)
- `aiken check`: 46/46 passed (40 unit tests + 6 property-based fuzz tests x 100 iterations = 640 checks), 0 errors, 0 warnings.
- `aiken build`: 0 errors, 0 warnings.
- Compiled blueprint exported to `01_onchain/output/plutus.json`:
  - `one_shot.one_shot.mint`: 337 bytes
  - `oracle.oracle.spend`: 1,274 bytes
  - `subscription_vault.subscription_vault` (`mint` + `spend` + `withdraw` + `publish`): 3,878 bytes
