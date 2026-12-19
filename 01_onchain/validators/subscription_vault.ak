use aiken/collection/dict
use aiken/collection/list
use aiken/collection/pairs
use aiken/primitive/bytearray
use cardano/address.{Address, Credential, Script}
use cardano/assets.{PolicyId, lovelace_of, quantity_of, tokens}
use cardano/certificate.{Certificate, RegisterCredential}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
}
use cocktail/vodka_inputs.{inputs_at_with_policy}
use subscription/constants.{cip68_prefix_100}
use subscription/helpers.{
  build_cip68_datum, expect_single_vault_ref_token, expect_tight_validity_range,
  is_clean_nft_value, is_provider_paid, is_signed_by_address, is_vault_address,
  lovelace_to_address, ref_asset_name, user_asset_name, user_name_from_ref,
  validate_vault_charge,
}
use subscription/types.{
  BatchCharge, Cancel, CancelBurn, Cip68Datum, OracleDatum, SingleCharge,
  SubscribeMint, TopUp, VaultMintRedeemer, VaultSpendRedeemer,
}

/// Linear O(N) 1-to-1 validation of (vault_inputs, vault_outputs) in Withdraw-Zero Batch Collect.
/// Requires exact same length and matching order so no output can be reused or dropped.
fn validate_batch_pairs(
  vault_inputs: List<Input>,
  vault_outputs: List<Output>,
  own_policy: PolicyId,
  cycle_duration: Int,
  base_fee: Int,
  t_low: Int,
  t_high: Int,
  count: Int,
  total_fee: Int,
) -> (Int, Int) {
  when (vault_inputs, vault_outputs) is {
    ([], []) -> (count, total_fee)
    ([v_in, ..rest_in], [v_out, ..rest_out]) -> {
      let fee =
        validate_vault_charge(
          v_in,
          v_out,
          own_policy,
          cycle_duration,
          base_fee,
          t_low,
          t_high,
        )
      validate_batch_pairs(
        rest_in,
        rest_out,
        own_policy,
        cycle_duration,
        base_fee,
        t_low,
        t_high,
        count + 1,
        total_fee + fee,
      )
    }
    _ -> fail
  }
}

