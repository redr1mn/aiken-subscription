use aiken/collection/dict
use aiken/collection/list
use cardano/assets.{PolicyId, tokens}
use cardano/transaction.{OutputReference, Transaction}
use subscription/types.{BurnOracle, MintOracle, OneShotAction}

/// One-Shot Minting Policy guaranteeing at most 1 Oracle Thread NFT exists globally.
validator one_shot(utxo_ref: OutputReference) {
  mint(redeemer: OneShotAction, policy_id: PolicyId, self: Transaction) {
    expect [Pair(_asset_name, quantity)] =
      self.mint |> tokens(policy_id) |> dict.to_pairs()

    when redeemer is {
      MintOracle -> {
        let is_utxo_consumed =
          list.any(self.inputs, fn(i) { i.output_reference == utxo_ref })
        is_utxo_consumed? && (quantity == 1)?
      }
      BurnOracle -> (quantity == -1)?
    }
  }

  else(_) {
    fail
  }
}
