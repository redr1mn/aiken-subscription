use aiken/collection/dict
use cardano/address.{Address}
use cardano/assets.{PolicyId, lovelace_of, tokens}
use cardano/transaction.{InlineDatum, OutputReference, Transaction, find_input}
use cocktail/vodka_mints.{only_minted_token}
use cocktail/vodka_outputs.{outputs_at_with_policy}
use subscription/helpers.{
  is_clean_nft_value, is_signed_by_address, lovelace_to_address,
}
use subscription/types.{NextMember, OracleDatum, OracleRedeemer, StopOracle}

/// On-chain sequential counter Oracle (`Member #1`, `Member #2`, ...).
/// Consumed and recreated on every `Subscribe`; closed only by `provider` burning the Oracle NFT.
validator oracle(
  oracle_nft_policy: PolicyId,
  provider: Address,
  base_fee: Int,
) {
  spend(
    datum_opt: Option<OracleDatum>,
    redeemer: OracleRedeemer,
    out_ref: OutputReference,
    tx: Transaction,
  ) {
    let Transaction { mint, inputs, outputs, extra_signatories, .. } = tx
    expect Some(OracleDatum { next_index }) = datum_opt
    expect next_index >= 1
    expect Some(own_input) = find_input(inputs, out_ref)

    // Oracle UTxO must hold exactly 1 Oracle Thread NFT
    expect [Pair(oracle_nft_name, 1)] =
      own_input.output.value |> tokens(oracle_nft_policy) |> dict.to_pairs()

    let own_address = own_input.output.address
    let continuing_outputs =
      outputs_at_with_policy(outputs, own_address, oracle_nft_policy)

    when (redeemer, continuing_outputs) is {
      (NextMember, [only_output]) -> {
        let is_clean =
          is_clean_nft_value(only_output.value, oracle_nft_policy, oracle_nft_name)
        let is_ada_preserved =
          lovelace_of(only_output.value) >= lovelace_of(own_input.output.value)
        let is_index_incremented =
          only_output.datum == InlineDatum(
            OracleDatum { next_index: next_index + 1 },
          )
        // Anti-spam: advancing the counter requires paying Cycle 1 base_fee to Provider
        let is_fee_paid = lovelace_to_address(outputs, provider) >= base_fee

        is_clean? && is_ada_preserved? && is_index_incremented? && is_fee_paid?
      }

      (StopOracle, []) -> {
        let is_burned =
          only_minted_token(mint, oracle_nft_policy, oracle_nft_name, -1)
        let is_provider_signed =
          is_signed_by_address(extra_signatories, provider)
        is_burned? && is_provider_signed?
      }

      _ -> False
    }
  }

  else(_) {
    fail
  }
}