/// Multi-purpose Subscription Vault validator (`mint` + `spend` + `withdraw` + `publish`).
/// All four handlers share the same ScriptHash, enabling a single Reference Script UTxO,
/// zero-overhead Withdraw-Zero delegation for Batch Collect, and Conway stake registration.
validator subscription_vault(
  provider: Address,
  cycle_duration: Int,
  base_fee: Int,
  oracle_policy: PolicyId,
  oracle_address: Address,
) {
  mint(redeemer: VaultMintRedeemer, own_policy: PolicyId, tx: Transaction) {
    let Transaction { inputs, outputs, mint, validity_range, .. } = tx
    let own_minted = mint |> tokens(own_policy) |> dict.to_pairs()

    when redeemer is {
      SubscribeMint -> {
        // 1. Consume the unique Oracle UTxO to read the sequential member index
        expect [oracle_input] =
          inputs_at_with_policy(inputs, oracle_address, oracle_policy)
        expect InlineDatum(raw_oracle) = oracle_input.output.datum
        expect OracleDatum { next_index }: OracleDatum = raw_oracle
        expect next_index >= 1

        // 2. Disallow mixing Subscribe with spending existing Vault UTxOs
        let no_vault_inputs =
          list.all(inputs, fn(i) { !is_vault_address(i.output.address, own_policy) })

        // 3. Mint exact CIP-68 pair: (100) Ref NFT + (222) User NFT for `Member #N`
        // Note: 0x000643b0 < 0x000de140, so canonical dict order is always [ref, user]
        let expected_ref = ref_asset_name(next_index)
        let expected_user = user_asset_name(next_index)
        expect [Pair(ref_name, 1), Pair(user_name, 1)] = own_minted
        let is_pair_valid =
          (ref_name == expected_ref)? && (user_name == expected_user)?

        // 4. Enforce tight validity window so subscriber cannot push next_billing far ahead
        let (_t_low, t_high) = expect_tight_validity_range(validity_range)
        let expected_next_billing = t_high + cycle_duration

        // 5. Exactly 1 new Vault UTxO holding clean (ADA + 100 NFT) and initial CIP-68 Datum
        expect [vault_out] =
          list.filter(outputs, fn(o) { is_vault_address(o.address, own_policy) })
        let is_vault_clean =
          is_clean_nft_value(vault_out.value, own_policy, expected_ref)
        let is_datum_valid =
          vault_out.datum == InlineDatum(
            build_cip68_datum(next_index, 1, expected_next_billing),
          )

        // 6. Pay Cycle 1 fee (10 ADA) upfront to Provider
        let is_cycle1_paid = lovelace_to_address(outputs, provider) >= base_fee

        no_vault_inputs? && is_pair_valid? && is_vault_clean? && is_datum_valid? && is_cycle1_paid?
      }

      CancelBurn -> {
        // Burn exact CIP-68 pair: (-1) for (100) Ref NFT and (-1) for matching (222) User NFT
        expect [Pair(ref_name, -1), Pair(user_name, -1)] = own_minted
        let is_pair_matching =
          bytearray.starts_with(ref_name, cip68_prefix_100)? && (
            user_name == user_name_from_ref(ref_name)
          )?

        // Must consume exactly 1 Vault input containing `ref_name`, and emit 0 Vault outputs
        expect [vault_in] =
          list.filter(inputs, fn(i) { is_vault_address(i.output.address, own_policy) })
        let has_ref_in_vault =
          quantity_of(vault_in.output.value, own_policy, ref_name) == 1
        let no_vault_outputs =
          list.all(outputs, fn(o) { !is_vault_address(o.address, own_policy) })

        is_pair_matching? && has_ref_in_vault? && no_vault_outputs?
      }
    }
  }

  spend(
    datum_opt: Option<Cip68Datum>,
    redeemer: VaultSpendRedeemer,
    out_ref: OutputReference,
    tx: Transaction,
  ) {
    let Transaction {
      inputs,
      outputs,
      mint,
      fee: tx_fee,
      withdrawals,
      extra_signatories,
      validity_range,
      ..
    } = tx

    expect Some(old_datum) = datum_opt
    expect Some(own_input) = find_input(inputs, out_ref)
    expect Script(own_policy) = own_input.output.address.payment_credential

    when redeemer is {
      TopUp -> {
        // Exactly 1 Vault input and 1 continuing Vault output
        expect [_single_in] =
          list.filter(inputs, fn(i) { is_vault_address(i.output.address, own_policy) })
        expect [vault_out] =
          list.filter(outputs, fn(o) { is_vault_address(o.address, own_policy) })

        let ref_name =
          expect_single_vault_ref_token(own_input.output.value, own_policy)

        let is_same_addr = vault_out.address == own_input.output.address
        let is_clean = is_clean_nft_value(vault_out.value, own_policy, ref_name)
        let is_ada_added =
          lovelace_of(vault_out.value) > lovelace_of(own_input.output.value)
        let is_datum_unchanged = vault_out.datum == InlineDatum(old_datum)

        is_same_addr? && is_clean? && is_ada_added? && is_datum_unchanged?
      }

      SingleCharge -> {
        // Lock strictly 1 Vault input & 1 Vault output to eliminate Double Satisfaction
        expect [_single_in] =
          list.filter(inputs, fn(i) { is_vault_address(i.output.address, own_policy) })
        expect [vault_out] =
          list.filter(outputs, fn(o) { is_vault_address(o.address, own_policy) })

        let is_provider_signed =
          is_signed_by_address(extra_signatories, provider)
        let (t_low, t_high) = expect_tight_validity_range(validity_range)
        let fee =
          validate_vault_charge(
            own_input,
            vault_out,
            own_policy,
            cycle_duration,
            base_fee,
            t_low,
            t_high,
          )
        let is_paid = is_provider_paid(inputs, outputs, tx_fee, provider, fee)

        is_provider_signed? && is_paid?
      }

      BatchCharge ->
        // Withdraw-Zero Trick: delegate all batch verification to `withdraw` (runs once O(N))
        pairs.has_key(withdrawals, Script(own_policy))?

      Cancel -> {
        // Strictly 1 Vault input; burning both (100) and matching (222) proves holder consent
        expect [_single_in] =
          list.filter(inputs, fn(i) { is_vault_address(i.output.address, own_policy) })
        let ref_name =
          expect_single_vault_ref_token(own_input.output.value, own_policy)
        let user_name = user_name_from_ref(ref_name)

        let is_ref_burned = quantity_of(mint, own_policy, ref_name) == -1
        let is_user_burned = quantity_of(mint, own_policy, user_name) == -1

        is_ref_burned? && is_user_burned?
      }
    }
  }

  withdraw(_redeemer: Data, account: Credential, tx: Transaction) {
    let Transaction {
      inputs,
      outputs,
      fee: tx_fee,
      extra_signatories,
      validity_range,
      ..
    } = tx

    expect Script(own_policy) = account
    let is_provider_signed = is_signed_by_address(extra_signatories, provider)
    let (t_low, t_high) = expect_tight_validity_range(validity_range)

    let vault_inputs =
      list.filter(inputs, fn(i) { is_vault_address(i.output.address, own_policy) })
    let vault_outputs =
      list.filter(outputs, fn(o) { is_vault_address(o.address, own_policy) })

    let (charged_count, total_fee) =
      validate_batch_pairs(
        vault_inputs,
        vault_outputs,
        own_policy,
        cycle_duration,
        base_fee,
        t_low,
        t_high,
        0,
        0,
      )

    let has_vaults = charged_count >= 1
    let is_paid =
      is_provider_paid(inputs, outputs, tx_fee, provider, total_fee)

    is_provider_signed? && has_vaults? && is_paid?
  }

  publish(_redeemer: Data, cert: Certificate, tx: Transaction) {
    when cert is {
      RegisterCredential { .. } ->
        is_signed_by_address(tx.extra_signatories, provider)
      _ -> False
    }
  }

  else(_) {
    fail
  }
}
