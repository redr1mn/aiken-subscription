/// Action for One-Shot Oracle Thread NFT minting policy
pub type OneShotAction {
  MintOracle
  BurnOracle
}

/// Minimal Oracle state: sequential next member index (starts at 1)
pub type OracleDatum {
  next_index: Int,
}

/// Oracle spend actions
pub type OracleRedeemer {
  NextMember
  StopOracle
}

/// Typed on-chain subscription state stored in the CIP-68 `extra` field
pub type VaultState {
  member_index: Int,
  paid_cycles: Int,
  next_billing: Int,
}

/// Standard CIP-68 Datum: Constr(0, [metadata, version, extra])
pub type Cip68Datum {
  metadata: Pairs<ByteArray, Data>,
  version: Int,
  extra: VaultState,
}

/// Minting / burning actions for the CIP-68 membership pair (100 & 222)
pub type VaultMintRedeemer {
  SubscribeMint
  CancelBurn
}

/// Spending actions for an individual Vault UTxO
pub type VaultSpendRedeemer {
  TopUp
  SingleCharge
  BatchCharge
  Cancel
}
